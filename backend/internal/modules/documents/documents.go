// Package documents manages upload, preparation, sending and the lifecycle.
package documents

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents/domain"
	"github.com/docwright/docwright/backend/internal/modules/identity"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/database"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/platform/pdf"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct{ D *shared.Deps }

var FieldTypes = []string{"signature", "initials", "name", "email", "date_signed", "text", "multiline", "checkbox", "radio", "dropdown", "company", "job_title", "address", "readonly"}

// MonthlySendLimit is the entitlement per plan; 0 means unlimited.
var MonthlySendLimit = map[string]int{"free": 5, "pro": 100, "business": 0}

type Document struct {
	ID          uuid.UUID     `json:"id" db:"id"`
	OrgID       uuid.UUID     `json:"organization_id" db:"organization_id"`
	Livemode    bool          `json:"livemode" db:"livemode"`
	Title       string        `json:"title" db:"title"`
	Message     string        `json:"message" db:"message"`
	Folder      string        `json:"folder" db:"folder"`
	Status      domain.Status `json:"status" db:"status"`
	OriginalKey string        `json:"-" db:"original_key"`
	DoneKey     *string       `json:"-" db:"completed_key"`
	CertKey     *string       `json:"-" db:"certificate_key"`
	OriginalSHA *string       `json:"original_sha256" db:"original_sha256"`
	DoneSHA     *string       `json:"completed_sha256" db:"completed_sha256"`
	Size        int64         `json:"size_bytes" db:"size_bytes"`
	Pages       []pdf.Page    `json:"pages" db:"pages"`
	Failure     *string       `json:"failure_reason" db:"failure_reason"`
	VerifyID    *string       `json:"verification_id" db:"verification_id"`
	ExpiresAt   *time.Time    `json:"expires_at" db:"expires_at"`
	Reminder    int           `json:"reminder_days" db:"reminder_days"`
	SentAt      *time.Time    `json:"sent_at" db:"sent_at"`
	CompletedAt *time.Time    `json:"completed_at" db:"completed_at"`
	CreatedAt   time.Time     `json:"created_at" db:"created_at"`
	UpdatedAt   time.Time     `json:"updated_at" db:"updated_at"`
}

const Columns = `id,organization_id,livemode,title,message,folder,status,original_key,completed_key,certificate_key,original_sha256,completed_sha256,size_bytes,pages,failure_reason,verification_id,expires_at,reminder_days,sent_at,completed_at,created_at,updated_at`

type Recipient struct {
	ID          uuid.UUID  `json:"id" db:"id"`
	Name        string     `json:"name" db:"name"`
	Email       string     `json:"email" db:"email"`
	Role        string     `json:"role" db:"role"`
	Order       int        `json:"signing_order" db:"signing_order"`
	Required    bool       `json:"required" db:"required"`
	Status      string     `json:"status" db:"status"`
	HasCode     bool       `json:"has_access_code" db:"has_access_code"`
	Decline     *string    `json:"decline_reason" db:"decline_reason"`
	CompletedAt *time.Time `json:"completed_at" db:"completed_at"`
}

type Field struct {
	ID          uuid.UUID `json:"id" db:"id"`
	RecipientID uuid.UUID `json:"recipient_id" db:"recipient_id"`
	Type        string    `json:"type" db:"type"`
	Label       string    `json:"label" db:"label"`
	Page        int       `json:"page" db:"page"`
	X           float64   `json:"x" db:"x"`
	Y           float64   `json:"y" db:"y"`
	W           float64   `json:"w" db:"w"`
	H           float64   `json:"h" db:"h"`
	Required    bool      `json:"required" db:"required"`
	Options     []string  `json:"options" db:"options"`
	Value       *string   `json:"value" db:"value"`
}

// Load fetches one document scoped to an organisation, optionally locking it.
func Load(ctx context.Context, q database.Querier, org, id uuid.UUID, lock bool) (Document, error) {
	sql := `SELECT ` + Columns + ` FROM documents WHERE organization_id=$1 AND id=$2`
	if lock {
		sql += ` FOR UPDATE`
	}
	rows, err := q.Query(ctx, sql, org, id)
	if err != nil {
		return Document{}, err
	}
	d, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[Document])
	if errors.Is(err, pgx.ErrNoRows) {
		return d, httpx.NotFound("document")
	}
	return d, err
}

func Recipients(ctx context.Context, q database.Querier, doc uuid.UUID) ([]Recipient, error) {
	rows, err := q.Query(ctx, `SELECT id,name,email,role,signing_order,required,status,access_code_hash IS NOT NULL has_access_code,decline_reason,completed_at FROM recipients WHERE document_id=$1 ORDER BY signing_order,email`, doc)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByName[Recipient])
}

