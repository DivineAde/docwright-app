package crypto

import (
	"testing"
	"time"
)

func TestPassword(t *testing.T) {
	h := HashPassword("correct horse battery")
	if !VerifyPassword(h, "correct horse battery") || VerifyPassword(h, "wrong") {
		t.Fatal("password verification is wrong")
	}
}

func TestTOTPMatchesRFC6238(t *testing.T) {
	secret := b32.EncodeToString([]byte("12345678901234567890"))
	for unix, want := range map[int64]string{59: "287082", 1111111109: "081804", 2000000000: "279037"} {
		got, err := TOTPCode(secret, unix/30)
		if err != nil || got != want {
			t.Fatalf("t=%d got %s want %s (%v)", unix, got, want, err)
		}
		step, ok := VerifyTOTP(secret, want, time.Unix(unix, 0), 0)
		if !ok {
			t.Fatal("valid code rejected")
		}
		if _, again := VerifyTOTP(secret, want, time.Unix(unix, 0), step); again {
			t.Fatal("replayed code accepted")
		}
	}
}

func TestSealRoundTrip(t *testing.T) {
	key := make([]byte, 32)
	c, err := Seal(key, []byte("secret"))
	if err != nil {
		t.Fatal(err)
	}
	p, err := Open(key, c)
	if err != nil || string(p) != "secret" {
		t.Fatal("round trip failed")
	}
	c[len(c)-1] ^= 1
	if _, err := Open(key, c); err == nil {
		t.Fatal("tampered ciphertext accepted")
	}
}
