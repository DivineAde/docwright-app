package signing

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/documents/domain"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/pdf"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type evidence struct {
	ID        uuid.UUID  `db:"id"`
	Name      string     `db:"name"`
	Email     string     `db:"email"`
	Role      string     `db:"role"`
	Order     int        `db:"signing_order"`
	Status    string     `db:"status"`
	Method    *string    `db:"signature_method"`
	Auth      *string    `db:"auth_method"`
	IP        *string    `db:"ip"`
	Completed *time.Time `db:"completed_at"`
	Sig       []byte     `db:"signature_png"`
	Initials  []byte     `db:"initials_png"`
	Required  bool       `db:"required"`
}

func str(s *string) string {
	if s == nil {
		return "-"
	}
	return *s
}

// Finalize produces the signed PDF and certificate. Running it again after
// success does nothing; running it again after a crash overwrites the same keys.
func (m *Module) Finalize(ctx context.Context, id uuid.UUID) error {
	var org uuid.UUID
	if err := m.D.DB.QueryRow(ctx, `SELECT organization_id FROM documents WHERE id=$1`, id).Scan(&org); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}
	// The row lock is held throughout so a void or expiry cannot interleave.
	return m.D.InTx(ctx, func(tx pgx.Tx) error {
		d, err := documents.Load(ctx, tx, org, id, true)
		if err != nil || !d.Status.InSigning() {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT id,name,email,role,signing_order,status,signature_method,auth_method,ip,completed_at,signature_png,initials_png,required FROM recipients WHERE document_id=$1 ORDER BY signing_order,email`, id)
		if err != nil {
			return err
		}
		people, err := pgx.CollectRows(rows, pgx.RowToStructByName[evidence])
		if err != nil {
			return err
		}
		byID := map[uuid.UUID]evidence{}
		parts := []domain.Participant{}
		for _, p := range people {
			byID[p.ID] = p
			parts = append(parts, domain.Participant{ID: p.ID.String(), Role: p.Role, Order: p.Order, Required: p.Required, Done: p.Status == "completed"})
		}
		if _, finished := domain.Plan(parts); !finished {
			return nil
		}
		original, err := m.D.Store.GetObject(ctx, d.OriginalKey, pdf.MaxBytes)
		if err != nil {
			return err
		}
		if d.OriginalSHA == nil || crypto.SHA256Hex(original) != *d.OriginalSHA {
			return fmt.Errorf("document %s: stored original does not match its recorded hash", id)
		}
		fields, err := documents.Fields(ctx, tx, id)
		if err != nil {
			return err
		}
		var stamps []pdf.Stamp
		for _, f := range fields {
			if f.Value == nil || *f.Value == "" {
				continue
			}
			s := pdf.Stamp{Page: f.Page, X: f.X, Y: f.Y, W: f.W, H: f.H, Text: *f.Value, Multiline: f.Type == "multiline" || f.Type == "address"}
			switch f.Type {
			case "signature":
				s.PNG = byID[f.RecipientID].Sig
			case "initials":
				s.PNG = byID[f.RecipientID].Initials
			case "checkbox":
				s.Text = "✓"
			}
			stamps = append(stamps, s)
		}
		signed, err := pdf.Apply(original, d.Pages, stamps)
		if err != nil {
			return err
		}
		signedSHA := crypto.SHA256Hex(signed)

		events, intact, err := audit.ForDocument(ctx, tx, org, id)
		if err != nil {
			return err
		}
		if !intact {
			return fmt.Errorf("document %s: audit chain failed verification", id)
		}
		var orgName string
		if err := tx.QueryRow(ctx, `SELECT name FROM organizations WHERE id=$1`, org).Scan(&orgName); err != nil {
			return err
		}
		now := time.Now().UTC()
		record := [][2]string{
			{"Verification ID", str(d.VerifyID)}, {"Sent by", orgName}, {"Document ID", d.ID.String()}, {"Pages", strconv.Itoa(len(d.Pages))},
			{"Original SHA-256", *d.OriginalSHA}, {"Signed SHA-256", signedSHA}, {"Completed (UTC)", now.Format(time.RFC3339)},
			{"Verify at", m.D.Cfg.AppURL + "/verify?id=" + str(d.VerifyID)},
		}
		if !d.Livemode {
			record = append([][2]string{{"TEST MODE", "This document was created with a test key and has no legal effect."}}, record...)
		}
		sections := []pdf.Section{{Title: "Document", Rows: record}}
		for _, p := range people {
			if p.Role == "cc" {
				continue
			}
			when := "Did not sign (optional)"
			if p.Completed != nil {
				when = p.Completed.UTC().Format(time.RFC3339)
			}
			sections = append(sections, pdf.Section{Title: p.Name + " (" + p.Role + ")", Rows: [][2]string{
				{"Email", p.Email}, {"Signing step", strconv.Itoa(p.Order)}, {"Verified by", strings.ReplaceAll(str(p.Auth), "_", " ")},
				{"Signature type", str(p.Method)}, {"Completed (UTC)", when}, {"IP address", str(p.IP)},
			}})
		}
		timeline := pdf.Section{Title: "Audit trail"}
		for _, e := range events {
			timeline.Rows = append(timeline.Rows, [2]string{e.CreatedAt.Format("2006-01-02 15:04:05"), e.Action + "  by " + e.ActorLabel})
		}
		last := events[len(events)-1].Hash
		timeline.Rows = append(timeline.Rows, [2]string{"Chain head", last})
		cert, err := pdf.Certificate(d.Title, append(sections, timeline))
		if err != nil {
			return err
		}
		base := fmt.Sprintf("documents/%s/%s/", org, id)
		doneKey, certKey := base+"completed.pdf", base+"certificate.pdf"
		if err := m.D.Store.PutObject(ctx, doneKey, "application/pdf", signed); err != nil {
			return err
		}
		if err := m.D.Store.PutObject(ctx, certKey, "application/pdf", cert); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE documents SET completed_key=$2, certificate_key=$3, completed_sha256=$4, completed_at=$5 WHERE id=$1`, id, doneKey, certKey, signedSHA, now); err != nil {
			return err
		}
		if err := documents.SetStatus(ctx, tx, &d, domain.Completed, audit.System, map[string]any{"completed_sha256": signedSHA, "certificate_sha256": crypto.SHA256Hex(cert)}); err != nil {
			return err
		}
		if err := m.D.Emit(ctx, tx, org, d.Livemode, "document.completed", id, map[string]any{"sha256": signedSHA, "verification_id": d.VerifyID}); err != nil {
			return err
		}
		for _, p := range people {
			if err := m.D.Enqueue(ctx, tx, shared.EmailArgs{Template: "completed", Ref: p.ID}); err != nil {
				return err
			}
		}
		return m.D.Enqueue(ctx, tx, shared.EmailArgs{Template: "completed_owner", Ref: id})
	})
}
