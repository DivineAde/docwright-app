// Package signing is the recipient-facing side: verification, signing,
// declining and finalisation. Signers never need an account.
package signing

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image/png"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/documents/domain"
	"github.com/docwright/docwright/backend/internal/modules/organizations"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const ConsentText = "I have reviewed this document and I agree to sign it electronically. I understand that my electronic signature records my intent to be bound by it."

type Module struct{ D *shared.Deps }

var (
	errLink    = httpx.E(404, "SIGNING_SESSION_EXPIRED", "This signing link is no longer valid. Ask the sender to resend it.")
	errNotTurn = httpx.E(403, "SIGNING_RECIPIENT_UNAUTHORIZED", "It is not your turn to sign yet.")
)

type link struct {
	RecipientID, DocumentID, OrgID uuid.UUID
	Kind, AuthMethod, Origin       string
	Email, Name                    string
	CodeHash                       *string
}

func (m *Module) lookup(ctx context.Context, token string, kinds ...string) (link, error) {
	var l link
	err := m.D.DB.QueryRow(ctx, `SELECT r.id,r.document_id,r.organization_id,l.kind,l.auth_method,l.origin,r.email,r.name,r.access_code_hash
		FROM signing_links l JOIN recipients r ON r.id=l.recipient_id WHERE l.token_hash=$1 AND l.expires_at>now() AND l.kind=ANY($2)`,
		crypto.SHA256Hex([]byte(token)), kinds).Scan(&l.RecipientID, &l.DocumentID, &l.OrgID, &l.Kind, &l.AuthMethod, &l.Origin, &l.Email, &l.Name, &l.CodeHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return l, errLink
	}
	return l, err
}

func (m *Module) Routes(r chi.Router) {
	h := httpx.Handler
	r.Route("/signing", func(r chi.Router) {
		r.Use(m.D.Limiter.PerIP("signing", 120, time.Minute))
		r.Get("/link/{token}", h(m.describe))
		r.Post("/link/{token}/code", h(m.requestCode))
		r.Post("/link/{token}/verify", h(m.verify))
		r.Get("/session", h(m.session))
		r.Post("/session/sign", h(m.sign))
		r.Post("/session/decline", h(m.decline))
	})
}

func maskEmail(e string) string {
	local, dom, ok := strings.Cut(e, "@")
	if !ok || local == "" {
		return "***"
	}
	r, _ := utf8.DecodeRuneInString(local)
	return string(r) + "***@" + dom
}

func (m *Module) describe(w http.ResponseWriter, r *http.Request) error {
	l, err := m.lookup(r.Context(), chi.URLParam(r, "token"), "email", "embedded")
	if err != nil {
		return err
	}
	var title, org, color, status string
	if err := m.D.DB.QueryRow(r.Context(), `SELECT d.title,o.name,o.brand_color,d.status FROM documents d JOIN organizations o ON o.id=d.organization_id WHERE d.id=$1`, l.DocumentID).
		Scan(&title, &org, &color, &status); err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"title": title, "organization": org, "brand_color": color, "status": status, "email": maskEmail(l.Email),
		"embedded": l.Kind == "embedded", "origin": l.Origin, "requires_access_code": l.CodeHash != nil && l.Kind == "email"})
	return nil
}

func (m *Module) requestCode(w http.ResponseWriter, r *http.Request) error {
	l, err := m.lookup(r.Context(), chi.URLParam(r, "token"), "email")
	if err != nil {
		return err
	}
	if !m.D.Limiter.Allow(r.Context(), "otp:"+l.RecipientID.String(), 5, 15*time.Minute) {
		return httpx.ErrRateLimited
	}
	if err := m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "signing_otp", Ref: l.RecipientID})
	}); err != nil {
		return err
	}
	w.WriteHeader(202)
	return nil
}

