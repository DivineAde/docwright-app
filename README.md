# Docwright

Document signing platform: a Next.js web app and a Go API, worker and scheduler, on PostgreSQL and Redis.

**Read [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md) before planning a launch.** It lists, area by area, what is built, what is partial and what is not built. Live Backblaze B2, Paystack, Flutterwave, SMTP and ClamAV services have not been exercised.

## Run with Docker

```bash
cp .env.example .env
echo "ENCRYPTION_KEY=$(openssl rand -base64 32)" >> .env
docker compose up --build
```

Web http://localhost:3000, captured email http://localhost:8025, API http://localhost:8080.

The Docker images and compose stack have not been built or run by the author (no registry access); the compose file passes `docker compose config`, and the same build commands pass outside Docker.

## Run locally (no Docker needed)

Needs Go 1.26, Node 22, pnpm 10 and PostgreSQL 16. Redis, SMTP and cloud storage are not needed locally.

```bash
pnpm install
pnpm dev
```

`pnpm dev` creates `.env` (with a generated key) on first run, uses your PostgreSQL at `DATABASE_URL` (default `postgres://docwright:docwright@localhost:5432/docwright`; create that user and database, or let it start one with Docker if you have it), then runs the API, worker, scheduler and web app. Open http://localhost:3000. Verification links and signing codes appear in the terminal lines tagged `[worker]`.

## Check

```bash
pnpm typecheck && pnpm test && pnpm build
cd backend && go vet ./...
TEST_DATABASE_URL=postgres://... go test ./...   # use a throwaway database
```

Without `TEST_DATABASE_URL` the integration tests are skipped.

## Layout

| Path | Contents |
|---|---|
| `apps/web` | Public pages, dashboard, editor, signing, embed, verification |
| `backend/cmd` | `api`, `worker`, `scheduler` |
| `backend/internal/modules` | Business modules |
| `backend/internal/platform` | Database, storage, email, PDF, payments, scanning |
| `backend/migrations` | SQL, applied at process start |
| `contracts/openapi` | API contract; a test keeps it matched to the routes |
| `packages` | UI, design tokens, API client, signing SDK, React wrapper |
| `docs` | Architecture and operations |

DejaVu Sans fonts in `backend/internal/platform/pdf/fonts` are redistributed under the [DejaVu Fonts licence](https://dejavu-fonts.github.io/License.html). The project itself has no licence file yet; choose one.
