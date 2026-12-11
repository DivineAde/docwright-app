// Package organizations owns tenants, membership and invitations.
package organizations

import (
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/identity"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct{ D *shared.Deps }

func actor(r *http.Request, p permissions.Principal) audit.Actor {
	return audit.Actor{Type: p.ActorType, ID: p.ActorID.String(), Label: p.Label, IP: httpx.ClientIP(r), UserAgent: r.UserAgent()}
}

// AccountRoutes are available to any signed-in user.
func (m *Module) AccountRoutes(r chi.Router) {
	r.Get("/organizations", httpx.Handler(m.list))
	r.Post("/organizations", httpx.Handler(m.create))
	r.Post("/invitations/accept", httpx.Handler(m.accept))
}

// Routes are scoped to the organisation in the X-Organization-ID header.
func (m *Module) Routes(r chi.Router) {
	r.Get("/organization", httpx.Handler(m.get))
	r.Patch("/organization", httpx.Handler(m.update))
	r.Get("/organization/members", httpx.Handler(m.members))
	r.Patch("/organization/members/{userID}", httpx.Handler(m.changeRole))
	r.Delete("/organization/members/{userID}", httpx.Handler(m.remove))
	r.Post("/organization/invitations", httpx.Handler(m.invite))
	r.Post("/organization/transfer-ownership", httpx.Handler(m.transfer))
}

type orgRow struct {
	ID   uuid.UUID `json:"id" db:"id"`
	Name string    `json:"name" db:"name"`
	Role string    `json:"role" db:"role"`
	Plan string    `json:"plan" db:"plan"`
}

func (m *Module) list(w http.ResponseWriter, r *http.Request) error {
	u, _ := identity.FromContext(r.Context())
	rows, err := m.D.DB.Query(r.Context(), `SELECT o.id,o.name,m.role,o.plan FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE m.user_id=$1 ORDER BY o.created_at`, u.ID)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[orgRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list})
	return nil
}

func validName(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" || len(s) > 120 {
		return "", httpx.Invalid("Enter a name of up to 120 characters.")
	}
	return s, nil
}

func (m *Module) create(w http.ResponseWriter, r *http.Request) error {
	u, _ := identity.FromContext(r.Context())
	var in struct{ Name string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	name, err := validName(in.Name)
	if err != nil {
		return err
	}
	id := uuid.New()
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO organizations (id,name) VALUES ($1,$2)`, id, name); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO organization_members (organization_id,user_id,role) VALUES ($1,$2,'owner')`, id, u.ID); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, id, nil, "organization.created", audit.Actor{Type: "user", ID: u.ID.String(), Label: u.Email}, nil)
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, orgRow{ID: id, Name: name, Role: "owner", Plan: "free"})
	return nil
}

