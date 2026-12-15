// Package app wires modules into the API router and the background worker.
// The api, worker and scheduler binaries share it.
package app

import (
	"context"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/docwright/docwright/backend/internal/modules/audit"
	"github.com/docwright/docwright/backend/internal/modules/billing"
	"github.com/docwright/docwright/backend/internal/modules/developer"
	"github.com/docwright/docwright/backend/internal/modules/documents"
	"github.com/docwright/docwright/backend/internal/modules/identity"
	"github.com/docwright/docwright/backend/internal/modules/notifications"
	"github.com/docwright/docwright/backend/internal/modules/organizations"
	"github.com/docwright/docwright/backend/internal/modules/signing"
	"github.com/docwright/docwright/backend/internal/modules/templates"
	"github.com/docwright/docwright/backend/internal/modules/verification"
	"github.com/docwright/docwright/backend/internal/platform/config"
	"github.com/docwright/docwright/backend/internal/platform/database"
	"github.com/docwright/docwright/backend/internal/platform/email"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/platform/payments"
	"github.com/docwright/docwright/backend/internal/platform/pdf"
	"github.com/docwright/docwright/backend/internal/platform/scan"
	"github.com/docwright/docwright/backend/internal/platform/storage"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
)

type App struct {
	D             *shared.Deps
	Billing       *billing.Module
	documents     *documents.Module
	signing       *signing.Module
	developer     *developer.Module
	notifications *notifications.Module
	local         *storage.Local
}

// Logger installs structured JSON logging.
func Logger(level string) {
	var l slog.Level
	_ = l.UnmarshalText([]byte(level))
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: l})))
}

// New connects to infrastructure and migrates. worker enables job processing.
func New(ctx context.Context, cfg config.Config, worker bool) (*App, error) {
	db, err := database.Open(ctx, cfg.DatabaseURL, cfg.DatabaseMaxConns)
	if err != nil {
		return nil, err
	}
	if err := database.Migrate(ctx, db); err != nil {
		return nil, err
	}
	limiter, err := httpx.NewLimiter(cfg.RedisURL)
	if err != nil {
		return nil, err
	}
	a := &App{D: &shared.Deps{Cfg: cfg, DB: db, Limiter: limiter, Mail: email.Log{}, Scanner: scan.None{}}}
	if cfg.EmailProvider == "smtp" {
		a.D.Mail = email.SMTP{Addr: cfg.SMTPAddr, User: cfg.SMTPUser, Password: cfg.SMTPPassword, From: cfg.EmailFrom}
	}
	if cfg.ClamAVAddr != "" {
		a.D.Scanner = scan.ClamAV{Addr: cfg.ClamAVAddr}
	} else if cfg.Production() {
		slog.Warn("malware scanning is off: CLAMAV_ADDR is not set and ALLOW_NO_MALWARE_SCAN=true")
	}
	if cfg.StorageDriver == "b2" {
		a.D.Store = storage.NewB2(cfg.B2Endpoint, cfg.B2Region, cfg.B2Bucket, cfg.B2KeyID, cfg.B2KeySecret)
	} else {
		a.local = &storage.Local{Dir: cfg.StorageDir, BaseURL: cfg.APIURL, Secret: cfg.EncryptionKey, MaxUpload: pdf.MaxBytes}
		a.D.Store = a.local
	}
	providers := map[string]payments.Provider{}
	if cfg.PaystackSecret != "" {
		providers["paystack"] = &payments.Paystack{Secret: cfg.PaystackSecret}
	}
	if cfg.FlutterwaveSecret != "" {
		providers["flutterwave"] = &payments.Flutterwave{Secret: cfg.FlutterwaveSecret, WebhookHash: cfg.FlutterwaveWebhookHash}
	}
	idm := &identity.Module{D: a.D}
	a.Billing = &billing.Module{D: a.D, Providers: providers}
	a.documents = &documents.Module{D: a.D}
	a.signing = &signing.Module{D: a.D}
	a.developer = &developer.Module{D: a.D, Identity: idm}
	a.notifications = &notifications.Module{D: a.D}

	rc := &river.Config{}
	if worker {
		workers := river.NewWorkers()
		river.AddWorker(workers, river.WorkFunc(func(ctx context.Context, j *river.Job[shared.EmailArgs]) error {
			return a.notifications.Deliver(ctx, j.Args)
		}))
		river.AddWorker(workers, river.WorkFunc(func(ctx context.Context, j *river.Job[shared.ProcessDocumentArgs]) error {
			return a.documents.Process(ctx, j.Args.DocumentID)
		}))
		river.AddWorker(workers, river.WorkFunc(func(ctx context.Context, j *river.Job[shared.FinalizeArgs]) error {
			return a.signing.Finalize(ctx, j.Args.DocumentID)
		}))
		river.AddWorker(workers, river.WorkFunc(func(ctx context.Context, j *river.Job[shared.WebhookArgs]) error {
			return a.developer.Deliver(ctx, j.Args.DeliveryID, j.Attempt, j.MaxAttempts)
		}))
		river.AddWorker(workers, river.WorkFunc(func(ctx context.Context, _ *river.Job[shared.SweepArgs]) error { return a.Sweep(ctx) }))
		rc.Workers = workers
		rc.Queues = map[string]river.QueueConfig{river.QueueDefault: {MaxWorkers: 10}}
		rc.FetchPollInterval = 500 * time.Millisecond
	}
	a.D.Queue, err = river.NewClient(riverpgxv5.New(db), rc)
	return a, err
}

