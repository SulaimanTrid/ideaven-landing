# Laporan Tindak Lanjut Hardening Autentikasi IDEAVEN

Tanggal: 23 Desember 2026
Repository: `D:/projek-ideaven/ideaven-landing/ideaven-landing`
Lingkup: perbaikan temuan `LogMailer` dari Batch Auth 1.3, validasi konfigurasi email per environment, dan koreksi audit DNS Resend (SPF via CNAME dan DMARC inheritance).

## 1. Ringkasan

- Fallback `LogMailer` di `server.go` sudah diperbaiki. `LogMailer` sekarang hanya untuk development lokal. Staging dan production wajib memakai Resend; jika tidak, startup gagal atau endpoint yang bergantung email menjawab HTTP 503.
- Pengiriman email yang gagal tidak lagi dilaporkan sukses. Token verifikasi/reset/ganti-email yang emailnya gagal terkirim langsung dicabut.
- Environment `staging` dikenali (lewat `API_ENV` atau `APP_ENV`) dan memakai aturan ketat seperti production: `SESSION_SECRET` wajib, origin harus HTTPS dan bukan localhost, cookie `Secure`.
- Audit DNS Resend dikoreksi: SPF Resend dipublikasikan sebagai CNAME ke target yang membawa TXT SPF. Klaim "SPF hilang" pada laporan sebelumnya keliru karena query TXT dilakukan di hostname yang salah.
- Semua regression test dan web check lulus. Tidak ada commit, push, deploy, perubahan DNS, pengiriman email/SMS, atau pembacaan nilai secret.

## 2. Perbaikan LogMailer

Perubahan di `apps/api/internal/server/server.go`:

- `authMailer()` diganti `resolveAuthMailer(cfg config.Config) (auth.Mailer, error)`.
- Development: memakai Resend bila aktif dan valid. Tanpa Resend, memakai `auth.LogMailer` dan mencatat warning bahwa tidak ada email yang dikirim. `RESEND_ENABLED=true` tanpa key dianggap error konfigurasi.
- Staging dan production:
  - `RESEND_ENABLED=true` (atau key ada), `RESEND_API_KEY`, dan `RESEND_FROM_EMAIL` wajib valid.
  - `RESEND_ENABLED=false`, key kosong, atau konfigurasi tidak valid menghasilkan error.
  - `Run()` mengembalikan error sebelum server mendengarkan port (fail startup).
  - `New()` (dipakai test/graph) memasang `auth.UnavailableMailer{}` dan mencatat error, sehingga endpoint email menjawab 503 dan tidak pernah memakai `LogMailer`.
- `email.Config.validate()` menambah pemeriksaan format `RESEND_FROM_EMAIL` (harus memuat `@`, tanpa line break).
- `email.Provider` mengembalikan error bila provider `nil` atau Resend tidak mengembalikan message id; tidak ada success palsu.

Perubahan di `apps/api/internal/auth`:

- `auth.ErrEmailUnavailable` dan `auth.UnavailableMailer` baru: semua pengiriman gagal dengan error.
- `sendVerificationEmail` sekarang mengembalikan error. Jika pengiriman gagal: token verifikasi dicabut (`tokenStore.Revoke`), error dicatat tanpa link/token, lalu mengembalikan HTTP 503 `EMAIL_DELIVERY_UNAVAILABLE`.
- `ForgotPassword`: jika pengiriman gagal, token reset dicabut dan respons 503 (bukan lagi 200 "link on its way").
- `Register`, `ResendVerification`, dan `ChangeEmail` meneruskan kegagalan pengiriman sebagai 503; sesi tidak dibuat saat registrasi gagal.
- Log hanya memuat `user_id` dan error; token, link verifikasi, link reset, dan secret tidak pernah dicatat. `LogMailer` tetap tidak mencatat link/token.

## 3. Perilaku Ketika Resend Tidak Tersedia

