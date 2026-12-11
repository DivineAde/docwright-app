// Package billing prices plans, starts checkouts and grants entitlements only
// after server-side verification with the provider.
package billing

import (
	"context"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/permissions"
	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/platform/payments"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct {
	D         *shared.Deps
	Providers map[string]payments.Provider
}

type Plan struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	MonthlySends int    `json:"monthly_sends"` // 0 = unlimited
	// Prices are monthly, in minor units per ISO 4217 code. Annual is ten months.
	Prices map[string]int64 `json:"monthly_prices"`
}

// Plans holds launch placeholder prices. Set real ones before charging anyone.
var Plans = []Plan{
	{ID: "free", Name: "Free", MonthlySends: 5, Prices: map[string]int64{}},
	{ID: "pro", Name: "Pro", MonthlySends: 100, Prices: map[string]int64{"USD": 1500, "EUR": 1400, "GBP": 1200, "NGN": 1500000, "GHS": 18000, "KES": 190000, "ZAR": 27000}},
	{ID: "business", Name: "Business", MonthlySends: 0, Prices: map[string]int64{"USD": 4900, "EUR": 4500, "GBP": 3900, "NGN": 4900000, "GHS": 59000, "KES": 630000, "ZAR": 89000}},
}

// Price is the only source of what a customer owes.
func Price(plan, interval, currency string) (int64, bool) {
	for _, p := range Plans {
		if p.ID != plan {
			continue
		}
		v, ok := p.Prices[currency]
		switch interval {
		case "month":
			return v, ok
		case "year":
			return v * 10, ok
		}
	}
	return 0, false
}

func (m *Module) Routes(r chi.Router, idempotent func(http.Handler) http.Handler) {
	h := httpx.Handler
	r.Get("/billing/subscription", h(m.subscription))
	r.With(idempotent).Post("/billing/checkout", h(m.checkout))
	r.Post("/billing/transactions/{reference}/refresh", h(m.refresh))
}

// PublicRoutes receives provider webhooks.
func (m *Module) PublicRoutes(r chi.Router) {
	r.Post("/webhook-providers/{provider}", httpx.Handler(m.webhook))
}

