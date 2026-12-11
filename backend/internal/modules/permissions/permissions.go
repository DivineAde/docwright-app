// Package permissions is the single place authorisation policy is defined.
package permissions

import (
	"context"
	"slices"

	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/google/uuid"
)

type Permission string

const (
	DocumentsRead  Permission = "documents:read"
	DocumentsWrite Permission = "documents:write"
	DocumentsSend  Permission = "documents:send"
	TemplatesRead  Permission = "templates:read"
	TemplatesWrite Permission = "templates:write"
	MembersRead    Permission = "members:read"
	MembersManage  Permission = "members:manage"
	OrgManage      Permission = "organization:manage"
	BillingManage  Permission = "billing:manage"
	APIKeysManage  Permission = "api_keys:manage"
	WebhooksManage Permission = "webhooks:manage"
	AuditRead      Permission = "audit:read"
)

var roles = map[string][]Permission{
	"owner":         {DocumentsRead, DocumentsWrite, DocumentsSend, TemplatesRead, TemplatesWrite, MembersRead, MembersManage, OrgManage, BillingManage, APIKeysManage, WebhooksManage, AuditRead},
	"admin":         {DocumentsRead, DocumentsWrite, DocumentsSend, TemplatesRead, TemplatesWrite, MembersRead, MembersManage, OrgManage, APIKeysManage, WebhooksManage, AuditRead},
	"manager":       {DocumentsRead, DocumentsWrite, DocumentsSend, TemplatesRead, TemplatesWrite, MembersRead, AuditRead},
	"member":        {DocumentsRead, DocumentsWrite, DocumentsSend, TemplatesRead, MembersRead},
	"viewer":        {DocumentsRead, TemplatesRead, MembersRead},
	"billing_admin": {BillingManage, MembersRead},
}

// KeyScopes are the permissions an API key may be granted.
var KeyScopes = []Permission{DocumentsRead, DocumentsWrite, DocumentsSend, TemplatesRead, TemplatesWrite, WebhooksManage, AuditRead}

func ValidRole(r string) bool { _, ok := roles[r]; return ok }

func ForRole(r string) []Permission { return roles[r] }

// Principal is an authenticated member or API key acting inside one organisation.
type Principal struct {
	ActorType string // "user" or "api_key"
	ActorID   uuid.UUID
	Label     string
	UserID    uuid.UUID // zero for API keys
	OrgID     uuid.UUID
	Role      string
	Scopes    []Permission
	Livemode  bool
}

func (p Principal) Can(perm Permission) bool { return slices.Contains(p.Scopes, perm) }

type ctxKey struct{}

func With(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, ctxKey{}, p)
}

var Denied = httpx.E(403, "ORGANIZATION_ACCESS_DENIED", "You do not have permission to do this.")

// Require returns the principal if it holds the permission.
func Require(ctx context.Context, perm Permission) (Principal, error) {
	p, ok := ctx.Value(ctxKey{}).(Principal)
	if !ok {
		return Principal{}, httpx.E(401, "AUTH_SESSION_EXPIRED", "Sign in to continue.")
	}
	if !p.Can(perm) {
		return Principal{}, Denied
	}
	return p, nil
}

// FromContext returns the principal without checking a permission.
func FromContext(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(ctxKey{}).(Principal)
	return p, ok
}
