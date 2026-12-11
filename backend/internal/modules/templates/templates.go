// Package templates saves a prepared document's layout for reuse.
package templates

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/identity"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/platform/pdf"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct{ D *shared.Deps }

type Role struct {
	Label string `json:"label"`
	Role  string `json:"role"`
	Order int    `json:"signing_order"`
}

type Field struct {
	RoleIndex int `json:"role_index"`
	documents.Field
}

type Template struct {
	ID        uuid.UUID  `json:"id" db:"id"`
	Name      string     `json:"name" db:"name"`
	Pages     []pdf.Page `json:"pages" db:"pages"`
	Roles     []Role     `json:"roles" db:"roles"`
	Fields    []Field    `json:"fields" db:"fields"`
	CreatedAt time.Time  `json:"created_at" db:"created_at"`
}

const columns = `id,name,pages,roles,fields,created_at`

func (m *Module) Routes(r chi.Router, idempotent func(http.Handler) http.Handler) {
	h := httpx.Handler
	r.Get("/templates", h(m.list))
	r.Post("/templates", h(m.create))
	r.With(idempotent).Post("/templates/{id}/use", h(m.use))
	r.Delete("/templates/{id}", h(m.delete))
}

func (m *Module) list(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.TemplatesRead)
	if err != nil {
		return err
	}
	rows, err := m.D.DB.Query(r.Context(), `SELECT `+columns+` FROM templates WHERE organization_id=$1 ORDER BY created_at DESC`, p.OrgID)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[Template])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list})
	return nil
}

