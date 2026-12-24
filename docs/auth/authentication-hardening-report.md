# Laporan Audit dan Hardening Autentikasi IDEAVEN

Tanggal: 23 Desember 2026
Repository: `D:/projek-ideaven/ideaven-landing/ideaven-landing`
Lingkup: audit independen + hardening autentikasi yang sudah diimplementasikan (bukan implementasi ulang, bukan Batch berikutnya).

## 1. Status

**Hardening selesai untuk temuan yang diperbaiki, tetapi autentikasi BELUM dinyatakan production-ready.**

Alasan:
- Tidak ada temuan kritis/tinggi yang masih terbuka pada kode autentikasi.
- Namun aktivasi production masih membutuhkan konfigurasi dan pengujian live yang belum bisa dilakukan di lingkungan audit: credential OAuth Google/GitHub/GitLab, API key Resend dan penyelesaian DMARC, vendor SMS (bila login telepon dipakai), HTTPS/HSTS di edge, serta rate limit terdistribusi untuk deployment multi-instance.
- Pengujian provider OAuth, email, dan SMS hanya memakai mock. Tidak ada klaim bahwa provider live berhasil diuji.

Tidak ada commit, push, deploy, perubahan DNS, perubahan database produksi, atau pengiriman email/SMS nyata. Semua pengujian memakai database scratch lokal (`ideaven_test`, `ideaven_qa`) dan transport mock.

## 2. Metode Audit

- Review kode alur autentikasi backend (`apps/api/internal/auth`, `internal/session`, `internal/email`, `internal/sms`, `internal/httpx`, `internal/server`) dan migrasi `066_auth_hardening.sql`.
- Review komponen frontend autentikasi dan halaman settings/security, verify-email, verify-phone, reset-password, link-account.
- Menjalankan API QA lokal + database scratch `ideaven_qa` dan frontend Next.js dev, lalu visual QA dengan Playwright (desktop 1440x900, mobile 390x844) dan inspeksi manual screenshot.
- E2E API dengan PostgreSQL scratch dan mock HTTP transport untuk OAuth/email/SMS.
- Menjalankan seluruh suite Go dengan `TEST_DATABASE_URL` scratch, ditambah `go vet` dan pemeriksaan frontend (`check`, `test`).

## 3. Temuan Keamanan dan Perbaikan

| ID | Risiko | Temuan | Perbaikan | Bukti |
|----|--------|--------|-----------|-------|
| T1 | Tinggi | Callback OAuth tidak mengikat state/PKCE ke provider yang memulai flow. Response callback dari provider lain dapat diproses pada path provider berbeda (provider mix-up). | Cookie `oauth_provider` di-set saat authorize, dihapus di callback, dan dibandingkan constant-time dengan provider di path. | `internal/auth/handler.go`; test `TestOAuthCallbackRejectsProviderMismatch`; test harness state/PKCE diperbarui. |
| T2 | Sedang | Resend verifikasi dapat memakai `pending_email` dari token yang sudah dikonsumsi, sehingga link verifikasi baru bisa dikirim ke alamat pending lama setelah alamat itu terverifikasi. | `PeekPendingEmail` hanya membaca token aktif (`used_at IS NULL AND expires_at > now()`); ditambah `LastCreatedAt` untuk cooldown. | `internal/auth/tokens.go`; test regresi `TestResendVerificationDoesNotReuseConsumedPendingEmail`. |
| T3 | Sedang | Login/register/OAuth/link tidak mencabut cookie sesi lama sebelum menulis cookie baru (risiko session fixation jika cookie lama disuntikkan). | Helper `startSession` mencabut sesi lama dari cookie yang ada sebelum menulis cookie baru; dipakai di semua jalur penerbitan sesi. Error rotasi mengembalikan JSON 500. | `internal/auth/handler.go`; alur E2E login/OAuth/session. |
| T4 | Sedang | Sesi sliding dapat diperpanjang tanpa batas atas. | Batas absolut `absoluteSessionTTL = 30 hari` di `Authenticate`; sesi yang melewati batas dihapus. | `internal/auth/service.go`; E2E session. |
| T5 | Sedang | Tidak ada cooldown per akun untuk email verifikasi dan reset password; penyerang multi-IP dapat memicu pengiriman email berulang. | Cooldown per akun 60 detik untuk `ForgotPassword` dan `ResendVerification`; respons tetap seragam/tidak membocorkan keberadaan akun. | `internal/auth/service.go`; test integrasi yang meng-age token; E2E resend/forgot. |
| T6 | Sedang | Penambahan percobaan OTP dan konsumsi OTP dilakukan terpisah (check-then-update), berisiko race melebihi batas percobaan atau OTP dipakai dua kali. | Increment percobaan atomik bersyarat dan consume OTP atomik dengan syarat belum consumed, belum expired, `attempts < max_attempts`, serta cek `RowsAffected`. | `internal/auth/phone.go`; E2E OTP replay/attempt. |
| T7 | Rendah | Scope Facebook ditulis satu elemen `"email,public_profile"`. | Diperbaiki menjadi `[]string{"email", "public_profile"}`. | `internal/auth/service.go`; test `TestFacebookScopesAreSeparateValues`. |
| T8 | Rendah (reliability) | Handler SSE build menahan koneksi setelah event terminal sambil menunggu client disconnect. Client/test yang membaca sampai EOF saling menunggu (deadlock). | Event terminal di-flush lalu handler langsung return; heartbeat ticker dan loop drain dihapus. | `internal/extension/handler.go`, `internal/project/build_handler.go`; lihat Bagian 6. |
| T9 | Rendah (UX) | Duplikasi footer di halaman register, label "Profile" untuk display name, label ganda "New password" di reset password, label "Phone number (optional)" di halaman verifikasi, deskripsi halaman verify-email/reset salah. | Label/hint via i18n, hapus footer duplikat, perbaiki key deskripsi, tambah key `confirmNewPassword` dan `phoneNumber` (en/id). | Screenshot Bagian 4; `apps/web/src/lib/i18n/dictionaries.ts`; komponen form terkait. |

