# Batch 0 — Audit App Engine IDEAVEN

Tanggal audit: 2026-12-21. Metode: pembacaan kode dan penghitungan langsung dari repo, ditambah pengecekan halaman resmi vendor/Maven untuk versi dependency. Tidak ada kode yang diubah, tidak ada library yang dipasang, tidak ada file yang dihapus, dan tidak ada commit/push/deploy dalam audit ini.

Dokumen pendukung (detail per baris / per vendor):
- `component-coverage-matrix.md` — matriks 203 baris palet Kodular.
- `dependency-catalog.md` — katalog dependency per batch.
- `gradle-compatibility-matrix.md` — kondisi template Android export.
- `account-and-credentials-checklist.md` — akun dan kredensial per vendor.
- `third-party-license-register.md` — lisensi.
- `integration-report.md` — catatan perubahan UI/palet sebelumnya.

---

## 1. Laporan kondisi IDEAVEN saat ini

### 1.1 Struktur repo

| Bagian | Lokasi | Isi |
| --- | --- | --- |
| Frontend | `apps/web` | Next.js 15.3, React 19.3, TypeScript 5.9, Tailwind v4, Blockly 11.2.1, Three.js 0.169.0, Monaco, Sentry Browser |
| Backend | `apps/api` | Go 1.26, PostgreSQL (pgx v5), Resend, OAuth2 Google/Facebook/Discord/GitHub/GitLab |
| Model proyek (IR) | `apps/web/src/lib/project-model/` + `apps/api/internal/project/model.go` | `ProjectModel` kanonik, schemaVersion 1 |
| Builder App | `apps/web/src/app/builder/[id]/builder/` | palet Kodular, viewport, inspector, blok, code, preview |
| Runtime | `apps/web/src/lib/project-model/runtime.ts`, `scene.ts`, `particles.ts`, `animation3d.ts` | runtime React kanonik; dipakai editor, preview, dan halaman publish |
| Export | `apps/api/internal/project/export.go`, `adapters/export-adapter.ts` | HTML tunggal, proyek Android WebView (zip), proyek Windows Electron (zip) |
| Ekstensi | `apps/api/internal/extension`, `import-extension.tsx` | impor paket manifest IDEAVEN; blok `ext:<slug>:<type>` |
| Observability | `apps/web/src/lib/observability/sentry.ts` | capture lokal + kirim ke Sentry bila DSN diisi |

### 1.2 Project IR dan Blockly

- IR kanonik: `ProjectModel { schemaVersion, revision, type, settings, screens[], navigation, variables[], assets[] }`. Layar memuat `components[]`, `styles`, `logic { handlers[], parked?, positions? }`, `sortingLayers`, `inputActions`, `code`. Blok disimpan sebagai pohon `ProjectModelBlock` (`kind`, `type`, `inputs`, `slots`, `children`, `elseChildren`, `mutation`, `extraState`).
- Go API memakai `ModelSchemaVersion = 1`; model divalidasi di API sebelum disimpan/export.
- Blockly: `adapters/blockly-adapter.ts` mengonversi workspace Blockly ↔ IR kanonik dua arah. Kosakata blok: **74 definisi** (55 statement + 19 ekspresi) di `blocks.ts`. Setiap tipe blok dirujuk di `runtime.ts` dan `export.go` (pemeriksaan teks; bukan uji jalan baru).
- Blok ekstensi belum punya runtime: preview/publish/export melaporkan skip secara jujur (`capabilities.ts`).
- Custom TypeScript disimpan apa adanya, belum dieksekusi di runtime mana pun (`capabilities.ts`).

### 1.3 Palet dan komponen App Engine

Sumber: `apps/web/src/lib/project-model/kodular-catalog.tsx` dan `registry.tsx`.

