# Project Creation Fix & 3D Coming Soon Enforcement Report

Date: 2026-12-24
Branch: `wip/ideaven-checkpoint` (working tree, not committed)
Base commit: `00cd648`

## 1. Root Cause of Create Project Failure

Reproduction was done against the real stack: Next.js dev server on
`http://127.0.0.1:3000`, Go API on `:8090`, local PostgreSQL
`127.0.0.1:5432/ideaven` (development database only).

Findings, in order of discovery:

1. **The Go API was not running when the web dev server was started.**
   The web dev server alone cannot create projects; `/api/*` is proxied to
   `127.0.0.1:8090`. Every `POST /api/projects` failed at the network layer
   and the UI showed the generic connection message.
2. **After the API was started, browser writes from `http://127.0.0.1:3000`
   were rejected with `403 FORBIDDEN — Request origin is not allowed.`**
   `apps/api/.env` sets `API_ALLOWED_ORIGINS=http://localhost:3000`, while the
   dev server was opened at `http://127.0.0.1:3000`. `OriginGuard` compares
   the `Origin` header exactly, so login and project creation returned 403.
   Reproduced with direct requests:

   ```
   Origin: http://127.0.0.1:3000 -> POST /api/auth/login  403 FORBIDDEN
   Origin: http://127.0.0.1:3000 -> POST /api/projects    403 FORBIDDEN
   Origin: http://localhost:3000 -> POST /api/auth/login  200
   Origin: http://localhost:3000 -> POST /api/projects    201 (app + game)
   ```

3. **With an allowed origin, the creation pipeline itself was healthy.**
   `POST /api/projects` returned `201` for `type: "app"` and `type: "game"`
   with a valid initial Project IR (`schemaVersion: 1`, one screen, matching
   `navigation.startScreenId`). The project row was stored and returned with
   a UUID. The root cause was therefore environment/origin configuration,
   not the project service or database schema.
4. **Related gaps found while auditing the flow:**
   - Unexpected server/DB errors were converted to a generic 500 without a
     server-side error log line that included the cause.
   - The frontend showed only the API message; the machine error code was
     not visible, which made failures harder to diagnose.
   - 3D was enabled by default in development (`NODE_ENV !== "production"`)
     and the API accepted `type: "3d"` from any direct request.

## 2. Fixes for App and 2D Project Creation

### Backend

- `apps/api/internal/config/config.go`
  - In development only, `API_ALLOWED_ORIGINS` is expanded with loopback
    aliases (`http://localhost:3000` also accepts `http://127.0.0.1:3000`
    and the reverse). Staging and production are unchanged and never gain
    loopback origins.
- `apps/api/internal/project/handler.go`
  - Added `writeError`: non-API (unexpected) errors are logged with
    `slog.Error` including user/type context and the underlying error; safe
    API errors keep their deliberate client message. Applied to project
    create and model update. Stack traces and secrets are never written to
    the response body.
- Existing behavior verified and kept:
  - Name validation (`ValidateName`, max 80 chars, blank rejected with
    `VALIDATION_ERROR` field `name`).
  - Type vocabulary shared with the frontend (`app`, `game`, ...).
  - `InitialModel` produces valid IR per type: `app` starts at `Home`
    (`screen-home`), `game` starts at `Scene 1` (`screen-scene-1`).
  - Project creation is a single `INSERT` (row + model), so a failed request
    leaves no half-created project.

### Frontend

- `apps/web/src/app/dashboard/projects/new/create-project-client.tsx`
  - Client-side guard for blank/whitespace names (`Enter a project name.`).
  - Submit button stays disabled while creating; `creatingRef` blocks double
    submission (click + Enter / repeated submit).
  - Error display keeps the API message and appends the machine code (for
    example `(FEATURE_UNAVAILABLE)`), and logs the error to the browser
    console for debugging.
  - On failure the guard is released so the user can retry.
- `apps/web/src/components/dashboard/template-gallery.tsx`
  - Added a synchronous ref guard so a fast double click cannot create two
    projects from the same template; failure resets the guard.

No visual engine design was changed.

## 3. 3D Coming Soon Enforcement

### Default: 3D is disabled in every environment

- **Web:** `apps/web/src/lib/feature-flags.ts`
  `is3DEnabled()` is now `true` only when
  `NEXT_PUBLIC_IDEAVEN_3D_ENABLED === "true"`. The `NODE_ENV !== "production"`
  fallback was removed, so development is disabled by default too.
- **API:** `apps/api/internal/config/config.go`
  `Feature3DEnabled` is parsed from `IDEAVEN_3D_ENABLED`, default `false`,
  invalid values fail startup. `apps/api/internal/server/server.go` wires it
  into `project.Service.Set3DEnabled`.

### UI behavior while disabled

- `/dashboard/projects/new`: the 3D card shows the `Coming Soon` badge, its
  action button reads `Coming Soon` and is `disabled` (pointer and keyboard
  cannot activate it), and the `onClick` guard rejects `3d` anyway.
- `/dashboard/projects/new?type=3d`: the deep-link preselect is ignored and
  the hub stays on step 1.
- Landing `CreationPaths`: the 3D card shows `Coming Soon` instead of a link.
- Dashboard empty state: the `Create 3D Game` shortcut is hidden while 3D is
  disabled.
- `/start?type=3d` routes into the same hub, so it is gated identically.

### Backend enforcement (authoritative)

`apps/api/internal/project/service.go` refuses every new 3D creation path
while the flag is off with `403 FEATURE_UNAVAILABLE`:

- `Create` with `type: "3d"`.
- `Duplicate` of an existing 3D project.
- `Remix` of a published 3D project.
- `ImportPackage` of a 3D package (goes through `Create`).

