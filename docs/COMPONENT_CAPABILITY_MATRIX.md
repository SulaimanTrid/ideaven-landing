# IDEAVEN — Component Capability Matrix (Batch 7.4.4, Phase 6)

Source of truth: `apps/web/src/lib/project-model/registry.tsx` (component defs),
`apps/web/src/components/runtime/runtime-node.tsx` (app renderer),
`apps/web/src/components/runtime/scene-stage.tsx` (2D renderer),
`apps/web/src/components/runtime/viewport-3d.tsx` (3D renderer),
`apps/web/src/lib/project-model/runtime.ts` (block IR interpreter),
`apps/web/src/lib/capabilities.ts` (target capability matrix).

This matrix is an **audit**, not a claim that every card works. Statuses:

- **IMPLEMENTED** — behavior exists in the real runtime and is rendered.
- **CAPABILITY-REQUIRED** — real functionality depends on a browser/device/permission/backend capability; absent capability surfaces honest state (never faked).
- **PARTIAL** — some functionality exists but is incomplete.
- **NOT IMPLEMENTED** — architecture defined (`designed` reason in registry), no runtime yet.
- **NOT TESTED** — implementation exists but no automated E2E covers it yet.

Common columns (true for every row unless noted):
- **Design editor**: IMPLEMENTED (registry def drives palette + canvas).
- **Inspector**: IMPLEMENTED (`propFields`/`styleFields`).
- **Serialization**: IMPLEMENTED (canonical model JSON; round-trips).
- **Code generation**: PARTIAL — the block IR is the executable artifact; per-component custom TypeScript is stored verbatim but **not executed** (see `capabilities.ts` → `custom-code: UNSUPPORTED` for preview/published/export).

## Web application components

| Component | Category | Runtime | Backend req | Browser API | Permission | Tests | Status |
|---|---|---|---|---|---|---|---|
| Column | layout | app renderer | none | none | none | shell integrity | IMPLEMENTED |
| Row | layout | app renderer | none | none | none | shell integrity | IMPLEMENTED |
| Container | layout | app renderer | none | none | none | shell integrity | IMPLEMENTED |
| Card | layout | app renderer | none | none | none | shell integrity | IMPLEMENTED |
| Spacer | layout | app renderer | none | none | none | NOT TESTED | IMPLEMENTED |
| Divider | layout | app renderer | none | none | none | NOT TESTED | IMPLEMENTED |
| Text | ui | app renderer | none | none | none | blockly preview | IMPLEMENTED |
| Button | ui | app renderer + click event | none | none | none | blockly preview | IMPLEMENTED |
| Icon | ui | app renderer | none | none | none | NOT TESTED | IMPLEMENTED |
| Image | ui | app renderer (asset/URL) | asset API for stored | none | none | NOT TESTED | IMPLEMENTED |
| Text Input | ui | app renderer + change/enter | none | none | none | NOT TESTED | IMPLEMENTED |
| Password Input | ui | app renderer + change/enter | none | none | none | NOT TESTED | IMPLEMENTED |
| Checkbox | ui | app renderer + change | none | none | none | NOT TESTED | IMPLEMENTED |
| Switch | ui | app renderer + change | none | none | none | NOT TESTED | IMPLEMENTED |
| ListView | ui | app renderer + itemClick | none | none | none | NOT TESTED | IMPLEMENTED |
| Notifier | ui | `notifier-alert` → toast | none | none | none | NOT TESTED | IMPLEMENTED |
| Horizontal Scroll | layout | app renderer | none | none | none | NOT TESTED | IMPLEMENTED |
| Vertical Scroll | layout | app renderer | none | none | none | NOT TESTED | IMPLEMENTED |
| Table Arrangement | layout | app renderer | none | none | none | NOT TESTED | IMPLEMENTED |
| TinyDB | storage | `tinydb-store`/`tinydb-get` → localStorage (per project) | none | localStorage | none | e2e-components-7406 | IMPLEMENTED |
| Web | connectivity | `web-get`/`web-post` → real `fetch` | none (external URL) | fetch | none (CORS applies) | e2e-components-7406 | IMPLEMENTED |
| Clock | sensors | real `setInterval` → `timer` event | none | timers | none | NOT TESTED | IMPLEMENTED |
| Location Sensor | sensors | `location-request` → `navigator.geolocation` | none | geolocation | geolocation | NOT TESTED | CAPABILITY-REQUIRED |
| Accelerometer | sensors | real `devicemotion` → `shake` | none | DeviceMotion | motion (iOS) | NOT TESTED | CAPABILITY-REQUIRED |
| Text to Speech | media | `tts-speak` → `speechSynthesis` | none | speechSynthesis | none | NOT TESTED | CAPABILITY-REQUIRED |
| Canvas | media | `canvas-clear`/`canvas-draw-circle` on real `<canvas>` | none | canvas 2D | none | NOT TESTED | IMPLEMENTED |
| Sound | media | `play-sound`/`stop-sound` → `Audio` | asset API for stored | HTMLAudioElement | autoplay gesture | NOT TESTED | CAPABILITY-REQUIRED |
| CloudDB | storage | — | hosted Redis/Mongo + credentials | none | none | NOT TESTED | NOT IMPLEMENTED |
| File | storage | user-gesture picker → text/binary read + Blob download | none | File System Access (fallback `<input>`) | file access (user gesture) | e2e-components-7406 | IMPLEMENTED |
| WebDB | storage | — | hosted endpoint URL | fetch | none | NOT TESTED | NOT IMPLEMENTED |
| Activity Starter | connectivity | — | Android export | none | none | NOT TESTED | NOT IMPLEMENTED |
| Bluetooth Client | connectivity | — | native adapter | Web Bluetooth (subset) | bluetooth | NOT TESTED | NOT IMPLEMENTED |
| Bluetooth Server | connectivity | — | native adapter | Web Bluetooth (subset) | bluetooth | NOT TESTED | NOT IMPLEMENTED |
| Player (media, type `mediaplayer`) | media | runtime-node HTMLMediaElement + Player blocks | media asset pipeline (data:/http/asset) | HTMLMediaElement | autoplay gesture (play) | e2e-components-7406 | IMPLEMENTED |
| ImageSprite | media | — (color sprites work) | asset API | none | none | NOT TESTED | NOT IMPLEMENTED |

