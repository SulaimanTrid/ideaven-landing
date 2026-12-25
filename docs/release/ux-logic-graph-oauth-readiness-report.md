# IDEAVEN — UX Polish, Visual Logic & Live OAuth Readiness Report

Tanggal: 2026-12-25 · Branch: `wip/ideaven-checkpoint` (belum commit/push/deploy)

## Ringkasan perubahan

### Phase 1 — Tipografi editor & theme toggle

- `apps/web/src/app/engine.css`: blok "Editor typography pass" di akhir file.
  Body editor 14px, label/deskripsi/properti/kontrol 13.5–14px, hierarki
  panel dirapikan, dan aturan kompak `@media (max-width: 640px)`.
- `apps/web/src/theme/theme-toggle.tsx`: satu pill/track dengan satu thumb
  animasi (`motion.span`) untuk Light / System / Dark. Warna memakai token
  tema, durasi 0.24s, tanpa animasi sebelum mount (tidak ada flash), tombol
  `<button>` asli dengan `aria-label` + `aria-pressed`, dan durasi 0 saat
  `prefers-reduced-motion`.
- Tidak ada dependency baru; memakai `framer-motion` yang sudah ada.

### Phase 2 — Logic Graph (pengganti panel Code Text)

- `apps/web/src/lib/project-model/logic-graph.ts` (baru, pure library):
  - Katalog node: event (`When Start`, `When →`, `When ←`, `When Jump`),
    action (`Set velocity`, `If condition → set velocity`, `Set text`),
    data (`Set/Change variable`, `Get variable`), value (`Number`, `Text`,
    `Sprite`, `Multiply`, `Add`), condition (`Equals`, `Greater than`).
  - Port bertipe: `flow`, `number`, `text`, `boolean`, `sprite`, `variable`.
  - `canConnectPorts` / `connectPorts`: validasi arah, tipe, self-link, dan
    cycle; satu wire per input dan per output (wire lama diganti).
  - `graphToLogic` menurunkan graph ke Project IR yang sudah ada
    (`initialize`, `action-pressed-move-right/left/jump`, block
    `set-velocity`, `if`, `set-variable`, `change-variable`, `multiply`,
    `add`, `equals`, `greater-than`, `set-property`). Handler graph memakai
    prefix id `lg-h-`.
  - `logicToGraph` mengangkat kembali handler `lg-h-` + posisi dari
    `screen.logic.positions`.
  - `applyGraphToModel` hanya mengganti handler `lg-h-` dan posisinya;
    handler Blocks lama, `parked`, `code`, dan field layar lain tidak berubah.
  - `previewGraph`: ringkasan statis aksi/velocitas per event.
- `apps/web/src/lib/project-model/blocks.ts`, `runtime.ts`, `codegen.ts`,
  `adapters/blockly-adapter.ts`, `lib/blockly/ideaven-blocks.ts`: block
  kanonik baru `set-velocity`, `multiply`, `greater-than` (runtime, codegen,
  adapter Blockly, dan blok Blockly).
- `apps/web/src/app/builder/[id]/builder/logic-graph-mode.tsx` (baru): UI
  palette, node draggable, wire drag dari output ke input, hapus node/wire,
  field node (number/text/variable/sprite), zoom/pan/fit, undo/redo, dan
  panel live preview statis. Setiap perubahan graph di-commit ke Project IR
  lewat `commitModel` (satu langkah undo).
- `builder.tsx`, `kodular-actions.tsx`, `builder-context.tsx`: mode `code`
  sekarang merender Logic Graph; tombol menu memakai ikon `Share2` dan label
  "Logic Graph". Editor Monaco (`code-mode.tsx`) tidak dirender lagi; kode
  kustom layar tetap disimpan dan ditampilkan sebagai catatan.
- `apps/web/src/components/runtime/scene-stage.tsx`: loop 2D mengintegrasikan
  velocity script (`getComponentVelocity`) untuk player (clamp ke batas
  dunia) dan entity lain (props runtime x/y, bukan model).

