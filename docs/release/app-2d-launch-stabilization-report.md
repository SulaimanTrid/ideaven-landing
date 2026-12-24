# App and 2D Launch Stabilization Report

Date: 2026-12-24
Branch: wip/ideaven-checkpoint
Latest commit: 61abf88
Target launch: 2027-01-01

## 1. Scope and method

This report covers launch stabilization for App Engine and 2D Engine, OAuth brand icons, and 3D Coming Soon mode. No commit, push, deploy, database, DNS, email, or SMS action was taken. No production data was changed.

Audit method:
- Git status and diff review.
- Static code inspection of auth, project creation, and feature flags.
- Existing automated tests (web and Go).
- Typecheck and production build.
- Targeted new unit tests for OAuthButton and 3D feature flag.

## 2. Phase 1 - Verification of previous changes

### 2.1 Git state

Working tree changes (uncommitted) match the previous task:
- Modified: apps/web/package.json, apps/web/src/icons/icon-registry.tsx, apps/web/src/components/auth/login-form.tsx, apps/web/src/components/sections/creation-paths.tsx, apps/web/src/app/dashboard/projects/new/create-project-client.tsx, pnpm-lock.yaml
- Added: apps/web/src/components/auth/oauth-button.tsx, docs/release/app-2d-launch-readiness-report.md

This corrects any earlier statement implying no existing files were changed. Existing files were intentionally changed for OAuth icons and 3D gating.

### 2.2 OAuth icon integration

- Icons now come from @iconify-icons/logos and render through @iconify/react using local SVG data modules.
- No runtime Iconify API or CDN call is used.
- Dependencies: @iconify/react ^6.0.5 (MIT), @iconify-icons/logos ^2.0.8 (CC0).
- Lock file updated and consistent with package.json.

### 2.3 OAuthButton consistency

- OAuthButton is used in login-form.tsx for all five social providers.
- OAuthButton is now also used in connected-accounts.tsx for provider linking, with brand icons.
- Register form has no social sign-up buttons by current design (email registration only).
- No new OAuth provider was added. Backend auth flow, callback, and scope were not changed.

### 2.4 3D Coming Soon gating

- Visibility uses NEXT_PUBLIC_IDEAVEN_3D_ENABLED === "true" or NODE_ENV !== "production".
- Logic moved to apps/web/src/lib/feature-flags.ts as is3DEnabled() for testability.
- Production shows Coming Soon badge and disables 3D creation actions.
- Existing 3D projects remain openable. Internal/dev access preserved.
- No 3D Engine, Project IR, runtime, or export code was removed.

## 3. App Engine workflow status

Reviewed areas:
- Project creation flow (create-project-client.tsx).
- Blockly workspace format and roundtrip tests.
- Project IR serialization, migration, validation, export adapter tests.
- Existing tests: blockly-events, blockly-roundtrip, blockly-workspace-format, validation, migration, export-adapter, ai-validator, batch1/2/3, project-graph.

Result:
- Core flows remain covered by existing automated tests.
- No new App Engine components were added.
- No critical/high code changes were required beyond OAuth and gating work.

Remaining risks:
- Runtime visual QA (Blockly overlap, inspector, preview, AI panel) not performed on real devices.
- Physical Android export testing not performed.
- No Playwright E2E run in this pass (API server not available locally).

## 4. 2D Engine workflow status

Reviewed areas:
- 2D creation path remains available in creation hub.
- Engine-related builder modules and project model tests exist.
- Existing automated coverage for scene/sprite/animation/collision not expanded in this pass.

Result:
- No 2D Engine code was changed in this stabilization pass.
- 2D creation flow remains available.
- Honest status: 2D runtime behavior was not manually verified on real devices in this environment.

Remaining risks:
- Frame rate, responsive canvas, coordinate transform, and scene lifecycle not measured on real devices.
- Playwright E2E scripts exist but require a running API (port 8090) and were not executed here.

## 5. Phase 4 - Regression tests

### 5.1 New tests

- apps/web/src/components/auth/oauth-button.test.tsx (3 tests): accessible label, disabled state, optional label text.
- apps/web/src/lib/feature-flags.test.ts (3 tests): dev default, production without flag, production with flag.

### 5.2 Existing tests

- Web tests: 16 files, 236 tests passed.
- Web typecheck (tsc --noEmit): passed.
- Web production build (next build): passed; first load shared JS about 103 kB.
- Go build: passed.
- Go vet: passed.
- Go tests: all packages ok.

### 5.3 Playwright evaluation

Playwright is installed and many E2E scripts exist. They were not run because the local API server (port 8090) was not available and starting the full stack was out of scope for this pass. No visual or E2E success is claimed.

## 6. Launch blockers

Critical:
- None newly identified from automated checks.

High:
- Visual QA on staging not performed.
- Physical Android export testing not performed.
- No E2E run in this pass.

Medium:
- 3D messaging should be confirmed on staging.
- Safe-area handling not validated on real devices.

Low:
- Ask to AI position remains localStorage only.

## 7. Features deferred

- 3D Engine creation in production (Coming Soon).
- Phone verification remains disabled.
- No new OAuth providers.
- No large refactors (useAuthSafe rules-of-hooks, AskAIFab test suite) deferred to follow-up batches.

## 8. Recommendation

App Engine and 2D Engine remain in release-candidate state based on passing typecheck, tests, build, and Go checks. OAuth branding now uses official provider logos consistently across login and connected accounts. 3D is presented honestly as Coming Soon without removing existing support. Final confirmation requires staging visual QA, device testing, and E2E runs with the API available.