func Fields(ctx context.Context, q database.Querier, doc uuid.UUID) ([]Field, error) {
	rows, err := q.Query(ctx, `SELECT id,recipient_id,type,label,page,x,y,w,h,required,options,value FROM fields WHERE document_id=$1 ORDER BY page,y,x`, doc)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByName[Field])
}

// SetStatus is the only way a document changes state.
func SetStatus(ctx context.Context, tx pgx.Tx, d *Document, to domain.Status, a audit.Actor, meta map[string]any) error {
	if err := domain.Transition(d.Status, to); err != nil {
		return httpx.E(409, "DOCUMENT_INVALID_STATE", "The document is "+strings.ReplaceAll(string(d.Status), "_", " ")+", so this is not possible.")
	}
	if _, err := tx.Exec(ctx, `UPDATE documents SET status=$3, updated_at=now() WHERE organization_id=$1 AND id=$2`, d.OrgID, d.ID, to); err != nil {
		return err
	}
	if meta == nil {
		meta = map[string]any{}
	}
	meta["from"], meta["to"] = d.Status, to
	d.Status = to
	return audit.Record(ctx, tx, d.OrgID, &d.ID, "document."+string(to), a, meta)
}

func Actor(r *http.Request, p permissions.Principal) audit.Actor {
	return audit.Actor{Type: p.ActorType, ID: p.ActorID.String(), Label: p.Label, IP: httpx.ClientIP(r), UserAgent: r.UserAgent()}
}

func (m *Module) Routes(r chi.Router, idempotent func(http.Handler) http.Handler) {
	h := httpx.Handler
	r.Get("/documents", h(m.list))
	r.With(idempotent).Post("/documents", h(m.create))
	r.Get("/documents/stats", h(m.stats))
	r.Route("/documents/{id}", func(r chi.Router) {
		r.Get("/", h(m.get))
		r.Patch("/", h(m.update))
		r.Delete("/", h(m.delete))
		r.Post("/upload-url", h(m.uploadURL))
		r.Post("/confirm-upload", h(m.confirmUpload))
		r.Put("/recipients", h(m.putRecipients))
		r.Put("/fields", h(m.putFields))
		r.With(idempotent).Post("/send", h(m.send))
		r.Post("/void", h(m.void))
		r.Post("/resend", h(m.resend))
		r.With(idempotent).Post("/duplicate", h(m.duplicate))
		r.Get("/download", h(m.download))
		r.Get("/audit", h(m.auditTrail))
	})
}

// scoped authorises and loads the document named in the URL. Documents of the
// other mode (test or live) are invisible to API keys.
func (m *Module) scoped(r *http.Request, q database.Querier, perm permissions.Permission, lock bool) (permissions.Principal, Document, error) {
	p, err := permissions.Require(r.Context(), perm)
	if err != nil {
		return p, Document{}, err
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return p, Document{}, httpx.NotFound("document")
	}
	d, err := Load(r.Context(), q, p.OrgID, id, lock)
	if err == nil && p.ActorType == "api_key" && d.Livemode != p.Livemode {
		err = httpx.NotFound("document")
	}
	return p, d, err
}

// mutate runs fn with the document row locked.
func (m *Module) mutate(r *http.Request, perm permissions.Permission, fn func(pgx.Tx, permissions.Principal, *Document) error) error {
	return m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		p, d, err := m.scoped(r, tx, perm, true)
		if err != nil {
			return err
		}
		return fn(tx, p, &d)
	})
}

func (m *Module) list(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.DocumentsRead)
	if err != nil {
		return err
	}
	q := r.URL.Query()
	where := []string{"organization_id=$1", "livemode=$2"}
	args := []any{p.OrgID, p.Livemode}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, fmt.Sprintf(cond, len(args)))
	}
	if s := q.Get("status"); s != "" {
		add("status=ANY($%d)", strings.Split(s, ","))
	} else {
		where = append(where, "status<>'archived'")
	}
	if s := strings.TrimSpace(q.Get("q")); s != "" {
		add("strpos(lower(title), lower($%d)) > 0", s)
	}
	if s := q.Get("folder"); s != "" {
		add("folder=$%d", s)
	}
	if c := q.Get("cursor"); c != "" {
		raw, err := base64.RawURLEncoding.DecodeString(c)
		ts, idStr, ok := strings.Cut(string(raw), "|")
		at, err2 := time.Parse(time.RFC3339Nano, ts)
		id, err3 := uuid.Parse(idStr)
		if err != nil || !ok || err2 != nil || err3 != nil {
			return httpx.Invalid("The cursor is not valid.")
		}
		args = append(args, at, id)
		where = append(where, fmt.Sprintf("(created_at,id) < ($%d,$%d)", len(args)-1, len(args)))
	}
	const limit = 25
	rows, err := m.D.DB.Query(r.Context(), `SELECT `+Columns+` FROM documents WHERE `+strings.Join(where, " AND ")+fmt.Sprintf(` ORDER BY created_at DESC, id DESC LIMIT %d`, limit+1), args...)
	if err != nil {
		return err
	}
	docs, err := pgx.CollectRows(rows, pgx.RowToStructByName[Document])
	if err != nil {
		return err
	}
	next := ""
	if len(docs) > limit {
		docs = docs[:limit]
		last := docs[limit-1]
		next = base64.RawURLEncoding.EncodeToString([]byte(last.CreatedAt.Format(time.RFC3339Nano) + "|" + last.ID.String()))
	}
	type item struct {
		Document
		Recipients []Recipient `json:"recipients"`
	}
	out := make([]item, 0, len(docs))
	for _, d := range docs {
		rs, err := Recipients(r.Context(), m.D.DB, d.ID)
		if err != nil {
			return err
		}
		out = append(out, item{d, rs})
	}
	httpx.JSON(w, 200, map[string]any{"data": out, "next_cursor": next})
	return nil
}