### Phase 3 — Ikon OAuth

- `apps/web/src/icons/icon-registry.tsx`: GitLab memakai
  `@iconify-icons/logos/gitlab-icon` (tanuki 256×247), bukan wordmark
  512×111. Semua ikon brand dirender sebagai `<svg>` inline nyata dengan
  `viewBox` intrinsik, `preserveAspectRatio="xMidYMid meet"`, dan
  `block shrink-0` (menghilangkan placeholder `<span>` Iconify saat SSR).
- `apps/web/src/components/auth/oauth-button.tsx`: kotak ikon fixed-size
  flex-centered (`data-oauth-icon-box`), tombol `inline-flex`, label
  `truncate`. `components/settings/connected-accounts.tsx` memakai ukuran
  tombol yang konsisten. Alur OAuth tidak diubah.

### Phase 4 — Toolbar Blockly

- `apps/web/src/lib/blockly/toolbar-actions.ts` (baru) dan
  `apps/web/src/components/blockly/blockly-toolbar.tsx` (baru): toolbar
  Lucide dengan zoom in `zoomCenter(1)`, zoom out `zoomCenter(-1)`,
  fit `zoomToFit()`, center `scrollCenter()`, undo, redo, dan hapus (dengan
  `window.confirm`; hapus blok terpilih atau kosongkan workspace).
- `blockly-workspace.tsx`: toolbar tampil sebagai strip di atas workspace
  (bukan overlay, jadi tidak menutupi blok di layar kecil); kontrol zoom
  bawaan dimatikan (`zoom.controls:false`), trashcan bawaan dipertahankan.
- Search blocks **tidak disediakan**: Blockly v11.2.1 tidak punya API
  pencarian toolbox/blocks. Tombol tidak dibuat (tidak ada kontrol mati).

### Phase 5 — Kesiapan OAuth server-side

- `apps/api/internal/auth/service.go`:
  - `facebookGraphAPIVersion = "v27.0"` untuk dialog, token exchange, dan
    profil Facebook (v18.0 kedaluwarsa).
  - `oauthProviderSignInReady`: Google/GitHub/GitLab/Discord siap; Facebook
    tidak (email Graph API bukan bukti terverifikasi).
  - `OAuthConfigured()`: butuh pasangan Client ID + Secret lengkap **dan**
    `oauthProviderSignInReady`. Credential saja tidak mengaktifkan Facebook.
  - Profil Facebook tetap menandai `EmailVerified=false`, jadi pembuatan akun
    baru/penautan ditolak; jalur login akun lama yang sudah tertaut tetap ada.
- `apps/api/.env.example`: komentar diperbarui (callback lokal, Discord,
  Facebook v27.0 nonaktif untuk sign-in baru). Tidak ada credential asli.
- `docs/auth/oauth-provider-setup.md`: tabel status provider, callback lokal
  `http://localhost:8090/api/auth/oauth/{provider}/callback`, aturan
  readiness, Graph API v27.0, langkah uji live, dan batasan.
- Secret tidak ditulis ke log/response; alur state/PKCE/session/linking tidak
  diubah.

### Phase 6 — Test baru

- `src/theme/editor-typography.test.ts`
- `src/theme/theme-toggle.test.tsx`
- `src/components/auth/oauth-button.test.tsx` (diperluas)
- `src/components/blockly/blockly-toolbar.test.tsx`,
  `src/lib/blockly/toolbar-actions.test.ts`
- `src/lib/project-model/logic-graph.test.ts` (koneksi/tipe/cycle, vertical
  slice runtime: Start → Speed=200, tombol → velocity 200; `set-velocity-if`;
  serialisasi JSON + roundtrip posisi; handler legacy/parked/custom code;
  preview)
- `apps/api/internal/auth/oauth_mock_test.go` dan `hardening_test.go`:
  Graph API v27.0, ketersediaan provider (credential lengkap + approval),
  Facebook tidak aktif meski credential ada, authorize URL memuat PKCE,
  `EmailVerified=false`.

