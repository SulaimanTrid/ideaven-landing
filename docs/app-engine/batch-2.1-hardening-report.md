# App Engine — Batch 2.1 Hardening Report (Media & Drawing)

Tanggal: 2026-12-23
Status: **selesai untuk hardening Batch 2 di jalur web + kode export Android (belum diuji di perangkat/emulator Android)**. Batch 3 tidak dimulai. Tidak ada perubahan skema Project IR, tidak ada dependency npm/Gradle baru, tidak ada commit/push/deploy.

## Tujuan Batch 2.1

1. Menambahkan dukungan permission media Android WebView (Camera, Camcorder, Sound Recorder) yang aman dan hanya diberikan setelah aksi/izin pengguna.
2. Memindahkan Yandex Translate ke proxy server resmi Yandex Cloud Translate API v2; API key tidak boleh ada di frontend, Project IR, atau export.
3. Audit dan hardening OCR, QR, Speech, Metadata, serta seluruh komponen media.
4. Audit Drawing & Animation (Canvas, Ball, Image Sprite, Image Editor, Lottie, Animation Utilities): interaksi, performa, persistensi state, cleanup.
5. Audit status 17 komponen Batch 2: tetap **Live** hanya jika fungsi inti benar-benar ada dan teruji.
6. Pengujian unit/integrasi, Chromium, permission media (grant + denial), persistensi, dan regresi Batch 1/2.
7. Update dokumentasi terkait dan buat laporan ini.

## 1. Android WebView media permission

- **Manifest kondisional** (`export.go`, `androidMediaNeeds`): `android.permission.INTERNET` selalu ada; `CAMERA` ditambahkan hanya jika model memakai `device-camera`/`camcorder`; `RECORD_AUDIO` hanya jika model memakai `camcorder`/`sound-recorder`/`speech-recognizer`. `<uses-feature android:name="android.hardware.camera" android:required="false">` dan `android.hardware.microphone` (opsional) hanya ikut jika relevan. Model tanpa komponen media tetap hanya `INTERNET`.
- **`MainActivity.kt`**:
  - `WebChromeClient.onPermissionRequest`: hanya menerima origin tepercaya (`file://` + path `/android_asset/`), hanya resource `RESOURCE_VIDEO_CAPTURE` / `RESOURCE_AUDIO_CAPTURE`, mengecek permission yang dideklarasikan di manifest, lalu meminta permission runtime yang belum diberikan lewat `requestPermissions` (`onRequestPermissionsResult`). Tidak ada auto-grant (`request.grant(request.resources)` tidak dipakai).
  - Penolakan, pembatalan, resource tak dikenal, origin tidak tepercaya, atau request yang tumpang tindih menghasilkan `request.deny()`.
  - `onShowFileChooser` (ACTION_GET_CONTENT) + `onActivityResult` untuk komponen file picker (foto/video/audio).
  - Cleanup: `onPause` dan `onDestroy` memanggil `window.__ideavenStopMedia()` di halaman, lalu menghentikan dan melepas WebView di `onDestroy`.
- **Runtime export**: `window.__ideavenStopMedia` = `b2CleanupAll()` menghentikan semua stream, recorder, dan loop animasi; `pagehide`/`beforeunload` juga memanggil cleanup; rerender memanggil `b2PruneMedia()` untuk komponen yang sudah tidak ada.
- **Catatan verifikasi**: tidak ada Android SDK/emulator/perangkat di environment ini. Kotlin, manifest, dan alur permission hanya diverifikasi lewat unit test statis terhadap file hasil generate (`batch21_hardening_test.go`); **belum dikompilasi/diuji di perangkat**. Jangan mengklaim dukungan kamera/mikrofon APK sebagai terverifikasi sampai build + tes perangkat dijalankan.

## 2. Yandex Translate — proxy server resmi

