# Laporan Release Readiness Autentikasi IDEAVEN

Tanggal: 23 Desember 2026
Repository: `D:/projek-ideaven/ideaven-landing/ideaven-landing`
Lingkup: final build/test, rehearsal migration, distributed rate limiting, regression security, dan checklist kesiapan staging.

## 1. Ringkasan dan Rekomendasi

**Rekomendasi: autentikasi BOLEH masuk staging sebagai kandidat rilis, dengan syarat konfigurasi staging dilengkapi dan diverifikasi. Autentikasi BELUM boleh dianggap production-ready.**

Alasan:
- Next.js production build lulus, typecheck lulus, 226 web test lulus, `go vet` lulus, dan seluruh Go test lulus.
- Migration rehearsal dari skema pra-066 ke skema terbaru lulus; akun lama, hash Argon2id, OAuth identity, session, dan token verifikasi lama tetap utuh.
- Rate limiter autentikasi sekarang memakai PostgreSQL dan sudah diuji lintas dua instance simulasi; tidak lagi bergantung pada memori per proses.
- Tidak ada temuan kritis/tinggi terbuka pada kode autentikasi.
- Staging masih membutuhkan environment variable yang saat ini belum ada di lingkungan lokal, HTTPS/HSTS di edge, verifikasi live OAuth/Resend, dan keputusan vendor SMS. DMARC juga masih `not_started` dan DNS tidak diubah.

## 2. Final Build dan Testing

| Pemeriksaan | Perintah | Hasil |
|-------------|----------|-------|
| Web typecheck | `pnpm --filter @ideaven/web check` | PASS |
| Web tests | `pnpm --filter @ideaven/web test` | PASS — 13 file, 226 test |
| Web production build | `pnpm --filter @ideaven/web build` | PASS — exit 0, seluruh route termasuk `/login`, `/register`, `/reset-password`, `/verify-email`, `/verify-phone`, `/link-account`, `/settings/security` berhasil dirender |
| Go vet | `go vet ./...` | PASS |
| Go tests | `go test -count=1 -p 1 -timeout=300s ./...` dengan `TEST_DATABASE_URL` ke `ideaven_test` | PASS — exit 0, semua package |

Hasil Go test terakhir (setelah perbaikan config CORS):

- `internal/auth` 47.697s PASS
- `internal/extension` 15.522s PASS
- `internal/project` 43.373s PASS
- `internal/config` 1.171s PASS
- `internal/database` 1.827s PASS
- `internal/middleware` 0.508s PASS
- `internal/server` 2.044s PASS
- Package lain yang memiliki test (ai, asset, build, clouddb, community, credits, email, extsrc, handler, translate, waitlist) semuanya PASS.

Tidak ada error baru setelah perbaikan UI sebelumnya. Build dijalankan saat dev server QA sudah berhenti, sehingga `.next` tidak tertimpa proses dev.

## 3. Database Migration Rehearsal

### Audit migration dan runner

- File migration saat ini: `001`–`023`, `056`–`066`, ditambah migration baru `067_distributed_rate_limits.sql` dari batch ini.
- Terdapat nomor yang terlewat: **`024`–`055` tidak ada**. Pemeriksaan riwayat git yang tersedia tidak menemukan file migration yang terhapus; gap ini sudah ada sebelumnya. Runner tidak membutuhkan nomor kontinu karena:
  - `schema_migrations` menyimpan ID berupa nama file (contoh `066_auth_hardening.sql`).
  - File diurutkan secara leksikal; semua prefix tiga digit sehingga urutan leksikal sama dengan urutan numerik.
  - Runner hanya menerapkan ID yang belum tercatat dan melewati ID yang sudah ada.
- Ditambahkan test `TestMigrationNumbering` untuk memastikan prefix tiga digit, unik, dan menaik pada migration yang ada; gap historis tetap diperbolehkan.
- Mekanisme runner (`internal/database/database.go`):
  - Advisory lock PostgreSQL (`pg_advisory_lock(727417)`) mencegah beberapa instance menerapkan migration bersamaan.
  - Setiap migration berjalan di dalam satu transaksi bersama pencatatan `schema_migrations`; gagal berarti rollback untuk migration itu.
  - `cmd/migrate` memakai runner yang sama dan tidak menjalankan server HTTP.
- `066_auth_hardening.sql` bersifat aditif: kolom `users.phone`, `users.phone_verified`, `email_verification_tokens.pending_email`, unique partial index `users_phone_key`, dan tabel `phone_verification_otps` serta `oauth_pending_links`. Tidak ada `DROP`, `DELETE`, atau perubahan destruktif.
- Migration baru `067_distributed_rate_limits.sql` juga aditif: tabel `rate_limit_buckets` dan index `expires_at`.

