# App Engine — Batch 2 Implementation Report (Media, Drawing & Animation)

Tanggal: 2026-12-22
Status: **selesai untuk jalur web-first (registry, designer, inspector, Blockly/IR, preview/published runtime, export HTML/Android WebView)**. Batch 3–7 tidak dimulai.

> **Pembaruan Batch 2.1 (2026-12-23):** laporan ini adalah catatan historis Batch 2. Beberapa batasan yang tertulis di sini sudah ditangani di Batch 2.1: permission kamera/mikrofon WebView + `WebChromeClient` (sekarang ada, belum diuji di perangkat), Yandex Translate (sekarang lewat proxy server resmi, bukan API key pengguna di frontend), fallback manual OCR/QR/Speech, peringatan subset Lottie, dan perbaikan `Permissions-Policy`/CSP serta layout kartu. Lihat `batch-2.1-hardening-report.md` untuk status terbaru.

## Ringkasan

Batch 2 mengubah 17 komponen yang sebelumnya `catalog-only (designed)` menjadi live:

- **Media (12):** `audio-picker`, `image-picker`, `video-picker`, `device-camera`, `camcorder`, `sound-recorder`, `speech-recognizer`, `metadata`, `ocr`, `qr-code`, `yandex-translate`, `video-player`.
- **Drawing and Animation (4):** `ball`, `image-sprite`, `image-editor`, `lottie`.
- **Utilities — Animation (1):** `animation-utilities`.

Selain itu, `canvas` yang sudah live ditingkatkan dengan gambar bebas (freehand): warna pena, lebar pena, pointer drawing, tombol **Clear canvas**, dan event `touch` (tetap memakai `data-canvas` untuk blok draw).

Komponen live lain yang tidak berubah: `mediaplayer`, `sound`, `text-to-speech`. Lima baris Utilities tetap designed: `audio` (legacy), `package-utilities`, `screenshot`, `shell`, `wallpaper`.

Camera memakai tipe **`device-camera`** di katalog, registry, event map, runtime dan tes. Tipe `camera` milik game entity dipertahankan agar fitur game lama tidak rusak. Image Sprite menggantikan entri registry designed lamanya.

Totals setelah Batch 2: 204 baris palette = 203 komponen + 1 import-extension; **85 live**, **118 catalog-only** (116 generated + Activity Starter dan Bluetooth Server yang tetap designed).

## Perilaku komponen

| Komponen | Implementasi runtime | Event |
| --- | --- | --- |
| `audio-picker`, `image-picker`, `video-picker` | File input browser + FileReader; preview audio/gambar/video; simpan `fileName`, `fileSize`, `fileType`, `src` | `change` |
| `video-player` | Elemen HTML5 video dengan kontrol, volume/muted/loop, poster; pesan jelas bila URL belum diisi | `play`, `pause`, `ended`, `error` |
| `device-camera` | `getUserMedia` untuk preview + capture foto ke data URL; fallback pilih file gambar; Stop menghentikan stream | `change` |
| `camcorder` | `getUserMedia` + `MediaRecorder` untuk rekam video; fallback pilih file video; data URL + durasi | `change`, `done` |
| `sound-recorder` | `getUserMedia` + `MediaRecorder` untuk rekam audio; fallback pilih file audio | `change`, `done` |
| `speech-recognizer` | Web Speech API (`SpeechRecognition`/`webkitSpeechRecognition`); error jujur bila API tidak ada | `change`, `done`, `error` |
| `metadata` | Membaca lebar/tinggi/durasi/tipe dari elemen image/audio/video | `load`, `done` |
| `ocr` | Browser `TextDetector`; error kapabilitas jujur bila tidak tersedia | `done` |
| `qr-code` | Browser `BarcodeDetector` (`qr_code`); error kapabilitas jujur bila tidak tersedia | `done` |
| `yandex-translate` | `fetch` ke Yandex Translate API dengan API key dari pengguna; validasi respons dan pesan error | `done` |
| `ball`, `image-sprite` | Pergerakan + pantulan di dalam stage (RAF); kontrol Play/Pause/Reset; gambar sprite opsional | `collide`, klik |
| `image-editor` | Canvas 2D: rotate 90°, filter (grayscale/sepia/invert/contrast/blur), brightness; Apply menghasilkan data URL | `change`, `done` |
| `lottie` | Renderer subset bawaan: layer shape `el`/`rc`, fill, keyframe transform `p`/`s`/`r`/`o`; JSON URL atau inline; loop/speed/playing | `load`, `done`, klik |
| `animation-utilities` | Preset fade-in/slide-up/scale-in/spin/pulse dengan Web Animations API (fallback timer) | `done` |
| `canvas` (enhanced) | Pointer drawing dengan `strokeColor`/`strokeWidth`, Clear canvas | `touch` |

Semua komponen memiliki definisi registry, field properti/style di inspector, preview designer statis, runtime interaktif, event Blockly/IR, serta renderer di export HTML (`StandaloneHTMLWithAssets`) dan Android WebView export. Event baru yang ditambahkan: `play`, `pause`, `ended`, `error`, `collide` (di `EVENT_LABELS`, `APP_EVENTS`, `IDEAVEN_EVENT_OPTIONS`, `EVENT_MAP`). Tidak ada perubahan skema Project IR dan tidak ada tipe blok baru.

## File yang diubah/dibuat

**Baru (web):**
- `apps/web/src/lib/project-model/batch2-helpers.ts`
- `apps/web/src/lib/project-model/batch2-defs.tsx`
- `apps/web/src/lib/project-model/batch2.test.ts`
- `apps/web/src/components/runtime/batch2-runtime.tsx`
- `apps/web/src/app/builder/[id]/builder/batch2-design.tsx`

