# Laporan Validasi Staging Autentikasi IDEAVEN

Tanggal: 23 Desember 2026
Repository: `D:/projek-ideaven/ideaven-landing/ideaven-landing`
Lingkup: audit konfigurasi staging, validasi OAuth/Resend, validasi keamanan, domain email, phone verification, dan rekomendasi production.

## 1. Ringkasan dan Rekomendasi

**Status: environment staging belum tersedia. Audit konfigurasi dan validasi lokal selesai; pengujian live OAuth, Resend, dan HTTPS/HSTS staging belum dapat dilakukan.**

**Rekomendasi production: BELUM layak production.** Autentikasi boleh dilanjutkan sebagai kandidat staging setelah environment staging dilengkapi dan diverifikasi. Jangan mengklaim live OAuth, live email, HTTPS/HSTS staging, atau pengiriman SMS berhasil.

Yang sudah terverifikasi:
- Validasi lokal (test Go fokus + database test) untuk config production, keamanan cookie/session, CORS/trusted origin, distributed rate limiter, OAuth mock (state, PKCE, provider binding, linking), template email HTML+plaintext, dan phone OTP tanpa provider: **semua PASS**.
- DNS email diperiksa read-only: DKIM ada; DMARC organisasi `p=none` berlaku turunan untuk subdomain; SPF Resend berbentuk CNAME ke target yang membawa TXT SPF (lihat koreksi di bagian 6 dan laporan tindak lanjut `authentication-hardening-followup-report.md`).
- Tidak ada nilai secret yang dibaca atau dicetak. Pemeriksaan env hanya hadir/absen.

Yang belum bisa diverifikasi:
- Kredensial staging (`SESSION_SECRET`, `API_TRUSTED_PROXIES`, `API_OAUTH_REDIRECT_BASE`, `API_ALLOWED_ORIGINS` staging, `NEXT_PUBLIC_SITE_URL`, OAuth client ID/secret, Resend) tidak ada di file env maupun process env.
- Tidak ada host staging yang dapat diuji untuk HTTPS/HSTS, cookie `Secure`, OAuth live, atau Resend live.
- Vendor SMS belum dipilih; phone login tetap nonaktif.

## 2. Staging Configuration Status

Pemeriksaan hanya membaca **nama** variable (hadir/absen). Nilai secret tidak dibaca, tidak dicetak, dan tidak masuk laporan ini.

| Variable | File lokal | Process env | Status staging | Kebutuhan |
|----------|------------|-------------|----------------|-----------|
| `SESSION_SECRET` | Absen | Absen | **BLOCKER** | Wajib hex ≥32 byte (`openssl rand -hex 32`); jangan pakai secret dev |
| `API_TRUSTED_PROXIES` | Absen | Absen | **BLOCKER** | CIDR/IP reverse proxy staging; tanpa ini semua klien berbagi IP proxy untuk rate limit |
| `API_OAUTH_REDIRECT_BASE` | Absen | Absen | **BLOCKER** | Origin publik Go API staging, tanpa slash akhir |
| `API_ALLOWED_ORIGINS` | Hadir, berisi localhost (konfigurasi dev) | Absen | **BLOCKER** | Harus origin frontend staging (https, tanpa path) |
| `APP_URL` | Hadir, berisi localhost (konfigurasi dev) | Absen | **BLOCKER** | Harus URL publik frontend staging |
| `NEXT_PUBLIC_SITE_URL` | Absen (web `.env`/`.env.local` tidak ada) | Absen | **BLOCKER** | Harus diset sebelum build web staging |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Absen | Absen | **BLOCKER** | OAuth client staging + callback terdaftar |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Absen | Absen | **BLOCKER** | OAuth App staging + callback terdaftar |
| `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` | Absen | Absen | **BLOCKER** | Aplikasi GitLab Confidential + callback terdaftar |
| `RESEND_ENABLED`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Absen | Absen | **BLOCKER** | Key Resend, sender terverifikasi, `RESEND_ENABLED=true` |

### Pemeriksaan URL dan fallback localhost