- **203 baris palet** = 202 baris komponen + 1 aksi Import extension, di 15 kategori Kodular (UI 21, Layout 21, Media 15, Drawing and Animation 5, Maps 8, Sensors 17, Social 10, Storage 8, Utilities 14, Dynamic Components 6, Connectivity 11, Google 14, Monetization 37, LEGO MINDSTORMS 15, Extension 1).
- **Selisih dengan daftar permintaan**: permintaan menyebut Monetization 2 General + 36 Advertising (38 baris); palet berisi 2 General + 35 Advertising (37 baris). Satu baris Advertising belum ada dan perlu dicocokkan dengan daftar sumber sebelum Batch 5.
- **26 komponen live** (bisa ditambah ke layar dan punya renderer/inspector): Button, Checkbox, Image, Label, Notifier, Switch, Text Box, Horizontal Arrangement, Vertical Arrangement, Card View, Space, Table Arrangement, Horizontal Scroll Arrangement, Vertical Scroll Arrangement, List View, Player, Sound, Canvas, Text To Speech, Accelerometer Sensor, Clock, Location Sensor, File, Tiny DB, Web, Bluetooth Client.
- **176 baris catalog-only (`designed`)**: entri palet ada, tetapi dinonaktifkan dengan alasan jujur. 173 di antaranya ditambahkan lewat `kodularDesignedDefs()`; 3 lainnya adalah entri registry yang sudah berstatus `designed` (Image Sprite, Activity Starter, Bluetooth Server).
- **1 aksi**: Import extension (membuka dialog impor paket manifest IDEAVEN yang sudah ada; kompatibilitas `.aix` **belum ada**).
- **6 komponen terimplementasi di registry tetapi tidak tampil di palet App**: `container`, `divider`, `icon`, `password-input`, `clouddb`, `webdb`. Komponen ini berasal dari palet lama dan tetap ada di model/runtime; tidak dihapus pada audit ini.
- Registry awal berisi **51 definisi** (termasuk entitas game 2D/3D yang bukan bagian App palette). Setelah entri Kodular digabung, total definisi registry = 51 + 173 = **224 tipe**.
- Tidak ada komponen native Android View. Semua komponen live dijalankan sebagai HTML/CSS/JS di dalam WebView lewat runtime vanilla di `export.go`.

### 1.4 Android export saat ini

Sumber: `WriteAndroidProject` di `apps/api/internal/project/export.go`.

| Item | Nilai |
| --- | --- |
| Gradle wrapper | 8.7 (`gradle-8.7-bin.zip`, diverifikasi `cmd/verify-android-export`) |
| Android Gradle Plugin | 8.5.2 |
| Kotlin | 2.0.0 |
| compileSdk / targetSdk / minSdk | 34 / 34 / 24 |
| Java / Kotlin target | 17 |
| Dependencies | hanya `androidx.appcompat:appcompat:1.7.0` |
| Runtime | satu `AppCompatActivity` + `WebView` memuat `file:///android_asset/index.html`; JS dan DOM storage aktif |
| Manifest | tidak ada `<uses-permission>` sama sekali; tidak ada `android:usesCleartextTraffic`; hanya activity launcher yang exported |
| Build | zip siap dibangun (Android Studio / Gradle CLI / workflow GitHub Actions `build-android.yml`) |

Temuan penting: karena manifest tidak mendeklarasikan `android.permission.INTERNET`, komponen `Web` dan gambar dari URL **tidak akan bisa mengakses jaringan** di APK hasil export saat ini. Ini perlu ditangani sebelum fitur jaringan/HTTP native diuji.

### 1.5 Backend dan API

- API Go menyediakan auth/session, project CRUD, aset, export HTML/Android/Windows, publish, AI (OpenRouter multi-tier), kredit, ekstensi, komunitas, build Android.
- AI: `AI_PROVIDER=openrouter`, key hanya di server (`OPENROUTER_API_KEY`), model per tier lewat `AI_MODEL_*`, batas biaya harian dan output.
- Pembelian kredit: `PAYMENT_PROVIDER` kosong = belum ada checkout; paket ditandai "designed, not yet sold".
- Email: Resend opsional (`RESEND_ENABLED=false` default, log mailer di dev).

---

## 2. Matriks komponen: tersedia / perlu diperbaiki / belum tersedia

Detail per komponen ada di `component-coverage-matrix.md`. Ringkasan per kategori:

