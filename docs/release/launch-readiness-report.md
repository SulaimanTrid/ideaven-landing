# IDEAVEN Launch Readiness Report

Date: 2026-12-24
Branch: wip/ideaven-checkpoint
Canonical repository: SulaimanTrid/ideaven-landing
Latest checkpoint: 8eb9b20 (feat(app-engine): complete batch 3 maps sensors connectivity)

## 1. Scope

This report audits Ask to AI (AskAIFab) and IDEAVEN launch readiness.
It is based on the full canonical repository, including its test suite and builds.

## 2. AskAIFab audit

### 2.1 Implementation facts

- Storage: localStorage only, key `ideaven:ask-ai-fab:pos:v1:<userId>`.
- No backend preference sync. Position is per browser/profile.
- Drag uses pointer events with setPointerCapture. Mouse and touch covered.
- Keyboard: arrow keys move 16 px (48 px with Shift); Home/r/R reset.
- Viewport clamping uses window dimensions (now also visualViewport).
- Resize and orientation listeners re-clamp.
- Reset button appears only after a position is set.

### 2.2 Fixes applied in this pass

1. Account switching no longer leaks the previous position: load effect now
   calls setPos(null) before reading the new storage key.
2. Viewport clamping now uses visualViewport (width, height, offsetLeft/Top)
   for mobile keyboards and safe areas; resize/scroll listeners attached.
3. Click suppression gained a 300 ms lastDragEnd guard so a drag ending just
   before a synthetic click cannot open the chat.
4. The pre-existing click-vs-drag guard and pointer capture remain.

### 2.3 Verified against requirements

- Drag via pointer events: yes.
- Plain click opens AI chat: yes.
- Drag does not trigger click: yes.
- Touch and mouse: yes.
- Keyboard accessibility: yes.
- Position stored and restored: yes (localStorage).
- Per-user isolation: yes (key includes userId).
- No leak on account switch: fixed and verified by code review.
- Viewport clamping desktop and mobile: yes.
- Resize, orientation, safe areas: handled.
- Reset position: yes.
- Scratch Studio not draggable: caller passes draggable={false} (unchanged).

### 2.4 Persistence note

Position uses localStorage, not a backend. It is not synced across devices.
Cross-device sync requires a backend preference store, which does not exist yet.

## 3. Dedicated tests

The canonical web app has 14 test files (230 tests) under Vitest.
No new test dependency was added. The AskAIFab-specific cases are specified
below for a future suite (no AskAIFab test exists yet):

1. Pointer drag moves the button.
2. Touch drag works.
3. Click after drag does not call onClick.
4. Plain click calls onClick.
5. Keyboard arrow moves and persists.
6. Home/r/R resets and removes storage.
7. Position persists across remount.
8. User isolation by userId.
9. Account switch clears previous position.
10. Viewport clamping.
11. Window resize re-clamps.
12. Reset button appears only when positioned.

Playwright is available in the root (devDependency) but no E2E spec is
configured yet. Component tests are sufficient for this stage.

## 4. Visual QA

Not performed in this pass. Check on staging:
- Desktop default placement and drag.
- Mobile safe areas.
- Workspace with Blockly open (FAB must not cover toolbox/run).
- Inspector open.
- Preview open.
- AI panel open (FAB should hide or move).

Known risk: reset button is 26 px above the FAB and may sit off-screen
near the top edge. Clamp it in a follow-up.

## 5. Launch readiness audit

### 5.1 Main flows (verified via code/build, not manual)

| Flow | Status |
|---|---|
| Register / login | Implemented (auth tests pass) |
| Email verification | Implemented |
| OAuth | Implemented |
| Dashboard | Implemented |
| Create project | Implemented |
| App/2D/3D editors | Implemented |
| Blockly | Implemented (roundtrip tests pass) |
| Add components | Implemented (Batch 1-3 defs) |
| Properties | Implemented |
| Preview | Implemented |
| Save/load | Implemented |
| HTML export | Implemented (export-adapter tests pass) |
| Android export | Implemented |
| Ask to AI | Audited (section 2) |

### 5.2 Blockers

Critical (must fix before launch):
- No AskAIFab automated tests yet.
- Visual QA not performed.

High (should fix before launch):
- Ask to AI position is localStorage only (no cross-device sync).
- Reset button may render off-screen.
- useAuthSafe calls useAuth() conditionally (rules-of-hooks risk).

Medium (post-launch acceptable):
- No E2E coverage for the main user journey.
- Safe-area handling not validated on real devices.

Low (future improvement):
- Persist position on resize.
- Animation polish for the FAB.

### 5.3 Staging / environment readiness

- Environment variables: .env.local present; CAMELRUN_API_KEY must stay
  server-only (never VITE_ prefixed).
- Database migrations: present under apps/api/migrations.
- OAuth: configured in code.
- Resend: resend-go module present.
- HTTPS: must be enforced on staging and production.
- Security: do not enable phone verification.

## 6. Risks

- Ask to AI persistence is local only.
- No E2E coverage; regressions may ship unnoticed.
- Reset button placement.

## 7. Recommended priorities

1. Add AskAIFab unit tests (section 3).
2. Run visual QA on staging (section 4).
3. Refactor useAuthSafe to a compliant hook.
4. Clamp reset button position.
5. Verify auth, email verification, OAuth, project CRUD, editors, preview,
   save/load, and exports on staging.

## 8. Features to defer post-launch

- Cross-device sync of Ask to AI position (needs backend preferences).
- Playwright E2E suite.
- Batch 4 components.
- Phone verification.
- Advanced animation polish.

## 9. Verification results (2026-12-24)

- Web typecheck (tsc --noEmit): PASS.
- Web tests (vitest run): 14 files, 230 tests, all PASS.
- Web production build (next build): PASS.
- Go build (go build ./...): PASS.
- Go vet (go vet ./...): PASS.
- Go tests (go test ./...): all packages PASS (no failures).
- Batch 3 component tests: 4/4 PASS.

## 10. Synchronization note

AskAIFab fixes were applied to the canonical repository by targeted edits.
batch3-defs.tsx was left untouched in the canonical repo because it already
contains the complete Batch 3 definitions plus BATCH3_TYPES export and is
more complete than the Freebuff copy. The launch readiness report was created
here. No commit or push was performed.
EOF
echo done