func (m *Module) stats(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.DocumentsRead)
	if err != nil {
		return err
	}
	counts := map[string]int{}
	rows, err := m.D.DB.Query(r.Context(), `SELECT status, count(*) FROM documents WHERE organization_id=$1 AND livemode=$2 GROUP BY status`, p.OrgID, p.Livemode)
	if err != nil {
		return err
	}
	var s string
	var n int
	if _, err := pgx.ForEachRow(rows, []any{&s, &n}, func() error { counts[s] = n; return nil }); err != nil {
		return err
	}
	var expiring int
	var avgSeconds *float64
	if err := m.D.DB.QueryRow(r.Context(), `SELECT count(*) FILTER (WHERE status IN ('sent','partially_signed') AND expires_at < now()+interval '7 days'),
		avg(extract(epoch FROM completed_at-sent_at)) FILTER (WHERE status='completed')::float8 FROM documents WHERE organization_id=$1 AND livemode=$2`, p.OrgID, p.Livemode).Scan(&expiring, &avgSeconds); err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"by_status": counts, "expiring_soon": expiring, "average_completion_seconds": avgSeconds})
	return nil
}

func title(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" || len(s) > 200 {
		return "", httpx.Invalid("Give the document a title of up to 200 characters.")
	}
	return s, nil
}

func (m *Module) create(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.DocumentsWrite)
	if err != nil {
		return err
	}
	var in struct {
		Title  string `json:"title"`
		Folder string `json:"folder"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	t, err := title(in.Title)
	if err != nil {
		return err
	}
	id := uuid.New()
	var creator *uuid.UUID
	if p.UserID != uuid.Nil {
		creator = &p.UserID
	}
	var d Document
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO documents (id,organization_id,created_by,livemode,title,folder,status,original_key) VALUES ($1,$2,$3,$4,$5,$6,'draft',$7)`,
			id, p.OrgID, creator, p.Livemode, t, strings.TrimSpace(in.Folder), fmt.Sprintf("documents/%s/%s/original.pdf", p.OrgID, id)); err != nil {
			return err
		}
		if err := audit.Record(r.Context(), tx, p.OrgID, &id, "document.created", Actor(r, p), map[string]any{"title": t}); err != nil {
			return err
		}
		if err := m.D.Emit(r.Context(), tx, p.OrgID, p.Livemode, "document.created", id, map[string]any{"title": t}); err != nil {
			return err
		}
		d, err = Load(r.Context(), tx, p.OrgID, id, false)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, d)
	return nil
}

func quarantineKey(d *Document) string { return fmt.Sprintf("temporary/%s/%s.pdf", d.OrgID, d.ID) }

func (m *Module) uploadURL(w http.ResponseWriter, r *http.Request) error {
	var url string
	err := m.mutate(r, permissions.DocumentsWrite, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if d.Status == domain.Draft {
			if err := SetStatus(r.Context(), tx, d, domain.UploadPending, Actor(r, p), nil); err != nil {
				return err
			}
		}
		if d.Status != domain.UploadPending {
			return httpx.E(409, "DOCUMENT_INVALID_STATE", "A file has already been uploaded for this document.")
		}
		var err error
		url, err = m.D.Store.CreateUploadURL(r.Context(), quarantineKey(d), "application/pdf", 15*time.Minute)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"url": url, "method": "PUT", "headers": map[string]string{"Content-Type": "application/pdf"}, "max_bytes": pdf.MaxBytes})
	return nil
}

