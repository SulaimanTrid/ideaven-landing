# BATCH 7.11.3 — Pre-Implementation Audit

**Branch:** `wip/ideaven-checkpoint` | **HEAD:** `7f98428`
**Date:** 2026-12-17
**Scope:** Full visual component integration and interaction experience across Next.js web + Go API monorepo.

## Audited Systems

### 1. Icon Registry (`apps/web/src/icons/icon-registry.tsx`)
- ICON_MAP: 75 entries across 16 categories → 79 after Phase 1 device entries
- Custom hand-drawn icons: 35; Lucide: 32; Social provider icons: 5
- `getIcon()` lookups in production: 0 — components import specific icons directly
- Components importing from icon-registry: 6 files → 8 after Phase 1

### 2. Motion Primitives (`apps/web/src/components/ui/motion-primitives.tsx`)
- MotionButton, MotionListItem, MotionReveal, MotionStagger/MotionStaggerItem
- Document `prefers-reduced-motion` but do NOT implement reduction at runtime — always animate

### 3. App Builder Components
- 51 component types across 8 categories (layout, ui, storage, connectivity, sensors, media, game, 3d)
- Every component has inline SVG glyph icon via `glyph()` factory (registry.tsx:158-176)
- 3 components disabled ("designed"): activity-starter, bluetooth-server, image-sprite
- Palette renders glyph + label + description + category + tooltip + disabled state
- Device preset buttons (canvas.tsx, preview-mode.tsx) had NO icons before Phase 1

### 4. Blockly Visual Programming (`apps/web/src/lib/blockly/ideaven-blocks.ts`)
- 47 custom block types, all text-only — zero FieldImage/icons
- Color palette: VIOLET, MINT, AMBER, SKY, ROSE + hardcoded 195 for Bluetooth
- Toolbox categories differ by projectType (game/3d/app)
- Separate icon system in `blocks-visual.tsx` (35 type icons) — NOT wired to Blockly
- Theme supports dark/light variants; block colours identical across both

### 5. 2D Engine (`apps/web/src/components/runtime/scene-stage.tsx`)
- Game loop, AABB collisions, gravity/jump/move physics, particles, camera, tilemaps, animations
- Sprite animation playback (SLICE 2-3), particle sims (SYSTEM 18)
- Input abstraction: key→actions, justPressed edge detection

### 6. 3D Engine (`apps/web/src/components/runtime/viewport-3d.tsx`)
- Transform gizmos (move/rotate/scale), orbit camera, raycast selection, physics3d
- Lights, animation3D (GLTF skeletal), character-controller input
- Editor gizmos commit ONE canonical updateProps per drag
- Multi-select (ctrl+click), group delete/duplicate

### 7. Asset Manager (`apps/web/src/components/asset-studio/sprite-editor.tsx`)
- Pixel-art creator: select, pencil, eraser, line, rect, circle, fill, picker, text tools

### 8. AI Assistant
- BlocklyMode "ai" view, IconSparkle

### 9. Settings & Auth
- SettingsNav, ProfileForm, AccountInfo, CreditHistory, ChangePasswordForm, SecurityIdentity, AppearanceSettings
- LoginForm, RegisterForm, ForgotPasswordForm, ResetPasswordForm, VerifyEmailContent, AuthShell, LocalizedAuthShell

## Constraints Preserved
- No commit, no push, no production deployment, no production DB changes, no secret exposure
- No deletion of existing files
- No breaking Project IR/Blockly serialization/2D runtime/Three.js behavior
- No unnecessary new dependencies
- Compatible with light/dark themes and English/Indonesian i18n

## Phase Status

| Phase | Focus | Status |
|-------|-------|--------|
| 0 | Audit document | complete |
| 1 | App Builder icon integration + descriptions | complete |
| 2 | Blockly toolbox + custom block icons | complete |
| 3 | 2D Engine icon integration | complete |
| 4 | 3D Engine icon integration | complete |
| 5 | Asset Manager icon integration | complete |
| 6 | Interaction & selection states | complete |
| 7 | Reduced-motion (prefers-reduced-motion) | complete |
| 8 | Icon registry governance (typed IconId, coverage tests) | complete |
| 9 | Playwright / visual regression | not installed — documented below |
| 10 | Documentation | pending |
| 11 | Final verification (tsc, vitest, next build) | pending |

### Phase 9 — Playwright / visual regression limitation

`scripts/e2e-*.mjs` reference Playwright (`import("playwright")`) and launch Chromium to assert motion tokens, Button styles, and prefers-reduced-motion behavior. Playwright is **not installed** (absent from `apps/web/package.json` and `node_modules`), so these suites cannot run locally and no visual regression screenshots can be captured here. Motion/reduced-motion behavior is instead verified via:

- `tsc --noEmit` (types)
- `vitest run` (unit tests incl. icon coverage + registry exhaustiveness)
- `next build` (production build, 38 pages)
- Static inspection of `motion-primitives.tsx` against `docs/design/IDEAVEN_INTERACTION_GUIDELINES.md` and `globals.css` `@media (prefers-reduced-motion: reduce)` blocks