### Yang diperiksa dan tidak ditemukan masalah terbuka

- **SQL injection:** query autentikasi memakai parameter binding; nama tabel konstan. Tidak ditemukan interpolasi input user ke SQL.
- **Authorization bypass:** endpoint session/me/settings memakai sesi yang tervalidasi; build stream memeriksa autentikasi dan kepemilikan sebelum pipeline; error resource tetap 404 untuk non-pemilik.
- **Argon2id:** parameter 64 MiB, t=2, p=1, salt 16 byte, key 32 byte, perbandingan constant-time, dummy hash untuk menyamakan timing login akun tidak ada. Akun legacy hash lama tetap bisa login tanpa mengubah hash (test `TestLegacyArgon2idAccountStillLogsIn`).
- **Reset password:** token disimpan sebagai selector + HMAC verifier (raw token tidak disimpan), single-use, expiry 1 jam; reset mencabut sesi lain.
- **Verifikasi email:** token single-use, expiry 24 jam, pending email baru diterapkan setelah verifikasi; alamat lama tidak bisa login setelah perubahan terverifikasi.
- **OTP:** kode 6 digit disimpan sebagai HMAC, expiry 10 menit, maksimum 5 percobaan, consume atomik; OTP tidak tersedia bila provider SMS belum dikonfigurasi (pesan error jelas, tidak ada pengiriman nyata).
- **Token leakage/logging:** tidak ditemukan log yang memuat token, link reset/verifikasi, kode OTP, password, atau secret. Error Resend dicatat tanpa membocorkan token; respons email tetap generik.
- **CSRF/cookie:** cookie sesi HttpOnly, SameSite=Lax, Secure di production; perlindungan Origin untuk request mutasi; cookie state/PKCE/provider HttpOnly dan SameSite=Lax.
- **Migration `066_auth_hardening.sql`:** aditif saja (kolom `users.phone`, `phone_verified`, `email_verification_tokens.pending_email`, tabel `phone_verification_otps`, `oauth_pending_links`, index/unique index parsial). Tidak ada DROP/UPDATE destruktif; user, hash password, sesi, dan provider account lama tetap utuh. Berhasil diterapkan pada database scratch test/QA. Belum diuji pada salinan database berukuran produksi (lihat Bagian 7).

## 4. Visual QA

Lingkungan: API QA lokal (`127.0.0.1:8090`, DB scratch `ideaven_qa`, `RESEND_ENABLED=false`, OAuth credential dummy) dan web dev (`127.0.0.1:3000`). Semua screenshot diambil dari aplikasi yang berjalan, bukan mockup.

Pemeriksaan otomatis Playwright:
- Run utama: 18 check lulus (error alert login, validasi register desktop+mobile dan footer tunggal, forgot sukses, reset valid sukses, verifikasi email sukses, redirect dashboard setelah login, verify-phone menampilkan error SMS belum dikonfigurasi, settings security desktop+mobile, link-account wrong password + sukses).
- Run lanjutan: 2 check lulus (empty state connected accounts, tombol Connect provider tampil saat dikonfigurasi).
- Screenshot state dinamis diambil setelah alert/state selesai dan halaman di-scroll ke atas agar sticky header tidak menutupi form pada full-page capture.

