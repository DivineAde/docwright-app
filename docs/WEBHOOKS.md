# Webhooks

Envelope: `id`, `type`, `version`, `created_at`, `organization_id`, `livemode`, `resource.id`, `data`.

Header `Docwright-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`. Verify with your endpoint secret, compare in constant time and reject old timestamps.

Up to 8 attempts with River's backoff; 10 second timeout. Delivery can repeat, so de-duplicate on `id`. Private and loopback destinations are refused unless `ALLOW_PRIVATE_WEBHOOKS` is set in development. Event types are listed in `modules/developer/webhooks.go`.
