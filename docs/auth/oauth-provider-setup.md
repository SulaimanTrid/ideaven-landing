# OAuth Provider Setup — Google, GitHub, GitLab, Discord, Facebook

Backend Go mengelola seluruh alur OAuth. Frontend hanya memulai login
(`/api/auth/oauth/{provider}/authorize`) dan menerima session cookie HttpOnly
setelah callback. Client secret dan access token tidak pernah dikirim ke
frontend.

## Status provider

| Provider | Implementasi | Siap untuk sign-in akun baru | Diuji mock/httptest | Diuji live |
|----------|--------------|------------------------------|---------------------|------------|
| Google | Selesai (PKCE + state) | Ya, bila credential lengkap | Ya | Belum — credential belum ada |
| GitHub | Selesai (PKCE + state) | Ya, bila credential lengkap | Ya | Belum — credential belum ada |
| GitLab | Selesai (PKCE + state) | Ya, bila credential lengkap | Ya | Belum — credential belum ada |
| Discord | Selesai (PKCE + state) | Ya, bila credential lengkap (`verified=true`) | Ya (fetch profil) | Belum |
| Facebook | Graph API `v27.0` | **Tidak** — Graph API email bukan bukti terverifikasi | Ya (fetch profil) | Belum |

Aturan readiness di server (`service.go`):

- `OAuthConfigured()` hanya `true` bila provider punya **pasangan** Client ID
  + Client Secret lengkap **dan** `oauthProviderSignInReady(provider)` true.
- `oauthProviderSignInReady` true untuk Google, GitHub, GitLab, Discord;
  **false** untuk Facebook sampai Graph API memberi bukti email terverifikasi.
- `GET /api/auth/oauth/providers` memakai `OAuthConfigured()` per provider,
  jadi tombol UI dan flag selalu akurat. Credential saja tidak cukup untuk
  mengaktifkan Facebook.
- Facebook `v18.0` sudah kedaluwarsa. Dialog, token exchange, dan profil
  memakai konstanta `facebookGraphAPIVersion = "v27.0"`.
- Login Facebook untuk akun lama yang sudah tertaut tetap berjalan lewat
  jalur legacy; pembuatan akun baru/penautan ditolak karena
  `EmailVerified=false`.

## Callback URL yang harus didaftarkan

`{BASE}` adalah nilai `API_OAUTH_REDIRECT_BASE` (origin publik Go API, tanpa
slash di akhir). Contoh produksi: `https://api.ideaven.biz.id`; contoh lokal:
`http://localhost:8090`.

| Provider | Authorize URL | Callback URL (daftarkan ini) | Scope |
|----------|---------------|------------------------------|-------|
| Google | `{BASE}/api/auth/oauth/google/authorize` | `{BASE}/api/auth/oauth/google/callback` | `openid profile email` |
| GitHub | `{BASE}/api/auth/oauth/github/authorize` | `{BASE}/api/auth/oauth/github/callback` | `read:user user:email` |
| GitLab | `{BASE}/api/auth/oauth/gitlab/authorize` | `{BASE}/api/auth/oauth/gitlab/callback` | `read_user email profile` |
| Discord | `{BASE}/api/auth/oauth/discord/authorize` | `{BASE}/api/auth/oauth/discord/callback` | `identify email` |
| Facebook (legacy) | `{BASE}/api/auth/oauth/facebook/authorize` | `{BASE}/api/auth/oauth/facebook/callback` | `email public_profile` |

Untuk pengujian lokal, daftarkan:

- `http://localhost:8090/api/auth/oauth/google/callback`
- `http://localhost:8090/api/auth/oauth/github/callback`
- `http://localhost:8090/api/auth/oauth/gitlab/callback`
- `http://localhost:8090/api/auth/oauth/discord/callback`
- `http://localhost:8090/api/auth/oauth/facebook/callback`

Catatan: callback adalah endpoint **Go API**, bukan URL frontend. Frontend
hanya redirect ke authorize URL dan menerima redirect balik dari API.

## Environment variables (server-side saja)

