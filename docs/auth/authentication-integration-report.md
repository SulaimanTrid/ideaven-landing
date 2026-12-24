# Laporan Integrasi Autentikasi IDEAVEN

Tanggal: 23 Desember 2026. Lingkup: penyempurnaan autentikasi Go API + Next.js
tanpa penyedia auth eksternal (tanpa Clerk/Auth0/Supabase Auth). Tidak ada
commit, push, deploy, perubahan DNS, atau akses ke database produksi.

## 1. Kondisi autentikasi sebelum implementasi

Detail lengkap ada di `docs/auth/authentication-audit.md`. Ringkasnya:

- Go API sudah memiliki Argon2id, session cookie HttpOnly/SameSite Lax/Secure
  di production, token selector+HMAC yang disimpan hash, login
  email/username, register, verifikasi email, reset password, dan OAuth
  Google/Facebook/Discord/GitHub/GitLab.
- Migration `001`, `002`, `003`, `004`, `021`, `065` sudah ada.
- Celah utama: belum ada login/verifikasi nomor telepon; belum ada ganti email;
  OAuth otomatis menautkan akun berdasarkan email tanpa bukti kepemilikan;
  bukti email terverifikasi provider tidak divalidasi; belum ada PKCE;
  `next` belum divalidasi di server; token provider disimpan; `LogMailer`
  mencetak link/token ke log; Resend butuh flag tambahan; belum ada pengelolaan
  provider tertaut.
- Environment lokal hanya berisi variabel dasar (`API_ENV`, `APP_URL`,
  `DATABASE_URL`, dll). Tidak ada key Resend, OAuth, maupun SMS. Nilai `.env`
  tidak dibaca/ditampilkan.

## 2. Perubahan backend dan frontend

### Backend Go (`apps/api`)

- `migrations/066_auth_hardening.sql` (additive): kolom `users.phone`,
  `users.phone_verified`, unique partial index phone; kolom
  `email_verification_tokens.pending_email`; tabel
  `phone_verification_otps`; tabel `oauth_pending_links`.
- `internal/auth/validate.go`: `NormalizeEmail` (trim + lowercase),
  `NormalizePhone`/`ValidatePhone` (E.164, terima spasi/tanda hubung/`00`),
  `DetectIdentifier` (username/email/telepon).
- `internal/auth/service.go`: register menerima phone opsional (disimpan
  unverified, unik); login satu field otomatis mendeteksi identifier; login
  telepon hanya lewat `FindByPhone` yang mensyaratkan `phone_verified=TRUE`;
  pesan gagal login seragam; verifikasi email menerapkan `pending_email`;
  resend memakai email pending; helper OAuth baru.
- `internal/auth/account.go`: `ChangeEmail` (wajib password bila akun punya
  password, cek duplikat, kirim verifikasi ke alamat baru, terapkan setelah
  token dikonsumsi).
- `internal/auth/phone.go`: OTP 6 digit CSPRNG, hash HMAC ber-secret, expiry 10
  menit, maks 5 percobaan, cooldown kirim ulang 60 detik per akun, provider
  `sms.Provider`; response/log tidak memuat kode; 503 `SMS_NOT_CONFIGURED`
  bila provider belum ada.
- `internal/sms/sms.go`: interface `Provider`, `Unconfigured` (default
  production), `MockProvider` (hanya test).
- `internal/auth/oauth_flow.go`: PKCE S256 + state, validasi bukti email
  provider, tidak ada auto-link berbasis email, pending link token sekali pakai
  (hash tersimpan, TTL 15 menit), linking via password atau session yang sudah
  login, daftar/putuskan provider tertaut, sanitasi `next`, username unik
  dengan suffix acak.
- `internal/auth/service.go` OAuth: scope per provider (Google
  `openid profile email`, GitHub `read:user user:email`, GitLab
  `read_user email profile`), validasi `verified_email`/`confirmed_at`/
  `/user/emails` primary+verified/`verified`; tidak menyimpan token provider
  pada alur baru; `OAuthConfigured()`.