| Environment | Resend tidak ada / dimatikan | Resend ada tetapi tidak valid | Resend valid |
|---|---|---|---|
| `development` | `LogMailer` (tidak mengirim email, tidak mencatat link/token) | error saat resolusi (`Run` gagal start) | Resend |
| `staging` | startup gagal; `New()` memakai `UnavailableMailer` → endpoint email 503 | startup gagal / 503 | Resend |
| `production` | startup gagal; `New()` memakai `UnavailableMailer` → endpoint email 503 | startup gagal / 503 | Resend |

Endpoint yang bergantung email saat email tidak tersedia: `POST /api/auth/register`, `POST /api/auth/forgot-password`, `POST /api/auth/resend-verification`, `POST /api/auth/change-email` → HTTP 503 `EMAIL_DELIVERY_UNAVAILABLE`. `POST /api/auth/forgot-password` untuk alamat yang tidak terdaftar tetap 200 (opaque) karena tidak ada email yang diklaim terkirim.

Validasi environment di `apps/api/internal/config/config.go`:

- `API_ENV` menerima `development`, `staging`, `production`; `APP_ENV` dipakai bila `API_ENV` kosong.
- Staging/production: `API_DEV_ADMIN=true` ditolak, `SESSION_SECRET` wajib, `API_ALLOWED_ORIGINS` dan `APP_URL` wajib HTTPS dan bukan localhost, cookie sesi/OAuth `Secure=true`.

## 4. Hasil Regression Tests

Perintah:

```
cd apps/api
TEST_DATABASE_URL=<test DSN> go test -count=1 -p 1 -timeout=300s \
  ./internal/config ./internal/email ./internal/dnsaudit ./internal/auth ./internal/server
```

Hasil (semua **PASS**):

| Package | Hasil |
|---|---|
| `internal/config` | ok 0.737s |
| `internal/email` | ok 0.959s |
| `internal/dnsaudit` | ok 0.792s |
| `internal/auth` | ok 60.571s |
| `internal/server` | ok 2.004s |

`go build ./...` lulus. Web check `pnpm --filter @ideaven/web check` (`tsc --noEmit`) lulus dengan exit 0; `pnpm --filter @ideaven/web test` lulus (13 file, 226 test).

Regression test baru:

- `internal/server/mailer_test.go`
  - `TestResolveAuthMailerProductionNeverUsesLogMailer`
  - `TestResolveAuthMailerProductionUsesResendWhenValid`
  - `TestResolveAuthMailerStagingNeverSilentlyUsesLogMailer`
  - `TestResolveAuthMailerDevelopmentUsesLogMailerWithoutResend`
  - `TestResolveAuthMailerDevelopmentRejectsExplicitInvalidResend`
  - `TestResolveAuthMailerDevelopmentUsesResendWhenConfigured`
- `internal/auth/mailer_delivery_test.go`
  - `TestRegisterEmailFailureReturns503AndRevokesToken`: 503, tanpa cookie sesi, token yang gagal terkirim tidak bisa dipakai, token tidak ada di log.
  - `TestForgotPasswordFailureReturns503AndRevokesToken`: 503, token reset dicabut, password lama tetap berlaku, token tidak ada di log.
  - `TestResendVerificationFailureReturns503AndRevokesToken`
  - `TestUnavailableMailerFailsClosedWith503`: `UnavailableMailer` menolak registrasi dengan 503.
  - `TestChangeEmailFailureReturns503AndRevokesToken`
- `internal/config/config_test.go`
  - `TestLoadStagingRequiresStrictConfiguration`
  - `TestLoadProductionRejectsLocalhostAndHTTPOrigins`
  - `TestLoadUsesAppEnvAlias`
