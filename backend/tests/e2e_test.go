// Package tests drives the real HTTP API, worker and PostgreSQL together.
// Set TEST_DATABASE_URL to an empty, disposable database.
package tests

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/docwright/docwright/backend/internal/app"
	"github.com/docwright/docwright/backend/internal/modules/developer"
	"github.com/docwright/docwright/backend/internal/platform/config"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/email"
	"github.com/go-pdf/fpdf"
)

type outbox struct {
	mu   sync.Mutex
	list []email.Message
}

func (o *outbox) Send(_ context.Context, m email.Message) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.list = append(o.list, m)
	return nil
}

// await returns the newest message to an address whose subject contains s.
func (o *outbox) await(t *testing.T, to, s string) email.Message {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); time.Sleep(50 * time.Millisecond) {
		o.mu.Lock()
		for i := len(o.list) - 1; i >= 0; i-- {
			if o.list[i].To == to && strings.Contains(o.list[i].Subject, s) {
				m := o.list[i]
				o.mu.Unlock()
				return m
			}
		}
		o.mu.Unlock()
	}
	t.Fatalf("no email to %s about %q", to, s)
	return email.Message{}
}

func lastSegment(u string) string {
	return u[strings.LastIndexAny(u, "/=")+1:]
}

type client struct {
	t       *testing.T
	base    string
	http    *http.Client
	headers map[string]string
}

func (c *client) do(method, path string, body any, wantStatus int) map[string]any {
	c.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, c.base+path, rd)
	for k, v := range c.headers {
		req.Header.Set(k, v)
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != wantStatus {
		c.t.Fatalf("%s %s: got %d want %d: %s", method, path, res.StatusCode, wantStatus, raw)
	}
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return out
}

func (c *client) with(k, v string) *client {
	h := map[string]string{k: v}
	for key, val := range c.headers {
		if key != k {
			h[key] = val
		}
	}
	return &client{c.t, c.base, c.http, h}
}

func anon(t *testing.T, base string) *client {
	jar, _ := cookiejar.New(nil)
	return &client{t, base, &http.Client{Jar: jar}, map[string]string{}}
}

func samplePDF() []byte {
	f := fpdf.New("P", "pt", "A4", "")
	for _, s := range []string{"Service agreement", "Signatures"} {
		f.AddPage()
		f.SetFont("Arial", "", 18)
		f.Text(60, 80, s)
	}
	var b bytes.Buffer
	_ = f.Output(&b)
	return b.Bytes()
}

func signaturePNG() string {
	img := image.NewNRGBA(image.Rect(0, 0, 200, 60))
	for x := 10; x < 190; x++ {
		img.Set(x, 30+(x%20)-10, color.NRGBA{20, 33, 61, 255})
	}
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(b.Bytes())
}

func account(t *testing.T, base string, mail *outbox, addr string) *client {
	c := anon(t, base)
	c.do("POST", "/v1/auth/register", map[string]string{"name": "Test " + addr, "email": addr, "password": "a-long-password"}, 202)
	c.do("POST", "/v1/auth/login", map[string]string{"email": addr, "password": "a-long-password"}, 403)
	m := mail.await(t, addr, "Confirm your email")
	c.do("POST", "/v1/auth/verify-email", map[string]string{"token": lastSegment(m.ActionURL)}, 204)
	out := c.do("POST", "/v1/auth/login", map[string]string{"email": addr, "password": "a-long-password"}, 200)
	return c.with("X-CSRF-Token", out["csrf_token"].(string))
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatal("timed out waiting for " + what)
}

