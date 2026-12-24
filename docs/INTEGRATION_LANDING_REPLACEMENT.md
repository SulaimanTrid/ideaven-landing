# Laporan Integrasi Landing Page Baru ke Project IDEAVEN

Tanggal: 19 Desember 2026
Project utama: `D:\projek-ideaven\ideaven-landing\ideaven-landing`
Sumber desain: `D:\projek-ideaven\landing-page`

## 1. Struktur awal kedua project

### Landing page baru (sumber desain)
- Web statis: `index.html`, `src/style.css` (hasil build Tailwind v4, 96 KB), `src/main.js` (vanilla JS), `src/hero-particles.js` (canvas 2D).
- Vite hanya untuk dev server. Tanpa framework UI.
- Aset: logo SVG/PNG, favicon, `og-ideaven.png`, font lokal Jost + Plus Jakarta Sans, Font Awesome lokal (`public/vendor`), ilustrasi SVG di `public/images/ideaven/`.
- Interaksi: menu mobile, navbar morph saat scroll, toggle bahasa ID/EN berbasis kamus teks di DOM, partikel judul hero.
- Semua tautan internal memakai anchor halaman (`#features`, `#getstarted`, `#flow`, dll.).

### Project IDEAVEN lama (project utama)
- Monorepo pnpm: `apps/web` (Next.js 15 App Router, React 19, Tailwind v4) + `apps/api` (Go, PostgreSQL) + `packages/ui`, `packages/config`.
- Branch aktif: `wip/ideaven-checkpoint`, dengan perubahan lokal yang belum di-commit. Semua perubahan lokal dipertahankan.
- 38 route di `apps/web`, termasuk `/`, `/login`, `/register`, `/start`, `/dashboard/*`, `/builder/[id]`, `/blockly`, `/explore`, `/community`, `/learn`, `/pricing`, `/docs`, `/feedback`, `/privacy`, `/terms`, `/settings/*`, `/p/[slug]`, `/creators/[username]`, `/profile`, `/verify-email`, `/forgot-password`, `/reset-password`.
- Sistem: autentikasi + OAuth, project model, builder (Design/Blocks/Code/Preview), runtime 2D/3D, asset studio, extension, AI/credits, community, email, i18n (`I18nProvider`, storage `ideaven-locale`), `robots.ts`, `sitemap.ts`, security headers/rewrites.

## 2. Arsitektur akhir setelah integrasi

- Tetap SATU project: `apps/web` + `apps/api`.
- Route `/` sekarang dirender oleh `IdeavenLanding` (`apps/web/src/components/landing/v2/ideaven-landing.tsx`) yang memakai markup asli landing baru dan CSS asli yang di-scope ke `.ideaven-landing`.
- CSS landing ada di `apps/web/src/app/landing/landing.css` (diimpor oleh komponen landing). Semua selector di-prefix `.ideaven-landing` sehingga tidak memengaruhi halaman lain, termasuk preflight, token warna, dan Font Awesome.
- Font lokal (Jost, Plus Jakarta Sans) dan aset (logo, favicon, ilustrasi, vendor Font Awesome) disalin ke `apps/web/public`.
- Interaksi landing (menu mobile, navbar, partikel hero, toggle bahasa) dijalankan di client. Toggle bahasa memakai `useI18n().setLocale` milik aplikasi, jadi pilihan bahasa landing sama dengan halaman internal.
- Link internal landing diarahkan ke route asli (mis. CTA "Mulai Sekarang"/"Buat Karya" → `/start`, "Masuk" → `/login`, "Jelajahi" → `/explore`) dan navigasi antarhalaman memakai router Next.js.
- Komponen landing lama tetap disimpan di `apps/web/src/components/landing/` (tidak dihapus) agar test dan riwayat tidak rusak.
- Metadata root + halaman utama diperbarui: judul, deskripsi, OG/Twitter image (`/images/og-ideaven.png`), favicon, `themeColor`, JSON-LD Organization. `robots.ts` dan `sitemap.ts` lama tetap dipakai (tidak diduplikasi).

## 3. Daftar file yang ditambahkan, diubah, dan dihapus

