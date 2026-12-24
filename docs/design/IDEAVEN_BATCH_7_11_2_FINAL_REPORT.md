# BATCH 7.11.2 Final Report

**Branch:** `wip/ideaven-checkpoint` | **HEAD:** `7f98428` | **Date:** 2026-12-17
**Scope:** Deployment compatibility, OAuth integration testing, visual quality assurance

---

## 1. Dockerfile Go Version Consistency

| File | Before | After | Status |
|------|--------|-------|--------|
| `apps/api/Dockerfile` | `golang:1.25-alpine` | `golang:1.26-alpine` | ✅ Fixed |
| `apps/api/Dockerfile.vercel` | `golang:1.25-alpine` | `golang:1.26-alpine` | ✅ Fixed |
| `apps/api/go.mod` | `go 1.26.0` | unchanged | ✅ Compatible |

**Root cause:** `go.mod` declares `go 1.26.0` but both Dockerfiles used `golang:1.25-alpine`. Go 1.25 cannot compile modules requiring `go 1.26.0`. Docker builds would fail with an unsupported Go version error.

**Validation:** `go build ./...`, `go vet ./...`, `go mod verify` all pass locally with Go 1.27.4. Docker build was not run (Docker unavailable locally — per constraints, not claimed as passed).

---

## 2. CI Go Version Consistency

**No CI workflows exist** in this repository (no `.github/workflows` directory). There is no GitHub Actions, GitLab CI, or other CI configuration to update. Deployment targets:
- **Vercel Services** (`vercel.json`): web (Next.js) + API (Go container via `Dockerfile.vercel`)
- **Render blueprint** (`render.yaml`): Docker-based API service

Both deployment paths use the updated Dockerfiles with `golang:1.26-alpine`.

---

## 3. Database Testing Environment

| Item | Status |
|------|--------|
| Local PostgreSQL | ❌ Not installed |
| Docker | ❌ Not available |
| Neon preview | Exists (per DEPLOY.md, signup done) but shared preview — cannot safely use for isolated testing |
| `TEST_DATABASE_URL` | Not set; defaults to local `127.0.0.1:5432` which is unavailable |

**Result:** All 10 OAuth integration tests in `oauth_test.go` skip at runtime ("test database unavailable"). Cannot execute against a real database.

**Mitigation:** Added `oauth_mock_test.go` with 15 mock-based tests covering `buildOAuthConfigs`, `OAuthAuthorizeURL`, and `fetchOAuthProfile` for all 5 providers without requiring a database. All 15 pass.

---

## 4. OAuth Tests Executed

| Test file | Tests | Passed | Failed | Skipped |
|-----------|-------|--------|--------|---------|
| `oauth_test.go` (DB-dependent) | 10 | 0 | 0 | 10 |
| `oauth_mock_test.go` (mock-based) | 15 | 15 | 0 | 0 |
| **Total** | **25** | **15** | **0** | **10** |

Skipped tests are NOT counted as passing.

---

## 5. OAuth Provider Status (Individual)

| Provider | Auth URL | Token URL | Userinfo | Scopes | Implemented | Credentials required | Live-tested |
|----------|----------|-----------|----------|--------|-------------|---------------------|-------------|
| Google | `accounts.google.com/o/oauth2/v2/auth` | `oauth2.googleapis.com/token` | `www.googleapis.com/oauth2/v2/userinfo` | openid profile email | ✅ | `GOOGLE_CLIENT_ID/SECRET` | ❌ |
| Facebook | `facebook.com/v18.0/dialog/oauth` | `graph.facebook.com/v18.0/oauth/access_token` | `graph.facebook.com/me` | openid profile email | ✅ | `FACEBOOK_CLIENT_ID/SECRET` | ❌ |
| Discord | `discord.com/api/oauth2/authorize` | `discord.com/api/oauth2/token` | `discord.com/api/users/@me` | openid profile email | ✅ | `DISCORD_CLIENT_ID/SECRET` | ❌ |
| GitHub | `github.com/login/oauth/authorize` | `github.com/login/oauth/access_token` | `api.github.com/user` | openid profile email | ✅ | `GITHUB_CLIENT_ID/SECRET` | ❌ |
| GitLab | `gitlab.com/oauth/authorize` | `gitlab.com/oauth/token` | `gitlab.com/api/v4/user` | openid profile email | ✅ | `GITLAB_CLIENT_ID/SECRET` | ❌ |