| Kategori Kodular | Total baris | Tersedia (live) | Perlu diperbaiki | Belum tersedia (catalog-only) |
| --- | ---: | ---: | ---: | ---: |
| User Interface | 21 | 7 | 0 | 14 |
| Layout | 21 | 8 | 0 | 13 |
| Media | 15 | 3 | 0 | 12 |
| Drawing and Animation | 5 | 1 | 0 | 4 |
| Maps | 8 | 0 | 0 | 8 |
| Sensors | 17 | 3 | 0 | 14 |
| Social | 10 | 0 | 0 | 10 |
| Storage | 8 | 2 | 0 | 6 |
| Utilities | 14 | 0 | 0 | 14 |
| Dynamic Components | 6 | 0 | 0 | 6 |
| Connectivity | 11 | 2 | 0 | 9 |
| Google | 14 | 0 | 0 | 14 |
| Monetization | 37 | 0 | 0 | 37 |
| LEGO MINDSTORMS | 15 | 0 | 0 | 15 |
| Extension | 1 | 1 aksi | 0 | 0 (`.aix` belum ada) |
| **Total** | **203 (202 komponen + 1 aksi)** | **26** | **0** | **176** |

Selisih yang perlu dicatat: jumlah baris Monetization adalah 37 (2 General + 35 Advertising), sedangkan daftar permintaan menyebut 2 + 36. Satu baris Advertising belum ada di katalog dan harus dicocokkan dengan daftar sumber sebelum Batch 5 dimulai.

Catatan "perlu diperbaiki":
- **Kelengkapan katalog**: Monetization kurang satu baris Advertising dibanding daftar permintaan (35 vs 36).
- **WebView/export**: belum ada izin `INTERNET` di manifest export; komponen `Web` dan aset URL belum bisa jaringan di APK.
- **Aset tersimpan di export Android/Windows**: berstatus PARTIAL (gambar `asset:` jadi placeholder; audio butuh API terjangkau). Ini batasan yang diakui, bukan bug baru.
- **Custom TypeScript dan blok ekstensi**: belum dieksekusi di runtime mana pun (didokumentasikan di `capabilities.ts`).
- **Palet vs registry**: 6 komponen lama masih terimplementasi tetapi tidak muncul di palet App Kodular; perlu keputusan apakah dipertahankan sebagai komponen legacy atau dipetakan ke entri Kodular.

Komponen yang belum tersedia seluruhnya berstatus `designed`: tidak punya runtime, definisi blok, skema inspector, izin Android, atau dependency Gradle. Library yang terpasang (mis. `qrcode`) tidak otomatis membuat komponennya selesai.

---

## 3. Dependency yang dibutuhkan, versi, dan sumber resmi

Tidak ada dependency baru yang dipasang dalam audit ini. Versi di bawah adalah versi stabil resmi yang dicek pada 2026-12-21; verifikasi ulang sebelum menambah baris Gradle.

### 3.1 Sudah terpasang

| Bagian | Dependency | Versi |
| --- | --- | --- |
| Web | next | ^15.3.0 |
| Web | react / react-dom | 19.3.0 |
| Web | blockly | 11.2.1 |
| Web | three / @types/three | 0.169.0 |
| Web | lucide-react | ^1.92.0 |
| Web | @sentry/browser | ^11.28.0 |
| Web | @monaco-editor/react | 4.7.0 |
| Web | qrcode | ^1.5.4 |
| Web | tailwindcss / typescript / vitest / vite | ^4.1.0 / ^5.9.2 / ^5.1.2 / ^8.3.1 |
| Web | framer-motion / gsap / motion / lenis / chart.js | ^15.0.3 / 3.15.1 / 15.0.2 / 1.3.30 / ^4.6.3 |
| API | Go | 1.26.0 |
| API | github.com/google/uuid | v1.6.0 |
| API | github.com/jackc/pgx/v5 | v5.7.6 |
| API | github.com/resend/resend-go/v4 | v4.15.0 |
| API | golang.org/x/crypto | v0.50.0 |
| API | golang.org/x/oauth2 | v0.38.0 |
| Android export | AGP / Kotlin / Gradle | 8.5.2 / 2.0.0 / 8.7 |
| Android export | androidx.appcompat:appcompat | 1.7.0 (terpasang; stable terbaru 1.8.0) |

### 3.2 Kandidat per batch (belum dipasang)