### Ditambahkan
- `apps/web/src/app/landing/landing.css` — CSS landing asli yang di-scope ke `.ideaven-landing` + font lokal + Font Awesome.
- `apps/web/src/components/landing/v2/ideaven-landing.tsx` — komponen client landing.
- `apps/web/src/components/landing/v2/landing-markup.ts` — markup landing asli dengan link yang sudah dipetakan ke route IDEAVEN.
- `apps/web/src/components/landing/v2/landing-dictionary.ts` — kamus EN + atribut EN + meta dari landing baru.
- `apps/web/src/components/landing/v2/ideaven-hero-particles.ts` — partikel hero (port bertipe + cleanup SPA).
- `apps/web/public/favicon.svg`, `apps/web/public/favicon.ico`.
- `apps/web/public/fonts/**`, `apps/web/public/images/**`, `apps/web/public/vendor/fontawesome/**`.
- `docs/INTEGRATION_LANDING_REPLACEMENT.md` — laporan ini.

### Diubah
- `apps/web/src/app/page.tsx` — homepage memakai `IdeavenLanding`, metadata + JSON-LD.
- `apps/web/src/app/layout.tsx` — metadata/OG/icons/themeColor/locale; `lang="id"`.
- `apps/web/src/app/globals.css` — latar warm white khusus route landing (`body:has(.ideaven-landing)`).

### Dihapus
- Tidak ada file project lama yang dihapus. Dua file salinan `public/robots.txt` dan `public/sitemap.xml` dibatalkan pemasangannya karena bentrok dengan `src/app/robots.ts` dan `src/app/sitemap.ts` yang sudah ada.

### Dependencies
- Tidak ada dependency yang ditambah, dihapus, atau diubah. `package.json`, `pnpm-lock.yaml`, dan modul Go tidak disentuh.

## 4. Daftar route yang disinkronkan

| Tujuan di landing baru | Route asli IDEAVEN | Status |
| --- | --- | --- |
| Logo / brand | `/` | 200 |
| Fitur, Kemampuan, Semua Fitur | anchor `#features`, `#aboutcreator`, `#vision`, `#flow`, `#audience`, `#ecosystem` | target ada di halaman |
| Mulai Sekarang / Buat Karya / Daftar | `/start` | 200 → `/register?next=...` (anonim) |
| Masuk | `/login` | 200 |
| Jelajahi / Jelajahi Karya | `/explore` | 200 |
| Komunitas | `/community` | 200 |
| Belajar | `/learn` | 200 |
| Harga | `/pricing` | 200 |
| Tentang IDEAVEN | `/docs` | 200 |
| Feedback | `/feedback` | 200 |
| Footer ikon cepat | `#features`, `#flow`, `#audience`, `/start` | valid |

Route lama lain tetap tersedia dan tidak diubah: `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/dashboard`, `/dashboard/projects`, `/dashboard/projects/new`, `/dashboard/templates`, `/dashboard/extensions`, `/dashboard/extensions/[id]`, `/builder/[id]`, `/builder/[id]/asset-studio`, `/blockly`, `/community/ask`, `/community/post/[id]`, `/creators/[username]`, `/learn/[slug]`, `/p/[slug]`, `/profile`, `/settings`, `/settings/account`, `/settings/appearance`, `/settings/security`, `/privacy`, `/terms`, `/robots.txt`, `/sitemap.xml`.

## 5. Fitur lama yang dipertahankan
- Backend Go (`apps/api`) dan seluruh test-nya tidak diubah.
- Database, migration, session, autentikasi, OAuth, project system, builder, Blockly, Code/Monaco, runtime 2D/3D, asset studio, export, AI/credits, email, community, i18n, security headers, rewrites, `robots.ts`, `sitemap.ts` tetap utuh.
- Halaman internal tetap memakai layout, header, dan footer lamanya. Tema gelap/terang dan aksen violet halaman internal tidak diubah agar tidak ada regresi UX.

## 6. Perubahan dependencies
- Ditambahkan `chart.js` (`^4.4.0`) di `apps/web` untuk grafik radar ilustrasi di bagian Ekosistem. Library dimuat dinamis hanya saat kartu mendekati viewport.
- `three` sudah ada di dependencies `apps/web`; sekarang dipakai untuk stage 3D interaktif di blok Game 2D & 3D dan juga dimuat dinamis.
- Google Fonts tidak dipanggil dari jaringan; font landing tetap lokal.