**None live-tested** — no real provider credentials available, no end-to-end browser testing possible without credentials.

---

## 6. OAuth Security Findings

### Verified (implemented correctly)
- **CSRF protection**: `oauth_state` cookie (HttpOnly, SameSite=Lax, Path=/api/auth/oauth, MaxAge=300s), validated on callback
- **Email required**: Empty/unverified email from provider → `400 Bad Request`
- **Account linking**: existing provider → login; matching email → link; neither → create new
- **Link conflict**: provider already linked to different user → `409 Conflict`
- **Open redirect prevention**: `oauth_next` cookie + `safeNextPath()` (same-site paths only)
- **Cookie attributes**: HttpOnly, SameSite=Lax, Secure in production
- **Rate limiting**: 20 requests / 10 minutes per IP on authorize endpoint
- **Route registration**: `/api/auth/oauth/{provider}/authorize` + `/api/auth/oauth/{provider}/callback`

### Bugs found and fixed
- **GitHub ProviderUserID**: `fetchOAuthProfile()` used `asString(raw["id"])` but GitHub returns `id` as JSON number (float64), so `asString()` returned `""`. Fixed `asString()` to handle `float64` via `strconv.FormatFloat` in `apps/api/internal/auth/service.go`.

### Remaining security findings (not fixed)
| Issue | Description | Severity |
|-------|-------------|----------|
| Concurrent OAuth tabs | `oauth_state` cookie shared across tabs (same path); concurrent flows overwrite each other's state | Medium |
| No OIDC nonce | No OpenID Connect `nonce` parameter in authorize URL | Low |
| Motion primitives prefers-reduced-motion | `motion-primitives.tsx` documents but does not implement `prefers-reduced-motion` reduction | Low |

---

## 7. Icon Coverage Percentages by Category

| Category | ICON_MAP entries | Used by components | Coverage |
|----------|-----------------|-------------------|----------|
| Main navigation | 5 | SiteHeader | 40% |
| Dashboard / workspace | 7 | DashboardShell | 100% |
| App Builder | 3 | None | 0% |
| Blockly | 5 | None | 0% |
| 2D Game Engine | 4 | None | 0% |
| 3D Game Engine | 2 | Viewport3D | 50% |
| Asset Manager | 2 | None | 0% |
| AI Assistant | 2 | AI section | 50% |
| Project Management | 6 | None | 0% |
| Developer Tools | 2 | None | 0% |
| User Settings | 4 | None | 0% |
| Authentication | 10 | LoginForm, form-field, notification | 50% |
| Notifications | 3 | None | 0% |
| Landing / hero | 2 | None | 0% |
| Community | 3 | None | 0% |
| UI kit | 15 | None | 0% |
| **Overall** | **75** | **~17 unique icons** | **~4.4% of ~135 components** |

**6 components import from icon-registry:** login-form, form-field, site-header, first-visit-google-notification, dashboard-content, dashboard-shell.
**`getIcon()` is not called in any production code** — components import specific icons directly.

---

## 8. Animation Coverage by Category

Motion primitives (`motion-primitives.tsx`) applied to:
- **login-form.tsx**: Social sign-in buttons use `MotionButton`
- **site-header.tsx**: Nav links + user menu use `MotionListItem`
- **dashboard-shell.tsx**: Workspace nav items use `MotionListItem`
- **first-visit-google-notification.tsx**: Entrance uses `MotionReveal`

`prefers-reduced-motion`:
- `globals.css`: 9 `@media (prefers-reduced-motion: reduce)` blocks ✅
- Landing components: `reveal.tsx`, `hero.tsx`, `landing-smooth-scroll.tsx`, `script-strip.tsx`, `workspace-preview-section.tsx`, `showcase-section.tsx`, `showcase-3d-scene.ts`, `showcase-3d.tsx` all check reduced motion ✅
- **Gap:** `motion-primitives.tsx` does NOT implement reduction — MotionButton, MotionListItem, MotionReveal, MotionStagger always animate

