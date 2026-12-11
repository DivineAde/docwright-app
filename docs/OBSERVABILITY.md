# Observability

JSON logs on stdout with request ID, route pattern (never raw paths), status and duration. `/healthz` is liveness; `/readyz` checks PostgreSQL and Redis. Job failures are in River's `river_job` table.

Not built: metrics, tracing, error tracking, dashboards, alerts. Alert at least on 5xx rate, readiness, discarded jobs and `billing.payment_mismatch`.