- Fallback `localhost` di production sudah dihapus: `API_ALLOWED_ORIGINS` kosong/tidak diset membuat API gagal start di production. Test `TestLoadProductionRequiresAllowedOrigins` **PASS**.
- `SESSION_SECRET` kosong di production membuat API gagal start. `API_DEV_ADMIN=true` di production ditolak. `API_TRUSTED_PROXIES` yang tidak valid (bukan IP/CIDR) ditolak. Validasi format origin (`scheme://host`, tanpa path) berjalan.
- `.env` lokal saat ini adalah konfigurasi development: `APP_URL` dan `API_ALLOWED_ORIGINS` memakai localhost. Ini **bukan** konfigurasi staging dan tidak boleh dipakai untuk deployment staging.
- **Risiko residual:** validasi production tidak menolak origin `http://localhost` atau `http://` bila diisi eksplisit. Disiplin konfigurasi staging wajib memakai domain staging HTTPS. Pertimbangkan penolakan eksplisit di kode pada batch hardening berikutnya.

## 3. OAuth Live Testing

**Status: TIDAK DILAKUKAN — credential staging belum tersedia. Pengujian live Google, GitHub, dan GitLab tidak boleh diklaim berhasil.**

Yang sudah divalidasi secara lokal (mock/httptest + database test), semuanya **PASS**:
- Authorize URL memuat state dan PKCE S256; callback menolak state salah dan verifier PKCE hilang.
- Cookie `oauth_provider` mengikat alur ke satu provider; callback menolak provider mismatch.
- Callback menolak email provider yang tidak terverifikasi.
- Email provider yang sama dengan akun lokal yang belum tertaut tidak di-auto-merge; dibuat pending link sekali pakai dan harus dikonfirmasi dengan password akun lokal.
- Akun baru dari OAuth dibuat dengan email terverifikasi; session rotation dan logout diuji.
- Provider belum dikonfigurasi ditolak (button nonaktif, endpoint authorize/callback tidak membuka alur).

Test terkait yang PASS: `TestOAuthConfiguredFlags`, `TestOAuthProviderScopes`, `TestOAuthCallbackRejectsStateMismatch`, `TestOAuthCallbackRequiresPKCEVerifier`, `TestOAuthCallbackRejectsProviderMismatch`, `TestOAuthAuthorizeURLIncludesPKCE`, `TestOAuthLoginOrCreateNewAccount`, `TestOAuthMatchingEmailRequiresExplicitLinking`, `TestOAuthUnverifiedProviderEmailRejected`.

Konfigurasi yang diperlukan sebelum uji live:
- Callback URL yang didaftarkan di tiap provider:
  - Google: `{API_OAUTH_REDIRECT_BASE}/api/auth/oauth/google/callback`, scope `openid profile email`
  - GitHub: `{API_OAUTH_REDIRECT_BASE}/api/auth/oauth/github/callback`, scope `read:user user:email`
  - GitLab: `{API_OAUTH_REDIRECT_BASE}/api/auth/oauth/gitlab/callback`, scope `read_user email profile` (Confidential)
- Isi `API_OAUTH_REDIRECT_BASE`, `APP_URL`, `API_ALLOWED_ORIGINS` dengan domain staging, lalu client ID/secret masing-masing provider.
- Uji dengan akun uji yang dikendalikan pemilik IDEAVEN: login, callback, PKCE/state, account linking (termasuk salah password), session creation, logout, unlink (ditolak jika satu-satunya metode login).
- Rate limit OAuth: authorize 20/menit per IP, callback 30/menit per IP, link complete 10/menit + 10/5 menit per token (semua lewat PostgreSQL store).

## 4. Resend Live Testing

