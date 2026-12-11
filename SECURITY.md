# Security

Report vulnerabilities privately to the maintainers (set a contact address here before launch). Do not open public issues.

## Implemented
- Argon2id passwords; TOTP with replay protection and recovery codes; server-side sessions in HttpOnly cookies with CSRF tokens.
- Tokens, codes and API keys stored as hashes; MFA and webhook secrets encrypted with AES-GCM.
- Role and scope checks on the server; tenant filtering on every query.
- Rate limits on auth, signing, codes and API keys (Redis, with an in-memory fallback).
- CSP with nonces on the web app; restrictive headers on the API.
- Uploads quarantined, type and structure checked, active content rejected, optional ClamAV scan.
- Webhook delivery refuses private network addresses; payment webhooks are signature checked and re-verified with the provider.
- Hash-chained, append-only audit log.

## Known gaps
- No PostgreSQL row-level security; isolation relies on application queries.
- Signed PDFs carry no certificate-backed digital signature. Integrity is established by recorded SHA-256 hashes.
- An owner of the database can disable the audit triggers; the chain head is not anchored externally.
- No external penetration test or formal review.
- Go dependencies were not scanned with `govulncheck` by the author (database unreachable). CI runs it.
