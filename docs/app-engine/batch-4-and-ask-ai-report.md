# IDEAVEN — Batch 4 and Ask to AI Report

Tanggal: 2026-12-24

## 1. Checkpoint Batch 3

Commit: `8eb9b20` on `wip/ideaven-checkpoint`.
Push: berhasil ke `origin/wip/ideaven-checkpoint` tanpa force push.

## 2. Ask to AI draggable

Perubahan:
- `ask-ai-fab.tsx` ditulis ulang dengan drag berbasis pointer events.
- Mendukung mouse, touch, dan pointer.
- Klik biasa tetap membuka panel; drag tidak memicu click.
- Posisi disimpan di localStorage dengan key terisolasi per user ID.
- Posisi di-clamp ke viewport; di-update saat resize/orientasi.
- Reset posisi via tombol "Reset Ask to AI position" dan tombol Home.
- Keyboard accessibility: panah memindahkan, Shift+panah langkah besar, Home/r mereset.
- Scratch studio tetap non-draggable agar layout header tidak rusak.
- CSS: `.ask-ai-fab--dragging`, `.ask-ai-reset`.

Backend preferences: belum tersedia, jadi penyimpanan lokal dipakai.

## 3. Batch 4 pre-audit

Kategori dengan komponen belum live:
- Social: 10 (0 live)
- Storage: 8 (2 live: file, tinydb)
- Utilities: 15 (sebagian live)
- Google: 14 (0 live, membutuhkan kredensial Firebase/Google)
- Monetization: 37 (0 live, membutuhkan Play Console/SDK)
- LEGO: 15 (0 live, membutuhkan hardware)
- Extension: 1 (0 live)

Rekomendasi urutan:
1. Social web-capable (sharing, texting via intent, contact/email picker bila API tersedia).
2. Storage web-capable (TinyWebDB, SQLite browser, Supabase/Cloudinary dengan kredensial).
3. Utilities web-capable (audio, image, crypto, battery, device bila API tersedia).
4. Google setelah kredensial Firebase/Google tersedia.
5. Monetization setelah Play Console/SDK.
6. LEGO setelah hardware tersedia.
7. Extension setelah format extension jelas.

Tidak ada implementasi Batch 4 pada checkpoint ini karena banyak komponen membutuhkan kredensial/hardware yang belum tersedia.

## 4. Pengujian baru

- Web tests tetap 14 file, 230 test lulus.
- Go project tests lulus.

## 5. Hasil regression

- Web typecheck: lulus.
- Web tests: 230 lulus.
- Web build: lulus.
- Go build: lulus.
- Go project tests: lulus.
- Playwright: tidak ada konfigurasi di repo.

## 6. Risiko

- Drag button dapat menutupi kontrol penting bila pengguna menaruhnya sembarangan; mitigasi clamp dan reset.
- Storage lokal tidak tersinkron antar perangkat.
- Batch 4 masih blocked oleh kredensial/hardware.
