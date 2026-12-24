# Batch 1.1 — App Engine Hardening Report

Tanggal: 2026-12-21. Scope: hardening Batch 1 (Blockly events, verifikasi designer, izin Android export, audit 42 komponen, regression test). Tidak memulai Batch 2, tidak mengubah schema Project IR, tidak menambah dependency npm/Gradle, tidak commit/push/deploy, tidak mengubah database production. Seluruh fitur IDEAVEN yang sudah berjalan dipertahankan.

## 1. Perubahan

### Blockly Events (`ideaven_on_event`, `onEvent`, `setProperty`)
- Blok event visual generik baru `ideaven_on_event` dengan field `COMPONENT` dan `EVENT`, tersedia di toolbox Events. Opsi event berasal dari allowlist `IDEAVEN_EVENT_OPTIONS` (16 event: `initialize`, `click`, `change`, `enter`, `itemClick`, `timer`, `location`, `shake`, `touch`, `refresh`, `close`, `tabChange`, `pageChange`, `toggle`, `load`, `done`).
- Adapter `blockly-adapter.ts` memetakan `ideaven_on_event` dua arah dan tidak lagi mengarahkan event tak dikenal ke `on_start`. Event kustom (mis. `action-pressed-jump`) tetap dipertahankan. Blok lama `on_start`, `on_click`, `on_key` tetap didukung untuk kompatibilitas workspace lama.
- Bridge runtime menambah op `onEvent` (allowlist `APP_EVENTS`) dan blok generik `ideaven_set_text` kini memakai bentuk properti generik (`COMPONENT`, `PROPERTY`, `VALUE`); workspace lama dengan field `TEXT` tetap dapat dimuat. Bridge menambah op `setProperty` dengan validasi; parent mengirim event runtime lewat `ideaven:runtime-event` ke handler Blockly.
- Go `service.go` memahami `ideaven_on_event` (termasuk `initialize` yang mengosongkan komponen); `impl.ts` menerima blok tersebut saat validasi.

### Sinkronisasi Blockly ↔ Project IR ↔ Runtime
- Ditambahkan `apps/web/src/lib/project-model/adapters/blockly-workspace-format.ts`: mengonversi format flat map adapter ↔ serialisasi native Blockly (`{blocks:{languageVersion:0, blocks:[...]}, variables}`).
- Event block diperlakukan sebagai hat block: body handler berada di input statement `DO` pada Blockly native dan di `next` chain pada format flat adapter.
- Menemukan dan memperbaiki dua bug integrasi nyata di browser:
  1. Autosave mengirim revisi lama sehingga server menolak dengan 409; sekarang `builder.tsx` melacak `revisionRef`, mengirim revisi terbaru, dan memakai `revision` dari respons simpan/migrasi. Respons Go `UpdateModel` dan `MigrateWorkspace` menyertakan `revision`.
  2. Workspace Blockly gagal dipulihkan dari JSON native (`MissingConnection: ... missing a next connection`) sehingga handler yang punya body tertimpa kosong saat autosave; diperbaiki oleh format bridge dan diverifikasi round-trip. Kegagalan restore kini dicatat lewat `console.warn`, bukan diabaikan tanpa jejak.

### Android Export
- `apps/api/internal/project/export.go` menambahkan `<uses-permission android:name="android.permission.INTERNET" />` pada manifest Android dengan komentar alasan.
- Alasan: runtime aplikasi berjalan di WebView dan komponen live seperti Web Viewer, gambar/media remote, serta resource HTTP(S) membutuhkan akses jaringan. `INTERNET` adalah izin normal (tanpa runtime prompt) dan tidak mengubah dependency atau build tool.
- Tidak ada izin lain yang ditambahkan.

### Audit Komponen Batch 1
- 42 komponen Batch 1 diverifikasi konsisten antara registry, katalog, kategori, properti, event, runtime designer/preview, dan runtime export: UI 14, Layout 13, Dynamic Components 6, Utilities 9 web-capable.
- Utilities tetap 15 baris: 9 live + 6 `designed` (`animation-utilities`, baris legacy `audio`, `package-utilities`, `screenshot`, `shell`, `wallpaper`). Enam baris tersebut tetap nonaktif dan tidak diberi implementasi/native activation palsu.
- Test audit baru di `batch1.test.ts` memastikan status live/designed dan jumlah baris Utilities konsisten.
- 135 komponen catalog-only Batch 2–7 tidak disentuh.

### File yang diubah / dibuat
Baru:
- `apps/web/src/lib/project-model/adapters/blockly-events.test.ts`
- `apps/web/src/lib/project-model/adapters/blockly-workspace-format.ts`
- `apps/web/src/lib/project-model/adapters/blockly-workspace-format.test.ts`
- `apps/api/internal/project/blockly_events_test.go`
- `docs/app-engine/batch-1.1-hardening-report.md`

Diubah:
- `apps/web/src/lib/project-model/adapters/blockly-adapter.ts`
- `apps/web/src/lib/project-model/adapters/impl.ts`
- `apps/web/src/lib/blockly/ideaven-blocks.ts`
- `apps/web/src/lib/blockly/runtime-bridge.ts`
- `apps/web/src/lib/blockly/blockly-preview.ts`
- `apps/web/src/components/blockly/blockly-mode.tsx`
- `apps/web/src/components/blockly/blockly-workspace.tsx`
- `apps/web/src/app/builder/[id]/builder/blockly-builder-mode.tsx`
- `apps/web/src/app/builder/[id]/builder/builder.tsx`
- `apps/web/src/app/builder/[id]/builder/builder-context.tsx`
- `apps/web/src/lib/api.ts`
- `apps/web/src/lib/project-model/batch1.test.ts`
- `apps/api/internal/project/service.go`
- `apps/api/internal/project/handler.go`
- `apps/api/internal/project/export.go`
- `docs/app-engine/component-coverage-matrix.md`
- `docs/app-engine/integration-report.md`
- `docs/app-engine/dependency-catalog.md`
- `docs/app-engine/batch-1-implementation-report.md`