### Hasil rehearsal nyata

Test otomatis: `TestMigration066Rehearsal` di `apps/api/internal/database/migration_rehearsal_test.go` — **PASS (3.45s)**.

Prosedur yang benar-benar dijalankan pada database terisolasi `ideaven_test_rehearsal`:
1. Reset schema database rehearsal (nama database dijaga harus mengandung `test`/`rehearsal`; database lain ditolak).
2. Terapkan migration lama `001`–`065` langsung dari file embedded, meniru database pra-hardening.
3. Seed data lama:
   - user `legacy@example.com` dengan hash password Argon2id asli;
   - OAuth identity Google di `provider_accounts` beserta access token lama;
   - session aktif di `sessions`;
   - token verifikasi email lama di `email_verification_tokens`.
4. Jalankan runner asli `database.Migrate` untuk upgrade. Log menunjukkan `066_auth_hardening.sql` dan `067_distributed_rate_limits.sql` diterapkan.
5. Verifikasi setelah upgrade:
   - email, username, display name, status verifikasi user lama tidak berubah;
   - hash password lama identik dan masih lolos `auth.VerifyPassword`;
   - kolom baru `phone=''`, `phone_verified=false`;
   - OAuth identity lama (provider, provider_user_id, provider_email, access_token) utuh;
   - session lama (selector, verifier hash, expiry) utuh;
   - token verifikasi lama mendapat `pending_email=''`;
   - tabel baru ada; nomor telepon duplikat non-kosong ditolak, sedangkan banyak user dengan phone kosong tetap diizinkan;
   - menjalankan `database.Migrate` lagi tidak menerapkan migration baru dan data tetap utuh (idempoten).

### Rollback

Runner tidak menyediakan mekanisme rollback/down migration. Rollback manual tidak dilakukan karena tidak didukung dan berisiko destruktif. Rencana rollback yang aman: hentikan API, restore backup/snapshot database, lalu jalankan versi aplikasi sebelumnya. Karena itu, sebelum staging/production wajib backup dan uji durasi/lock pada salinan data staging.

## 4. Distributed Rate Limiting

### Implementasi

- Backend limiter baru: `PostgresStore` di `internal/middleware/ratelimit.go`, memakai tabel `rate_limit_buckets` (migration 067).
- Operasi `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` atomik menghitung fixed window per key. Beberapa instance API yang berbagi database akan berbagi budget yang sama.
- Interface dipertahankan dan dapat dikembangkan:
  - `Store` interface dengan `Allow(ctx, key, limit, window)`.
  - `RateLimiter` tetap memakai `Middleware`.
  - Constructor lama `NewRateLimiter` / `NewRateLimiterWithTrustedProxies` tetap tersedia untuk unit test dan fallback.
  - Constructor baru `NewRateLimiterWithStore(store, namespace, max, window, trusted)` dan `WithKeyFunc(...)`.
- `server.New` memakai `middleware.NewPostgresStore(db)` untuk semua route ketika database tersedia; fallback in-memory hanya untuk wiring test dengan `db == nil`.
- Key diberi namespace per limiter. IP memakai aturan `API_TRUSTED_PROXIES` yang sudah ada.
- Identifier/account key memakai `middleware.JSONField`: field JSON dinormalisasi (trim + lower-case), lalu di-hash SHA-256 sebelum disimpan; body request dipulihkan untuk handler. Nilai mentah email/telepon/token tidak masuk tabel rate limit.
- Jika field tidak ada, body terlalu besar (>16 KiB), atau JSON tidak valid, kunci jatuh ke IP (tidak bisa melewati limiter).
- Error store bersifat fail-closed: middleware mengembalikan `503 SERVICE_UNAVAILABLE`, bukan meloloskan request.
- Pembersihan bucket kedaluwarsa berjalan berkala setiap 5 menit.

### Cakupan limit