- `internal/auth/handler.go`: field `phone`/`phoneVerified` di SafeUser;
  endpoint baru: `POST /api/auth/change-email`, `POST /api/auth/phone/send`,
  `POST /api/auth/phone/verify`, `GET /api/auth/oauth/providers`,
  `POST /api/auth/oauth/link/complete`, `GET /api/auth/account/providers`,
  `DELETE /api/auth/account/providers/{provider}`; authorize menyimpan cookie
  state + PKCE verifier + intent; callback memakai perbandingan constant-time,
  cookies sekali pakai, redirect ke `/link-account` saat perlu konfirmasi.
- `internal/auth/mailer.go`: `LogMailer` tidak lagi mencetak link/token.
- `internal/email/resend.go`: default sender
  `no-reply@auth.ideaven.biz.id`; aktif otomatis bila `RESEND_API_KEY` ada
  (kecuali `RESEND_ENABLED=false`); `RESEND_FROM_EMAIL` dapat dikonfigurasi;
  tag env mengikuti `API_ENV`.
- `internal/server/server.go`: route baru + limiter (change-email/phone send
  5/menit, phone verify 10/menit, OAuth providers, link complete memakai limit
  login, account providers).
- `internal/user/store.go`, `internal/session/store.go`: kolom phone/phone
  verified, update email, list/delete provider account.
- `internal/httpx/httpx.go`: kode error `PHONE_TAKEN`, `SMS_NOT_CONFIGURED`,
  `LINK_NEEDS_SIGN_IN`, `OAUTH_LINK_REQUIRED`.
- `apps/api/.env.example`: dokumentasi Resend, OAuth, dan SMS.

### Frontend Next.js (`apps/web`)

- `types/auth.ts` + `lib/api.ts`: field `phone`/`phoneVerified`, tipe
  `LinkedProvider`, method API baru.
- `components/auth/login-form.tsx`: placeholder satu field
  `Username, email, atau nomor telepon`, tombol Google/GitHub/GitLab (plus
  legacy Facebook/Discord) dengan status konfigurasi dari API.
- `components/auth/register-form.tsx`: field nomor telepon opsional, pilihan
  verifikasi email (otomatis) dan verifikasi telepon SMS setelah registrasi;
  validasi E.164; redirect ke `/verify-phone`.
- `components/auth/verify-phone-form.tsx` + `app/verify-phone/page.tsx`:
  kirim OTP, input 6 digit, status loading/sukses/error termasuk pesan SMS
  belum dikonfigurasi.
- `components/auth/link-account-form.tsx` + `app/link-account/page.tsx`:
  konfirmasi linking dengan password akun lokal; pesan khusus bila akun perlu
  login lewat metode lama.
- `components/settings/security-identity.tsx`: status email + resend, form
  ganti email (email baru + password saat ini), status telepon + kirim/verifikasi
  OTP.
- `components/settings/connected-accounts.tsx`: daftar provider tertaut,
  tombol Connect Google/GitHub/GitLab, Disconnect.
- `app/settings/security/page.tsx`: section Connected accounts.
- `lib/i18n/dictionaries.ts`: key baru EN + ID, placeholder identifier sesuai
  permintaan.
- `components/auth/auth-validation.test.ts`: regression test validasi form
  registrasi (tanpa telepon, telepon valid, telepon salah, aturan lama).

## 3. Database migrations

Satu migration baru: `apps/api/migrations/066_auth_hardening.sql`. Sifatnya
additive:

- `ALTER TABLE users ADD COLUMN phone ...`, `phone_verified ...`
- `CREATE UNIQUE INDEX users_phone_key ON users (phone) WHERE phone <> ''`
- `ALTER TABLE email_verification_tokens ADD COLUMN pending_email ...`
- `CREATE TABLE phone_verification_otps (...)`
- `CREATE TABLE oauth_pending_links (...)`

Tidak ada tabel/kolom/data lama yang dihapus. Password hash, session, token,
dan provider account lama tetap dipakai. Migration sudah diuji pada database
test scratch `ideaven_test` (dibuat dari credential `DATABASE_URL` lokal,
bukan produksi).

## 4. Fitur yang berhasil diimplementasikan

- Login satu field untuk username, email, atau nomor telepon terverifikasi
  dengan password Argon2id yang sama.
- Nomor telepon opsional saat registrasi, disimpan E.164, wajib verified
  sebelum bisa login.
- Normalisasi email aman (trim + lowercase); kompatibel dengan akun lama.
- Pesan gagal login seragam; forgot/resend seragam (anti-enumeration).
- Verifikasi email via Resend (registrasi, kirim ulang, ganti email, reset
  password) dengan token acak hash, sekali pakai, expiry, rate limit per-IP.