```env
API_OAUTH_REDIRECT_BASE=http://localhost:8090
APP_URL=http://localhost:3000
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITLAB_CLIENT_ID=
GITLAB_CLIENT_SECRET=
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
FACEBOOK_CLIENT_ID=
FACEBOOK_CLIENT_SECRET=
```

Isi credential hanya di file environment server (`.env` lokal atau secret
manager produksi), **jangan** di Git, frontend, chat, atau log. File
`.env.example` hanya berisi nama variabel kosong.

## Langkah pendaftaran provider

### Google (Google Cloud Console)

1. APIs & Services → OAuth consent screen; isi nama aplikasi, domain, dan
   scope `openid`, `profile`, `email`.
2. APIs & Services → Credentials → Create credentials → OAuth client ID →
   **Web application**.
3. Authorized redirect URIs: tambahkan `{BASE}/api/auth/oauth/google/callback`.
4. Salin Client ID dan Client Secret ke `GOOGLE_CLIENT_ID` dan
   `GOOGLE_CLIENT_SECRET`.

### GitHub (Developer settings → OAuth Apps)

1. Settings → Developer settings → OAuth Apps → New OAuth App.
2. Homepage URL: `APP_URL`; Authorization callback URL:
   `{BASE}/api/auth/oauth/github/callback`.
3. Salin Client ID; generate Client Secret di halaman yang sama.
4. Backend meminta `/user` untuk identitas publik dan `/user/emails` untuk
   email primary+verified. Email publik di `/user` tidak dianggap bukti.

### GitLab.com (User settings → Applications)

1. Preferences → Applications → New application.
2. Redirect URI: `{BASE}/api/auth/oauth/gitlab/callback`.
3. Scopes: `read_user`, `email`, `profile`; centang **Confidential**.
4. Salin Application ID (`GITLAB_CLIENT_ID`) dan Secret (`GITLAB_CLIENT_SECRET`).

### Discord (Developer Portal → OAuth2)

1. Applications → pilih aplikasi → OAuth2.
2. Redirects: tambahkan `{BASE}/api/auth/oauth/discord/callback`.
3. Salin Client ID dan Client Secret ke `DISCORD_CLIENT_ID` /
   `DISCORD_CLIENT_SECRET`.
4. Backend hanya menerima profil dengan `verified=true`.

### Facebook (Meta for Developers) — legacy only

1. App → Facebook Login → Settings; tambahkan redirect URI
   `{BASE}/api/auth/oauth/facebook/callback`.
2. Backend memakai Graph API `v27.0`. Provider ini **tidak** diaktifkan untuk
   sign-in akun baru oleh `OAuthConfigured()`.

## Fitur keamanan yang diterapkan

- **State CSRF**: nonce acak 16 byte disimpan di cookie HttpOnly
  `oauth_state` (Path `/api/auth/oauth`, 5 menit, SameSite=Lax, Secure di
  production). Callback membandingkan query `state` secara constant-time dan
  menghapus cookie setelah dipakai.
- **PKCE S256**: authorize membuat `code_verifier` acak; `code_challenge`
  dikirim ke provider; verifier disimpan di cookie HttpOnly `oauth_verifier`
  dan wajib ada saat callback (`token` exchange memakai `VerifierOption`).
- **Validasi identitas resmi**:
  - Google: `verified_email` / `email_verified` harus `true`.
  - GitHub: email diambil dari `/user/emails` dan harus primary+verified
    (fallback: verified lain); `/user.email` tidak dipakai sebagai bukti.
  - GitLab: `confirmed_at` tidak kosong atau `email_verified=true`.
  - Discord: field `verified=true`. Facebook: tidak dianggap terverifikasi.
- **Tidak ada auto-merge berdasarkan email.** Jika provider mengembalikan
  email terverifikasi yang sama dengan akun lokal yang belum tertaut, callback
  tidak menautkan otomatis. Backend membuat token pending link sekali pakai
  (disimpan sebagai selector + HMAC hash di `oauth_pending_links`, TTL 15
  menit) lalu redirect ke `/link-account?token=...&provider=...`. User harus
  membuktikan kepemilikan akun lokal dengan password akun tersebut
  (`POST /api/auth/oauth/link/complete`). Akun OAuth-only tanpa password harus
  menautkan dari Settings saat sudah login.
