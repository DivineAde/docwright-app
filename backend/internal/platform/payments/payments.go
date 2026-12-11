// Package payments adapts Paystack and Flutterwave behind one interface.
// Provider details stay here; billing only sees these types.
//
// Recurring charges are not assumed: each billing period is its own checkout.
package payments

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

var ErrSignature = errors.New("webhook signature is not valid")

type Checkout struct {
	Reference, Email, Currency, CallbackURL string
	AmountMinor                             int64
}

type Transaction struct {
	Reference, ProviderID, Currency, Email string
	AmountMinor                            int64
	Succeeded, Failed                      bool
}

type Provider interface {
	Name() string
	Currencies() []string
	InitializeCheckout(ctx context.Context, c Checkout) (url string, err error)
	VerifyTransaction(ctx context.Context, reference string) (Transaction, error)
	// HandleWebhook authenticates the payload and returns the reference it is
	// about. The amount in the payload is never trusted; billing re-verifies.
	HandleWebhook(header http.Header, body []byte) (eventKey, reference string, err error)
	RefundTransaction(ctx context.Context, providerID string, amountMinor int64) error
}

func call(ctx context.Context, client *http.Client, method, u, secret string, in, out any) error {
	var body io.Reader
	if in != nil {
		b, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, u, body)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+secret)
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		return fmt.Errorf("payment provider answered %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(out)
}

func defaultClient(c *http.Client) *http.Client {
	if c != nil {
		return c
	}
	return &http.Client{Timeout: 20 * time.Second}
}

// Paystack. Amounts are in minor units on the wire.
type Paystack struct {
	Secret, BaseURL string
	Client          *http.Client
}

func (p *Paystack) Name() string         { return "paystack" }
func (p *Paystack) Currencies() []string { return []string{"NGN", "GHS", "ZAR", "KES", "USD"} }

func (p *Paystack) base() string {
	if p.BaseURL != "" {
		return p.BaseURL
	}
	return "https://api.paystack.co"
}

func (p *Paystack) InitializeCheckout(ctx context.Context, c Checkout) (string, error) {
	var out struct {
		Status bool
		Data   struct {
			URL string `json:"authorization_url"`
		}
	}
	err := call(ctx, defaultClient(p.Client), http.MethodPost, p.base()+"/transaction/initialize", p.Secret, map[string]any{
		"email": c.Email, "amount": c.AmountMinor, "currency": c.Currency, "reference": c.Reference, "callback_url": c.CallbackURL,
	}, &out)
	if err == nil && (!out.Status || out.Data.URL == "") {
		err = errors.New("paystack did not return a checkout url")
	}
	return out.Data.URL, err
}

func (p *Paystack) VerifyTransaction(ctx context.Context, ref string) (Transaction, error) {
	var out struct {
		Data struct {
			ID        int64
			Status    string
			Reference string
			Amount    int64
			Currency  string
			Customer  struct{ Email string }
		}
	}
	if err := call(ctx, defaultClient(p.Client), http.MethodGet, p.base()+"/transaction/verify/"+url.PathEscape(ref), p.Secret, nil, &out); err != nil {
		return Transaction{}, err
	}
	d := out.Data
	return Transaction{Reference: d.Reference, ProviderID: strconv.FormatInt(d.ID, 10), Currency: d.Currency, Email: d.Customer.Email, AmountMinor: d.Amount,
		Succeeded: d.Status == "success", Failed: d.Status == "failed" || d.Status == "reversed"}, nil
}

func (p *Paystack) HandleWebhook(h http.Header, body []byte) (string, string, error) {
	m := hmac.New(sha512.New, []byte(p.Secret))
	m.Write(body)
	got, err := hex.DecodeString(h.Get("x-paystack-signature"))
	if err != nil || p.Secret == "" || !hmac.Equal(got, m.Sum(nil)) {
		return "", "", ErrSignature
	}
	var ev struct {
		Event string
		Data  struct{ Reference string }
	}
	if err := json.Unmarshal(body, &ev); err != nil {
		return "", "", err
	}
	return ev.Event + ":" + ev.Data.Reference, ev.Data.Reference, nil
}

