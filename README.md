<p align="center">
  <img src="docs/assets/banner.svg" alt="Docwright: get it signed, keep the proof" width="100%">
</p>

<p align="center">
  <b>A self-hostable e-signature platform.</b><br>
  Send a PDF, collect signatures from any device, and keep an audit trail that proves nobody touched it afterwards.
</p>

<p align="center">
  <img alt="Go 1.26" src="https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white">
  <img alt="PostgreSQL 16" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white">
  <img alt="OpenAPI 3.1" src="https://img.shields.io/badge/OpenAPI-3.1-6BA539?logo=openapiinitiative&logoColor=white">
</p>

<p align="center">
  <a href="#quick-start-no-docker">Quick start</a> ·
  <a href="#using-the-api">API</a> ·
  <a href="#deploying">Deploy</a> ·
  <a href="docs/PRODUCT_REQUIREMENTS.md">Honest status</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/shot-home-dark.webp">
  <img src="docs/assets/shot-home-light.webp" alt="The Docwright home page: Get it signed, keep the proof" width="100%">
</picture>

> **Read [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md) first.** It lists, honestly, what is built and tested, what is built but untested against live services, and what is not built. Nothing in this README claims more than that file.

## Highlights

- **Evidence, not just a signature.** Every action lands in a hash-chained audit trail. A completed document gets a signed PDF and a certificate, and anyone can check a file against its recorded hash on a public page.
- **Built for developers.** A REST API with an OpenAPI 3.1 contract kept in step with the real routes by a test, test and live keys with scopes, idempotency keys, HMAC-signed webhooks with retries, and an embeddable signing SDK.
- **Calm to use.** A drag-and-drop field editor with autosave, sequential or parallel signing, drawn, typed or uploaded signatures, reminders, void, resend and expiry.
- **Runs where you want.** Three small Go programs and one Next.js app. Run it on a laptop with `pnpm dev`, in Docker, or split across Vercel, Render and Backblaze B2.
- **No ORM, no magic.** Hand-written SQL through pgx, SQL migrations that run at start-up, and a job queue that lives in the same PostgreSQL.
- **Light and dark.** The whole web app and the marketing site follow your theme, respect reduced motion, and use CSS-only animation with no animation library.

<details>
<summary><b>More screenshots</b> (light and dark follow your GitHub theme)</summary>
<br>

<table>
  <tr>
    <td width="50%">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/shot-product-dark.webp"><img src="docs/assets/shot-product-light.webp" alt="Product page"></picture>
      <sub><b>Product</b>: how a document goes from upload to proof.</sub>
    </td>
    <td width="50%">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/shot-security-dark.webp"><img src="docs/assets/shot-security-light.webp" alt="Security page"></picture>
      <sub><b>Security</b>: what is protected and how.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/shot-developers-dark.webp"><img src="docs/assets/shot-developers-light.webp" alt="API documentation page"></picture>
      <sub><b>API documentation</b>: served by the app at <code>/developers</code>.</sub>
    </td>
    <td width="50%">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/shot-pricing-dark.webp"><img src="docs/assets/shot-pricing-light.webp" alt="Pricing page"></picture>
      <sub><b>Pricing</b>: plan prices are placeholders.</sub>
    </td>
  </tr>
</table>

<p align="center"><img src="docs/assets/shot-mobile.webp" alt="Mobile layout" width="260"><br><sub>Mobile layout.</sub></p>

</details>

## Contents

