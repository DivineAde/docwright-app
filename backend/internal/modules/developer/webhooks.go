package developer

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"strconv"
	"syscall"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var EventTypes = []string{"*", "document.created", "document.updated", "document.sent", "document.viewed", "document.signed", "document.partially_signed",
	"document.completed", "document.declined", "document.voided", "document.expired", "document.failed", "recipient.added", "recipient.verified",
	"payment.succeeded", "payment.failed", "subscription.updated", "ping"}

var blockedRanges = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("100.64.0.0/10"), netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"), netip.MustParsePrefix("240.0.0.0/4"), netip.MustParsePrefix("64:ff9b::/96"), netip.MustParsePrefix("2002::/16"),
}

// PublicAddress reports whether an IP may receive a webhook.
func PublicAddress(a netip.Addr) bool {
	a = a.Unmap()
	if !a.IsGlobalUnicast() || a.IsPrivate() || a.IsLoopback() || a.IsLinkLocalUnicast() {
		return false
	}
	for _, p := range blockedRanges {
		if p.Contains(a) {
			return false
		}
	}
	return true
}

// SafeClient checks the address at connect time (after DNS, so rebinding does
// not help), ignores proxies and never follows redirects.
func SafeClient(allowPrivate bool) *http.Client {
	d := &net.Dialer{Timeout: 5 * time.Second, Control: func(_, address string, _ syscall.RawConn) error {
		ap, err := netip.ParseAddrPort(address)
		if err != nil {
			return err
		}
		if !allowPrivate && !PublicAddress(ap.Addr()) {
			return errors.New("destination address is not allowed")
		}
		return nil
	}}
	return &http.Client{Timeout: 10 * time.Second, Transport: &http.Transport{Proxy: nil, DialContext: d.DialContext, DisableKeepAlives: true},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

// Signature is "t=<unix>,v1=<hex hmac-sha256 of t.body>".
func Signature(secret []byte, t int64, body []byte) string {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(strconv.FormatInt(t, 10) + "."))
	m.Write(body)
	return fmt.Sprintf("t=%d,v1=%s", t, hex.EncodeToString(m.Sum(nil)))
}

// Deliver performs one attempt. A non-nil error makes the queue retry with
// exponential backoff; after the last attempt the delivery stays "failed".
func (m *Module) Deliver(ctx context.Context, id uuid.UUID, attempt, maxAttempts int) error {
	var target, status string
	var secretEnc, payload []byte
	var event uuid.UUID
	var enabled bool
	err := m.D.DB.QueryRow(ctx, `SELECT e.url,e.secret_enc,e.enabled,ev.payload,ev.id,d.status FROM webhook_deliveries d
		JOIN webhook_endpoints e ON e.id=d.endpoint_id JOIN webhook_events ev ON ev.id=d.event_id WHERE d.id=$1`, id).Scan(&target, &secretEnc, &enabled, &payload, &event, &status)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (status == "succeeded" || !enabled)) {
		return nil
	}
	if err != nil {
		return err
	}
	secret, err := crypto.Open(m.D.Cfg.EncryptionKey, secretEnc)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Docwright-Webhooks/1")
	req.Header.Set("Docwright-Event-ID", event.String()) // receivers deduplicate on this
	req.Header.Set("Docwright-Signature", Signature(secret, time.Now().Unix(), payload))
	var code *int
	res, sendErr := SafeClient(m.D.Cfg.AllowPrivateWebhooks).Do(req)
	if sendErr == nil {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64<<10))
		res.Body.Close()
		code = &res.StatusCode
		if res.StatusCode < 200 || res.StatusCode > 299 {
			sendErr = fmt.Errorf("endpoint answered %d", res.StatusCode)
		}
	}
	state, msg := "succeeded", ""
	if sendErr != nil {
		state, msg = "retrying", sendErr.Error()
		if attempt >= maxAttempts {
			state = "failed"
		}
	}
	if _, err := m.D.DB.Exec(ctx, `UPDATE webhook_deliveries SET status=$2, attempts=attempts+1, response_code=$3, error=NULLIF($4,''), updated_at=now() WHERE id=$1`, id, state, code, msg); err != nil {
		return err
	}
	return sendErr
}