## Hasil verifikasi

### Regresi (Phase 6)

| Pemeriksaan | Hasil |
|-------------|-------|
| `pnpm exec tsc --noEmit` (apps/web) | Lulus, exit 0 |
| `pnpm exec vitest run` (apps/web) | 23 file, 279 test lulus, exit 0 |
| `pnpm exec next build` (apps/web) | Lulus, build produksi selesai, exit 0 |
| `go build ./...` (apps/api) | Lulus, exit 0 |
| `go vet ./...` (apps/api) | Lulus, exit 0 |
| `go test -count=1 -p 1 -timeout 120s ./...` (apps/api) | **Semua paket `ok`, exit 0, tidak ada package yang menggantung** (19 paket dengan test; paket tanpa test ditandai `[no test files]`) |
| `gofmt -l` | Beberapa file lama memang belum ter-gofmt (mis. `oauth_mock_test.go`); diff gofmt hanya alignment lama, tidak termasuk perubahan ini |

Tidak dilakukan: live OAuth login (Client ID/Secret asli belum diisi), uji
production database, email/SMS, DNS, commit/push/deploy.

### Browser QA (Phase 1–5, 7)

- Tool: Playwright 1.65.1, Chromium headless, script
  `scripts/e2e-ux-visual-qa.mjs`.
- Environment: Next dev `http://127.0.0.1:3000`, Go API `:8090`
  (`go run ./cmd/api`), PostgreSQL lokal, admin dev.
- Viewport: desktop **1440×900** dan mobile **390×844**.
- Akun/proyek: proyek tipe App (Kodular builder: Designer, Logic Graph,
  Blocks) berisi sprite `player-1` (Player) dan variabel `Player Speed`;
  proyek tipe 2D (Scratch studio); halaman `/blockly` untuk uji API Blockly
  langsung; halaman publik `/login`, `/`, `/settings/security`,
  `/dashboard/projects/new`.
- Hasil akhir: **108 passed, 0 failed, 0 console error / uncaught page
  error**. Bukti mentah: `docs/release/qa-evidence/results.json`.
- Screenshot: `docs/release/qa-evidence/01-login-light.png` …
  `24-blockly-toolbar-mobile.png` (lihat daftar di bawah).

#### Theme switch (Phase 2)

Diuji di `/dashboard` (1440×900), `/login`, dan reload:

- Default kunjungan pertama: light (`data-theme` tidak di-set, `aria-pressed`
  Light=true).
- Light → Dark: `html[data-theme=dark]`, localStorage `dark`, background
  `rgb(250,247,242)` → `rgb(21,23,28)`; thumb bergerak bertahap (x 0 → 52.57
  → 59.2 → 60, durasi 240ms) dan kembali saat Dark → Light.
- Rapid toggling 5× berakhir konsisten (state, localStorage, aria, warna
  sama).
- Reload: `html[data-theme=dark]` sudah terpasang saat `DOMContentLoaded`;
  trace tema selama reload hanya berisi `dark` (tidak ada flash terang).
- Keyboard: Tab memindah fokus ke tombol, Enter memilih System, Space memilih
  Dark; `aria-pressed` + `aria-label` ada.
- `prefers-reduced-motion`: thumb langsung di posisi akhir (x=60 setelah
  30ms), tanpa animasi slide.
- Preferensi tema juga terbaca di `/login` setelah reload.

Perbaikan yang dibuat saat QA (dan sekarang ikut di branch):

- `layout.tsx`: bootstrap tema dari `next/script` diganti `<script>` inline
  biasa yang berjalan saat parsing, dan ikut menyelesaikan `system` lewat
  `matchMedia`; `theme-provider.tsx` membaca preferensi dari localStorage
  secara lazy (tidak menimpa dengan light pada effect pertama). Sebelum
  perbaikan, trace reload menunjukkan tema `null` sampai ~895ms lalu flash
  light → dark.
