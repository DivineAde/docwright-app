# Rules for contributors and coding agents

1. Never mark incomplete work as complete. Update `docs/PRODUCT_REQUIREMENTS.md` with the change.
2. Never replace an integration with a fake success response. Report blockers.
3. Business rules live in `backend/internal/modules`; vendor SDKs only in `internal/platform`.
4. Every tenant query filters by `organization_id` (and `livemode` where it applies). A client-supplied organisation ID only selects; membership is checked server side.
5. Authorise through `modules/permissions`. Do not compare role strings elsewhere.
6. State changes go through `documents.SetStatus` and are audited in the same transaction.
7. Side effects are jobs enqueued in the business transaction (`Enqueue`, `Emit`).
8. Job arguments and logs never contain tokens, codes or document content.
9. Change the API contract with the route, then run `pnpm generate`.
10. A migration that has shipped is never edited; add the next number.
11. Done means: `gofmt`, `go vet`, `go test` (with a database), `pnpm typecheck test build`.