// verify exchanges a link for a short-lived session bound to one recipient.
func (m *Module) verify(w http.ResponseWriter, r *http.Request) error {
	token := chi.URLParam(r, "token")
	l, err := m.lookup(r.Context(), token, "email", "embedded")
	if err != nil {
		return err
	}
	var in struct {
		Code       string `json:"code"`
		AccessCode string `json:"access_code"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	method := "embedded_by_api_client"
	fail := func(e error, reason string) error {
		_ = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
			return audit.Record(r.Context(), tx, l.OrgID, &l.DocumentID, "signing.verification_failed", m.actor(r, l), map[string]any{"reason": reason})
		})
		return e
	}
	if l.Kind == "email" {
		method = "email_otp"
		if l.CodeHash != nil {
			if !m.D.Limiter.Allow(r.Context(), "access:"+l.RecipientID.String(), 8, 15*time.Minute) {
				return httpx.ErrRateLimited
			}
			if !crypto.VerifyPassword(*l.CodeHash, in.AccessCode) {
				return fail(httpx.E(401, "SIGNING_ACCESS_CODE_INVALID", "The access code is not correct. The sender can tell you what it is."), "access_code")
			}
			method += "+access_code"
		}
		// Count the attempt before comparing, so parallel guesses are bounded.
		var hash string
		err := m.D.DB.QueryRow(r.Context(), `UPDATE signing_otps SET attempts=attempts+1 WHERE recipient_id=$1 AND attempts<5 AND expires_at>now() RETURNING code_hash`, l.RecipientID).Scan(&hash)
		if errors.Is(err, pgx.ErrNoRows) {
			return fail(httpx.E(401, "SIGNING_CODE_EXPIRED", "That code has expired. Request a new one."), "otp_expired")
		}
		if err != nil {
			return err
		}
		if hash != crypto.SHA256Hex([]byte(l.RecipientID.String()+strings.TrimSpace(in.Code))) {
			return fail(httpx.E(401, "SIGNING_CODE_INVALID", "That code is not correct."), "otp_wrong")
		}
	}
	session := crypto.Token(32)
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if l.Kind == "email" {
			if _, err := tx.Exec(r.Context(), `DELETE FROM signing_otps WHERE recipient_id=$1`, l.RecipientID); err != nil {
				return err
			}
		} else if tag, err := tx.Exec(r.Context(), `DELETE FROM signing_links WHERE token_hash=$1`, crypto.SHA256Hex([]byte(token))); err != nil {
			return err
		} else if tag.RowsAffected() == 0 { // embedded links are single use
			return errLink
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO signing_links (token_hash,recipient_id,kind,auth_method,origin,expires_at) VALUES ($1,$2,'session',$3,$4,$5)`,
			crypto.SHA256Hex([]byte(session)), l.RecipientID, method, l.Origin, time.Now().Add(time.Hour)); err != nil {
			return err
		}
		d, err := documents.Load(r.Context(), tx, l.OrgID, l.DocumentID, true)
		if err != nil {
			return err
		}
		if err := audit.Record(r.Context(), tx, l.OrgID, &l.DocumentID, "signing.recipient_verified", m.actor(r, l), map[string]any{"method": method}); err != nil {
			return err
		}
		return m.D.Emit(r.Context(), tx, l.OrgID, d.Livemode, "recipient.verified", d.ID, map[string]any{"recipient_id": l.RecipientID, "method": method})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]string{"session_token": session})
	return nil
}

func (m *Module) actor(r *http.Request, l link) audit.Actor {
	return audit.Actor{Type: "recipient", ID: l.RecipientID.String(), Label: l.Email, IP: httpx.ClientIP(r), UserAgent: r.UserAgent()}
}

func (m *Module) fromSession(r *http.Request) (link, error) {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Signer ")
	if !ok {
		return link{}, errLink
	}
	return m.lookup(r.Context(), token, "session")
}