| Route | Limit per IP | Limit identifier/account |
|-------|--------------|--------------------------|
| `POST /api/auth/login` | 10/menit | identifier (hash) 10/5 menit |
| `POST /api/auth/register` | 5/menit | email 3/10 menit; username 3/10 menit |
| `POST /api/auth/forgot-password` | 5/menit (berbagi pool route email) | email 5/10 menit |
| `POST /api/auth/validate-reset-token` | 5/menit (berbagi pool route email) | token (hash) 10/10 menit |
| `POST /api/auth/reset-password` | 5/menit (berbagi pool route email) | token (hash) 5/10 menit |
| `POST /api/auth/resend-verification` | 5/menit (berbagi pool route email) | email 5/10 menit |
| `POST /api/auth/change-email` | 5/menit (berbagi pool route email) | email 5/10 menit |
| `POST /api/auth/phone/send` | 5/menit | phone (hash) 5/10 menit |
| `POST /api/auth/phone/verify` | 10/menit | phone (hash) 10/5 menit |
| `GET /api/auth/oauth/{provider}/authorize` | 20/menit | - |
| `GET /api/auth/oauth/{provider}/callback` | 30/menit | - |
| `POST /api/auth/oauth/link/complete` | 10/menit | token (hash) 10/5 menit |
| `POST /api/auth/change-password` | 10/menit | - |

Limit route non-auth lain ikut dipindahkan ke store PostgreSQL dengan namespace masing-masing.

### Pencegahan account enumeration

- Respons `429` dan `Retry-After` seragam untuk identifier yang ada maupun tidak ada.
- Identifier di-hash di tabel rate limit; tidak ada nilai mentah email/telepon/token.
- Respons forgot-password dan resend-verification tetap generik dan tidak berubah.
- Cooldown per akun 60 detik dari batch sebelumnya tetap berlaku.

### Integration tests lintas instance

- `TestPostgresRateLimiterSharedAcrossInstances`: dua `PostgresStore`/`RateLimiter` terpisah pada database yang sama; 3 request pertama dari instance A dan B lulus, request ke-4 ditolak 429 dengan `Retry-After`. Namespace lain tidak terpengaruh.
- `TestPostgresRateLimiterIdentifierAcrossIPsAndInstances`: identifier email yang sama dari IP berbeda dan instance berbeda berbagi budget; body request tetap terbaca handler; identifier lain dari IP yang sama tetap diizinkan.
- `TestRateLimiterStoreErrorFailsClosed`: error store menghasilkan 503 dan handler tidak dijalankan.
- `TestLoginRateLimitSharedAcrossServerInstances`: dua `server.New` lengkap dengan database yang sama; 10 percobaan login dari IP yang sama dibagi 5/5 ke dua instance, percobaan ke-11 ditolak 429 `RATE_LIMITED`.
- Semua test di atas PASS pada run terverifikasi.

### Batasan yang tersisa

- Fixed window dapat meloloskan burst hingga sekitar 2x di batas pergantian window; perilaku ini diterima untuk batas kasar dan dapat diganti sliding window jika perlu.
- Nilai limit masih konstanta di `server.go`, belum dapat diatur lewat environment variable.
- Belum ada Redis; PostgreSQL sudah cukup untuk kebutuhan saat ini dan tidak menambah layanan/dependency baru. Jika trafik auth sangat tinggi, pertimbangkan Redis atau rate limit di edge/WAF.
- Cleanup bucket berjalan di tiap proses; `DELETE` idempoten, jadi beberapa instance yang menjalankannya tidak berbahaya.

## 5. Regression Security

Seluruh perbaikan Batch 1.1 diverifikasi masih berlaku melalui test yang lulus di suite penuh:

| Area | Status | Bukti |
|------|--------|-------|
| OAuth provider mix-up | PASS | `TestOAuthCallbackRejectsProviderMismatch`; cookie `oauth_provider` tetap di-set/dibandingkan constant-time |
| PKCE dan state | PASS | Test OAuth/hardening dan `TestE2EOAuthProvidersMocked` (PKCE S256, state, code, client secret, bearer) |
| Session rotation dan expiry | PASS | E2E login/OAuth/session; batas absolut 30 hari; rotasi cookie lewat `startSession` |
| Email token replay prevention | PASS | `TestResendVerificationDoesNotReuseConsumedPendingEmail`, test verifikasi/reset single-use |
| Atomic OTP verification | PASS | `internal/auth` test OTP attempt/consume; E2E OTP replay |
| SSE terminal event cleanup | PASS | `internal/extension` 15.522s dan `internal/project` 43.373s PASS tanpa hang |
| Account linking | PASS | E2E account linking dan `TestE2EOAuthProvidersMocked` |
| Existing account compatibility | PASS | `TestLegacyArgon2idAccountStillLogsIn` dan rehearsal migration |
| Facebook scopes | PASS | `TestFacebookScopesAreSeparateValues` |

## 6. Staging Configuration Checklist

Keberadaan environment variable diperiksa hanya sebagai **hadir/absen** di `apps/api/.env`, `apps/api/.env.local`, process environment, dan file env web. Nilai tidak dibaca atau dicetak.