- Paket Go baru `apps/api/internal/translate/translate.go`: klien Yandex Cloud Translate API v2 ke endpoint resmi `https://translate.api.cloud.yandex.net/translate/v2/translate`, header `Authorization: Api-Key <key>`, body `{folderId, texts, targetLanguageCode, sourceLanguageCode}`; validasi bahasa dan panjang teks; error konfigurasi yang jujur.
- Route `POST /api/translate` di `server.go` dengan rate limit 30/menit. Konfigurasi server: `YANDEX_TRANSLATE_API_KEY`, `YANDEX_TRANSLATE_FOLDER_ID`; `YANDEX_TRANSLATE_ENDPOINT` opsional untuk staging/test; `API_PUBLIC_URL` untuk URL proxy di export.
- Frontend: komponen `yandex-translate` memanggil proxy `POST /api/translate`; prop `apiKey` dihapus dari definisi dan runtime; UI tidak punya input API key.
- **Pembersihan kredensial lama** (`internal/project/secrets.go`): `StripModelSecrets` / `SanitizeModelSecretsJSON` membuang `apiKey` pada komponen `yandex-translate` saat baca model, simpan (`UpdateModel`), publish snapshot + `PublicProject`, import (`package.go`), dan export (`export.go`). Data lama yang masih berisi `apiKey` tidak bocor dan tidak dipakai.
- Export HTML: `TRANSLATE_ENDPOINT` diambil dari `API_PUBLIC_URL` → `APP_URL` → `/api/translate` relatif; tidak ada pemanggilan langsung ke Yandex dan tidak ada key di HTML.
- Bila env belum diisi, server mengembalikan `503 TRANSLATION_NOT_CONFIGURED` dan runtime menampilkan pesan jujur.
- **Catatan verifikasi**: tidak ada key/folder Yandex di `apps/api/.env`; panggilan nyata ke API Yandex **belum terverifikasi**. Bentuk request/response resmi diuji dengan stub `httptest` dan jalur nyata frontend → `/api/translate` diuji di Chromium (mendapat error konfigurasi yang benar, tanpa kebocoran key).

## 3. OCR, QR, Speech, Metadata, dan komponen media lain

- **Speech Recognizer**: pemetaan error permission/network/no-speech, cleanup saat stop/unmount, input fallback transkrip manual (controlled input) agar tetap berguna saat Web Speech API tidak tersedia.
- **OCR / QR Code**: cek dukungan `TextDetector` / `BarcodeDetector`, cek format gambar, pesan kapabilitas yang jelas, dan input fallback manual (teks OCR / hasil QR). Tidak mengklaim ML Kit atau deteksi nyata jika API browser tidak ada.
- **Metadata**: pesan error load dan petunjuk bahwa dimensi audio tidak tersedia dari elemen audio; input manual tetap tersedia.
- **Video Player**: memancarkan event `error` dan menampilkan pesan gagal load.
- **Image Picker/Video Picker/Audio Picker/Camera/Camcorder/Sound Recorder**: error permission dan secure-context yang jelas; stream/recorder dihentikan pada stop, unmount, pause/hide; fallback file picker dipertahankan.
- **Image Editor**: pesan CORS/load, tombol Apply nonaktif sampai gambar termuat, skala preview lebih besar, cleanup.
- **Canvas**: tidak ada update React per `pointermove` (state runtime + publish saat pointer selesai), `pointercancel` melepas pointer capture.
- **Ball & Image Sprite**: Reset kembali ke posisi awal model, lebar stage diukur (ResizeObserver), `collide` tidak dobel, loop animasi dibersihkan.
- **Animation Utilities**: fallback transisi CSS bila Web Animations API tidak ada, cleanup animasi saat unmount/rerender.
- **Lottie**: tetap **subset renderer** (shape layer `el`/`rc`, fill, keyframe transform dasar). Parser sekarang mengembalikan `unsupported: string[]` (text/image/solid/precomp/audio/camera layer, mask, matte, asset referensi, parented layer, effect, path/stroke/gradient/trim/group) dan UI menampilkan peringatan `Subset renderer: not rendered - ...`. Tidak ada klaim kompatibilitas penuh; `lottie-web`/Lottie Android tidak ditambahkan karena tidak ada alasan teknis kuat untuk Batch 2.1.