- `engine.css`: warna header node/preview Logic Graph dipindah dari kelas
  pastel tetap ke kelas `.lg-head-event/action/condition/value`, `.lg-out`,
  `.lg-cond` yang punya nilai light dan `[data-theme="dark"]` (kontras AA).
- `engine.css`: `.ik-mb-icon` (dipakai toolbar Logic Graph) diberi warna
  dark-theme agar tidak gelap di atas permukaan gelap; menubar mobile
  (`≤767px`) menjadi scroll horizontal di dalam dirinya sendiri sehingga
  tidak lagi mendorong lebar halaman.

#### OAuth branding (Phase 5)

- API `/api/auth/oauth/providers`: hanya flag boolean
  `{"discord":true,"facebook":false,"github":false,"gitlab":false,"google":true}`;
  tidak ada credential/secret di DOM maupun HTML halaman.
- Login: Google & Discord (credential lengkap) aktif; GitHub, GitLab,
  Facebook disabled dengan penjelasan "This sign-in provider is not
  configured yet." Klik provider disabled tidak berpindah/redirect.
- Facebook tidak pernah aktif untuk sign-in meski credential lengkap
  (readiness check server-side).
- Ikon: Google, GitHub, GitLab, Facebook, Discord — `<svg>` inline nyata,
  pusat ikon di dalam kotak tepat di tengah (Δ 0.00,0.00 px), tidak ada
  rotasi/skew/geser (computed `transform: none`, `rotate: none`),
  `preserveAspectRatio="xMidYMid meet"`. GitLab memakai tanuki dengan viewBox
  `0 0 256 247` (bukan wordmark). Kotak render 18×18 untuk semua ikon; rasio
  intrinsik dijaga oleh `meet`, jadi ikon non-persegi (mis. Discord 256×199)
  di-letterbox di tengah, bukan diregangkan/dimiringkan.
- Connected accounts (`/settings/security`): 3 tombol brand (Google, GitHub,
  GitLab); ikon tepat di tengah kotaknya dan sejajar vertikal dengan tombol
  (Δy 0.00), tanpa skew.
- Live OAuth login tidak diuji (belum ada credential asli).

#### Logic Graph (Phase 3)

Semua langkah dijalankan lewat mouse/keyboard nyata di browser:

| Langkah | Hasil |
|---------|-------|
| Tambah node dari palette | 9 node (key-right, set-velocity, sprite ×2, get-variable ×2, number ×2, event-start, set-variable, variable-name), dari 17 node palette |
| Pindah node (drag) | Semua node dipindah dan posisinya tersimpan (`screen.logic.positions`, 9 posisi) |
| Field node | Sprite `player-1`, variable `Player Speed`, number `200`, set-variable `Player Speed` tersimpan |
| Hubungkan execution & data port | 7 wire valid: key-right→set-velocity (flow), get-variable(Player Speed)→set-velocity.vx, number(0)→set-velocity.vy, sprite(player-1)→set-velocity.sprite, event-start→set-variable (flow), number(200)→set-variable.value, get-variable(Player Speed)→set-variable.variable-name |
| Validasi tipe | flow→number ditolak ("Type mismatch: flow cannot connect to number."); number→sprite ditolak ("Type mismatch: number cannot connect to sprite."); pesan hilang setelah wire valid |
| Hapus & sambung ulang wire | Klik wire menghapus (7→6, "Wire removed."), drag ulang menyambung kembali (6→7) |
| Zoom in/out | 100% → 120% → 110%, transform SVG berubah (`scale(1.1)`) |
| Pan & Fit | Drag area kosong menggeser `translate(0,0)` → `translate(-70px,-45px)`; Fit menampilkan semua node di dalam board (zoom 90%) |
| Undo/redo | 9→10 (tambah node) →9 (undo) →10 (redo) →9 (undo) |
| Save & reload | 2 handler `lg-h-` tersimpan di Project IR (`action-pressed-move-right`, `initialize`); reload memulihkan 9 node, 7 wire, field, posisi, dan preview tetap mengevaluasi `Player Speed = 200` |
| Ubah nilai variable | Number `200` → `100` → … memengaruhi preview statis dan runtime (`Speed=-400` pada uji kontrol) |