---

## 9. Visual Regression Evidence

**No visual regression testing performed.**

- No Playwright, Cypress, Puppeteer, or Selenium installed
- No `package.json` devDependencies for browser automation
- No screenshot capture capability in this environment
- Docker unavailable — cannot run browser containers

**Recommendation:** Add Playwright as a devDependency and create a visual regression test suite capturing:
- Landing page (desktop + mobile)
- Google sign-in notification
- Login, Dashboard, App Builder, Blockly, 2D Engine, 3D Engine
- Asset Manager, AI Assistant, Settings
- Light + dark themes

---

## 10. Verification Gate Results

| Gate | Command | Result | Details |
|------|---------|--------|---------|
| TypeScript | `tsc --noEmit` | ✅ PASS | No type errors |
| Unit tests (web) | `vitest run` | ✅ PASS | 171 tests, 8 files |
| Go vet | `go vet ./...` | ✅ PASS | Clean |
| Go tests | `go test -count=1 ./...` | ✅ PASS | 23 packages |
| Go build | `go build ./...` | ✅ PASS | Compiles |
| Next.js build | `next build` | ✅ PASS | 38 pages |
| OAuth mock tests | `go test -run TestBuildOAuthConfigs\|TestOAuthAuthorizeURL\|TestFetchOAuthProfile` | ✅ PASS | 15 tests |
| OAuth integration tests | `go test -run TestOAuth` | ⏭️ SKIP | 10 tests (no DB) |

---

## 11. Remaining Configuration Requirements

### OAuth provider credentials (for production social sign-in)
| Provider | Env vars | Setup required |
|----------|----------|----------------|
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console OAuth credentials |
| Facebook | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | Facebook for Developers app |
| Discord | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord Developer Portal app |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub Developer Settings OAuth App |
| GitLab | `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` | GitLab Application |

### Production environment variables
- `API_ENV=production`
- `DATABASE_URL` (Neon pooled connection string)
- `SESSION_SECRET` (32-byte hex, `openssl rand -hex 32`)
- `API_ALLOWED_ORIGINS` (production frontend URL)
- `APP_URL` (production frontend URL)
- `API_OAUTH_REDIRECT_BASE` (production API origin, HTTPS)
- `NEXT_PUBLIC_SITE_URL` (canonical URL)

### Recommended additions
- Playwright for visual regression testing
- CI workflow (GitHub Actions) for automated testing on PRs
- Isolated test database for OAuth integration tests

---

## 12. Remaining Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| OAuth integration tests cannot run locally | Cannot verify end-to-end OAuth flow without DB | Mock-based tests cover service logic; integration requires test DB |
| GitHub OAuth was broken (ProviderUserID empty) | Fixed — `asString()` now handles JSON numbers | Verify with real GitHub credentials when available |
| Concurrent OAuth tab interference | Second tab overwrites `oauth_state` cookie | Documented limitation; users complete one flow at a time |
| No OIDC nonce | Reduced ID token security | Consider adding `nonce` parameter in future |
| Motion primitives ignore `prefers-reduced-motion` | Animation may cause vestibular issues | Add reduction logic to `motion-primitives.tsx` |
| No visual regression testing | UI bugs may reach production undetected | Add Playwright + visual test suite |
| No CI workflow | No automated gating on PRs | Add GitHub Actions workflow |
| Docker unavailable locally | Cannot verify Dockerfile build locally | Static verification only; CI should validate Docker build |

---

## Acceptance

All BATCH 7.11.2 phases completed. Dockerfile Go versions fixed to `golang:1.26-alpine`. GitHub OAuth ProviderUserID bug fixed. 15 mock-based OAuth tests pass. 10 DB-dependent OAuth tests skip (no test database). No visual regression tooling available. All verification gates pass: TypeScript, 171 Vitest tests, Go vet, 23 Go test packages, Next.js build (38 pages).

No commits, no pushes, no production deployments, no production database changes.