**Status: TIDAK DILAKUKAN — `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, dan `RESEND_ENABLED` belum ada. Tidak ada email nyata yang dikirim selama validasi.**

Validasi lokal yang **PASS**:
- `FromEnv`: tanpa key → provider nonaktif dan memakai LogMailer; key ada → aktif; `RESEND_ENABLED=false` menang atas key.
- Template email verifikasi dan reset memiliki HTML dan plaintext; link di-escape; link tidak kosong.
- Error handling di kode: `RateLimitError` dan `ResendError` ditangani, idempotency key memakai `operationID` (selector token), log email diredaksi menjadi domain saja; link/token tidak dicatat di log.
- `LogMailer` tidak mencetak link/token; hanya mencatat bahwa email tidak terkirim.
- Rate limiting endpoint email (forgot/reset/resend/change-email 5/menit per IP + limit per identifier, register 5/menit + email/username 3/10 menit) memakai PostgreSQL store dan diuji lintas instance.

**Temuan penting (blocker production) — SUDAH DIPERBAIKI di Batch Auth 1.3 tindak lanjut:** `authMailer()` yang memakai fallback `LogMailer` diganti `resolveAuthMailer`. Staging dan production wajib memakai Resend valid; tanpa itu startup gagal (`Run`) atau endpoint email menjawab 503 (fail-closed). Pengiriman email yang gagal tidak lagi dilaporkan sukses dan token yang gagal terkirim dicabut. Detail: `docs/auth/authentication-hardening-followup-report.md`.

Rencana uji live setelah key tersedia:
1. Isi `RESEND_ENABLED=true`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (sender `IDEAVEN <no-reply@auth.ideaven.biz.id>`), `APP_URL` staging.
2. Registrasi dengan alamat uji yang disetujui; periksa inbox/spam dan dashboard Resend (delivered/bounced).
3. Uji resend verification, forgot password, reset password, change email. Periksa link mengarah ke domain staging.
4. Periksa render HTML dan plaintext di klien nyata; periksa error handling (key salah/rate limit) dan bahwa 429/5xx tidak membocorkan detail sensitif.

## 5. Security Validation

### 5.1 HTTPS dan HSTS

- **Staging belum dapat diverifikasi:** tidak ada host staging/domain staging yang tersedia di lingkungan ini.
- API sendiri **tidak mengirim** `Strict-Transport-Security` (`SecureHeaders` hanya mengirim `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, CSP `default-src 'none'; frame-ancestors 'none'`). HSTS harus ditambahkan di reverse proxy/edge.
- Pemeriksaan read-only domain yang ada (bukan staging): `https://ideaven.biz.id` mengembalikan `308 Permanent Redirect` ke `https://www.ideaven.biz.id/` dengan `Strict-Transport-Security: max-age=63072000` dari Vercel; `api.ideaven.biz.id` belum resolve di DNS publik. Ini hanya menunjukkan edge Vercel dapat mengirim HSTS, bukan bukti staging sudah benar.
- Checklist staging: pasang TLS, pastikan redirect HTTP→HTTPS, tambahkan HSTS di edge, kirim `X-Forwarded-Proto: https`, lalu verifikasi `curl -I https://<staging-api>/api/health` dan header respons frontend.

### 5.2 Cookie sesi

Sesuai kode dan config:
- `ideaven_session`: `Secure=true` saat `API_ENV=production`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 7 hari.
- Cookie OAuth (`oauth_state`, `oauth_verifier`, `oauth_provider`, `oauth_next`, `oauth_intent`): `HttpOnly`, `SameSite=Lax`, `Path=/api/auth/oauth`, umur 5 menit, `Secure` mengikuti config production, dihapus setelah callback.
- `Secure` hanya aktif jika `API_ENV=production`; staging wajib memakai HTTPS dan `API_ENV=production` agar cookie tidak terkirim lewat HTTP.
- Verifikasi di browser staging tetap diperlukan untuk memastikan atribut `Secure` terlihat dan sesi bekerja.

### 5.3 CORS dan trusted origins

- `CORS` hanya memantulkan origin yang terdaftar persis; wildcard `*` tidak pernah dipakai; `Access-Control-Allow-Credentials: true` hanya untuk origin terdaftar.
- `OriginGuard` menolak request non-GET/HEAD/OPTIONS dengan header `Origin` yang tidak terdaftar (403 `FORBIDDEN`), termasuk preflight dari origin asing.
- Production mewajibkan `API_ALLOWED_ORIGINS` eksplisit. Isi dengan origin frontend staging persis, bukan localhost.

### 5.4 Trusted proxy

- `API_TRUSTED_PROXIES` menerima daftar IP/CIDR; kosong berarti tidak ada proxy yang dipercaya dan socket peer selalu dipakai; entri tidak valid membuat startup gagal.
- Tanpa nilai staging yang benar, semua pengguna di belakang load balancer akan memakai IP proxy yang sama dan berbagi bucket rate limit IP. Ini blocker operasional staging.