- **Linking saat sudah login**: dari Settings → Security → Connected accounts,
  tombol Connect memakai `?intent=link`. Callback mensyaratkan session valid
  dan provider identity terverifikasi sebelum menautkan ke user session.
- **Unique mapping**: `(provider, provider_user_id)` unik di
  `provider_accounts`; konflik dengan user lain → 409.
- **Token provider tidak disimpan/diekspos.** Alur baru tidak memanggil
  `UpdateProviderTokens`; access/refresh token provider tidak pernah masuk
  response JSON. Kolom lama tetap ada agar data lama tidak rusak.
- **Tidak ada secret di log/response**: error callback hanya berisi kode
  generik; client secret, code, verifier, dan token tidak ditulis ke log atau
  response API.
- **Open redirect dicegah**: `next` divalidasi di server dengan
  `sanitizeNextPath` (hanya path diawali `/` dan bukan `//`, tanpa backslash /
  newline); fallback `/dashboard` atau `/settings/security`.
- **Rate limit**: authorize 20/menit per IP, callback 30/menit per IP;
  `link/complete` 10/menit per IP ditambah limit token 10/5 menit. Sejak
  migration 067 semua limiter disimpan di PostgreSQL sehingga berlaku lintas
  instance API; identifier/token di-hash sebelum disimpan.
- **Email provider terverifikasi saat buat akun baru**: user baru dari OAuth
  langsung `email_verified=true` hanya karena provider memberi bukti; password
  hash kosong (tidak bisa login password).

## Endpoint terkait

| Method | Path | Fungsi |
|--------|------|--------|
| GET | `/api/auth/oauth/providers` | Flag provider yang siap (publik) |
| GET | `/api/auth/oauth/{provider}/authorize` | Mulai login (atau `?intent=link` saat login) |
| GET | `/api/auth/oauth/{provider}/callback` | Callback provider |
| POST | `/api/auth/oauth/link/complete` | Selesaikan pending link dengan password akun lokal |
| GET | `/api/auth/account/providers` | Daftar provider tertaut (butuh session) |
| DELETE | `/api/auth/account/providers/{provider}` | Putuskan provider; ditolak jika itu satu-satunya metode login |

## Cara uji live setelah credential diisi

1. Isi pasangan Client ID + Secret di environment server. Jangan kirim ke chat.
2. Set `API_OAUTH_REDIRECT_BASE=http://localhost:8090`, `APP_URL=http://localhost:3000`.
3. Jalankan Go API (`apps/api`) dan web (`apps/web`).
4. Buka `GET http://localhost:8090/api/auth/oauth/providers` dan pastikan flag
   provider yang credential-nya lengkap bernilai `true`, Facebook tetap `false`.
5. Klik tombol provider di halaman login; selesaikan consent; pastikan
   redirect ke `/dashboard` dan session cookie HttpOnly terbentuk.
6. Uji dari Settings → Connected accounts (`?intent=link`) dengan akun yang
   sudah login.
7. Uji negatif: ubah `state` di callback → harus ditolak; hapus cookie
   `oauth_verifier` → harus ditolak.

## Keterbatasan dan hal yang belum teruji

- Login live ke Google/GitHub/GitLab/Discord belum diuji karena credential
  belum ada. Yang teruji: authorize URL memuat state + PKCE, callback menolak
  state salah dan verifier hilang, profil provider diparse dari fixture
  httptest termasuk bukti verifikasi email, alur pending link + password diuji
  terhadap PostgreSQL test, dan Facebook memakai Graph API `v27.0` serta tidak
  aktif meski credential terisi.
- Dua tab OAuth bersamaan tetap berbagi cookie `oauth_*` (tab kedua menimpa
  state tab pertama); selesaikan satu alur dalam satu waktu.
- Email akun lokal yang berubah tidak mengubah `provider_email` pada link lama.
- Facebook tidak dipakai untuk pembuatan akun baru karena Graph API email
  bukan bukti verifikasi.