| Batch | Kebutuhan | Artifact & versi resmi | Kompatibilitas / catatan | Sumber resmi |
| --- | --- | --- | --- | --- |
| 1 | Material Views (TextInput, TabLayout, BottomNavigation, SwipeRefresh, BottomSheet, dsb.) | `com.google.android.material:material:1.14.0` | **Butuh compileSdk 36.1+**, minSdk 23+, dibangun dengan AGP 8.11.1/Gradle 8.13. Library Views masuk maintenance mode | github.com/material-components/material-components-android (getting-started, releases) |
| 1 | ConstraintLayout | `androidx.constraintlayout:constraintlayout:2.2.2` | AndroidX; cek compileSdk | developer.android.com/jetpack/androidx/releases/constraintlayout |
| 1 | RecyclerView | `androidx.recyclerview:recyclerview:1.4.0` | — | developer.android.com/jetpack/androidx/releases/recyclerview |
| 1 | AppCompat / Core / Activity / Fragment | `appcompat:1.8.0`, `core-ktx:1.20.0`, `activity:1.13.1`, `fragment:1.9.2` | Jangan naikkan tanpa cek compileSdk/AGP | developer.android.com/jetpack/androidx/versions |
| 1 | Biometric / ExifInterface | `androidx.biometric:biometric:1.4.0`, `androidx.exifinterface:exifinterface:1.4.2` | — | developer.android.com/jetpack/androidx/releases/biometric, /exifinterface |
| 1 | Credential Manager | `androidx.credentials:credentials:1.6.0`, `credentials-play-services-auth:1.6.0` | — | developer.android.com/jetpack/androidx/releases/credentials |
| 1 | Lottie (Android + web) | `com.airbnb.android:lottie:6.7.1`, `lottie-web` (npm, cek versi saat integrasi) | Apache-2.0 / MIT | github.com/airbnb/lottie-android, airbnb.io/lottie |
| 2 | CameraX | `androidx.camera:camera-core/camera-camera2/camera-lifecycle/camera-view:1.7.0` | Butuh izin `CAMERA` runtime | developer.android.com/jetpack/androidx/releases/camera |
| 2 | Media3 (Player/Video) | `androidx.media3:media3-exoplayer:1.11.1`, `media3-ui:1.11.1` | Semua modul harus versi sama | developer.android.com/jetpack/androidx/releases/media3 |
| 2 | ML Kit OCR | `com.google.mlkit:text-recognition:16.0.1` (bundled) atau `com.google.android.gms:play-services-mlkit-text-recognition:19.0.2` (unbundled) | Model bundled vs unduh | developers.google.com/ml-kit/release-notes, /vision/text-recognition/v2/android |
| 2 | ML Kit Barcode/QR | `com.google.mlkit:barcode-scanning:17.3.0` (bundled) atau `com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1` | Butuh kamera | developers.google.com/ml-kit/release-notes |
| 3 | Google Maps SDK | `com.google.android.gms:play-services-maps:20.1.0` | Butuh API key; jangan digabung dengan Navigation SDK | developers.google.com/android/guides/setup, /maps/documentation/android-sdk/versions |
| 3 | Alternatif peta open-source | `org.maplibre.gl:android-sdk:13.8.0` | Butuh style URL; BSD-2-Clause (verifikasi) | maplibre.org/maplibre-native/docs/book/platforms/android/release.html |
| 3 | Google Play services Location | `com.google.android.gms:play-services-location:21.4.0` | Izin lokasi | developers.google.com/android/guides/setup |
| 4 | Firebase (Auth, Firestore, RTDB, Storage, FCM, Remote Config) | `com.google.firebase:firebase-bom:35.3.0` | Butuh `google-services.json`; modul mengikuti BoM | firebase.google.com/support/release-notes/android |
| 4 | OneSignal | `com.onesignal:OneSignal:5.11.2` | minSdk 21+; butuh App ID + FCM | github.com/OneSignal/OneSignal-Android-SDK/releases, central.sonatype.com/artifact/com.onesignal/OneSignal |
| 5 | Play Billing | `com.android.billingclient:billing-ktx` 9.2.1 | Butuh Play Console products | developer.android.com/google/play/billing/release-notes |
| 5 | Google Mobile Ads Next-Gen (AdMob & Ad Manager) | `com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk:1.7.0` | **Preferensi Google sejak Juli 2026; butuh minSdk 24, compileSdk 35+. Template saat ini compileSdk 34 → butuh keputusan upgrade eksplisit.** SDK Legacy: `play-services-ads:25.6.0` | developers.google.com/admob/android/next-gen/sdk, /ad-manager/mobile-ads-sdk/android/next-gen/quick-start |
| 5 | AppLovin MAX | `com.applovin:applovin-sdk:13.7.1` | minSdk 24 | github.com/AppLovin/AppLovin-MAX-SDK-Android/releases, support.applovin.com (changelog) |
| 5 | Meta Audience Network | `com.facebook.android:audience-network-sdk:6.22.1` | minSdk 21; menarik `androidx.browser:1.9.0` | developers.facebook.com/documentation/audience-network/setting-up/platform-setup/android/add-sdk |
| 5 | Start.io | `com.startapp:inapp-sdk:5.5.2` | — | support.start.io (changelog), central.sonatype.com/artifact/com.startapp/inapp-sdk |
| 5 | Unity LevelPlay | `com.unity3d.ads:unity-ads:9.8.0` | — | docs.unity.com/en-us/grow/levelplay/sdk/android/changelog |
| 5 | Tapjoy Offerwall | `com.tapjoy:tapjoy-android-sdk:14.9.0` | **Kotlin 2.0.0+** (template saat ini 2.0.0, tepat di batas); repo Maven Tapjoy | docs.unity.com/en-us/grow/offerwall/android/introduction/quickstart |
| 5 | Pollfish | `com.pollfish:pollfish-googleplay:6.5.0` | minSdk 21 | pollfish.com/docs/android/google-play |
| 6 | Resolver | Tanpa library baru; resolver ditulis di Go `export.go` | Lihat `gradle-compatibility-matrix.md` §Resolver | — |
| — | Ditolak/blokir | Amazon Mobile Ads, AdColony (pensiun), LeadBolt (tidak terverifikasi), Jetty 10, Material Design Lite | Jangan dipasang | — |

