# Authentication Launch Preparation Report

Tanggal audit: 23 Desember 2026. Lingkup: persiapan autentikasi IDEAVEN untuk staging
(Google, GitHub, GitLab, Resend), deferment verifikasi telepon, audit DNS read-only,
dan checklist konfigurasi environment. Tidak ada deploy, commit, push, perubahan DNS,
atau pengiriman email/SMS.

## 1. Ringkasan status

| Area | Status |
|------|--------|
| DNS Resend (setelah Cloudflare DNS Only) | Sebagian verified, lihat §2 |
| Google OAuth | Diimplementasikan, belum diuji live (credential belum ada) |
| GitHub OAuth | Diimplementasikan, belum diuji live (credential belum ada) |
| GitLab OAuth | Diimplementasikan, belum diuji live (credential belum ada) |
| Resend email verification/reset | Diimplementasikan, belum live (key belum ada) |
| Phone verification | Ditunda (deferred) via konfigurasi |
| Staging readiness | Belum siap live; blocker tersisa (§6) |

## 2. Audit DNS Resend (read-only, 23 Des 2026)

Query dilakukan lewat Google Public DNS dan Cloudflare DoH. Tidak ada perubahan DNS.

| Hostname | Tipe | Hasil | Status |
|----------|------|-------|--------|
| `rsend.auth.ideaven.biz.id` | CNAME | `rsend-apne1.forge.rmta.net.` (TTL 300) | Verified (sekarang terlihat setelah DNS Only) |
| `send.auth.ideaven.biz.id` | CNAME | `send.forge.rmta.net.` (TTL 300) | Verified |
| `rsend.auth.ideaven.biz.id` | TXT (via CNAME) | `v=spf1 include:amazonses.com ~all` di target | SPF Verified di target CNAME |
| `send.auth.ideaven.biz.id` | TXT (via CNAME) | `v=spf1 include:_spf.forge.rmta.net ~all` di target | SPF Verified di target CNAME |
| `rsend.auth.ideaven.biz.id` | MX (via CNAME) | `10 feedback-smtp.ap-northeast-1.amazonses.com.` | Verified |
| `send.auth.ideaven.biz.id` | MX (via CNAME) | `10 feedback.forge.rmta.net.` | Verified |
| `resend._domainkey.auth.ideaven.biz.id` | TXT | `p=MIGf...` (DKIM public key) | DKIM Verified |
| `_dmarc.auth.ideaven.biz.id` | TXT | NXDOMAIN (Status 3) | Missing (subdomain) |
| `_dmarc.ideaven.biz.id` | TXT | `v=DMARC1; p=none;` | Inherited, policy `none`, tanpa `rua` |
| `auth.ideaven.biz.id` / `send.auth` | TXT langsung | NODATA | Inherited via organisasi (RFC 7489 §6.6.3) |

Catatan:
- Sebelum Proxy Status diubah ke DNS Only, CNAME `rsend`/`send` tidak terlihat publik (NODATA). Sekarang terlihat.
- SPF tidak hilang; SPF terverifikasi di target CNAME. Evaluasi harus mengikuti CNAME, bukan query TXT di hostname sumber.
- DKIM terverifikasi di `resend._domainkey.auth.ideaven.biz.id`.
- DMARC subdomain `_dmarc.auth` belum ada. Organisasi `_dmarc.ideaven.biz.id` memakai `p=none` tanpa `rua`, sehingga subdomain mewarisi `p=none` dan tidak ada laporan. Rekomendasi (belum diterapkan, butuh persetujuan): tambah `_dmarc.auth.ideaven.biz.id TXT "v=DMARC1; p=none; rua=mailto:dmarc@ideaven.biz.id"`, lalu naikkan ke quarantine/reject setelah laporan bersih.
- DNS produksi tidak diubah.

## 3. Callback URL yang harus didaftarkan (berdasarkan kode aktual)

`{BASE}` = nilai `API_OAUTH_REDIRECT_BASE` (origin publik Go API, tanpa slash akhir).
Route terdaftar di `apps/api/internal/server/server.go`:
`/api/auth/oauth/{provider}/authorize` dan `/api/auth/oauth/{provider}/callback`.

