# 1. Modular monolith with Postgres-backed jobs

One codebase, three processes. River keeps jobs in PostgreSQL so a change and its side effects commit together, without a separate broker or outbox table. Revisit if job volume competes with request traffic.