- OTP SMS: 6 digit CSPRNG, hash, expiry, attempt cap, cooldown, rate limit;
  provider boundary `SMSProvider`; default production menolak dengan jelas;
  mock hanya test.
- Social login Google/GitHub/GitLab dengan state + PKCE, validasi bukti email
  resmi, unique mapping, login, explicit account linking (password/session),
  daftar dan putuskan provider.
- Tidak ada auto-merge akun hanya karena email sama; tidak ada secret/token
  provider ke frontend; tidak ada token mentah di database/log.
- UI login/registrasi/verifikasi email/verifikasi telepon/lupa-reset
  password/link akun/pengaturan keamanan, responsif mengikuti desain IDEAVEN,
  dengan loading/sukses/error/empty state.
- Endpoint dan API lama tetap kompatibel (field baru additive).

## 5. Hasil testing

Semua dijalankan nyata; tidak ada klaim live untuk provider yang belum punya
credential.

| Perintah | Hasil |
|----------|-------|
| `pnpm --filter @ideaven/web check` (`tsc --noEmit`) | Lulus (exit 0) |
| `pnpm --filter @ideaven/web build` | Lulus (exit 0); route `/verify-phone` dan `/link-account` ikut ter-build |
| `pnpm --filter @ideaven/web test` | 13 file, **226 test lulus** (sebelumnya 222; +4 test validasi registrasi) |
| `cd apps/api && go vet ./...` | Lulus (exit 0) |
| `go test -count=1 -p 1 ./internal/auth/... ./internal/email/... ./internal/config/... ./internal/database/... ./internal/middleware/... ./internal/server/... ./internal/user/... ./internal/session/... ./internal/sms/...` dengan `TEST_DATABASE_URL` = database scratch `ideaven_test` | Lulus semua; integration test PostgreSQL benar-benar berjalan (tidak skip) |

Cakupan test Go yang lulus:

- Unit test tanpa DB: normalisasi email, normalisasi/validasi E.164,
  deteksi identifier, OTP 6 digit CSPRNG, hash OTP terikat secret+nomor,
  provider unconfigured → `SMS_NOT_CONFIGURED`, mock hanya test, `LogMailer`
  tidak membocorkan token/link, konfigurasi provider, scope OAuth, PKCE di URL,
  sanitasi `next`, callback menolak state salah dan verifier hilang,
  `CompleteOAuthLink` menolak token rusak, config/template Resend (HTML +
  plaintext, sender default, enable saat key ada, explicit disable).
- Integration test (PostgreSQL): login username/email/nomor telepon, nomor
  unverified ditolak dengan pesan seragam, OTP cooldown/expiry/attempt cap,
  503 saat provider SMS tidak dikonfigurasi, ganti email wajib password dan
  verifikasi alamat baru, konflik email, akun Argon2id lama tetap login tanpa
  perubahan hash, OAuth email sama tidak auto-link dan hanya tertaut setelah
  password benar (token sekali pakai), email provider unverified ditolak tanpa
  membuat user, serta seluruh test integrasi autentikasi lama (register,
  login, session, reset password, verifikasi email, profile, ganti password)
  tetap lulus.

Catatan jujur: `go test ./...` penuh (semua package) dihentikan karena package
`internal/extension` (tidak diubah dalam pekerjaan ini) menggantung lebih dari
6 menit pada `extension.test.exe` di Windows. Package lain yang relevan dengan
pekerjaan ini sudah diuji dan lulus seperti tabel di atas. Run paralel tanpa
`-p 1` juga menyebabkan package saling truncate database test yang sama; itu
masalah harness test, bukan kegagalan kode.

## 6. Environment variables yang harus disiapkan

Server-side saja (nilai tidak pernah ditampilkan/dibaca di laporan ini):

```env
# Wajib production
API_ENV=production
DATABASE_URL=postgres://...
SESSION_SECRET=<hex >= 32 byte: openssl rand -hex 32>
APP_URL=https://ideaven.biz.id
API_ALLOWED_ORIGINS=https://ideaven.biz.id

# OAuth (Go API)
API_OAUTH_REDIRECT_BASE=https://api.ideaven.biz.id
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
GITLAB_CLIENT_ID=...
GITLAB_CLIENT_SECRET=...

# Resend
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=IDEAVEN <no-reply@auth.ideaven.biz.id>
# Opsional: RESEND_ENABLED=false (paksa mati), RESEND_REPLY_TO=...

# SMS: belum ada nama final, tergantung adapter vendor yang dipilih
# (lihat docs/auth/phone-verification-setup.md)
```

