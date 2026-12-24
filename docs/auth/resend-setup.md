# Resend Email Verification Setup

## Status integrasi

- Resend Go SDK resmi sudah dipakai: `github.com/resend/resend-go/v4 v4.15.0`
  (sudah ada di `go.mod`), dibungkus `apps/api/internal/email`.
- Implementasi selesai; pengiriman email **live belum diuji** karena
  `RESEND_API_KEY` belum tersedia di environment lokal.
- Test otomatis memakai template/config tanpa mengirim email sungguhan. Tidak
  ada email nyata yang dikirim selama pengerjaan.

## Konfigurasi domain yang tersedia (sesuai informasi pengguna)

| Item | Status |
|------|--------|
| Domain | `auth.ideaven.biz.id` |
| Status domain | Verified |
| Region | `ap-northeast-1` |
| DKIM | Verified |
| SPF | Verified |
| DMARC | `not_started` (belum selesai) |

DMARC belum aktif. Jangan mengubah DNS produksi tanpa persetujuan. Rekomendasi
catatan DMARC untuk ditambahkan nanti (setelah disetujui, belum diterapkan):

```
_dmarc.auth.ideaven.biz.id  TXT  "v=DMARC1; p=none; rua=mailto:dmarc@ideaven.biz.id"
```

Mulai dari `p=none` untuk memantau, lalu naikkan ke `p=quarantine`/`p=reject`
setelah laporan bersih.

## Environment variables

```env
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=IDEAVEN <no-reply@auth.ideaven.biz.id>
# Opsional:
#RESEND_ENABLED=false   # paksa mati walau key ada
#RESEND_REPLY_TO=
APP_URL=https://ideaven.biz.id
```

Perilaku:

- Jika `RESEND_API_KEY` terisi, email provider aktif otomatis; `RESEND_ENABLED=false`
  memaksa nonaktif. Jika key kosong, API memakai `LogMailer` development yang
  **tidak mengirim email** dan **tidak mencetak link/token ke log**.
- Sender default `IDEAVEN <no-reply@auth.ideaven.biz.id>`; `RESEND_FROM_EMAIL`
  dapat diisi alamat saja atau format `Nama <alamat>`.
- API key hanya dibaca server (`apps/api/internal/email/resend.go`), tidak
  pernah dikirim ke frontend atau disimpan di database.

## Alur email yang didukung

| Kejadian | Endpoint | Tujuan email | Token |
|----------|----------|--------------|-------|
| Registrasi | `POST /api/auth/register` | email akun | `/verify-email?token=...`, 24 jam |
| Kirim ulang verifikasi | `POST /api/auth/resend-verification` | email akun / email pending | 24 jam, menggantikan token lama |
| Ganti email | `POST /api/auth/change-email` | alamat baru | `/verify-email?token=...`, 24 jam |
| Lupa password | `POST /api/auth/forgot-password` | email akun | `/reset-password?token=...`, 1 jam |
| Ubah password | `POST /api/auth/reset-password` | — | token sekali pakai, cabut semua session |

Keamanan token:

- Token acak `selector.verifier`; database hanya menyimpan selector dan
  `sha256(HMAC(SESSION_SECRET, verifier))` — token mentah tidak pernah
  disimpan di database.
- Sekali pakai (atomic `UPDATE ... WHERE used_at IS NULL`), punya masa berlaku,
  issue baru menghapus token lama user tersebut.
- Email change: alamat baru disimpan di `email_verification_tokens.pending_email`
  dan baru diterapkan ke `users.email` setelah token dikonsumsi; password saat
  ini wajib untuk akun yang punya password.
- Rate limit per-IP: register 5/menit, forgot/validate/reset/resend/change-email
  5/menit, verify-email tanpa limiter khusus (token acak + sekali pakai).
- Template HTML responsif + plaintext, branding IDEAVEN gelap/ungu, semua
  konten di-escape (`html.EscapeString`) dan link diverifikasi tidak kosong.
- `LogMailer` tidak lagi mencetak link, token, atau operation ID.

## Mengaktifkan dan menguji live

1. Isi `RESEND_API_KEY` dan `RESEND_FROM_EMAIL` di `apps/api/.env` (jangan commit).
2. Jalankan API dan lakukan registrasi dengan alamat uji yang Anda kendalikan.
3. Periksa inbox/spam dan dashboard Resend untuk status delivered/bounced.
4. Jangan mengirim email ke pengguna nyata tanpa kebutuhan pengujian yang jelas.

## Yang masih belum terverifikasi

- Pengiriman live via Resend API (belum ada key).
- Klik tautan di klien email nyata (render HTML di Gmail/Outlook).
- DMARC belum aktif (status `not_started`).
- Catatan: SDK membaca `RESEND_BASE_URL` saat inisialisasi paket; tidak ada
  override base URL per-client di kode aplikasi.
