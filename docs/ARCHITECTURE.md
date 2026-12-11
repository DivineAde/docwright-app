# Architecture

A modular monolith in three processes sharing PostgreSQL: `api` serves HTTP, `worker` runs River jobs (email, PDF processing, finalisation, webhooks, sweep), `scheduler` enqueues the sweep every minute. Redis holds rate-limit counters. Files live in object storage and move directly between browser and storage by short-lived signed URL.

`modules/*` hold business rules; `platform/*` hold adapters; `app` wires them. Jobs are inserted in the same transaction as the change that causes them, so River's tables are the outbox.

The sweep expires documents, sends reminders, removes expired links, codes, tokens and idempotency keys, purges uploads never completed within 24 hours, and reconciles pending payments.
