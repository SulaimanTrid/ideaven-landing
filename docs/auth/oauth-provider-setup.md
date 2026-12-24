# OAuth Provider Setup — Google, GitHub, GitLab

Backend Go mengelola seluruh alur OAuth. Frontend hanya memulai login
(`/api/auth/oauth/{provider}/authorize`) dan menerima session cookie HttpOnly
setelah callback. Client secret dan access token tidak pernah dikirim ke
frontend.

## Status

| Provider | Implementasi | Diuji mock/httptest | Diuji live |
|----------|--------------|---------------------|------------|
| Google | Selesai (PKCE + state) | Ya | Belum — credential belum ada |
| GitHub | Selesai (PKCE + state) | Ya | Belum — credential belum ada |
| GitLab | Selesai (PKCE + state) | Ya | Belum — credential belum ada |
| Facebook (legacy) | Dipertahankan untuk akun lama | Ya (fetch profil) | Belum |
| Discord (legacy) | Dipertahankan untuk akun lama | Ya (fetch profil) | Belum |

## Callback URL yang harus didaftarkan

`{BASE}` adalah nilai `API_OAUTH_REDIRECT_BASE` (origin publik Go API, tanpa
slash di akhir). Contoh produksi: `https://api.ideaven.biz.id`; contoh lokal:
`http://localhost:8090`.

| Provider | Authorize URL | Callback URL (daftarkan ini) | Scope |
|----------|---------------|------------------------------|-------|
| Google | `{BASE}/api/auth/oauth/google/authorize` | `{BASE}/api/auth/oauth/google/callback` | `openid profile email` |
| GitHub | `{BASE}/api/auth/oauth/github/authorize` | `{BASE}/api/auth/oauth/github/callback` | `read:user user:email` |
| GitLab | `{BASE}/api/auth/oauth/gitlab/authorize` | `{BASE}/api/auth/oauth/gitlab/callback` | `read_user email profile` |

Catatan: callback adalah endpoint **Go API**, bukan URL frontend. Frontend
hanya redirect ke authorize URL dan menerima redirect balik dari API.

## Environment variables (server-side saja)

```env
API_OAUTH_REDIRECT_BASE=https://api.ideaven.example
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITLAB_CLIENT_ID=
GITLAB_CLIENT_SECRET=
APP_URL=https://ideaven.example
```

Opsional legacy: `FACEBOOK_CLIENT_ID/SECRET`, `DISCORD_CLIENT_ID/SECRET`.
Provider hanya aktif bila client ID **dan** secret terisi; endpoint publik
`GET /api/auth/oauth/providers` mengembalikan flag boolean, dan tombol di UI
dinonaktifkan untuk provider yang belum dikonfigurasi.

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
- **Open redirect dicegah**: `next` divalidasi di server dengan
  `sanitizeNextPath` (hanya path diawali `/` dan bukan `//`, tanpa backslash /
  newline); fallback `/dashboard` atau `/settings/security`.
- **Rate limit**: authorize 20/menit per IP, callback 30/menit per IP; `link/complete` 10/menit per IP ditambah limit token 10/5 menit. Sejak migration 067 semua limiter disimpan di PostgreSQL sehingga berlaku lintas instance API; identifier/token di-hash sebelum disimpan.
- **Email provider terverifikasi saat buat akun baru**: user baru dari OAuth
  langsung `email_verified=true` hanya karena provider memberi bukti; password
  hash kosong (tidak bisa login password).

## Endpoint terkait

| Method | Path | Fungsi |
|--------|------|--------|
| GET | `/api/auth/oauth/providers` | Flag provider yang dikonfigurasi (publik) |
| GET | `/api/auth/oauth/{provider}/authorize` | Mulai login (atau `?intent=link` saat login) |
| GET | `/api/auth/oauth/{provider}/callback` | Callback provider |
| POST | `/api/auth/oauth/link/complete` | Selesaikan pending link dengan password akun lokal |
| GET | `/api/auth/account/providers` | Daftar provider tertaut (butuh session) |
| DELETE | `/api/auth/account/providers/{provider}` | Putuskan provider; ditolak jika itu satu-satunya metode login |

## Keterbatasan dan hal yang belum teruji

- Login live ke Google/GitHub/GitLab belum diuji karena credential belum ada.
  Yang teruji: authorize URL memuat state + PKCE, callback menolak state salah
  dan verifier hilang, profil provider diparse dari fixture httptest termasuk
  bukti verifikasi email, dan alur pending link + password diuji terhadap
  PostgreSQL test.
- Dua tab OAuth bersamaan tetap berbagi cookie `oauth_*` (tab kedua menimpa
  state tab pertama); selesaikan satu alur dalam satu waktu.
- Email akun lokal yang berubah tidak mengubah `provider_email` pada link lama.
- Facebook/Discord bukan bagian dari tiga provider yang diwajibkan; keduanya
  dipertahankan untuk kompatibilitas akun lama dan tidak dipakai untuk
  pembuatan akun baru karena tidak ada bukti verifikasi email.
