**PixelWarna 1.0.1** — rilis revisi pertama (Android 8+, Windows 11, web).

| Berkas | Ukuran | SHA-256 |
|---|---|---|
| `PixelWarna-1.0.1-android.apk` (signed, CN=zdn_gg) | 2.909.991 B | `441c1479ded92397cc94f9cde5f95a30e2f0abe39de406ea1dd2211dbb73cb14` |
| `PixelWarna-1.0.1-windows-x64-setup.exe` (per-pengguna, tanpa admin) | 3.998.592 B | `72596e539c330f789d9f23a68b76d9697ab14077572a615578d1143f52830c56` |

**Yang baru**
- ⚡ **Tidak lag**: renderer bertingkat detail (LOD) — zoom jauh petak hanya digambar sebagai warna, zoom masuk bagian yang terlihat jadi petak bernomor; menggeser memakai cache, mewarnai hanya menggambar ulang petaknya, palet diperbarui per chip.
- 🧭 **Kanvas penuh** sampai menyentuh palet (Android: sebelumnya terpotong + ruang kosong); bilah progres tidak meluber.
- 🪟 **Windows ditulis ulang di Rust + Tauri 2** — pemasang 10× lebih kecil (3,8 MB), memasang WebView2 otomatis bila belum ada, bahasa Indonesia/Inggris; alat inspeksi dimatikan, **klik kanan untuk menggeser tetap ada**. (Pemasang 1.0.0 bermasalah — gunakan 1.0.1.)
- 🧽 Penghapus dihapus; 🎨 rasio 1:10 / 1:50 / 1:75 / 1:500, warna sampai **512**, preset sumbu warna berupa tombol.
- ✋ Menahan teks di Android tidak lagi memunculkan “Salin / Terjemahkan / Pilih semua”.
- 🏁 Jendela “Selesai” & timelapse pas di ponsel (potret & lanscape), tanpa tombol tertutup.
- 📌 Pinterest: logo resmi; tanpa token, Pinterest menolak pencarian → aplikasi menjelaskan dan menawarkan sumber lain (bukan satu gambar kosong).
- ✍️ Kredit: rata kiri/kanan yang wajar; daftar teknologi diperbarui.

**Catatan**: pemasang Windows belum *di-code signing* (SmartScreen akan mengonfirmasi). Dibuat oleh zdn_gg.
