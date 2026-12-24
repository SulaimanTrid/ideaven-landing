# Ideaven Third-Party Registry

Central registry of every third-party service, OAuth provider, and external
dependency used by Ideaven. This is the single source of truth for
integration surface — never fork per environment or deployment target.

## OAuth identity providers

Five providers are supported for social sign-in and account linking. Each is
gated on having both a client ID and client secret configured; providers
without credentials have their sign-in buttons hidden on the frontend.

| Provider | Env vars | Auth URL | Token URL | Userinfo endpoint | Scope |
|----------|----------|----------|-----------|-------------------|-------|
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://accounts.google.com/o/oauth2/v2/auth` | `https://oauth2.googleapis.com/token` | `https://www.googleapis.com/oauth2/v2/userinfo` | `openid profile email` |
| Facebook | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | `https://www.facebook.com/v18.0/dialog/oauth` | `https://graph.facebook.com/v18.0/oauth/access_token` | `https://graph.facebook.com/me?fields=id,email,name,picture` | `openid profile email` |
| Discord | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | `https://discord.com/api/oauth2/authorize` | `https://discord.com/api/oauth2/token` | `https://discord.com/api/users/@me` | `openid profile email` |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `https://github.com/login/oauth/authorize` | `https://github.com/login/oauth/access_token` | `https://api.github.com/user` | `openid profile email` |
| GitLab | `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` | `https://gitlab.com/oauth/authorize` | `https://gitlab.com/oauth/token` | `https://gitlab.com/api/v4/user` | `openid profile email` |

### OAuth flow

1. `GET /api/auth/oauth/{provider}/authorize` — builds the provider's
   authorization URL with a CSRF state nonce. The `next` query param (optional)
   sets the post-login redirect. State + next are stashed in short-lived
   HttpOnly SameSite cookies (`oauth_state`, `oauth_next`, 5-minute TTL).
2. Browser redirects to the provider; user signs in and consents.
3. Provider redirects to `GET /api/auth/oauth/{provider}/callback` with `code`
   and `state`. The callback validates `state` against the `oauth_state` cookie
   (CSRF defense), exchanges the code for an access token, fetches the
   provider profile, then finds or creates the local account:
   - Existing provider account link → log in that user.
   - Local account with matching email → link provider to that user.
   - Neither → create a new local account from the provider profile.
4. Session cookie is set; browser redirects to `next` or `/dashboard`.

### Security properties

- **CSRF**: `state` nonce is bound to the browser via an HttpOnly SameSite
  cookie; the callback rejects missing or mismatched state.
- **Code exchange**: authorization codes are single-use; expired/invalid codes
  return `400 Bad Request`.
- **Email-based linking**: only links when the provider returns a verified
  email that matches an existing local account.
- **Provider account uniqueness**: `(provider, provider_user_id)` has a unique
  index; the same provider account cannot be linked to two different local
  users.
- **Rate limiting**: OAuth authorize endpoint is rate-limited (20 requests / 10
  minutes per IP).

### Configuration

```
API_OAUTH_REDIRECT_BASE=https://api.ideaven.example   # public API origin, no trailing slash
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
FACEBOOK_CLIENT_ID=...
FACEBOOK_CLIENT_SECRET=...
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
GITLAB_CLIENT_ID=...
GITLAB_CLIENT_SECRET=...
```

All OAuth env vars are optional — unset credentials silently disable that
provider. At least one provider should be configured for social sign-in to be
available.

---

## Database

| Service | Purpose | Env var | Default (dev) |
|---------|---------|---------|---------------|
| PostgreSQL (Neon preview / local) | Users, sessions, provider accounts, projects, builds | `DATABASE_URL` | `postgres://ideaven:ideaven@127.0.0.1:5432/ideaven?sslmode=disable` |

Migrations live in `apps/api/migrations/` and are applied on startup via
`database.Migrate()`. The `provider_accounts` table (migration `065`) stores
OAuth account links with `ON DELETE CASCADE` from `users`.