func (m *Module) confirmUpload(w http.ResponseWriter, r *http.Request) error {
	err := m.mutate(r, permissions.DocumentsWrite, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		info, err := m.D.Store.HeadObject(r.Context(), quarantineKey(d))
		if err != nil {
			return httpx.E(409, "STORAGE_UPLOAD_FAILED", "The file has not arrived yet. Upload it again.")
		}
		if info.Size > pdf.MaxBytes {
			return httpx.E(413, "DOCUMENT_TOO_LARGE", pdf.ErrTooLarge.Error())
		}
		if err := SetStatus(r.Context(), tx, d, domain.Processing, Actor(r, p), map[string]any{"size": info.Size}); err != nil {
			return err
		}
		return m.D.Enqueue(r.Context(), tx, shared.ProcessDocumentArgs{DocumentID: d.ID})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(202)
	return nil
}

// Process validates a quarantined upload. It is safe to run more than once.
func (m *Module) Process(ctx context.Context, id uuid.UUID) error {
	var org uuid.UUID
	if err := m.D.DB.QueryRow(ctx, `SELECT organization_id FROM documents WHERE id=$1`, id).Scan(&org); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}
	d, err := Load(ctx, m.D.DB, org, id, false)
	if err != nil || d.Status != domain.Processing {
		return err
	}
	data, err := m.D.Store.GetObject(ctx, quarantineKey(&d), pdf.MaxBytes)
	if err != nil {
		return err
	}
	var reason string
	virus, err := m.D.Scanner.Scan(ctx, data)
	if err != nil {
		return fmt.Errorf("malware scan: %w", err) // retried; never skipped
	}
	var pages []pdf.Page
	if virus != "" {
		reason = "The file failed the malware scan."
	} else if pages, err = pdf.Inspect(data); err != nil {
		reason = err.Error()
	}
	sum := crypto.SHA256Hex(data)
	if reason == "" {
		// Store exactly the bytes that were validated.
		if err := m.D.Store.PutObject(ctx, d.OriginalKey, "application/pdf", data); err != nil {
			return err
		}
	}
	err = m.D.InTx(ctx, func(tx pgx.Tx) error {
		d, err := Load(ctx, tx, org, id, true)
		if err != nil || d.Status != domain.Processing {
			return err
		}
		if reason != "" {
			if _, err := tx.Exec(ctx, `UPDATE documents SET failure_reason=$2 WHERE id=$1`, id, reason); err != nil {
				return err
			}
			if err := SetStatus(ctx, tx, &d, domain.Failed, audit.System, map[string]any{"reason": reason, "scan": virus}); err != nil {
				return err
			}
			return m.D.Emit(ctx, tx, org, d.Livemode, "document.failed", id, map[string]any{"reason": reason})
		}
		if _, err := tx.Exec(ctx, `UPDATE documents SET pages=$2, original_sha256=$3, size_bytes=$4 WHERE id=$1`, id, pages, sum, len(data)); err != nil {
			return err
		}
		return SetStatus(ctx, tx, &d, domain.Ready, audit.System, map[string]any{"sha256": sum, "pages": len(pages)})
	})
	if err != nil {
		return err
	}
	return m.D.Store.DeleteObject(ctx, quarantineKey(&d))
}

func (m *Module) get(w http.ResponseWriter, r *http.Request) error {
	_, d, err := m.scoped(r, m.D.DB, permissions.DocumentsRead, false)
	if err != nil {
		return err
	}
	rs, err := Recipients(r.Context(), m.D.DB, d.ID)
	if err != nil {
		return err
	}
	fs, err := Fields(r.Context(), m.D.DB, d.ID)
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, struct {
		Document
		Recipients []Recipient `json:"recipients"`
		Fields     []Field     `json:"fields"`
	}{d, rs, fs})
	return nil
}

func editable(d *Document) error {
	if d.Status != domain.Ready {
		return httpx.E(409, "DOCUMENT_INVALID_STATE", "Only a processed document that has not been sent can be changed.")
	}
	return nil
}