Catatan: `play-services-mlkit-*` (unbundled) dan `com.google.mlkit:*` (bundled) adalah dua varian untuk API yang sama; pilih satu, jangan dua-duanya.

---

## 4. Akun, API, API key, dan konfigurasi pihak ketiga

Detail per vendor ada di `account-and-credentials-checklist.md`. Ringkasannya:

### 4.1 Infrastruktur IDEAVEN yang sudah ada di kode (bukan komponen)

| Layanan | Env | Status |
| --- | --- | --- |
| PostgreSQL | `DATABASE_URL`, `TEST_DATABASE_URL` | Wajib untuk API |
| Session | `SESSION_SECRET` (hex 32 byte) | Wajib di produksi |
| AI (Ask to AI) | `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `AI_MODEL_ECONOMY/STANDARD/ADVANCED/EXPERT`, `AI_*_BUDGET_USD` | Key belum diisi di repo; tanpa key AI menjawab belum dikonfigurasi |
| Sentry | `NEXT_PUBLIC_SENTRY_DSN` (+ environment/release) | Opsional; tanpa DSN hanya capture lokal |
| Email | `RESEND_ENABLED`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_URL` | Opsional; default log mailer |
| OAuth login | `GOOGLE_*`, `FACEBOOK_*`, `DISCORD_*`, `GITHUB_*`, `GITLAB_*` client ID/secret | Opsional per provider |
| Pembayaran kredit | `PAYMENT_PROVIDER` | Belum ada adapter; jangan diaktifkan |

### 4.2 Akun vendor komponen (belum ada yang dibuat)

