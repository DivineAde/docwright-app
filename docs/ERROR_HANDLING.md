# Errors

Errors are problem+json (RFC 9457) with a stable `code` (for example `PLAN_LIMIT_REACHED`, `SIGNING_SESSION_EXPIRED`, `VALIDATION_FAILED`), a message safe to show, and the request ID. Unexpected errors are logged server side and returned as `INTERNAL_ERROR` without detail.

Handlers return `httpx.E(status, code, message)`. Jobs return errors so River retries; permanent failures move the resource to `failed`.