Perbaikan UI dari visual QA:
- Register: hapus paragraf "Already have an account?" ganda; label display name dan hint validasi benar via i18n.
- Reset password: field kedua berlabel "Confirm new password"; hint dan deskripsi benar.
- Verify email: deskripsi sesuai konteks verifikasi.
- Verify phone: label "Phone number" (bukan "optional") pada halaman verifikasi; error provider SMS belum dikonfigurasi tampil sebagai alert.
- Settings security: empty state connected accounts dan tombol Connect tampil benar; layout desktop/mobile konsisten dengan kartu, chip status, dan tipografi IDEAVEN.

Catatan: indikator bulat "N" di sudut kiri bawah screenshot adalah Next.js dev indicator, bukan bagian UI aplikasi. Screenshot diambil dalam locale Inggris.

### Daftar Screenshot

| Layar/State | Desktop | Mobile |
|-------------|---------|--------|
| Login | [login-desktop.png](screenshots/login-desktop.png) | [login-mobile.png](screenshots/login-mobile.png) |
| Login error | [login-error-desktop.png](screenshots/login-error-desktop.png) | - |
| Register | [register-desktop.png](screenshots/register-desktop.png) | [register-mobile.png](screenshots/register-mobile.png) |
| Register validasi | [register-errors-desktop.png](screenshots/register-errors-desktop.png) | [register-errors-mobile.png](screenshots/register-errors-mobile.png) |
| Forgot password | [forgot-desktop.png](screenshots/forgot-desktop.png) | - |
| Forgot sukses | [forgot-success-desktop.png](screenshots/forgot-success-desktop.png) | - |
| Reset tidak valid | [reset-invalid-desktop.png](screenshots/reset-invalid-desktop.png) | - |
| Reset valid | [reset-valid-desktop.png](screenshots/reset-valid-desktop.png) | - |
| Reset sukses | [reset-success-desktop.png](screenshots/reset-success-desktop.png) | - |
| Verify email tidak valid | [verify-email-invalid-desktop.png](screenshots/verify-email-invalid-desktop.png) | [verify-email-invalid-mobile.png](screenshots/verify-email-invalid-mobile.png) |
| Verify email sukses | [verify-email-success-desktop.png](screenshots/verify-email-success-desktop.png) | - |
| Verify phone guest | - | [verify-phone-guest-mobile.png](screenshots/verify-phone-guest-mobile.png) |
| Verify phone terautentikasi | [verify-phone-authenticated-desktop.png](screenshots/verify-phone-authenticated-desktop.png) | - |
| Verify phone SMS belum dikonfigurasi | [verify-phone-unconfigured-desktop.png](screenshots/verify-phone-unconfigured-desktop.png) | - |
| Link account tidak valid | [link-account-invalid-desktop.png](screenshots/link-account-invalid-desktop.png) | - |
| Link account error password | [link-account-error-desktop.png](screenshots/link-account-error-desktop.png) | - |
| Link account sukses | [link-account-success-desktop.png](screenshots/link-account-success-desktop.png) | - |
| Settings security | [settings-security-desktop.png](screenshots/settings-security-desktop.png) | [settings-security-mobile.png](screenshots/settings-security-mobile.png) |
| Settings security empty providers | [settings-security-empty-providers-desktop.png](screenshots/settings-security-empty-providers-desktop.png) | - |

## 5. Hasil E2E (Provider Mock)

File: `apps/api/internal/auth/e2e_hardening_test.go` (package `auth_test`), memakai PostgreSQL scratch + mock HTTP transport.

Cakupan yang lulus:
- Login username, email, dan phone (setelah verifikasi OTP).
- OAuth Google, GitHub, GitLab: authorize URL + state + PKCE S256, callback validasi state/code/verifier, token exchange dengan client secret, fetch profil provider, pembuatan sesi.
- Mock token endpoint memvalidasi PKCE S256, `code`, `client_secret`, dan bearer token profil; email dan SMS ditangkap di memori.
- Verifikasi email + resend (termasuk cooldown).
- Verifikasi OTP: kirim, verifikasi, replay ditolak, batas percobaan.
- Forgot/reset password: token single-use, password baru, sesi lama dicabut.
- Account linking: provider dengan email terverifikasi yang sama memerlukan bukti kepemilikan (password/sesi), lalu link tersimpan.
- Session persistence (`/api/auth/me` dengan cookie), logout mencabut sesi, dan sesi tidak bisa dipakai setelah logout.