---

## Email delivery

| Service | Purpose | Env var | Notes |
|---------|---------|---------|-------|
| Resend | Verification and password-reset emails | `RESEND_API_KEY` | Go client: `github.com/resend/resend-go/v4` |

The mailer interface is `auth.Mailer` with `SendEmailVerification` and
`SendPasswordReset`. Delivery failures are logged but never leak account
existence.

---

## Frontend dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| Next.js | 15.5.23 | App Router, server components |
| React | 19 | UI framework |
| Tailwind CSS | v4 | Design tokens and utilities |
| Framer Motion | 15.0.2 | Motion primitives (`motion-primitives.tsx`) |
| GSAP | 3.15.1 | Timeline-based animation |
| Lenis | 1.3.30 | Smooth scrolling |
| Lucide React | 1.92.0 | Icon library (re-exported via `icon-registry.tsx`) |
| Blockly | 11.2.1 | Visual programming blocks |
| Three.js | 0.169.0 | 3D rendering |
| Vitest | 5.1.2 | Unit testing |

---

## Environment variable summary

| Variable | Required | Purpose |
|----------|----------|---------|
| `API_ENV` | no | `development` \| `production` |
| `API_ADDR` / `PORT` | no | Listen address |
| `API_ALLOWED_ORIGINS` | yes (production) | Comma-separated CORS origins |
| `DATABASE_URL` | yes | PostgreSQL DSN |
| `SESSION_SECRET` | no (auto-generated in dev) | Session signing key |
| `API_DEV_ADMIN` | no | Enable `admin/admin` dev account (dev only) |
| `APP_URL` | no | Frontend origin for links |
| `API_OAUTH_REDIRECT_BASE` | no | OAuth callback base URL |
| `GOOGLE_*_CLIENT_ID/SECRET` | no | Google OAuth |
| `FACEBOOK_*_CLIENT_ID/SECRET` | no | Facebook OAuth |
| `DISCORD_*_CLIENT_ID/SECRET` | no | Discord OAuth |
| `GITHUB_*_CLIENT_ID/SECRET` | no | GitHub OAuth |
| `GITLAB_*_CLIENT_ID/SECRET` | no | GitLab OAuth |
| `RESEND_API_KEY` | no | Email delivery |

---

## Files

- `apps/api/internal/auth/service.go` — OAuth service logic
- `apps/api/internal/auth/handler.go` — OAuth handlers + state cookie validation
- `apps/api/internal/config/config.go` — `OAuthConfig` and env loading
- `apps/api/migrations/065_oauth_provider_accounts.sql` — Provider accounts table
- `apps/api/internal/server/server.go` — OAuth route registration
- `apps/web/src/types/auth.ts` — `OAuthProvider`, `OAuthProvidersConfig`
- `apps/web/src/lib/api.ts` — `oauthAuthorize`
- `apps/web/src/auth/auth-provider.tsx` — `oauthLogin`
- `apps/web/src/components/auth/login-form.tsx` — Social sign-in buttons
- `apps/web/src/icons/icon-registry.tsx` — Social provider icons

---

## Go Toolchain Compatibility

| File | Go version | Status |
|------|-----------|--------|
| `apps/api/go.mod` | `go 1.26.0` | Source of truth |
| `apps/api/Dockerfile` | `golang:1.26-alpine` | ✅ Compatible (fixed BATCH 7.11.2) |
| `apps/api/Dockerfile.vercel` | `golang:1.26-alpine` | ✅ Compatible (fixed BATCH 7.11.2) |
| Local development | `go1.27.4` | ✅ Compatible |

Both Dockerfiles were updated from `golang:1.25-alpine` to `golang:1.26-alpine` to match the `go 1.26.0` directive in `go.mod`. Go 1.25 cannot compile modules that declare `go 1.26.0`.
