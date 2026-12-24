# Ideaven Social Auth Setup

> **Update (authentication integration, 23 Dec 2026):** the Go OAuth flow now
> uses PKCE S256, provider-specific scopes (`read:user user:email` for GitHub,
> `read_user email profile` for GitLab), requires verified provider email proof,
> and **no longer auto-links accounts by matching email**. Matching emails go
> through `/link-account` with password proof or Settings → Connected accounts.
> See `docs/auth/oauth-provider-setup.md` for the current, authoritative setup
> and callback reference. Facebook and Discord remain available for existing
> linked accounts only.

Configuration guide for all five OAuth identity providers. This document
describes how to enable Google, Facebook, Discord, GitHub, and GitLab social
sign-in in both local development and production.

## Provider status

| Provider | Implemented | Configured | Tested with mock | Tested with real |
|----------|-------------|------------|------------------|------------------|
| Google | ✅ | ⚠️ requires env vars | ✅ | ❌ |
| Facebook | ✅ | ⚠️ requires env vars | ✅ | ❌ |
| Discord | ✅ | ⚠️ requires env vars | ✅ | ❌ |
| GitHub | ✅ | ⚠️ requires env vars | ✅ | ❌ |
| GitLab | ✅ | ⚠️ requires env vars | ✅ | ❌ |

"Implemented" means the backend service and frontend UI are built.
"Configured" means client ID/secret are set in the environment.
"Tested with mock" means the OAuth unit tests pass against `httptest` mock
providers (token + userinfo endpoints).
"Tested with real" means end-to-end flow verified against the actual provider
— not yet done; requires real client credentials.

---

## Callback paths (derived from actual code)

All routes are registered in `apps/api/internal/server/server.go`:

| Path | Method | Handler |
|------|--------|---------|
| `/api/auth/oauth/{provider}/authorize` | GET | `OAuthAuthorize` — redirects to provider |
| `/api/auth/oauth/{provider}/callback` | GET | `OAuthCallback` — exchanges code, links/creates account, redirects to frontend |

Concrete callback URLs per provider (where `{REDIRECT_BASE}` is the value of
`API_OAUTH_REDIRECT_BASE`):

| Provider | Authorize URL | Callback URL |
|----------|--------------|--------------|
| Google | `{REDIRECT_BASE}/api/auth/oauth/google/authorize` | `{REDIRECT_BASE}/api/auth/oauth/google/callback` |
| Facebook | `{REDIRECT_BASE}/api/auth/oauth/facebook/authorize` | `{REDIRECT_BASE}/api/auth/oauth/facebook/callback` |
| Discord | `{REDIRECT_BASE}/api/auth/oauth/discord/authorize` | `{REDIRECT_BASE}/api/auth/oauth/discord/callback` |
| GitHub | `{REDIRECT_BASE}/api/auth/oauth/github/authorize` | `{REDIRECT_BASE}/api/auth/oauth/github/callback` |
| GitLab | `{REDIRECT_BASE}/api/auth/oauth/gitlab/authorize` | `{REDIRECT_BASE}/api/auth/oauth/gitlab/callback` |

---

## Environment variables

All OAuth env vars are optional. A provider's sign-in button only appears on
the frontend when both its client ID and client secret are set.

| Variable | Provider | Purpose |
|----------|----------|---------|
| `API_OAUTH_REDIRECT_BASE` | All | Public origin of the API, e.g. `https://api.ideaven.example` (no trailing slash) |
| `GOOGLE_CLIENT_ID` | Google | OAuth client ID from Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | Google | OAuth client secret from Google Cloud Console |
| `FACEBOOK_CLIENT_ID` | Facebook | OAuth client ID from Facebook for Developers |
| `FACEBOOK_CLIENT_SECRET` | Facebook | OAuth client secret from Facebook for Developers |
| `DISCORD_CLIENT_ID` | Discord | OAuth client ID from Discord Developer Portal |
| `DISCORD_CLIENT_SECRET` | Discord | OAuth client secret from Discord Developer Portal |
| `GITHUB_CLIENT_ID` | GitHub | OAuth client ID from GitHub Developer Settings |
| `GITHUB_CLIENT_SECRET` | GitHub | OAuth client secret from GitHub Developer Settings |
| `GITLAB_CLIENT_ID` | GitLab | OAuth client ID from GitLab |
| `GITLAB_CLIENT_SECRET` | GitLab | OAuth client secret from GitLab |
| `APP_URL` | All | Frontend origin for post-login redirects, e.g. `http://localhost:3000` |