Hasil:
- `TestE2EAuthCoreFlows` PASS.
- `TestE2EOAuthProvidersMocked` PASS.
- Kedua test juga termasuk dalam `go test ./internal/auth/...` yang PASS pada suite penuh.

**Batasan:** tidak ada credential provider live, sehingga tidak ada pengujian Google/GitHub/GitLab, Resend, atau SMS nyata. Semua adalah pengujian mock/transport palsu.

## 6. Investigasi `go test ./...` Menggantung dan Hasil Go Test

### Akar masalah `internal/extension`

Penyebab bukan database, timeout, atau goroutine cleanup pada test. Test membaca body SSE sampai EOF, sedangkan handler lama setelah mengirim event terminal tetap masuk loop heartbeat (`select` pada context selesai dan ticker `ping`) sampai client disconnect. Akibatnya:
- Test menunggu server menutup stream (EOF).
- Server menunggu client memutus koneksi.
- Terjadi deadlock; `go test` menggantung sampai timeout.

Request context test baru selesai setelah body dibaca, sehingga goroutine heartbeat juga tidak pernah selesai.

Perbaikan: handler `internal/extension/handler.go` sekarang hanya streaming selama build, mengirim/flush event terminal, lalu langsung return (menutup response). Heartbeat ticker dan loop drain dihapus.

### Temuan tambahan saat suite penuh

Setelah `internal/extension` lulus, suite penuh menemukan masalah identik di `internal/project/build_handler.go` (`internal/project` timeout 300 dtk). Handler yang sama juga menahan koneksi setelah event terminal. Handler diperbaiki dengan pola yang sama.

Saat timeout pertama, test `TestBuildStreamAddBuildFailureIsReported` meninggalkan trigger PostgreSQL `ideaven_test_fail_build_insert_trg` di database scratch `ideaven_test`; trigger dibersihkan dari DB scratch, lalu test lulus. Tidak ada perubahan pada database non-scratch.

### Hasil

- `go vet ./...` — PASS.
- `go test -count=1 -p 1 -timeout=300s ./...` dengan `TEST_DATABASE_URL` ke `ideaven_test` — **PASS (exit 0, semua package)**.
  - `internal/auth`: 47.6 dtk, PASS.
  - `internal/extension`: 15.6 dtk, PASS (sebelumnya menggantung).
  - `internal/project`: 43.8 dtk, PASS.
  - Package lain yang memiliki test (ai, asset, build, clouddb, community, config, credits, database, email, extsrc, handler, middleware, translate, waitlist): semuanya PASS.
  - `-p 1` dipakai karena package test berbagi satu database scratch; tanpa itu package dapat saling truncate.
- `go test ./internal/extension/...` — PASS.
- `pnpm --filter @ideaven/web check` (`tsc --noEmit`) — PASS.
- `pnpm --filter @ideaven/web test` — 13 file, 226 test PASS.
- `next build` tidak dijalankan ulang saat dev server QA aktif untuk menghindari `.next` tertimpa/rusak; build sebelumnya lulus sebelum perubahan UI terakhir. Jalankan build di CI/sebelum deploy.

## 7. Temuan Belum Terselesaikan / Risiko Tersisa

Tidak ada temuan kritis/tinggi terbuka pada kode yang diaudit. Risiko dan batasan berikut belum ditutup:

1. **Rate limit login hanya per-IP dan in-memory per instance.** Belum ada lockout/throttle per akun dan belum ada store terdistribusi (Redis). Pada deployment multi-instance atau serangan banyak IP, brute-force per akun belum dibatasi global. Rekomendasi: gunakan rate limit terdistribusi/WAF di edge atau tambah limiter bersama sebelum production.
2. **Rate limit OTP/email juga in-memory.** Cooldown email 60 detik mengurangi flood per akun, tetapi race dua request kirim OTP/email bersamaan masih bisa meloloskan dua pengiriman. Tidak ada CAPTCHA.
3. **Rate limit register/login di QA memblokir run visual berulang** (5 register/menit, 10 login/menit per IP). Ini perilaku yang diharapkan, bukan bug; untuk pengujian berulang perlu restart API atau gunakan IP/limiter test.
4. **Cookie `oauth_intent`/`oauth_provider` tidak ditandatangani** (hanya HttpOnly/SameSite). Perlindungan bergantung pada isolasi origin/subdomain; subdomain yang disusupi dapat melakukan cookie tossing. Risiko rendah, mitigasi: jangan tempatkan app di subdomain tak tepercaya / gunakan cookie ber-prefix `__Host-`.
5. **Teks komponen keamanan baru sebagian masih hardcoded bahasa Inggris** (misalnya Connected accounts dan beberapa pesan error/status). Shell dan form utama sudah memakai i18n en/id; terjemahan penuh komponen baru belum diverifikasi.
6. **Live provider belum diuji:** OAuth Google/GitHub/GitLab, Resend (termasuk penanganan error nyata dan DMARC), dan SMS vendor memerlukan credential serta pengujian staging/live. Adaptor SMS belum dipilih/dikonfigurasi.
7. **Migrasi 066 pada salinan DB produksi belum diuji.** Migrasi aditif dan lulus di DB scratch; sebelum production perlu backup dan uji durasi/lock pada salinan data nyata.
8. **Visual QA terbatas di Chromium/Playwright lokal** (desktop 1440 dan mobile 390); belum diuji perangkat mobile nyata, Safari/Firefox, dark theme, atau email client nyata. Screenshot `login-desktop-dark` sengaja tidak dipakai karena tema gelap tidak terverifikasi pada sesi tersebut.
9. **`next build` final belum dijalankan** setelah perubahan UI terakhir (typecheck dan unit test lulus).