### 5.5 Distributed rate limiter dan fail-closed

- Backend: `PostgresStore` dengan tabel `rate_limit_buckets` (migration 067), upsert atomik fixed window; namespace per limiter; identifier/email/telepon/token dinormalisasi dan di-hash sebelum disimpan; body request dipulihkan untuk handler.
- Hasil test **PASS**: `TestPostgresRateLimiterSharedAcrossInstances`, `TestPostgresRateLimiterIdentifierAcrossIPsAndInstances`, `TestRateLimiterStoreErrorFailsClosed`, `TestRateLimiterBlocksAfterMax`, `TestRateLimiterIsolatesClients`.
- **Fail-closed:** jika store database error, middleware mengembalikan `503 SERVICE_UNAVAILABLE` dan handler tidak dijalankan. Dampak: gangguan PostgreSQL pada jalur rate limit juga memblokir endpoint yang dilindungi (login, register, reset, OTP, OAuth, dan endpoint lain yang memakai limiter) — availability menurun, tetapi tidak ada request yang lolos tanpa limit. Ini tradeoff keamanan yang diterima; production wajib memantau error 503/DB, memiliki alert, dan memastikan ketersediaan database.
- Keterbatasan: fixed window dapat meloloskan burst sekitar 2x di batas pergantian window; nilai limit masih konstanta di `server.go`; cleanup berjalan tiap 5 menit di tiap instance (idempoten).

### 5.6 Session expiration dan OAuth redirect

- Session: TTL idle 7 hari yang diperpanjang aktivitas, ditambah batas absolut 30 hari (`absoluteSessionTTL`); cookie Max-Age 7 hari; logout dan reset password membersihkan cookie/session.
- OAuth: `next` divalidasi `sanitizeNextPath` (hanya path diawali `/`, bukan `//`, tanpa backslash/newline), fallback ke `/dashboard` atau `/settings/security`; state/PKCE/provider binding diuji. Tidak ada open redirect dari parameter `next`.

### 5.7 Secret dan token di log

- Pemeriksaan kode logging auth/email: log memakai `user_id`, `provider`, `email_domain`, atau domain email terredaksi; tidak ada link/token/password/secret yang dicatat. `LogMailer` tidak mencetak link/token.
- Log staging live belum dapat diperiksa karena staging belum berjalan. Saat staging aktif, periksa log API dan proxy untuk memastikan tidak ada token di query string yang tercatat oleh akses log.

## 6. Email Domain (DKIM, SPF, DMARC)

Pemeriksaan DNS read-only melalui Google DoH dan Cloudflare DoH. Tidak ada perubahan DNS.

> **Koreksi (Batch Auth 1.3 tindak lanjut):** laporan awal menyebut SPF hilang. Itu keliru: query TXT dilakukan di hostname yang salah. Resend mempublikasikan SPF sebagai CNAME ke target yang membawa TXT SPF.

| Item | Hasil query DNS publik (23 Des 2026) | Status |
|------|---------------------------------------|--------|
| CNAME `rsend.auth.ideaven.biz.id` → `rsend-apne1.forge.rmta.net` | Tidak ada jawaban CNAME; A `104.21.6.69`, `172.67.134.148` (IP proxy Cloudflare) | **Belum dapat diverifikasi** (CNAME tertutup proxy/flattening) |
| CNAME `send.auth.ideaven.biz.id` → `send.forge.rmta.net` | Tidak ada jawaban CNAME; A `172.67.134.148`, `104.21.6.69` (IP proxy Cloudflare) | **Belum dapat diverifikasi** (CNAME tertutup proxy/flattening) |
| TXT target `rsend-apne1.forge.rmta.net` | `v=spf1 include:amazonses.com ~all` | **Verified** (SPF ada di target) |
| TXT target `send.forge.rmta.net` | `v=spf1 include:_spf.forge.rmta.net ~all` | **Verified** (SPF ada di target) |
| TXT `auth.ideaven.biz.id` dan `send.auth.ideaven.biz.id` | NODATA | **Missing** untuk TXT langsung; bukan bukti SPF hilang |
| DKIM `resend._domainkey.auth.ideaven.biz.id` TXT | Ada, berisi public key `p=MIGf...` | **Verified** (public key ada; validasi kriptografis tidak dilakukan) |
| DMARC `_dmarc.auth.ideaven.biz.id` TXT | NXDOMAIN (tidak ada record sendiri) | **Missing** untuk subdomain |
| DMARC `_dmarc.ideaven.biz.id` TXT | Ada: `v=DMARC1; p=none;` | **Inherited** untuk `auth.ideaven.biz.id` via policy discovery RFC 7489 §6.6.3; `p=none` (monitor saja, tanpa `rua`) |
| MX `send.auth.ideaven.biz.id` | NODATA | **Belum dapat diverifikasi** (dashboard hanya menyebut CNAME) |

