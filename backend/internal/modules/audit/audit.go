// Package audit writes and verifies the append-only, hash-chained event log.
//
// The chain gives tamper evidence, not immutability: someone with database
// owner rights could drop the trigger and rebuild the chain. Exporting chain
// heads to independent storage is the next control to add.
package audit

import (
	"context"
	"encoding/json"
	"time"

	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/database"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Actor struct {
	Type, ID, Label, IP, UserAgent string
}

var System = Actor{Type: "system", ID: "system", Label: "Docwright"}

type Event struct {
	ID         uuid.UUID      `json:"id"`
	OrgID      uuid.UUID      `json:"organization_id"`
	DocumentID *uuid.UUID     `json:"document_id"`
	Seq        int64          `json:"seq"`
	Action     string         `json:"action"`
	ActorType  string         `json:"actor_type"`
	ActorID    string         `json:"actor_id"`
	ActorLabel string         `json:"actor_label"`
	IP         string         `json:"ip"`
	UserAgent  string         `json:"user_agent"`
	Metadata   map[string]any `json:"metadata"`
	RequestID  string         `json:"request_id"`
	CreatedAt  time.Time      `json:"created_at"`
	PrevHash   string         `json:"prev_hash"`
	Hash       string         `json:"hash"`
}

func (e Event) digest() string {
	e.Hash = ""
	e.CreatedAt = e.CreatedAt.UTC()
	if e.Metadata == nil {
		e.Metadata = map[string]any{}
	}
	b, _ := json.Marshal(e) // map keys are sorted, so this is deterministic
	return crypto.SHA256Hex(b)
}

// Record appends an event. It must be called inside the transaction that makes
// the change, so that state and evidence commit together.
func Record(ctx context.Context, tx pgx.Tx, org uuid.UUID, doc *uuid.UUID, action string, a Actor, meta map[string]any) error {
	chain := org.String()
	if doc != nil {
		chain += doc.String()
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, chain); err != nil {
		return err
	}
	e := Event{ID: uuid.New(), OrgID: org, DocumentID: doc, Action: action, ActorType: a.Type, ActorID: a.ID, ActorLabel: a.Label,
		IP: a.IP, UserAgent: a.UserAgent, Metadata: map[string]any{}, RequestID: httpx.RequestID(ctx), CreatedAt: time.Now().UTC().Truncate(time.Microsecond)}
	if meta != nil {
		// Round trip so that number types hash the same as when read back.
		b, err := json.Marshal(meta)
		if err != nil {
			return err
		}
		if err := json.Unmarshal(b, &e.Metadata); err != nil {
			return err
		}
	}
	err := tx.QueryRow(ctx, `SELECT seq, hash FROM audit_events WHERE organization_id=$1 AND document_id IS NOT DISTINCT FROM $2 ORDER BY seq DESC LIMIT 1`, org, doc).Scan(&e.Seq, &e.PrevHash)
	if err != nil && err != pgx.ErrNoRows {
		return err
	}
	e.Seq++
	e.Hash = e.digest()
	_, err = tx.Exec(ctx, `INSERT INTO audit_events (id,organization_id,document_id,seq,action,actor_type,actor_id,actor_label,ip,user_agent,metadata,request_id,created_at,prev_hash,hash)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
		e.ID, org, doc, e.Seq, action, a.Type, a.ID, a.Label, a.IP, a.UserAgent, e.Metadata, e.RequestID, e.CreatedAt, e.PrevHash, e.Hash)
	return err
}

// ForDocument returns the chain in order and whether it verifies.
func ForDocument(ctx context.Context, q database.Querier, org, doc uuid.UUID) ([]Event, bool, error) {
	rows, err := q.Query(ctx, `SELECT id,organization_id,document_id,seq,action,actor_type,actor_id,actor_label,ip,user_agent,metadata,request_id,created_at,prev_hash,hash
		FROM audit_events WHERE organization_id=$1 AND document_id=$2 ORDER BY seq`, org, doc)
	if err != nil {
		return nil, false, err
	}
	events, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Event, error) {
		var e Event
		err := r.Scan(&e.ID, &e.OrgID, &e.DocumentID, &e.Seq, &e.Action, &e.ActorType, &e.ActorID, &e.ActorLabel, &e.IP, &e.UserAgent, &e.Metadata, &e.RequestID, &e.CreatedAt, &e.PrevHash, &e.Hash)
		e.CreatedAt = e.CreatedAt.UTC()
		return e, err
	})
	if err != nil {
		return nil, false, err
	}
	return events, Verify(events), nil
}

// Verify recomputes every link of a single chain.
func Verify(events []Event) bool {
	prev := ""
	for i, e := range events {
		if e.Seq != int64(i+1) || e.PrevHash != prev || e.digest() != e.Hash {
			return false
		}
		prev = e.Hash
	}
	return true
}
