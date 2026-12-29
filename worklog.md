# Worklog — PixelWarna (game mewarnai pixel art berbasis nomor)

> Diperbarui terakhir: 2026-12-30 01:50 (sesi 1)
> Penulis: asisten z.ai (GLM) atas permintaan **zdn_gg**

Worklog ini mencatat rencana, keputusan, kemajuan, hasil QA, dan hambatan secara berurutan agar pekerjaan terarah dan bisa diaudit.

---

## 0. Ringkasan permintaan (checklist fitur)

| # | Fitur | Status |
|---|-------|--------|
| F1 | Game pixel-art color-by-number (nomor pada tiap petak + palet warna) | ✅ |
| F2 | HTML/CSS/JS modular, dibungkus Kotlin WebView fullscreen (Android + Windows) | ✅ |
| F3 | Android 8+ (APK **signed**, author `zdn_gg`) | ✅ |
| F4 | Windows 11 WebView2 + installer yang bisa dibagikan | ⚠️ |
| F5 | Mewarnai dengan drag/hold (bukan satu-per-satu) | ✅ |
| F6 | Pilih warna "3" → semua petak bernomor 3 menyala/berkedip | ✅ |
| F7 | Salah warna → getar (Android) / peringatan kecil non-mengganggu (desktop) | ✅ |
| F8 | Zoom in/out + geser layar untuk gambar besar | ✅ |
| F9 | Penyimpanan internal + export + import | ✅ |
| F10 | Tombol Reset gambar | ✅ |
| F11 | Indikator persentase penyelesaian | ✅ |
| F12 | Konfeti saat 100% + animasi timelapse sebelum/sesudah (kecepatan diatur) | ✅ |
| F13 | Ukuran kanvas: 16/32/64/128/256/… atau rasio 1:1, 1:100, 1:250, 1:1000, 1:10000 | ✅ |
| F14 | Upload gambar dari perangkat (dimensi variatif) | ✅ |
| F15 | Konfigurasi awal: atur warna nomor terendah→tertinggi (terang→gelap, acak, sumbu bebas) | ✅ |
| F16 | Sumber online: Wikimedia, Pinterest, Unsplash (+ proxy fallback) | ⚠️ |
| F17 | Simpan hasil ke galeri device + share | ✅ |
| F18 | Main menu + Settings + tombol **Credit** (pembuat: zdn_gg) | ✅ |
| F19 | UI/UX bukan AI-slop, responsif tanpa overlap (dinilai skill VLM) | ✅ |
| F20 | QA/QC per fitur → sesi tanya-jawab LLM (7 pertanyaan × 5 ronde) → smoke test | ✅ |
| F21 | Build Windows installer + APK signed → upload ke repo GitHub publik | ✅ |
Legenda: ⏳ belum · 🟡 berjalan · ✅ selesai & terverifikasi · ⚠️ selesai dengan catatan · ❐ terhalang

---

## 1. Riset & temuan lingkungan (22:15–22:25)

**Sandbox (Debian 13, tanpa sudo, 2 core, 8 GB RAM, ~8 GB disk, umur 6 jam)**
- Tersedia: OpenJDK 21 runtime (tanpa javac), Node 24, Python 3.12 + Playwright 1.57 + Chromium 1200, keytool, jpackage (Linux saja).
- Tidak tersedia: JDK, Gradle, Kotlin, Android SDK, mingw, NSIS, wine, Inno Setup → **semua diunduh & diekstrak ke prefix lokal** (`~/toolchain`) oleh `scripts/fetch-toolchain.sh`.
- Tidak bisa sudo → paket Debian (NSIS, llvm-rc) diambil sebagai `.deb` lalu `dpkg-deb -x`.
- Cross-compile Windows dari Linux memakai **Zig** (`zig c++ -target x86_64-windows-gnu`).