func (m *Module) create(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.TemplatesWrite)
	if err != nil {
		return err
	}
	var in struct {
		Name       string    `json:"name"`
		DocumentID uuid.UUID `json:"document_id"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 160 {
		return httpx.Invalid("Name the template.")
	}
	d, err := documents.Load(r.Context(), m.D.DB, p.OrgID, in.DocumentID, false)
	if err != nil {
		return err
	}
	if d.OriginalSHA == nil {
		return httpx.E(409, "DOCUMENT_INVALID_STATE", "This document has no processed file.")
	}
	rs, err := documents.Recipients(r.Context(), m.D.DB, d.ID)
	if err != nil {
		return err
	}
	fs, err := documents.Fields(r.Context(), m.D.DB, d.ID)
	if err != nil {
		return err
	}
	if len(rs) == 0 {
		return httpx.Invalid("Add recipients before saving a template; they become its roles.")
	}
	roles, index := []Role{}, map[uuid.UUID]int{}
	for i, rc := range rs {
		index[rc.ID] = i
		roles = append(roles, Role{Label: fmt.Sprintf("%s %d", strings.ToUpper(rc.Role[:1])+rc.Role[1:], i+1), Role: rc.Role, Order: rc.Order})
	}
	fields := []Field{}
	for _, f := range fs {
		i := index[f.RecipientID]
		f.ID, f.RecipientID = uuid.Nil, uuid.Nil
		if f.Type != "readonly" {
			f.Value = nil
		}
		fields = append(fields, Field{i, f})
	}
	id := uuid.New()
	key := fmt.Sprintf("templates/%s/%s.pdf", p.OrgID, id)
	if err := m.D.Store.CopyObject(r.Context(), d.OriginalKey, key); err != nil {
		return err
	}
	var creator *uuid.UUID
	if p.UserID != uuid.Nil {
		creator = &p.UserID
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO templates (id,organization_id,name,file_key,sha256,size_bytes,pages,roles,fields,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
			id, p.OrgID, in.Name, key, d.OriginalSHA, d.Size, d.Pages, roles, fields, creator); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "template.created", documents.Actor(r, p), map[string]any{"template_id": id})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, map[string]any{"id": id})
	return nil
}

func (m *Module) use(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.DocumentsWrite)
	if err != nil {
		return err
	}
	if _, err := permissions.Require(r.Context(), permissions.TemplatesRead); err != nil {
		return err
	}
	var in struct {
		Title      string `json:"title"`
		Recipients []struct {
			Name  string `json:"name"`
			Email string `json:"email"`
		} `json:"recipients"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	tid, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return httpx.NotFound("template")
	}
	var t Template
	var key, sha string
	var size int64
	err = m.D.DB.QueryRow(r.Context(), `SELECT name,pages,roles,fields,file_key,sha256,size_bytes FROM templates WHERE id=$1 AND organization_id=$2`, tid, p.OrgID).
		Scan(&t.Name, &t.Pages, &t.Roles, &t.Fields, &key, &sha, &size)
	if errors.Is(err, pgx.ErrNoRows) {
		return httpx.NotFound("template")
	}
	if err != nil {
		return err
	}
	if len(in.Recipients) != len(t.Roles) {
		return httpx.Invalid(fmt.Sprintf("This template needs %d recipients.", len(t.Roles)))
	}
	if strings.TrimSpace(in.Title) == "" {
		in.Title = t.Name
	}
	id := uuid.New()
	docKey := fmt.Sprintf("documents/%s/%s/original.pdf", p.OrgID, id)
	if err := m.D.Store.CopyObject(r.Context(), key, docKey); err != nil {
		return err
	}
	var creator *uuid.UUID
	if p.UserID != uuid.Nil {
		creator = &p.UserID
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		ctx := r.Context()
		if _, err := tx.Exec(ctx, `INSERT INTO documents (id,organization_id,created_by,livemode,title,status,original_key,original_sha256,size_bytes,pages) VALUES ($1,$2,$3,$4,$5,'ready',$6,$7,$8,$9)`,
			id, p.OrgID, creator, p.Livemode, in.Title, docKey, sha, size, t.Pages); err != nil {
			return err
		}
		ids := make([]uuid.UUID, len(t.Roles))
		for i, role := range t.Roles {
			email, err := identity.NormalizeEmail(in.Recipients[i].Email)
			if err != nil {
				return err
			}
			if strings.TrimSpace(in.Recipients[i].Name) == "" {
				return httpx.Invalid("Every recipient needs a name.")
			}
			ids[i] = uuid.New()
			tag, err := tx.Exec(ctx, `INSERT INTO recipients (id,organization_id,document_id,name,email,role,signing_order) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (document_id,email) DO NOTHING`,
				ids[i], p.OrgID, id, strings.TrimSpace(in.Recipients[i].Name), email, role.Role, role.Order)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				return httpx.Invalid("Each recipient needs a different email address.")
			}
		}
		for _, f := range t.Fields {
			if _, err := tx.Exec(ctx, `INSERT INTO fields (id,organization_id,document_id,recipient_id,type,label,page,x,y,w,h,required,options,value) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
				uuid.New(), p.OrgID, id, ids[f.RoleIndex], f.Type, f.Label, f.Page, f.X, f.Y, f.W, f.H, f.Required, append([]string{}, f.Options...), f.Value); err != nil {
				return err
			}
		}
		if err := audit.Record(ctx, tx, p.OrgID, &id, "document.created", documents.Actor(r, p), map[string]any{"template_id": tid}); err != nil {
			return err
		}
		return m.D.Emit(ctx, tx, p.OrgID, p.Livemode, "document.created", id, map[string]any{"title": in.Title})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, map[string]any{"id": id})
	return nil
}

func (m *Module) delete(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.TemplatesWrite)
	if err != nil {
		return err
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return httpx.NotFound("template")
	}
	var key string
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `DELETE FROM templates WHERE id=$1 AND organization_id=$2 RETURNING file_key`, id, p.OrgID).Scan(&key)
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.NotFound("template")
		}
		if err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "template.deleted", documents.Actor(r, p), map[string]any{"template_id": id})
	})
	if err != nil {
		return err
	}
	if err := m.D.Store.DeleteObject(r.Context(), key); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}
