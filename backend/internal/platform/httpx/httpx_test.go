package httpx

import (
	"net/http"
	"testing"
)

func TestForwardedForIgnoresCallerSuppliedEntries(t *testing.T) {
	r := &http.Request{Header: http.Header{}}
	r.Header.Set("X-Forwarded-For", "6.6.6.6, 203.0.113.9, 10.0.0.1")
	if ip, ok := ForwardedFor(r, 2); !ok || ip != "203.0.113.9" {
		t.Fatal(ip, ok)
	}
	for _, hops := range []int{0, 4} {
		if ip, ok := ForwardedFor(r, hops); ok {
			t.Fatal("trusted", hops, ip)
		}
	}
}