// Router builds the public HTTP API.
func (a *App) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(a.baseline)
	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) { httpx.JSON(w, 200, map[string]string{"status": "ok"}) })
	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := a.D.DB.Ping(r.Context()); err != nil {
			httpx.JSON(w, 503, map[string]string{"status": "database unavailable"})
			return
		}
		if err := a.D.Limiter.Ping(r.Context()); err != nil {
			httpx.JSON(w, 503, map[string]string{"status": "redis unavailable"})
			return
		}
		httpx.JSON(w, 200, map[string]string{"status": "ready"})
	})
	idm := a.developer.Identity
	orgs := &organizations.Module{D: a.D}
	tpl := &templates.Module{D: a.D}
	r.Route("/v1", func(r chi.Router) {
		if a.local != nil {
			r.Handle("/local-storage", a.local)
		}
		idm.Routes(r)
		a.signing.Routes(r)
		(&verification.Module{D: a.D}).Routes(r)
		a.Billing.PublicRoutes(r)
		r.Group(func(r chi.Router) {
			r.Use(idm.RequireSession)
			orgs.AccountRoutes(r)
		})
		r.Group(func(r chi.Router) {
			r.Use(a.developer.Authenticate)
			orgs.Routes(r)
			a.documents.Routes(r, a.developer.Idempotent)
			tpl.Routes(r, a.developer.Idempotent)
			a.signing.EmbeddedRoutes(r)
			a.developer.Routes(r)
			a.Billing.Routes(r, a.developer.Idempotent)
		})
	})
	return r
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (s *statusWriter) WriteHeader(c int) { s.status = c; s.ResponseWriter.WriteHeader(c) }

// baseline adds request IDs, security headers, CORS, panic recovery and logs.
func (a *App) baseline(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		if ip, ok := httpx.ForwardedFor(r, a.D.Cfg.TrustedProxyHops); ok {
			r.RemoteAddr = net.JoinHostPort(ip, "0")
		}
		id := "req_" + uuid.NewString()
		r = r.WithContext(httpx.WithRequestID(r.Context(), id))
		h := w.Header()
		h.Set("X-Request-ID", id)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Cache-Control", "no-store")
		if a.D.Cfg.Production() {
			h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		}
		if r.Header.Get("Origin") == a.D.Cfg.AppURL {
			h.Set("Access-Control-Allow-Origin", a.D.Cfg.AppURL)
			h.Set("Access-Control-Allow-Credentials", "true")
			h.Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CSRF-Token, X-Organization-ID, Idempotency-Key")
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
			h.Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		sw := &statusWriter{ResponseWriter: w, status: 200}
		defer func() {
			if v := recover(); v != nil {
				slog.Error("panic", "request_id", id, "value", v)
				httpx.Fail(sw, r, httpx.E(500, "INTERNAL_ERROR", "Something went wrong on our side. Try again."))
			}
			// The route pattern, never the raw path: paths can contain tokens.
			slog.Info("request", "request_id", id, "method", r.Method, "route", chi.RouteContext(r.Context()).RoutePattern(), "status", sw.status, "duration_ms", time.Since(start).Milliseconds())
		}()
		next.ServeHTTP(sw, r)
	})
}

// Sweep expires documents, sends reminders and clears dead data.
func (a *App) Sweep(ctx context.Context) error {
	rows, err := a.D.DB.Query(ctx, `SELECT organization_id,id FROM documents WHERE status IN ('sent','partially_signed') AND expires_at<now() LIMIT 200`)
	if err != nil {
		return err
	}
	type key struct{ org, id uuid.UUID }
	var k key
	var expired []key
	if _, err := pgx.ForEachRow(rows, []any{&k.org, &k.id}, func() error { expired = append(expired, k); return nil }); err != nil {
		return err
	}
	for _, k := range expired {
		if err := a.D.InTx(ctx, func(tx pgx.Tx) error {
			d, err := documents.Load(ctx, tx, k.org, k.id, true)
			if err != nil || !d.Status.InSigning() {
				return err
			}
			if err := documents.SetStatus(ctx, tx, &d, "expired", auditSystem, nil); err != nil {
				return err
			}
			return a.D.Emit(ctx, tx, k.org, d.Livemode, "document.expired", k.id, nil)
		}); err != nil {
			return err
		}
	}
	if err := a.D.InTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `UPDATE recipients r SET notified_at=now() FROM documents d WHERE d.id=r.document_id AND d.status IN ('sent','partially_signed')
			AND d.reminder_days>0 AND r.status IN ('notified','viewed') AND r.notified_at < now()-make_interval(days => d.reminder_days) RETURNING r.id`)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
		if err != nil {
			return err
		}
		for _, id := range ids {
			if err := a.D.Enqueue(ctx, tx, shared.EmailArgs{Template: "signing_reminder", Ref: id}); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		return err
	}
	for _, q := range []string{
		`DELETE FROM signing_links WHERE expires_at<now()`,
		`DELETE FROM signing_otps WHERE expires_at<now()`,
		`DELETE FROM auth_tokens WHERE expires_at<now()-interval '7 days'`,
		`DELETE FROM idempotency_keys WHERE created_at<now()-interval '24 hours'`,
	} {
		if _, err := a.D.DB.Exec(ctx, q); err != nil {
			return err
		}
	}
	if err := documents.PurgeAbandoned(ctx, a.D); err != nil {
		return err
	}
	return a.Billing.Reconcile(ctx)
}

// Serve runs an HTTP server until the context is cancelled.
func Serve(ctx context.Context, addr string, h http.Handler) error {
	srv := &http.Server{Addr: addr, Handler: h, ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 2 * time.Minute, WriteTimeout: 2 * time.Minute, IdleTimeout: 2 * time.Minute}
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	slog.Info("listening", "addr", addr)
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
		stop, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		return srv.Shutdown(stop)
	}
}

// Port formats the configured port.
func Port(p string) string {
	if _, err := strconv.Atoi(p); err != nil {
		return p
	}
	return ":" + p
}

var auditSystem = audit.System
