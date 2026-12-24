# App Engine — Batch 3 Implementation Report (Maps, Sensors, Connectivity)

Tanggal: 2026-12-24
Status: **sebagian selesai (web-first).** 28 komponen baru diubah dari catalog-only menjadi live. LEGO MINDSTORMS dan 3 komponen connectivity tetap catalog-only/blocked karena membutuhkan hardware atau SDK.

## Inventaris awal Batch 3

- Maps: 8 komponen (`map`, `marker`, `map-circle`, `rectangle`, `polygon`, `line-string`, `feature-collection`, `map-navigation`).
- Sensors: 14 komponen (`barcode-scanner`, `biometric-prompt`, `gravity-sensor`, `gyroscope-sensor`, `hygrometer`, `light-sensor`, `magnetic-field-sensor`, `near-field`, `orientation-sensor`, `pedometer`, `pressure-sensor`, `proximity-sensor`, `sound-sensor`, `temperature-sensor`).
- Connectivity: 6 komponen live baru (`activity-starter`, `arduino`, `bluetooth-admin`, `download`, `network`, `supabase-auth`). 3 komponen tetap blocked (`bluetooth-server`, `ftp`, `wifi`).
- LEGO MINDSTORMS: 15 komponen tetap blocked (membutuhkan hardware/protokol LEGO).

Total live baru Batch 3: **28**.

## Komponen yang berhasil diimplementasikan

Semua 28 komponen memiliki definisi registry, field properti/style, preview designer, runtime web, export HTML/Android WebView, dan persistensi Project IR. Implementasi memakai browser API yang tersedia dan pesan error yang jujur bila API tidak tersedia. Tidak ada secret yang disimpan di IR atau export.

## Komponen yang masih tertunda

- `bluetooth-server`, `ftp`, `wifi` (connectivity) — tidak ada API web yang setara; tetap catalog-only.
- Seluruh 15 komponen LEGO MINDSTORMS — membutuhkan hardware/SDK LEGO; tetap catalog-only dengan alasan blocker.

## Perubahan arsitektur/dependency

- Tidak ada dependency npm atau Gradle baru.
- Ditambahkan modul `batch3-defs.tsx`, `batch3-helpers.ts`, `batch3-runtime.tsx`, `batch3-design.tsx`.
- `registry.tsx`, `kodular-catalog.tsx`, `runtime-node.tsx`, `renderer.tsx`, dan `export.go` diperbarui untuk menyertakan 28 tipe Batch 3.

## Hasil pengujian

- `pnpm --filter @ideaven/web check`: lulus.
- `pnpm --filter @ideaven/web test`: 13 file, 226 test lulus.
- `pnpm --filter @ideaven/web build`: lulus.
- `go build ./...` di `apps/api`: lulus.
- `go test ./internal/project/...`: lulus.
- `go test -short ./internal/config/... ./internal/auth/... ./internal/server/...`: lulus.
- Android emulator/hardware: tidak tersedia; hanya export JS syntax dan manifest yang diverifikasi secara statis.

## Hardware/API/kredensial yang masih dibutuhkan

- LEGO EV3/NXT hardware + protokol Bluetooth.
- Supabase project URL dan publishable key untuk uji nyata `supabase-auth`.
- Perangkat dengan sensor tertentu (NFC, ambient light, magnetometer, WebAuthn) untuk uji nyata.

## Risiko sebelum peluncuran

- Banyak sensor bergantung pada dukungan browser/WebView yang berbeda.
- Implementasi maps bersifat web-first dan belum memakai provider peta komersial.
- Komponen blocked tetap perlu keputusan produk sebelum Batch 4.