func TestSigningLifecycle(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var handler http.Handler
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handler.ServeHTTP(w, r) }))
	defer srv.Close()

	var hookMu sync.Mutex
	hooks := map[string]int{}
	var hookSecret string
	hookSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		sig := r.Header.Get("Docwright-Signature")
		var ts int64
		if m := regexp.MustCompile(`^t=(\d+),`).FindStringSubmatch(sig); m != nil {
			_ = json.Unmarshal([]byte(m[1]), &ts)
		}
		var ev struct{ Type string }
		_ = json.Unmarshal(body, &ev)
		hookMu.Lock()
		defer hookMu.Unlock()
		if developer.Signature([]byte(hookSecret), ts, body) == sig {
			hooks[ev.Type]++
		}
	}))
	defer hookSrv.Close()

	cfg := config.Config{Env: "test", AppURL: "http://app.test", APIURL: srv.URL, DatabaseURL: url, DatabaseMaxConns: 20,
		EncryptionKey: bytes.Repeat([]byte{7}, 32), StorageDriver: "local", StorageDir: t.TempDir(), EmailProvider: "log", AllowPrivateWebhooks: true}
	a, err := app.New(ctx, cfg, true)
	if err != nil {
		t.Fatal(err)
	}
	mail := &outbox{}
	a.D.Mail = mail
	if err := a.D.Queue.Start(ctx); err != nil {
		t.Fatal(err)
	}
	defer func() { cancel(); <-a.D.Queue.Stopped(); a.D.DB.Close() }()
	handler = a.Router()

	run := strings.ToLower(crypto.Token(6))
	run = regexp.MustCompile(`[^a-z0-9]`).ReplaceAllString(run, "x")
	owner := account(t, srv.URL, mail, "owner-"+run+"@example.com")
	orgID := owner.do("POST", "/v1/organizations", map[string]string{"name": "Acme"}, 201)["id"].(string)
	// CSRF: a cookie alone must not be able to write.
	owner.with("X-CSRF-Token", "wrong").do("POST", "/v1/organizations", map[string]string{"name": "x"}, 403)
	org := owner.with("X-Organization-ID", orgID)

	hook := org.do("POST", "/v1/webhooks", map[string]any{"url": hookSrv.URL, "events": []string{"*"}, "livemode": true}, 201)
	hookMu.Lock()
	hookSecret = hook["secret"].(string)
	hookMu.Unlock()

	// Upload goes straight to storage with a signed URL.
	doc := org.do("POST", "/v1/documents", map[string]string{"title": "Agreement"}, 201)
	id := doc["id"].(string)
	up := org.do("POST", "/v1/documents/"+id+"/upload-url", nil, 200)
	put, _ := http.NewRequest("PUT", up["url"].(string), bytes.NewReader(samplePDF()))
	res, err := http.DefaultClient.Do(put)
	if err != nil || res.StatusCode != 200 {
		t.Fatal("upload", err, res.StatusCode)
	}
	org.do("POST", "/v1/documents/"+id+"/confirm-upload", nil, 202)
	eventually(t, "processing", func() bool { return org.do("GET", "/v1/documents/"+id, nil, 200)["status"] == "ready" })

	ada, bo := "ada-"+run+"@example.com", "bo-"+run+"@example.com"
	got := org.do("PUT", "/v1/documents/"+id+"/recipients", map[string]any{"recipients": []map[string]any{
		{"name": "Ada Obi", "email": ada, "role": "signer", "signing_order": 1},
		{"name": "Bo Chen", "email": bo, "role": "signer", "signing_order": 2, "access_code": "open-sesame"},
	}}, 200)
	ids := map[string]string{}
	for _, r := range got["recipients"].([]any) {
		m := r.(map[string]any)
		ids[m["email"].(string)] = m["id"].(string)
	}
	org.do("POST", "/v1/documents/"+id+"/send", nil, 422) // no signature fields yet
	field := func(rec, typ string, y float64) map[string]any {
		return map[string]any{"recipient_id": rec, "type": typ, "page": 2, "x": 0.1, "y": y, "w": 0.3, "h": 0.05, "required": true}
	}
	org.do("PUT", "/v1/documents/"+id+"/fields", map[string]any{"fields": []map[string]any{field(ids[ada], "signature", 0.99)}}, 422)
	org.do("PUT", "/v1/documents/"+id+"/fields", map[string]any{"fields": []map[string]any{
		field(ids[ada], "signature", 0.3), field(ids[ada], "date_signed", 0.4), field(ids[bo], "signature", 0.6), field(ids[bo], "text", 0.7),
	}}, 204)
	org.with("Idempotency-Key", "send-1").do("POST", "/v1/documents/"+id+"/send", nil, 200)
	org.with("Idempotency-Key", "send-1").do("POST", "/v1/documents/"+id+"/send", nil, 200) // replayed, not re-run
	org.do("POST", "/v1/documents/"+id+"/send", nil, 409)

	// Cross-tenant access is denied by header, by id and by key.
	other := account(t, srv.URL, mail, "intruder-"+run+"@example.com")
	other.with("X-Organization-ID", orgID).do("GET", "/v1/documents/"+id, nil, 403)
	otherOrg := other.do("POST", "/v1/organizations", map[string]string{"name": "Other"}, 201)["id"].(string)
	other.with("X-Organization-ID", otherOrg).do("GET", "/v1/documents/"+id, nil, 404)
	other.with("X-Organization-ID", otherOrg).do("POST", "/v1/documents/"+id+"/void", map[string]string{"reason": "x"}, 404)

	// API keys: scoped, and test keys cannot see live documents.
	testKey := org.do("POST", "/v1/api-keys", map[string]any{"name": "ci", "livemode": false, "scopes": []string{"documents:read"}}, 201)["secret"].(string)
	liveKey := org.do("POST", "/v1/api-keys", map[string]any{"name": "ro", "livemode": true, "scopes": []string{"documents:read"}}, 201)["secret"].(string)
	if !strings.HasPrefix(testKey, "dw_test_") || !strings.HasPrefix(liveKey, "dw_live_") {
		t.Fatal("key prefixes")
	}
	anon(t, srv.URL).with("Authorization", "Bearer "+testKey).do("GET", "/v1/documents/"+id, nil, 404)
	anon(t, srv.URL).with("Authorization", "Bearer "+liveKey).do("GET", "/v1/documents/"+id, nil, 200)
	anon(t, srv.URL).with("Authorization", "Bearer "+liveKey).do("POST", "/v1/documents", map[string]string{"title": "x"}, 403)

	signer := func(addr, access string) *client {
		inv := mail.await(t, addr, "asks you to sign")
		token := lastSegment(inv.ActionURL)
		c := anon(t, srv.URL)
		c.do("POST", "/v1/signing/link/"+token+"/code", nil, 202)
		code := mail.await(t, addr, "Your signing code").Code
		if access != "" {
			c.do("POST", "/v1/signing/link/"+token+"/verify", map[string]string{"code": code, "access_code": "nope"}, 401)
		}
		c.do("POST", "/v1/signing/link/"+token+"/verify", map[string]string{"code": "000000x", "access_code": access}, 401)
		out := c.do("POST", "/v1/signing/link/"+token+"/verify", map[string]string{"code": code, "access_code": access}, 200)
		return c.with("Authorization", "Signer "+out["session_token"].(string))
	}

	// Sequential: Bo has not been invited yet.
	mail.mu.Lock()
	for _, m := range mail.list {
		if m.To == bo {
			t.Error("second signer was invited early")
		}
	}
	mail.mu.Unlock()

	a1 := signer(ada, "")
	view := a1.do("GET", "/v1/signing/session", nil, 200)
	if len(view["fields"].([]any)) != 2 {
		t.Fatal("a signer must only see their own fields")
	}
	a1.do("POST", "/v1/signing/session/sign", map[string]any{"values": map[string]string{}, "signature_png": signaturePNG(), "signature_method": "drawn", "consent": false}, 422)
	body := map[string]any{"values": map[string]string{}, "signature_png": signaturePNG(), "signature_method": "drawn", "consent": true}
	// Concurrent submissions: exactly one wins.
	var wg sync.WaitGroup
	codes := make(chan int, 5)
	for range 5 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			b, _ := json.Marshal(body)
			req, _ := http.NewRequest("POST", srv.URL+"/v1/signing/session/sign", bytes.NewReader(b))
			req.Header.Set("Authorization", a1.headers["Authorization"])
			res, err := http.DefaultClient.Do(req)
			if err == nil {
				codes <- res.StatusCode
				res.Body.Close()
			}
		}()
	}
	wg.Wait()
	close(codes)
	wins := 0
	for c := range codes {
		if c == 204 {
			wins++
		} else if c != 409 {
			t.Errorf("unexpected status %d", c)
		}
	}
	if wins != 1 {
		t.Fatalf("%d submissions succeeded", wins)
	}

	b1 := signer(bo, "open-sesame")
	var textID string
	for _, f := range b1.do("GET", "/v1/signing/session", nil, 200)["fields"].([]any) {
		if m := f.(map[string]any); m["type"] == "text" {
			textID = m["id"].(string)
		}
	}
	b1.do("POST", "/v1/signing/session/sign", body, 422) // required text missing
	body["values"] = map[string]string{textID: "Director, Chen & Co"}
	body["signature_method"] = "typed"
	b1.do("POST", "/v1/signing/session/sign", body, 204)

	var done map[string]any
	eventually(t, "completion", func() bool {
		done = org.do("GET", "/v1/documents/"+id, nil, 200)
		return done["status"] == "completed"
	})
	dl := org.do("GET", "/v1/documents/"+id+"/download?kind=completed", nil, 200)
	res, err = http.Get(dl["url"].(string))
	if err != nil || res.StatusCode != 200 {
		t.Fatal("download", err)
	}
	signed, _ := io.ReadAll(res.Body)
	if crypto.SHA256Hex(signed) != done["completed_sha256"] {
		t.Fatal("downloaded file does not match the recorded hash")
	}
	if p := os.Getenv("KEEP_PDF"); p != "" {
		_ = os.WriteFile(p, signed, 0o600)
		cert := org.do("GET", "/v1/documents/"+id+"/download?kind=certificate", nil, 200)
		r2, _ := http.Get(cert["url"].(string))
		b, _ := io.ReadAll(r2.Body)
		_ = os.WriteFile(p+".cert.pdf", b, 0o600)
	}

	pub := anon(t, srv.URL)
	v := pub.do("POST", "/v1/verification/check", map[string]string{"sha256": crypto.SHA256Hex(signed)}, 200)
	if v["found"] != true || v["file_match"] != "signed" || v["audit_chain_intact"] != true {
		t.Fatalf("verification: %v", v)
	}
	if raw, _ := json.Marshal(v); strings.Contains(string(raw), "Ada Obi") || strings.Contains(string(raw), ada) {
		t.Fatal("public verification leaked personal data")
	}
	certLink := org.do("GET", "/v1/documents/"+id+"/download?kind=certificate", nil, 200)
	certRes, err := http.Get(certLink["url"].(string))
	if err != nil {
		t.Fatal(err)
	}
	certBytes, _ := io.ReadAll(certRes.Body)
	certRes.Body.Close()
	if c := pub.do("POST", "/v1/verification/check", map[string]string{"sha256": crypto.SHA256Hex(certBytes)}, 200); c["found"] != true || c["file_match"] != "certificate" {
		t.Fatalf("certificate by hash alone: %v", c)
	}
	tampered := pub.do("POST", "/v1/verification/check", map[string]string{"verification_id": done["verification_id"].(string), "sha256": crypto.SHA256Hex(append(signed, '\n'))}, 200)
	if tampered["file_match"] != "none" {
		t.Fatal("tampered file accepted")
	}
	if org.do("GET", "/v1/documents/"+id+"/audit", nil, 200)["chain_intact"] != true {
		t.Fatal("audit chain")
	}
	if _, err := a.D.DB.Exec(ctx, `UPDATE audit_events SET action='x' WHERE document_id=$1`, id); err == nil {
		t.Fatal("audit rows must be append-only")
	}

	eventually(t, "signed webhooks", func() bool {
		hookMu.Lock()
		defer hookMu.Unlock()
		return hooks["document.completed"] == 1 && hooks["document.signed"] == 2 && hooks["document.sent"] == 1
	})

	// Templates reuse the layout.
	tpl := org.do("POST", "/v1/templates", map[string]any{"name": "NDA", "document_id": id}, 201)["id"].(string)
	copyID := org.do("POST", "/v1/templates/"+tpl+"/use", map[string]any{"recipients": []map[string]string{{"name": "C", "email": "c-" + run + "@example.com"}, {"name": "D", "email": "d-" + run + "@example.com"}}}, 201)["id"].(string)

	// Embedded signing needs an allow-listed origin and the link is single use.
	sent := org.do("POST", "/v1/documents/"+copyID+"/send", nil, 200)
	first := sent["recipients"].([]any)[0].(map[string]any)["id"].(string)
	emb := map[string]any{"document_id": copyID, "recipient_id": first, "origin": "https://host.example"}
	org.do("POST", "/v1/embedded-sessions", emb, 403)
	org.do("PATCH", "/v1/organization", map[string]any{"name": "Acme", "brand_color": "#1F3FD1", "allowed_embed_origins": []string{"https://host.example"}}, 204)
	token := org.do("POST", "/v1/embedded-sessions", emb, 201)["session_token"].(string)
	sess := pub.do("POST", "/v1/signing/link/"+token+"/verify", map[string]string{}, 200)["session_token"].(string)
	pub.do("POST", "/v1/signing/link/"+token+"/verify", map[string]string{}, 404)

	// Decline closes the document.
	pub.with("Authorization", "Signer "+sess).do("POST", "/v1/signing/session/decline", map[string]string{"reason": "Wrong terms"}, 204)
	if org.do("GET", "/v1/documents/"+copyID, nil, 200)["status"] != "declined" {
		t.Fatal("decline")
	}
	org.do("POST", "/v1/documents/"+copyID+"/void", map[string]string{"reason": "x"}, 409)

	// Expiry.
	again := org.do("POST", "/v1/documents/"+copyID+"/duplicate", nil, 201)["id"].(string)
	org.do("PUT", "/v1/documents/"+again+"/recipients", map[string]any{"recipients": []map[string]any{{"name": "E", "email": "e-" + run + "@example.com", "role": "approver", "signing_order": 1}}}, 200)
	org.do("POST", "/v1/documents/"+again+"/send", nil, 200)
	if _, err := a.D.DB.Exec(ctx, `UPDATE documents SET expires_at=now()-interval '1 minute' WHERE id=$1`, again); err != nil {
		t.Fatal(err)
	}
	if err := a.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if org.do("GET", "/v1/documents/"+again, nil, 200)["status"] != "expired" {
		t.Fatal("expiry")
	}

	// An upload that was never confirmed is removed after a day.
	stale := org.do("POST", "/v1/documents", map[string]string{"title": "Abandoned"}, 201)["id"].(string)
	org.do("POST", "/v1/documents/"+stale+"/upload-url", nil, 200)
	if _, err := a.D.DB.Exec(ctx, `UPDATE documents SET updated_at=now()-interval '25 hours' WHERE id=$1`, stale); err != nil {
		t.Fatal(err)
	}
	if err := a.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	org.do("GET", "/v1/documents/"+stale, nil, 404)

	// MFA: enrol, require the code, use a recovery code once.
	setup := owner.do("POST", "/v1/auth/mfa/setup", nil, 200)
	code, _ := crypto.TOTPCode(setup["secret"].(string), time.Now().Unix()/30)
	rec := owner.do("POST", "/v1/auth/mfa/enable", map[string]string{"code": code}, 200)["recovery_codes"].([]any)[0].(string)
	login := map[string]string{"email": "owner-" + run + "@example.com", "password": "a-long-password"}
	anon(t, srv.URL).do("POST", "/v1/auth/login", login, 401)
	login["code"] = rec
	anon(t, srv.URL).do("POST", "/v1/auth/login", login, 200)
	anon(t, srv.URL).do("POST", "/v1/auth/login", login, 401)

	// Invitations and roles.
	viewer := account(t, srv.URL, mail, "viewer-"+run+"@example.com")
	org.do("POST", "/v1/organization/invitations", map[string]string{"email": "viewer-" + run + "@example.com", "role": "viewer"}, 201)
	inv := mail.await(t, "viewer-"+run+"@example.com", "invited you")
	other.do("POST", "/v1/invitations/accept", map[string]string{"token": lastSegment(inv.ActionURL)}, 400)
	viewer.do("POST", "/v1/invitations/accept", map[string]string{"token": lastSegment(inv.ActionURL)}, 200)
	vo := viewer.with("X-Organization-ID", orgID)
	vo.do("GET", "/v1/documents", nil, 200)
	vo.do("POST", "/v1/documents", map[string]string{"title": "x"}, 403)
	vo.do("GET", "/v1/api-keys", nil, 403)
}