## 7. Hasil build dan testing (dijalankan nyata)

| Pemeriksaan | Hasil |
| --- | --- |
| `pnpm --filter @ideaven/web check` (`tsc --noEmit`) | Lulus (exit 0) |
| `pnpm --filter @ideaven/web build` (Next.js production) | Lulus (exit 0), 38 route, `/` 18.1 kB / 151 kB first load |
| `pnpm --filter @ideaven/web test` (Vitest) | 8 file, 177 test lulus (exit 0) |
| `go vet ./...` di `apps/api` | Lulus (exit 0) |
| `go test -count=1 ./...` di `apps/api` | Semua paket lulus (exit 0) |
| Playwright desktop 1440×900 | Judul partikel aktif (`is-particle`), partikel bergerak, pointer mengubah partikel, font Jost/Plus Jakarta/Font Awesome terpakai, latar warm white |
| Playwright mobile 390×844 | Tanpa overflow horizontal (`scrollWidth = 390`), partikel aktif, menu mobile buka/tutup dengan `aria-expanded` dan kunci scroll |
| Navigasi | Klik CTA navbar → `/start` → `/register?next=%2Fdashboard%2Fprojects%2Fnew`; klik "Masuk"/"Log In" → `/login`; navigasi client-side Next |
| Route pemeriksaan | `/login`, `/register`, `/explore`, `/community`, `/learn`, `/pricing`, `/docs`, `/start`, `/dashboard`, `/blockly`, `/privacy`, `/terms`, `/feedback` semuanya HTTP 200 dan tidak memuat landing (CSS tidak bocor) |
| Aset | Semua gambar termuat (termasuk logo putih & logo mark yang tetap tampil 56×56 dan 48×48); font & Font Awesome 200 |
| Tautan | 0 tautan `href="#"`; semua anchor `#...` memiliki target |
| SEO | `title`, `meta description`, `robots: index, follow`, canonical, OG image, Twitter image, JSON-LD Organization, `robots.txt` 200, `sitemap.xml` 200 |
| Bahasa | Toggle EN ↔ ID mengubah teks, atribut, `document.title`, `document.documentElement.lang`, dan menyimpan `ideaven-locale`; dibaca juga oleh halaman internal |
| Console error | 401 `GET /api/auth/me` saat anonim adalah respons normal AuthProvider (bukan error aplikasi) setelah API dev dijalankan |

Catatan: Lighthouse belum dijalankan langsung; pemeriksaan SEO dilakukan lewat markup, metadata, `robots.txt`, dan `sitemap.xml`.

## 8. Masalah yang ditemukan dan penyelesaiannya
1. **Bentrok `robots.txt`/`sitemap.xml`**: penyalinan file publik membuat route 500 karena Next sudah punya `src/app/robots.ts` dan `src/app/sitemap.ts`. Salinan publik dihapus; route bawaan dipakai dan mengembalikan 200.
2. **CSS landing berpotensi merusak halaman lama**: preflight, token, dan utilitas landing di-scope ke `.ideaven-landing` lewat transformasi selector. Halaman lain tetap memakai tema lamanya (diverifikasi `/pricing` dan `/login`).
3. **Tipe ketat (`noUncheckedIndexedAccess`)**: port partikel diberi tipe dan penjagaan index.
4. **Cleanup SPA**: partikel kini punya fungsi cleanup (observer, listener, RAF) agar tidak bocor saat pindah route.
5. **Hydration mismatch di halaman lama**: sudah ada sebelumnya di `SiteHeader` saat locale klien (`ideaven-locale=id`) berbeda dari render server (Inggris). Tidak diubah karena di luar cakupan landing; React memulihkan tampilan di klien.
6. **`/health` API dev bukan 200**: API dev berjalan di `:8090` dan menjawab `/api/auth/me` 401 (anonim) seperti seharusnya; tidak memengaruhi landing.