- [What it does](#what-it-does)
- [How it fits together](#how-it-fits-together)
- [Quick start (no Docker)](#quick-start-no-docker)
- [Quick start (Docker)](#quick-start-docker)
- [Configuration](#configuration)
- [Using the API](#using-the-api)
- [Deploying](#deploying)
- [Testing and checks](#testing-and-checks)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Status and limitations](#status-and-limitations)
- [Troubleshooting](#troubleshooting)
- [Licence](#licence)

## What it does

| Area | Capabilities |
| --- | --- |
| Documents | PDF upload with type, size and malware checks, processing, drag-and-drop field editor with autosave |
| Recipients | Signers, approvers and copy recipients; sequential or parallel order; resend, void, decline, expiry, reminders |
| Signing | Email code verification, typed, drawn or uploaded signature, explicit consent, optional access code |
| Evidence | Hash-chained audit trail, signed PDF, completion certificate, public verification by file hash |
| Accounts | Email and password, email verification, MFA (TOTP), sessions, organisations, roles, invitations |
| Developers | REST API with OpenAPI contract, test and live API keys, idempotency keys, signed webhooks, embedded signing |
| Billing | Paystack and Flutterwave checkout with a settlement flow (see limitations) |

## How it fits together

```mermaid
flowchart LR
  B([Browser]) --> W["Next.js web app<br/>apps/web"]
  W -->|"/v1"| A["Go API<br/>cmd/api"]
  SDK([Embedded signing SDK]) --> W
  A --> PG[("PostgreSQL<br/>data + River queue")]
  A --> S[("Object storage<br/>local disk or Backblaze B2")]
  PG -.jobs.-> WK["Worker<br/>cmd/worker"]
  WK --> E["Email (SMTP)"]
  WK --> H["Webhook deliveries"]
  WK --> P["PDF processing and sealing"]
  SC["Scheduler<br/>cmd/scheduler"] -.sweeps.-> PG
```

- **API** (`backend/cmd/api`): chi router, hand-written SQL through pgx/v5 (no ORM), SQL migrations that run at start-up.
- **Worker** (`backend/cmd/worker`): River jobs for email, webhook delivery with retry, PDF processing, sealing.
- **Scheduler** (`backend/cmd/scheduler`): periodic sweeps. With `EMBED_WORKER=true` the API runs the worker and the sweeps itself, which suits hosts without background workers.
- **Web** (`apps/web`): Next.js 16 (App Router, standalone output), React 19, Tailwind v4, TanStack Query. The marketing site, dashboard, editor and signing pages live in one app.
- **Contract** (`contracts/openapi/docwright.yaml`): the source for `packages/api-client`; a test keeps it in step with the real routes.

### A document, start to finish

```mermaid
sequenceDiagram
  autonumber
  participant You as You or your server
  participant API as Docwright API
  participant Store as Object storage
  participant Signer
  You->>API: POST /documents
  You->>API: POST /documents/{id}/upload-url
  You->>Store: PUT the PDF
  You->>API: confirm-upload (checks, scan, process)
  You->>API: recipients, fields, send
  API-->>Signer: Email with a signing link
  Signer->>API: Verify with an emailed code
  Signer->>API: Sign (typed, drawn or uploaded) and consent
  API->>API: Append to the hash-chained audit trail
  API-->>You: Webhook document.completed
  You->>API: GET /documents/{id}/download (signed PDF + certificate)
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SIGNING_ENGINE.md](docs/SIGNING_ENGINE.md), [docs/STORAGE_ARCHITECTURE.md](docs/STORAGE_ARCHITECTURE.md).

## Quick start (no Docker)

You need Go 1.26, Node 22, pnpm 10 and a running PostgreSQL 16. Redis is optional locally (rate limiting falls back to memory).

```bash
createdb docwright            # or create the database any way you like
pnpm install
pnpm dev
```

`pnpm dev` creates `.env` from `.env.example` (with a fresh `ENCRYPTION_KEY`), then starts the API, worker, scheduler and web app together. It works on macOS, Linux and Windows.

- Web: <http://localhost:3000>
- API: <http://localhost:8080/v1>
- Email is not sent locally. With `EMAIL_PROVIDER=log`, verification links and codes are printed in the `[worker]` log lines.
- Files are stored under `.data/storage` (`STORAGE_DRIVER=local`).

If `DATABASE_URL` in `.env` does not match your PostgreSQL user, password or database, edit it and rerun.

## Quick start (Docker)

```bash
cp .env.example .env
# put a real key in ENCRYPTION_KEY:
openssl rand -base64 32
docker compose up --build
```

Web <http://localhost:3000>, mail catcher <http://localhost:8025>, API <http://localhost:8080>. The images and compose stack have not been built or run by the author; expect to fix small things.

## Configuration

Everything is environment variables; `.env.example` is the annotated reference. The ones you will touch most:

| Variable | Purpose |
| --- | --- |
| `APP_ENV` | `development` or `production`. Production refuses to start with unsafe settings (see below). |
| `APP_URL`, `API_URL` | Public URLs of the web app and the API. Must be `https` in production. |
| `NEXT_PUBLIC_API_URL` | API URL baked into the web build (Vercel and Docker build argument). |
| `NEXT_PUBLIC_API_PROXY`, `API_INTERNAL_URL` | Same-origin proxy: the browser calls `/v1` on the web host and Next.js forwards it to the API. Use this when the web and API live on unrelated domains. |
| `DATABASE_URL` | PostgreSQL connection string. Migrations run at API start. |
| `ENCRYPTION_KEY` | **Required.** 32 bytes, base64. Encrypts MFA secrets and webhook secrets. **Back it up: if you lose it, those values cannot be read again.** |
| `AUTH_COOKIE_DOMAIN` | Needed when web and API are sibling subdomains (for example `.example.com`). |
| `REDIS_URL` | Rate limiting. Required in production; empty means in-memory. |
| `STORAGE_DRIVER` | `local` or `b2`. |
| `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_ACCESS_KEY_ID`, `B2_SECRET_ACCESS_KEY` | Backblaze B2 (S3 API). |
| `STORAGE_ORIGIN` | The storage origin the browser uploads to, added to the web app's `connect-src` policy. Required for direct uploads, locally too. |
| `EMAIL_PROVIDER` | `log` (print) or `smtp`. |
| `EMAIL_FROM` | Must be `Name <address@example.com>`; a bare or malformed value fails with `no angle-addr`. |
| `SMTP_ADDR`, `SMTP_USER`, `SMTP_PASSWORD` | For Gmail: `smtp.gmail.com:587` and an App Password. |
| `CLAMAV_ADDR` / `ALLOW_NO_MALWARE_SCAN` | Malware scanning. Production needs one; `ALLOW_NO_MALWARE_SCAN=true` skips scanning (uploads are then unscanned). |
| `EMBED_WORKER` | Run the worker and scheduler inside the API process. |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the API. Wrong values corrupt rate limits and signer IP evidence. |
| `PAYSTACK_SECRET_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_SECRET` | Optional payment providers. |
| `ALLOW_PRIVATE_WEBHOOKS` | Development only: allow webhooks to loopback and private addresses. |

**What production mode enforces:** `STORAGE_DRIVER=b2`, a real email provider, `REDIS_URL`, `https` for `APP_URL` and `API_URL`, and either `CLAMAV_ADDR` or `ALLOW_NO_MALWARE_SCAN=true`.

Never commit `.env` or paste secrets into issues, chats or logs.

## Using the API

Base path `/v1`. Authenticate with an API key created in the dashboard under Developers:

```bash
curl "$API/v1/documents" -H "Authorization: Bearer $DOCWRIGHT_KEY"
```

- Keys starting `dw_test_` only see test data; `dw_live_` keys see live data.
- Send an `Idempotency-Key` header (up to 200 characters) on creating requests. A repeat replays the first success; a different body is rejected with `IDEMPOTENCY_KEY_REUSED`.
- Errors are RFC 9457 problem documents with a stable `code` and a `request_id`.
- API keys are limited to 300 requests a minute.
- Webhooks carry `Docwright-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`.

The in-app guide at `/developers` has copy-paste examples for uploading, sending, embedding and verifying webhooks. The full contract is [contracts/openapi/docwright.yaml](contracts/openapi/docwright.yaml); the rules are in [docs/API_STANDARDS.md](docs/API_STANDARDS.md) and [docs/WEBHOOKS.md](docs/WEBHOOKS.md).

## Deploying

The pieces are independent, so you can mix hosts. A setup that is known to fit the code (but has **not** been verified end to end by the author):

| Piece | Where | Notes |
| --- | --- | --- |
| Web | Vercel (root `apps/web`) | Set `NEXT_PUBLIC_API_URL`; set `NEXT_PUBLIC_API_PROXY=1` and `API_INTERNAL_URL` when the API is on another domain. |
| API | Render web service | `render.yaml` is a Blueprint. Manual: root `backend`, build `go build -o bin/ ./cmd/...`, start `./bin/api`, port 10000. |
| Worker and scheduler | Same Render service | Set `EMBED_WORKER=true` (Render has no free background worker). On a sleeping free instance, sweeps catch up when it wakes. |
| Database | Managed PostgreSQL 16 | Use TLS and backups. |
| Files | Backblaze B2 | Keep the bucket **private**. |
| Email | Gmail SMTP or any SMTP provider | App Password for Gmail. |

### Backblaze B2 CORS

Browsers upload directly to B2 with a signed URL, so the bucket needs a CORS rule for the S3 API. The "Share everything" option in the B2 web UI does **not** cover it; set the rule with the `b2` CLI. Allow your web origin(s), the operations `s3_put`, `s3_get`, `s3_head`, and allowed headers `*`. Add `http://localhost:3000` if you upload from a local run. Also set `STORAGE_ORIGIN` to your bucket's S3 endpoint, for example `https://s3.eu-central-003.backblazeb2.com`, and restart the web app.

Use an application key restricted to one bucket for the app, and delete any broad key you used for setup.

### Cookies across domains

A cross-site `SameSite=Lax` session cookie is not sent between unrelated domains. Either enable the same-origin proxy (`NEXT_PUBLIC_API_PROXY=1`) or serve web and API as sibling subdomains and set `AUTH_COOKIE_DOMAIN`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/DISASTER_RECOVERY.md](docs/DISASTER_RECOVERY.md).

## Testing and checks

```bash
pnpm typecheck && pnpm test && pnpm build

cd backend
go vet ./...
TEST_DATABASE_URL="postgres://user:pass@localhost:5432/docwright_test?sslmode=disable" go test ./...
```

Backend tests that touch the database need `TEST_DATABASE_URL`; they are skipped without it. After editing the OpenAPI file run `pnpm generate` to refresh `packages/api-client`. CI lives in `.github/workflows` and has never been executed by the author. See [docs/TESTING.md](docs/TESTING.md).

## Repository layout

| Path | Contents |
| --- | --- |
| `apps/web` | Next.js app: marketing site, auth, dashboard, editor, signing pages |
| `backend/cmd` | `api`, `worker`, `scheduler` entry points |
| `backend/internal/modules` | identity, organizations, permissions, documents, signing, templates, developer, billing, notifications, audit, verification |
| `backend/internal/platform` | config, database, storage, email, pdf, scan, crypto, payments, httpx |
| `backend/migrations` | SQL migrations |
| `contracts/openapi` | The API contract |
| `packages/ui` | Shadcn-style components built on Radix |
| `packages/api-client` | Generated types and client |
| `packages/signing-sdk`, `packages/react` | Embeddable signing and its React wrapper |
| `packages/design-tokens` | Colours, type and spacing |
| `infra`, `render.yaml` | Dockerfiles, compose, Render Blueprint |
| `docs` | Architecture and operations notes |

## Documentation

[Product status](docs/PRODUCT_REQUIREMENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Authentication](docs/AUTHENTICATION.md) · [API standards](docs/API_STANDARDS.md) · [Webhooks](docs/WEBHOOKS.md) · [Signing engine](docs/SIGNING_ENGINE.md) · [Storage](docs/STORAGE_ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Payments](docs/PAYMENT_ARCHITECTURE.md) · [Errors](docs/ERROR_HANDLING.md) · [Observability](docs/OBSERVABILITY.md) · [Deployment](docs/DEPLOYMENT.md) · [Disaster recovery](docs/DISASTER_RECOVERY.md) · [Testing](docs/TESTING.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Status and limitations

- Storage, SMTP, ClamAV and payment adapters have never been run against live services by the author.
- Billing creates a new checkout for each period: no automatic renewal, cancellation, invoices or refunds. Plan prices are placeholders.
- PDF signatures are not certificate-backed; evidence is the audit chain, certificate and file hashes.
- Not built: SSO and SAML, passkeys, teams, account deletion and data export, audit export, document versioning.
- Electronic signature validity depends on jurisdiction and document type. Have counsel review the consent text, certificate, privacy notice and terms before launch.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Signup email never arrives | No worker is running. Run `pnpm dev`, or set `EMBED_WORKER=true` on the API. Locally the code is in the `[worker]` log. |
| `EMAIL_FROM: mail: no angle-addr` | Use `Name <address@example.com>`. |
| `could not reach the server` on the deployed site | `NEXT_PUBLIC_API_URL` was not set at build time. Set it and redeploy the web app. |
| Login works, then you are signed out (401 on `/users/me`) | Cross-site cookie. Enable the proxy or use sibling subdomains with `AUTH_COOKIE_DOMAIN`. |
| API refuses to start in production | Read the error: it names the missing setting (B2 secret, https URLs, malware scan). |
| Upload says "Failed to fetch" | B2 CORS rule missing, or `STORAGE_ORIGIN` not set. |
| Browser console: CSP `connect-src` violation on upload | Set `STORAGE_ORIGIN` and restart `pnpm dev` fully. |
| MFA or webhook secrets stop working | `ENCRYPTION_KEY` changed. Restore the original. |

## Licence

The project has no licence file yet; choose one before publishing. The bundled DejaVu fonts keep their own licence (see the font directory).
