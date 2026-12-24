# Audit Autentikasi IDEAVEN (Sebelum Implementasi)

Tanggal audit: 23 Desember 2026. Lingkup: Go API (`apps/api`), PostgreSQL
migration, OAuth, UI Next.js (`apps/web`), test, dan keberadaan environment
variables. Nilai `.env`, API key, client secret, dan credential lain **tidak
dibaca atau ditampilkan** — hanya nama variabel yang diperiksa.

## 1. Ringkasan kondisi awal

Sistem autentikasi sudah berjalan di Go API dan dipakai frontend. Tidak ada
rencana migrasi ke Clerk, Auth0, Supabase Auth, atau penyedia eksternal lain.
Implementasi baru dibangun sebagai hardening dan penambahan fitur di atas
sistem yang sama, tanpa sistem autentikasi kedua.

### Yang sudah ada dan dipertahankan

| Area | Kondisi awal |
|------|--------------|
| Password | Argon2id PHC (`m=65536,t=2,p=1`), salt acak 16 byte, verifikasi constant-time, hash parameter dibaca dari string tersimpan. |
| Session | Token `selector.verifier`; database hanya menyimpan selector + `sha256(HMAC(secret, verifier))`. Cookie `ideaven_session` HttpOnly, SameSite=Lax, Secure di production, Path `/`, TTL 7 hari, sliding expiry. |
| Login | Identifier tunggal berisi email atau username. Email dicocokkan case-insensitive (`lower(email)`). Pesan gagal seragam `INVALID_CREDENTIALS`; timing disamakan dengan dummy hash. |
| Register | Email + username + password (opsional display name), pre-check duplikat + unique index, langsung membuat session dan mengirim email verifikasi. |
| Verifikasi email | Tabel `email_verification_tokens` (selector, HMAC verifier, expiry, used_at), token sekali pakai, endpoint verify + resend. |
| Reset password | Tabel `password_reset_tokens`, token sekali pakai, response seragam (anti-enumeration), reset mencabut semua session. |
| Email | Package `internal/email` memakai Resend Go SDK resmi `github.com/resend/resend-go/v4` (sudah ada di `go.mod`), template HTML + plaintext, idempotency key = selector token. Default lama: `RESEND_ENABLED=false`, `FromEmail=noreply@auth.ideaven.biz.id`, `LogMailer` mencetak link verifikasi ke log. |
| OAuth | Provider Google, Facebook, Discord, GitHub, GitLab. Endpoint `/api/auth/oauth/{provider}/authorize` dan `/callback`. State nonce di cookie HttpOnly `oauth_state` (5 menit), dicek terhadap query `state`. Tabel `provider_accounts` dengan unique index `(provider, provider_user_id)`. |
| Proteksi lain | Rate limiter per-IP untuk register/login/email/OAuth, `decodeJSON` strict (Content-Type JSON, batas 4 KB, tolak field asing), middleware `OriginGuard` + CORS credentialed, security headers. |
| Frontend | Halaman `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`; komponen `PasswordInput` dengan show/hide; tombol sosial ikon; `AuthProvider` memakai cookie session; `/settings/security` berisi status email + resend + ganti password. |
| Migration | `001_users`, `002_sessions`, `003_auth_tokens`, `004_profile_bio`, `021_user_locale`, `065_oauth_provider_accounts` (semua additive). |

### Environment variables yang ada (nama saja, tanpa nilai)

- `apps/api/.env` (local): `API_ADDR`, `API_ALLOWED_ORIGINS`, `API_DEV_ADMIN`,
  `API_ENV`, `APP_URL`, `DATABASE_URL`, `PORT`.
- `.env.local` (root): `VERCEL_OIDC_TOKEN`.
- Tidak ada `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SESSION_SECRET`,
  `GOOGLE_*`, `GITHUB_*`, `GITLAB_*`, `API_OAUTH_REDIRECT_BASE` di environment
  lokal saat audit. Semua nilainya belum dikonfigurasi.
- `apps/api/.env.example` sudah mendokumentasikan `RESEND_*`, `YANDEX_*`, dan
  konfigurasi dasar; variabel OAuth dan SMS belum ada di file contoh.

## 2. Celah dan risiko yang ditemukan

1. **Login belum menerima nomor telepon.** Hanya email/username; belum ada
   kolom phone, E.164, atau status verifikasi.
2. **Email change belum ada.** Email dianggap immutable; belum ada token yang
   mengikat alamat baru.
