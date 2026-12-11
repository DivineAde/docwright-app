# Testing

- Go unit tests: state machine, permissions, crypto, webhook signatures and address filtering, payment adapters, proxy headers.
- Go integration tests (`backend/tests`, need `TEST_DATABASE_URL`): signing lifecycle, payment settlement, route/contract match.
- Vitest: signing SDK.
- Manual Playwright walkthrough done once: register through to public verification, desktop and phone, with no console errors. It is not part of the repository's test suite.

Gaps: no web component tests, no automated browser tests, no load tests, no live-provider tests.
