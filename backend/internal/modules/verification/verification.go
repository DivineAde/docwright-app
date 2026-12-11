// Package verification is the public integrity check. It never returns document
// contents, titles or full personal details.
package verification

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct{ D *shared.Deps }

var shaPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

func (m *Module) Routes(r chi.Router) {
	r.With(m.D.Limiter.PerIP("verify", 30, time.Minute)).Post("/verification/check", httpx.Handler(m.check))
}

func mask(name string) string {
	parts := strings.Fields(name)
	for i, p := range parts {
		r, _ := utf8.DecodeRuneInString(p)
		parts[i] = string(r) + "***"
	}
	return strings.Join(parts, " ")
}

type Signer struct {
	Name        string     `json:"name"`
	Role        string     `json:"role"`
	CompletedAt *time.Time `json:"completed_at"`
}

type Result struct {
	Found          bool       `json:"found"`
	Status         string     `json:"status,omitempty"`
	VerificationID string     `json:"verification_id,omitempty"`
	SentBy         string     `json:"sent_by,omitempty"`
	CompletedAt    *time.Time `json:"completed_at,omitempty"`
	CompletedSHA   *string    `json:"completed_sha256,omitempty"`
	// FileMatch is "signed", "certificate", "original" or "none"; empty when no hash was given.
	FileMatch   string   `json:"file_match,omitempty"`
	ChainIntact bool     `json:"audit_chain_intact"`
	TestMode    bool     `json:"test_mode"`
	Signers     []Signer `json:"signers,omitempty"`
}

func (m *Module) check(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		ID  string `json:"verification_id"`
		SHA string `json:"sha256"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.ID, in.SHA = strings.TrimSpace(in.ID), strings.ToLower(strings.TrimSpace(in.SHA))
	if in.SHA != "" && !shaPattern.MatchString(in.SHA) {
		return httpx.Invalid("The file hash must be a SHA-256 value.")
	}
	if in.ID == "" && in.SHA == "" {
		return httpx.Invalid("Enter a verification ID or choose a file.")
	}
	ctx := r.Context()
	var (
		doc, org uuid.UUID
		res      Result
		original *string
		live     bool
	)
	err := m.D.DB.QueryRow(ctx, `SELECT d.id,d.organization_id,d.status,d.verification_id,o.name,d.completed_at,d.completed_sha256,d.original_sha256,d.livemode
		FROM documents d JOIN organizations o ON o.id=d.organization_id
		WHERE d.verification_id IS NOT NULL AND (CASE WHEN $1<>'' THEN d.verification_id=$1 ELSE d.completed_sha256=$2
			OR d.id IN (SELECT document_id FROM audit_events WHERE metadata->>'certificate_sha256'=$2) END) LIMIT 1`, in.ID, in.SHA).
		Scan(&doc, &org, &res.Status, &res.VerificationID, &res.SentBy, &res.CompletedAt, &res.CompletedSHA, &original, &live)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.JSON(w, 200, Result{Found: false})
		return nil
	}
	if err != nil {
		return err
	}
	res.Found, res.TestMode = true, !live
	events, intact, err := audit.ForDocument(ctx, m.D.DB, org, doc)
	if err != nil {
		return err
	}
	res.ChainIntact = intact
	if in.SHA != "" {
		res.FileMatch = "none"
		certSHA := ""
		for _, e := range events {
			if v, ok := e.Metadata["certificate_sha256"].(string); ok {
				certSHA = v
			}
		}
		switch {
		case res.CompletedSHA != nil && in.SHA == *res.CompletedSHA:
			res.FileMatch = "signed"
		case in.SHA == certSHA:
			res.FileMatch = "certificate"
		case original != nil && in.SHA == *original:
			res.FileMatch = "original"
		}
	}
	rows, err := m.D.DB.Query(ctx, `SELECT name,role,completed_at FROM recipients WHERE document_id=$1 AND role<>'cc' ORDER BY signing_order`, doc)
	if err != nil {
		return err
	}
	var s Signer
	if _, err := pgx.ForEachRow(rows, []any{&s.Name, &s.Role, &s.CompletedAt}, func() error {
		res.Signers = append(res.Signers, Signer{mask(s.Name), s.Role, s.CompletedAt})
		s = Signer{}
		return nil
	}); err != nil {
		return err
	}
	httpx.JSON(w, 200, res)
	return nil
}