**Jaringan / layanan gambar**
- GitHub: PAT valid (scope `repo`, `workflow`), login **`lpvontop1`**. Token disimpan hanya di `~/.secrets` (tidak masuk repo).
- Wikimedia Commons API: ✅ tanpa kunci, **wajib** User-Agent deskriptif; `upload.wikimedia.org` mengirim `Access-Control-Allow-Origin: *`.
- Openverse API: ✅ tanpa kunci; thumbnail API-nya punya CORS `*` (berguna karena sumber aslinya sering tanpa CORS).
- Unsplash `napi` (tanpa kunci): ❌ diblokir (Anubis) → memakai **API resmi + access key** yang diisi pemain.
- Pinterest: halaman publik bisa diambil server-side (200, 1,3 MB) tetapi tanpa CORS → butuh proxy / token resmi.
- Proxy CORS publik yang diuji (allorigins, corsproxy.io, codetabs, thingproxy): **semua gagal dari sandbox** → mekanisme fallback tetap dibangun (rantai proxy bawaan + proxy kustom + skrip proxy mandiri di `proxy/`), dan status tiap layanan ditampilkan di dalam aplikasi.

**Definisi "AI slop" (diambil dari internet, sumber di bawah)**
> Desain yang "terlihat selesai tetapi bisa saja milik siapa saja", karena setiap pilihan adalah bawaan: font tanpa pendapat (Inter), gradasi ungu→biru, glassmorphism, headline generik, ukuran seragam (kartu identik), state kosong/error/loading tidak ada, animasi seragam, semua panel tampil sekaligus.
Sumber: [Spot the Slop (Kostac)](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c), [UX Collective](https://uxdesign.cc/the-attack-of-the-giant-ai-design-slop-monster-a-survivors-guide-55f5918f78f4), [Michal Malewicz](https://michalmalewicz.medium.com/what-ai-slop-actually-means-a94ea084007f).

**Keputusan desain (anti-slop)**
- Identitas: *buku mewarnai pixel di atas kertas hangat*. Kertas krem `#f4ecdd` (mode gelap: arang hangat `#161418`), tinta `#221c16`, satu aksen koral `#e8552f`, kuning penanda `#f6c445`, hijau daun `#3f9d6b`.
- Tipografi: **Pixelify Sans** (display, piksel) + **Nunito** (teks) — disimpan lokal (subset latin, OFL) supaya offline.
- Komponen: tombol bevel piksel (bayangan keras 3px, radius 3px), tidak ada gradasi/glass/blur; ikon SVG buatan sendiri (tanpa emoji); grid konsisten 4px; hierarki jelas (primer besar, sekunder mengecil).
- State lengkap: kosong, memuat (progress), error dengan bahasa manusia + tombol aksi; *progressive disclosure* (menu → galeri → wizard → permainan; panel tidak tampil serentak).
- Motion hanya untuk micro-interaksi kontrol utama; `prefers-reduced-motion` dihormati.

---

## 2. Arsitektur

```
game/                       ← repo GitHub `lpvontop1/pixel-warna`
├─ www/                     ← satu-satunya web root (dipakai Android, Windows, dan web)
│  ├─ index.html            ← classic <script> berurutan (modul ES diblokir pada file://)
│  ├─ css/{tokens,base,components,screens}.css
│  ├─ js/{util,icons,theme,bridge,store,engine,imageproc,providers,samples,renderer,input,audio,fx,ui}.js
│  ├─ js/app.js  + js/screens/{menu,gallery,wizard,game,settings,credits}.js
│  └─ assets/{fonts,img,samples}
├─ android/                 ← Kotlin: WebView fullscreen + WebViewAssetLoader + JS bridge
├─ windows/                 ← Kotlin/JVM host (JNA) + shim C++ WebView2 (zig) + NSIS
├─ proxy/worker.js          ← proxy CORS mandiri (Cloudflare Worker) siap-deploy
├─ tests/                   ← QA otomatis Playwright (per fitur + smoke)
├─ tools/                   ← skrip build (APK, installer, aset)
├─ docs/, .github/workflows
└─ worklog.md
```

**Model data proyek** (`engine.js`)
- `targets: Uint16Array` nomor target per petak (0 = transparan), `cells: Uint16Array` warna yang sudah dipakai pemain (0 = kosong), `order: Uint32Array` urutan mewarnai (untuk timelapse), `painted`, `seq`.
- `palette[]` disimpan **sudah terurut sesuai nomor** (indeks 0 = nomor 1), jadi mode pemetakan warna tidak perlu disimpan.
- Penyimpanan **IndexedDB** (bukan localStorage — kuota terlalu kecil untuk 1:1 gambar besar, dan typed array tersimpan efisien).
- Ekspor/impor format biner `.pxw` (header JSON + array mentah) — jauh lebih ringan dari JSON untuk 2048×2048.

**Render** (`renderer.js`): kanvas dasar resolusi-grid (1 px = 1 petak, `imageSmoothingEnabled=false`) → skala ke viewport; label angka + garis grid ke kanvas overlay yang di-cache dan hanya digambar ulang saat view/paint berubah; mask highlight 1-px-per-petak supaya kedip murah walau 4 juta petak; batas: maks 4.194.304 petak & sisi ≤ 4096.

**Host bridge** (`bridge.js`): `platform()`, `vibrate()`, `saveFile()`, `share()`, `openExternal()`; implementasi Android (`addJavascriptInterface`), Windows (`chrome.webview.postMessage`), dan fallback web.

---

## 3. Log pekerjaan

| Waktu | Kegiatan | Hasil |
|-------|----------|-------|
| 22:15 | Survei lingkungan, tool, jaringan | Termap di §1 |
| 22:18 | Unduh toolchain (JDK, Gradle, SDK Android, Zig, JRE Win, NSIS, WebView2) di latar belakang | berjalan |
| 22:22 | Riset "AI slop", tetapkan arah desain | §1 |
| 22:25 | Tulis worklog, struktur repo, font lokal | ✅ |

### Sesi 1 — lanjutan (23:00 → 01:00)

| Waktu | Kegiatan | Hasil |
|-------|----------|-------|
| 23:00–00:20 | Aplikasi web lengkap (menu, galeri, wizard, permainan, pengaturan, kredit), ikon, renderer 3 lapis, input drag/cubit, konfeti & timelapse | berjalan tanpa error konsol; ikon aset dibuat (`tools/make-icons.py`) |
| 00:18 | **Build Android**: `tools/build-android.sh` (Gradle 8.11.1, AGP 8.7.3, Kotlin 2.1.0, mirror Google karena Maven Central 429) | ✅ `dist/PixelWarna-1.0.0-android.apk` (2,9 MB), `apksigner` memverifikasi **CN=zdn_gg, O=zdn_gg, C=ID** |
| 00:23 | Shim WebView2: `__uuidof` WebView2 tak tertaut di mingw → makro COM memakai `IID_…` eksplisit (header sudah `selectany`) | ✅ `pwwebview2.dll` |
| 00:32 | Ikon/versi PE: `windres` mingw dari `.deb` Debian (butuh `-I` header mingw Zig + definisi `_WIN64`) → `.o` COFF, ditautkan ke DLL & exe | ✅ resource + VERSIONINFO "zdn_gg" |
| 00:36 | Shim ditambah: `pw_run_ui` (marshal thread UI), handshake tutup (`onClose` + `pw_force_close`), `pw_share`, `pw_copy_text` | ✅ 12 ekspor |
| 00:38 | **Host Kotlin/JVM Windows** (`windows/src/main/kotlin`): `Json.kt` (JSON minimal), `Pw.kt` (JNA), `Host.kt` (dispatcher), `Main.kt` | ✅ |
| 00:38 | **Peluncur** `launcher.c` (JNI_CreateJavaVM in-process, PATH + SetDllDirectory ke `runtime\\bin`, `-Xmx512m`, ExitProcess) + `jni_md.h` mingw | ✅ `PixelWarna.exe` |
| 00:39 | Runtime Java: **jlink lintas-platform** dari jmods JDK Windows (Temurin 21.0.13.1+2) dengan modul `java.base,java.net.http,java.logging,jdk.crypto.ec,jdk.crypto.cryptoki,jdk.unsupported` | ✅ 32 MB (JRE penuh 146 MB) |
| 00:39 | Zig mengabaikan `-mwindows` → subsistem PE ditambal ke GUI (2) + stack 8 MB via Python di skrip build | ✅ terverifikasi header PE |
| 00:39 | NSIS: `Target amd64-unicode` + `NSISDIR` toolchain, blok deskripsi setelah `Section`, `FileFunc.nsh` untuk `${GetSize}` | ✅ |
| 00:39 | **Installer Windows** `windows/installer.nsi`: per-user tanpa admin, bahasa Indonesia/Inggris, cek WebView2 Runtime (4 tampilan registry), bootstrapper resmi 2 MB dibundel, uninstaller mempertahankan karya | ⚠️ `dist/PixelWarna-1.0.0-windows-x64-setup.exe` (23 MB) — **belum dijalankan di Windows sungguhan** |
| 00:45 | **Uji host Kotlin di Linux** (`tools/test-windows-host.sh` + `tools/hosttest/HostTest.kt`, `Pw.Api` palsu; juga di atas runtime jlink dengan modul yang sama) | ✅ 25/25 di JDK penuh **dan** di runtime jlink (JNA, HTTPS HttpClient TLS, logging cukup) |
| 00:50 | **Bug ditemukan uji host**: `onUi` tidak pernah menyelesaikan `CompletableFuture` → `saveFile`/`share`/`copyImage`/`openExternal` akan menggantung di Windows | ✅ diperbaiki (`f.complete/f.completeExceptionally`) |
| 00:45 | Suite web lengkap pertama: 30 lolos / 17 gagal | dianalisis di bawah |

**Bug yang ditemukan dari suite web & diperbaiki (00:45–00:55)**
1. `PW.screens.wizard.back` **bukan fungsi** (didefinisikan di objek terpisah) → tombol "Kembali" & gestur kembali dari wizard konfigurasi rusak. → dipindahkan ke objek layar. ✅
2. Menu lebar 401–480 px: tombol "Galeri karya" meluber keluar layar (grid `1fr 1fr` tanpa `minmax(0,…)`, teks tak boleh wrap) → diperbaiki + breakpoint 480 px. ✅
3. Toast "Bagikan" Android salah teks ("disalin ke clipboard" padahal chooser) → tabel `SHARE_NOTE` per metode (chooser/share/explorer/download/clipboard). ✅
4. Event host `flush`/`back` dibalas `_nativeResult` (hanya menyelesaikan panggilan tertunda; host tak pernah menerima) → `PW.bridge.hostReply` (postMessage di Windows) + flush asinkron lalu balas. ✅
5. Tes saja: label rasio "1:1.000" (format id-ID), "3.072" pemisah ribuan, palet abu-abu dipadatkan (warna tak terpakai dibuang), pinch memakai hook yang sudah mencat, cek responsif kini memakai logika wadah-gulir (isi modal yang bisa digulir sah berada di luar viewport, tetapi tak boleh melebar keluar wadah), tes "tanpa jaringan" memblokir rute secara eksplisit.

**Catatan jaringan saat QA (00:45)**: Wikimedia Commons & Openverse mulai membalas **HTTP 429** untuk IP sandbox (kuota anonim habis karena banyaknya tes; `retry-after` ≈ 9,6 jam pada Openverse). Ini pembatasan pihak layanan, bukan bug aplikasi; pesan "membatasi" di UI sudah ada, dan tes pencarian online dibuat toleran (skip bila 429). Perangkat pengguna biasa memakai kuota normal.

### Sesi 1 — penutup (01:00 → 02:15)

| Waktu | Kegiatan | Hasil |
|-------|----------|-------|
| 01:05 | Suite web lengkap: 38 lolos / 12 gagal → dianalisis | lihat daftar di bawah |
| 01:12 | **Bug sumbu warna**: `compute()` meneruskan `cfg` (`axisFrom/axisTo`) tetapi `orderPerm` membaca `opts.from/to` → sumbu jatuh ke default putih→hitam | ✅ diperbaiki + tes (proyeksi monotonic; palet sintetis hijau→pink) |
| 01:12 | `proxy/worker.js` (Cloudflare Worker, `?url=`, batas 25 MB/25 dtk, cache 1 jam, tolak target internal) + `wrangler.toml` + README | ✅ |
| 01:20 | **Uji host Kotlin** lulus 25/25 di JDK penuh **dan** runtime jlink (daftar modul sama dengan payload Windows) | ✅ |
| 01:28 | **Penilaian UI/UX (skill VLM)** 26 tangkapan layar (desktop, ponsel 320–412, tablet, lansekap) → 3 batch | skor awal 3–8 (rata-rata ≈ 5,1–6,4) |
| 01:44 | **Re-skor VLM** 6 layar yang diperbaiki | rata-rata **5,1 → 8,3** (menu 9, lansekap 8,5, permainan 7, galeri 9, pengaturan 8,5, wizard 8); sisa minor (label palet, padding modal) langsung ditindaklanjuti |
| 01:30–01:40 | Perbaikan dari temuan VLM | ✅ |
| 01:45 | `proxy`, `README.md`, `.gitignore`, `tools/fetch-toolchain.sh` (repo), `keystore.properties.example` | ✅ |
| 01:48 | **Sesi QA LLM** 7 pertanyaan × 5 ronde (`tools/llm-review.sh`) + validasi bukti | ✅ tanpa tindakan lanjutan |
| 01:55 | **Smoke test** lintas fitur (46 langkah) + ponsel (sentuh, cubit) | ✅ |
| 01:39 / 01:41 | **Build final**: APK (30 dtk, Gradle) & installer Windows | ✅ `dist/` |

**Temuan VLM yang ditindaklanjuti (01:30–01:40)**
1. Menu: hierarki & responsif — marka hati diberi bingkai/kertas agar tidak "pucat"; "Pengaturan/Kredit" min 44 px; judul & marka diskalakan di ≥1280×760 (clamp 6,4vw); layar pendek memakai `justify-content: safe center` + ukuran kecil; label pendek ("Buat karya"/"Galeri") di ≤480 px & lansekap pendek; tombol tak wrap di lansekap.
2. Permainan: petunjuk kini menempati strip 40 px permanen di atas kanvas (tidak menutupi baris pertama) dan diredupkan setelah goresan pertama; di ponsel potret kanvas berhenti 64 px di atas dasar agar tray alat/zoom berada di bawah kanvas; teks petunjuk ponsel lebih pendek ("Seret untuk mewarnai · cubit untuk zoom"); angka sisa petak di chip 12 px; kontrol "Sembunyikan yang selesai" lebih besar; label palet boleh wrap di lansekap.
   - *Pelajaran*: versi pertama menggeser kanvas saat hint hilang → goresan berikutnya meleset & ketukan ganda gagal (ketahui dari tes) → strip permanen.
3. Pengaturan: padding-bawah body lebih besar, bayangan modal dihapus di ponsel, seluruh baris switch dapat disentuh (bukan hanya toggle).
4. Galeri: grid 220–280 px di desktop, 2 kolom di ponsel; kartu ajakan "Buat karya baru" (garis putus) mengisi ruang kosong; metadata 2 baris rapi ("16×16 · 6 warna", tanggal); judul "Galeri"; tombol impor/ekspor ikon-saja di ponsel.
5. Wizard: Unsplash "perlu kunci" tidak lagi tampak abu-abu/mati (tetap dapat diklik → pengaturan); deskripsi kartu tinggi sama; grid 2 kolom di tablet; semua langkah stepper berlabel di ponsel; strip contoh diberi gradasi tepi + "Geser ke samping untuk contoh lain →"; deskripsi Pinterest tanpa jargon "proxy".
6. Kredit: (belum diubah — wadah sudah `min(100%, 760px)`; VLM menilai full-bleed pada 1280: dicatat sebagai pekerjaan lanjutan).

**Hasil QA akhir**
- `pytest tests`: **51 passed** (menu 6, store 7, game 11, zoom 2, timelapse 2, wizard 11, responsif 10, smoke 2) — 3 menit, tanpa `pageerror`.
- Smoke end-to-end 46 langkah: boot, kredit, pengaturan (toggle), highlight nomor 3 (mask = 47 petak, 0 salah), salah warna (nudge, tak tercat), drag 5 petak, persen naik, auto-next warna, zoom (maks 64 px/petak), geser (alat tangan), reset, 100% (konfeti 180 partikel, modal Selesai), timelapse (putar, 8×, bandingkan), simpan PNG (unduhan), bagikan, galeri (kartu selesai), ekspor `.pxw`, impor `.pxw`, ajakan karya baru, wizard unggah→konfigurasi→main (64×64, 928 petak tak transparan), rantai kembali, online (hasil/pesan ramah), persistensi setelah muat ulang; ponsel: sentuh mewarnai & cubit zoom 1,5×+.
- Uji host Kotlin: 25/25 (JDK penuh, runtime jlink).
- Derau yang sengaja diabaikan harness: `ERR_ABORTED` (navigasi), `ERR_BLOCKED_BY_ORB`/CORS layanan luar saat IP dibatasi 429.

**Sesi QA LLM (7 pertanyaan × 5 ronde)**
- Ronde 1 model/persistensi, 2 render/input/fx, 3 layar, 4 jaringan/bridge, 5 native Android+Windows; kode sumber lengkap dilampirkan (36–91 KB per ronde).
- Klaim "BUG PASTI" LLM diverifikasi satu per satu terhadap kode. Hasil: **3 penguatan valid & diterapkan** — (a) `store.decode()`: batas berkas 128 MB & header 8 MB; (b) `sourcePreview` dari berkas impor hanya boleh `data:image/*;base64` (mencegah aplikasi "menelepon rumah" lewat timelapse); (c) `providers.direct()`: hanya http(s), batas 40 MB, proxy kustom hanya http(s). **14 klaim lain tidak valid** (sudah tertangani: `paint()`, `validate()`, `clampGrid`, cleanup ResizeObserver/RAF, `safeName`, penanganan error simpanan, dsb.) — bukti baris kode dikirim balik ke LLM; validasi LLM: *"Tidak ada klaim yang BUTUH TINDAKAN LANJUTAN"*.
- Bug nyata justru ditemukan pengujian otomatis (bukan LLM): `wizard.back` bukan fungsi; pemetaan sumbu warna; `onUi` host Windows tak pernah menyelesaikan future; tombol menu meluber 401–480 px; geser kanvas saat hint hilang. Semua diperbaiki + regresi.

**Build final**
- `dist/PixelWarna-1.0.0-android.apk` (2,9 MB) — `apksigner verify`: **Signer DN: CN=zdn_gg, OU=PixelWarna, O=zdn_gg, L=Indonesia, C=ID**; minSdk 26, targetSdk 35; memuat `www` final.
- `dist/PixelWarna-1.0.0-windows-x64-setup.exe` (23,2 MB) — NSIS amd64, per-user tanpa admin, bahasa Indonesia/Inggris, memuat: `PixelWarna.exe` (peluncur JNI, subsistem GUI, ikon + VERSIONINFO "zdn_gg"), `pwwebview2.dll` (shim WebView2), `WebView2Loader.dll`, `app/PixelWarna.jar` (host Kotlin), `lib/` (kotlin-stdlib, JNA, annotations), `runtime/` (Temurin 21 jlink 32 MB), `www/`, `redist/MicrosoftEdgeWebview2Setup.exe` (bootstrapper resmi 2 MB), lisensi pihak ketiga.
- Validasi statis Windows: impor PE wajar (USER32/KERNEL32/UCRT; shim: ole32/shell32/comdlg32), subsistem=GUI, stack 8 MB, resource ikon ada; runtime memuat `jvm.dll`, `jli.dll`, `java/net/nio/zip.dll`, `vcruntime140*.dll`, `lib/modules`, `lib/security`.

**Keterbatasan jujur**
- Sandbox tidak bisa menjalankan Windows/Android: installer Windows & APK diverifikasi secara statis + uji logika host, **belum dijalankan di perangkat sungguhan** (WebView2, JNI launcher, NSIS adalah jalur berisiko tinggi).
- Installer Windows tidak di-*code-signing* (SmartScreen akan konfirmasi); APK signed keystore rilis milik zdn_gg.
- Unsplash memerlukan access key pemain; Pinterest menolak banyak pusat data; proxy CORS publik sering mati → proxy mandiri disediakan.
- Kuota anonim Wikimedia/Openverse untuk IP sandbox habis (429) selama QA; pesan ramah sudah ada.

**Rilis GitHub (01:52–01:58)**
- Repo publik **https://github.com/lpvontop1/pixel-warna** (113 berkas; tanpa keystore/token/build — `.gitignore` + pemeriksaan pola rahasia sebelum commit).
- Token PAT hanya dikirim lewat header/URL sekali-pakai; remote `origin` bersih.
- Release **v1.0.0** — https://github.com/lpvontop1/pixel-warna/releases/tag/v1.0.0 : `PixelWarna-1.0.0-android.apk` (2.902.147 B) & `PixelWarna-1.0.0-windows-x64-setup.exe` (23.210.443 B).
- Bukti QA mentah (ulasan VLM 4 berkas, 5 ronde LLM, validasi) disimpan di `docs/qa/` dan dirangkum di `docs/qa-report.md`.
- Keystore rilis (PKCS12, CN=zdn_gg) + `keystore.properties` **tidak** diunggah ke repo publik — diserahkan secara pribadi ke pengguna bersama build.