| Vendor | Untuk komponen | Yang diperlukan | Rahasia? |
| --- | --- | --- | --- |
| Firebase / Google Cloud | Firebase Auth, Firestore, RTDB, Storage, FCM, Remote Config | Proyek Firebase + `google-services.json`, Web API key; service account hanya server | client config / service account private |
| Google Maps Platform | Maps, Google Maps, Navigation | API key dibatasi package + SHA, billing aktif | key publik terbatas |
| Google Play Console | In App Billing, Play Games, InApp Review/Update, Play Integrity | App di Play Console, OAuth client, produk, signing | konfigurasi console + keystore privat |
| Google reCAPTCHA | Google reCaptcha | Site key (publik) + secret key server | split |
| Supabase | Supabase Auth/Database/Storage | Project URL + publishable key; service role hanya server | split |
| Cloudinary | Cloudinary | Cloud name + unsigned upload preset | publik |
| OneSignal | OneSignal InApp/Management/Notifications | App ID + FCM | App ID publik; REST key privat |
| Yandex | Yandex Translate | API key | privat (proxy backend) |
| X/Twitter | Twitter | Bearer token / OAuth | privat |
| Google Sheets | Spreadsheet | OAuth client + consent pengguna | split |
| AdMob / Ad Manager | Semua format Google Ads | App ID + ad unit ID per format | publik |
| AppLovin MAX | Semua format AppLovin | SDK key + ad unit ID | publik (app config) |
| Meta Audience Network | Facebook Banner/Interstitial/Rewarded | App ID + placement ID | publik |
| Unity LevelPlay | Unity Ads | Game ID + placement ID | publik |
| Start.io | Start.io ads | App ID | publik |
| Tapjoy | Tapjoy Offerwall | App key | publik (app config) |
| Pollfish | Pollfish | API key | publik (app config) |
| YouTube | Youtube Player | IFrame API key | publik |
| Keystore rilis | Semua fitur Play | Keystore + Play App Signing | privat, di luar repo |

Tidak ada akun yang didaftarkan dan tidak ada kredensial yang ditulis ke kode/laporan ini.

---

## 5. Risiko kompatibilitas dan rekomendasi solusi

| # | Risiko | Dampak | Rekomendasi |
| --- | --- | --- | --- |
| 1 | Template `compileSdk = 34` vs Material 1.14.0 (butuh 36.1) dan GMA Next-Gen 1.7.0 (butuh 35+) | Dependency terbaru gagal sinkron/build atau memaksa upgrade diam-diam | Putuskan eksplisit: (a) upgrade compileSdk/AGP/Kotlin/Gradle dengan rencana uji build, atau (b) pakai versi terakhir yang kompatibel dengan compileSdk 34 setelah diverifikasi. Jangan upgrade diam-diam. |
| 2 | Material Views masuk maintenance mode; Google mendorong Compose | Fitur UI Views tidak berkembang lagi | Untuk App engine yang WebView-based, utamakan komponen UI di runtime web (HTML/CSS/JS). Material native hanya untuk jembatan native yang benar-benar perlu. |
| 3 | Manifest export tidak punya izin `INTERNET` | Web/HTTP, gambar URL, font eksternal, OneSignal/Firebase gagal di APK | Tambah izin hanya saat proyek memakai komponen jaringan, lewat resolver izin (Batch 6); minimal `INTERNET` untuk `web`. |
| 4 | Runtime export adalah mirror vanilla, bukan native View | Menambah 176 komponen native tidak mungkin hanya dengan dependency Gradle | Tetapkan arsitektur per komponen: web-first untuk UI/Layout/Dynamic/Utilities/Storage ringan; native bridge (JS interface) hanya untuk sensor, kamera, Bluetooth, maps, billing/ads, dan Google. |
| 5 | Maps SDK + Navigation SDK tidak boleh digabung | Konflik runtime/build | Resolver dependency harus menolak kombinasi ini (Batch 6); tawarkan satu provider peta per aplikasi (Google Maps atau MapLibre). |
| 6 | Tapjoy 14.9.0 butuh Kotlin 2.0.0+; template Kotlin 2.0.0 | SDK lebih baru bisa menuntut Kotlin lebih tinggi | Pin versi yang lolos uji; jadikan upgrade Kotlin keputusan eksplisit dengan verifikasi build. |
| 7 | Supabase Kotlin SDK bisa butuh tooling lebih baru | Konflik Kotlin/AGP | Pakai REST Supabase (PostgREST/Auth/Storage) dari runtime; hindari SDK Kotlin dulu. |
| 8 | SDK pensiun: Amazon Mobile Ads, AdColony, LeadBolt | Tidak bisa dipakai/diintegrasikan | Tetap blokir di palet; jangan alokasikan dependency. |
| 9 | Keamanan WebView: JS + DOM storage aktif, memuat asset lokal | Konten tidak tepercaya dari luar bisa membahayakan bila JS bridge ditambahkan | Tidak ada JS bridge saat ini (aman untuk sekarang). Saat menambah bridge native, batasi origin, validasi input, jangan `addJavascriptInterface` tanpa allowlist, dan jangan aktifkan file access untuk konten eksternal. |
| 10 | Komponen `Shell` | Eksekusi perintah = risiko tinggi | Tandai tidak diimplementasikan, atau jika kelak ada, hanya izin aplikasi sendiri dan tanpa akses ekspor; butuh review keamanan. |
| 11 | Impor ekstensi | Input tidak tepercaya | `.aix` belum ada dan tidak diklaim. Jika ditambahkan, parsing harus terisolasi (batas ukuran, validasi manifest, tanpa eksekusi kode saat impor). |
| 12 | Rahasia di artefak export | Kebocoran kredensial | Aturan sudah ada: private secret hanya di backend; export tidak membawa session/token/DSN (diverifikasi TASK 66). Pertahankan di setiap integrasi baru. |
| 13 | Lisensi vendor | Kepatuhan distribusi | SDK proprietary (Ads, Firebase, Maps, ML Kit) terikat ToS + consent (ads/tracking); catat notice Apache/MIT/BSD untuk library OSS di export. |
| 14 | targetSdk 34 | Kebijakan Google Play untuk aplikasi baru dapat menuntut target API lebih baru saat rilis | Cek persyaratan Play saat akan merilis; jadikan perubahan targetSdk sebagai pekerjaan eksplisit dengan uji build. |
| 15 | Ketergantungan pada browser/WebView untuk sensor/Bluetooth | Dukungan perangkat/versi tidak merata; hardware tidak bisa diuji di browser | Uji di perangkat nyata; tandai komponen yang butuh hardware sebagai blocked-verification sampai ada device test. |