**Diubah (web):**
- `apps/web/src/lib/project-model/registry.tsx` — memuat `BATCH2_COMPONENT_DEFS`, event baru, `device-camera` event key, `canvas` drawing, `image-sprite` diganti.
- `apps/web/src/lib/project-model/kodular-catalog.tsx` — Camera `camera` → `device-camera`; 17 tipe ditambahkan ke `KODULAR_LIVE_TYPES`.
- `apps/web/src/lib/project-model/batch1.test.ts` — ekspektasi Utilities: live 10, designed 5.
- `apps/web/src/components/runtime/runtime-node.tsx` — dispatch Batch 2 + freehand canvas.
- `apps/web/src/app/builder/[id]/builder/renderer.tsx` — preview designer Batch 2 + label canvas.
- `apps/web/src/lib/blockly/runtime-bridge.ts`, `apps/web/src/lib/blockly/ideaven-blocks.ts` — daftar event baru.

**Export / API:**
- `apps/api/internal/project/export.go` — 17 tipe builtin, runtime Batch 2 di `StandaloneHTMLWithAssets`, canvas drawing, snapshot props Batch 2 di `b1SyncUI`.
- `apps/api/internal/project/batch2_export_test.go` (baru) — tes tipe builtin, runtime export, data model, izin manifest, `node --check`.

**Dokumentasi:**
- `docs/app-engine/component-coverage-matrix.md`
- `docs/app-engine/dependency-catalog.md`
- `docs/app-engine/gradle-compatibility-matrix.md`
- `docs/app-engine/integration-report.md`
- `docs/app-engine/batch-2-implementation-report.md` (dokumen ini)

## Dependensi

**Tidak ada dependensi npm atau Gradle baru.** Semua komponen memakai browser API yang sudah ada: `getUserMedia`, `MediaRecorder`, Web Speech API, `TextDetector`, `BarcodeDetector`, FileReader/file input, HTML5 media, Canvas 2D, Web Animations API, `fetch`, dan renderer Lottie subset bawaan JavaScript.

- Tidak memakai `lottie-web` atau `com.airbnb.android:lottie`.
- Tidak memakai ML Kit; OCR/QR hanya memakai API browser bila tersedia.
- Dependensi `qrcode` yang sudah ada di proyek berasal dari UI publish dan tidak dipakai komponen QR Code.
- Android export tetap WebView shell dengan `androidx.appcompat:appcompat:1.7.0` dan manifest hanya `android.permission.INTERNET`. Tidak ada izin `CAMERA`, `RECORD_AUDIO`, atau permission berbahaya lain yang ditambahkan.

## Hasil tes

| Pemeriksaan | Hasil |
| --- | --- |
| `pnpm --filter @ideaven/web check` | Lulus (exit 0) — dicek ulang setelah perubahan export/docs |
| `pnpm --filter @ideaven/web test` | 12 file, **219 tes lulus** (termasuk 19 tes Batch 2 dan 12 tes Batch 1 yang diperbarui) |
| `go test ./...` di `apps/api` | Semua paket lulus (termasuk `batch2_export_test.go`; `node --check` pada runtime export berhasil) |
| Playwright Chromium (headless) | **51/51 cek lulus**: login, buat proyek, semua 17 komponen live di palette, 5 Utilities designed tetap disabled, tambah semua komponen + canvas, edit Radius Ball di inspector, edit inline JSON Lottie, persistensi API + reload, Play/Pause Ball menggerakkan bola, Animation Utilities selesai, Image Picker memilih file nyata, Lottie SVG tampil, Canvas draw + Clear, kartu media tampil jujur, tanpa error halaman/console |
| Blockly browser probe | Workspace Blockly (`.blocklySvg`) tampil di mode Blocks tanpa page error; event `collide`/`ended` diuji lewat unit test roundtrip Blockly ↔ IR |
| Android device/emulator | **Tidak dijalankan** — tidak ada emulator/device/Android SDK di lingkungan ini. Hanya export zip, manifest, dan runtime JS (`node --check`) yang diverifikasi. |

## Keterbatasan dan pekerjaan tersisa

1. **Kamera, Camcorder, Sound Recorder di Android WebView:** `getUserMedia`/`MediaRecorder` di WebView memerlukan permintaan izin native dan `WebChromeClient.onPermissionRequest` (atau bridge khusus). Ini belum ditambahkan dan belum diuji di perangkat. Di Chromium API ini tersedia, tetapi alur izin kamera/mikrofon nyata tidak diuji di tes headless.
2. **Speech Recognizer, OCR, QR Code:** dukungan `SpeechRecognition`, `TextDetector`, dan `BarcodeDetector` berbeda per browser/versi WebView. Runtime menampilkan pesan error kapabilitas yang jujur bila API tidak ada; tes memakai mock.
3. **Yandex Translate:** memerlukan API key pengguna. Panggilan jaringan nyata tidak diuji tanpa key; tes memakai mock `fetch`.
4. **Lottie:** renderer subset (shape layer `el`/`rc`, fill, transform/keyframe dasar). Fitur Lottie lain (mask, matte, precompose, teks, efek) belum didukung dan akan menampilkan error/abai.
5. **Import ekstensi / dependency resolver / komponen native:** tetap kandidat untuk batch berikutnya; tidak ada SDK native yang diintegrasikan.
6. **Tidak ada commit, push, deploy, atau perubahan database produksi.** Semua perubahan dibiarkan sebagai perubahan kerja di repo.
7. Batch 3–7 tidak dimulai sesuai instruksi.
