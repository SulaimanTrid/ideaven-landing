# Batch 1 — Implementation Report

> Follow-up: items 3 (Blockly non-click events) and 4 (Android `INTERNET` permission) below were completed in Batch 1.1. See `batch-1.1-hardening-report.md`.

Tanggal: 2026-12-21. Scope: UI Components, Layout Components, Dynamic Components, Utilities Components. Tidak ada perubahan pada Batch 2–7, tidak ada commit/push/deploy, tidak ada perubahan database production.

## Ringkasan hasil

**42 komponen live baru** diimplementasikan penuh (registry + inspector props/style + designer canvas + preview/published runtime + runtime export WebView/Android) dengan memakai pola registry yang sudah ada. Tidak ada schema Project IR yang diubah dan tidak ada dependency npm/Gradle baru.

| Kategori | Live baru | Sisa catalog-only |
| --- | --- | --- |
| User Interface | 14/14 | 0 di kategori ini |
| Layout | 13/13 | 0 di kategori ini |
| Dynamic Components | 6/6 | 0 di kategori ini |
| Utilities | 9 (web-capable) | 6 baris (5 rencana + baris legacy `audio`) |

Total setelah Batch 1: **68 live**, **135 catalog-only** (dari 204 baris palet = 203 komponen + 1 aksi Import extension). Satu baris katalog baru ditambahkan: **Audio Utilities** (`audio-utilities`), karena katalog sebelumnya hanya punya baris legacy `audio` yang tidak sesuai dengan komponen Audio Utilities.

### Komponen yang berhasil (42)

**User Interface (14):** `circular-progress`, `custom-progress`, `date-picker`, `floating-action-button`, `linear-progressbar`, `list-picker`, `radio-button`, `rating-bar`, `slider`, `snackbar`, `spinner`, `spotlight`, `state-progress-bar`, `time-picker`.

**Layout (13):** `grid-view` (container), `swipe-refresh-layout` (container), `list-view-image-text`, `bottom-navigation`, `slide-menu-layout` (container), `tab-layout` (container), `view-pager` (container), `view-flipper` (container), `bottom-sheet` (container), `chat-view`, `gallery-viewer`, `surface-view`, `web-viewer`.

**Dynamic Components (6):** `dynamic-button`, `dynamic-label`, `dynamic-image`, `dynamic-text-box`, `dynamic-card-view` (container), `dynamic-space`.

**Utilities (9):** `battery-utilities` (Battery Status API), `device-utilities` (platform/language/online/screen width), `keyguard-manager` (Screen Wake Lock API), `color-utilities` (hex/RGB/luminance), `resource-utilities` (daftar asset model), `cryptography` (SHA-256 via `crypto.subtle`, Base64 encode/decode, UUID; tombol Run), `audio-utilities` (Web Audio beep; `frequency`, `durationMs`, `volume`), `image-utilities` (natural width/height dari `src`), `decoration` (pola solid/dots/stripes + label).

Setiap komponen memiliki:
- definisi registry dengan `defaultProps`, `defaultStyles`, `propFields` (inspector Properti), `styleFields` (inspector Gaya), glyph, kategori, deskripsi, dan flag `container` bila relevan;
- event di `EVENT_MAP` + label di `EVENT_LABELS` (`change`, `click`, `close`, `refresh`, `itemClick`, `tabChange`, `pageChange`, `toggle`, `load`, `done`, `touch`, ditambah `enter` yang sudah ada);
- perilaku nyata di tiga tempat: preview designer (`renderer.tsx` + `batch1-design.tsx`), runtime preview/published (`runtime-node.tsx` + `batch1-runtime.tsx`), dan runtime export WebView/Android (`export.go`, `StandaloneHTMLWithAssets`);
- persistensi lewat model kanonik (`props`, `styles`, `children`) tanpa perubahan schema.

### Perubahan teknis