type txRow struct {
	Reference string    `json:"reference" db:"reference"`
	Provider  string    `json:"provider" db:"provider"`
	Plan      string    `json:"plan" db:"plan"`
	Interval  string    `json:"interval" db:"interval"`
	Amount    int64     `json:"amount_minor" db:"amount_minor"`
	Currency  string    `json:"currency" db:"currency"`
	Status    string    `json:"status" db:"status"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

func (m *Module) subscription(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.BillingManage)
	if err != nil {
		return err
	}
	var plan string
	var expires *time.Time
	var used int
	err = m.D.DB.QueryRow(r.Context(), `SELECT CASE WHEN plan_expires_at IS NULL OR plan_expires_at>now() THEN plan ELSE 'free' END, plan_expires_at,
		(SELECT count(*) FROM documents WHERE organization_id=o.id AND livemode AND sent_at>=date_trunc('month',now())) FROM organizations o WHERE id=$1`, p.OrgID).Scan(&plan, &expires, &used)
	if err != nil {
		return err
	}
	rows, err := m.D.DB.Query(r.Context(), `SELECT reference,provider,plan,interval,amount_minor,currency,status,created_at FROM payment_transactions WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 50`, p.OrgID)
	if err != nil {
		return err
	}
	txs, err := pgx.CollectRows(rows, pgx.RowToStructByName[txRow])
	if err != nil {
		return err
	}
	providers := []map[string]any{}
	for _, name := range []string{"paystack", "flutterwave"} {
		if pr, ok := m.Providers[name]; ok {
			providers = append(providers, map[string]any{"id": name, "currencies": pr.Currencies()})
		}
	}
	httpx.JSON(w, 200, map[string]any{"plan": plan, "expires_at": expires, "sends_this_month": used, "send_limit": documents.MonthlySendLimit[plan],
		"plans": Plans, "providers": providers, "transactions": txs})
	return nil
}

func (m *Module) checkout(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.BillingManage)
	if err != nil {
		return err
	}
	var in struct {
		Plan     string `json:"plan"`
		Interval string `json:"interval"`
		Currency string `json:"currency"`
		Provider string `json:"provider"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	provider, ok := m.Providers[in.Provider]
	if !ok {
		return httpx.E(422, "PAYMENT_PROVIDER_UNAVAILABLE", "That payment provider is not set up on this server.")
	}
	amount, ok := Price(in.Plan, in.Interval, in.Currency)
	if !ok || !slices.Contains(provider.Currencies(), in.Currency) {
		return httpx.Invalid("That plan is not sold in this currency through this provider.")
	}
	id, reference := uuid.New(), "dw_"+strings.ReplaceAll(uuid.NewString(), "-", "")+crypto.Digits(4)
	// The pending record exists before the provider is contacted.
	if _, err := m.D.DB.Exec(r.Context(), `INSERT INTO payment_transactions (id,organization_id,provider,reference,plan,interval,amount_minor,currency,customer_email) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		id, p.OrgID, provider.Name(), reference, in.Plan, in.Interval, amount, in.Currency, p.Label); err != nil {
		return err
	}
	url, err := provider.InitializeCheckout(r.Context(), payments.Checkout{Reference: reference, Email: p.Label, Currency: in.Currency, AmountMinor: amount,
		CallbackURL: m.D.Cfg.AppURL + "/app/billing?reference=" + reference})
	if err != nil {
		return httpx.E(502, "PAYMENT_PROVIDER_ERROR", "The payment provider could not start the checkout. Try again shortly.")
	}
	httpx.JSON(w, 201, map[string]string{"checkout_url": url, "reference": reference})
	return nil
}

// Settle asks the provider for the truth and applies it exactly once.
func (m *Module) Settle(ctx context.Context, provider payments.Provider, reference string) error {
	got, err := provider.VerifyTransaction(ctx, reference)
	if err != nil {
		return err
	}
	return m.D.InTx(ctx, func(tx pgx.Tx) error {
		var (
			id, org                                  uuid.UUID
			status, plan, interval, currency, email_ string
			amount                                   int64
		)
		err := tx.QueryRow(ctx, `SELECT id,organization_id,status,plan,interval,currency,customer_email,amount_minor FROM payment_transactions WHERE reference=$1 AND provider=$2 FOR UPDATE`, reference, provider.Name()).
			Scan(&id, &org, &status, &plan, &interval, &currency, &email_, &amount)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // not ours
		}
		if err != nil || status == "succeeded" || status == "refunded" {
			return err
		}
		next := ""
		switch {
		case got.Succeeded:
			if got.Reference != reference || got.AmountMinor != amount || !strings.EqualFold(got.Currency, currency) || !strings.EqualFold(got.Email, email_) {
				next = "failed" // money moved but does not match: needs a human
				if err := audit.Record(ctx, tx, org, nil, "billing.payment_mismatch", audit.System, map[string]any{"reference": reference, "amount": got.AmountMinor, "currency": got.Currency}); err != nil {
					return err
				}
			} else {
				next = "succeeded"
			}
		case got.Failed:
			next = "failed"
		default:
			return nil // still pending
		}
		if next == status {
			return nil
		}
		if _, err := tx.Exec(ctx, `UPDATE payment_transactions SET status=$2, provider_tx_id=$3, updated_at=now() WHERE id=$1`, id, next, got.ProviderID); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, org, nil, "billing.payment_"+next, audit.System, map[string]any{"reference": reference}); err != nil {
			return err
		}
		if next == "failed" {
			if err := m.D.Emit(ctx, tx, org, true, "payment.failed", id, map[string]any{"reference": reference}); err != nil {
				return err
			}
			return m.D.Enqueue(ctx, tx, shared.EmailArgs{Template: "payment_failed", Ref: id})
		}
		months := 1
		if interval == "year" {
			months = 12
		}
		// Renewing the same plan early extends it; changing plan starts now.
		if _, err := tx.Exec(ctx, `UPDATE organizations SET plan_expires_at = (CASE WHEN plan=$2 AND plan_expires_at>now() THEN plan_expires_at ELSE now() END) + make_interval(months => $3), plan=$2 WHERE id=$1`, org, plan, months); err != nil {
			return err
		}
		if err := m.D.Emit(ctx, tx, org, true, "payment.succeeded", id, map[string]any{"reference": reference, "amount_minor": amount, "currency": currency}); err != nil {
			return err
		}
		if err := m.D.Emit(ctx, tx, org, true, "subscription.updated", org, map[string]any{"plan": plan}); err != nil {
			return err
		}
		return m.D.Enqueue(ctx, tx, shared.EmailArgs{Template: "payment_receipt", Ref: id})
	})
}

func (m *Module) webhook(w http.ResponseWriter, r *http.Request) error {
	provider, ok := m.Providers[chi.URLParam(r, "provider")]
	if !ok {
		return httpx.NotFound("provider")
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		return err
	}
	key, reference, err := provider.HandleWebhook(r.Header, body)
	if errors.Is(err, payments.ErrSignature) {
		return httpx.E(401, "PAYMENT_VERIFICATION_FAILED", "Signature check failed.")
	}
	if err != nil {
		return httpx.Invalid("Unrecognised webhook payload.")
	}
	var seen bool
	if err := m.D.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM payment_provider_events WHERE provider=$1 AND event_key=$2)`, provider.Name(), key).Scan(&seen); err != nil {
		return err
	}
	if !seen && reference != "" {
		// On failure we answer 500 and the provider redelivers.
		if err := m.Settle(r.Context(), provider, reference); err != nil {
			return err
		}
		var settled bool
		if err := m.D.DB.QueryRow(r.Context(), `SELECT NOT EXISTS(SELECT 1 FROM payment_transactions WHERE reference=$1 AND status='pending')`, reference).Scan(&settled); err != nil {
			return err
		}
		if settled {
			if _, err := m.D.DB.Exec(r.Context(), `INSERT INTO payment_provider_events (provider,event_key) VALUES ($1,$2) ON CONFLICT DO NOTHING`, provider.Name(), key); err != nil {
				return err
			}
		}
	}
	w.WriteHeader(200)
	return nil
}