func (m *Module) get(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.MembersRead)
	if err != nil {
		return err
	}
	var out struct {
		ID      uuid.UUID `json:"id"`
		Name    string    `json:"name"`
		Color   string    `json:"brand_color"`
		Plan    string    `json:"plan"`
		Origins []string  `json:"allowed_embed_origins"`
	}
	if err := m.D.DB.QueryRow(r.Context(), `SELECT id,name,brand_color,plan,allowed_embed_origins FROM organizations WHERE id=$1`, p.OrgID).
		Scan(&out.ID, &out.Name, &out.Color, &out.Plan, &out.Origins); err != nil {
		return err
	}
	httpx.JSON(w, 200, out)
	return nil
}

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// ValidOrigin accepts scheme://host[:port] with https, or http on localhost.
func ValidOrigin(s string) bool {
	u, err := url.Parse(s)
	if err != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil || strings.ContainsAny(s, " ;,*'\"") {
		return false
	}
	return u.Scheme == "https" || (u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1"))
}

func (m *Module) update(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.OrgManage)
	if err != nil {
		return err
	}
	var in struct {
		Name    string   `json:"name"`
		Color   string   `json:"brand_color"`
		Origins []string `json:"allowed_embed_origins"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	name, err := validName(in.Name)
	if err != nil {
		return err
	}
	if !hexColor.MatchString(in.Color) {
		return httpx.Invalid("Brand colour must look like #1F3FD1.")
	}
	if len(in.Origins) > 20 {
		return httpx.Invalid("Allow at most 20 embedding origins.")
	}
	if in.Origins == nil {
		in.Origins = []string{}
	}
	for _, o := range in.Origins {
		if !ValidOrigin(o) {
			return httpx.Invalid("Each origin must look like https://app.example.com.")
		}
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `UPDATE organizations SET name=$2,brand_color=$3,allowed_embed_origins=$4 WHERE id=$1`, p.OrgID, name, in.Color, in.Origins); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "organization.updated", actor(r, p), map[string]any{"origins": in.Origins})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

type memberRow struct {
	UserID uuid.UUID `json:"user_id" db:"user_id"`
	Name   string    `json:"name" db:"name"`
	Email  string    `json:"email" db:"email"`
	Role   string    `json:"role" db:"role"`
}

type inviteRow struct {
	ID        uuid.UUID `json:"id" db:"id"`
	Email     string    `json:"email" db:"email"`
	Role      string    `json:"role" db:"role"`
	ExpiresAt time.Time `json:"expires_at" db:"expires_at"`
}

func (m *Module) members(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.MembersRead)
	if err != nil {
		return err
	}
	rows, err := m.D.DB.Query(r.Context(), `SELECT u.id user_id,u.name,u.email,m.role FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 ORDER BY m.created_at`, p.OrgID)
	if err != nil {
		return err
	}
	members, err := pgx.CollectRows(rows, pgx.RowToStructByName[memberRow])
	if err != nil {
		return err
	}
	rows, err = m.D.DB.Query(r.Context(), `SELECT id,email,role,expires_at FROM organization_invitations WHERE organization_id=$1 AND accepted_at IS NULL AND expires_at>now() ORDER BY created_at`, p.OrgID)
	if err != nil {
		return err
	}
	invites, err := pgx.CollectRows(rows, pgx.RowToStructByName[inviteRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": members, "invitations": invites})
	return nil
}

func assignable(role string) error {
	if !permissions.ValidRole(role) || role == "owner" {
		return httpx.Invalid("Choose a role. Ownership is moved with a transfer.")
	}
	return nil
}

func (m *Module) invite(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.MembersManage)
	if err != nil {
		return err
	}
	var in struct{ Email, Role string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email, err := identity.NormalizeEmail(in.Email)
	if err != nil {
		return err
	}
	if err := assignable(in.Role); err != nil {
		return err
	}
	id := uuid.New()
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `DELETE FROM organization_invitations WHERE organization_id=$1 AND email=$2 AND accepted_at IS NULL`, p.OrgID, email); err != nil {
			return err
		}
		// The usable token is minted by the email worker.
		if _, err := tx.Exec(r.Context(), `INSERT INTO organization_invitations (id,organization_id,email,role,token_hash,invited_by,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
			id, p.OrgID, email, in.Role, crypto.Token(32), p.UserID, time.Now().Add(7*24*time.Hour)); err != nil {
			return err
		}
		if err := audit.Record(r.Context(), tx, p.OrgID, nil, "member.invited", actor(r, p), map[string]any{"email": email, "role": in.Role}); err != nil {
			return err
		}
		return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "org_invitation", Ref: id})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, map[string]any{"id": id})
	return nil
}

func (m *Module) accept(w http.ResponseWriter, r *http.Request) error {
	u, _ := identity.FromContext(r.Context())
	var in struct{ Token string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var org uuid.UUID
	err := m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		var role string
		err := tx.QueryRow(r.Context(), `UPDATE organization_invitations SET accepted_at=now() WHERE token_hash=$1 AND email=$2 AND accepted_at IS NULL AND expires_at>now() RETURNING organization_id,role`,
			crypto.SHA256Hex([]byte(in.Token)), u.Email).Scan(&org, &role)
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.E(400, "INVITATION_INVALID", "This invitation has expired or was sent to a different address.")
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO organization_members (organization_id,user_id,role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, org, u.ID, role); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, org, nil, "member.joined", audit.Actor{Type: "user", ID: u.ID.String(), Label: u.Email}, map[string]any{"role": role})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"organization_id": org})
	return nil
}

// mutateMember changes or removes a non-owner member.
func (m *Module) mutateMember(r *http.Request, p permissions.Principal, sql, action string, args ...any) error {
	target, err := uuid.Parse(chi.URLParam(r, "userID"))
	if err != nil {
		return httpx.NotFound("member")
	}
	return m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), sql, append([]any{p.OrgID, target}, args...)...)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return httpx.NotFound("member")
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, action, actor(r, p), map[string]any{"user_id": target})
	})
}

func (m *Module) changeRole(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.MembersManage)
	if err != nil {
		return err
	}
	var in struct{ Role string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := assignable(in.Role); err != nil {
		return err
	}
	if err := m.mutateMember(r, p, `UPDATE organization_members SET role=$3 WHERE organization_id=$1 AND user_id=$2 AND role<>'owner'`, "member.role_changed", in.Role); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) remove(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.MembersManage)
	if err != nil {
		return err
	}
	if err := m.mutateMember(r, p, `DELETE FROM organization_members WHERE organization_id=$1 AND user_id=$2 AND role<>'owner'`, "member.removed"); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) transfer(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.OrgManage)
	if err != nil {
		return err
	}
	if p.Role != "owner" {
		return permissions.Denied
	}
	var in struct {
		UserID uuid.UUID `json:"user_id"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `UPDATE organization_members SET role='admin' WHERE organization_id=$1 AND user_id=$2`, p.OrgID, p.UserID); err != nil {
			return err
		}
		tag, err := tx.Exec(r.Context(), `UPDATE organization_members SET role='owner' WHERE organization_id=$1 AND user_id=$2`, p.OrgID, in.UserID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return httpx.NotFound("member")
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "organization.ownership_transferred", actor(r, p), map[string]any{"to": in.UserID})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}