func (p *Paystack) RefundTransaction(ctx context.Context, id string, amount int64) error {
	var out struct{ Status bool }
	err := call(ctx, defaultClient(p.Client), http.MethodPost, p.base()+"/refund", p.Secret, map[string]any{"transaction": id, "amount": amount}, &out)
	if err == nil && !out.Status {
		err = errors.New("paystack refused the refund")
	}
	return err
}

// Flutterwave (v3). Amounts are decimal major units on the wire; conversion
// happens only here. Supported currencies all use two minor digits.
type Flutterwave struct {
	Secret, WebhookHash, BaseURL string
	Client                       *http.Client
}

func (f *Flutterwave) Name() string { return "flutterwave" }
func (f *Flutterwave) Currencies() []string {
	return []string{"NGN", "GHS", "KES", "ZAR", "USD", "EUR", "GBP"}
}

func (f *Flutterwave) base() string {
	if f.BaseURL != "" {
		return f.BaseURL
	}
	return "https://api.flutterwave.com/v3"
}

func major(minor int64) json.Number {
	return json.Number(fmt.Sprintf("%d.%02d", minor/100, minor%100))
}

// toMinor converts a decimal string without floating point.
func toMinor(n json.Number) (int64, error) {
	whole, frac, _ := strings.Cut(n.String(), ".")
	if len(frac) > 2 && strings.Trim(frac[2:], "0") != "" {
		return 0, errors.New("unexpected amount precision")
	}
	frac = (frac + "00")[:2]
	return strconv.ParseInt(whole+frac, 10, 64)
}

func (f *Flutterwave) InitializeCheckout(ctx context.Context, c Checkout) (string, error) {
	var out struct {
		Status string
		Data   struct{ Link string }
	}
	err := call(ctx, defaultClient(f.Client), http.MethodPost, f.base()+"/payments", f.Secret, map[string]any{
		"tx_ref": c.Reference, "amount": major(c.AmountMinor), "currency": c.Currency, "redirect_url": c.CallbackURL, "customer": map[string]string{"email": c.Email},
	}, &out)
	if err == nil && (out.Status != "success" || out.Data.Link == "") {
		err = errors.New("flutterwave did not return a checkout url")
	}
	return out.Data.Link, err
}

func (f *Flutterwave) VerifyTransaction(ctx context.Context, ref string) (Transaction, error) {
	var out struct {
		Data struct {
			ID       int64
			Status   string
			TxRef    string `json:"tx_ref"`
			Amount   json.Number
			Currency string
			Customer struct{ Email string }
		}
	}
	if err := call(ctx, defaultClient(f.Client), http.MethodGet, f.base()+"/transactions/verify_by_reference?tx_ref="+url.QueryEscape(ref), f.Secret, nil, &out); err != nil {
		return Transaction{}, err
	}
	d := out.Data
	amount, err := toMinor(d.Amount)
	if err != nil {
		return Transaction{}, err
	}
	return Transaction{Reference: d.TxRef, ProviderID: strconv.FormatInt(d.ID, 10), Currency: d.Currency, Email: d.Customer.Email, AmountMinor: amount,
		Succeeded: d.Status == "successful", Failed: d.Status == "failed"}, nil
}

func (f *Flutterwave) HandleWebhook(h http.Header, body []byte) (string, string, error) {
	if f.WebhookHash == "" || subtle.ConstantTimeCompare([]byte(h.Get("verif-hash")), []byte(f.WebhookHash)) != 1 {
		return "", "", ErrSignature
	}
	var ev struct {
		Event string
		Data  struct {
			TxRef string `json:"tx_ref"`
		}
	}
	if err := json.Unmarshal(body, &ev); err != nil {
		return "", "", err
	}
	return ev.Event + ":" + ev.Data.TxRef, ev.Data.TxRef, nil
}

func (f *Flutterwave) RefundTransaction(ctx context.Context, id string, amount int64) error {
	var out struct{ Status string }
	err := call(ctx, defaultClient(f.Client), http.MethodPost, f.base()+"/transactions/"+url.PathEscape(id)+"/refund", f.Secret, map[string]any{"amount": major(amount)}, &out)
	if err == nil && out.Status != "success" {
		err = errors.New("flutterwave refused the refund")
	}
	return err
}