// refresh re-verifies after the browser returns. The redirect itself proves nothing.
func (m *Module) refresh(w http.ResponseWriter, r *http.Request) error {
	p, err := permissions.Require(r.Context(), permissions.BillingManage)
	if err != nil {
		return err
	}
	ref := chi.URLParam(r, "reference")
	var name string
	err = m.D.DB.QueryRow(r.Context(), `SELECT provider FROM payment_transactions WHERE reference=$1 AND organization_id=$2`, ref, p.OrgID).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return httpx.NotFound("transaction")
	}
	if err != nil {
		return err
	}
	provider, ok := m.Providers[name]
	if !ok || !m.D.Limiter.Allow(r.Context(), "refresh:"+ref, 10, time.Minute) {
		return httpx.ErrRateLimited
	}
	if err := m.Settle(r.Context(), provider, ref); err != nil {
		return httpx.E(502, "PAYMENT_PROVIDER_ERROR", "The payment provider could not be reached. Your payment will be checked again.")
	}
	w.WriteHeader(204)
	return nil
}

// Reconcile re-checks payments whose webhook never arrived.
func (m *Module) Reconcile(ctx context.Context) error {
	rows, err := m.D.DB.Query(ctx, `SELECT reference,provider FROM payment_transactions WHERE status='pending' AND created_at BETWEEN now()-interval '3 days' AND now()-interval '5 minutes' LIMIT 100`)
	if err != nil {
		return err
	}
	var ref, name string
	pending := map[string]string{}
	if _, err := pgx.ForEachRow(rows, []any{&ref, &name}, func() error { pending[ref] = name; return nil }); err != nil {
		return err
	}
	var errs []error
	for ref, name := range pending {
		if p, ok := m.Providers[name]; ok {
			errs = append(errs, m.Settle(ctx, p, ref))
		}
	}
	return errors.Join(errs...)
}