func (m *Module) update(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Title     *string    `json:"title"`
		Message   *string    `json:"message"`
		Folder    *string    `json:"folder"`
		ExpiresAt *time.Time `json:"expires_at"`
		Reminder  *int       `json:"reminder_days"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	err := m.mutate(r, permissions.DocumentsWrite, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		// Folders only organise; everything else is part of what gets signed.
		if in.Title != nil || in.Message != nil || in.ExpiresAt != nil || in.Reminder != nil {
			if err := editable(d); err != nil {
				return err
			}
		}
		if in.Title != nil {
			t, err := title(*in.Title)
			if err != nil {
				return err
			}
			d.Title = t
		}
		if in.Message != nil {
			if len(*in.Message) > 2000 {
				return httpx.Invalid("Keep the message under 2000 characters.")
			}
			d.Message = *in.Message
		}
		if in.Folder != nil {
			d.Folder = strings.TrimSpace(*in.Folder)
		}
		if in.ExpiresAt != nil {
			if in.ExpiresAt.Before(time.Now()) {
				return httpx.Invalid("The expiry date must be in the future.")
			}
			d.ExpiresAt = in.ExpiresAt
		}
		if in.Reminder != nil {
			if *in.Reminder < 0 || *in.Reminder > 30 {
				return httpx.Invalid("Reminders can be every 1 to 30 days, or 0 for none.")
			}
			d.Reminder = *in.Reminder
		}
		if _, err := tx.Exec(r.Context(), `UPDATE documents SET title=$2,message=$3,folder=$4,expires_at=$5,reminder_days=$6,updated_at=now() WHERE id=$1`,
			d.ID, d.Title, d.Message, d.Folder, d.ExpiresAt, d.Reminder); err != nil {
			return err
		}
		if err := audit.Record(r.Context(), tx, d.OrgID, &d.ID, "document.updated", Actor(r, p), nil); err != nil {
			return err
		}
		return m.D.Emit(r.Context(), tx, d.OrgID, d.Livemode, "document.updated", d.ID, map[string]any{"title": d.Title})
	})
	if err != nil {
		return err
	}
	return m.get(w, r)
}

type RecipientInput struct {
	ID         *uuid.UUID `json:"id"`
	Name       string     `json:"name"`
	Email      string     `json:"email"`
	Role       string     `json:"role"`
	Order      int        `json:"signing_order"`
	Required   *bool      `json:"required"`
	AccessCode string     `json:"access_code"`
}

func (m *Module) putRecipients(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Recipients []RecipientInput `json:"recipients"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Recipients) > 50 {
		return httpx.Invalid("A document can have at most 50 recipients.")
	}
	err := m.mutate(r, permissions.DocumentsWrite, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if err := editable(d); err != nil {
			return err
		}
		keep := []uuid.UUID{}
		seen := map[string]bool{}
		for i := range in.Recipients {
			rc := &in.Recipients[i]
			email, err := identity.NormalizeEmail(rc.Email)
			if err != nil {
				return err
			}
			if seen[email] {
				return httpx.Invalid("Each recipient needs a different email address.")
			}
			seen[email] = true
			rc.Email, rc.Name = email, strings.TrimSpace(rc.Name)
			if rc.Name == "" || len(rc.Name) > 120 {
				return httpx.Invalid("Every recipient needs a name.")
			}
			if !slices.Contains([]string{"signer", "approver", "cc"}, rc.Role) || rc.Order < 1 || rc.Order > 100 {
				return httpx.Invalid("Each recipient needs a role and a signing step from 1 to 100.")
			}
			if rc.AccessCode != "" && (len(rc.AccessCode) < 4 || len(rc.AccessCode) > 64) {
				return httpx.Invalid("Access codes need 4 to 64 characters.")
			}
			if rc.ID != nil {
				keep = append(keep, *rc.ID)
			}
		}
		// Removing a recipient also removes their fields.
		if _, err := tx.Exec(r.Context(), `DELETE FROM recipients WHERE document_id=$1 AND NOT (id = ANY($2))`, d.ID, keep); err != nil {
			return err
		}
		// Free up addresses so that two recipients can swap them.
		if _, err := tx.Exec(r.Context(), `UPDATE recipients SET email=id::text WHERE document_id=$1`, d.ID); err != nil {
			return err
		}
		for _, rc := range in.Recipients {
			required := rc.Required == nil || *rc.Required
			var code *string
			if rc.AccessCode != "" {
				h := crypto.HashPassword(rc.AccessCode)
				code = &h
			}
			if rc.ID != nil {
				tag, err := tx.Exec(r.Context(), `UPDATE recipients SET name=$3,email=$4,role=$5,signing_order=$6,required=$7,access_code_hash=COALESCE($8,access_code_hash) WHERE id=$1 AND document_id=$2`,
					*rc.ID, d.ID, rc.Name, rc.Email, rc.Role, rc.Order, required, code)
				if err != nil {
					return err
				}
				if tag.RowsAffected() == 0 {
					return httpx.NotFound("recipient")
				}
				continue
			}
			id := uuid.New()
			if _, err := tx.Exec(r.Context(), `INSERT INTO recipients (id,organization_id,document_id,name,email,role,signing_order,required,access_code_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
				id, d.OrgID, d.ID, rc.Name, rc.Email, rc.Role, rc.Order, required, code); err != nil {
				return err
			}
			if err := audit.Record(r.Context(), tx, d.OrgID, &d.ID, "recipient.added", Actor(r, p), map[string]any{"email": rc.Email, "role": rc.Role}); err != nil {
				return err
			}
			if err := m.D.Emit(r.Context(), tx, d.OrgID, d.Livemode, "recipient.added", d.ID, map[string]any{"recipient_id": id}); err != nil {
				return err
			}
		}
		// Copy recipients never hold fields.
		_, err := tx.Exec(r.Context(), `DELETE FROM fields WHERE recipient_id IN (SELECT id FROM recipients WHERE document_id=$1 AND role='cc')`, d.ID)
		return err
	})
	if err != nil {
		return err
	}
	return m.get(w, r)
}

// ValidateField checks geometry and type against a page count.
func ValidateField(f Field, pages int) error {
	if !slices.Contains(FieldTypes, f.Type) {
		return httpx.Invalid("Unknown field type: " + f.Type)
	}
	if f.Page < 1 || f.Page > pages || f.X < 0 || f.Y < 0 || f.W <= 0 || f.H <= 0 || f.X+f.W > 1.000001 || f.Y+f.H > 1.000001 {
		return httpx.Invalid("A field sits outside its page.")
	}
	if (f.Type == "dropdown" || f.Type == "radio") && (len(f.Options) < 1 || len(f.Options) > 30) {
		return httpx.Invalid("Dropdown and radio fields need 1 to 30 options.")
	}
	if f.Type == "readonly" && (f.Value == nil || *f.Value == "") {
		return httpx.Invalid("Read-only text fields need their text.")
	}
	return nil
}

func (m *Module) putFields(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Fields []Field `json:"fields"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Fields) > 500 {
		return httpx.Invalid("A document can have at most 500 fields.")
	}
	err := m.mutate(r, permissions.DocumentsWrite, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if err := editable(d); err != nil {
			return err
		}
		rs, err := Recipients(r.Context(), tx, d.ID)
		if err != nil {
			return err
		}
		ok := map[uuid.UUID]bool{}
		for _, rc := range rs {
			ok[rc.ID] = rc.Role != "cc"
		}
		if _, err := tx.Exec(r.Context(), `DELETE FROM fields WHERE document_id=$1`, d.ID); err != nil {
			return err
		}
		for _, f := range in.Fields {
			if err := ValidateField(f, len(d.Pages)); err != nil {
				return err
			}
			if !ok[f.RecipientID] {
				return httpx.Invalid("Assign every field to a signer or approver.")
			}
			if f.ID == uuid.Nil {
				f.ID = uuid.New()
			}
			if f.Options == nil {
				f.Options = []string{}
			}
			var value *string
			if f.Type == "readonly" {
				value = f.Value
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO fields (id,organization_id,document_id,recipient_id,type,label,page,x,y,w,h,required,options,value) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
				f.ID, d.OrgID, d.ID, f.RecipientID, f.Type, f.Label, f.Page, f.X, f.Y, f.W, f.H, f.Required, f.Options, value); err != nil {
				return err
			}
		}
		return audit.Record(r.Context(), tx, d.OrgID, &d.ID, "document.fields_saved", Actor(r, p), map[string]any{"count": len(in.Fields)})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func participants(rs []Recipient) []domain.Participant {
	out := make([]domain.Participant, len(rs))
	for i, r := range rs {
		out[i] = domain.Participant{ID: r.ID.String(), Role: r.Role, Order: r.Order, Required: r.Required, Done: r.Status == "completed"}
	}
	return out
}

// Advance invites whoever may act now, or queues finalisation. Call with the
// document row locked.
func Advance(ctx context.Context, d *shared.Deps, tx pgx.Tx, doc *Document) error {
	rs, err := Recipients(ctx, tx, doc.ID)
	if err != nil {
		return err
	}
	active, finished := domain.Plan(participants(rs))
	if finished {
		return d.Enqueue(ctx, tx, shared.FinalizeArgs{DocumentID: doc.ID})
	}
	for _, rc := range rs {
		if rc.Status == "pending" && slices.Contains(active, rc.ID.String()) {
			if _, err := tx.Exec(ctx, `UPDATE recipients SET status='notified', notified_at=now() WHERE id=$1`, rc.ID); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, doc.OrgID, &doc.ID, "signing.invited", audit.System, map[string]any{"recipient_id": rc.ID, "email": rc.Email}); err != nil {
				return err
			}
			if err := d.Enqueue(ctx, tx, shared.EmailArgs{Template: "signing_invite", Ref: rc.ID}); err != nil {
				return err
			}
		}
	}
	return nil
}

func (m *Module) send(w http.ResponseWriter, r *http.Request) error {
	err := m.mutate(r, permissions.DocumentsSend, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if err := editable(d); err != nil {
			return err
		}
		rs, err := Recipients(r.Context(), tx, d.ID)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(rs, func(x Recipient) bool { return x.Role != "cc" && x.Required }) {
			return httpx.E(422, "DOCUMENT_RECIPIENT_REQUIRED", "Add at least one required signer or approver.")
		}
		var unsigned string
		err = tx.QueryRow(r.Context(), `SELECT name FROM recipients r WHERE document_id=$1 AND role='signer' AND NOT EXISTS (SELECT 1 FROM fields f WHERE f.recipient_id=r.id AND f.type='signature') LIMIT 1`, d.ID).Scan(&unsigned)
		if err == nil {
			return httpx.E(422, "DOCUMENT_SIGNATURE_FIELD_REQUIRED", "Place a signature field for "+unsigned+".")
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		// Serialise sends per organisation so the plan limit cannot be raced.
		var plan string
		if err := tx.QueryRow(r.Context(), `SELECT CASE WHEN plan_expires_at IS NULL OR plan_expires_at>now() THEN plan ELSE 'free' END FROM organizations WHERE id=$1 FOR UPDATE`, d.OrgID).Scan(&plan); err != nil {
			return err
		}
		limit := MonthlySendLimit[plan]
		if !d.Livemode {
			limit = 100
		}
		var used int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM documents WHERE organization_id=$1 AND livemode=$2 AND sent_at >= date_trunc('month', now())`, d.OrgID, d.Livemode).Scan(&used); err != nil {
			return err
		}
		if limit > 0 && used >= limit {
			return httpx.E(402, "PLAN_LIMIT_REACHED", fmt.Sprintf("Your plan sends %d documents a month. Upgrade in Billing to send more.", limit))
		}
		if d.ExpiresAt == nil {
			t := time.Now().Add(30 * 24 * time.Hour)
			d.ExpiresAt = &t
		} else if d.ExpiresAt.Before(time.Now()) {
			return httpx.Invalid("The expiry date has passed. Choose a new one.")
		}
		if _, err := tx.Exec(r.Context(), `UPDATE documents SET sent_at=now(), expires_at=$2, verification_id=$3 WHERE id=$1`, d.ID, d.ExpiresAt, "dwv_"+crypto.Token(18)); err != nil {
			return err
		}
		if err := SetStatus(r.Context(), tx, d, domain.Sent, Actor(r, p), map[string]any{"sha256": d.OriginalSHA}); err != nil {
			return err
		}
		if err := m.D.Emit(r.Context(), tx, d.OrgID, d.Livemode, "document.sent", d.ID, map[string]any{"title": d.Title}); err != nil {
			return err
		}
		return Advance(r.Context(), m.D, tx, d)
	})
	if err != nil {
		return err
	}
	return m.get(w, r)
}

func (m *Module) void(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Reason string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	err := m.mutate(r, permissions.DocumentsSend, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if err := SetStatus(r.Context(), tx, d, domain.Voided, Actor(r, p), map[string]any{"reason": in.Reason}); err != nil {
			return err
		}
		return m.D.Emit(r.Context(), tx, d.OrgID, d.Livemode, "document.voided", d.ID, map[string]any{"reason": in.Reason})
	})
	if err != nil {
		return err
	}
	return m.get(w, r)
}

func (m *Module) resend(w http.ResponseWriter, r *http.Request) error {
	err := m.mutate(r, permissions.DocumentsSend, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if !d.Status.InSigning() {
			return httpx.E(409, "DOCUMENT_INVALID_STATE", "Invitations can only be resent while signing is open.")
		}
		if !m.D.Limiter.Allow(r.Context(), "resend:"+d.ID.String(), 3, time.Hour) {
			return httpx.ErrRateLimited
		}
		rs, err := Recipients(r.Context(), tx, d.ID)
		if err != nil {
			return err
		}
		for _, rc := range rs {
			if rc.Status == "notified" || rc.Status == "viewed" {
				if err := m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "signing_invite", Ref: rc.ID}); err != nil {
					return err
				}
			}
		}
		return audit.Record(r.Context(), tx, d.OrgID, &d.ID, "signing.resent", Actor(r, p), nil)
	})
	if err != nil {
		return err
	}
	w.WriteHeader(202)
	return nil
}

func (m *Module) duplicate(w http.ResponseWriter, r *http.Request) error {
	p, src, err := m.scoped(r, m.D.DB, permissions.DocumentsWrite, false)
	if err != nil {
		return err
	}
	if src.OriginalSHA == nil {
		return httpx.E(409, "DOCUMENT_INVALID_STATE", "This document has no processed file to copy.")
	}
	id := uuid.New()
	key := fmt.Sprintf("documents/%s/%s/original.pdf", p.OrgID, id)
	if err := m.D.Store.CopyObject(r.Context(), src.OriginalKey, key); err != nil {
		return err
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO documents (id,organization_id,created_by,livemode,title,message,folder,status,original_key,original_sha256,size_bytes,pages,reminder_days)
			SELECT $3,organization_id,created_by,livemode,left(title,190)||' (copy)',message,folder,'ready',$4,original_sha256,size_bytes,pages,reminder_days FROM documents WHERE organization_id=$1 AND id=$2`, p.OrgID, src.ID, id, key); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, &id, "document.created", Actor(r, p), map[string]any{"copied_from": src.ID})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, map[string]any{"id": id})
	return nil
}

// delete removes documents that were never sent. Sent documents are evidence
// and can only be archived once closed.
func (m *Module) delete(w http.ResponseWriter, r *http.Request) error {
	var keys []string
	err := m.mutate(r, permissions.DocumentsWrite, func(tx pgx.Tx, p permissions.Principal, d *Document) error {
		if d.SentAt != nil {
			return SetStatus(r.Context(), tx, d, domain.Archived, Actor(r, p), nil)
		}
		if d.Status == domain.Processing {
			return httpx.E(409, "DOCUMENT_INVALID_STATE", "Wait for processing to finish.")
		}
		keys = []string{d.OriginalKey, quarantineKey(d)}
		if err := audit.Record(r.Context(), tx, d.OrgID, &d.ID, "document.deleted", Actor(r, p), nil); err != nil {
			return err
		}
		_, err := tx.Exec(r.Context(), `DELETE FROM documents WHERE id=$1`, d.ID)
		return err
	})
	if err != nil {
		return err
	}
	for _, k := range keys {
		if err := m.D.Store.DeleteObject(r.Context(), k); err != nil {
			return err
		}
	}
	w.WriteHeader(204)
	return nil
}

// PurgeAbandoned removes uploads that were started and never confirmed.
func PurgeAbandoned(ctx context.Context, d *shared.Deps) error {
	var stale []Document
	err := d.InTx(ctx, func(tx pgx.Tx) error {
		stale = stale[:0]
		rows, err := tx.Query(ctx, `DELETE FROM documents WHERE id IN (SELECT id FROM documents
			WHERE status IN ('draft','upload_pending') AND sent_at IS NULL AND updated_at < now()-interval '24 hours'
			LIMIT 200 FOR UPDATE SKIP LOCKED) RETURNING id,organization_id,original_key`)
		if err != nil {
			return err
		}
		var doc Document
		if _, err := pgx.ForEachRow(rows, []any{&doc.ID, &doc.OrgID, &doc.OriginalKey}, func() error { stale = append(stale, doc); return nil }); err != nil {
			return err
		}
		for _, doc := range stale {
			if err := audit.Record(ctx, tx, doc.OrgID, &doc.ID, "document.deleted", audit.System, map[string]any{"reason": "upload never completed"}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	for _, doc := range stale {
		for _, key := range []string{doc.OriginalKey, quarantineKey(&doc)} {
			if err := d.Store.DeleteObject(ctx, key); err != nil {
				return err
			}
		}
	}
	return nil
}

func (m *Module) download(w http.ResponseWriter, r *http.Request) error {
	p, d, err := m.scoped(r, m.D.DB, permissions.DocumentsRead, false)
	if err != nil {
		return err
	}
	kind := r.URL.Query().Get("kind")
	var key, name string
	switch {
	case kind == "original" && d.OriginalSHA != nil:
		key, name = d.OriginalKey, d.Title+".pdf"
	case kind == "completed" && d.DoneKey != nil:
		key, name = *d.DoneKey, d.Title+" (signed).pdf"
	case kind == "certificate" && d.CertKey != nil:
		key, name = *d.CertKey, d.Title+" (certificate).pdf"
	default:
		return httpx.NotFound("file")
	}
	// inline=1 is used by the viewer and is not counted as a download.
	if r.URL.Query().Get("inline") == "1" {
		name = ""
	} else if err := m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		return audit.Record(r.Context(), tx, d.OrgID, &d.ID, "document.downloaded", Actor(r, p), map[string]any{"kind": kind})
	}); err != nil {
		return err
	}
	url, err := m.D.Store.CreateDownloadURL(r.Context(), key, name, 5*time.Minute)
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]string{"url": url})
	return nil
}

func (m *Module) auditTrail(w http.ResponseWriter, r *http.Request) error {
	p, d, err := m.scoped(r, m.D.DB, permissions.DocumentsRead, false)
	if err != nil {
		return err
	}
	events, intact, err := audit.ForDocument(r.Context(), m.D.DB, p.OrgID, d.ID)
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": events, "chain_intact": intact})
	return nil
}