Layout penting yang tersimpan di IR (`action-pressed-move-right`):

```json
{"kind":"statement","type":"set-velocity","inputs":{"componentId":"player-1"},
 "slots":{"vx":{"type":"get-variable","inputs":{"name":"Player Speed"}},
          "vy":{"type":"number","inputs":{"value":0}}}}
```

Runtime 2D preview (klik **Preview**, entity `[data-entity="player-1"]`,
x diukur dari `style.left`):

- Mulai di x=100 (layar phone 390, batas kanan dunia x=354).
- Tahan ArrowRight: x `100 → 203.974 → 307.987 → 340.513` (bergerak nyata
  di layar, ±104 px/s, bukan hanya berubah di graph).
- Lepas ArrowRight: x `340.513 → 354 → 354 → 354` (berhenti di batas kanan
  dunia; lihat catatan release di bawah).
- Kontrol negatif: ubah `Player Speed = -400`, tutup preview lalu buka lagi,
  tahan ArrowRight: x `100 → 5.5` (bergerak **kiri**). Ini membuktikan
  velocity script meng-override gerakan bawaan tombol (bawaan +190 px/s ke
  kanan), bukan kebetulan gerakan bawaan.
- **Stop** mengembalikan ke Designer.

Perbaikan yang dibuat saat QA:

- `logic-graph-mode.tsx`: pesan error/watchlist dipindah menjadi overlay di
  atas board. Sebelumnya bar pesan mengubah tinggi layout; saat wire baru
  dimulai pesan di-clear sehingga seluruh board bergeser ~26px di tengah drag
  dan drop mendarat di port yang salah (terbukti: number→sprite tidak
  menghasilkan error dan wire salah tersambung). Sekarang posisi node tidak
  bergeser saat pesan muncul/hilang, dan skenario uji lolos.
- `logic-graph-mode.tsx`: commit posisi akhir drag tidak lagi memanggil
  `commitGraph` di dalam updater `setGraph` (menghilangkan warning React
  "Cannot update a component while rendering a different component" dari
  console); memakai ref graph terbaru.
- Pan gesture (drag area kosong board) ditambahkan karena state `pan` sudah
  ada tetapi belum punya gestur UI; teks "How to use" diperbarui.

#### Preview statis vs runtime

