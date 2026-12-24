# Local Runtime Verification Report

Date: 2026-12-24
Branch: `wip/ideaven-checkpoint`
Latest commit: `61abf88`
Repository: `D:\projek-ideaven\ideaven-landing\ideaven-landing`

No commit, push, deploy, DNS, email, SMS, or production database change was made. Phone verification stays disabled. Auth flow, OAuth providers, scopes, and callbacks were not changed.

## 1. Root cause of the HTTP 500

Three separate causes were reproduced and confirmed from logs and stack traces.

1. **Go API was not running.** `/api/*` requests returned 500 from the Next.js dev proxy with `Failed to proxy http://127.0.0.1:8090/api/... Error: connect ECONNREFUSED 127.0.0.1:8090`.
2. **Server components fetched relative URLs.** With `NEXT_PUBLIC_API_URL` unset, `API_BASE_URL` is `""` (same-origin, valid in a browser). In Node, `fetch("/api/public/projects/test")` failed with `TypeError: Failed to parse URL from /api/public/projects/test` at `apps/web/src/lib/api.ts` (`publicApi`), which made `/p/<slug>` return 500.
3. **Community post lookup did not validate the id.** `community.Service.Get` passed a non-UUID id to PostgreSQL, which produced an error and a 500 `INTERNAL_ERROR` on `/community/post/test`.

## 2. Fixes

### Already in place before this pass
- Added `serverApiBaseUrl()` in `apps/web/src/lib/api.ts` and used it for server-side fetches in:
  - `apps/web/src/app/p/[slug]/page.tsx`
  - `apps/web/src/app/community/post/[id]/page.tsx`
  - `apps/web/src/app/pricing/page.tsx`
  - `apps/web/src/app/builder/[id]/page.tsx`
  - `publicApi.project/list/creator/stats`
- Added UUID shape guard in `apps/api/internal/community/community.go` so invalid post ids return 404 instead of 500.

### Added in this pass

#### Development configuration hardening
- Shell environment from the tool runtime exports `PORT=0`. `config.Load` gave `PORT` priority over `API_ADDR`, so the API bound a random port (`:0`).
- `apps/api/internal/config/config.go`: new `listenAddr()` treats `PORT=0` (and `:0`) as unset, then falls back to `API_ADDR`, then `:8080`. Non-zero `PORT` still wins, so managed platforms keep working.
- `scripts/dev.ps1`: sets `PORT=8090` and `API_ADDR=:8090` before starting the API process.
- `scripts/dev.sh`: runs the API with `PORT=8090 API_ADDR=:8090`.
- Production behavior is unchanged except that a literal `PORT=0` no longer silently selects a random port.

#### Server-side fetch regression hardening
- `serverApiBaseUrl()` now:
  - trims trailing slashes;
  - in development: returns `IDEAVEN_API_PROXY_TARGET` or `http://127.0.0.1:8090`;
  - in production: uses `NEXT_PUBLIC_API_URL`, then `NEXT_PUBLIC_SITE_URL`, and throws a clear error if neither is an absolute `http(s)` URL;
  - in the browser: returns `""` so calls stay same-origin.
- `/p/[slug]` and `/community/post/[id]` now render a handled "could not be loaded" fallback with HTTP 200 when the API is unreachable, instead of returning an unhandled 500. `error.tsx` boundaries were also added for both routes as a last resort.
- No proxy loop: the dev proxy only rewrites `/api/*` to the Go API, and server fetches go directly to the Go API origin, never back through port 3000.

#### Tests added
- `apps/api/internal/config/config_test.go`: `TestLoadIgnoresZeroPort`, `TestLoadPortWinsOverAPIAddr`.
- `apps/web/src/lib/server-api-base-url.test.ts`: 7 tests for development, production, configured URLs, missing configuration, relative URL rejection, and browser behavior.

## 3. Database safety result