Catatan: resolver publik tidak memperlihatkan CNAME karena hostname mengembalikan A record proxy Cloudflare. Konfirmasi target CNAME di dashboard Cloudflare/Resend diperlukan. SPF di target sudah ada. Jangan mengubah DNS tanpa persetujuan.

### Rekomendasi konfigurasi DMARC (belum diterapkan)

1. Tambahkan record DMARC eksplisit untuk subdomain pengirim setelah disetujui:
   ```
   _dmarc.auth.ideaven.biz.id  TXT  "v=DMARC1; p=none; rua=mailto:dmarc@ideaven.biz.id; adkim=r; aspf=r; pct=100"
   ```
2. Pantau laporan agregat beberapa minggu; pastikan semua email sah lolos DKIM/SPF.
3. Naikkan bertahap ke `p=quarantine`, lalu `p=reject` setelah laporan bersih.
4. Jangan mengubah record produksi tanpa persetujuan pemilik domain.

## 7. Phone Verification

- Default provider adalah `sms.Unconfigured{}`; `SetSMSProvider(nil)` mengembalikan ke default. Tidak ada environment variable yang bisa memasang `MockProvider`; mock hanya diinjeksi di test.
- `POST /api/auth/phone/send` dan `POST /api/auth/phone/verify` mengembalikan `503 SMS_NOT_CONFIGURED` dengan pesan jelas dan tidak mengklaim OTP terkirim.
- Test **PASS**: `TestPhoneOTPUnavailableWithoutProvider`, `TestSMSUnconfiguredNeverPretendsToSend`, `TestPhoneOTPResendCooldown`, `TestPhoneOTPExpiryAndAttemptLimit`, `TestPhoneOTPUnavailableWithoutSMSProviderInProductionPath`.
- OTP 6 digit CSPRNG, disimpan sebagai HMAC hash dengan `SESSION_SECRET`, expiry 10 menit, maksimal 5 percobaan, single-use atomik, cooldown 60 detik; login via telepon hanya untuk nomor `phone_verified=TRUE`.
- UI menampilkan pesan error/status `SMS_NOT_CONFIGURED` (lihat screenshot `verify-phone-unconfigured-desktop.png` dari QA visual sebelumnya).
- Tidak ada vendor SMS yang dipilih; tidak ada klaim pengiriman OTP berhasil.

## 8. Screenshot Hasil Pengujian

Semua screenshot ada di `docs/auth/screenshots/`:

- `staging-config-dns-audit.png` — ringkasan audit keberadaan env, URL localhost vs production, hasil DNS DKIM/SPF/DMARC, dan header edge domain yang ada.
- `staging-validation-tests.png` — output nyata test Go fokus (PASS) dan ringkasan pemeriksaan keamanan.
- `verify-phone-unconfigured-desktop.png` — tampilan UI status phone verification saat provider SMS belum dikonfigurasi (dari QA visual sebelumnya).

Catatan: screenshot audit/test adalah halaman ringkasan bukti yang dirender dari hasil command nyata karena host staging belum tersedia. Screenshot ini bukan bukti uji live staging.

## 9. Daftar Blocker Sebelum Production

