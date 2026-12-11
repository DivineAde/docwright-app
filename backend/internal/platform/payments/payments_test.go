package payments

import (
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPaystackWebhookSignature(t *testing.T) {
	p := &Paystack{Secret: "sk_test"}
	body := []byte(`{"event":"charge.success","data":{"reference":"r1"}}`)
	m := hmac.New(sha512.New, []byte("sk_test"))
	m.Write(body)
	h := http.Header{}
	h.Set("x-paystack-signature", hex.EncodeToString(m.Sum(nil)))
	key, ref, err := p.HandleWebhook(h, body)
	if err != nil || ref != "r1" || key != "charge.success:r1" {
		t.Fatal(key, ref, err)
	}
	if _, _, err := p.HandleWebhook(h, append(body, ' ')); err != ErrSignature {
		t.Fatal("tampered body accepted")
	}
}

func TestFlutterwaveContract(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk" {
			w.WriteHeader(401)
			return
		}
		if r.Method == http.MethodPost {
			b, _ := io.ReadAll(r.Body)
			if !strings.Contains(string(b), `"amount":19.05`) {
				t.Errorf("amount sent as %s", b)
			}
			w.Write([]byte(`{"status":"success","data":{"link":"https://pay.example/x"}}`))
			return
		}
		w.Write([]byte(`{"data":{"id":9,"status":"successful","tx_ref":"r","amount":19.05,"currency":"USD","customer":{"email":"a@b.co"}}}`))
	}))
	defer s.Close()
	f := &Flutterwave{Secret: "sk", BaseURL: s.URL}
	if _, err := f.InitializeCheckout(context.Background(), Checkout{Reference: "r", AmountMinor: 1905, Currency: "USD"}); err != nil {
		t.Fatal(err)
	}
	tx, err := f.VerifyTransaction(context.Background(), "r")
	if err != nil || tx.AmountMinor != 1905 || !tx.Succeeded {
		t.Fatalf("%+v %v", tx, err)
	}
	if _, _, err := f.HandleWebhook(http.Header{}, []byte(`{}`)); err != ErrSignature {
		t.Fatal("unsigned webhook accepted")
	}
}