- `internal/dnsaudit/dnsaudit_test.go`
  - `TestEvaluateSPFAcceptsSPFBehindCNAME`: SPF via CNAME tidak dianggap hilang.
  - `TestEvaluateSPFDetectsCNAMETargetMismatch`
  - `TestEvaluateSPFCNAMETargetWithoutSPFIsMissing`
  - `TestEvaluateSPFDirectTXT`: membedakan TXT SPF langsung.
  - `TestEvaluateSPFProxiedHiddenCNAMEIsUnverifiableNotMissing`
  - `TestEvaluateDMARCSubdomainRecordWins`
  - `TestEvaluateDMARCInheritsOrgPolicyWhenSubdomainMissing`
  - `TestEvaluateDMARCNoInheritanceOutsideOrgBoundary`
  - `TestEvaluateDMARCMissingEverywhere`
  - `TestDKIMStatus`

## 5. Koreksi Audit DNS Resend (SPF dan DMARC)

Query read-only melalui Google DoH dan Cloudflare DoH pada 23 Desember 2026. Tidak ada perubahan DNS.

| Record | Hasil query publik | Status |
|---|---|---|
| CNAME `rsend.auth.ideaven.biz.id` → `rsend-apne1.forge.rmta.net` | Tidak ada jawaban CNAME; A `104.21.6.69`, `172.67.134.148` (IP proxy Cloudflare) | **Belum dapat diverifikasi** (CNAME tertutup proxy/flattening) |
| CNAME `send.auth.ideaven.biz.id` → `send.forge.rmta.net` | Tidak ada jawaban CNAME; A `172.67.134.148`, `104.21.6.69` (IP proxy Cloudflare) | **Belum dapat diverifikasi** (CNAME tertutup proxy/flattening) |
| TXT `rsend-apne1.forge.rmta.net` | `v=spf1 include:amazonses.com ~all` | **Verified** (SPF ada di target) |
| TXT `send.forge.rmta.net` | `v=spf1 include:_spf.forge.rmta.net ~all` | **Verified** (SPF ada di target) |
| TXT `auth.ideaven.biz.id` dan `send.auth.ideaven.biz.id` | NODATA | **Missing** untuk TXT langsung; bukan bukti SPF hilang karena SPF Resend memakai CNAME |
| DKIM `resend._domainkey.auth.ideaven.biz.id` TXT | Ada, `p=MIGfMA0GCSqG...` | **Verified** (public key ada; validasi kriptografis tidak dilakukan) |
| DMARC `_dmarc.auth.ideaven.biz.id` TXT | NXDOMAIN | **Missing** (tidak ada record subdomain) |
| DMARC `_dmarc.ideaven.biz.id` TXT | `v=DMARC1; p=none;` | **Inherited** untuk `auth.ideaven.biz.id` via policy discovery RFC 7489 §6.6.3; policy `p=none` (monitor saja, tanpa `rua`) |
| MX `send.auth.ideaven.biz.id` | NODATA | **Belum dapat diverifikasi** (informasi dashboard hanya menyebut CNAME) |

Koreksi:

- Laporan staging sebelumnya menyatakan SPF "tidak terlihat / perlu verifikasi ulang". Penyebabnya: query TXT dilakukan di `auth.ideaven.biz.id` dan `send.auth.ideaven.biz.id`, padahal record SPF Resend berbentuk CNAME ke target yang membawa TXT SPF. SPF di target **ada**.
- CNAME tidak terlihat di resolver publik karena hostname mengembalikan A record proxy Cloudflare. Untuk memastikan target CNAME persis sesuai dashboard, cek dashboard Cloudflare (record proxied atau DNS-only) atau dashboard Resend. Jangan menyunting DNS tanpa persetujuan.
- DMARC subdomain tidak ada, tetapi DMARC organisasi `p=none` berlaku turunan. Karena `p=none` tidak menolak/mengarantina email gagal, ini belum melindungi pengirim; tambahkan DMARC subdomain dan naikkan policy setelah disetujui.

## 6. Temuan yang Masih Membutuhkan Credential Staging

- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_ENABLED=true`, `APP_URL` staging HTTPS, dan `SESSION_SECRET` staging belum tersedia. Tanpa itu server staging sekarang menolak start (fail startup).
- Uji kirim email nyata (verifikasi, lupa password, ganti email) belum dilakukan; perlu alamat uji yang disetujui.
- `API_TRUSTED_PROXIES`, `API_OAUTH_REDIRECT_BASE`, `API_ALLOWED_ORIGINS` staging, `NEXT_PUBLIC_SITE_URL`, dan OAuth credential Google/GitHub/GitLab belum tersedia.
- Host staging HTTPS belum ada untuk verifikasi cookie `Secure`, HSTS, dan rate limit di belakang proxy.
- Konfirmasi status CNAME `rsend.auth` dan `send.auth` di dashboard Cloudflare/Resend masih diperlukan karena resolver publik hanya melihat A proxy.

## 7. Blocker Sebelum Production

1. **Credential dan environment staging belum lengkap** (lihat bagian 6). Staging dan production sekarang gagal start tanpa Resend valid; ini disengaja.
2. **Uji live Resend belum ada:** perlu konfirmasi pengiriman nyata, status delivered/bounced, dan penerimaan link di domain staging.
3. **CNAME Resend belum terverifikasi dari DNS publik:** konfirmasi target CNAME di dashboard; pastikan record tidak terhalang proxy yang membuat orang lain tidak dapat memverifikasi. (SPF di target sudah ada.)
4. **DMARC:** hanya turunan `p=none`; belum ada record `_dmarc.auth.ideaven.biz.id`, belum ada `rua`, belum `quarantine`/`reject`.
5. **OAuth live dan HTTPS/HSTS staging belum diuji.**
6. **Phone login:** vendor SMS belum dipilih; tetap nonaktif (503 `SMS_NOT_CONFIGURED`).
7. **Operasional:** rate limiter fail-closed bergantung PostgreSQL; butuh monitoring 503 dan DB. Migration 066/067 harus dijalankan di salinan staging dengan backup.
8. **API belum mengirim header HSTS**; edge/reverse proxy harus menambahkannya.

## 8. Rekomendasi

**Belum layak production.** Blocker `LogMailer` sudah ditutup di kode dan diuji. Langkah berikutnya: lengkapi environment staging, jalankan staging dengan konfigurasi ketat baru, lakukan uji live OAuth/Resend/HTTPS, lalu perbaiki blocker DNS/DMARC dan operasional sebelum production.

## 9. Perubahan Batch Ini

Kode:
- `apps/api/internal/config/config.go`, `config_test.go`: dukungan `staging` dan alias `APP_ENV`; aturan ketat staging/production; penolakan origin localhost/http.
- `apps/api/internal/email/resend.go`: `APP_ENV` fallback; validasi `RESEND_FROM_EMAIL`; error bila provider tidak mengembalikan message id.
- `apps/api/internal/auth/mailer.go`: `ErrEmailUnavailable`, `UnavailableMailer`, dokumentasi `LogMailer` dev-only.
- `apps/api/internal/auth/service.go`, `account.go`, `tokens.go`: propagasi kegagalan email sebagai 503, pencabutan token saat gagal kirim, `Revoke`.
- `apps/api/internal/auth/mailer_delivery_test.go`: regression test kegagalan pengiriman.
- `apps/api/internal/httpx/httpx.go`: kode error `EMAIL_DELIVERY_UNAVAILABLE`.
- `apps/api/internal/server/server.go`, `mailer_test.go`: resolusi mailer per environment, fail startup, fail-closed `New`.
- `apps/api/internal/dnsaudit/dnsaudit.go`, `dnsaudit_test.go`: evaluasi SPF CNAME/TXT, DMARC inheritance, DKIM.
- `apps/api/.env.example`: dokumentasi perilaku environment dan Resend.

Dokumen:
- `docs/auth/authentication-staging-validation-report.md` (diperbarui).
- `docs/auth/authentication-hardening-followup-report.md` (laporan ini).

Tidak ada commit, push, deploy, perubahan database produksi, perubahan DNS, pengiriman email/SMS nyata, atau pembacaan/pengeksposan nilai secret.