---

## 6. Urutan implementasi Batch 1–7 berdasarkan kondisi repo

Urutan ini mengikuti kenyataan bahwa App engine hari ini berjalan sebagai WebView + runtime web kanonik, dan 176 komponen belum punya runtime. Prinsip: **selesaikan dulu yang tidak butuh SDK native/Gradle** agar tidak memicu konflik build, lalu tambahkan native bridge per batch dengan resolver dependency.

### Batch 1 — UI, Layout, Dynamic Components, Utilities (+ perbaikan export dasar)

Fokus: komponen web-first (tanpa dependency Gradle baru).

1. Tambah runtime + inspector + event + blok untuk UI: Circular Progress, Custom Progress, Date Picker, Floating Action Button, Linear Progressbar, List Picker, Radio Button, Rating Bar, Slider, Snackbar, Spinner, Spotlight, State Progress Bar, Time Picker.
2. Layout: Grid View, Swipe Refresh Layout, List View Image and Text, Bottom Navigation, Slide Menu Layout, Tab Layout, View Pager, Bottom Sheet, Chat View, Gallery Viewer, Surface View, View Flipper, Web Viewer.
3. Dynamic Components: Dynamic Button/Card View/Image/Label/Space/Text Box berbasis model + runtime yang sama.
4. Utilities: Animation, Audio, Battery (Web Battery API bila tersedia), Color, Cryptography (Web Crypto), Decoration, Device, Image, Keyguard (status jujur), Package, Resource, Screenshot, Wallpaper, Shell (diblokir/di-review).
5. Perbaiki manifest export: tambah izin `INTERNET` secara kondisional saat ada komponen jaringan; tambah uji export.
6. Perbarui matriks cakupan + `capabilities.ts`; jangan tandai selesai tanpa uji preview/publish/export.

### Batch 2 — Media, Drawing and Animation

1. Web-first dulu: Image Picker, Video Picker, Audio Picker, Metadata, QR Code (pakai `qrcode` yang sudah ada), Video Player, Sound Recorder, Speech Recognizer, Image Editor, Ball, Lottie (web), Image Sprite.
2. Native bridge di belakang resolver: CameraX 1.7.0 (Camera/Camcorder), Media3 1.11.1 (Player/Video Player), ML Kit 16.0.1 / 19.0.2 (OCR), barcode-scanning 17.3.0 / 18.3.1 (Barcode), EXIF 1.4.2 (Metadata), izin `CAMERA`/`RECORD_AUDIO`.
3. Uji izin runtime + penolakan izin (harus jujur, bukan crash).

### Batch 3 — Maps, Sensors, Connectivity, LEGO

