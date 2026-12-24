# Phone Verification Setup (OTP SMS)

## Status saat ini

- Backend OTP, migration, endpoint, dan UI sudah diimplementasikan.
- **Belum ada vendor SMS yang dipilih.** Production default memakai
  `sms.Unconfigured{}`: endpoint mengembalikan `503 SMS_NOT_CONFIGURED` dengan
  pesan jelas dan tidak pernah mengirim SMS palsu.
- `sms.MockProvider` hanya untuk automated test (diinjeksi lewat
  `Service.SetSMSProvider` di harness test). Provider ini tidak pernah dipasang
  dari environment production dan tidak ada variabel `SMS_PROVIDER=mock`.
- Pengiriman SMS nyata belum diuji. Jangan mengklaim fitur SMS berfungsi penuh
  sebelum adapter vendor nyata dipasang dan diuji.

## Interface provider

Lokasi: `apps/api/internal/sms/sms.go`.

```go
type Provider interface {
    Name() string
    SendVerificationCode(ctx context.Context, phone, code string) error
}
```

Implementasi yang ada:

- `Unconfigured` — default production, selalu `ErrNotConfigured`.
- `MockProvider` — merekam pesan di memori untuk test (`LastCode`, `Count`).

## Aturan keamanan OTP yang diterapkan

- Kode 6 digit dari `crypto/rand` (`math/big`), leading zero dipertahankan.
- Hash yang disimpan: `hex(HMAC(SHA-256, SESSION_SECRET, "phone-otp:"+phone+":"+code))`.
  Kode mentah tidak disimpan di database, tidak dikembalikan di response API,
  dan tidak dicetak ke log.
- Masa berlaku 10 menit; maksimal 5 percobaan salah; setelah cap tercapai
  endpoint mengembalikan `429 RATE_LIMITED`.
- Cooldown kirim ulang per akun 60 detik (disimpan berdasarkan `created_at`
  OTP) ditambah rate limit per-IP: kirim 5/menit, verifikasi 10/menit.
- Nomor disimpan E.164 (`+` + 7–15 digit, leading digit non-zero); input
  `00...` dikonversi ke `+...`; nomor lokal tanpa kode negara ditolak.
- Nomor unik di `users` (partial unique index `phone <> ''`).
- Nomor hanya bisa dipakai untuk login setelah `phone_verified=TRUE`
  (`FindByPhone` mensyaratkan verified; login gagal dengan pesan generik yang
  sama seperti akun tidak ada).
- Password tetap satu sistem Argon2id yang sama; tidak ada password terpisah
  untuk nomor telepon.

## Endpoint

| Method | Path | Auth | Fungsi |
|--------|------|------|--------|
| POST | `/api/auth/phone/send` | Session | Kirim OTP ke `{phone}` (E.164). 503 bila provider belum ada. |
| POST | `/api/auth/phone/verify` | Session | Verifikasi `{phone, code}` lalu set `phone_verified`. |

Rate limit: `/phone/send` 5/menit per IP + 5/10 menit per nomor (hash), `/phone/verify` 10/menit per IP + 10/5 menit per nomor (hash). Limiter disimpan di PostgreSQL (migration 067) sehingga berlaku lintas instance API.
Registrasi menerima field opsional `phone` (disimpan unverified); tidak
mengirim OTP otomatis.

Halaman UI: `/verify-phone` (dari link setelah registrasi) dan
`/settings/security` (status telepon, kirim kode, verifikasi). Jika SMS belum
dikonfigurasi, UI menampilkan pesan error `SMS_NOT_CONFIGURED` dari API.

## Migration

`066_auth_hardening.sql` (additive):

- `users.phone TEXT NOT NULL DEFAULT ''`
- `users.phone_verified BOOLEAN NOT NULL DEFAULT FALSE`
- unique index `users_phone_key (phone) WHERE phone <> ''`
- tabel `phone_verification_otps` (user_id, phone, code_hash, expires_at,
  attempts, max_attempts, consumed_at, created_at).

## Environment variables yang dibutuhkan sebelum aktivasi

Belum ada nama final karena vendor belum dipilih. Saat adapter dibuat,
variabel yang diperkirakan dibutuhkan (dokumentasi saja, **belum dibaca kode**):

```env
SMS_PROVIDER=<nama-adapter-vendor>
SMS_API_KEY=<kunci API vendor, server-side saja>
SMS_API_SECRET=<jika vendor memakai secret>
SMS_FROM_NUMBER=<nomor pengirim / sender ID>
SMS_API_BASE_URL=<base URL API vendor jika dapat dikonfigurasi>
SMS_WEBHOOK_SECRET=<jika memakai delivery receipt webhook>
```

## Langkah aktivasi

1. Pilih vendor SMS dan buat adapter yang mengimplementasikan
   `sms.Provider` (kirim kode, timeout, penanganan error; jangan log kode).
2. Tambahkan konfigurasi env di `internal/config` dan wiring di
   `server.New` (ganti `Unconfigured` hanya jika kredensial lengkap; tetap
   tolak mock di production).
3. Uji dengan nomor sandbox/test vendor; verifikasi expiry, attempt cap,
   cooldown kirim ulang, dan bahwa kode tidak muncul di log/response.
4. Baru setelah itu aktifkan di production. Sampai saat itu endpoint tetap
   jujur mengembalikan `SMS_NOT_CONFIGURED`.

## Status pengujian

| Aspek | Status |
|-------|--------|
| Generate OTP 6 digit CSPRNG | Unit test lulus |
| Hash ikat secret + nomor | Unit test lulus |
| Provider unconfigured → 503, tidak kirim palsu | Unit test lulus |
| Mock provider hanya test | Unit test lulus |
| Login nomor telepon hanya setelah verified | Integration test lulus (PostgreSQL test) |
| Resend cooldown, expiry, attempt cap | Integration test lulus (PostgreSQL test) |
| Pengiriman SMS nyata | Belum diuji — belum ada vendor/kredensial |

## Deferment (launch)

Verifikasi telepon (SMS) ditunda untuk peluncuran IDEAVEN. Vendor SMS belum
dipilih; tidak ada integrasi vendor yang dilakukan. Fitur disembunyikan
secara default melalui konfigurasi:

- Backend: `PHONE_VERIFICATION_ENABLED` (default `false`) di `config.Config`.
  Endpoint `/api/auth/phone/send` dan `/api/auth/phone/verify` mengembalikan
  503 `PHONE_VERIFICATION_DISABLED`.
- Frontend: `NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED` (default `false`);
  field telepon registrasi, opsi verifikasi telepon, blok verifikasi telepon
  di Settings → Security, dan halaman `/verify-phone` disembunyikan.

Fondasi OTP, SMSProvider, migration 066, dan security tests tetap
mempertahankan. Login username/email tetap tersedia. Login telepon hanya
untuk akun dengan nomor yang sudah terverifikasi. Aktifkan kembali melalui
konfigurasi setelah adapter vendor SMS nyata dibuat dan diuji.