type endpointRow struct {
	ID        uuid.UUID `json:"id" db:"id"`
	URL       string    `json:"url" db:"url"`
	Events    []string  `json:"events" db:"events"`
	Livemode  bool      `json:"livemode" db:"livemode"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
	Failed    int       `json:"failed_deliveries" db:"failed_deliveries"`
}

func (m *Module) listEndpoints(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.WebhooksManage)
	if err != nil {
		return err
	}
	rows, err := m.D.DB.Query(r.Context(), `SELECT id,url,events,livemode,created_at,(SELECT count(*) FROM webhook_deliveries d WHERE d.endpoint_id=e.id AND d.status='failed') failed_deliveries
		FROM webhook_endpoints e WHERE organization_id=$1 AND ($2 OR livemode=$3) ORDER BY created_at DESC`, p.OrgID, p.ActorType == "user", p.Livemode)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[endpointRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list, "event_types": EventTypes})
	return nil
}

func (m *Module) newSecret() (string, []byte, error) {
	s := "whsec_" + crypto.Token(32)
	enc, err := crypto.Seal(m.D.Cfg.EncryptionKey, []byte(s))
	return s, enc, err
}

func (m *Module) createEndpoint(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.WebhooksManage)
	if err != nil {
		return err
	}
	var in struct {
		URL      string   `json:"url"`
		Events   []string `json:"events"`
		Livemode bool     `json:"livemode"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if p.ActorType == "api_key" {
		in.Livemode = p.Livemode
	}
	u, err := url.Parse(in.URL)
	if err != nil || u.Host == "" || u.User != nil || (u.Scheme != "https" && !(m.D.Cfg.AllowPrivateWebhooks && u.Scheme == "http")) {
		return httpx.Invalid("Enter an https URL.")
	}
	if a, err := netip.ParseAddr(u.Hostname()); err == nil && !m.D.Cfg.AllowPrivateWebhooks && !PublicAddress(a) {
		return httpx.Invalid("Private and local addresses are not allowed.")
	}
	if len(in.Events) == 0 {
		return httpx.Invalid("Choose at least one event.")
	}
	for _, e := range in.Events {
		if !slices.Contains(EventTypes, e) {
			return httpx.Invalid("Unknown event: " + e)
		}
	}
	secret, enc, err := m.newSecret()
	if err != nil {
		return err
	}
	id := uuid.New()
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO webhook_endpoints (id,organization_id,url,events,livemode,secret_enc) VALUES ($1,$2,$3,$4,$5,$6)`, id, p.OrgID, in.URL, in.Events, in.Livemode, enc); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "webhook.created", documents.Actor(r, p), map[string]any{"endpoint_id": id, "url": in.URL})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 201, map[string]any{"id": id, "secret": secret})
	return nil
}

// endpoint authorises and returns the endpoint ID from the URL.
func (m *Module) endpoint(r *http.Request) (permissions.Principal, uuid.UUID, error) {
	p, err := permissions.Require(r.Context(), permissions.WebhooksManage)
	if err != nil {
		return p, uuid.Nil, err
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return p, id, httpx.NotFound("webhook")
	}
	var live bool
	err = m.D.DB.QueryRow(r.Context(), `SELECT livemode FROM webhook_endpoints WHERE id=$1 AND organization_id=$2`, id, p.OrgID).Scan(&live)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && p.ActorType == "api_key" && live != p.Livemode) {
		return p, id, httpx.NotFound("webhook")
	}
	return p, id, err
}

func (m *Module) deleteEndpoint(w http.ResponseWriter, r *http.Request) error {
	p, id, err := m.endpoint(r)
	if err != nil {
		return err
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `DELETE FROM webhook_endpoints WHERE id=$1`, id); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "webhook.deleted", documents.Actor(r, p), map[string]any{"endpoint_id": id})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) rotateSecret(w http.ResponseWriter, r *http.Request) error {
	p, id, err := m.endpoint(r)
	if err != nil {
		return err
	}
	secret, enc, err := m.newSecret()
	if err != nil {
		return err
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `UPDATE webhook_endpoints SET secret_enc=$2 WHERE id=$1`, id, enc); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, p.OrgID, nil, "webhook.secret_rotated", documents.Actor(r, p), map[string]any{"endpoint_id": id})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"secret": secret})
	return nil
}

func (m *Module) testEndpoint(w http.ResponseWriter, r *http.Request) error {
	p, id, err := m.endpoint(r)
	if err != nil {
		return err
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		var live bool
		event, delivery := uuid.New(), uuid.New()
		if err := tx.QueryRow(r.Context(), `SELECT livemode FROM webhook_endpoints WHERE id=$1`, id).Scan(&live); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO webhook_events (id,organization_id,livemode,type,payload) VALUES ($1,$2,$3,'ping',jsonb_build_object('id',$1::uuid,'type','ping','version',1,'created_at',now()))`, event, p.OrgID, live); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO webhook_deliveries (id,event_id,endpoint_id) VALUES ($1,$2,$3)`, delivery, event, id); err != nil {
			return err
		}
		return m.D.Enqueue(r.Context(), tx, shared.WebhookArgs{DeliveryID: delivery})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(202)
	return nil
}

type deliveryRow struct {
	ID       uuid.UUID `json:"id" db:"id"`
	Type     string    `json:"type" db:"type"`
	Status   string    `json:"status" db:"status"`
	Attempts int       `json:"attempts" db:"attempts"`
	Code     *int      `json:"response_code" db:"response_code"`
	Error    *string   `json:"error" db:"error"`
	Updated  time.Time `json:"updated_at" db:"updated_at"`
}

func (m *Module) deliveries(w http.ResponseWriter, r *http.Request) error {
	_, id, err := m.endpoint(r)
	if err != nil {
		return err
	}
	rows, err := m.D.DB.Query(r.Context(), `SELECT d.id,e.type,d.status,d.attempts,d.response_code,d.error,d.updated_at FROM webhook_deliveries d JOIN webhook_events e ON e.id=d.event_id WHERE d.endpoint_id=$1 ORDER BY e.created_at DESC LIMIT 50`, id)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[deliveryRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list})
	return nil
}

func (m *Module) retry(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.WebhooksManage)
	if err != nil {
		return err
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return httpx.NotFound("delivery")
	}
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `UPDATE webhook_deliveries d SET status='pending' FROM webhook_endpoints e
			WHERE d.id=$1 AND e.id=d.endpoint_id AND e.organization_id=$2 AND ($3 OR e.livemode=$4)`, id, p.OrgID, p.ActorType == "user", p.Livemode)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return httpx.NotFound("delivery")
		}
		return m.D.Enqueue(r.Context(), tx, shared.WebhookArgs{DeliveryID: id})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(202)
	return nil
}