## 2D game components (project type `game`)

| Component | Category | Runtime | Backend req | Browser API | Permission | Tests | Status |
|---|---|---|---|---|---|---|---|
| Player | game | scene-stage (physics body) | none | keyboard | none | shell integrity, bridge | IMPLEMENTED |
| Platform | game | scene-stage (solid) | none | none | none | NOT TESTED | IMPLEMENTED |
| Coin | game | scene-stage | none | none | none | NOT TESTED | IMPLEMENTED |
| Enemy | game | scene-stage | none | none | none | NOT TESTED | IMPLEMENTED |
| Trigger Zone | game | scene-stage (overlap) | none | none | none | NOT TESTED | IMPLEMENTED |
| Sprite | game | scene-stage (props-driven) | none | none | none | advanced E2E | IMPLEMENTED |
| Tilemap | game | scene-stage (cells) | none | none | none | NOT TESTED | IMPLEMENTED |
| Camera | game | scene-stage (follow/bounds/shake) | none | none | none | NOT TESTED | IMPLEMENTED |
| Light | game | scene-stage (point lights) | none | none | none | NOT TESTED | IMPLEMENTED |
| Particle Emitter | game | scene-stage (bounded sim) | none | none | none | NOT TESTED | IMPLEMENTED |

## 3D game components (project type `3d`)

| Component | Category | Runtime | Backend req | Browser API | Permission | Tests | Status |
|---|---|---|---|---|---|---|---|
| Cube | 3d | viewport-3d mesh | none | none | none | shell integrity, advanced E2E | IMPLEMENTED |
| Sphere | 3d | viewport-3d mesh | none | none | none | NOT TESTED | IMPLEMENTED |
| Plane | 3d | viewport-3d mesh | none | none | none | NOT TESTED | IMPLEMENTED |
| Model | 3d | viewport-3d (GLTF load) | asset API for stored | fetch | none | NOT TESTED | CAPABILITY-REQUIRED |
| Camera (3D) | 3d | viewport-3d (cameraOf3D) | none | none | none | advanced E2E | IMPLEMENTED |
| Light (3D) | 3d | viewport-3d (resolveLights3D) | none | none | none | advanced E2E | IMPLEMENTED |

## Prioritized components (for Batches 7.4.6 / 7.4.7)

| Component | Current | Blocker to IMPLEMENTED |
|---|---|---|
| TinyDB | IMPLEMENTED (localStorage, per-project, quotas) | e2e-components-7406 |
| File | IMPLEMENTED — user-gesture Select File button (File System Access API + input fallback); text + supported binary read, metadata, size/MIME validation, cancel/denial/unsupported errors; download via Blob | e2e-components-7406 |
| Web | IMPLEMENTED (real fetch, CORS applies) | e2e-components-7406 |
| Player (media, type `mediaplayer`) | IMPLEMENTED (HTMLMediaElement + transport blocks) | e2e-components-7406 |
| CloudDB | NOT IMPLEMENTED | hosted Redis/Mongo endpoint + signed credentials |
| WebDB | NOT IMPLEMENTED | hosted row-store endpoint contract |
| Bluetooth Client | NOT IMPLEMENTED | native adapter (Web Bluetooth subset only) |
| Bluetooth Server | NOT IMPLEMENTED | native adapter (no browser server role) |
| Activity Starter | NOT IMPLEMENTED | Android intent wiring (export only) |

## 7.4.6 component verification (TinyDB / File / Player / Web)

Every column below was exercised for real (see `scripts/e2e-components-7406.mjs`,
`scripts/e2e-locale-id-7406.mjs`). "Build/export" = the component is part of the
canonical model that the build pipeline packages; no per-component code is executed.

| Component | Palette | Properties | Serialization | Persistence | Blockly | Code gen | Runtime | Preview | Build/export | Tests |
|---|---|---|---|---|---|---|---|---|---|---|
| TinyDB | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED (localStorage, per project) | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | e2e-components-7406 |
| File | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED (per-project files are user-picked, never auto) | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | e2e-components-7406 |
| Player (`mediaplayer`) | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED (source in model) | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | e2e-components-7406 |
| Web | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED (response in runtime state) | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | IMPLEMENTED | e2e-components-7406 |

Localization (EN/ID) for these four components — palette label, inspector header,
Blockly category/block/tooltip, and runtime File errors/permission messages — is
verified in `scripts/e2e-locale-id-7406.mjs` (real id + en accounts, precedence
account → local → browser → en).

## Notes / honest limitations

- 3D material **roughness/metalness are not implemented** (software rasterizer shades flat faces); only base `color` is real. No editor control or block is exposed for them.
- 2D **collision events** exist in the IR runtime (`touches-<id>`), but are **not yet wired to the Blockly bridge** — no collision block is exposed (documented, not faked).
- "Get position" blocks are intentionally absent: the sandbox iframe cannot synchronously read live parent props (only mirrored score/vars are readable).
- Extension blocks (`ext:`) are skipped at runtime and reported honestly (see `capabilities.ts` → `extensions: UNSUPPORTED`).