| Provider | Callback URL (daftarkan ini) | Scope |
|----------|------------------------------|-------|
| Google | `{BASE}/api/auth/oauth/google/callback` | `openid profile email` |
| GitHub | `{BASE}/api/auth/oauth/github/callback` | `read:user user:email` |
| GitLab | `{BASE}/api/auth/oauth/gitlab/callback` | `read_user email profile` |

Catatan penting:
- Callback adalah endpoint Go API, bukan URL frontend.
- Frontend hanya memulai login melalui `{BASE}/api/auth/oauth/{provider}/authorize` dan menerima redirect balik dari API.
- `APP_URL` adalah origin frontend untuk redirect setelah login (mis. `https://ideaven.biz.id`).
- Provider hanya aktif bila client ID dan secret terisi. Endpoint publik `GET /api/auth/oauth/providers` mengembalikan flag boolean; tombol UI dinonaktifkan untuk provider yang belum dikonfigurasi.

### Langkah pendaftaran singkat

Google (Google Cloud Console):
1. OAuth consent screen: isi nama aplikasi, domain, scope `openid`, `profile`, `email`.
2. Credentials → OAuth client ID → Web application.
3. Authorized redirect URIs: tambahkan `{BASE}/api/auth/oauth/google/callback`.
4. Salin Client ID/Secret ke `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`.

GitHub (Developer settings → OAuth Apps):
1. New OAuth App.
2. Homepage URL: `APP_URL`; Authorization callback URL: `{BASE}/api/auth/oauth/github/callback`.
3. Salin Client ID; generate Client Secret.
4. Backend meminta `/user` dan `/user/emails`; email publik di `/user` tidak dianggap bukti verifikasi.

GitLab (User settings → Applications):
1. New application.
2. Redirect URI: `{BASE}/api/auth/oauth/gitlab/callback`.
3. Scopes: `read_user`, `email`, `profile`; centang Confidential.
4. Salin Application ID dan Secret ke `GITLAB_CLIENT_ID` dan `GITLAB_CLIENT_SECRET`.

## 4. Resend (email verification dan password reset)

- Domain terverifikasi di Resend: `auth.ideaven.biz.id`, region `ap-northeast-1`.
- DKIM Verified, SPF Verified (via CNAME target), DMARC `not_started` (lihat §2).
- Sender yang direkomendasikan: `IDEAVEN <no-reply@auth.ideaven.biz.id>`.
- Alur yang didukung: registrasi, kirim ulang verifikasi, ganti email, lupa password.
- Token sekali pakai, masa berlaku 24 jam (verifikasi) / 1 jam (reset), disimpan sebagai hash HMAC.
- Kegagalan kirim mengembalikan HTTP 503 `EMAIL_DELIVERY_UNAVAILABLE` dan mencabut token yang tidak terkirim; tidak ada klaim sukses palsu.
- LogMailer hanya untuk development lokal; staging/production wajib Resend valid atau fail startup / fail-closed 503.
- Pengiriman live belum diuji karena key belum tersedia.

## 5. Deferment verifikasi telepon

SMS verification tidak digunakan pada peluncuran IDEAVEN.

- Tidak ada vendor SMS yang diintegrasikan.
- Fondasi OTP, SMSProvider, migration 066, dan security tests tetap dipertahankan.
- Pendaftaran telepon dan UI verifikasi telepon dinonaktifkan untuk pengguna melalui konfigurasi:
  - Backend: `PHONE_VERIFICATION_ENABLED` (default `false`) di `config.Config`; endpoint `/api/auth/phone/send` dan `/api/auth/phone/verify` mengembalikan 503 `PHONE_VERIFICATION_DISABLED`.
  - Frontend: `NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED` (default `false`); field telepon pada form registrasi, opsi verifikasi telepon, blok verifikasi telepon di Settings → Security, dan halaman `/verify-phone` disembunyikan/dinonaktifkan.
- Login dengan username atau email tetap tersedia.
- Login telepon hanya untuk akun dengan nomor yang sudah terverifikasi (ditegakkan oleh `FindByPhone` yang mensyaratkan `phone_verified=TRUE`).
- Nomor yang belum terverifikasi tidak dapat digunakan untuk login.
- UI tidak menampilkan pesan bahwa SMS berhasil dikirim; pesan sukses hanya muncul setelah pengiriman benar-benar berhasil, dan pada mode deferred UI tersembunyi.
- Fitur dapat diaktifkan kembali melalui konfigurasi setelah vendor SMS dipilih dan adapter diuji.