### Environment API

| Variable | Keberadaan lokal | Kebutuhan staging |
|----------|------------------|-------------------|
| `API_ENV` | Hadir (`.env`) | Set `production` untuk staging production-like agar cookie `Secure` dan validasi production aktif |
| `PORT` / `API_ADDR` | Hadir (`PORT` process env, `API_ADDR` `.env`) | Sesuaikan platform; `PORT` prioritas jika disediakan platform |
| `DATABASE_URL` | Hadir (`.env`) | Wajib DSN database staging; jangan memakai DB produksi |
| `APP_URL` | Hadir (`.env`) | Wajib URL publik frontend staging (https) |
| `API_ALLOWED_ORIGINS` | Hadir (`.env`) | Wajib origin frontend staging, daftar dipisah koma. Perbaikan batch ini: production sekarang gagal start bila kosong/tidak diset (sebelumnya fallback `localhost` membuat pengecekan lolos) |
| `API_TRUSTED_PROXIES` | **Absen** | Wajib diisi CIDR/IP reverse proxy staging. Tanpa ini, semua klien di belakang proxy memakai IP proxy yang sama untuk rate limit |
| `SESSION_SECRET` | **Absen** | Wajib hex minimal 32 byte (`openssl rand -hex 32`) untuk staging/production; jangan pakai secret dev |
| `API_OAUTH_REDIRECT_BASE` | **Absen** | Origin publik Go API staging, tanpa slash akhir |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | **Absen** | Isi credential OAuth staging; daftarkan callback `{BASE}/api/auth/oauth/google/callback` |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | **Absen** | Isi credential OAuth staging; callback `{BASE}/api/auth/oauth/github/callback` |
| `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` | **Absen** | Isi credential OAuth staging; callback `{BASE}/api/auth/oauth/gitlab/callback`, scope `read_user email profile`, Confidential |
| `FACEBOOK_CLIENT_ID/SECRET`, `DISCORD_CLIENT_ID/SECRET` | Absen | Opsional legacy; hanya bila akun lama perlu provider tersebut |
| `RESEND_ENABLED` | **Absen** | Set `true` di staging setelah key dan domain siap |
| `RESEND_API_KEY` | **Absen** | API key Resend server-side |
| `RESEND_FROM_EMAIL` | **Absen** | Pengirim terverifikasi, misalnya `IDEAVEN <no-reply@auth.ideaven.biz.id>` |
| `RESEND_REPLY_TO` | Absen | Opsional |
| `SMS_PROVIDER` | Absen | Belum ada adapter SMS di kode; env ini baru usulan dokumentasi. Biarkan phone login nonaktif (endpoint mengembalikan `SMS_NOT_CONFIGURED`) sampai vendor dipilih dan adapter diimplementasikan |
| `API_WRITE_TIMEOUT` | Absen | Opsional; default 300 detik. Kosongkan/atur sesuai batas platform |

### Environment web

| Variable | Keberadaan lokal | Kebutuhan staging |
|----------|------------------|-------------------|
| `NEXT_PUBLIC_SITE_URL` | **Absen** (`apps/web/.env` dan `.env.local` tidak ada) | Wajib diset saat build staging agar canonical URL, sitemap, metadata, dan link email memakai domain staging |
| `NEXT_PUBLIC_API_URL` | Absen | Umumnya kosong di production/staging jika `/api/*` di-proxy same-origin; isi hanya jika API di origin terpisah |
| `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_SENTRY_RELEASE` | Absen | Opsional untuk observability; bukan blocker autentikasi |

### Checklist layanan dan keamanan

