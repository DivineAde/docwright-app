// Package shared carries the dependencies and job contracts used across modules.
package shared

import (
	"context"
	"encoding/json"
	"time"

	"github.com/docwright/docwright/backend/internal/platform/config"
	"github.com/docwright/docwright/backend/internal/platform/email"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/platform/scan"
	"github.com/docwright/docwright/backend/internal/platform/storage"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
)

type Deps struct {
	Cfg     config.Config
	DB      *pgxpool.Pool
	Store   storage.ObjectStorage
	Mail    email.Sender
	Scanner scan.Scanner
	Limiter *httpx.Limiter
	Queue   *river.Client[pgx.Tx]
}

// InTx runs fn in a transaction.
func (d *Deps) InTx(ctx context.Context, fn func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, d.DB, fn)
}

// Enqueue inserts a job in the caller's transaction: it runs only if the
// business change commits.
func (d *Deps) Enqueue(ctx context.Context, tx pgx.Tx, args river.JobArgs) error {
	_, err := d.Queue.InsertTx(ctx, tx, args, nil)
	return err
}

// EmailArgs never carries secrets: the worker mints tokens and codes itself.
type EmailArgs struct {
	Template string    `json:"template"`
	Ref      uuid.UUID `json:"ref"`
}

func (EmailArgs) Kind() string { return "email" }
func (EmailArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 8}
}

type ProcessDocumentArgs struct {
	DocumentID uuid.UUID `json:"document_id"`
}

func (ProcessDocumentArgs) Kind() string                 { return "process_document" }
func (ProcessDocumentArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 5} }

type FinalizeArgs struct {
	DocumentID uuid.UUID `json:"document_id"`
}

func (FinalizeArgs) Kind() string                 { return "finalize_document" }
func (FinalizeArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 10} }

type WebhookArgs struct {
	DeliveryID uuid.UUID `json:"delivery_id"`
}

func (WebhookArgs) Kind() string                 { return "webhook_delivery" }
func (WebhookArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 8} }

type SweepArgs struct{}

func (SweepArgs) Kind() string { return "sweep" }

// Emit is the transactional outbox: the event and one delivery per subscribed
// endpoint are written with the change; HTTP calls happen later in the worker.
func (d *Deps) Emit(ctx context.Context, tx pgx.Tx, org uuid.UUID, livemode bool, eventType string, resource uuid.UUID, data map[string]any) error {
	id := uuid.New()
	payload, err := json.Marshal(map[string]any{
		"id": id, "type": eventType, "version": 1, "created_at": time.Now().UTC(), "organization_id": org,
		"livemode": livemode, "resource": map[string]any{"id": resource}, "data": data,
	})
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO webhook_events (id,organization_id,livemode,type,resource_id,payload) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, org, livemode, eventType, resource, payload); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `INSERT INTO webhook_deliveries (id,event_id,endpoint_id)
		SELECT gen_random_uuid(), $1, id FROM webhook_endpoints WHERE organization_id=$2 AND livemode=$3 AND enabled AND ($4 = ANY(events) OR '*' = ANY(events))
		RETURNING id`, id, org, livemode, eventType)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	for _, delivery := range ids {
		if err := d.Enqueue(ctx, tx, WebhookArgs{DeliveryID: delivery}); err != nil {
			return err
		}
	}
	return nil
}