- **Registry tunggal**: definisi 42 komponen dibuat di modul baru `batch1-defs.tsx` lalu di-spread ke `COMPONENT_DEFS` sehingga tidak ada duplikasi dan palet/inspector/Blockly membaca sumber yang sama. `KODULAR_LIVE_TYPES` dinaikkan dari 29 menjadi 71 tipe; baris yang kini live tidak lagi digenerate sebagai `designed`.
- **Katalog Kodular**: menambah baris `Audio Utilities` (`audio-utilities`) di kategori Utilities; kategori UI/Layout/Dynamic/Utilities kini cocok dengan registry (diuji).
- **Designer**: `batch1-design.tsx` merender preview statis untuk 34 komponen visual; container Batch 1 mendukung drop anak melalui `DropLine` dan `data-node-id` yang sama dengan container lama. 8 utilities non-visual memakai chip non-visible yang sudah ada.
- **Runtime web**: `batch1-runtime.tsx` menangani semua interaksi (input, select, radio, rating, slider, tombol, tab, pager/flipper, bottom sheet, swipe refresh, surface touch, web viewer load, dynamic visibility, serta aksi utility). Perubahan state memakai `setProps` dan memicu event lewat `emit`; `runtime.ts` tidak memerlukan block baru — semua komponen dikendalikan oleh blok generik `set-property` / `get-property` yang sudah ada.
- **Export WebView/Android (`StandaloneHTMLWithAssets`)**: menambah runtime `renderBatch1Node`, `BATCH1_TYPES`, `b1SyncUI`, helper murni (parsing, warna, Base64, WebAudio, dsb.), dan memperluas `builtinComponentTypes` dengan 42 tipe Batch 1 plus tipe live lama yang sebelumnya belum terdaftar (`card`, `spacer`, `table`, `h-scroll`, `v-scroll`, `divider`, `text-to-speech`). `set-property` dari blok disinkronkan ke UI Batch 1 lewat `b1SyncUI()` setelah handler/load event berjalan. Gaya memakai `node.styles` (bukan `node.props`).
- **Perbaikan bug pre-existing yang ditemukan oleh test Batch 1**:
  - `export.go` (`StandaloneHTMLWithAssets`): puluhan token `break.` (titik, bukan titik koma) membuat script runtime export tidak valid JavaScript; diperbaiki menjadi `break;`. Diverifikasi dengan `node --check` pada script hasil export.
  - `adapters/blockly-adapter.ts`: serialisasi IR → Blockly memakai key field kanonik (`componentId`, `property`, `value`) alih-alih nama field Blockly (`COMPONENT`, `PROPERTY`, `VALUE`); sekarang memakai `BLOCKLY_FIELD_MAP` sehingga round-trip `set-property` benar-benar tersinkron.
- **Aksesibilitas**: label ARIA pada progressbar, tab, radio/rating, tombol close spotlight, iframe title, dan `role="button"` untuk FAB/dynamic-button di export.

### File yang diubah / dibuat

Baru:
- `apps/web/src/lib/project-model/batch1-defs.tsx`
- `apps/web/src/lib/project-model/batch1-helpers.ts`
- `apps/web/src/app/builder/[id]/builder/batch1-design.tsx`
- `apps/web/src/components/runtime/batch1-runtime.tsx`
- `apps/web/src/lib/project-model/batch1.test.ts`
- `apps/api/internal/project/batch1_export_test.go`
- `docs/app-engine/batch-1-implementation-report.md`

Diubah:
- `apps/web/src/lib/project-model/registry.tsx`
- `apps/web/src/lib/project-model/kodular-catalog.tsx`
- `apps/web/src/lib/project-model/adapters/blockly-adapter.ts`
- `apps/web/src/app/builder/[id]/builder/renderer.tsx`
- `apps/web/src/components/runtime/runtime-node.tsx`
- `apps/api/internal/project/export.go`
- `docs/app-engine/component-coverage-matrix.md`
- `docs/app-engine/dependency-catalog.md`
- `docs/app-engine/integration-report.md`

### Hasil test & verifikasi