- Configuration source: `apps/api/.env`, loaded by `config.Load` before startup.
- Target verified without printing credentials: `DATABASE_URL` host `127.0.0.1`, port `5432`, database `ideaven` (local PostgreSQL). Not remote, not production.
- `API_ENV=development`, `API_DEV_ADMIN=true`, `APP_URL=http://localhost:3000`, `API_ALLOWED_ORIGINS=http://localhost:3000`.
- The earlier API startup applied migrations 066 and 067 to the local development database. No new migration was run in this pass and no production database was touched.
- Go integration tests use a scratch database (`ideaven_test` by default, or `TEST_DATABASE_URL`), not the development database.
- A temporary project created during runtime verification was deleted again (`DELETE /api/projects/<id>` returned 200; the next `GET` returned 404).

## 4. Correct development configuration

| Setting | Value in development |
| --- | --- |
| Web port | `3000` |
| API port | `8090` (`PORT=8090`, `API_ADDR=:8090` in `apps/api/.env` and pinned in dev scripts) |
| `IDEAVEN_API_PROXY_TARGET` | unset → `http://127.0.0.1:8090` |
| `NEXT_PUBLIC_API_URL` | unset (browser uses same-origin `/api/*` through the dev proxy) |
| `NEXT_PUBLIC_SITE_URL` | unset in development |
| `DATABASE_URL` | local PostgreSQL `127.0.0.1:5432/ideaven` |
| `API_DEV_ADMIN` | `true` in `apps/api/.env` only; rejected in staging and production by `config.Load` and `auth.EnsureDevAdmin` |

Start command: `pnpm dev:full` (works even with `PORT=0` in the shell). Stop command: `powershell -ExecutionPolicy Bypass -File scripts\stop-dev.ps1`.

Development admin rules verified by code and tests:
- `config.Load` returns an error when `API_DEV_ADMIN=true` in staging or production.
- `auth.EnsureDevAdmin` refuses production.
- `auth/integration_test.go` includes `TestEnsureDevAdminRefusesProduction`.

## 5. Runtime verification (Phase 4)

Stack started with `pnpm dev:full` while the shell had `PORT=0`. API bound `:8090`, web bound `:3000`.

### Normal operation

| Check | Result |
| --- | --- |
| `/`, `/login`, `/register`, `/community`, `/explore`, `/pricing`, `/settings` | 200 |
| `/dashboard`, `/dashboard/projects`, `/dashboard/projects/new` | 200 |
| `/builder/1fccd19b-0d55-477d-854a-8b3da49001ee` | 200 |
| `/builder/test` | 200 (generic builder title fallback) |
| `/p/test`, `/community/post/test` | 404 |
| `/api/health` | 200 |
| `POST /api/auth/login` (`admin`/`admin`) | 200 |
| `GET /api/auth/me` without session | 401 |
| `GET /api/auth/me` with session | 200 |
| `GET /api/projects`, `/api/projects/<id>` with session | 200 |
| `POST /api/projects` (temporary) | 201, then deleted (200, then 404) |
| `GET /api/projects/not-a-uuid` without session | 401 |
| `GET /api/community/posts/test` | 404 |
| `GET /api/public/projects/no-such-slug-xyz` | 404 |
| `POST /api/auth/register` with invalid payload | 400 with field errors (no account created, no email sent) |
| Invalid session cookie on `/api/auth/me` | 401 |
| Invalid session cookie on `/dashboard` | 200 (client redirects to login) |

### API stopped

The API process on 8090 was stopped while the web server kept running.

| Check | Result |
| --- | --- |
| `/` | 200 |
| `/pricing` | 200 with "temporarily unavailable" fallback |
| `/builder/test` | 200 |
| `/dashboard`, `/community` | 200 |
| `/p/test` | 200 with handled "could not be loaded" fallback (before the inline fallback fix this was 500) |
| `/community/post/test` | 200 with handled "could not be loaded" fallback (before the fix this was 500) |
| `/api/health` via the Next dev proxy | 500 `Internal Server Error` (expected proxy error while the backend is down; the browser receives a network error) |

### API restarted

API started again with `PORT=8090`. `/api/health` returned 200, `/p/test` and `/community/post/test` returned 404 again, `/pricing` and `/builder/test` returned 200.

## 6. Full regression (Phase 5)

Servers were stopped with `scripts/stop-dev.ps1` before these checks. Ports 3000 and 8090 were confirmed free.