func (m *Module) session(w http.ResponseWriter, r *http.Request) error {
	l, err := m.fromSession(r)
	if err != nil {
		return err
	}
	var out map[string]any
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		d, err := documents.Load(r.Context(), tx, l.OrgID, l.DocumentID, true)
		if err != nil {
			return err
		}
		rs, err := documents.Recipients(r.Context(), tx, d.ID)
		if err != nil {
			return err
		}
		i := slices.IndexFunc(rs, func(x documents.Recipient) bool { return x.ID == l.RecipientID })
		if i < 0 {
			return errLink
		}
		me := rs[i]
		var org, color string
		if err := tx.QueryRow(r.Context(), `SELECT name,brand_color FROM organizations WHERE id=$1`, d.OrgID).Scan(&org, &color); err != nil {
			return err
		}
		out = map[string]any{
			"document":     map[string]any{"title": d.Title, "message": d.Message, "status": d.Status, "pages": d.Pages, "expires_at": d.ExpiresAt, "verification_id": d.VerifyID},
			"organization": org, "brand_color": color, "consent_text": ConsentText, "fields": []documents.Field{},
			"recipient": map[string]any{"id": me.ID, "name": me.Name, "email": me.Email, "role": me.Role, "status": me.Status},
		}
		if d.Status == domain.Completed {
			if d.DoneKey != nil && d.CertKey != nil {
				if out["download_url"], err = m.D.Store.CreateDownloadURL(r.Context(), *d.DoneKey, d.Title+" (signed).pdf", 10*time.Minute); err != nil {
					return err
				}
				if out["certificate_url"], err = m.D.Store.CreateDownloadURL(r.Context(), *d.CertKey, d.Title+" (certificate).pdf", 10*time.Minute); err != nil {
					return err
				}
			}
			return nil
		}
		if !d.Status.InSigning() || me.Status == "pending" || me.Status == "declined" {
			return nil // nothing to read until it is this recipient's turn
		}
		fs, err := documents.Fields(r.Context(), tx, d.ID)
		if err != nil {
			return err
		}
		mine := []documents.Field{}
		for _, f := range fs {
			if f.RecipientID == me.ID || f.Type == "readonly" {
				mine = append(mine, f)
			}
		}
		out["fields"] = mine
		if out["file_url"], err = m.D.Store.CreateDownloadURL(r.Context(), d.OriginalKey, "", 10*time.Minute); err != nil {
			return err
		}
		if me.Status == "notified" {
			if _, err := tx.Exec(r.Context(), `UPDATE recipients SET status='viewed', viewed_at=now() WHERE id=$1`, me.ID); err != nil {
				return err
			}
			if err := audit.Record(r.Context(), tx, d.OrgID, &d.ID, "signing.document_viewed", m.actor(r, l), nil); err != nil {
				return err
			}
			return m.D.Emit(r.Context(), tx, d.OrgID, d.Livemode, "document.viewed", d.ID, map[string]any{"recipient_id": me.ID})
		}
		return nil
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, out)
	return nil
}

// decodePNG accepts a data URL or bare base64 and checks it really is a
// reasonably sized PNG.
func decodePNG(s string) ([]byte, error) {
	bad := httpx.Invalid("The signature image must be a PNG under 400 KB.")
	s = strings.TrimPrefix(s, "data:image/png;base64,")
	if len(s) > 560_000 {
		return nil, bad
	}
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		return nil, bad
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width > 2000 || cfg.Height > 1000 {
		return nil, bad
	}
	if _, err := png.Decode(bytes.NewReader(b)); err != nil {
		return nil, bad
	}
	return b, nil
}

type SignInput struct {
	Values   map[uuid.UUID]string `json:"values"`
	Sig      string               `json:"signature_png"`
	Initials string               `json:"initials_png"`
	Method   string               `json:"signature_method"`
	Consent  bool                 `json:"consent"`
}

// fieldValue computes what is stored for a field, from server data where the
// server is authoritative (name, email, date).
func fieldValue(f documents.Field, in SignInput, name, email string, now time.Time) (string, error) {
	v := strings.TrimSpace(in.Values[f.ID])
	switch f.Type {
	case "readonly":
		if f.Value != nil {
			return *f.Value, nil
		}
		return "", nil
	case "signature":
		if in.Sig == "" && f.Required {
			return "", httpx.Invalid("Add your signature.")
		}
		if in.Sig != "" {
			return "signed", nil
		}
		return "", nil
	case "initials":
		if in.Initials == "" && f.Required {
			return "", httpx.Invalid("Add your initials.")
		}
		if in.Initials != "" {
			return "signed", nil
		}
		return "", nil
	case "name":
		return name, nil
	case "email":
		return email, nil
	case "date_signed":
		return now.UTC().Format("2006-01-02"), nil
	case "checkbox":
		if v == "true" {
			return "true", nil
		}
		if f.Required {
			return "", httpx.Invalid("Tick the required checkbox: " + f.Label)
		}
		return "", nil
	}
	if v == "" && f.Required {
		label := f.Label
		if label == "" {
			label = f.Type
		}
		return "", httpx.Invalid("Fill in the required field: " + label)
	}
	if len(v) > 2000 {
		return "", httpx.Invalid("A field value is too long.")
	}
	if v != "" && (f.Type == "dropdown" || f.Type == "radio") && !slices.Contains(f.Options, v) {
		return "", httpx.Invalid("Choose one of the listed options.")
	}
	return v, nil
}