## 4. Temuan nyata saat pengujian Chromium (sudah diperbaiki)

- **`apps/web/next.config.ts`**: header `Permissions-Policy` sebelumnya `camera=(), microphone=()` sehingga `getUserMedia` selalu ditolak browser ("Permissions policy violation") di preview web. Diubah menjadi `camera=(self), microphone=(self), geolocation=()`. CSP `media-src` ditambah `data:` agar klip/foto hasil rekaman dan media terpilih bisa diputar/ditampilkan.
- **Layout kartu media**: `height` dari style komponen diterapkan juga ke kontainer kartu, sehingga kartu berikutnya menutupi tombol (klik "Capture photo" terintersep kartu Camcorder). Diperbaiki di runtime React (`height: auto` pada kartu Camera/Camcorder/Image Editor/Ball/Image Sprite) dan export (`el.style.height = "auto"`); tinggi preview tetap dipakai untuk area video/kanvas/stage.

## 5. Audit status 17 komponen Batch 2

Semua 17 komponen tetap **Live** karena fungsi inti ada, memiliki implementasi nyata, event/IR, preview + export, dan pesan kapabilitas yang jujur. Tidak ada yang dipromosikan tanpa implementasi; tidak ada yang diturunkan ke designed.

| # | Komponen | Type | Status | Catatan hardening |
| --- | --- | --- | --- | --- |
| 1 | Audio Picker | `audio-picker` | Live | File input + FileReader, fallback file chooser Android |
| 2 | Camcorder | `camcorder` | Live | Record/stop teruji di Chromium (fake device); permission Android belum device-test |
| 3 | Camera | `device-camera` | Live | Stream + capture teruji di Chromium; permission ditolak teruji; Android belum device-test |
| 4 | Image Picker | `image-picker` | Live | File input + preview |
| 5 | Metadata | `metadata` | Live | Pesan error + petunjuk audio |
| 6 | OCR | `ocr` | Live | Capability error + fallback manual; deteksi nyata tergantung browser |
| 7 | QR Code | `qr-code` | Live | Capability error + fallback manual; deteksi nyata tergantung browser |
| 8 | Sound Recorder | `sound-recorder` | Live | Record/stop teruji di Chromium; permission ditolak teruji; Android belum device-test |
| 9 | Speech Recognizer | `speech-recognizer` | Live | Error map + fallback transkrip manual; Web Speech tidak dijamin di WebView |
| 10 | Video Picker | `video-picker` | Live | File input + preview |
| 11 | Video Player | `video-player` | Live | Event `error` + pesan gagal load |
| 12 | Yandex Translate | `yandex-translate` | Live | Proxy server resmi; tanpa API key di frontend/IR/export; live call belum diuji tanpa kredensial |
| 13 | Ball | `ball` | Live | Reset, ukur stage, dedupe collide, cleanup; Play/Pause/Reset teruji |
| 14 | Canvas | `canvas` | Live | Pointer drawing, publish saat akhir gesture, pointercancel |
| 15 | Image Editor | `image-editor` | Live | Guard load/CORS, Apply, cleanup |
| 16 | Image Sprite | `image-sprite` | Live | Hardening sama dengan Ball |
| 17 | Animation Utilities | `animation-utilities` | Live | Fallback + cleanup; Play/done teruji |

## 6. Pengujian