## 9. Hal yang belum selesai / catatan
- Domain produksi belum diketahui; `robots.ts`/`sitemap.ts` memakai `NEXT_PUBLIC_SITE_URL` (default `http://localhost:3000`). Isi env tersebut di produksi agar URL sitemap benar.
- Halaman internal masih memakai identitas visual lama (violet/gelap) karena tidak diubah agar tidak menimbulkan regresi. Jika ingin diselaraskan ke cobalt, lakukan sebagai batch terpisah.
- Hydration mismatch i18n pada halaman lama (lihat poin 8.5) belum diperbaiki.
- Skrip E2E lama yang membutuhkan database/akun/API penuh tidak dijalankan; yang dijalankan adalah unit/integration test, Go test, build produksi, dan pemeriksaan Playwright khusus integrasi landing.
- Belum ada commit/push/deploy.

## 10. Cara menjalankan setelah integrasi
Dari `D:\projek-ideaven\ideaven-landing\ideaven-landing`:

```bash
pnpm install
pnpm dev:full        # menjalankan web + API (lihat scripts/dev.ps1)
# atau terpisah:
pnpm --filter @ideaven/web dev        # web http://localhost:3000
cd apps/api && go run ./cmd/api       # API (lihat apps/api/.env)
```

Landing page: `http://localhost:3000/`. Halaman internal memakai route yang sama seperti sebelumnya, mis. `/login`, `/explore`, `/pricing`, `/dashboard`.

## 11. Pembaruan lanjutan: motion, 3D, Chart.js, bahasa otomatis, SEO

### 11.1 Efek magnet partikel judul
- Radius magnet diperkecil dari `max(52, fontSize × 1.1)` menjadi `max(20, min(40, fontSize × 0.36))` dan kekuatan dorong diturunkan dari 15 menjadi 6 dengan falloff kuadrat. Partikel di sekitar kursor kini bergerak halus dan tidak meledak.

### 11.2 Motion ala Kodular
- CSS landing yang sudah ada memuat keyframe Kodular (`float-left/right`, `breathe`, `pulse-glow`, morphing navbar, `animation-timeline: scroll()`).
- Ditambahkan lapisan motion baru di `apps/web/src/app/landing/landing-motion.css` dan `apps/web/src/components/landing/v2/ideaven-landing-fx.ts`:
  - Scroll reveal bertahap (stagger) untuk judul bagian, kartu capability, ikon ekosistem, kartu audiens, dan kartu chart.
  - Tilt 3D lembut mengikuti pointer pada ilustrasi capability (khusus perangkat dengan pointer presisi).
  - Blob dekoratif hero bergerak lambat.
  - Hover lift pada sel audiens, ikon ekosistem, dan tombol CTA.
  - Fokus keyboard `:focus-visible` yang jelas.
  - Semua efek gerak dinonaktifkan saat `prefers-reduced-motion: reduce`; animasi SMIL SVG hero dijeda.

### 11.3 Stage 3D (Three.js) referensi game populer
- Di blok “Game 2D & 3D” ditambahkan stage interaktif (`ideaven-game-stage.ts`): pulau voxel mengambang bergaya block-building dan koin emas berputar bergaya platformer klasik, memakai palet cobalt IDEAVEN.
- Dapat diseret untuk memutar, punya parallax hover, jeda saat di luar layar/tab tersembunyi, satu frame statis untuk reduced motion, dan fallback diam jika WebGL tidak tersedia.
- Three.js dimuat malas (`import("three")`) saat blok mendekati viewport sehingga tidak menambah beban awal.

### 11.4 Grafik radar (Chart.js)
- Di bagian “Ekosistem IDEAVEN” ditambahkan kartu grafik radar enam kemampuan (`ideaven-ecosystem-chart.ts`) sebagai ilustrasi visual; angka sumbu disembunyikan agar tidak terkesan statistik palsu. Label mengikuti bahasa aktif dan `aria-label` dalam bahasa aktif.
- Chart.js dimuat malas saat kartu mendekati viewport.

### 11.5 Bahasa otomatis dari browser
- `detectLocale()` memakai `navigator.languages[0]`: bila berawalan `id` → Bahasa Indonesia, bahasa lain → English. Pilihan manual lewat tombol bahasa tetap disimpan di `ideaven-locale` dan disinkronkan ke akun.
- Judul dokumen, meta description, OG/Twitter, dan `html lang` ikut diperbarui. MutationObserver kecil menjaga metadata tetap sinkron setelah Next.js/React 19 melakukan commit metadata saat hidrasi.

