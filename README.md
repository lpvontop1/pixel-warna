<div align="center">

<img src="docs/logo.png" alt="Logo PixelWarna" width="120">

# PixelWarna

**Game mewarnai pixel art menurut nomor** — pilih warna, ikuti angkanya, seret untuk mewarnai.
Satu basis kode web (HTML + CSS + JavaScript, tanpa kerangka kerja) yang dibungkus menjadi aplikasi
**Android 8+** dan **Windows 11**, dan bisa juga dimainkan langsung di peramban.

[![Versi](https://img.shields.io/badge/versi-1.0.1-e8552f?style=flat-square)](https://github.com/lpvontop1/pixel-warna/releases)
[![Android](https://img.shields.io/badge/Android-8.0%2B-3fae6a?style=flat-square&logo=android&logoColor=white)](https://github.com/lpvontop1/pixel-warna/releases)
[![Windows](https://img.shields.io/badge/Windows-11%20x64-2a6fdb?style=flat-square&logo=windows11&logoColor=white)](https://github.com/lpvontop1/pixel-warna/releases)
[![Web](https://img.shields.io/badge/Web-peramban%20modern-f6c445?style=flat-square&logo=html5&logoColor=black)](https://github.com/lpvontop1/pixel-warna/tree/main/www)
[![QA](https://img.shields.io/badge/QA-Playwright%20%2B%20LLM%207x5-8a5bd6?style=flat-square)](docs/qa-report.md)

Dibuat oleh **zdn_gg** · bahasa Indonesia · tanpa iklan · semua diproses di perangkat sendiri

</div>

---

## Unduh

| Perangkat | Berkas | Catatan |
|---|---|---|
| **Android** | `PixelWarna-1.0.1-android.apk` | APK bertanda tangan (CN=zdn_gg), Android 8.0+ |
| **Windows 11** | `PixelWarna-1.0.1-windows-x64-setup.exe` | Pemasang per-pengguna (tanpa admin), bahasa Indonesia/Inggris, otomatis memasang WebView2 bila belum ada |
| **Web** | folder [`www/`](www/) | Jalankan lewat server statis (IndexedDB & fetch butuh `http://`), mis. `python3 -m http.server -d www 8080` |

Keduanya ada di halaman **[Releases](https://github.com/lpvontop1/pixel-warna/releases)** (ASET: unduh dari sana, bukan dari daftar kode).

## Cara main

1. **Buat karya** dari gambar sendiri, contoh bawaan (hati, jamur, tulip, kucing, roket, senja, akuarium), atau pencarian gambar.
2. **Atur kanvasnya**: ukuran, jumlah warna (4 – 512), palet, dan **urutan nomor warna** (terang→gelap, acak, sumbu warna, atau tukar-tukar manual).
3. **Warnai**: pilih nomor warna → petak dengan nomor itu menyala dan berkedip → seret untuk mewarnai. Salah warna? Ada getar/peringatan kecil.
4. Selesai 100% → **konfeti**, **timelapse** pengerjaan, **simpan PNG** atau **bagikan**.

## Yang baru di 1.0.1

| | |
|---|---|
| ⚡ **Tidak lag lagi** | Renderer bertingkat detail (**LOD**): saat zoom jauh petak hanya digambar sebagai warna, saat zoom masuk bagian yang terlihat jadi “entitas” bernomor; menggeser memakai cache (hanya strip baru digambar), mewarnai hanya menggambar ulang petaknya, dan palet diperbarui per chip. |
| 🧭 **Kanvas penuh** | Kanvas game memenuhi layar sampai menyentuh palet (sebelumnya terpotong + menyisakan ruang kosong di bawah); bilah progres tidak meluber di ponsel sempit. |
| 🪟 **Windows baru** | Host ditulis ulang dalam **Rust + Tauri 2** (sebelumnya Kotlin/JVM) — terbuka langsung tanpa galat WebView2, pemasang 10× lebih kecil, alat inspeksi dimatikan namun **klik kanan untuk menggeser tetap ada**. |
| 🧽 **Penghapus dihapus** | Supaya keadaan karya tidak pernah tidak konsisten setelah selesai. |
| 🎨 **Wizard** | Rasio **1:10, 1:50, 1:75, 1:500**; jumlah warna sampai **512**; preset sumbu warna kini tombol sungguhan. |
| ✋ **Nyaman di Android** | Menahan teks tidak lagi memunculkan “Salin / Terjemahkan / Pilih semua”. |
| 📌 **Pinterest jujur** | Logo Pinterest resmi; tanpa token, Pinterest memang menolak pencarian → aplikasi menjelaskan dan menawarkan sumber lain dengan kata yang sama (bukan satu gambar kosong). |
| 🏁 **Selesai & timelapse rapi** | Jendela “Selesai” dan pemutar timelapse pas di ponsel (termasuk layar mendatar), tanpa tombol raksasa atau kontrol tertutup. |
| ✍️ **Kredit** | Teks rata kiri/kanan yang wajar, daftar teknologi diperbarui. |

## Fitur

- **Kuas seret** dengan interpolasi antar petak — tidak ada celah walau jari bergerak cepat
- **Sorotan warna**: semua petak bernomor terpilih menyala & berkedip; petak lain bisa diredupkan
- **Zoom & geser**: tombol, roda mouse, cubit dua jari, alat tangan, klik kanan + seret, ketukan ganda, pintasan keyboard (`+ − 0`, panah, spasi)
- **Progres tersimpan otomatis** (IndexedDB), **ekspor/impor** `.pxw`, reset, ganti nama, gambar tujuan
- **Ukuran kanvas** preset 16 – 2048, rasio 1:1 – 1:10.000, atau bebas — sampai ±4 juta petak
- **Palet cerdas**: median-cut + k-means dari gambar, hitam-putih, atau palet “piksel klasik”
- **Sumber online**: Wikimedia Commons, Openverse, Pinterest, Unsplash (access key) dengan rantai fallback (langsung → koneksi asli aplikasi → proxy)
- **Pengaturan**: tema gelap/terang/sistem, getar, suara & volume, garis grid, angka, petunjuk, redupkan warna lain, pindah warna otomatis, kecepatan timelapse, layanan online & proxy
- **Responsif**: ponsel kecil 320 px sampai desktop, potret & lanskap

## Tangkapan layar

| | |
|---|---|
| ![Menu utama](docs/screenshots/menu.png) | ![Mewarnai (desktop)](docs/screenshots/game-desktop.png) |
| ![Zoom jauh: hanya warna](docs/screenshots/lod-jauh.png) | ![Zoom masuk: petak bernomor](docs/screenshots/lod-masuk.png) |
| ![Wizard: sumbu warna](docs/screenshots/wizard.png) | ![Selesai 100% (ponsel)](docs/screenshots/selesai-ponsel.png) |
| ![Timelapse (ponsel)](docs/screenshots/timelapse-ponsel.png) | ![Kredit](docs/screenshots/kredit.png) |

## Struktur

```
www/            aplikasi web — dipakai Android, Windows, dan web
  index.html, css/, js/, assets/
android/        Kotlin: WebView layar penuh + jembatan JS (gg.zdn.pixelwarna), APK signed
windows/        Rust + Tauri 2: host WebView2 (perintah host, fetch WinHTTP, dialog, clipboard)
  src/, tauri.conf.json, capabilities/, nsis/Indonesian.nsh, Cargo.toml
proxy/          proxy CORS mandiri (Cloudflare Worker) untuk mode web
tests/          QA otomatis Playwright (pytest) + kolektor bukti terukur
tools/          skrip toolchain, build APK/installer, QA LLM + verifikasi, tangkapan layar, rilis GitHub
docs/           logo, tangkapan layar, laporan QA & bukti mentah (docs/qa/)
worklog.md      catatan pekerjaan lengkap tiap sesi
```

## Build

Semua bisa dilakukan **tanpa sudo** di Linux (2 inti cukup); unduh toolchain sekali:

```bash
tools/fetch-toolchain.sh   # JDK 21, Gradle, Android SDK, Rust + target Windows GNU, mingw-w64, NSIS
```

### Android — APK bertanda tangan
```bash
cd android && cp keystore.properties.example keystore.properties   # isi jalur & sandi keystore
cd .. && tools/build-android.sh                                    # → dist/PixelWarna-<versi>-android.apk
```
Keystore rilis **tidak** ikut di repo; buat sendiri:
`keytool -genkeypair -keystore pixelwarna-release.jks -alias pixelwarna -keyalg RSA -validity 10000 -dname "CN=zdn_gg, O=zdn_gg, L=Indonesia, C=ID"`.

### Windows 11 — pemasang x64 (Rust + Tauri 2)
```bash
tools/build-windows.sh    # → dist/PixelWarna-<versi>-windows-x64-setup.exe
```
Tautan silang dari Linux dengan mingw-w64; `www/` disematkan ke `pixelwarna.exe` (satu exe + `WebView2Loader.dll`,
±6 MB). Skrip juga memverifikasi statis: impor PE hanya DLL sistem, subsistem GUI, sumber daya ikon/versi
tertanam, fitur `devtools` tidak aktif dan `devtools: false` di konfigurasi.

### Web
Buka `www/index.html` lewat server statis, mis. `python3 -m http.server -d www 8080`.

### QA
```bash
python3 -m pytest tests -q                 # perlu Playwright + Chromium; beberapa tes butuh internet
python3 tools/screenshots.py               # tangkapan layar README dari aplikasi yang berjalan
tools/llm-review.sh /tmp/llm 1 2 3 4 5     # sesi audit LLM: 7 pertanyaan × 5 ronde (dengan bukti terukur)
python3 tools/llm_verify.py /tmp/llm       # ronde verifikasi: setiap klaim diperiksa dengan kutipan kode asli
```
`tests/test_evidence.py` mengukur langsung tiap fitur (LOD, kanvas, timelapse, wizard, Tauri) ke `docs/qa/revision-evidence.json`.
Hasil terakhir, temuan, dan bukti mentah: [`docs/qa-report.md`](docs/qa-report.md), [`docs/qa/`](docs/qa/).

## Catatan & keterbatasan

- **Unsplash** membutuhkan access key gratis (Pengaturan → Layanan online).
- **Pinterest** mengharuskan masuk untuk mencarian; tanpa token API v5 aplikasi langsung menawarkan sumber lain.
  Di web, sebagian layanan memerlukan proxy CORS (lihat `proxy/`).
- Pemasang Windows **belum di-*code signing*** (SmartScreen akan mengonfirmasi saat pertama kali).
- Installer Windows dibangun lintas-platform dan diverifikasi secara statis + jembatannya diuji dengan mock;
  **belum dijalankan pada Windows sungguhan** di lingkungan build ini.

## Kredit & lisensi

Kode aplikasi © zdn_gg 2026 — bebas dipakai, dimodifikasi, dibagikan (atribusi dihargai).
Komponen pihak ketiga: Tauri 2 & plugin (MIT/Apache-2.0), Kotlin (Apache-2.0), WebView2 SDK (MIT/BSD),
NSIS (zlib/libpng), logo layanan dari Simple Icons (CC0), font Pixelify Sans & Nunito (OFL-1.1).
Karya contoh di dalam aplikasi digambar sendiri oleh zdn_gg.