- **Google OAuth:** buat OAuth client Web, tambahkan redirect URI staging, isi client ID/secret, uji login dan linking dengan akun uji staging.
- **GitHub OAuth:** buat OAuth App staging, isi homepage dan callback URL, isi client ID/secret, pastikan verifikasi email primary+verified terbaca.
- **GitLab OAuth:** buat aplikasi Confidential, isi redirect URI dan scope, isi client ID/secret.
- **Resend:** isi key dan sender, aktifkan `RESEND_ENABLED=true`, verifikasi domain/SPF/DKIM di dashboard Resend, kirim email uji hanya ke alamat uji yang disetujui.
- **SMS provider:** belum dipilih; jangan aktifkan klaim phone login sebelum adapter nyata, credential, dan pengujian sandbox tersedia.
- **HTTPS dan HSTS:** staging wajib HTTPS. Middleware `SecureHeaders` API sudah mengirim `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store`, dan CSP `default-src 'none'; frame-ancestors 'none'`, tetapi **tidak mengirim HSTS**. Tambahkan `Strict-Transport-Security` di reverse proxy/edge dan verifikasi dengan `curl -I https://<staging-api>/api/health`.
- **Cookie security:** dengan `API_ENV=production`, cookie sesi `ideaven_session` diset `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, max-age 7 hari. Pastikan staging benar-benar HTTPS agar cookie terkirim; verifikasi atribut cookie di browser.
- **CORS dan trusted origins:** `API_ALLOWED_ORIGINS` harus berisi origin frontend staging persis (tanpa path), dan `API_TRUSTED_PROXIES` harus berisi proxy staging. Origin asing ditolak `OriginGuard`; preflight hanya mengizinkan origin terdaftar.
- **DMARC:** status dari dokumentasi sebelumnya masih `not_started`; DNS tidak diubah. Tambahkan record DMARC setelah disetujui dan verifikasi di dashboard email sebelum production.
- **Migration staging:** backup/snapshot database staging, uji `cmd/migrate` pada staging atau salinannya, pastikan 066 dan 067 tercatat di `schema_migrations`, lalu jalankan API.
- **Build web staging:** set `NEXT_PUBLIC_SITE_URL` sebelum `pnpm --filter @ideaven/web build` karena nilai `NEXT_PUBLIC_*` ditanam saat build.

## 7. Blocker yang Tersisa

Tidak ada blocker kritis/tinggi pada kode autentikasi berdasarkan build, test, rehearsal, dan regression yang dijalankan.

Blocker/pekerjaan sebelum staging dianggap siap uji end-to-end:
1. **Environment staging belum lengkap:** `SESSION_SECRET`, `API_TRUSTED_PROXIES`, `API_OAUTH_REDIRECT_BASE`, seluruh client ID/secret OAuth, serta konfigurasi Resend absen di lingkungan lokal; web belum memiliki env `NEXT_PUBLIC_SITE_URL`.
2. **HTTPS/HSTS belum diverifikasi:** perlu domain staging TLS dan header HSTS di edge; API tidak mengirim HSTS sendiri.
3. **OAuth live belum diuji:** hanya mock yang lulus; perlu credential staging dan smoke test Google/GitHub/GitLab.
4. **Resend live/DNS belum diverifikasi:** key belum ada, DMARC `not_started`; perlu uji pengiriman terkontrol ke alamat uji.
5. **SMS belum siap:** belum ada vendor/adapter; phone login harus tetap nonaktif.
6. **Migration pada database staging nyata:** rehearsal memakai database sintetis; tetap backup dan uji pada staging sebelum menjalankan migrasi.
7. **Rate limit di belakang proxy:** tanpa `API_TRUSTED_PROXIES` yang benar, seluruh pengguna staging berbagi satu bucket IP proxy.

Belum layak production sampai item staging di atas selesai, ditambah pemantauan alert 429/kegagalan email, uji beban/rate limit sesuai trafik, dan persetujuan perubahan DNS DMARC.

## 8. Perubahan Batch Ini

- `apps/api/migrations/067_distributed_rate_limits.sql` — tabel bucket rate limit bersama.
- `apps/api/internal/middleware/ratelimit.go` — store interface, `PostgresStore`, identifier key hash, fail-closed, namespace.
- `apps/api/internal/server/server.go` — semua limiter memakai PostgreSQL, namespace per route, limiter identifier pada login/register/email/reset/OTP/OAuth link, limiter OAuth callback.
- `apps/api/internal/config/config.go` — production wajib `API_ALLOWED_ORIGINS` eksplisit (fallback localhost dihapus); test ditambahkan di `config_test.go`.
- `apps/api/internal/database/migrate_test.go` — test penomoran migration.
- `apps/api/internal/database/migration_rehearsal_test.go` — rehearsal upgrade 001–065 → terbaru pada database terisolasi.
- `apps/api/internal/middleware/ratelimit_postgres_test.go` — integration test limiter lintas store/instance, identifier lintas IP, fail-closed.
- `apps/api/internal/server/ratelimit_integration_test.go` — integration test limit login lintas dua grafik `server.New`.
- `docs/auth/oauth-provider-setup.md`, `docs/auth/phone-verification-setup.md` — catatan rate limit diperbarui.
- `docs/auth/authentication-release-readiness-report.md` — laporan ini.

Tidak ada commit, push, deploy, perubahan DNS, perubahan database produksi, atau pengiriman email/SMS nyata. Database yang disentuh hanya scratch lokal (`ideaven_test`, `ideaven_test_rehearsal`).