// act locks the document and confirms this recipient may act right now.
func (m *Module) act(r *http.Request, l link, fn func(pgx.Tx, *documents.Document, documents.Recipient) error) error {
	return m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		d, err := documents.Load(r.Context(), tx, l.OrgID, l.DocumentID, true)
		if err != nil {
			return err
		}
		rs, err := documents.Recipients(r.Context(), tx, d.ID)
		if err != nil {
			return err
		}
		i := slices.IndexFunc(rs, func(x documents.Recipient) bool { return x.ID == l.RecipientID })
		if i < 0 {
			return errLink
		}
		switch {
		case rs[i].Status == "completed":
			return httpx.E(409, "SIGNING_ALREADY_COMPLETED", "You have already signed this document.")
		case !d.Status.InSigning() || (d.ExpiresAt != nil && d.ExpiresAt.Before(time.Now())):
			return httpx.E(409, "DOCUMENT_INVALID_STATE", "This document is no longer open for signing.")
		case rs[i].Status != "notified" && rs[i].Status != "viewed":
			return errNotTurn
		}
		return fn(tx, &d, rs[i])
	})
}

func (m *Module) sign(w http.ResponseWriter, r *http.Request) error {
	l, err := m.fromSession(r)
	if err != nil {
		return err
	}
	var in SignInput
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !in.Consent {
		return httpx.Invalid("Agree to sign electronically before finishing.")
	}
	var sig, ini []byte
	if in.Sig != "" {
		if sig, err = decodePNG(in.Sig); err != nil {
			return err
		}
		if !slices.Contains([]string{"typed", "drawn", "uploaded"}, in.Method) {
			return httpx.Invalid("Say how the signature was made: typed, drawn or uploaded.")
		}
	}
	if in.Initials != "" {
		if ini, err = decodePNG(in.Initials); err != nil {
			return err
		}
	}
	now := time.Now()
	err = m.act(r, l, func(tx pgx.Tx, d *documents.Document, me documents.Recipient) error {
		ctx := r.Context()
		all, err := documents.Fields(ctx, tx, d.ID)
		if err != nil {
			return err
		}
		actor := m.actor(r, l)
		if err := audit.Record(ctx, tx, d.OrgID, &d.ID, "signing.intent_confirmed", actor, map[string]any{"consent": ConsentText, "document_sha256": d.OriginalSHA}); err != nil {
			return err
		}
		done := 0
		for _, f := range all {
			if f.RecipientID != me.ID {
				continue
			}
			v, err := fieldValue(f, in, me.Name, me.Email, now)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE fields SET value=NULLIF($2,'') WHERE id=$1`, f.ID, v); err != nil {
				return err
			}
			done++
		}
		meta := map[string]any{"fields_completed": done, "auth_method": l.AuthMethod, "signature_method": in.Method, "signing_order": me.Order}
		if sig != nil {
			meta["signature_sha256"] = crypto.SHA256Hex(sig)
		}
		if _, err := tx.Exec(ctx, `UPDATE recipients SET status='completed', completed_at=$2, signature_method=NULLIF($3,''), signature_png=$4, initials_png=$5, auth_method=$6, consent_text=$7, ip=$8, user_agent=$9 WHERE id=$1`,
			me.ID, now, in.Method, sig, ini, l.AuthMethod, ConsentText, actor.IP, actor.UserAgent); err != nil {
			return err
		}
		action := "signing.signed"
		if me.Role == "approver" {
			action = "signing.approved"
		}
		if err := audit.Record(ctx, tx, d.OrgID, &d.ID, action, actor, meta); err != nil {
			return err
		}
		if err := m.D.Emit(ctx, tx, d.OrgID, d.Livemode, "document.signed", d.ID, map[string]any{"recipient_id": me.ID, "role": me.Role}); err != nil {
			return err
		}
		if d.Status == domain.Sent {
			if err := documents.SetStatus(ctx, tx, d, domain.PartiallySigned, audit.System, nil); err != nil {
				return err
			}
			if err := m.D.Emit(ctx, tx, d.OrgID, d.Livemode, "document.partially_signed", d.ID, nil); err != nil {
				return err
			}
		}
		return documents.Advance(ctx, m.D, tx, d)
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) decline(w http.ResponseWriter, r *http.Request) error {
	l, err := m.fromSession(r)
	if err != nil {
		return err
	}
	var in struct{ Reason string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Reason) > 1000 {
		return httpx.Invalid("Keep the reason under 1000 characters.")
	}
	err = m.act(r, l, func(tx pgx.Tx, d *documents.Document, me documents.Recipient) error {
		ctx := r.Context()
		if _, err := tx.Exec(ctx, `UPDATE recipients SET status='declined', decline_reason=$2 WHERE id=$1`, me.ID, in.Reason); err != nil {
			return err
		}
		if err := documents.SetStatus(ctx, tx, d, domain.Declined, m.actor(r, l), map[string]any{"reason": in.Reason}); err != nil {
			return err
		}
		if err := m.D.Emit(ctx, tx, d.OrgID, d.Livemode, "document.declined", d.ID, map[string]any{"recipient_id": me.ID}); err != nil {
			return err
		}
		return m.D.Enqueue(ctx, tx, shared.EmailArgs{Template: "declined", Ref: d.ID})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

// EmbeddedRoutes lets an API client open a signing session for its own user.
func (m *Module) EmbeddedRoutes(r chi.Router) {
	r.Post("/embedded-sessions", httpx.Handler(m.createEmbedded))
}

func (m *Module) createEmbedded(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.DocumentsSend)
	if err != nil {
		return err
	}
	var in struct {
		DocumentID  uuid.UUID `json:"document_id"`
		RecipientID uuid.UUID `json:"recipient_id"`
		Origin      string    `json:"origin"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var allowed []string
	if err := m.D.DB.QueryRow(r.Context(), `SELECT allowed_embed_origins FROM organizations WHERE id=$1`, p.OrgID).Scan(&allowed); err != nil {
		return err
	}
	if !organizations.ValidOrigin(in.Origin) || !slices.Contains(allowed, in.Origin) {
		return httpx.E(403, "EMBED_ORIGIN_NOT_ALLOWED", "Add this origin to the organisation's allowed embedding origins first.")
	}
	var status string
	err = m.D.DB.QueryRow(r.Context(), `SELECT r.status FROM recipients r JOIN documents d ON d.id=r.document_id
		WHERE r.id=$1 AND d.id=$2 AND d.organization_id=$3 AND d.livemode=$4 AND d.status IN ('sent','partially_signed')`,
		in.RecipientID, in.DocumentID, p.OrgID, p.Livemode).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return httpx.NotFound("recipient")
	}
	if err != nil {
		return err
	}
	if status != "notified" && status != "viewed" {
		return errNotTurn
	}
	token, expires := crypto.Token(32), time.Now().Add(30*time.Minute)
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO signing_links (token_hash,recipient_id,kind,origin,expires_at) VALUES ($1,$2,'embedded',$3,$4)`,
			crypto.SHA256Hex([]byte(token)), in.RecipientID, in.Origin, expires); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, &in.DocumentID, "signing.embedded_session_created", documents.Actor(r, p), map[string]any{"recipient_id": in.RecipientID, "origin": in.Origin})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, map[string]any{"session_token": token, "url": m.D.Cfg.AppURL + "/embed/" + token, "expires_at": expires})
	return nil
}