### 11.6 SEO dan aksesibilitas
- JSON-LD kini berupa `@graph`: `Organization`, `WebSite`, dan `SoftwareApplication` dengan URL absolut dari `NEXT_PUBLIC_SITE_URL`.
- `metadata.alternateLocale` ditambahkan, OG/Twitter title ikut diperbarui saat bahasa berubah.
- Satu `h1`, alt gambar lengkap, `loading="lazy"` + ukuran eksplisit untuk gambar bawah lipatan, skip-link tetap mengarah ke `#main` milik layout (tanpa ID ganda), `aria-hidden` pada kanvas 3D dekoratif, `role="img"` + `aria-label` pada grafik.

### 11.7 Pemeriksaan yang dijalankan untuk pembaruan ini
- `pnpm --filter @ideaven/web check` lulus (exit 0).
- `pnpm --filter @ideaven/web test` lulus.
- `pnpm --filter @ideaven/web build` produksi lulus; chunk `/` tetap ringan karena Three.js dan Chart.js menjadi chunk terpisah yang dimuat malas.
- Playwright: locale `id-ID` → `html lang=id`, teks Indonesia; locale `en-US` → `html lang=en`, teks English, judul & meta description English; stage 3D siap dengan WebGL; chart radar siap; 27/27 elemen reveal tampil; tanpa overflow horizontal di 390px; tidak ada error halaman; mode `reducedMotion: reduce` tetap menampilkan semua konten dan stage/grafik merender frame statis.
- Catatan: Lighthouse tetap belum dijalankan; klaim “SEO 100%” tidak dapat dijamin hanya dari pemeriksaan lokal, tetapi metadata, struktur, performa muat awal, dan aksesibilitas sudah diperiksa.

## 12. Unified brand, engine upgrades, Sentry, ASK to AI (follow-up)

- **Unified design tokens** (`apps/web/src/app/globals.css`): warm white canvas `#faf7f2`, deep charcoal ink `#1c1f26`, cobalt `#1f47c6` / `#1737a8` / `#2f5be0`, soft blue `#4e74de` / `#eaf1ff`. Legacy `violet-*` tokens alias cobalt, so every page (login, register, dashboard, community, explore, learn, pricing, etc.) adopts the landing identity. Dark theme is charcoal + cobalt; default theme is now warm-white light. Jost (landing font) is the primary sans.
- **Logo**: `packages/ui/src/logo.tsx` and `public/images/logo.svg` now use the IDEAVEN hexagon emblem in cobalt.
- **Shared motion** (`apps/web/src/app/engine.css`): page fade-in, soft press feedback, focus ring, scrollbars, reveal/fade-up/pop keyframes; all disabled under `prefers-reduced-motion`.
- **App / 3D engine**: Kodular-like chrome — cobalt menubar (Creator, Project, Test, Export, Help, project pill), white panels, cobalt active tabs and selection. Export menu reuses the existing ExportButton.
- **2D Game engine**: Scratch-like shell (`scratch-studio.tsx`) with cobalt top bar (Berkas, Sunting, Ulangi, Tutorial, Debug, project name, Ask to AI, Export, save state), Kode / Kostum / Suara tabs, sprite list panel, Blockly workspace, costume editor (existing Asset Studio), and Sound Studio (`sound-studio.tsx`: microphone recording + tone-to-WAV generator saved through the asset API). Debug panel shows real model diagnostics. Same canonical model, runtime and export pipeline.
- **Ask to AI**: shared floating `AskAIFab` with sparkle icon and live token badge; does not block controls. Free allowance changed to **5 tokens/day** (`apps/api/internal/ai/credits.go`, `DailyFreeCommands = 5`); landing copy updated to 5.
- **Sentry**: `lib/observability/sentry.ts` lazily loads `@sentry/browser` when `NEXT_PUBLIC_SENTRY_DSN` is set, attaches `ideaven.engine` (app/game/3d/web) + route tags, buffers early errors, installs global error handlers. `ErrorIndicator` shows captured errors in-app. `RuntimeBoundary` and `error.tsx` report to Sentry. Env names documented in `apps/web/.env.example`.

