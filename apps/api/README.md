# @ideaven/api

The Ideaven API service. Phase 2 adds full user authentication on top of the
Phase 1 liveness/middleware foundation. Sessions are HttpOnly cookies using
the OWASP selector/verifier token pattern; passwords are hashed with Argon2id.

```bash
pnpm dev        # go run ./cmd/api  → :8080
pnpm build      # go build -o bin/api ./cmd/api
pnpm test       # go test ./...
pnpm check      # go vet ./...
```

Requires a reachable PostgreSQL instance; in development the target database
is created automatically on startup and migrations run embedded.

Endpoints:

```
GET  /api/health                     liveness
POST /api/auth/register              create account (starts session)
POST /api/auth/login                 sign in (rate limited)
POST /api/auth/logout                clear session
GET  /api/auth/me                    current user from session cookie
POST /api/auth/forgot-password       request reset link (opaque, rate limited)
POST /api/auth/validate-reset-token  check a reset token (rate limited)
POST /api/auth/reset-password        consume token, set new password (rate limited)
POST /api/auth/verify-email          confirm email via token
POST /api/auth/resend-verification   resend verification email (rate limited)
```

Configuration:

| Variable              | Default                                                             | Purpose                       |
| --------------------- | ------------------------------------------------------------------- | ----------------------------- |
| `API_ADDR`            | `:8080`                                                             | Listen address                |
| `API_ALLOWED_ORIGINS` | —                                                                   | Comma-separated CORS origins  |
| `DATABASE_URL`        | `postgres://ideaven:ideaven@127.0.0.1:5432/ideaven?sslmode=disable` | PostgreSQL DSN                |
| `SESSION_SECRET`      | dev-generated                                                       | HMAC key for session verifier |
| `API_DEV_ADMIN`       | `false`                                                             | In development only, create the `admin` / `admin` test account |
| `API_TRUSTED_PROXIES` | —                                                                   | Comma-separated proxy IPs/CIDRs whose `X-Forwarded-For` is trusted for rate limiting (empty = trust none) |
| `APP_URL`             | `http://localhost:3000`                                             | Base URL used in email links  |
| `API_ENV`             | `development`                                                       | `production` enables Secure cookies |

For isolated local testing, set `API_DEV_ADMIN=true` in `apps/api/.env` and
restart the API. This creates a regular test account only; it does not grant
admin privileges. The API refuses to start with this option enabled in
production, and an existing `admin` account is never overwritten.

`API_TRUSTED_PROXIES` should list your reverse proxy / load balancer only when
one sits in front of the API. When empty (the default) the direct socket peer
is always used, so a client cannot evade per-IP rate limits by spoofing
`X-Forwarded-For`. Set it to your proxy's address, e.g.
`API_TRUSTED_PROXIES=10.0.0.0/8,192.168.1.1`.

Architecture: `cmd/api` (entrypoint) → `internal/server` (routes, graceful
shutdown) → `internal/handler` + `internal/auth` (endpoint logic, tests) →
`internal/middleware` (logger, recovery, security headers, CORS, rate
limiting) with `internal/config` for env and `internal/build` for versioning.
The web app consumes these endpoints via `apps/web/src/lib/api.ts`.
