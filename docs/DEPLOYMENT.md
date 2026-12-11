# Deployment

Build `infra/docker/backend.Dockerfile` (run `api`, `worker`, `scheduler`) and `infra/docker/web.Dockerfile` (pass `NEXT_PUBLIC_API_URL` as a build argument).

`APP_ENV=production` refuses to start without B2, SMTP, ClamAV, Redis and HTTPS URLs. Also:

- Serve web and API as sibling hosts and set `AUTH_COOKIE_DOMAIN`.
- Set `TRUSTED_PROXY_HOPS` to the number of proxies before the API. Wrong values corrupt rate limits and signer IP evidence.
- Keep `ENCRYPTION_KEY` in a secret manager and back it up.
- Use managed PostgreSQL with TLS and point-in-time recovery.
- Migrations run at startup; roll out one backend instance first.

The images have not been built by the author.
