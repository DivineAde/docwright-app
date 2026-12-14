# Product status

The full requirement is the "Docwright Master Product Specification". This is what the code does today.

"Tested" means covered by automated tests or the manual browser walkthrough against local services.

## Built and tested
- Register, verify email, sign in
- Organisations and tenant checks
- PDF upload, checks, processing
- Recipients with sequential or parallel order, signers, approvers, copies
- Field placement editor and autosave
- Signing with email code, typed signature, consent
- Signed PDF and certificate generation
- Audit chain and public verification
- Payment settlement logic (against a test double)
- Webhook signing; idempotency; API/OpenAPI route match

## Built, lightly or not tested end to end
- MFA, password reset, session management, invitations, role changes, ownership transfer
- Void, resend, decline, expiry, reminders, duplicate
- Drawn and uploaded signatures, access codes
- Templates, API keys, test mode, webhook delivery and retry
- Embedded signing, signing SDK (unit tests only for the SDK), React wrapper
- Backblaze B2, SMTP, ClamAV, Paystack, Flutterwave adapters (**never run against live services**)
- Dockerfiles, compose stack, CI workflow (**never executed**)

## Partial
- Billing: each period is a new checkout. No automatic renewal, cancellation, invoices or refund route; no `subscription.created`/`cancelled` events. **Plan prices are placeholders.**
- Marketing and developer docs are pages inside the web app, not separate apps.
- Audit trail is viewable but cannot be exported.

## Not built
- Google OAuth, passkeys, SAML, OIDC, SCIM, custom roles
- Teams, workspaces, contacts
- Account deletion, personal data export, retention policies
- Folder management UI, tags, document versioning, per-document sharing, server thumbnails
- Conditional fields, attachment-request field, delegation, workflow automation
- Admin dashboard
- In-app notifications, email bounce handling, webhook failure notices and endpoint verification
- Certificate-backed PDF signatures
- Translations
- Storybook; ESLint, Prettier, golangci-lint; component and automated browser test suites
- OpenTelemetry, error tracking, metrics, alerting, Terraform
- Row-level security

## Choices that differ from the specification
Own shadcn-style UI components (Radix, class-variance-authority, Tailwind tokens) in `packages/ui` instead of the shadcn CLI registry; Go HTML templates instead of React Email; hand-written pgx instead of sqlc; a small embedded migrator instead of golang-migrate; `log/slog` instead of zerolog.

## Legal
Electronic signature validity depends on jurisdiction and document type. Have counsel review the consent text, certificate, privacy notice and terms before launch.