Existing 3D data is preserved:

- No migration was added; the schema and `typeVocabulary` still include `3d`.
- Existing 3D projects can still be read, listed, opened, edited/saved
  (`UpdateModel` checks model type equals the stored project type, so a
  non-3D project cannot be converted to 3D), exported, and have their
  runtime/IR code untouched.
- 3D runtime, export code, templates, and internal testing tools remain in
  the codebase.

### Single source of configuration

Both sides use one explicit opt-in concept with the same name and default
(`false`):

| Layer | Variable | Default | Role |
| --- | --- | --- | --- |
| Web UI | `NEXT_PUBLIC_IDEAVEN_3D_ENABLED` | unset = disabled | Shows/hides 3D creation entry points |
| API | `IDEAVEN_3D_ENABLED` | unset = disabled | Authoritative gate for new 3D projects |

The frontend flag only controls the UI; the API rejects direct requests even
if the web flag is wrong or the caller bypasses the UI.

## 4. New Tests and Results

### Added tests

- Go config (`apps/api/internal/config/config_test.go`):
  - 3D disabled by default in development.
  - Explicit `IDEAVEN_3D_ENABLED=true` enables the developer-only flag.
  - Invalid flag value fails config loading.
  - Development expands loopback origins; production does not add aliases.
- Go project integration (`apps/api/internal/project/integration_test.go`):
  - `TestCreate3DBlockedByDefault`: API create of `3d` returns
    `403 FEATURE_UNAVAILABLE`, nothing is persisted, and app/2D creation
    still succeeds.
  - `TestCreate3DAllowedWithInternalFlagAndExistingProjectsSurvive`:
    explicit override creates 3D; after disabling, the old 3D project stays
    readable and editable, while new create and duplicate are refused.
  - `TestCreatedAppAnd2DProjectsPersistAndReopen`: create app and 2D, reopen
    by ID, validate IR type/screen/start screen, confirm dashboard listing.
- Web unit/component (`apps/web/src/lib/feature-flags.test.ts`,
  `apps/web/src/app/dashboard/projects/new/create-project-client.test.tsx`):
  - Flag disabled by default in development and production; only `"true"`
    enables it.
  - 3D card shows `Coming Soon` badge, button disabled, pointer and keyboard
    activation rejected.
  - Direct URL `?type=3d` ignored while disabled.
  - Explicit developer override shows `Start 3D Game` and honors `?type=3d`.
  - Empty/whitespace name rejected; Create disabled.
  - App create calls the API once on double submit and redirects to
    `/builder/<id>`.
  - API error shows message plus machine code and allows retry.
  - 2D create sends `type: "game"` and redirects to the builder.
- Playwright E2E (`scripts/e2e-project-creation-3d.mjs`, run against
  `http://127.0.0.1:3000` with API on `:8090` and default flags):
  - 3D badge visible, button disabled, pointer/keyboard rejected, direct URL
    ignored, direct API POST returns `403 FEATURE_UNAVAILABLE`.
  - App and 2D projects are created through the real UI, redirect to the
    builder, survive reload, reopen with valid Project IR, and appear in the
    dashboard listing.
  - Empty name disables Create; a double form submit creates exactly one
    project.
  - No uncaught page errors.

### Results

| Check | Command | Result |
| --- | --- | --- |
| Web typecheck | `npx tsc --noEmit` | exit 0 |
| Web tests | `npx vitest run` | 18 files, 253 tests passed |
| Web production build | `npx next build` | exit 0 |
| Go build | `go build ./...` | exit 0 |
| Go vet | `go vet ./...` | exit 0 |
| Go tests | `go test ./...` | all packages ok |
| Playwright E2E | `node scripts/e2e-project-creation-3d.mjs http://127.0.0.1:3000` | 19 passed, 0 failed |

Live evidence from the E2E run:

- App project created and opened: `90505b2f-61cf-426a-883b-0765a204f72e`
  (`type: app`, Home screen, start screen `screen-home`).
- 2D project created and opened: `a02c00fa-b1a9-4e6c-a1cb-0ebbc3fbc8ed`
  (`type: game`, Scene 1, start screen `screen-scene-1`).
- 3D bypass attempt: `POST /api/projects {"type":"3d"}` -> `403`,
  `FEATURE_UNAVAILABLE`.

## 5. Remaining Risks

- `apps/api/.env.local` contains a remote (Neon) `DATABASE_URL` stored as
  UTF-16. `config.Load` reads `.env` first, which sets the local development
  DSN, so the remote value is currently ignored. Before starting the API,
  always verify the active `DATABASE_URL` is the local development database.
  Do not use that remote URL for local testing.
- The web flag is inlined at build time by Next.js; changing
  `NEXT_PUBLIC_IDEAVEN_3D_ENABLED` requires a rebuild/restart.
- Two flags exist because Next.js needs a `NEXT_PUBLIC_*` variable for client
  code. If only the web flag is set, the backend still refuses 3D creation
  (intentional). If only the API flag is set, the UI still hides 3D.
- Existing 3D projects remain open and editable by design; the gate applies
  to new 3D projects only.
- A database/API 500 now logs server-side, but there is no request ID
  correlation surfaced to the browser; the machine code is shown instead.
- Playwright E2E requires the local web server, API, and PostgreSQL running
  and uses the dev `admin/admin` account.

## 6. Enabling Internal 3D Testing

Set both flags explicitly, for local or an isolated internal environment
only:

```bash
# API
IDEAVEN_3D_ENABLED=true

# Web (build-time for production build, or restart dev)
NEXT_PUBLIC_IDEAVEN_3D_ENABLED=true
```

To restore the Coming Soon gate, remove both variables (or set them to
`false`) and rebuild/restart the web app. The default in code is disabled.
