# PixelWarna — game mewarnai pixel art menurut nomor

**PixelWarna** adalah game *color-by-number pixel art*: setiap petak bernomor, pilih warna dengan
nomor yang sama lalu **seret / tahan** untuk mewarnai. Satu basis kode web (HTML/CSS/JS modular)
dibungkus **Kotlin** menjadi aplikasi **Android 8+** (WebView) dan **Windows 11** (WebView2 via
Kotlin/JVM). Dibuat oleh **zdn_gg**.

![Logo](docs/logo.png)

## Fitur
- Mewarnai dengan **drag/hold** (interpolasi antar petak, tanpa celah saat geser cepat)
- Memilih warna "3" → semua petak bernomor 3 **menyala & berkedip**
- Salah warna → **getar** di Android; di Windows/web **peringatan kecil yang tidak mengganggu**
- **Zoom & geser**: tombol, roda mouse, cubit dua jari, alat tangan, ketukan ganda, pintasan keyboard
- **Progres tersimpan** otomatis (IndexedDB), **ekspor/impor** `.pxw`, **Reset**, **indikator persen**
- **Konfeti saat 100%** + **animasi timelapse sebelum/sesudah** dengan kecepatan yang bisa diatur
- Ukuran kanvas: **16, 32, 64, 128, 256, … 2048** atau rasio **1:1, 1:100, 1:250, 1:1000, 1:10000**
  (bahkan 1 petak per piksel), dimensi bebas, hingga ±4 juta petak
- **Unggah gambar** dari perangkat lalu **konfigurasi awal**: jumlah warna, palet (dari gambar /
  hitam-putih / klasik), **urutan nomor** terang→gelap, gelap→terang, acak, **sumbu warna bebas**
  (mis. paling hijau = 1 → paling pink = terakhir), atau **manual** (tukar posisi)
- **Sumber online**: Wikimedia Commons, Openverse, Pinterest, Unsplash (access key) dengan rantai
  fallback (langsung → koneksi asli dari aplikasi → proxy)
- Hasil **disimpan ke galeri** (Android: Pictures/PixelWarna; Windows: dialog simpan/Pictures) dan
  **dibagikan** (share sheet Android / dialog Bagikan Windows)
- **Menu utama, Pengaturan** (tema gelap/terang, getar, suara, grid, petunjuk, kecepatan timelapse,
  layanan online, proxy) dan halaman **Kredit**

## Struktur
```
www/                  aplikasi web (dipakai Android, Windows, dan web)
  index.html, css/, js/, assets/
android/              Kotlin: WebView fullscreen + jembatan JS (gg.zdn.pixelwarna)
windows/              Kotlin/JVM host (JNA) + shim C WebView2 + peluncur + NSIS installer
proxy/                proxy CORS mandiri (Cloudflare Worker) untuk mode web
tests/                QA otomatis Playwright (pytest)
tools/                skrip build, ikon, uji host
docs/                 logo & catatan
worklog.md            catatan pekerjaan lengkap
```

## Build

Semua bisa dilakukan **tanpa sudo** di Linux; unduh toolchain sekali:

```bash
tools/fetch-toolchain.sh          # JDK 21, Gradle, Android SDK, Zig, NSIS, windres, WebView2 SDK, …
```

### Android (APK signed)
```bash
cd android && cp keystore.properties.example keystore.properties   # isi jalur & sandi keystore
cd .. && tools/build-android.sh   # → dist/PixelWarna-1.0.0-android.apk
```
Keystore rilis (PKCS12, CN=zdn_gg) **tidak** ikut di repo; buat sendiri:
`keytool -genkeypair -keystore pixelwarna-release.jks -alias pixelwarna -keyalg RSA -validity 10000 -dname "CN=zdn_gg, O=zdn_gg, L=Indonesia, C=ID"`.

### Windows (installer x64)
```bash
tools/build-windows.sh           # → dist/PixelWarna-1.0.0-windows-x64-setup.exe
tools/test-windows-host.sh       # uji logika host Kotlin (di Linux)
```
Pemasang per-pengguna (tanpa admin), membundel runtime Java hasil `jlink`, WebView2Loader, dan
bootstrapper WebView2 resmi bila Runtime belum ada di mesin.

### Web
Cukup buka `www/index.html` lewat server statis, mis. `python3 -m http.server -d www 8080`.

### QA
```bash
python3 -m pytest tests -q        # perlu Playwright + Chromium; beberapa tes butuh internet
```

## Catatan & keterbatasan
- **Unsplash** membutuhkan access key gratis (isi di Pengaturan → Layanan online).
- **Pinterest** sering menolak permintaan dari aplikasi pihak ketiga — paling andal lewat
  koneksi asli di aplikasi; di web sering perlu proxy CORS (lihat `proxy/README.md`).
- Pemasang Windows **belum ditandatangani code-signing** (SmartScreen akan mengonfirmasi saat pertama kali).
- Installer Windows dibangun lintas-platform dan diuji secara statis + uji logika host; belum
  dijalankan pada Windows sungguhan dalam lingkungan build ini.

## Lisensi
Kode aplikasi © zdn_gg 2026 — bebas dipakai, dimodifikasi, dibagikan (atribusi dihargai).
Komponen pihak ketiga: Kotlin/Apache-2.0, JNA/LGPL-2.1 atau Apache-2.0, Temurin Java/GPLv2+CE,
WebView2 SDK/BSD-3, font Pixelify Sans & Nunito/OFL-1.1.
