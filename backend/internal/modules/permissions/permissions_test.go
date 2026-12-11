package permissions

import (
	"context"
	"testing"
)

func TestRolePolicy(t *testing.T) {
	cases := []struct {
		role string
		perm Permission
		want bool
	}{
		{"owner", BillingManage, true}, {"admin", BillingManage, false}, {"viewer", DocumentsWrite, false},
		{"member", DocumentsSend, true}, {"member", MembersManage, false}, {"billing_admin", DocumentsRead, false}, {"nonsense", DocumentsRead, false},
	}
	for _, c := range cases {
		p := Principal{Scopes: ForRole(c.role)}
		_, err := Require(With(context.Background(), p), c.perm)
		if (err == nil) != c.want {
			t.Errorf("%s %s: got %v", c.role, c.perm, err)
		}
	}
}