| Pemeriksaan | Hasil |
| --- | --- |
| `pnpm --filter @ideaven/web check` | Lulus (exit 0, tanpa error TypeScript) |
| `pnpm --filter @ideaven/web test` | Lulus: 12 file, **222 tes** (sebelumnya 219; tambahan Batch 2.1 + penyesuaian fallback Speech) |
| `go test ./...` di `apps/api` | Lulus semua paket, termasuk `internal/translate` (stub Yandex v2: request/response/error/validasi), `internal/project` (Batch 2.1: manifest kondisional, isi `MainActivity.kt`, stripping `apiKey` dari model + export, `node --check` pada script export) |
| Playwright Chromium (headless, fake media device) | **21/21 lulus**: stripping `apiKey` di Project IR; preview start; camera stream 640×480 + capture foto + stream berhenti; camcorder rekam/stop; sound recorder rekam/stop; fallback Speech; OCR/QR capability + fallback; Yandex proxy mengembalikan error konfigurasi jujur + tanpa field API key + `POST /api/translate` 503 `TRANSLATION_NOT_CONFIGURED`; peringatan subset Lottie; Ball bergerak dan Reset ke `(10, 10)`; Animation Utilities; simulasi permission kamera & mikrofon ditolak menampilkan pesan jelas; tanpa page error / console error tak terduga |
| Regresi Batch 1/2 | Tes web Batch 1 + Batch 2 dan seluruh `go test ./...` lulus; Playwright Batch 2 sebelumnya 51/51 (historis) |
| Android emulator/perangkat | **Belum diuji** — tidak ada Android SDK/emulator/perangkat. Hanya verifikasi statis file hasil generate |
| Panggilan nyata Yandex API | **Belum diuji** — tidak ada `YANDEX_TRANSLATE_API_KEY`/`YANDEX_TRANSLATE_FOLDER_ID` di environment; diuji dengan stub untuk bentuk resmi |
| OCR/QR nyata di Chromium headless | API `TextDetector`/`BarcodeDetector` tidak tersedia; yang teruji adalah pesan kapabilitas + fallback manual. Unit test memakai mock untuk jalur sukses |

## 7. File utama yang berubah

- Backend: `apps/api/internal/translate/translate.go`, `translate_test.go`; `internal/config/config.go`; `internal/server/server.go`; `internal/project/secrets.go`, `handler.go`, `service.go`, `publish.go`, `package.go`, `export.go`; `internal/project/batch2_export_test.go`, `batch21_hardening_test.go`; `apps/api/.env.example`.
- Frontend: `apps/web/src/lib/project-model/batch2-helpers.ts`, `batch2-defs.tsx`, `kodular-catalog.tsx`, `batch2.test.ts`; `apps/web/src/components/runtime/batch2-runtime.tsx`, `runtime-node.tsx`; `apps/web/next.config.ts`.
- Dokumentasi: `component-coverage-matrix.md`, `dependency-catalog.md`, `gradle-compatibility-matrix.md`, `integration-report.md`, `account-and-credentials-checklist.md`, catatan pembaruan di `batch-2-implementation-report.md`, dan laporan ini.

## 8. Sisa risiko / pekerjaan lanjutan

1. Build dan uji perangkat/emulator Android untuk `MainActivity.kt` + manifest + izin runtime (wajib sebelum mengklaim APK camera/mic terverifikasi).
2. Isi `YANDEX_TRANSLATE_API_KEY` + `YANDEX_TRANSLATE_FOLDER_ID` di server, lalu uji satu panggilan nyata ke Yandex Cloud Translate v2; pastikan `API_PUBLIC_URL`/`APP_URL` di export menunjuk origin yang bisa diakses aplikasi.
3. Untuk AAB/Play Store, cek kebijakan `CAMERA`/`RECORD_AUDIO` dan `<uses-feature>`; manifest sudah dibuat kondisional.
4. Lottie tetap subset; bila kompatibilitas penuh dibutuhkan, evaluasi `lottie-web` (web/export) atau Lottie Android sebagai pekerjaan terpisah dengan alasan teknis dan lisensi yang jelas.
5. OCR/QR/Speech bergantung pada dukungan browser/WebView; fallback manual sudah ada, tetapi deteksi nyata perlu diuji di perangkat target.

Batch 2.1 selesai di sini. Batch 3 belum dimulai.