## 8. Persiapan Sebelum Production Activation

Checklist yang harus selesai sebelum mengaktifkan autentikasi di production:

1. **Konfigurasi backend**
   - `SESSION_SECRET`: 32 byte acak (minimal 64 karakter hex); jangan pakai nilai dev/QA. Rotasi secret akan mencabut sesi/token yang bergantung padanya.
   - `DATABASE_URL` production, `API_ENV=production` sehingga cookie memakai `Secure`; pastikan HTTPS aktif di edge.
   - Set `APP_URL`, `ALLOWED_ORIGINS`, dan basis redirect OAuth ke domain production.
   - Aktifkan HSTS di reverse proxy/edge dan pastikan `X-Forwarded-Proto` benar.
2. **Backup dan migrasi**
   - Backup database production, lalu uji `066_auth_hardening.sql` pada salinan database.
   - Jalankan migrasi sebelum traffic diarahkan; verifikasi akun legacy Argon2id masih bisa login.
3. **OAuth live**
   - Isi client ID/secret Google, GitHub, GitLab production.
   - Daftarkan redirect URI production yang persis sama dengan konfigurasi aplikasi.
   - Lakukan smoke test login dan account linking dengan akun uji nyata di staging.
4. **Email/Resend**
   - Isi `RESEND_API_KEY`, alamat pengirim terverifikasi, `RESEND_ENABLED=true`; verifikasi domain (SPF/DKIM) dan selesaikan DMARC (sebelumnya berstatus `not_started`).
   - Uji pengiriman verifikasi, resend, reset password, dan penanganan error provider.
5. **SMS/telepon**
   - Pilih vendor SMS, implementasikan/konfigurasikan adapter, lalu uji OTP dan replay di staging. Bila belum siap, biarkan phone login nonaktif dengan pesan jelas (seperti saat ini).
6. **Rate limit dan keamanan runtime**
   - Siapkan rate limit terdistribusi/WAF untuk login, register, forgot/reset, resend, OTP, dan OAuth callback.
   - Tetapkan pemantauan log/alert untuk kegagalan Resend, lonjakan 429, dan percobaan brute-force.
7. **Verifikasi rilis**
   - Jalankan `go vet ./...`, `go test -count=1 -p 1 ./...` dengan DB test, `pnpm --filter @ideaven/web check`, `pnpm --filter @ideaven/web test`, dan `next build` di CI.
   - Jalankan ulang E2E mock dan live smoke test OAuth/email (tanpa mengirim email/SMS ke pengguna nyata tanpa persetujuan).
8. **Keputusan production-ready**
   - Setelah semua item di atas selesai dan terverifikasi, autentikasi dapat dinyatakan production-ready. Sampai saat itu statusnya **belum production-ready**.

## 9. Ringkasan Perubahan Kode Utama

- Backend: `internal/auth/handler.go`, `service.go`, `tokens.go`, `phone.go`, `integration_test.go`, `hardening_test.go`, `e2e_hardening_test.go`; `internal/extension/handler.go`; `internal/project/build_handler.go`.
- Frontend: `apps/web/src/components/auth/register-form.tsx`, `reset-password-form.tsx`, `verify-phone-form.tsx`, `apps/web/src/lib/i18n/dictionaries.ts`, `apps/web/src/app/verify-email/page.tsx`, `apps/web/src/app/reset-password/page.tsx`.
- Dokumentasi: `docs/auth/authentication-hardening-report.md` dan `docs/auth/screenshots/*.png`.
