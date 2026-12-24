# App Engine — Batch 3.1 Hardening Report

Tanggal: 2026-12-24

## Bug yang ditemukan dan diperbaiki

- Duplikasi definisi `activity-starter` (registry designed entry + live entry) dihapus.
- `Batch3RuntimeNode` tidak mendukung `styles`/`childNodes`; diperbaiki.
- Dispatch `Batch3RuntimeNode` dan `renderBatch3Design` ditambahkan kembali setelah perubahan runtime.
- `renderBatch3Node` ditambahkan di export runtime.

## Pengujian baru

- `apps/web/src/lib/project-model/batch3.test.ts` (4 test, semua lulus).
- `apps/api/internal/project/batch3_export_test.go` (2 test, semua lulus).

## Hasil pengujian

- Web typecheck: lulus.
- Web tests: 14 file, 230 test lulus.
- Web build: lulus.
- Go build: lulus.
- Go tests project: lulus.

## Komponen siap digunakan

28 komponen Batch 3 live (web-first, dengan pesan error jujur bila API tidak tersedia).

## Komponen yang masih memerlukan hardware/SDK

- `bluetooth-server`, `ftp`, `wifi`.
- 15 komponen LEGO MINDSTORMS.

## Risiko yang masih tersisa

- Dukungan sensor bergantung pada browser/WebView.
- Maps belum memakai provider peta komersial.
- Komponen blocked tetap perlu keputusan produk.