## 2. Hasil verifikasi

### Build / typecheck / unit test
- `pnpm --filter @ideaven/web check` (`tsc --noEmit`) — **lulus** (exit 0).
- `pnpm --filter @ideaven/web test` — **lulus, 11 file / 200 test** (sebelumnya 9 file / 188 test). Test baru: `blockly-events.test.ts` (7), `blockly-workspace-format.test.ts` (4), tambahan audit Utilities di `batch1.test.ts` (total 12); `blockly-roundtrip.test.ts` (14) tetap lulus.
- `cd apps/api && go test ./...` — **lulus untuk semua package yang memiliki test** (16 package ok, termasuk `internal/project`); package tanpa test file dilaporkan `[no test files]`.
- Test Go terfokus (`-run 'TestConvertBlocklyOnEvent|TestWriteAndroidProject|TestBatch1' -v`) — **9 test lulus**: `TestWriteAndroidProject_AssetInclusion`, `TestBatch1TypesAreBuiltinForExport`, `TestBatch1StandaloneHTMLIncludesRuntimeAndProps`, `TestConvertBlocklyOnEventPreservesEvent`, `TestConvertBlocklyOnEventScreenEventHasNoComponent`, `TestWriteAndroidProjectDeclaresInternetPermission`, `TestWriteAndroidProject`, `TestWriteAndroidProjectAAB`, `TestWriteAndroidProjectDeterministic`.

### Verifikasi browser (Chromium headless via Playwright, dev server lokal)
Skrip verifikasi sementara menjalankan **28/28 pemeriksaan lulus** pada builder nyata (`http://localhost:3000`, login admin):
- Menambah 4 komponen Batch 1 dari palet (Dynamic Button, Dynamic Label, Tab Layout, Circular Progress) dan tampil di canvas designer.
- Memilih komponen, inspector menampilkan properti; edit teks Dynamic Label (`Hello from inspector 1.1`) dan angka Circular Progress (`80`) langsung berubah di canvas dan tersimpan ke Project IR.
- Inspector Events menampilkan `Tab changed`; tombol `+ Blocks` membuat handler `tabChange` dengan `componentId` Tab Layout di IR dan membuka workspace Blockly dengan blok `when <component> Tab changed` (bukan fallback `App starts`).
- Handler dengan body `set-property` (`text` Dynamic Label) tersimpan via API, dimuat ulang: Blockly menampilkan blok `set property` dan menghasilkan kode `Ideaven.onEvent(... Ideaven.setProperty(...))`; autosave tidak lagi menimpa body handler.
- Preview berjalan (`RUNNING`): Dynamic Label, Tab Layout (3 tab role), progressbar 80%, Dynamic Button tampil; klik tab kedua menjalankan handler `tabChange` dan teks label berubah menjadi `Tab event ran`.
- Animation Utilities (designed) tetap disabled di palet dan klik paksa tidak menambah komponen ke IR.
- Tidak ada error page/console tak terduga (hanya noise 401 resource yang sudah ada sebelumnya).
- Screenshot hasil verifikasi (`batch11-blockly.png`, `batch11-preview.png`) sudah diperiksa secara visual: blok event + set property tampil benar; preview merender komponen Batch 1 dan teks hasil handler.

### Android export
- Test unit Go untuk export Android dan manifest lulus (termasuk `TestWriteAndroidProjectDeclaresInternetPermission` dan `TestWriteAndroidProject`).
- **Tidak ada pengujian emulator/perangkat Android**: `adb` tidak tersedia dan tidak ada Android SDK/emulator di environment ini. Yang diverifikasi hanya kode export, isi manifest, test Go, dan perilaku runtime di Chromium — bukan APK yang di-build/di-install, bukan perilaku jaringan WebView di perangkat.

## 3. Test yang gagal
- Tidak ada test yang gagal pada putaran akhir.
- Selama pengerjaan, verifikasi browser awal menemukan dua kegagalan nyata (autosave 409 dan restore Blockly gagal karena format flat vs native/`DO` input); keduanya sudah diperbaiki dan diverifikasi ulang sampai 28/28 lulus.

## 4. Pekerjaan yang masih tertunda
1. **6 baris Utilities tetap `designed`**: `animation-utilities`, `audio` (legacy; gunakan `audio-utilities`), `package-utilities`, `screenshot`, `shell`, `wallpaper`. Butuh API native/dependency/review keamanan; sengaja tidak diaktifkan.
2. **135 komponen catalog-only** Batch 2–7 belum diimplementasikan (sesuai batas scope). Batch 2 belum dimulai.
3. **Verifikasi perangkat Android**: build APK, install, dan uji akses jaringan WebView (Web Viewer, gambar/media remote) belum dilakukan karena tidak ada emulator/perangkat/SDK. Perlu dilakukan di lingkungan dengan Android SDK/device.
4. **Catatan visual pre-existing**: pada frame preview ponsel, komponen pertama di root dapat berada di area notch/status bar sehingga tampak terpotong; ini perilaku chrome preview yang sudah ada dan tidak diubah pada Batch 1.1.
5. Verifikasi browser hanya di Chromium desktop headless; belum diuji lintas browser atau perangkat mobile nyata.
