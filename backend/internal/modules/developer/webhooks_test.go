package developer

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
)

func TestPublicAddress(t *testing.T) {
	for ip, want := range map[string]bool{
		"8.8.8.8": true, "2606:4700::1111": true, "127.0.0.1": false, "10.1.2.3": false, "192.168.1.1": false,
		"169.254.169.254": false, "100.64.0.1": false, "::1": false, "::ffff:127.0.0.1": false, "fd00::1": false, "0.0.0.0": false,
	} {
		if PublicAddress(netip.MustParseAddr(ip)) != want {
			t.Errorf("%s: want %v", ip, want)
		}
	}
}

func TestSafeClientBlocksLoopback(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Error("request reached loopback") }))
	defer s.Close()
	_, err := SafeClient(false).Post(s.URL, "application/json", strings.NewReader("{}"))
	if err == nil {
		t.Fatal("expected the dial to be refused")
	}
}

func TestSignatureIsStable(t *testing.T) {
	got := Signature([]byte("whsec_x"), 1700000000, []byte(`{"a":1}`))
	if !strings.HasPrefix(got, "t=1700000000,v1=") || len(got) != len("t=1700000000,v1=")+64 {
		t.Fatal(got)
	}
	if got == Signature([]byte("whsec_y"), 1700000000, []byte(`{"a":1}`)) {
		t.Fatal("secret not used")
	}
}
