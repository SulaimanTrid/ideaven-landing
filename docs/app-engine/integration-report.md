# App Engine — Integration Report

Date: 2026-12-21, updated 2026-12-22 after Batch 2 and 2026-12-23 after Batch 2.1 hardening. Scope: Kodular-compatible App engine pass.

## What changed in this pass

### Editor chrome (Kodular layout)
- **Menu bar** (`builder.tsx` + `kodular-actions.tsx`): white Kodular bar with the IDEAVEN logo (`Logo size={32}`, only brand difference from the Kodular reference), `Creator` wordmark, `Project / Test / Export / Help`, and a compact icon cluster on the right (Preview, Code, Export, Publish, Save with dirty indicator, Assets, History, Ask To AI with remaining-token count, Undo, Redo, theme). The old extra toolbar row (BuilderTopBar) is no longer rendered in the App builder.
- **Project bar**: project name, screen tabs with the active screen's caret opening the screens panel, `Add Screen / Copy Screen / Remove Screen`, and the `Designer | Blocks` switch.
- **Palette** (`kodular-palette.tsx` + `kodular-catalog.tsx` + `engine.css`): Kodular two-pane layout — category column (icon + name, selected lavender pill) and component rows (icon tile + name + info dot). Subcategory headings appear inside the component pane (Layout: General / List / Navigation / Views; Monetization: General / Advertising; LEGO MINDSTORMS: LEGO EV3 / LEGO NXT). Search (`/`) filters across all categories. Each row has an info note with its honest status.
- **Viewer**: grey Kodular stage with quiet `Viewer` header and device switch (from the previous pass, kept).
- **Right rail**: `All Components` aside and the `<Screen> Properties` / `Component Properties` aside with Kodular-style flat property list (from the previous pass, kept).

### Component catalog (`apps/web/src/lib/project-model/kodular-catalog.tsx`)
- 203 palette rows in Kodular categories and names: User Interface (21), Layout (21 in 4 subcategories), Media (15), Drawing and Animation (5), Maps (8), Sensors (17), Social (10), Storage (8), Utilities (14), Dynamic Components (6), Connectivity (11), Google (14), Monetization (38 in 2 subcategories), LEGO MINDSTORMS (15 in 2 subcategories), Extension (Import extension upload action).
- 26 rows map to already-live components and stay fully usable (drag/click adds to the model).
- 176 rows are catalog-only "designed" entries, added to the ONE registry with a `designed` reason (no runtime, Blockly definition, Gradle dependency or permission is claimed). Retired SDKs (AdColony, Amazon Mobile Ads) and LeadBolt are marked as blocked/unverified in their info note.
- `Import extension` opens the existing IDEAVEN extension import dialog. Kodular `.aix` compatibility is **not** implemented.

### Docs
- `component-coverage-matrix.md` — generated from the catalog: every row with type, subcategory, status and note (26 live, 176 catalog-only, 1 import action).
- `dependency-catalog.md`, `gradle-compatibility-matrix.md`, `account-and-credentials-checklist.md`, `third-party-license-register.md` — Batch 0 audit outputs.

## Batch status

| Batch | Status | Notes |
| --- | --- | --- |
| Batch 0 — Architecture audit | Done (this pass) | Export template audited: Kotlin WebView shell, AGP 8.5.2, Kotlin 2.0.0, compileSdk 34, minSdk 24, appcompat 1.7.0 only. |
| Batch 1 — UI, Layout, Dynamic Components, Utilities | **Done + hardened (Batch 1.1, web runtime)** | 42 components implemented in registry, designer, preview/published runtime and WebView export; 9 Utilities live (web-capable), 5 planned Utilities + legacy `audio` row remain designed. Blockly events, designer/autosave sync and `INTERNET` manifest permission hardened in Batch 1.1. See `batch-1-implementation-report.md` and `batch-1.1-hardening-report.md`. |
| Batch 2 — Media, Drawing, Animation | **Done + hardened (Batch 2.1)** | 17 components implemented in registry, designer, preview/published runtime, Blockly events and WebView export: 12 Media (`device-camera` type for Camera), 4 Drawing (`image-sprite` replaced its designed entry) and `animation-utilities`; Canvas enhanced with freehand drawing. No new npm/Gradle dependency; browser APIs only. Batch 2.1 adds the Android WebView `WebChromeClient` media-permission flow + conditional manifest permissions, moves Yandex Translate to the official server-side proxy, and hardens OCR/QR/Speech/Metadata/Drawing/Animation. Android device/emulator tests and a live Yandex API call remain unverified. See `batch-2-implementation-report.md` and `batch-2.1-hardening-report.md`. |
| Batch 3 — Maps, Sensors, Connectivity, LEGO | Not started | Candidates catalogued; hardware (Bluetooth, LEGO) required for verification. |
| Batch 4 — Storage, Cloud, Google, Social | Not started | Candidates catalogued; credentials checklisted. |
| Batch 5 — Monetization | Not started | Candidates catalogued; retired SDKs blocked. |
| Batch 6 — Extensions & dependency resolver | Not started | Only the existing IDEAVEN manifest-package import exists. Resolver design documented. |
| Batch 7 — Final verification | Not run | No native integration to verify yet. |