3. **OAuth otomatis menggabungkan akun berdasarkan email.** Jika provider
   mengembalikan email yang sama dengan akun lokal, provider langsung
   ditautkan tanpa membuktikan kepemilikan akun lokal — risiko account
   takeover jika email provider tidak benar-benar terverifikasi.
4. **Bukti verifikasi email provider belum divalidasi.** Google `verified_email`
   tidak dibaca; GitHub hanya membaca `email` publik dari `/user` (bukan
   `/user/emails` primary+verified); GitLab tidak memeriksa `confirmed_at`;
   Discord tidak memeriksa `verified`; Facebook tidak punya bukti.
5. **PKCE belum dipakai.** Authorize hanya memakai state; tidak ada
   `code_challenge` S256/verifier. Scope OAuth juga seragam (`openid profile
   email`) sehingga tidak cocok untuk GitHub/GitLab/Discord.
6. **Open redirect pada `next`.** Callback memakai query `next` dari cookie
   tanpa validasi path same-site di server; frontend punya `safeNextPath`,
   tetapi server tetap harus menolak `//evil` / URL absolut.
7. **Token akses/refresh provider disimpan.** Alur lama memanggil
   `UpdateProviderTokens` ke database; login hanya butuh identitas, bukan token
   provider.
8. **`LogMailer` mencetak link/token ke log.** Link memuat token mentah; ini
   melanggar aturan “token tidak boleh muncul di log”.
9. **Resend butuh flag tambahan.** `RESEND_API_KEY` saja tidak mengaktifkan
   pengiriman karena masih digating `RESEND_ENABLED=true`; default sender juga
   belum `no-reply@`.
10. **Belum ada rate limit per-akun untuk OTP/resend** selain limiter per-IP;
    OTP SMS belum ada sama sekali.
11. **Belum ada pengelolaan provider tertaut** untuk user yang sudah login
    (daftar/putuskan) dan belum ada halaman konfirmasi linking.
12. **Test DB default tidak cocok dengan credential lokal.** `ideaven:ideaven`
    gagal autentikasi; integration test otomatis skip bila database tidak
    tersedia. Pada verifikasi, test dijalankan dengan database scratch
    `ideaven_test` yang diturunkan dari `DATABASE_URL` lokal (bukan database
    produksi).

## 3. Migration dan skema awal (dipertahankan)

- `users`: id UUID, email, username, password_hash, display_name, avatar_url,
  bio, locale, email_verified, created_at, updated_at, last_login_at; unique
  index `users_email_key (lower(email))`, `users_username_key (lower(username))`.
- `sessions`: selector unik, verifier_hash, expires_at, last_seen_at.
- `password_reset_tokens`, `email_verification_tokens`: user_id, selector,
  verifier_hash, expires_at, used_at.
- `provider_accounts`: user_id, provider, provider_user_id, provider_email,
  access_token, refresh_token, token_expires_at; unique index
  `provider_accounts_provider_user_idx (provider, provider_user_id)`.

Semua perubahan baru dibuat sebagai migration additive
`066_auth_hardening.sql`; tidak ada kolom/tabel/data lama yang dihapus atau
diubah. Password hash, session, token, dan provider link yang ada tetap valid.

## 4. Konfigurasi test yang ditemukan

- Go: unit test `auth` (password, token, validate, oauth mock), integration test
  `auth_test` (butuh PostgreSQL, skip bila DB tidak tersedia), test `email`
  (idempotency key), test lain per package.
- Web: Vitest + jsdom; 12 file / 222 test sebelum pekerjaan ini (menjadi 226
  setelah test validasi registrasi ditambahkan).
- Local PostgreSQL 17 service berjalan, tetapi user/password default test tidak
  valid; test DB scratch `ideaven_test` berhasil dibuat dari credential
  `DATABASE_URL` lokal.

## 5. Prinsip yang dipakai saat implementasi

- Satu sistem autentikasi Go API; tidak ada penyedia eksternal baru selain
  Resend (sudah ada) dan OAuth yang sudah ada.
- Migration additive; tidak menghapus user/password/session/provider account.
- Tidak mengubah Project IR atau engine App/2D/3D.
- Tidak ada breaking change API lama: field baru (`phone`, `phoneVerified`)
  additive; endpoint lama tetap; `apiKey` tidak relevan di paket ini.
- Tidak menyentuh database produksi, tidak deploy, tidak commit/push, tidak
  mengubah DNS, tidak membuat akun provider baru.