- `pnpm --filter @ideaven/web check` (`tsc --noEmit`) — exit 0.
- `pnpm --filter @ideaven/web test` — **9 file, 188 test lulus** (sebelumnya 8 file / 177 test; 11 test Batch 1 baru). Cakupan test baru: registry & katalog 42 komponen, default props/styles, container flag, event + label, save/load JSON round-trip seluruh komponen Batch 1, runtime preview `set-property`/`get-property` + event click/tabChange, render SSR, klik DOM nyata pada `tab-layout` dan `rating-bar`, sinkronisasi Blockly ↔ IR untuk `dynamic-button` click + `set-property` `dynamic-label`, helper warna/Base64/SHA-256/UUID.
- `go test ./internal/project/...` — **ok** (seluruh test package termasuk test Batch 1 dan regression test lama). Test Batch 1 baru: kelengkapan `builtinComponentTypes`, export `StandaloneHTMLWithAssets` memuat runtime Batch 1 + case untuk semua 42 tipe + props/children terjaga, dan `node --check` pada script runtime hasil export (valid JavaScript).
- **Verifikasi browser nyata (headless Chromium via Playwright, file export lokal):** semua 42 node Batch 1 ada di DOM, tidak ada `[Unknown: ...]`, tidak ada error console/page. Klik `dynamic-button` menjalankan handler `set-property` dan label berubah menjadi "Updated by handler"; klik tab memicu `tabChange` dan handler-nya berjalan; klik rating mengubah `aria-checked`; pager Next menampilkan halaman 2 tanpa duplicate id; tombol Run Cryptography menghasilkan hash SHA-256 `hello` yang benar; Color Utilities menampilkan hex/RGB/luminance. File sementara verifikasi sudah dihapus.
- Verifikasi visual editor/designer (dev server + screenshot) **belum dilakukan** pada batch ini; preview designer diverifikasi lewat typecheck + render SSR/test DOM, bukan dengan membuka builder di browser.

### Masalah yang belum terselesaikan

1. **6 baris Utilities tetap `designed`**: `animation-utilities`, `package-utilities`, `screenshot`, `shell`, `wallpaper`, dan baris legacy `audio`. Lima yang pertama butuh API native/OS, dependency screenshot, atau review keamanan; baris `audio` legacy dibiarkan jujur `designed` (gunakan `audio-utilities`).
2. **135 komponen catalog-only** dari Batch 2–7 tetap belum diimplementasikan (sesuai batas scope). Termasuk di dalamnya 3 entri registry yang sudah `designed` (Image Sprite, Activity Starter, Bluetooth Server).
3. **Event non-click di Blockly**: seluruh event Batch 1 (`tabChange`, `itemClick`, `pageChange`, `toggle`, `refresh`, `close`, `load`, `done`, `change`, `touch`, `enter`) sudah ada di `EVENT_MAP`/runtime/export, tetapi blok event visual Blockly yang ada saat ini hanya memetakan `initialize`/`click`/`key-*`. Handler event lain masih diserialisasi dengan warning `UNKNOWN_EVENT_TYPE` (fallback `on_start`) oleh adapter. Test Blockly Batch 1 karena itu memakai event `click` (didukung penuh) dan blok generik `set-property`.
4. **Manifest Android belum punya izin `INTERNET`** (temuan Batch 0, tidak diubah di Batch 1). Ini membatasi `web-viewer`, gambar/audio remote, dan resource HTTP di APK WebView; perlu keputusan izin di batch terkait.
5. **Perilaku native belum diverifikasi di perangkat Android nyata**: Battery Status API, Screen Wake Lock, Web Audio (butuh gesture pengguna; autoplay policy WebView), iframe `web-viewer`, dan ukuran `image-utilities` bergantung pada dukungan WebView/versi Android. Verifikasi yang dilakukan hanya di Chromium desktop headless.
6. **`StandaloneHTML` legacy** (dipakai test lama) tidak ikut menambah renderer Batch 1; jalur produksi (`ExportHTML`, `ExportAndroid`, `ExportWindows`, build handler) memakai `StandaloneHTMLWithAssets` yang sudah mendukung Batch 1. Test lama tetap lulus.
7. Tidak ada dependency baru, sehingga tidak ada perubahan pada dependency catalog selain catatan status Batch 1.

Batch 1 selesai di sini. Batch 2 belum dimulai.