1. Sensors: SensorManager untuk Gravity, Gyroscope, Light, Magnetic Field, Orientation, Pressure, Proximity, Sound, Temperature, Hygrometer, Pedometer; Biometric 1.4.0; NFC.
2. Connectivity: Network, Wifi, Download, FTP (commons-net, cek versi), Bluetooth Admin/Server (native), Arduino USB host, Activity Starter (native intent), Supabase Auth via REST.
3. Maps: pilih satu provider — Google Maps 20.1.0 (butuh API key) atau MapLibre 13.8.0; tolak kombinasi Maps + Navigation.
4. LEGO EV3/NXT: protokol Bluetooth di kode aplikasi; tandai butuh hardware dan belum bisa diverifikasi tanpa perangkat.
5. Izin Bluetooth/lokasi dengan aturan API 31+; uji di perangkat nyata.

### Batch 4 — Storage, Cloud, Google, Social

1. Storage: SQLite (SQLiteOpenHelper/Room — cek versi Room stabil), Spreadsheet (Sheets REST + OAuth), Supabase Database/Storage (REST), Cloudinary (unsigned upload), Tiny Web DB, Firebase (BoM 35.3.0: Auth, Firestore, RTDB, Storage, Remote Config, FCM).
2. Social: Contact/Email/Phone/SMS Picker, Sharing, Texting, Phone Call, Twitter/X API v2, OneSignal 5.11.2.
3. Google: Account Picker (Credential Manager 1.6.0), Play Games, reCAPTCHA, InApp Review/Update, Play Integrity, YouTube Player.
4. Semua kredensial lewat konfigurasi proyek/backend; tidak ada secret di APK.

### Batch 5 — Monetization

1. In App Billing 9.2.1 + Play Console setup.
2. Putuskan GMA Next-Gen 1.7.0 (butuh compileSdk 35+) atau tetap Legacy 25.6.0; jangan upgrade build tool diam-diam.
3. AppLovin MAX 13.7.1, Meta Audience Network 6.22.1, Start.io 5.5.2, Unity LevelPlay 9.8.0, Tapjoy 14.9.0, Pollfish 6.5.0 — hanya setelah resolver dependency/izin dan consent flow ada.
4. Blokir Amazon Mobile Ads, AdColony, LeadBolt.

### Batch 6 — Extensions dan dependency resolver

1. Resolver di Go: baca komponen yang dipakai → artifact + versi + izin + manifest; deduplikasi; deteksi konflik (Maps+Navigation, versi Kotlin, compileSdk); gagal dengan pesan jelas.
2. Hanya dependency yang dipakai yang masuk; aplikasi web-only tetap hanya `appcompat`.
3. `.aix`: belum ada; jika diminta, rancang parser terisolasi dan jangan klaim kompatibel sebelum diuji.
4. ProGuard/R8 hanya saat minify diaktifkan.

### Batch 7 — Verifikasi akhir

1. `pnpm --filter @ideaven/web check`, `pnpm --filter @ideaven/web test`, `go vet ./...`, `go test -count=1 ./...`.
2. `cmd/verify-android-export` dan build zip Android nyata di CI.
3. E2E preview/publish/export untuk tiap batch; uji perangkat nyata untuk sensor/kamera/Bluetooth/ads/billing.
4. Audit aksesibilitas, performa (Lighthouse), dan pengecekan rahasia di artefak.
5. Perbarui dokumen `docs/app-engine/*` dan status fitur; jangan menandai komponen selesai hanya karena library terpasang.

---

## 7. Hal yang tidak boleh dianggap selesai

- 176 komponen catalog-only: belum punya runtime/blok/inspector/izin/dependency.
- Katalog Monetization baru 35 baris Advertising (permintaan: 36); satu komponen belum terdaftar.
- `.aix` import belum ada; yang ada hanya impor paket manifest IDEAVEN.
- Custom TypeScript dan blok ekstensi belum dieksekusi di runtime mana pun.
- Export Android masih WebView shell dengan satu dependency (`appcompat`), tanpa izin jaringan di manifest.
- Tidak ada akun vendor atau API key komponen yang dikonfigurasi.
- Sentry pengiriman nyata butuh `NEXT_PUBLIC_SENTRY_DSN`.
- Uji native (sensor, kamera, Bluetooth, LEGO, ads, billing) tidak bisa dilakukan di browser dan belum dijalankan.
- Lighthouse dan audit performa belum diukur dalam audit ini.
