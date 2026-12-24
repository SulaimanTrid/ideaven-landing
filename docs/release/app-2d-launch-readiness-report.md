# App and 2D Launch Readiness Report

Date: 2026-12-24
Branch: wip/ideaven-checkpoint
Latest commit: 61abf88
Target launch: 2027-01-01

## 1. Scope

This report covers the launch-readiness audit for App Engine, 2D Engine, OAuth brand icons, and 3D Coming Soon mode. No commit, push, deploy, database, DNS, email, or SMS action was taken.

## 2. OAuth brand icon upgrade

### 2.1 Changes
- Added `@iconify/react` and `@iconify-icons/logos` to `apps/web` via pnpm.
- Replaced hand-drawn social provider icons in `apps/web/src/icons/icon-registry.tsx` with brand logos from Iconify local data modules:
  - `@iconify-icons/logos/google-icon`
  - `@iconify-icons/logos/facebook`
  - `@iconify-icons/logos/discord-icon`
  - `@iconify-icons/logos/github-icon`
  - `@iconify-icons/logos/gitlab`
- Created reusable `apps/web/src/components/auth/oauth-button.tsx` (`OAuthButton`) and updated `login-form.tsx` to use it.
- Icons are imported individually and rendered from local SVG data. No runtime Iconify API or CDN call is used.

### 2.2 Verification
- Typecheck passed.
- Web tests passed (14 files, 230 tests), including `icon-registry.test.tsx`.
- Web production build passed.

### 2.3 License
- `@iconify/react`: MIT License.
- `@iconify-icons/logos`: CC0 (Gilbarbara logos set).

## 3. App Engine audit

### 3.1 Reviewed areas
- Component registry and definitions (`batch1`, `batch2`, `batch3`).
- Blockly workspace format and roundtrip tests.
- Project IR serialization/deserialization and migration tests.
- Validation and AI validator tests.
- Export adapter tests.
- Auth and connected accounts UI.

### 3.2 Result
- Existing tests for project model, adapters, Blockly, validation, migration, export, and icon registry all pass.
- No new components were added.
- No critical/high App Engine code changes were required beyond OAuth icon work; core flows remain covered by existing tests.

### 3.3 Remaining risks
- Runtime visual QA for Blockly overlap, inspector, preview, and AI panel was not performed.
- Physical Android export testing was not performed.

## 4. 2D Engine audit

### 4.1 Reviewed areas
- Engine-related builder modules: scene canvas, renderer, preview mode, sound studio.
- Project model and export tests.

### 4.2 Result
- No 2D Engine code was changed in this task.
- Web typecheck, tests, and production build passed.
- 2D creation flow remains available in the project creation hub.

### 4.3 Remaining risks
- Frame rate, responsive canvas, coordinate transform, and scene lifecycle were not measured on real devices.
- No Playwright E2E configuration exists.

## 5. 3D Engine Coming Soon mode

### 5.1 Changes
- `create-project-client.tsx`: 3D environment card shows `Coming Soon` badge and disabled action when `NEXT_PUBLIC_IDEAVEN_3D_ENABLED` is not true (and not in development). App and 2D remain available.
- `creation-paths.tsx`: 3D path card shows `Coming Soon` badge and a disabled label instead of a creation link in production.
- No 3D code, Project IR, components, runtime, or exports were removed.
- Existing 3D projects can still be opened; internal development access is preserved through the environment flag or development mode.

## 6. Test results

- Web typecheck (`tsc --noEmit`): passed.
- Web tests: 14 files, 230 tests passed.
- Web production build (`next build`): passed.
- Go build (`go build ./...`): passed.
- Go vet (`go vet ./...`): passed.
- Go tests (`go test ./...`): passed (all packages ok).
- Playwright: not configured; no E2E run.

## 7. Bundle and dependency changes

- Added `@iconify/react` and `@iconify-icons/logos`.
- Web first load shared JS: about 103 kB (build output).
- No other dependency changes.

## 8. Launch blockers

Critical:
- None newly identified from the checks above.

High:
- Visual QA on staging not performed.
- Physical Android export testing not performed.
- No E2E coverage.

Medium:
- 3D is marked Coming Soon; confirm messaging on staging.
- Safe-area handling not validated on real devices.

Low:
- Ask to AI position remains localStorage only.

## 9. Recommendation

App Engine and 2D Engine are in a release-candidate state based on passing typecheck, tests, build, and Go checks. OAuth branding now uses official provider logos. 3D is presented honestly as Coming Soon without removing existing 3D support. Final confirmation should include staging visual QA and any required device testing.