## 6. Checklist environment variables untuk staging

Status diperiksa tanpa membaca atau mencetak nilai (hanya keberadaan key).

### Sudah ada di environment lokal (`apps/api/.env`)

- `API_ENV`
- `API_DEV_ADMIN`
- `PORT`
- `API_ADDR`
- `DATABASE_URL`
- `API_ALLOWED_ORIGINS`
- `APP_URL`

### Belum tersedia (blocker staging)

- `API_OAUTH_REDIRECT_BASE`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
- `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`
- `RESEND_ENABLED`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- `SESSION_SECRET`
- `API_TRUSTED_PROXIES`
- `APP_URL` HTTPS (saat ini HTTP localhost)
- `API_ALLOWED_ORIGINS` HTTPS (saat ini HTTP localhost)
- `PHONE_VERIFICATION_ENABLED` (tetap `false` untuk launch)
- Frontend: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED`

### Konfigurasi yang wajib untuk staging

```env
API_ENV=staging
API_OAUTH_REDIRECT_BASE=https://api.<staging-host>
APP_URL=https://<staging-frontend>
SESSION_SECRET=<openssl rand -hex 32>
API_ALLOWED_ORIGINS=https://<staging-frontend>
API_TRUSTED_PROXIES=<proxy CIDR>
RESEND_ENABLED=true
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=IDEAVEN <no-reply@auth.ideaven.biz.id>
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
GITLAB_CLIENT_ID=...
GITLAB_CLIENT_SECRET=...
PHONE_VERIFICATION_ENABLED=false
NEXT_PUBLIC_SITE_URL=https://<staging-frontend>
NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED=false
```

## 7. Staging readiness dan blocker yang tersisa

Belum siap untuk uji live. Blocker:

1. Credential OAuth Google, GitHub, GitLab belum tersedia dan belum didaftarkan di dashboard provider.
2. `RESEND_API_KEY` dan `RESEND_FROM_EMAIL` belum tersedia; pengiriman email live belum diuji.
3. Host staging (API + frontend) dengan HTTPS dan cookie Secure belum tersedia.
4. `SESSION_SECRET` eksplisit belum diatur.
5. `API_ALLOWED_ORIGINS` dan `APP_URL` masih localhost/HTTP; staging menolak non-HTTPS/localhost.
6. `API_TRUSTED_PROXIES` belum diatur (rate limiter per-IP di belakang proxy).
7. Migrasi 066 dan 067 belum dijalankan di database staging (backup dulu).
8. DMARC subdomain `_dmarc.auth` belum ada; organisasi hanya `p=none` tanpa `rua`.
9. CNAME Resend perlu diverifikasi di dashboard Cloudflare/Resend karena sebelumnya tersembunyi oleh proxy (sekarang terlihat, perlu konfirmasi status Verified di dashboard).
10. Vendor SMS belum dipilih; phone verification tetap deferred.

### Langkah setelah staging aktif

- Jalankan migrasi 066/067 di salinan staging (backup dulu).
- Smoke test OAuth Google/GitHub/GitLab (callback URL sesuai §3).
- Smoke test Resend live (registrasi, kirim ulang, ganti email, lupa password) dan cek dashboard delivered/bounced.
- Verifikasi HTTPS/HSTS, cookie Secure, rate limit di belakang proxy, dan log tidak membocorkan token.
- Konfirmasi CNAME `rsend`/`send` dan MX di dashboard Resend.
- Putuskan DMARC subdomain + `rua`.

## 8. Yang sudah diverifikasi (lokal)

- `go build ./...` lulus.
- `go test` untuk `config`, `email`, `dnsaudit`, `auth`, `server` lulus (auth ~53 detik).
- `pnpm --filter @ideaven/web check` lulus (tsc --noEmit).
- `pnpm --filter @ideaven/web test` lulus (13 file / 226 test).

Tidak ada commit, push, deploy, perubahan DNS, atau pengiriman email/SMS. Perubahan tetap uncommitted di working tree.
