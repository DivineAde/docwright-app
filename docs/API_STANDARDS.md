# API

Contract: `contracts/openapi/docwright.yaml`. Base path `/v1`.

- Auth: `Authorization: Bearer <api key>`, or session cookie plus `X-Organization-ID` and `X-CSRF-Token` on writes. Signers use `Authorization: Signer <session>`.
- Test keys see only test data.
- Send `Idempotency-Key` (up to 200 characters) on creating requests; a repeat replays the first success, a different body is rejected.
- API keys are limited to 300 requests a minute.
- Every response has `X-Request-ID`.