- **Live Preview (STATIC)** di panel kanan Logic Graph adalah ringkasan murni
  dari graph (`previewGraph`): daftar event → aksi, nilai velocity, dan
  variable. Ia tidak menjalankan loop, tidak membaca keyboard, dan memakai
  nilai default (0) sampai ada node `Set variable`. Teks di panel menyatakan
  ini ("Values use default variables (0) until changed by a Set variable
  node. Press Preview to run the real runtime."). Keterbatasan ini memang
  desain UI, bukan bug runtime.
- **Preview** (tombol Play) menjalankan runtime 2D sungguhan
  (`scene-stage.tsx`): keyboard dibaca, handler `action-pressed-move-right`
  dijalankan, velocity diintegrasikan per frame, sprite bergerak di layar.

#### Blockly toolbar (Phase 4)

Diuji di builder mode **Blocks** dan di halaman `/blockly` dengan efek API
nyata (bukan hanya ikon):

| Tombol | Bukti efek nyata |
|--------|------------------|
| Zoom In | `zoomCenter(1)`: scale `.blocklyBlockCanvas` 0.9 → 0.99 |
| Zoom Out | `zoomCenter(-1)`: 0.99 → 0.9 |
| Zoom to Fit | `zoomToFit()`: translate(435.9,239) scale(0.9) → translate(12.3,35.5) scale(2) (workspace pas di layar) |
| Center Workspace | drag workspace ke translate(53,-72), klik Center → kembali ke translate(435.9,239) |
| Undo | setelah hapus blok 3→2, Undo mengembalikan 3 blok |
| Redo | Redo menghapus lagi 3→2 |
| Delete | dengan blok terpilih: dialog "Delete the selected block? You can undo this with Undo."; Cancel mempertahankan 3 blok; OK 3→2. Tanpa pilihan: dialog "The workspace has no selected block. Clear ALL blocks? You can undo this with Undo."; OK → 0 blok; Undo mengembalikan 2 blok (jumlah sebelum clear) |

- Builder Blocks: 7 tombol aksi nyata, tanpa tombol pencarian mati; toolbox
  14 kategori; toolbar berada di alur normal (di atas workspace, tidak
  menutupi blok: top blok ≥ bottom toolbar).
- 2D editor (Scratch studio): 7 kontrol toolbar ada dan berfungsi, 8
  kategori toolbox.
- Mobile 390×844 (`/blockly`): toolbar 7 tombol muat dan tidak menutupi
  workspace (toolbar bottom 89 = svg top 89), tanpa overflow halaman.
- Search blocks tidak disediakan (API tidak ada di Blockly v11.2.1); tidak
  ada tombol mati.

#### Halaman lain & mobile (Phase 1)

- Login light & dark: kontras semua teks sampel ≥ WCAG AA (0 di bawah AA),
  tanpa overflow.
- Dashboard 1440 light/dark: 0 teks sampel di bawah AA, tanpa overflow;
  toggle tema ada satu yang terlihat.
- App Designer: tipografi builder body 14px, panel head 13px, mode tabs
  13px, item palette 14px; tanpa overflow @1440.
- Ask to AI: FAB membuka panel `aside[aria-label="Ask AI"]`, FAB
  disembunyikan saat panel terbuka, tanpa overflow horizontal, tombol Close
  menutup panel dan mengembalikan FAB.
- 3D gate: halaman proyek baru menampilkan badge "Coming Soon" dan tombol 3D
  disabled; URL langsung `?type=3d` tetap di pemilih environment.
- Mobile 390×844: dashboard, halaman 3D gate, App Designer, Logic Graph,
  Preview mode, 2D editor, login, landing — **0px overflow horizontal** dan
  tanpa error halaman. Menubar builder mobile bisa di-swipe horizontal;
  Logic Graph mobile menampilkan palette + board (node di luar board bisa
  dijangkau dengan pan) + Live Preview di bawah.

#### Kontras yang masih di bawah AA / fitur belum matang

Ini dicatat apa adanya dari QA, tidak disembunyikan:

1. **Chrome Kodular builder dan studio 2D belum mengikuti dark theme.**
   Menubar, project bar, panel Palette komponen, dan inspector masih memakai
   warna terang hard-coded (`#fffdf9`, `#3c4250`, dst.) walau
   `html[data-theme=dark]`. Di halaman Logic Graph dark, panel kiri Palette
   komponen yang terbuka setelah reload menampilkan heading "Palette"
   dengan kontras 1.01 (teks gelap di panel gelap). Lihat screenshot
   `11-logic-graph-dark.png`. Logic Graph, panel preview, dan toolbar-nya
   sendiri sudah theme-aware dan lolos AA. Memperbaiki seluruh chrome
   berarti redesign di luar scope "jangan ubah desain editor yang sudah
   disetujui", jadi didokumentasikan sebagai pekerjaan lanjutan.
2. **Penghentian gerakan saat tombol dilepas belum didukung Logic Graph.**
   Palette tidak punya event "When key released" dan `set-velocity` bekerja
   sebagai kecepatan tetap sampai ada node lain yang mengubahnya, sehingga
   setelah ArrowRight dilepas sprite terus bergerak ke kanan sampai batas
   dunia (x=354). Yang berhenti saat keyup adalah gerakan bawaan runtime;
   velocity script tetap berlaku (terbukti dengan kontrol negatif -400 yang
   bergerak ke kiri). Perlu node/event release atau velocity 0 on-release
   bila fitur ini diinginkan.
3. **Mobile Logic Graph**: board hanya ±261px tinggi di bawah palette
   horizontal, node di kanan terpotong dan harus di-pan; Live Preview berada
   di bawah board. Berfungsi, tetapi bukan pengalaman editor mobile yang
   ideal.
4. **Teks samar yang sudah ada sebelumnya**: hint palette
   "Click to add, drag to canvas, / to search…" kontras 3.19 di light (di
   bawah AA 4.5 untuk 12px); tombol global "Fix with AI" kontras 2.93 di
   dark. Keduanya di luar komponen yang diubah di batch ini.
5. **Pencarian blok Blockly** tidak tersedia (API Blockly v11.2.1 tidak
   menyediakan); tombol sengaja tidak dibuat.
6. **Roundtrip Logic Graph**: saat graph diangkat kembali dari IR, node
   sprite mendapat id `spr-<targetComponentId>` dan node `Get variable`
   yang terhubung ke `set-variable.variable-name` muncul sebagai node
   terpisah; posisi node yang dihasilkan ulang ini bisa bergeser dari
   posisi simpan jika id-nya berbeda. Untuk graph yang sudah stabil
   (disimpan setelah lift), reload memulihkan 9 node/7 wire/posisi seperti
   diuji.
7. **Proyek 2D (Scratch studio)** tidak memakai Logic Graph; Logic Graph
   hanya ada di builder tipe App/Kodular. Blockly toolbar ada di keduanya.
8. **Live OAuth** belum diuji karena credential asli belum diisi; yang
   terverifikasi adalah branding, status enabled/disabled, readiness check,
   dan tidak adanya secret di browser.

#### Screenshot evidence

| File | Isi |
|------|-----|
| `01-login-light.png`, `01-login-dark.png` | Login dengan 5 tombol OAuth, light & dark |
| `02-dashboard-desktop.png`, `02a-dashboard-light.png` | Dashboard dengan theme toggle |
| `03-connected-accounts.png` | Connected accounts (Google, GitHub, GitLab) |
| `04-landing-desktop-light.png` | Landing |
| `05-new-project-3d-gate.png` | 3D Coming Soon gate |
| `06-app-designer-desktop.png` | App Designer + palette + inspector |
| `07-logic-graph-empty.png` | Logic Graph kosong |
| `08-logic-graph-wired.png` | 9 node, 7 wire, Live Preview statis, light |
| `09-logic-graph-wire-removed.png` | Setelah wire dihapus |
| `10-logic-graph-fit.png` | Setelah Fit |
| `11-logic-graph-dark.png` | Logic Graph dark (termasuk chrome builder terang yang belum theme-aware) |
| `12-preview-2d-running.png` | Preview 2D saat sprite berjalan |
| `13-ask-ai-panel.png` | Panel Ask to AI |
| `14-blocks-toolbar-builder.png` | Mode Blocks + toolbar Blockly di builder |
| `15-2d-editor.png` | Editor 2D (Scratch studio) |
| `16-mobile-dashboard.png` | Dashboard 390×844 |
| `17-mobile-3d-gate.png` | 3D gate mobile |
| `18-mobile-app-designer.png` | App Designer mobile |
| `19-mobile-logic-graph.png` | Logic Graph mobile |
| `20-mobile-2d-editor.png` | Editor 2D mobile |
| `21-mobile-login.png` | Login mobile |
| `22-mobile-landing.png` | Landing mobile |
| `23-blockly-toolbar-desktop.png` | Toolbar Blockly `/blockly` desktop |
| `24-blockly-toolbar-mobile.png` | Toolbar Blockly `/blockly` mobile |

Cara menjalankan ulang QA (server dev web :3000, API :8090, DB lokal harus
hidup): `node scripts/e2e-ux-visual-qa.mjs`. Script menulis screenshot dan
`results.json` ke `docs/release/qa-evidence/`.

## Provider OAuth: siap vs ditunda

| Provider | Status | Syarat aktif | Catatan |
|----------|--------|--------------|---------|
| Google | Siap (kode + mock test) | Client ID + Secret lengkap | Live belum diuji |
| GitHub | Siap (kode + mock test) | Client ID + Secret lengkap | Live belum diuji |
| GitLab | Siap (kode + mock test) | Client ID + Secret lengkap | Live belum diuji |
| Discord | Siap (kode + mock test) | Client ID + Secret lengkap | Wajib `verified=true`; live belum diuji |
| Facebook | Ditunda untuk sign-in akun baru | Tidak diaktifkan oleh `OAuthConfigured` | Graph API v27.0; hanya jalur akun lama tertaut |

## Scope dan batasan Logic Graph

- Vertical slice yang berjalan nyata di runtime: event Start/key, target
  sprite, variable Speed, movement (`Set velocity` dengan `Multiply`), kondisi
  (`Equals`/`Greater than` + `If condition → set velocity`), `Set/Change
  variable`, dan `Set text`. Semua node di palette punya perilaku runtime.
- Handler Blocks lama tidak disentuh dan tetap diedit di mode Blocks.
- Kode kustom (`screen.code`) disimpan utuh, tetapi editor Monaco tidak lagi
  ditampilkan di UI; tidak ada jalur edit kode kustom dari Logic Graph.
- Posisi node disimpan di `screen.logic.positions` (kunci `lg-h-<nodeId>`)
  sehingga bertahan setelah save/reload.
- Tidak ada pencarian blok Blockly (API tidak tersedia di v11.2.1).
- Node expression yang tidak terhubung memakai nilai default 0/false saat
  diturunkan; tidak ada error runtime.
- Handler `lg-h-` yang berisi block di luar pola Logic Graph (seharusnya hanya
  muncul lewat edit manual) tidak diangkat kembali ke graph; handler Blocks
  biasa tidak terpengaruh.

## Langkah berikutnya (perlu keputusan / credential)

1. Isi credential provider di environment server (jangan di Git/chat), lalu
   jalankan langkah uji live di `docs/auth/oauth-provider-setup.md`.
2. Putuskan apakah chrome builder Kodular (menubar/projectbar/palette/
   inspector) dan studio 2D perlu dibuat theme-aware penuh di dark mode;
   saat ini belum.
3. Putuskan kebutuhan event "key released" / velocity 0 untuk menghentikan
   sprite saat tombol dilepas di Logic Graph.
4. Bila Facebook akan dipakai untuk akun baru, tambahkan bukti verifikasi
   email yang sah dan ubah `oauthProviderSignInReady`.

## Remediation 3.2 — Input Lifecycle, Dark Mode, Contrast, Mobile

### Previous defects
- Logic Graph only emitted key-pressed events; velocity persisted until changed (no key-up reset).
- Window blur/tab visibility could leave movement stuck.
- Kodular chrome, 2D studio, palette, inspector had hard-coded light colors in dark mode.
- Hint Palette contrast 3.19 and Fix with AI 2.93 below target.
- Mobile Logic Graph palette could crowd the board.

### Fixes
- Added `dispatchActionReleased` in runtime and key-up/blur/visibility reset in scene-stage.
- Added released event nodes: `event-key-right-released`, `event-key-left-released`, `event-jump-released` with lowering/lifting support.
- Dark mode overrides for Kodular chrome and 2D studio surfaces/text.
- Contrast: hint color #6b7280; panel heading uses theme ink; Fix with AI uses soft-blue.
- Mobile: collapsible palette drawer.

### Verification
- QA Playwright: 108/108 passed.
- tsc 0 errors; vitest 23 files/279 tests; Next build; Go build/vet/test pass.
