package developer

import (
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (m *Module) Routes(r chi.Router) {
	h := httpx.Handler
	r.Get("/api-keys", h(m.listKeys))
	r.Post("/api-keys", h(m.createKey))
	r.Delete("/api-keys/{id}", h(m.revokeKey))
	r.Get("/webhooks", h(m.listEndpoints))
	r.Post("/webhooks", h(m.createEndpoint))
	r.Delete("/webhooks/{id}", h(m.deleteEndpoint))
	r.Post("/webhooks/{id}/rotate-secret", h(m.rotateSecret))
	r.Post("/webhooks/{id}/test", h(m.testEndpoint))
	r.Get("/webhooks/{id}/deliveries", h(m.deliveries))
	r.Post("/webhook-deliveries/{id}/retry", h(m.retry))
}

type keyRow struct {
	ID        uuid.UUID  `json:"id" db:"id"`
	Name      string     `json:"name" db:"name"`
	Prefix    string     `json:"prefix" db:"prefix"`
	Livemode  bool       `json:"livemode" db:"livemode"`
	Scopes    []string   `json:"scopes" db:"scopes"`
	ExpiresAt *time.Time `json:"expires_at" db:"expires_at"`
	LastUsed  *time.Time `json:"last_used_at" db:"last_used_at"`
	CreatedAt time.Time  `json:"created_at" db:"created_at"`
}

func (m *Module) listKeys(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.APIKeysManage)
	if err != nil {
		return err
	}
	rows, err := m.D.DB.Query(r.Context(), `SELECT id,name,prefix,livemode,scopes,expires_at,last_used_at,created_at FROM api_keys WHERE organization_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`, p.OrgID)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[keyRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list})
	return nil
}

func (m *Module) createKey(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.APIKeysManage)
	if err != nil {
		return err
	}
	var in struct {
		Name      string     `json:"name"`
		Livemode  bool       `json:"livemode"`
		Scopes    []string   `json:"scopes"`
		ExpiresAt *time.Time `json:"expires_at"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 80 || len(in.Scopes) == 0 {
		return httpx.Invalid("Name the key and choose at least one scope.")
	}
	for _, s := range in.Scopes {
		if !slices.Contains(permissions.KeyScopes, permissions.Permission(s)) || !p.Can(permissions.Permission(s)) {
			return httpx.Invalid("Unknown or unavailable scope: " + s)
		}
	}
	mode := "test"
	if in.Livemode {
		mode = "live"
	}
	secret := "dw_" + mode + "_" + crypto.Token(32)
	id := uuid.New()
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO api_keys (id,organization_id,name,prefix,key_hash,livemode,scopes,created_by,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			id, p.OrgID, in.Name, secret[:12], crypto.SHA256Hex([]byte(secret)), in.Livemode, in.Scopes, p.UserID, in.ExpiresAt); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "api_key.created", documents.Actor(r, p), map[string]any{"key_id": id, "scopes": in.Scopes, "livemode": in.Livemode})
	})
	if err != nil {
		return err
	}
	// The only time the secret is ever returned.
	httpx.JSON(w, 201, map[string]any{"id": id, "secret": secret})
	return nil
}

func (m *Module) revokeKey(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.APIKeysManage)
	if err != nil {
		return err
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return httpx.NotFound("api_key")
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND organization_id=$2 AND revoked_at IS NULL`, id, p.OrgID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return httpx.NotFound("api_key")
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "api_key.revoked", documents.Actor(r, p), map[string]any{"key_id": id})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}