1. **Environment staging belum lengkap:** `SESSION_SECRET`, `API_TRUSTED_PROXIES`, `API_OAUTH_REDIRECT_BASE`, `API_ALLOWED_ORIGINS` staging, `APP_URL` staging, `NEXT_PUBLIC_SITE_URL`, seluruh OAuth credential, dan Resend belum diset. Web `NEXT_PUBLIC_SITE_URL` harus diset sebelum build.
2. **OAuth live belum diuji:** Google, GitHub, GitLab login, callback, PKCE/state, linking, session, logout baru teruji via mock.
3. **Resend live belum diuji:** key/sender belum ada; tidak ada email nyata terkirim. Fallback `LogMailer` sudah diperbaiki (staging/production wajib Resend; gagal start atau 503). Masih perlu konfirmasi CNAME di dashboard Cloudflare/Resend, cek `MX send.auth`, dan monitoring pengiriman email.
4. **HTTPS/HSTS staging belum diverifikasi:** API tidak mengirim HSTS; edge/reverse proxy harus menambahkan HSTS dan staging harus diakses via HTTPS dengan `X-Forwarded-Proto` benar.
5. **DMARC:** `_dmarc.auth.ideaven.biz.id` belum ada (Missing); kebijakan organisasi `p=none` berlaku turunan (Inherited). Belum ada `rua` dan belum naik ke quarantine/reject.
6. **SMS:** vendor belum dipilih dan adapter belum ada; phone login harus tetap nonaktif.
7. **Middleware migration di staging:** migration 066 dan 067 harus dijalankan pada salinan staging dengan backup lebih dulu; pastikan `rate_limit_buckets` ada.
8. **Fail-closed rate limiter:** tergantung ketersediaan PostgreSQL; perlu alert/monitoring 503 dan rencana operasi saat database gangguan.
9. **Trusted proxy:** tanpa `API_TRUSTED_PROXIES` staging yang benar, rate limit per IP tidak akurat di belakang proxy.
10. **Konfigurasi origin:** validation production belum menolak localhost/http eksplisit; pastikan nilai staging benar dan pertimbangkan hardening tambahan.

## 10. Rekomendasi Kelayakan Production

**Belum layak production.** Autentikasi sudah lolos validasi kode lokal, build/test, rehearsal migration, dan regression security pada batch sebelumnya, tetapi seluruh validasi live staging belum dapat dilakukan karena environment staging dan credential belum tersedia.

Tindakan yang diperlukan dari pengguna:
1. Sediakan environment staging dan isi variable yang tercantum di bagian 2 dengan domain staging HTTPS (bukan localhost).
2. Daftarkan callback OAuth staging dan sediakan akun uji yang dikendalikan pemilik; setujui pengujian login Google/GitHub/GitLab.
3. Sediakan key Resend, verifikasi sender/domain (termasuk cek ulang SPF/MX), dan setujui pengiriman email hanya ke alamat uji.
4. Setujui penambahan record DMARC untuk subdomain; jangan ubah DNS tanpa persetujuan.
5. Putuskan apakah phone login akan dipakai; jika ya, pilih vendor SMS dan setujui pembuatan adapter.
6. Setelah staging aktif, jalankan smoke test live (OAuth, Resend, cookie Secure, HSTS, rate limit di belakang proxy, migration 066/067) dan perbaiki blocker di bagian 9 sebelum production.

## 11. Perubahan Batch Ini

- `docs/auth/authentication-staging-validation-report.md` — laporan ini (diperbarui pada Batch Auth 1.3 tindak lanjut).
- `docs/auth/authentication-hardening-followup-report.md` — perbaikan LogMailer, validasi environment, koreksi DNS SPF/DMARC, dan regression tests.
- `docs/auth/screenshots/staging-config-dns-audit.png` — screenshot ringkasan audit konfigurasi dan DNS.
- `docs/auth/screenshots/staging-validation-tests.png` — screenshot ringkasan hasil test dan pemeriksaan keamanan.

Batch awal tidak mengubah kode autentikasi. Batch tindak lanjut mengubah kode email/auth/config/server dan menambah test (lihat laporan tindak lanjut). Tidak ada commit, push, deploy, perubahan DNS, perubahan database produksi, pengiriman email nyata, atau pengiriman SMS. Pemeriksaan hanya read-only (env presence, DNS DoH, HEAD request) dan test lokal dengan database test.
