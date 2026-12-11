package tests

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/docwright/docwright/backend/internal/app"
	"github.com/docwright/docwright/backend/internal/platform/config"
	"github.com/docwright/docwright/backend/internal/platform/payments"
	"github.com/google/uuid"
)

// A fake Paystack proves that entitlements follow verification, not the webhook
// body, and that replays do nothing.
func TestPaymentSettlement(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	amounts := map[string]int{}
	email := ""
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			var in map[string]any
			_ = json.NewDecoder(r.Body).Decode(&in)
			email = in["email"].(string)
			amounts[in["reference"].(string)] = int(in["amount"].(float64))
			fmt.Fprint(w, `{"status":true,"data":{"authorization_url":"https://pay.example/c"}}`)
			return
		}
		ref := r.URL.Path[strings.LastIndex(r.URL.Path, "/")+1:]
		amount := amounts[ref]
		if os.Getenv("UNDERPAY_"+ref) != "" {
			amount = 100
		}
		fmt.Fprintf(w, `{"data":{"id":1,"status":"success","reference":%q,"amount":%d,"currency":"USD","customer":{"email":%q}}}`, ref, amount, email)
	}))
	defer fake.Close()
	var handler http.Handler
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handler.ServeHTTP(w, r) }))
	defer srv.Close()
	a, err := app.New(ctx, config.Config{Env: "test", AppURL: "http://app.test", APIURL: srv.URL, DatabaseURL: url, DatabaseMaxConns: 5,
		EncryptionKey: bytes.Repeat([]byte{7}, 32), StorageDir: t.TempDir()}, false)
	if err != nil {
		t.Fatal(err)
	}
	defer a.D.DB.Close()
	a.Billing.Providers["paystack"] = &payments.Paystack{Secret: "sk", BaseURL: fake.URL}
	handler = a.Router()

	user, org := uuid.New(), uuid.New()
	run := user.String()[:8]
	exec := func(q string, args ...any) {
		if _, err := a.D.DB.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO users (id,email,name,password_hash,email_verified_at) VALUES ($1,$2,'P','x',now())`, user, "pay-"+run+"@example.com")
	exec(`INSERT INTO organizations (id,name) VALUES ($1,'Pay')`, org)
	exec(`INSERT INTO organization_members VALUES ($1,$2,'owner')`, org, user)
	exec(`INSERT INTO sessions (id,user_id,token_hash,csrf_token,expires_at) VALUES ($1,$2,encode(sha256($3::bytea),'hex'),'c',now()+interval '1 hour')`, uuid.New(), user, []byte("tok-"+run))
	c := anon(t, srv.URL).with("Cookie", "dw_session=tok-"+run).with("X-CSRF-Token", "c").with("X-Organization-ID", org.String())

	buy := map[string]string{"plan": "pro", "interval": "month", "currency": "USD", "provider": "paystack"}
	ref := c.do("POST", "/v1/billing/checkout", buy, 201)["reference"].(string)
	if amounts[ref] != 1500 {
		t.Fatal("server price not used:", amounts[ref])
	}
	hook := func(ref string, status int) {
		body := []byte(`{"event":"charge.success","data":{"reference":"` + ref + `","amount":1}}`)
		m := hmac.New(sha512.New, []byte("sk"))
		m.Write(body)
		req, _ := http.NewRequest("POST", srv.URL+"/v1/webhook-providers/paystack", bytes.NewReader(body))
		req.Header.Set("x-paystack-signature", hex.EncodeToString(m.Sum(nil)))
		res, err := http.DefaultClient.Do(req)
		if err != nil || res.StatusCode != status {
			t.Fatal("webhook", err, res.StatusCode)
		}
	}
	anon(t, srv.URL).do("POST", "/v1/webhook-providers/paystack", map[string]string{}, 401)
	hook(ref, 200)
	var plan, first string
	read := func(into *string) {
		if err := a.D.DB.QueryRow(ctx, `SELECT plan, plan_expires_at::text FROM organizations WHERE id=$1`, org).Scan(&plan, into); err != nil {
			t.Fatal(err)
		}
	}
	read(&first)
	if plan != "pro" {
		t.Fatal("plan not granted")
	}
	hook(ref, 200) // replay
	var second string
	read(&second)
	if first != second {
		t.Fatal("replayed webhook extended the subscription")
	}

	buy["plan"] = "business"
	short := c.do("POST", "/v1/billing/checkout", buy, 201)["reference"].(string)
	t.Setenv("UNDERPAY_"+short, "1")
	hook(short, 200)
	read(&second)
	if plan != "pro" {
		t.Fatal("underpayment granted a plan")
	}
}