| Check | Command | Result |
| --- | --- | --- |
| Web typecheck | `npx tsc --noEmit` in `apps/web` | Passed |
| Web tests | `npx vitest run` in `apps/web` | 17 files, 243 tests passed |
| Web production build | `npx next build` in `apps/web` | Passed; 40 static pages generated; shared JS 103 kB |
| Go build | `go build ./...` in `apps/api` | Passed |
| Go vet | `go vet ./...` in `apps/api` | Passed |
| Full Go tests | `go test -count=1 ./...` in `apps/api` | Passed, all packages ok, no failures |

Note: the Next.js build printed a warning about multiple lockfiles (`D:\projek-ideaven\ideaven-landing\pnpm-lock.yaml` and the repo lockfile). It did not fail the build and was not changed.

## 7. Visual verification (Phase 6)

Playwright 1.65.1 with local Chromium was available and used against the running development stack. Screenshots are in the system temp folder (`ideaven-verify/`), not in the repository.

Desktop (1440×900):
- `/`, `/login`, `/register`, `/community`, `/explore`, `/pricing`: 200, no horizontal overflow, OAuth brand icons render on login, Developer mode panel shows only in development.
- Login through the UI with `admin`/`admin` redirected to `/dashboard`.
- `/dashboard`, `/dashboard/projects`, `/dashboard/projects/new`: 200 and rendered.
- `/builder/<id>`: 200, editor loads, "Ask to AI" button is present at the bottom right.

Mobile (390×844):
- `/login`, `/register`, `/pricing`, `/community`: 200 and no horizontal overflow.

Console / network / hydration:
- No page errors, no failed requests, no HTTP 5xx during normal browsing, and no hydration error messages.
- 11 console messages "Failed to load resource: 401 (Unauthorized)" came from the expected anonymous `GET /api/auth/me` session check. They are not errors in application behavior.

3D Coming Soon:
- In development, 3D is enabled by design (`is3DEnabled()` returns true when `NODE_ENV !== "production"`). The create page showed 3D as available in development.
- Production build was previewed on port 3001 to check the flag: home returned 200 with no page errors. The Coming Soon badge lives on `/dashboard/projects/new`, which needs a signed-in session; the preview server had no same-origin API, so that page could not be authenticated and was not visually checked in production mode.
- The production behavior of `is3DEnabled()` is covered by unit tests (`feature-flags.test.ts`). `creation-paths.tsx` also contains Coming Soon markup but is not mounted anywhere in the app.

## 8. Remaining blockers and notes

- The 3D Coming Soon badge on `/dashboard/projects/new` was not visually confirmed in production mode; confirm it on staging with a real session.
- Physical Android export and 2D/3D runtime behavior on real devices were not tested in this pass.
- `/api/*` through the Next dev proxy returns 500 while the Go API is down; this is the proxy behavior, and the UI now shows handled fallbacks on the affected pages.
- Deferred from earlier launch work: visual QA on staging, AskAIFab interaction cases, `useAuthSafe` hook cleanup, and clamping the Ask to AI reset button position.
- The untracked file `apps/web/public/images/Your Year with ChatGPT.png` is unrelated and was left untouched.
- PostgreSQL was left running at the end. The web and API servers were stopped; no listener remains on 3000, 8090, or 3001.

## 9. Checkpoint review notes

### Status-code handling review
- `/p/<slug>` and `/community/post/<id>` return HTTP 200 with a readable fallback when the API is unreachable. A 404 still uses the normal not-found page. No status-code change was made: Next.js server components cannot set an arbitrary response status without a middleware or route-handler workaround, and no test covers that behavior yet. Moving the fallback to 503 is a separate change that should come with its own tests.
- `/api/*` through the Next.js development proxy returns 500 while the Go API is down. That is the proxy behavior in development only. The UI pages now show handled fallbacks, so this was left unchanged.

### Commit scope
- Committed with the runtime checkpoint: Go config and community guard, dev scripts, `serverApiBaseUrl()` and server-side fetch callers, `/p/[slug]` and `/community/post/[id]` fallback plus `error.tsx`, the server URL regression test, and this report.
- Left uncommitted and untouched: OAuth brand icon work (icon registry, login form, connected accounts, OAuth button, `package.json`, `pnpm-lock.yaml`), 3D feature flag and Coming Soon work, the other reports under `docs/release/`, and `apps/web/public/images/Your Year with ChatGPT.png`.
