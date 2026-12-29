# Putusan akhir — sesi audit LLM 7 pertanyaan × 5 ronde + ronde verifikasi (PixelWarna 1.0.1)

**Cara kerja.** `tools/llm-review.sh <dir> 1 2 3 4 5` mengirim 7 pertanyaan audit yang sama pada lima ronde
(modul berbeda, kode sumber lengkap + ringkasan revisi + **bukti terukur** `docs/qa/revision-evidence.json` +
daftar tes otomatis). Setiap klaim "BUG PASTI"/"SARAN" lalu diverifikasi dua kali: (1) oleh insinyur terhadap
kode asli, (2) oleh model yang sama dalam **ronde verifikasi** (`tools/llm_verify.py`) dengan kutipan kode asli
bernomor baris + bukti terukur, wajib memutuskan TERBUKTI (dengan skenario gagal konkret) atau BATAL.

## Hasil per ronde

| Ronde | Modul | Klaim awal "BUG PASTI" | Dibatalkan model | Dipertahankan model | Putusan akhir (bukti kode) |
|---|---|---|---|---|---|
| 1 | engine, store, imageproc, util | 3 | 2 | 1 (`hexToRgb` tak divalidasi) | **Penguatan diterapkan**: `hexToRgb` kini mengembalikan hitam untuk masukan tak sah (sebelumnya NaN); tes `test_hex_to_rgb_invalid_is_safe`. Cache sesi: `avgCache` ≤ 6, `baseCache` ≤ 4, `palCache` kini ≤ 8. |
| 2 | renderer, input, fx, audio | 4 | 5 (dari 11 item) | 2 | **Batal keduanya**: `computeFit()` menjepit `fitCell ≥ 0,25` dan `saveView`/`zoomLabel` memakai `(fitCell \|\| 1)`; penutup modal timelapse memanggil `ro.disconnect()` **sebelum** `origClose`. AudioContext tunggal hidup selama aplikasi (praktik normal), bukan kebocoran. |
| 3 | layar game/wizard/galeri/pengaturan/menu/kredit, ui, app | 0 (VALID) | — | — | Penjaga `if (p && PW.app.current() === 'game')` sudah ada pada penundaan 750 ms jendela "Selesai". |
| 4 | bridge, providers, samples, theme, icons | 3 | 4 | 2 | **Batal keduanya**: cabang `AndroidHost.getInfo()` adalah *fallback* (bukan duplikasi) bila JSON tak terurai; URL pin hanya dipakai sebagai `img.src` dari `https://i.pinimg.com/` (tidak ada jalur skrip). **Penguatan diterapkan**: `parsePins` membatasi 60 pin, hanya domain `i.pinimg.com`, `pick.url` aman `undefined`; tes `test_pinterest_pins_only_pinimg_and_capped`. |
| 5 | Android (Kotlin) + Windows (Rust/Tauri) | 5 | 2 | 3 + 3 saran | **Batal semua**: `pendingSave` diperiksa null (baris 50–51) dan `requestStoragePermission(p)` berparameter non-null; `CLOSE_PENDING` adalah `AtomicBool` (selamat utas); `net.rs` membatasi `max_bytes` saat membaca (baris 109–110); `Base64.decode` berada dalam `try/catch` `_call`; `openExternal` memeriksa `^https?://` di kedua platform. |

**Ringkas: 15 klaim "BUG PASTI" + puluhan saran → 0 bug nyata.** Tiga penguatan bernilai rendah tetap diterapkan
(`hexToRgb`, filter pin Pinterest, batas `palCache`) beserta tes regresi. Temuan bernilai justru datang dari
pengujian otomatis selama revisi (lihat `worklog.md` Sesi 2).

## Fitur yang TERBUKTI bekerja (diakui model dari bukti terukur)

- LOD/zoom-geser: zoom jauh tanpa nomor, zoom masuk 36 px bernomor, saat cubit nomor dimatikan; pan 80×120 tanpa
  gambar-ulang penuh; 200 cat ≈ 113 ms tanpa `viewDirty`; palet diperbarui per chip; tanpa penghapus.
- Selesai 100%: konfeti 180–2200 ms berjalan lalu berhenti saat jendela tampil; tombol kaki 44 px di 360 px;
  timelapse terlihat tanpa menggulir (kontrol 478–548 < kaki 564).
- Wizard: rasio 1:10/50/75/500; 508 warna dari 512 diminta; preset sumbu = tombol (`<button>` ber tepi, `aria-pressed`).
- Pinterest: logo resmi, tanpa pin sampah; penjelasan + tombol sumber lain; kredit rata kiri/kanan, kalimat AI dihapus.
- Windows (mock `window.__TAURI__`): `pw_call`/`pw_event_reply`, `contextmenu` dicegah di host native, pintasan
  pengembang dicegah, `devtools: false`; `fetchUrl` lewat host.

## Keterbatasan sesi ini (jujur)

- Model cenderung mengarang nomor baris/konstruk yang tidak ada (mis. "baris 648" pada berkas 430 baris) dan
  mempertahankan klaim dengan skenario yang mustahil secara kode; karena itu keputusan akhir selalu diambil dari
  kode asli, bukan dari suara model.
- Kode yang diaudit adalah versi **sebelum** tiga penguatan di atas; penguatan sendiri dicakup tes regresi dan
  suite penuh (74 tes) dijalankan setelahnya.
- Verifikasi di lingkungan build ini tidak mencakup perangkat Windows/Android sungguhan (hanya mock + statis).