## Batch 1 implementation (UI, Layout, Dynamic Components, Utilities)
- 42 live components added: UI 14, Layout 13, Dynamic 6, Utilities 9. Definitions live in `apps/web/src/lib/project-model/batch1-defs.tsx`; shared helpers in `batch1-helpers.ts`; designer previews in `apps/web/src/app/builder/[id]/builder/batch1-design.tsx`; preview/published runtime in `apps/web/src/components/runtime/batch1-runtime.tsx`; export runtime in `apps/api/internal/project/export.go`.
- No new block types and no Project IR schema change: all components use the existing generic `set-property` / `get-property` blocks, component events and inspector property/style fields.
- Fixed two pre-existing export/runtime defects found by the new checks: invalid `break.` tokens in the production `StandaloneHTMLWithAssets` runtime script and Blockly serialization using canonical field keys instead of `COMPONENT/PROPERTY/VALUE`.
- Details, changed files, test results and remaining issues: `batch-1-implementation-report.md`.

## Batch 1.1 hardening (follow-up)
- Blockly events: generic `ideaven_on_event` block + `APP_EVENTS` allowlist and bridge op `onEvent`; unknown events no longer fall back to `on_start`; legacy `on_start/on_click/on_key` kept. Generic `set-property` block now uses `COMPONENT/PROPERTY/VALUE` and bridge op `setProperty`.
- Blockly persistence: flat adapter map ↔ native Blockly serialization bridge (`blockly-workspace-format.ts`), including event hat blocks (`DO` input); autosave revision tracking fixed (no more 409 mismatch); restore errors are logged instead of silently losing handlers.
- Android export manifest now declares `android.permission.INTERNET` only (WebView network access); no dependency added.
- Full details and verification results: `batch-1.1-hardening-report.md`.

## Batch 2 implementation (Media, Drawing, Animation)
- 17 live components added: Media 12 (`audio-picker`, `image-picker`, `video-picker`, `device-camera`, `camcorder`, `sound-recorder`, `speech-recognizer`, `metadata`, `ocr`, `qr-code`, `yandex-translate`, `video-player`), Drawing 4 (`ball`, `image-sprite`, `image-editor`, `lottie`) and `animation-utilities`; existing `canvas` gained freehand pen drawing (stroke color/width, Clear canvas).
- Definitions/helpers: `apps/web/src/lib/project-model/batch2-defs.tsx`, `batch2-helpers.ts`; designer previews: `apps/web/src/app/builder/[id]/builder/batch2-design.tsx`; preview/published runtime: `apps/web/src/components/runtime/batch2-runtime.tsx`; export runtime and canvas drawing: `apps/api/internal/project/export.go`.
- New event names (`play`, `pause`, `ended`, `error`, `collide`) added to `EVENT_LABELS`, `APP_EVENTS`, `IDEAVEN_EVENT_OPTIONS` and `EVENT_MAP`; no Project IR schema change and no new block type. Camera row type changed from `camera` to `device-camera` so the existing game entity `camera` is preserved.
- Browser APIs only: getUserMedia/MediaRecorder, Web Speech API, TextDetector, BarcodeDetector, FileReader/file inputs, HTML5 media, Canvas 2D, Web Animations API, fetch (Yandex with user API key), and a built-in Lottie subset renderer. Honest capability errors show when an API is unavailable.
- Details, changed files, test results and remaining issues: `batch-2-implementation-report.md`.