---

## Local development configuration

1. Copy `apps/api/.env.example` to `apps/api/.env.local`.
2. Set `API_ENV=development` and `API_OAUTH_REDIRECT_BASE=http://localhost:8090`.
3. Set `APP_URL=http://localhost:3000`.
4. Add client ID/secret for each provider you want to enable.
5. Providers without credentials have their buttons hidden automatically.

Example `.env.local`:

```
API_ENV=development
API_OAUTH_REDIRECT_BASE=http://localhost:8090
APP_URL=http://localhost:3000
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret
```

> **Never commit real credentials.** `.env.local` is gitignored.

---

## Production configuration

1. Set `API_ENV=production`.
2. Set `API_OAUTH_REDIRECT_BASE` to your production API origin (must use HTTPS).
3. Set `APP_URL` to your production frontend origin (must use HTTPS).
4. Set `SESSION_SECRET` (required in production — generate with `openssl rand -hex 32`).
5. Set `API_ALLOWED_ORIGINS` (required in production — comma-separated CORS origins).
6. Add client ID/secret for each provider.
7. Configure each provider dashboard with the production callback URL.

Example production environment:

```
API_ENV=production
API_OAUTH_REDIRECT_BASE=https://api.ideaven.example
APP_URL=https://ideaven.example
SESSION_SECRET=<32-byte hex>
API_ALLOWED_ORIGINS=https://ideaven.example
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

---

## Provider dashboard setup

### Google (Google Cloud Console)

1. Go to [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → OAuth consent screen.
2. Configure the OAuth consent screen (external or internal publishing).
3. Go to APIs & Services → Credentials → Create credentials → OAuth client ID.
4. Application type: **Web application**.
5. Authorized redirect URIs: add `{REDIRECT_BASE}/api/auth/oauth/google/callback`.
6. Copy the client ID and client secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
7. Scopes requested: `openid`, `profile`, `email`.

### Facebook (Facebook for Developers)

1. Go to [Facebook for Developers](https://developers.facebook.com/) → My Apps → Create App.
2. Add **Facebook Login** product.
3. Go to Settings → Basic — copy App ID and App Secret.
4. Go to Facebook Login → Settings — add `{REDIRECT_BASE}/api/auth/oauth/facebook/callback` to Valid OAuth Redirect URIs.
5. Copy into `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET`.
6. Scopes requested: `openid`, `profile`, `email` (requires `email` permission).

### Discord (Discord Developer Portal)

1. Go to [Discord Developer Portal](https://discord.com/developers/applications) → New Application.
2. Go to OAuth2 → General — copy Client ID and Client Secret.
3. Add Redirect URI: `{REDIRECT_BASE}/api/auth/oauth/discord/callback`.
4. Copy into `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`.
5. OAuth2 scopes: `identify` and `email` (the code requests `openid profile email`).

### GitHub (GitHub Developer Settings)

1. Go to GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Application name, homepage URL, and authorization callback URL:
   `{REDIRECT_BASE}/api/auth/oauth/github/callback`.
3. Copy Client ID and generate Client Secret.
4. Copy into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.
5. Scopes requested: `openid`, `profile`, `email`.
6. ⚠️ GitHub does not always return email in the user profile. If the user has no public email
   and hasn't granted `user:email`, the `email` field may be empty and sign-in will be rejected
   with "That provider did not return a verified email."

### GitLab (GitLab.com)

1. Go to GitLab → User settings → Applications → New application.
2. Name and redirect URI: `{REDIRECT_BASE}/api/auth/oauth/gitlab/callback`.
3. Scopes: `openid`, `profile`, `email`.
4. Copy Application ID (client ID) and Secret.
5. Copy into `GITLAB_CLIENT_ID` and `GITLAB_CLIENT_SECRET`.

---

## Security properties

- **CSRF protection**: The `state` nonce is stored in an HttpOnly SameSite cookie
  (`oauth_state`, 5-minute TTL) at authorize time and validated against the query
  parameter on callback. Missing or mismatched state returns `400 Bad Request`.
- **Email required**: The provider must return a verified email. Sign-in is
  rejected if `email` is empty — unverified emails are never used for account
  linking.
- **Account linking**: Existing provider account → log in that user. Local account
  with matching email → link provider to that user. Neither → create new account.
- **Linking conflict**: A provider account already linked to a different local user
  returns `409 Conflict`.
- **Open redirect prevention**: The `next` parameter is stored in an HttpOnly cookie
  and validated on the frontend via `safeNextPath()` (same-site paths only).
- **Cookie attributes**: `oauth_state` and `oauth_next` cookies are HttpOnly,
  SameSite=Lax, Path=/api/auth/oauth, MaxAge=300s, Secure in production.
- **Rate limiting**: OAuth authorize endpoint is rate-limited (20 requests / 10
  minutes per IP).

---

## Files

- `apps/api/internal/auth/service.go` — `buildOAuthConfigs`, `OAuthAuthorizeURL`, `OAuthLoginOrCreate`, `LinkProviderAccount`, `fetchOAuthProfile`
- `apps/api/internal/auth/handler.go` — `OAuthAuthorize`, `OAuthCallback` (state cookie validation)
- `apps/api/internal/config/config.go` — `OAuthConfig`, env var loading
- `apps/api/migrations/065_oauth_provider_accounts.sql` — `provider_accounts` table
- `apps/api/internal/server/server.go` — OAuth route registration
- `apps/web/src/types/auth.ts` — `OAuthProvider`, `OAuthProvidersConfig`
- `apps/web/src/lib/api.ts` — `oauthAuthorize(provider, next?)`
- `apps/web/src/auth/auth-provider.tsx` — `oauthLogin(provider, next?)`
- `apps/web/src/components/auth/login-form.tsx` — Social sign-in buttons
- `apps/web/src/icons/icon-registry.tsx` — `IconGoogle`, `IconFacebook`, `IconDiscord`, `IconGithub`, `IconGitlab`

---

## Known Issues & Bug Fixes

### GitHub ProviderUserID bug (fixed in BATCH 7.11.2)

`fetchOAuthProfile()` used `asString(raw["id"])` to read the provider user ID. GitHub returns `id` as a JSON number (float64), not a string, so `asString()` returned `""` — GitHub OAuth accounts could never be linked. Fixed by updating `asString()` to handle `float64` values via `strconv.FormatFloat` in `apps/api/internal/auth/service.go`.

### Concurrent OAuth tab limitation

The `oauth_state` cookie is scoped to `Path=/api/auth/oauth` and shared across all tabs. If a user starts two OAuth flows in different browser tabs simultaneously, the second tab's state cookie overwrites the first. When the first callback arrives, state validation fails with "Invalid OAuth state parameter." Users must complete one OAuth flow at a time.

### No OIDC nonce

The OAuth authorize flow uses `oauth2.AccessTypeOnline` and `oauth2.ApprovalForce` but does not include an OpenID Connect `nonce` parameter. This is not required for OAuth 2.0 but is a recommended security practice for ID token verification.

### Motion primitives prefers-reduced-motion gap

`motion-primitives.tsx` documents `prefers-reduced-motion` support but `MotionButton`, `MotionListItem`, `MotionReveal`, and `MotionStagger` always animate regardless of user preference. The CSS layer (`globals.css`) and several landing components do respect the media query, but the motion primitives themselves do not reduce animation when `prefers-reduced-motion: reduce` is set.