Tidak ada API key/client secret yang perlu diekspos ke frontend
(`NEXT_PUBLIC_*` tidak dipakai untuk auth).

## 7. Callback URL Google, GitHub, dan GitLab

`{BASE}` = `API_OAUTH_REDIRECT_BASE` (origin Go API publik, tanpa slash akhir).

- Google: `{BASE}/api/auth/oauth/google/callback`
- GitHub: `{BASE}/api/auth/oauth/github/callback`
- GitLab: `{BASE}/api/auth/oauth/gitlab/callback`

Contoh lokal (`API_OAUTH_REDIRECT_BASE=http://localhost:8090`):
`http://localhost:8090/api/auth/oauth/google/callback`, dan seterusnya.
Detail pendaftaran app + scope ada di `docs/auth/oauth-provider-setup.md`.

## 8. Status integrasi Resend

- SDK resmi Resend sudah dipakai (`github.com/resend/resend-go/v4`), template
  HTML + plaintext, sender default `IDEAVEN <no-reply@auth.ideaven.biz.id>`.
- Domain yang tersedia: `auth.ideaven.biz.id` (Verified, region
  `ap-northeast-1`, DKIM Verified, SPF Verified, DMARC `not_started`).
- Yang teruji: automated test config/template + test alur token email
  (captureMailer) pada PostgreSQL test. **Pengiriman live belum diuji** karena
  `RESEND_API_KEY` belum tersedia; tidak ada email sungguhan yang dikirim.
- DMARC belum aktif dan DNS produksi tidak diubah. Rekomendasi catatan DMARC
  ada di `docs/auth/resend-setup.md` dan harus menunggu persetujuan.
- Detail: `docs/auth/resend-setup.md`.

## 9. Kebutuhan penyedia SMS

- Interface `sms.Provider` sudah ada (`Name()` dan
  `SendVerificationCode(ctx, phone, code)`).
- Production default `Unconfigured` → `503 SMS_NOT_CONFIGURED`, tidak ada
  pengiriman palsu. `MockProvider` hanya untuk automated test.
- Vendor SMS belum dipilih. Environment variables yang dibutuhkan (perkiraan,
  belum dibaca kode): `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_API_SECRET`,
  `SMS_FROM_NUMBER`, `SMS_API_BASE_URL`, `SMS_WEBHOOK_SECRET` — nama final
  mengikuti vendor/adapter.
- Detail: `docs/auth/phone-verification-setup.md`.

## 10. Fitur yang belum dapat diuji atau masih butuh konfigurasi

1. **OAuth live** Google/GitHub/GitLab — credential belum ada; baru diuji
   dengan mock/httptest dan integration test PostgreSQL.
2. **Resend live** — API key belum ada; baru diuji automated/mock.
3. **SMS live** — belum ada vendor/adapter maupun credential; UI akan
   menampilkan `SMS_NOT_CONFIGURED` sampai dikonfigurasi.
4. **Uji visual/E2E browser** untuk halaman baru (`/verify-phone`,
   `/link-account`, perubahan form) belum dijalankan; verifikasi UI baru
   sebatas `tsc`, `next build` sukses, dan unit test validasi.
5. **Render email di klien nyata** (Gmail/Outlook) belum diuji.
6. **DMARC** belum selesai (`not_started`); DNS tidak diubah.
7. **Batasan diketahui**: dua tab OAuth bersamaan berbagi cookie `oauth_*`;
   email akun yang berubah tidak memperbarui `provider_email` link lama;
   Facebook/Discord legacy tidak dipakai untuk akun baru karena tanpa bukti
   verifikasi email.
8. **Package `internal/extension`** test menggantung di Windows saat full
   `go test ./...`; tidak terkait perubahan autentikasi dan tidak diubah.

Kesimpulan: seluruh scope autentikasi sudah diimplementasikan dan diuji
sebanyak yang memungkinkan tanpa credential live. Pekerjaan batch lain tidak
dimulai.