## Batch 2.1 hardening (Media & Drawing)
- Android WebView media: export manifest conditionally declares `CAMERA`/`RECORD_AUDIO` (+ optional `<uses-feature required="false">`) only when the model uses `device-camera`, `camcorder`, `sound-recorder` or `speech-recognizer`; `MainActivity.kt` adds `WebChromeClient.onPermissionRequest` with trusted-origin + resource allowlist + manifest check + runtime `requestPermissions`, denial/cancel handling, `onPause`/`onDestroy` cleanup via `window.__ideavenStopMedia()`, and `onShowFileChooser`.
- Yandex Translate: new Go package `internal/translate` proxies official Yandex Cloud Translate API v2 (`POST /api/translate`, key + folder ID only in server env); frontend component has no API key field; legacy `apiKey` props are stripped from stored models, imports, exports and published snapshots; export HTML uses `API_PUBLIC_URL`/`APP_URL`/relative `/api/translate`.
- Media components: explicit permission/secure-context/recorder errors, stream/recorder cleanup, manual fallbacks for Speech/OCR/QR; Metadata error hints; Video Player `error` event; Image Editor CORS/load guard; Canvas no per-pointermove React updates; Ball/Image Sprite reset/measured width/dedupe/cleanup; Lottie parser reports unsupported features and UI warns (`Subset renderer: not rendered - ...`), still not full Lottie.
- Browser policy fix found during Chromium testing: `apps/web/next.config.ts` `Permissions-Policy` now allows `camera=(self), microphone=(self)` (previously `camera=(), microphone=()` blocked all capture) and CSP `media-src` allows `data:` for recorded/picked media. Layout fix: media/editor/Ball cards no longer apply preview `height` to the card container, which previously let the next card cover the buttons.
- Details, component status audit and test results: `batch-2.1-hardening-report.md`.

## Checks run in this pass
- Batch 2.1: `pnpm --filter @ideaven/web check` — exit 0; `pnpm --filter @ideaven/web test` — 12 files / 222 tests pass; `go test ./...` in `apps/api` — all packages pass (including `internal/translate` proxy tests and Batch 2.1 export/manifest/MainActivity/secret-stripping tests); headless Chromium Playwright probe — 21/21 checks pass (camera fake-device stream + photo capture, camcorder video record/stop, sound recorder record/stop, simulated permission denial messages, Speech fallback, OCR/QR capability + fallback, Yandex proxy unconfigured error + no API key UI/IR, Lottie subset warning, Ball movement/reset, Animation Utilities, no page/console errors).
- Batch 2 (previous): `pnpm --filter @ideaven/web check` — exit 0; `pnpm --filter @ideaven/web test` — 12 files / 219 tests pass; `go test ./...` in `apps/api` — all packages pass; headless Chromium Playwright verification — 51/51 checks pass; separate Blocks probe confirmed Blockly `.blocklySvg` renders with no page errors.
- Batch 1.1: `pnpm --filter @ideaven/web check` — exit 0; `pnpm --filter @ideaven/web test` — 11 files / 200 tests pass; `go test ./...` in `apps/api` — all packages pass; headless Chromium Playwright designer/Blockly/preview verification — 28/28 checks pass.
- Batch 1: `pnpm --filter @ideaven/web check` — exit 0; builder layout screenshots at 1600×1000 and 1280×900.
- Android device/emulator test was **not** run (no emulator/device/Android SDK in this environment). Only generated export files, Go tests and Chromium were verified. Live Yandex vendor API call was not run (no `YANDEX_*` credentials in `apps/api/.env`); proxy request/response shape is tested with an `httptest` stub.

## Known gaps / blockers
- 118 catalog-only components remain after Batch 2 (including 5 Utilities rows: package-utilities, screenshot, shell, wallpaper and the legacy `audio` row). They are disabled in the palette and must not be described as complete.
- No component dependency was installed; the export stays WebView-only with `appcompat`.
- Real Sentry delivery still needs `NEXT_PUBLIC_SENTRY_DSN`.
- External services (Firebase, Supabase, AdMob, etc.) are not configured; no account was created.
- Native-only behaviours (BLE peripheral, sensors, billing, ads, LEGO hardware) cannot be exercised in the browser preview.
- Batch 2/2.1 limitations: Android WebView camera/mic permission code is implemented but not compiled/device-tested; Speech Recognizer, OCR (`TextDetector`) and QR (`BarcodeDetector`) depend on browser/WebView support and show honest capability errors + manual fallback; Lottie remains a documented subset renderer with an explicit unsupported-feature warning; Yandex Translate requires server env credentials and the live API call is unverified here; no physical Android device/emulator test was run.