### Checks
- `pnpm --filter @ideaven/web check` (tsc) exit 0.
- `pnpm --filter @ideaven/web test`: 8 files, 177 tests passed.
- `go build ./cmd/api` exit 0.
- Playwright: login page warm-white/cobalt; app builder has menubar + Ask to AI badge 5; game builder renders Scratch shell (Kode/Kostum/Suara); credits endpoint returns `dailyLimit:5`; `window.__ideavenReportError()` shows the Sentry indicator with engine + route; 0 page errors; landing logo loads (640×140 SVG). No Lighthouse run.

## 13. Unifikasi logo, ukuran header, dan tampilan engine

- `packages/ui/src/logo.tsx` kini menggambar geometri yang sama persis dengan `/images/logo.svg` (viewBox 640x140, wordmark Jost, tinggi default 32px = 146x32). Semua halaman memakai komponen ini; varian `onDark` memberi pita putih di ikon dan wordmark putih untuk top bar cobalt.
- Header situs, sidebar workspace, dan top bar engine disamakan: tinggi 76px (sama dengan navbar landing) dan logo 146x32 di landing, explore, community, learn, pricing, login, register, dashboard, serta ketiga engine.
- App/3D engine: top bar cobalt memuat satu logo + menu Creator/Project/Test/Export/Help. Baris kedua menjadi toolbar tipis (logo dan tombol kembali duplikat disembunyikan lewat `.ik-toolbar`), sehingga susunannya mendekati Kodular: palette kiri, ponsel di tengah, layers + inspector di kanan.
- 2D engine: top bar memakai logo yang sama, ditambah kolom Panggung ala Scratch di kanan (bendera hijau menjalankan runtime asli, kotak berhenti memulai ulang, kartu sprite, tombol tambah sprite). Kategori Blockly dan theme blok memakai palet cobalt; tab dalam Blockly menjadi pill cobalt.
- Simbol mojibake (â€”, Ã—, âˆ’, â–¶) di file builder diperbaiki.
- Verifikasi: `pnpm --filter @ideaven/web check` lolos; `pnpm --filter @ideaven/web test` 8 file / 177 test lolos; ukuran logo diukur 146x32 pada landing, explore, community, learn, pricing, login, register, dashboard, app builder, dan game builder.

## 14. App engine mirip Kodular + katalog komponen lengkap

- **Menu bar putih Kodular** (`kodular-actions.tsx`): logo IDEAVEN (`Logo size={32}`, satu-satunya pembeda dari referensi Kodular) + `Creator`, menu `Project / Test / Export / Help`, pill token, dan deretan ikon kanan (Preview, Code, Export, Publish, Save dengan penanda perubahan, Assets, History, Ask to AI + sisa token, Undo, Redo, tema). Baris toolbar lama tidak lagi dirender di App builder.
- **Palette Kodular** (`kodular-palette.tsx`, `kodular-catalog.tsx`): kolom kategori (ikon + nama, pill lavender saat aktif) dan daftar komponen (ikon + nama + titik info). Subkategori tampil sebagai judul grup: Layout (General/List/Navigation/Views), Monetization (General/Advertising), LEGO MINDSTORMS (LEGO EV3/LEGO NXT). Pencarian `/` mencakup semua kategori.
- **203 baris palette** sesuai daftar yang diminta. 26 komponen sudah live (drag/klik menambah ke model); 176 baris lain berstatus jujur `designed` (dinonaktifkan, alasan tampil di catatan info) dan belum punya runtime, blok, izin, atau dependensi Gradle. SDK yang sudah pensiun (AdColony, Amazon Mobile Ads) dan LeadBolt ditandai blocked/tidak terverifikasi.
- **Dokumen baru** di `docs/app-engine/`: `component-coverage-matrix.md`, `dependency-catalog.md`, `gradle-compatibility-matrix.md`, `account-and-credentials-checklist.md`, `third-party-license-register.md`, `integration-report.md`.
- Verifikasi: `pnpm --filter @ideaven/web check` lolos; tangkapan layar dev server App builder 1600x1000 dan 1280x900 diperiksa.
