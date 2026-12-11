// Package developer owns API keys, idempotency and webhooks.
package developer

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/identity"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct {
	D        *shared.Deps
	Identity *identity.Module
}

var errKey = httpx.E(401, "API_KEY_INVALID", "The API key is invalid, expired or revoked.")

func (m *Module) fromKey(r *http.Request, key string) (permissions.Principal, error) {
	var p permissions.Principal
	var scopes []string
	err := m.D.DB.QueryRow(r.Context(), `UPDATE api_keys SET last_used_at=now() WHERE key_hash=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())
		RETURNING id,organization_id,name,livemode,scopes`, crypto.SHA256Hex([]byte(key))).Scan(&p.ActorID, &p.OrgID, &p.Label, &p.Livemode, &scopes)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, errKey
	}
	if err != nil {
		return p, err
	}
	p.ActorType, p.Label = "api_key", "API key "+p.Label
	for _, s := range scopes {
		p.Scopes = append(p.Scopes, permissions.Permission(s))
	}
	if !m.D.Limiter.Allow(r.Context(), "key:"+p.ActorID.String(), 300, time.Minute) {
		return p, httpx.ErrRateLimited
	}
	return p, nil
}

// Authenticate accepts either an API key or a session plus organisation header.
// The header only selects a tenant: membership is always checked server side.
func (m *Module) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p permissions.Principal
		var err error
		if key, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer "); ok {
			p, err = m.fromKey(r, key)
		} else {
			p, err = m.fromSession(r)
		}
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(permissions.With(r.Context(), p)))
	})
}

func (m *Module) fromSession(r *http.Request) (permissions.Principal, error) {
	u, err := m.Identity.Authenticate(r)
	if err != nil {
		return permissions.Principal{}, err
	}
	org, err := uuid.Parse(r.Header.Get("X-Organization-ID"))
	if err != nil {
		return permissions.Principal{}, permissions.Denied
	}
	var role string
	err = m.D.DB.QueryRow(r.Context(), `SELECT role FROM organization_members WHERE organization_id=$1 AND user_id=$2`, org, u.ID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return permissions.Principal{}, permissions.Denied
	}
	if err != nil {
		return permissions.Principal{}, err
	}
	return permissions.Principal{ActorType: "user", ActorID: u.ID, UserID: u.ID, Label: u.Email, OrgID: org, Role: role, Scopes: permissions.ForRole(role), Livemode: true}, nil
}

type recorder struct {
	http.ResponseWriter
	status int
	body   bytes.Buffer
}

func (r *recorder) WriteHeader(s int) { r.status = s; r.ResponseWriter.WriteHeader(s) }
func (r *recorder) Write(b []byte) (int, error) {
	r.body.Write(b)
	return r.ResponseWriter.Write(b)
}

// Idempotent replays the first successful response for a repeated Idempotency-Key.
func (m *Module) Idempotent(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Header.Get("Idempotency-Key")
		if key == "" {
			next.ServeHTTP(w, r)
			return
		}
		// Any permission will do here; the handler still authorises.
		p, ok := permissions.FromContext(r.Context())
		if !ok || len(key) > 200 {
			httpx.Fail(w, r, httpx.Invalid("Idempotency-Key must be at most 200 characters."))
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		scoped := p.ActorID.String() + ":" + key
		hash := crypto.SHA256Hex([]byte(r.Method + " " + r.URL.Path + "\n" + string(body)))
		tag, err := m.D.DB.Exec(r.Context(), `INSERT INTO idempotency_keys (organization_id,key,request_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, p.OrgID, scoped, hash)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		if tag.RowsAffected() == 0 {
			var prevHash string
			var status *int
			var response []byte
			if err := m.D.DB.QueryRow(r.Context(), `SELECT request_hash,status,response FROM idempotency_keys WHERE organization_id=$1 AND key=$2`, p.OrgID, scoped).Scan(&prevHash, &status, &response); err != nil {
				httpx.Fail(w, r, err)
				return
			}
			switch {
			case prevHash != hash:
				httpx.Fail(w, r, httpx.E(422, "IDEMPOTENCY_KEY_REUSED", "This Idempotency-Key was used with a different request."))
			case status == nil:
				httpx.Fail(w, r, httpx.E(409, "IDEMPOTENCY_IN_PROGRESS", "The first request with this key is still running."))
			default:
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("Idempotent-Replayed", "true")
				w.WriteHeader(*status)
				_, _ = w.Write(response)
			}
			return
		}
		rec := &recorder{ResponseWriter: w, status: 200}
		next.ServeHTTP(rec, r)
		if rec.status < 300 {
			_, err = m.D.DB.Exec(r.Context(), `UPDATE idempotency_keys SET status=$3, response=$4 WHERE organization_id=$1 AND key=$2`, p.OrgID, scoped, rec.status, rec.body.Bytes())
		} else {
			// Failures may be retried with the same key.
			_, err = m.D.DB.Exec(r.Context(), `DELETE FROM idempotency_keys WHERE organization_id=$1 AND key=$2`, p.OrgID, scoped)
		}
		if err != nil {
			// The response is already written; the sweep removes the stale row.
			slog.Warn("idempotency record not saved", "error", err)
		}
	})
}
