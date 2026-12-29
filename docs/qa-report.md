# Laporan QA — PixelWarna 1.0.1 (revisi) + 1.0.0

> Diperbarui 2026-12-30 07:15. Penulis: zdn_gg — angka di bawah berasal dari suite otomatis dan pengukuran langsung.

## 0. Revisi 1.0.1 — QA ulang (Sesi 2)

### 0.1 Suite web
```
75 passed in 201.77s
menu · store · game · zoom · timelapse · wizard · responsif · smoke (46 langkah + ponsel) · revisi 16 · bukti 6
```
Seluruh suite dijalankan **setelah** perubahan terakhir pada `www/` (termasuk penguatan hasil audit LLM dan perbaikan temuan VLM).

### 0.2 Bukti terukur fitur revisi (`tests/test_evidence.py` → `docs/qa/revision-evidence.json`)
| Butir | Ukuran |
|---|---|
| Kanvas Android (360×640) | stage [0, 56, 360, 528] · kanvas [0, 58, 360, 526] · palet mulai y=528 px → **celah 2 px**; meluber horizontal: False; bilah progres kanan 224 px < tombol aksi kiri 228 px |
| LOD (128×128, ponsel) | fit petak 2.75 px → grid=False, nomor=False; zoom masuk 36 px → grid=True, nomor=True; saat cubit nomor=False |
| Geser & mewarnai | pan 80×120 px → viewDirty=False, dirty=0 (cache digeser); 200 cat → painted 200, viewDirty=False, ≈72.1 ms (termasuk 40 ms tunggu) |
| Palet & penghapus | chip sama dipakai lagi: True (9 chip); tombol penghapus: 0; engine.erase: undefined |
| Selesai 100% (360×640) | konfeti 180 partikel berjalan → berhenti saat jendela: running=False; tombol kaki: Timelapse 44 px (kanan 138), Simpan 44 px (kanan 236), Bagikan 44 px (kanan 334) |
| Timelapse (360×640) | kontrol y 478–548 < kaki modal 564; body scroll=488 = client=488 (tanpa menggulir); teks “39 / 131 petak (30%)” |
| Wizard | rasio 9: 1:1, 1:10, 1:50, 1:75, 1:100, 1:250, 1:500, 1:1.000, 1:10.000; 1:75 → 59×59; slider max 23 → 508 warna dari 512 diminta (0.0 s cache); preset sumbu: BUTTON tinggi 36 px, tepi 2px, aria-pressed; sumbu aktif ['#2a6fdb', '#e8552f'] |
| Pinterest | logo path “12.017 0C5.396…” fill currentColor, tanpa lingkaran; permintaan nyata: https://www.pinterest.com/search/pins/?q=pixel%20art&rs=typed&page=1; pin palsu: 0; penjelasan “Pinterest perlu token API”; tombol: Cari di Wikimedia Commons, Cari di Openverse, Buka Pengaturan, Buka Pinterest di browser → “Cari di Openverse” |
| Kredit & seleksi | peran rata left, tautan rata right, kaki rata left; sebutan AI dihapus: True; “Rust · Tauri 2”: True; body user-select: none |
| Windows (Tauri, mock `window.__TAURI__`) | platform “windows” → info host 9.9.9/zdn_gg; invoke: pw_call:info, pw_call:fetchUrl, pw_event_reply; klik kanan dicegah: {'tombol': True, 'kanvas': True, 'input': False}; pintasan: F12=true, Ctrl+Shift+I=true, Ctrl+U=true |
| Statis | devtools config=False, fitur cargo devtools=False, capabilities=['core:default'], Android long-click nonaktif=True, versi 1.0.1/1.0.1/1.0.1 |

### 0.3 Sesi audit LLM — 7 pertanyaan × 5 ronde + ronde verifikasi berbukti
- Audit (`tools/llm-review.sh`): kode sumber lengkap + ringkasan revisi + bukti terukur + daftar tes dilampirkan (63–121 KB per ronde). Jawaban: `docs/qa/llm-review/r1..r5.json`.
- Verifikasi (`tools/llm_verify.py`): setiap klaim diperiksa model yang sama dengan **kutipan kode asli bernomor baris** + bukti terukur, wajib memutuskan TERBUKTI/BATAL → `r1..r5-verify.json`.
- Putusan: **15 klaim “BUG PASTI” → 0 bug nyata** (positif palsu; nomor baris/konstruk yang tidak ada); 16 klaim dibatalkan model sendiri. **3 penguatan diterapkan** + tes regresi: `hexToRgb` masukan tak sah → hitam, `parsePins` hanya `i.pinimg.com` & ≤ 60 pin, `palCache` ≤ 8. Rincian: `docs/qa/llm-review/ringkasan.md`, `putusan.md`.
- Pelajaran: LLM berguna sebagai pemantik celah, bukan pemutus — nomor baris sering dikarang; keputusan selalu dari kode asli.

### 0.4 Penilaian ulang VLM (5 tangkapan revisi) — `docs/qa/vlm-revisi.json`
Mewarnai desktop **8** · zoom masuk **7** · Selesai ponsel **8** · Timelapse ponsel **8** · wizard **6** → diperbaiki (chip “2048×2048” terpotong, nilai “16 warna” pecah baris) + tes regresi `test_wizard_size_chips_fit_and_value_on_one_line`.

### 0.5 Build & verifikasi
- `PixelWarna-1.0.1-android.apk` 2.909.991 B — `apksigner`: v2, **Signer DN: CN=zdn_gg, OU=PixelWarna, O=zdn_gg, L=Indonesia, C=ID**; versionCode 2; `www/` di dalam APK identik (md5) dengan sumber.
- `PixelWarna-1.0.1-windows-x64-setup.exe` 3.998.592 B — NSIS `embedBootstrapper` WebView2, `Indonesian.nsh` (13/13 string templat tercakup); verifikasi statis `pixelwarna.exe`: impor hanya DLL sistem + `WebView2Loader.dll`, subsistem GUI, `.rsrc`, tanpa `devtools`.
- Keterbatasan: Windows/Android **belum dijalankan di perangkat sungguhan** (mock + statis); pemasang tanpa *code signing*; Pinterest tanpa token memang menolak pencarian.

---

# Laporan QA 1.0.0 (arsip sesi 1)


## 1. Suite web (pytest + Playwright/Chromium 1200)
```
51 passed in 193.15s
menu 6 · store 7 · game 11 · zoom 2 · timelapse 2 · wizard 11 · responsif 10 (10 viewport) · smoke 2
```

## 2. Smoke test (46 langkah, `tests/test_smoke.py`)
boot → menu → kredit → pengaturan → highlight nomor 3 → salah warna → drag 5 petak → persen → auto-next → zoom → geser → reset → 100% (konfeti + modal) → timelapse (putar/8×/bandingkan) → simpan PNG → bagikan → galeri → ekspor/impor .pxw → wizard (unggah→konfigurasi→main) → online → persistensi setelah muat ulang. Ponsel: sentuh mewarnai, cubit zoom.

## 3. Uji host Kotlin Windows (`tools/test-windows-host.sh`) — *arsip 1.0.0; host Kotlin diganti Rust + Tauri 2 pada 1.0.1*
25/25 di JDK penuh dan di runtime jlink dengan daftar modul yang sama dengan payload Windows.

## 4. Penilaian UI/UX — skill VLM (z-ai vision)
Skor awal 26 layar: 3–8 (rata-rata ≈ 5,1–6,4). Setelah perbaikan (6 layar di-skor ulang): rata-rata 8,3.

### Re-skor setelah perbaikan
```
**Re-skor PixelWarna setelah perbaikan**

1. **Menu desktop 1280×800** — (a) semua bersih: tombol satu baris, judul utuh, card metadata ("Jamur merah" + 0%) tidak pecah, tidak ada elemen keluar layar; (b) sisa: ruang vertikal atas agak kosong (banyak whitespace di atas logo) tapi tetap seimbang, bukan "tanpa ajakan"; (c) **9** (dari 6).

2. **Menu lansekap ponsel 844×390** — (a) tata letak dua kolom rapi, tombol "Buat karya"/"Galeri" satu baris, tidak ada wrap/terpotong; (b) sisa: jarak kosong besar di tengah-bawah antara tagline dan footer — bukan cacat fatal, tapi agak menggantung; (c) **8.5** (dari 5).

3. **Permainan ponsel 360×640** — (a) toolbar utuh, tooltip "Seret untuk mewarnai…" tampil, palet warna lengkap 1–5 dengan counter, tombol alat tidak wrap; (b) sisa: label "Warna 1 · 5 petak te…" masih terpotong ellipsis di bar palet, dan area tengah kanvas kosong besar (kanvas kecil, tidak di-fill/center vertikal); (c) **7** (dari 4).

4. **Galeri ponsel 360×640** — (a) metadata kartu utuh (nama, 16×16 · warna, tanggal, progress "0/160 petak 0%"), tidak pecah/terpotong, tombol "Buat karya baru" sebagai kartu dash memberi ajakan; (b) sisa: hampir tidak ada — mungkin tinggi preview kartu agak besar sehingga butuh scroll, tapi bukan cacat; (c) **9** (dari 4).

5. **Pengaturan ponsel 412×915** — (a) semua toggle, label, dan deskripsi utuh dua baris tanpa terpotong, slider volume dengan nilai 50%, tombol "Selesai" tetap terlihat (sticky) — tidak keluar layar; (b) sisa: item terakhir "Sembunyikan warna selesai" terpotong tepat di tepi bawah sebelum area tombol — perlu padding bawah daftar; (c) **8.5** (dari 5.5–6).

6. **Wizard langkah 1 tablet 768×1024** — (a) stepper kini punya label ("1 Sumber / 2 Gambar / 3 Kanvas"), strip contoh punya petunjuk gulir (fade + kartu "Senja" terlihat sebagian menandakan scroll horizontal), tombol sumber satu-dua baris rapi dan metadata tidak pecah; (b) sisa: banyak ruang kosong di bawah strip contoh tanpa ajakan/CTA lanjutan (tombol "Lanjut" tidak terlihat di viewport); fade kanan strip cukup halus, petunjuk gulir bisa lebih eksplisit; (c) **8** (dari 6).

**Ringkasan:** Perbaikan berhasil — semua cacat mayor (wrap tombol, metadata pecah, stepper tanpa label, strip tanpa petunjuk gulir) sudah hilang. Sisa temuan minor: ellipsis di label warna (gambar 3), item pengaturan terpotong di bawah (gambar 5), ruang kosong tanpa CTA di wizard (gambar 6), dan whitespace besar di menu permainan. Skor rata-rata naik dari ~5.1 menjadi ~8.3.
```

### Ulasan awal (desktop)
```
# Review PixelWarna — 7 Gambar

---

## 1. Menu Utama (1280×800)

**(a) Cacat visual:**
- Blok konten menggantung di tengah-atas dengan ~150px ruang kosong mentah di atas (logo hati "melayang" tanpa jangkar), dan bawah terasa hampa — komposisi vertikal tidak seimbang.
- Kartu "LANJUTKAN MEWARNAI" terlihat seperti tombol tapi tidak jelas apakah clickable; ia menyandarkan diri ke "Buat karya baru" padahal seharusnya adalah aksi utama — hierarki tertukar.
- "0%" di kanan kartu lanjutan janggal: progres 0% di-highlight sebagai fitur.
- Footer "v1.0.0 • dibuat oleh zdn_gg" terlalu kecil dan kontras rendah di atas dot-grid.

**(b) Sinyal AI slop:** tipografi pixel-font + body font generik (mirip Nunito/Quicksand) yang bertabrakan — kombinasi "cute pixel + soft rounded sans" sangat khas prompt AI. Dot-grid background generik. Tapi tidak ada gradasi ungu/glassmorphism — ini sisi positif.

**(c) Hierarki:** TIDAK JELAS — aksi utama seharusnya "Lanjutkan", tapi warna oranye paling mencolok malah "Buat karya baru". Eye-flow keliru.

**(d) Skor: 6/10.**
1. Jadikan kartu lanjutkan sebagai CTA utama (oranye), "Buat karya baru" sekunder.
2. Naikkan blok konten ke center sejati + tambahkan hint interaktif (chevron/arrow) pada kartu lanjutkan.
3. Sederhanakan benturan font: pakai satu keluarga font dengan weight berbeda.

---

## 2. Layar Permainan (1280×800)

**(a) Cacat visual:**
- **Terlalu banyak ruang mati kiri-kanan kanvas** (±550px total) di 1280×800; kanvas heart kecil dan tidak centered-optical (posisinya condong ke kiri).
- Toolbar alat (kiri-bawah) dan zoom (kanan-bawah) melayang tidak selaras dengan bar palet bawah — tiga cluster terpisah, terasa asal-tempel.
- Tooltip hint "Klik & seret…" menutupi bagian atas grid — permanen, bukan dismissable.
- Nomor 1 (petak aktif, highlight pink) dan warna 1 di palet identik, tapi petak nomor 5 (39 petak) sulit dibedakan visualnya dari 4 sebelum dipilih — clustering angka kontras rendah.
- Label "Sembunyikan yang selesai" + checkbox kecil di kanan-bawah nyaris tidak terbaca (ikon kotak oranye kecil).

**(b) Sinyal AI slop:** palet 5 warna monokrom-pink sangat "generative-safe"; hint text satu kalimat gaya tutorial AI; tidak ada state error/konfirmasi undo yang terlihat.

**(c) Hierarki:** cukup jelas (petak aktif disorot), tapi progres "0% · 0/131" di topbar terlalu jauh dari palet — info penting tersebar di 3 sudut.

**(d) Skor: 5/10.**
1. Perbesar/center kanvas atau pindahkan palet ke panel samping kanan untuk mengisi ruang kosong.
2. Satukan toolbar alat + zoom ke satu dock bawah yang konsisten.
3. Auto-dismiss hint setelah interaksi pertama; perbesar toggle "sembunyikan".

---

## 3. Pengaturan (Modal)

**(a) Cacat visual:**
- **Judul "Pengaturan" tertindih header aplikasi di belakang** — "Hati kecil" dan "…/131" menembus di belakang modal, terasa dirty (scrim tidak menggelapkan cukup).
- Modal terlalu tinggi: konten bawah ("Sembunyikan warna selesai") terpotong scroll tanpa indikator scroll jelas; tombol "Selesai" melayang menutupi konten.
- Label kategori "TAMPILAN" / "KONTROL & UMPAN BALIK" oranye pixel-font kontras sedang di background krem — sulit dibaca.
- Toggle "Petunjuk warna" visualnya berbeda (thumb abu-abu gelap kiri) vs toggle lain — inkonsisten karena keadaan off-nya ambigu.
- Slider volume: track terlalu tipis, thumb oranye besar tidak proporsional.

**(b) Sinyal AI slop:** daftar setting generik "Tema/Garis grid/Efek suara/Volume" persis template AI; semua deskripsi sub-teks satu baris seragam.

**(c) Hierarki:** oke — toggle kanan konsisten. Tapi tombol "Selesai" mengambang di atas konten menciptakan ambiguitas apakah modal scrollable.

**(d) Skor: 5/10.**
1. Perkuat scrim (darken 60%+) dan jangan biarkan teks header app menembus di belakang judul modal.
2. Beri footer sticky terpisah untuk tombol "Selesai" — jangan overlay konten.
3. Uniformkan visual toggle (state off yang jelas: abu + track kosong).

---

## 4. Galeri (1280×800)

**(a) Cacat visual:**
- **Hanya 2 kartu kecil di pojok kiri-atas, ~85% layar kosong** — ruang kosong canggung parah; grid tidak di-fill, tidak ada max-width kartu atau layout responsif.
- Metadata kartu: "16×16 6 30 Des / warna 00.58" — teks "6 warna" dan "00.58" terpotong antar kolom, alignment horizontal buruk ("warna" menggantung di baris kedua tanpa pasangan).
- Tombol "…" di atas thumbnail menutupi pixel art.
- Label "2 karya · 0 selesai" terlalu kecil dan jauh di bawah header.

**(b) Sinyal AI slop:** kartu seragam bingkai-hitam klasik AI-slop "cozy game" style; empty space tanpa empty-state ilustrasi/CTA (harusnya dorong "Buat karya baru" saat galeri sepi).

**(c) Hierarki:** jelas ("+ Baru" oranye kanan). Tapi kontradiksi: CTA utama berbeda dari menu utama ("Buat karya baru" vs "Baru").

**(d) Skor: 4/10.**
1. Isi ruang kosong: grid card lebih besar / hero-card untuk karya terakhir + CTA empty-state.
2. Rapikan metadata jadi 2 baris terstruktur dengan ikon (ukuran, warna, tanggal, progres).
3. Samakan label CTA dengan menu utama.

---

## 5. Wizard Langkah 1

**(a) Cacat visual:**
- Kartu sumber **Unsplash dan ikonnya abu-abu redup** — terlihat disabled padahal berlabel "perlu kunci"; state ambigu.
- Badge "gratis"/"perlu kunci" di 4 kartu tidak konsisten posisi (Wikimedia badge menabrak judul dua baris "Wikimedia Commons" — teks dan badge terlalu rapat).
- Deskripsi kartu beda tinggi (Pintersta 4 baris vs Openverse 3) — kartu tidak sama tinggi visual, bottom edges misalign.
- Stepper atas (1 Sumber · 2 Gambar · 3 Kanvas) kecil dan tidak ada indikator progres yang jelas antar langkah.
- Backdrop tombol back pojok kiri-atas menyendiri tanpa judul halaman di header — asimetris.

**(b) Sinyal AI slop:** kartu 4-kolom seragam persis pola AI; ikon placeholder generik (kotak, crosshair, kamera); copy "Semua diproses di perangkat ini" klise privacy-reassurance AI.

**(c) Hierarki:** kuat — dashed dropzone jelas aksi utama. Baik.

**(d) Skor: 6/10.**
1. Beri state eksplisit untuk Unsplash (lock icon + "konfigurasi di pengaturan") jangan abu-abu pasif.
2. Samakan tinggi kartu (min-height + badge di atas, konsisten).
3. Perbesar stepper dan buat terhubung (garis antar langkah).

---

## 6. Kredit (1280×800)

**(a) Cacat visual:**
- **Kartu "Teknologi" dan "Sumber gambar" full-bleed menempel ke tepi layar** — tidak ada margin, terpotong di kanan; beda radikal dengan padding halaman lain.
- Konten terpotong di bawah ("Unsplash … API" dan "Foto (Lisensi Unsplash)" terpenggal tepat di viewport tanpa scroll indicator).
- List teknologi: item HTML5/Kotlin/Zig tidak punya penjelasan hierarkis — semua sama weight, terasa daftar AI dump.
- Kartu atas: avatar kucing + "zdn_gg" oke, tapi baris "Game ini dibuat oleh" dan judul spacing tidak konsisten dengan kartu di bawah.

**(b) Sinyal AI slop:** struktur "hero card → section card → list rows" generik; disclosure "dikerjakan dengan bantuan asisten AI z.ai (GLM)" — meta-slop literal; "Buka situs" repeated link pattern.

**(c) Hierarki:** buruk — tidak ada beda visual antara section utama dan sub-item; semua border hitam sama.

**(d) Skor: 4/10.**
1. Beri max-width container + padding sama dengan halaman lain; jangan full-bleed.
2. Pastikan konten bisa di-scroll dengan indikator, jangan terpotong di fold.
3. Bedakan section (heading lebih besar, sub-item lebih kecil/indent).

---

## 7. Menu 1920×1080

**(a) Cacat visual:**
- **Skala tidak di responsif-kan**: semua elemen berukuran sama dengan 1280×800 — konten jadi sekecil-jamur di tengah lautan kosong 1920×1080; whitespace atas ~28% layar.
- Footer "v1.0.0" jauh di tengah layar, tidak di bawah viewport — posisi menggantung.
- Logo hati pixel nyaris tak terlihat di 1920 (terlalu kecil, kontras rendah dengan krem).

**(b) Sinyal AI slop:** layout fixed-width yang tidak diskalakan — khas output AI yang hanya diuji pada satu viewport.

**(c) Hierarki:** sama kelemahannya dengan gambar 1.

**(d) Skor: 3/10.**
1. Scale proporsional (rem/clamp) atau tambahkan konten samping (recent works strip) untuk mengisi 1920.
2. Tempel footer ke bawah viewport.
3. Perbesar logo/hati di breakpoint besar.

---

## Ringkasan Prioritas Aplikasi
1. **Galeri & Kredit** adalah halaman terlemah — ruang kosong brutal dan konten terpotong (skor 3–4).
2. **Responsivitas**: menu 1920 membuktikan layout tidak fluid.
3. **Konsistensi CTA & hierarki aksi utama** antar halaman ("Lanjutkan" vs "Buat karya baru" vs "Baru").
4. Positif: identitas warna konsisten, tidak ada gradasi ungu/glassmorphism — ini bukan slop visual, tapi slop struktur (kartu seragam, list dump, state ambigu) tetap ada.
```

### Ulasan awal (ponsel)
```
# Review UI/UX PixelWarna

---

## 1. Menu 360×640
**(a) Cacat visual:**
- Deskripsi tagline terpotong oleh overlay garis (teks "satu untuk satu" tertimpa garis horizontal di y≈400) — teks tampak dicoret.
- Heart pixel logo pucat (krem di atas krem) — kontras sangat rendah, tampak "rusak/setengah render".
- Footer "v1.0.0 • dibuat oleh" juga tertimpa garis dekoratif.
- "Pengaturan" / "Kredit" ~24px tinggi teks, area sentuh <44px.

**(b) Sinyal AI slop:** palet "cozy cream + oranye + chunky shadow" generik ala template AI; grid titik dekoratif di latar tanpa fungsi; progress bar kosong "0%" sebagai filler.

**(c) Hierarki:** Baik — logo → CTA oranye menonjol. Tapi garis-garis melintas merusak keterbacaan paragraf.

**(d) Skor: 5/10.**
1. Hapus/perbaiki garis overlay yang memotong teks.
2. Kontraskan logo heart (outline gelap).
3. Perbesar tap target Pengaturan/Kredit ≥44px.

---

## 2. Menu 390×844
**(a) Cacat:** Rasio aspek tinggi menyebabkan ruang kosong besar atas & bawah (heart mengambang ~28% tinggi layar); konten tidak center-vertical dengan baik. Masalah sama: logo heart hampir tak terlihat. Lainnya bersih.

**(b) AI slop:** sama seperti #1 — shadow offset seragam, pola titik, tanpa identitas unik.

**(c) Hierarki:** Jelas dan enak dibaca; tagline utuh di sini (tidak terpotong seperti #1) — inkonsistensi antar breakpoint.

**(d) Skor: 6.5/10.**
1. Center-kan grup konten vertikal, kurangi whitespace mati.
2. Perbaiki kontras logo.
3. Sinkronkan layout dengan versi 360 (tagline terpotong di sana).

---

## 3. Permainan 360×640
**(a) Cacat:**
- Hint bar terpotong: "cubit dua jari untuk…" — teks ellipsis di 360px.
- **Tray alat (kuas/hapus/pan) & zoom menutupi baris bawah kanvas** (y≈950–1050 menimpa grid baris ke-13–14).
- Info palet "Sembunyikan yang selesai" + toggle terlalu rapat dengan chip warna; chip 5 baris bawah nomor kecil (39) mepet tepi.
- Kanvas hanya menampilkan 14 baris dari grid — harus scroll; tak ada indikator ada konten terpotong.

**(b) AI slop:** tombol chunky 3D shadow seragam, layout tray kiri/zoom kanan yang sangat templatis.

**(c) Hierarki:** angka petak terbaca, tapi nomor 5 di petak krem dengan warna teks abu — kontras lemah di petak 4/5.

**(d) Skor: 4/10.**
1. Jangan overlay tray di atas kanvas — beri slot tetap (kurangi tinggi kanvas atau scroll dengan padding bawah).
2. Buat hint bisa wrap atau singkat ("cubit untuk zoom").
3. Tambah indikator scroll/fit-to-width default agar seluruh grid terlihat.

---

## 4. Permainan 390×844
**(a) Cacat:** Ada gap kosong besar (~250px) antara hint dan kanvas, dan antara kanvas dan tray — layout terasa tidak seimbang; tray tetap **menutupi tepi bawah kanvas**. Progress "0%" label di header berimpit dengan garis progress saat persentase naik. Chip warna nomor kecil di bawah kanan (mis. "5" pada chip 1) ukuran ~10px — di bawah batas keterbacaan.

**(b) AI slop:** identik dengan #3 — komponen seragam tanpa adaptasi viewport; empty space buatan.

**(c) Hierarki:** Hint & header jelas; tapi divisualkan "floating islands" — kanvas tidak anchored.

**(d) Skor: 5/10.**
1. Distribusikan ruang: kanvas fleksibel (flex-grow), tray di slot tetap.
2. Positikan % di dalam/di ujung bar, bukan terpisah.
3. Perbesar counter kecil di chip (min 12px, kontras cukup).

---

## 5. Pengaturan 390×844
**(a) Cacat:** Item terakhir "Pindah warna otomatis" **terpotong setengah** oleh tombol Selesai — konten scroll tersamar; tak ada afordansi scroll jelas. Toggle kecil (~50×30px, tap area borderline). Bagian bawah modal menimpa konten menu tanpa gradient/fade.

**(b) AI slop:** modal card cream generik; label merah pixel-font untuk section header campuran gaya (pixel header + body rounded) — inkonsisten.

**(c) Hierarki:** Bagus — section headers jelas, deskripsi pendek. Tapi terpotong merusak semuanya.

**(d) Skor: 5.5/10.**
1. Beri padding bawah & scroll indicator; jangan biarkan item terpotong.
2. Samakan bahasa visual header (pixel vs sans).
3. Perbesar track toggle + tap target.

---

## 6. Galeri 360×640
**(a) Cacat:**
- Judul "Galeri kar…" **terpotong ellipsis** di header — judul layar sendiri terpotong itu fatal.
- Baris metadata "16×16 6 | 30 Des" dan "warna 00.58" rata kanan tidak align dengan kolom — "warna" menggantung tanpa label pasangan.
- Tombol header (impor/ekspor/+) ~44px, pas-pasan; tombol "…" overlay di kartu kecil (~36px).
- Banyak ruang kosong mati di bawah (2 kartu saja).

**(b) AI slop:** kartu seragam shadow-chunky; "2 karya · 0 selesai" abu-abu generik.

**(c) Hierarki:** Thumbnail dominan baik; tapi metadata ruwet, tanggal & durasi tak jelas maknanya.

**(d) Skor: 5/10.**
1. Singkat judul ("Galeri") agar tak terpotong.
2. Rapikan metadata: 2 kolom label–nilai konsisten.
3. Tambah empty-state atau grid 2 kolom yang memanfaatkan ruang.

---

## 7. Wizard Langkah 1 390×844
**(a) Cacat:**
- Stepper "Sumber 1 2 3" — chip "1" aktif hanya angka, chip 2/3 kotak kosong tanpa label — makna tak jelas.
- Daftar contoh di bawah **terpotong keluar layar** tanpa hint scroll.
- Deskripsi Pinterest menyebut "proxy" — jargon teknis bocor ke UI.
- Badge "perlu kunci" kuning kontras teks kecil cukup, tapi posisi badge override judul secara visual.

**(b) AI slop:** daftar kartu sumber seragam ikon-kotak + badge; ikon Wikimedia generik.

**(c) Hierarki:** Judul besar pixel bagus; unggah ditonjolkan (dashed border) benar. Pilihan jelas.

**(d) Skor: 6/10.**
1. Tampilkan potongan contoh sebagian + panah, atau geser ke langkah berikut.
2. Labeli stepper ("1 Sumber · 2 Ukuran · 3 Main").
3. Ganti copy teknis dengan bahasa pengguna.

---

## 8. Menu 320×568 (ponsel kecil)
**(a) Cacat:**
- Logo heart **terpotong di tepi atas layar** (y=0) — keluar viewport.
- Tagline wrap "satu petak." jadi baris yatim.
- Card "Lanjutkan" + tombol rapat (gap ~8px) — terasa sesak di layar kecil; footer "v1.0.0" mepet tepi bawah.

**(b) AI slop:** komponen identik dengan breakpoint besar tanpa penyesuaian — klasik hasil generate yang hanya di-resize.

**(c) Hierarki:** CTA masih jelas, tapi kepadatan vertikal menurunkan napas visual.

**(d) Skor: 4.5/10.**
1. Beri safe-area & padding atas; jangan biarkan logo terpotong.
2. Tambah spacing antar elemen di breakpoint kecil (scroll boleh).
3. Hindari orphan word dengan max-width teks.

---

## 9. Permainan 320×568
**(a) Cacat:**
- Hint terpotong: "cubit dua ja…" — ellipsis ganda masalah.
- **Tray kuas & zoom overlap kanvas** di baris 12–13 (y≈770–870) — sama seperti #3, lebih parah karena layar kecil.
- Label palet "Warna 1 · 5 petak…" terpotong ellipsis; toggle "Sembunyikan yang selesai" dorong label sampai mepet.
- Petak ~20px dengan angka 5 di beberapa petak — target sentuh per petak terlalu kecil; harus zoom dulu.

**(b) AI slop:** snapshot identik dari 390px — tidak ada adaptasi sama sekali.

**(c) Hierarki:** nomor petak terbaca, tapi keterbacaan nomor kecil di petak 4/5 rendah (abu di krem).

**(d) Skor: 3.5/10.**
1. Prioritas absolut: pisahkan tray dari kanvas (slot tetap di bawah, kanvas scrollable di atasnya).
2. Auto-fit grid ke lebar 320 atau default zoom-out.
3. Ringkas hint ("Cubit = zoom") dan label palet.

---

## Temuan Lintas Layar (paling penting)
1. **Tray alat/zoom menutupi kanvas di semua layar permainan (#3, #4, #9)** — cacat sistemik, perbaiki dengan layout slot (bukan overlay).
2. **Teks terpotong ellipsis berulang** (hint, judul galeri, label palet) — sistem teks tidak responsive; gunakan wrapping/singkat.
3. **Tidak ada adaptasi breakpoint** — layar 320–390 pakai komponen sama, menghasilkan overlap & whitespace mati; desain dengan fluid layout + safe-area.
```

### Ulasan awal (lansekap/tablet)
```
# Review PixelWarna — 10 layar

---

## 1) Menu ponsel lansekap 844×390

**(a) Cacat:** Konten seluruhnya terdorong ke kanan — kiri ~45% layar kosong hanya dot-grid dan ilustrasi hati kecil (area terbuang besar, khas menu desktop dibiarkan begitu di landscape). Kartu "Lanjutkan mewarnai", dua tombol, dan link Pengaturan/Kredit tersusun kolom sempit di kanan; "Buat karya baru" wrap dua baris ("Buat karya / baru") karena lebar tombol dikecilkan — jelek. Tidak ada penyesuaian layout landscape ponsel (hanya stretch dari layout besar).
**(b) AI slop:** Hati pixel dengan dua baris "menyelesaikan" acak di atas logo — dekorasi tanpa makna; versi berbeda tiap layar (inkonsisten).
**(c) Hierarki:** Logo dominan, tapi CTA utama kecil & tergencet kanan; aksi sekunder (Pengaturan/Kredit) hampir sama menonjol dengan teks tebal.
**(d) Skor: 5.** Perbaikan: (1) layout landscape khusus: logo kiri, aksi bertumpuk vertikal atau grid dua kolom lebar penuh; (2) perbaiki wrap label tombol (white-space / lebarkan); (3) perbesar CTA utama di viewport pendek.

---

## 2) Permainan ponsel lansekap 844×390 (palet sisi)

**(a) Cacat:** Palet kiri muncak: label "Warna 1 · 5 pet…" **terpotong** (ellipsis karena kolom terlalu sempit). Tray alat (kuas/hapus/tangan) melayang **menutupi sudut kiri-bawah kanvas**; tray zoom (kanan-bawah) juga menutupi tepi kanan kanvas — kanvas tidak bisa digeser bebas tanpa dilalui tray. Tooltip instruksi di atas menutupi baris teratas grid. Grid hanya ~½ tinggi layar terpakai; banyak ruang kosong di bawah kanvas.
**(b) AI slop:** Instruksi "Sentuh & seret… cubit dua jari" ditampilkan permanen sebagai tooltip besar; angka petak "pet…" — teks dinamis tidak di-resize.
**(c) Hierarki:** Header bagus (judul, progress 0%·0/131, tombol play/undo), tapi swatch aktif di palet hampir tak berbeda dari non-aktif (border tipis).
**(d) Skor: 6.** Perbaikan: (1) dock tray alat di bar bawah kanvas bukan overlay, atau buat collapsible; (2) auto-hide tooltip setelah interaksi pertama; (3) lebarkan palet / pindahkan counter di bawah swatch agar tak terpotong.

---

## 3) Permainan lansekap 667×375

**(a) Cacat:** Masalah sama lebih parah: palet kiri + label "5 pet…" terpotong, tooltip menutupi grid atas, tray alat menutupi grid kiri-bawah, tray zoom menutupi grid kanan-bawah. Kanvas tinggal strip tengah sempit di 375px tinggi — zoom 100% membuat sebagian grid keluar area dan harus scroll manual. Zoom tray "100%" persis di atas tepi grid.
**(b) AI slop:** Tooltip copy sama persis dengan perangkat sentuh besar — tidak ada adaptasi konteks.
**(c) Hierarki:** Terbaik dari tiga varian game landscape (progress bar proporsional), tapi palet dan tray berebut perhatian dengan kanvas.
**(d) Skor: 5.** Perbaikan: (1) fit-to-screen: skala grid awal agar muat penuh; (2) tray semi-transparan/dapat disembunyikan; (3) palet jadi rail vertikal ramping ikon+counter kecil.

---

## 4) Menu tablet 768×1024 (portrait)

**(a) Cacat:** Spasi vertikal boros — logo + ilustrasi di tengah atas, konten hanya menempati ~40% tengah; footer "v1.0.0" melayang dengan gap besar di atas dan bawahnya (whitespace tak terstruktur). Terlihat seperti layout desktop dibiarkan stretch.
**(b) AI slop:** Ilustrasi hati versi ketiga yang berbeda lagi; tagline generik.
**(c) Hierarki:** Jelas dan benar: kartu Lanjutkan → CTA oranye → sekunder → footer. Ini layar paling sehat di set.
**(d) Skor: 7.** Perbaikan: (1) tapiskan gap di atas/bawah footer (sticky footer); (2) ikon ilustrasi konsisten satu aset; (3) kartu Lanjutkan boleh lebih menonjol (bayangan lebih tebal / label aksi).

---

## 5) Permainan tablet 768×1024

**(a) Cacat:** Kanvas bagus hampir layar penuh, tapi tray alat kiri-bawah dan tray zoom kanan-bawah **menutupi baris bawah grid** (petak "5" tertutup tray zoom). Bawah layar: strip palet horizontal baik, tapi tombol toggle "Sembunyikan yang selesai" kanan atas strip jauh dari palet — dua zona kontrol terfragmentasi.
**(b) AI slop:** Zoom default 100% padahal 16×16 grid bisa muat penuh — menandakan render tidak adaptif.
**(c) Hierarki:** Kuas aktif (oranye) jelas; palet bawah dengan counter per warna sangat baik — pola terbaik dari semua varian game.
**(d) Skor: 7.** Perbaikan: (1) default zoom fit; (2) inset kanvas dari tray (padding bawah) supaya grid tak tertutup; (3) gabungkan toggle sembunyikan ke bar palet.

---

## 6) Pengaturan tablet 768×1024

**(a) Cacat:** Modal bagus, tapi bagian bawah terpotong: baris "Access key Unsplash" + teks bantuan **tertutup footer/scroll** — terlihat teks "Gratis… 1080…" terpotong oleh tombol Selesai; ada elemen gelap terlihat di tepi kiri/kanan (backdrop kartu menu terlihat janggal). Toggle "Petunjuk warna" ON vs OFF hampir tak terbedakan (track krem vs krem).
**(b) AI slop:** Heading pixel-font "Pengaturan" ok, tapi label "LAYANAN ONLINE" merah pixel-font kontras rendah di atas krem.
**(c) Hierarki:** Grup TAMPILAN / KONTROL / TIMELAPSE / ONLINE jelas; kontrol dua kolom (label kiri, kontrol kanan) efektif di tablet.
**(d) Skor: 6.5.** Perbaikan: (1) pastikan scroll konten berakhir di atas footer sticky (padding-bottom); (2) kontras toggle OFF (track abu); (3) tutup modal penuh di tablet (hilangkan backdrop kartu di tepi).

---

## 7) Wizard langkah 1 tablet (strip contoh digulir)

**(a) Cacat:** Kartu contoh terakhir ("Senja…") **terpotong di tepi kanan** tanpa indikator scroll yang jelas (tidak ada chevron/dot). Kartu sumber grid 3+1: baris kedua hanya berisi Pinterest menyisakan dua sel kosong besar di kanan (grid tak seimbang, area mati). Badge "perlu kunci" menutupi area judul kartu Unsplash. Ikon Pinterest (♀) salah makna/menjanggal.
**(b) AI slop:** Copy kartu terlalu panjang & eksplanatorif ("Di aplikasi memakai koneksi asli; di web lewat proxy"); kombinasi sumber asal-asalan.
**(c) Hierarki:** Stepper 1-2-3 di atas bagus (aktif oranye). Kartu Unggah disorot dashed — benar sebagai opsi utama. Tapi kartu sumber sama-sama berat sehingga tak ada sumber yang menonjol.
**(d) Skor: 6.** Perbaikan: (1) chevron/dot indikator carousel + padding ujung; (2) grid sumber 2×2 atau daftar vertikal; (3) ganti ikon Pinterest dan ringkas deskripsi jadi satu baris.

---

## 8) Permainan 1024×768 (desktop/landscape tablet)

**(a) Cacat:** Bagus, tapi tray alat kiri-bawah dan tray zoom kanan-bawah tetap **overlay menutupi sudut grid** (petak "5 5" bawah tertutup tray alat). Bar palet bawah hanya memakai ~30% kiri; toggle "Sembunyikan yang selesai" terpisah jauh di kanan — mata harus lompat. Kiri-atas kanvas ada area kosong besar antara palet dan kanvas.
**(b) AI slop:** Tooltip "Klik & seret… tahan spasi" permanen; tidak ada shortcut keyboard yang tampak (1–5 untuk warna) padahal desktop.
**(c) Hierarki:** Header solid; zoom aktif oranye konsisten; palet bawah rapi.
**(d) Skor: 7.** Perbaikan: (1) inset grid dari tray / tray di statusbar; (2) geser toggle ke bar palet; (3) tambah hint keyboard (angka pilih warna).

---

## 9) Menu 412×915

**(a) Cacat:** Hampir bersih. Whitespace atas sangat besar (logo mulai ~20% dari atas, gap atas kecil tapi gap bawah footer besar sekali — ~25% layar kosong di bawah footer). Tombol penuh lebar, kartu Lanjutkan proporsional. Tidak ada cacat fungsional terlihat.
**(b) AI slop:** Ilustrasi hati versi lain lagi (konsistensi aset lemah); tagline satu kalimat generik.
**(c) Hierarki:** Vertikal benar: logo → tagline → Lanjutkan → CTA → sekunder → footer. CTA oranye paling menonjol. Ini menu terbaik.
**(d) Skor: 8.** Perbaikan: (1) tarik blok konten ke tengah optik / distribusi spasi; (2) satu aset ilustrasi untuk semua breakpoint; (3) status lanjutan ("Jamur merah · 0%") bisa menyertakan waktu terakhir dimainkan.

---

## 10) Pengaturan 412×915

**(a) Cacat:** Tombol "Selesai" sticky menutupi baris "Sembunyikan warna selesai" (toggle-nya terpotong di tepi bawah konten) — konten scroll tidak diberi clearance cukup. Backdrop kiri/kanan menampilkan kartu layar sebelumnya dengan tepi gelap aneh di atas. Baris "Sembunyikan warna selesai" terpotong persis di boundary scroll.
**(b) AI slop:** Toggle "Petunjuk warna" OFF nyaris tak terlihat berbeda (sama seperti #6); heading pixel-font ukuran besar boros ruang di ponsel.
**(c) Hierarki:** Baik — grup jelas, satu kolom wajar di ponsel, slider + persen jelas.
**(d) Skor: 6.** Perbaikan: (1) padding-bottom konten ≥ tinggi tombol Selesai; (2) perbaiki backdrop (dim penuh, tanpa potongan kartu); (3) state OFF toggle diberi warna track abu kontras.

---

## Temuan lintas-layar (prioritas)

1. **Tray alat & zoom selalu overlay dan menutupi kanvas di semua varian game** (#2, #3, #5, #8) — jadikan bar status docked, atau inset kanvas.
2. **Inkonsistensi layout antar-orientasi**: menu landscape (#1) rusak, game landscape (#2–3) palet terpotong — butuh breakpoint nyata, bukan stretch.
3. **Konsistensi aset & copy**: 4 versi ilustrasi hati, tooltip statis di semua device, teks counter terpotong — sinyal AI slop yang paling terlihat.

Skor keseluruhan: **6.4/10** — fondasi visual (palet krem–oranye, border pixel, shadow keras) kuat dan khas, tapi eksekusi responsif dan overlay tray belum production-ready.
```

## 5. Sesi QA LLM — 7 pertanyaan × 5 ronde
Pertanyaan: (1) bug logika/kondisi batas, (2) kebocoran/race, (3) validasi input, (4) perilaku saat kegagalan, (5) inkonsistensi UI/aksesibilitas, (6) keamanan/privasi, (7) satu perbaikan tertinggi. Kode sumber lengkap tiap modul dilampirkan.

### Ronde 1 — model/persistensi/kuantisasi
```
# AUDIT KODE RONDE 1

## 1. Bug logika / kondisi batas
- **engine.js: paint()** - Tidak ada validasi apakah `num` (nomor warna) valid dalam palet. Bisa menyebabkan akses array di luar batas di `p.remaining[t]`.
- **engine.js: validate()** - Validasi `rec.targets[i] > k` dan `rec.cells[i] > k` menggunakan `k` (panjang palet), tetapi palet 1-based, jadi harus `>= k`.
- **imageproc.js: gridSize()** - Mode 'ratio' dengan n=1 bisa menyebabkan `cols = W; rows = H` yang melebihi `MAX_CELLS` tanpa pengecekan.
- **util.js: hexToRgb()** - Tidak menangani hex yang tidak valid (misal: #xyz), akan mengembalikan nilai yang salah.

## 2. Kebocoran / race condition
- **imageproc.js: session()** - Cache (`avgCache`, `palCache`, `baseCache`) tidak dibersihkan saat sesi selesai, bisa menyebabkan kebocoran memori jika digunakan berulang kali.
- **store.js: openDb()** - Promise tidak dibatalkan saat komponen unmount, bisa menyebabkan kebocoran listener.
- **engine.js: imageData()** - `_rgbCache` disimpan di objek proyek, tidak dibersihkan saat reset atau hapus, menyebabkan kebocoran memori.

## 3. Validasi input
- **store.js: decode()** - Buffer yang terlalu besar bisa menyebabkan OOM karena tidak ada batasan ukuran sebelum alokasi array.
- **engine.js: create()** - `targets` dari opts tidak divalidasi, bisa berisi nilai di luar palet atau negatif.
- **imageproc.js: decode()** - Blob gambar tidak divalidasi jenisnya, bisa menyebabkan error saat diproses.

## 4. Perilaku saat kegagalan
- **store.js: saveProject()** - Tidak menangani error dari IndexedDB (quota penuh, disk error), operasi bisa gagal tanpa notifikasi.
- **engine.js: renderCanvas()** - Jika gambar sumber rusak, tidak ada fallback, canvas bisa kosong.
- **imageproc.js: cellAverages()** - Jika gambar sumber error, seluruh proses gagal tanpa recovery.

## 5. Inkonsistensi antarmuka / UX
- **engine.js: progress()** - Jika `p.total = 0`, pembagian dengan nol menghasilkan NaN, yang bisa menyebabkan tampilan pecahan aneh.
- **util.js: formatDate()** - Format tanggal tidak konsisten (kadang "Jan", kadang "Januari").
- **engine.js: playbackList()** - Urutan playback mungkin tidak konsisten jika ada order yang sama (meski jarang).

## 6. Keamanan & privasi
- **util.js: download()** - Blob URL tidak dibersihkan setelah unduhan, bisa menyebabkan kebocahan memori jika banyak unduhan.
- **store.js: encode()** - Data disimpan tanpa enkripsi, data sensitif (nama proyek) bisa dibaca langsung dari file.
- **engine.js: validate()** - Tidak sanitasi `rec.name`, bisa menyebabkan XSS jika ditampilkan tanpa escaping.

## 7. Satu perbaikan bernilai tertinggi
```javascript
// engine.js: paint() - tambahkan validasi nomor warna
paint(p, idx, num) {
  if (!(idx >= 0 && idx < p.cells.length)) return { ok: false, state: 'out' };
  if (!num || num < 1 || num > p.palette.length) return { ok: false, state: 'invalid_color' };
  // ... rest of function unchanged
}
```

## BUG PASTI (harus diperbaiki)
- engine.js: paint() - Tidak validasi nomor warna
- engine.js: validate() - Kondisi batas palet salah (harus `>= k` bukan `> k`)
- imageproc.js: gridSize() - Mode ratio n=1 bisa melebihi MAX_CELLS
- util.js: hexToRgb() - Tidak tangani hex tidak valid
- store.js: decode() - Tidak batasi ukuran buffer input
- engine.js: create() - Tidak validasi targets dari opts
- store.js: saveProject() - Tidak tangani error IndexedDB

## SARAN
- Tambahkan pembersihan cache di imageproc.js session()
- Implementasikan sanitasi nama di engine.js validate()
- Tambahkan error handling di store.js untuk quota penuh
- Konsisten format tanggal di util.js
- Tambahkan enkripsi data sensitif di store.js
- Validasi jenis file di imageproc.js decode()
- Tambahkan fallback di renderCanvas() untuk gambar rusak
```

### Ronde 2 — renderer/input/fx/audio
```
# AUDIT KODE MODUL RONDE 2

## 1. Bug logika / kondisi batas
- **renderer.js**: Fungsi `labelFor` tidak membatasi ukuran font minimum (fs bisa sampai 0) yang menyebabkan teks tidak terlihat atau error saat rendering.
- **input.js**: Fungsi `apply` menggunakan guard `++guard > 100000` tapi tidak menangani kasus loop infinite jika Bresenham error.
- **fx.js**: Fungsi `openTimelapse` tidak memvalidasi `list.length` sebelum akses array, bisa menyebabkan error saat proyek kosong.

## 2. Kebocoran / race condition
- **renderer.js**: Listener `_offTheme` dan `_offVis` di `detach()` tidak dibuang jika error sebelum dibuat, menyebabkan kebocoran event.
- **fx.js**: `fxRaf` dan `state.raf` tidak dibuang saat modal ditutup dengan cepat, menyebabkan memory leak.
- **audio.js**: Context AudioContext tidak dibuang saat `setEnabled(false)`, menyebabkan resource tidak dibersihkan.

## 3. Validasi input
- **fx.js**: `p.sourcePreview` (URL gambar) tidak divalidasi sebelum dibuat Image object, bisa menyebabkan XSS jika dari input user.
- **renderer.js**: `p.cells[i]` dan `p.targets[i]` tidak divalidasi batas array di `cellsChanged`, bisa menyebabkan error akses array.

## 4. Perilaku saat kegagalan
- **audio.js**: Jika AudioContext gagal dibuat, fungsi `ensure()` mengembalikan null tapi tidak memberi feedback ke user.
- **fx.js**: Jika gambar asli gagal dimuat, tidak ada fallback atau feedback ke user.
- **renderer.js**: Jika canvas context gagal dibuat (misal memory penuh), tidak ada error handling.

## 5. Inkonsistensi antarmuka / UX
- **input.js**: Feedback visual saat zoom dengan mouse vs keyboard tidak konsisten (mouse ada animasi, keyboard langsung).
- **fx.js**: Tombol "Putar" diubah label menjadi "Putar lagi" saat selesai tapi tidak jelas untuk user.
- **renderer.js**: Efek kedipan mask tidak jelas saat di viewport yang sangat kecil.

## 6. Keamanan & privasi
- **fx.js**: `p.sourcePreview` bisa berisi URL berbahaya, tidak ada sanitasi sebelum dibuat Image object.
- **renderer.js**: `PW.theme.tokens()` bisa disusupi jika objek theme dimodifikasi dari luar.
- **audio.js**: WebAudio API tidak memiliki proteksi terhadap audio injection.

## 7. Satu perbaikan bernilai tertinggi
```javascript
// di fx.js, fungsi openTimelapse
// Ganti:
if (p.sourcePreview) { 
  photo = new Image(); 
  photo.src = p.sourcePreview; 
}
// Dengan:
if (p.sourcePreview && U.isValidUrl(p.sourcePreview)) { 
  photo = new Image(); 
  photo.crossOrigin = "anonymous"; 
  photo.src = p.sourcePreview; 
}
```

## BUG PASTI (harus diperbaiki)
1. Kebocoran listener di renderer.js saat detach gagal
2. Potensi XSS di fx.js dari sourcePreview tidak divalidasi
3. Memory leak di fx.js dari requestAnimationFrame tidak dibuang
4. Array bounds tidak divalidasi di renderer.js cellsChanged
5. Audio context tidak dibuang saat disabled

## SARAN
1. Tambahkan batasan minimum font size di labelFor
2. Implementasikan fallback untuk gambar gagal dimuat
3. Tambahkan feedback visual saat audio gagal dibuat
4. Satukan animasi zoom antara mouse dan keyboard
5. Tambahkan sanitasi untuk semua input dari luar
```

### Ronde 3 — layar + ui + app
```
# AUDIT KODE - RONDE 3

## 1. Bug logika / kondisi batas
- **game.js: paintCell()** - Tidak ada validasi batas untuk `idx` (indeks petak). Jika nilai negatif atau melebihi jumlah petak, bisa menyebabkan crash.
- **wizard.js: cfgSize()** - Fungsi tidak memvalidasi hasil perhitungan grid. Jika `E.MAX_SIDE` terlalu kecil, bisa menghasilkan nilai negatif.
- **gallery.js: card()** - Tidak ada batasan untuk nama karya saat ditampilkan. Jika nama sangat panjang, bisa merusak tata letak.
- **settings.js: rangeRow()** - Tidak ada batasan untuk nilai `volume`. Nilai di luar rentang 0-1 bisa menyebabkan perilaku tak terduga.

## 2. Kebocoran & race condition
- **game.js: enter()** - ResizeObserver (ro) tidak selalu dibuang dengan benar saat navigasi cepat antar layar.
- **wizard.js: renderConfig()** - ResizeObserver (ro) tidak dibuang saat navigasi cepat dari langkah 3 ke 1/2.
- **app.js: persist.schedule()** - Timer bisa terjadi race condition jika project dihapus saat timer aktif.
- **ui.js: modal()** - Event listener keyboard tidak selalu dibuang saat modal ditutup dengan cepat.

## 3. Validasi input
- **wizard.js: pickUpload()** - File size dibatasi 60MB tapi tidak ada validasi format gambar selain melalui catch block.
- **gallery.js: importFile()** - File .pxw dibaca tanpa validasi struktur, bisa menyebabkan crash jika berkas rusak.
- **settings.js: keyRow()** - API key disimpan tanpa sanitasi, meskipun hanya digunakan internal.
- **game.js: rename()** - Nama karya tidak divalidasi karakter khusus yang mungkin merusak UI.

## 4. Perilaku saat kegagalan
- **game.js: sharePng()** - Jika penyimpanan gagal, error tidak ditangani dengan baik (catch kosong).
- **wizard.js: pickItem()** - Jika gambar gagal dimuat, UI menampilkan pesan error tapi user tidak punya opsi alternatif yang jelas.
- **gallery.js: exportAll()** - Jika penyimpanan penuh, error ditampilkan tapi kemajuan ekspor tidak direset.
- **app.js: persist.flushOne()** - Penyimpanan gagal hanya ditampilkan sekali, tidak ada retry mechanism.

## 5. Inkonsistensi antarmuka
- **game.js: showTip()** - Petunjuk hanya muncul sekali dan disembunyikan permanen, tidak ada opsi untuk menampilkan kembali.
- **gallery.js: card()** - Progress bar menampilkan % untuk karya selesai, tapi visualnya sama dengan progress yang belum selesai.
- **settings.js: testBtn** - Tombol uji koneksi tidak disabled saat sedang diuji, user bisa klik berulang kali.
- **menu.js: refreshContinue()** - Tombol "Lanjutkan" disembunyikan jika tidak ada karya, tapi tidak ada petunjuk visual untuk membuat karya baru.

## 6. Keamanan & privasi
- **wizard.js: renderConfig()** - Gambar preview ditampilkan dari URL asli tanpa sanitasi, bisa membahayakan jika sumber tidak tepercaya.
- **gallery.js: importFile()** - File .pxw dieksekusi tanpa sandboxing, potensi eksekusi kode jika berkas dimodifikasi.
- **settings.js: keyRow()** - API key disimpan dalam plain text di IndexedDB.
- **ui.js: modal()** - Konten HTML dari opsi langsung dimasukkan tanpa sanitasi (meskipun sebagian besar sudah menggunakan textContent).

## 7. Perbaikan bernilai tertinggi
```javascript
// Di game.js, fungsi paintCell()
function paintCell(idx) {
    if (!p || idx < 0 || idx >= p.targets.length) return false;
    const t = p.targets[idx];
    if (!t) return false;
    // ... sisanya kode tetap sama
}
```

# BUG PASTI (harus diperbaiki)
1. Kebocoran ResizeObserver di game.js dan wizard.js
2. Tidak validasi batas untuk indeks petak di paintCell()
3. Penanganan error penyimpanan yang tidak konsisten
4. Potensi race condition di penjadwalan simpan
5. File import tidak divalidasi dengan baik

# SARAN
1. Tambahkan validasi input yang lebih ketat untuk semua file upload
2. Implementasikan sanitasi HTML untuk semua konten dinamis
3. Tambahkan mekanisme retry untuk operasi jaringu yang gagal
4. Sederhanakan manajemen state antar layar
5. Tambahkan loading state yang lebih konsisten untuk operasi async
```

### Ronde 4 — bridge/providers/samples/theme
```
# AUDIT KODE MODUL RONDE 4

## 1. Bug logika / kondisi batas
- **bridge.js**: Fungsi `info()` baris 25-31 - Tidak ada pengecekan apakah `window.AndroidHost` ada sebelum memanggil `getInfo()`
- **providers.js**: Fungsi `text()` baris 49-65 - Tidak ada batasan maksimum ukuran respons (potensi memory exhaustion)
- **providers.js**: Fungsi `bytes()` baris 92-108 - Sama, tidak ada batasan maksimum ukuran file
- **samples.js**: Fungsi `band()` baris 19 - Tidak ada validasi input `w` (harus genap dan antara 0-24)

## 2. Kebocoran / race condition
- **bridge.js**: Variabel `pending` Map dan timer di `call()` baris 37-52 - Potensi kebocoran jika promise reject tapi timer sudah di-clear
- **providers.js**: Listener event di `direct()` baris 42-44 - Tidak ada cleanup untuk AbortController
- **theme.js**: Listener `mq` di `init()` baris 19-21 - Tidak ada cleanup untuk listener (memory leak)

## 3. Validasi input
- **bridge.js**: Fungsi `openExternal()` baris 78 - Hanya cek regex sederhana untuk URL, tidak validasi lengkap
- **providers.js**: Fungsi `parsePins()` baris 112-139 - Parsing HTML tanpa sanitasi, potensi XSS jika input manipulasi
- **providers.js**: Fungsi `search()` di semua provider - Tidak ada sanitasi input pencarian

## 4. Perilaku saat kegagalan
- **bridge.js**: Fungsi `fetchUrl()` baris 85 - Jika gagal, hanya return error tanpa retry atau fallback
- **providers.js**: Fungsi `text()` dan `bytes()` - Ketika semua proxy gagal, error tidak jelas ke pengguna
- **theme.js**: Fungsi `read()` baris 18 - Jika localStorage error, fallback ke 'system' tapi tidak notifikasi ke pengguna

## 5. Inkonsistensi antarmuka / UX
- **bridge.js**: Fungsi `webShare()` baris 60-72 - Logika fallback kompleks, UX mungkin membingungkan
- **providers.js**: Fungsi `diagnose()` baris 221-237 - Format output tidak konsisten antar provider
- **samples.js**: Fungsi `preview()` baris 96 - Tidak ada error handling jika build gagal

## 6. Keamanan & privasi
- **bridge.js**: Fungsi `call()` baris 37-52 - Tidak ada sanitasi argumen sebelum serialisasi JSON
- **providers.js**: Fungsi `direct()` baris 42-44 - Tidak ada cek URL sebelum fetch (potensi SSRF)
- **providers.js**: Fungsi `parsePins()` baris 112-139 - Parsing HTML tanpa sanitasi (XSS risk)

## 7. Satu perbaikan bernilai tertinggi
```javascript
// Di providers.js, fungsi direct() tambahkan validasi URL
async function direct(url, opts) {
  // Validasi URL
  try {
    new URL(url);
  } catch (e) {
    throw new NetError('URL tidak valid', { invalid: true });
  }
  
  const to = withTimeout(opts.timeout || 25000);
  try {
    const r = await fetch(url, { signal: to.signal, headers: opts.headers || {}, credentials: 'omit' });
    if (!r.ok) throw new NetError('HTTP ' + r.status, { status: r.status });
    // Batasi ukuran respons
    const contentLength = r.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 50 * 1024 * 1024) { // 50MB
      throw new NetError('Ukuran respons melebihi batas (50MB)', { tooLarge: true });
    }
    return r;
  } catch (e) {
    const err = new NetError(e && e.name === 'AbortError' ? 'habis waktu' : (e.status ? e.message : 'jaringan/CORS'), { status: e.status || 0, cors: !(e && e.status), network: !(e && e.status) });
    throw err;
  } finally { to.done(); }
}
```

## BUG PASTI (harus diperbaiki)
1. **bridge.js**: Fungsi `info()` - Potensi crash jika `window.AndroidHost` tidak ada
2. **providers.js**: Fungsi `direct()` - Tidak ada validasi URL (SSRF risk)
3. **providers.js**: Fungsi `parsePins()` - Parsing HTML tanpa sanitasi (XSS risk)
4. **theme.js**: Listener `mq` - Memory leak karena tidak ada cleanup

## SARAN
1. Tambahkan batasan ukuran maksimum untuk respons jaringan
2. Implementasikan sanitasi input untuk semua fungsi yang menerima user input
3. Tambahkan error handling yang lebih baik untuk kasus jaringan error
4. Implementasikan cleanup untuk semua event listener dan timer
5. Tambahkan validasi lebih ketat untuk URL di semua fungsi jaringan
```

### Ronde 5 — native Android + Windows + NSIS
```
# AUDIT KEAMANAN & KUALITAS KODE

## 1. Bug logika / kondisi batas
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:saveImageLegacy()** - Tidak ada batasan ukuran gambar saat menyimpan ke penyimpanan publik (MAX_DOWNLOAD hanya berlaku untuk fetchUrl). Potensi penyimpanan berkas sangat besar yang bisa memenuhi penyimpanan perangkat.
- **windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt:saveFile()** - Tidak ada validasi batas ukuran saat menyimpan berkas melalui dialog Windows, meski ada MAX_DOWNLOAD di tempat lain.
- **android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt:onCreate()** - Tidak ada pengecekan null untuk savedInstanceState saat memuat URL, meski sudah dicek di baris sebelumnya.

## 2. Kebocoran / race condition
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:_call()** - Thread dimulakan tanpa nama dan prioritas, potensi race condition jika banyak request sekaligus.
- **windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt:onClose** - CompletableFuture tidak dibuang dengan benar jika terjadi exception, potensi memory leak.
- **android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt:onBackPressed()** - evaluateJavascript bersifat asinkron tapi callback langsung diproses tanpa pengecekan apakah web sudah siap.

## 3. Validasi input
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:saveImageLegacy()** - Tidak ada sanitasi path saat membuat direktori, potenti path traversal.
- **windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt:fetchUrl()** - Header request dari JS tidak divalidasi, potensi injection header berbahaya.
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:bytesOf()** - Base64 tidak divalidasi formatnya, potensi corrupt data yang bisa menyebabkan crash.

## 4. Perilaku saat kegagalan
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:saveImageQ()** - Jika gagal menyimpan gambar, tidak ada cleanup untuk URI yang sudah dibuat.
- **windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt:saveFile()** - Jika gagal menulis berkas, tidak ada notifikasi ke pengguna selain log.
- **android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt:createDoc** - Tidak ada penanganan spesifik jika penyimpanan penuh saat menyimpan.

## 5. Inkonsistensi antarmuka
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:vibrate()** - Batas getar (10-400ms) tidak konsisten dengan platform lain (Windows tidak mendukung getar sama sekali).
- **windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt:share()** - Metode berbagi berbeda antara Windows (Explorer/Share dialog) dengan Android (Intent chooser).
- **android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt:immersive()** - Mode immersive tidak konsisten di semua device terutama dengan notch/hole-punch.

## 6. Keamanan & privasi
- **android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt:shouldOverrideUrlLoading()** - Tidak ada validasi URL sebelum membuka browser, potensi membuka URL berbahaya.
- **windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt:openExternal()** - Hanya cek regex sederhana untuk URL, tidak ada validasi domain atau protokol.
- **android/app/src/main/java/gg/zdn/pixelwarna/Host.kt:fetchUrl()** - Tidak ada timeout untuk read, potensi slow attack.
- **windows/native/pwwebview2.cpp:pw_copy_image()** - Clipboard diisi tanpa konfirmasi, potensi clipboard hijacking.

## 7. Perbaikan bernilai tertinggi
```kotlin
// Di android/app/src/main/java/gg/zdn/pixelwarna/Host.kt pada fungsi saveImageLegacy()
private fun saveImageLegacy(p: PendingSave) {
    // Android 8–9: butuh izin tulis penyimpanan
    val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
    if (!granted) {
        activity.runOnUiThread { (activity as? MainActivity)?.requestStoragePermission(p) ?: respondError(p.id, "izin ditolak") }
        return
    }
    try {
        val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "PixelWarna")
        // Validasi batas ukuran gambar (mis. 10MB)
        if (p.bytes.size > 10 * 1024 * 1024) {
            respondError(p.id, "ukuran gambar terlalu besar (maks 10MB)")
            return
        }
        dir.mkdirs()
        val file = File(dir, p.name)
        // Validasi nama file untuk mencegah path traversal
        if (p.name.contains("..") || p.name.contains("/")) {
            respondError(p.id, "nama berkas tidak valid")
            return
        }
        FileOutputStream(file).use { it.write(p.bytes) }
        MediaScannerConnection.scanFile(activity, arrayOf(file.absolutePath), arrayOf(p.mime), null)
        respond(p.id, JSONObject().put("ok", true).put("path", file.absolutePath).put("method", "gallery"))
    } catch (e: Exception) { 
        Log.w(TAG, "saveImageLegacy: ${e.message}")
        // Cleanup jika gagal
        if (e is IOException && e.message?.contains("No space left") == true) {
            respondError(p.id, "penyimpanan penuh")
        } else {
            respondError(p.id, e.message ?: "gagal menyimpan gambar")
        }
    }
}
```

## BUG PASTI (harus diperbaiki) vs SARAN

### BUG PASTI:
1. **Kebocoran memori di Windows** - CompletableFuture di onClose tidak dibuang dengan benar
2. **Kekurangan validasi input** - Base64 di Host.kt tidak divalidasi formatnya
3. **Penyimpanan berkas tanpa batas** - saveImageLegacy() tidak membatasi ukuran gambar
4. **Potensi path traversal** - Nama file tidak divalidasi saat menyimpan
5. **Race condition di Android** - Thread di _call() tanpa kontrol konkurensi

### SARAN:
1. Tambahkan timeout dan batas ukuran untuk operasi jaringan
2. Implementasikan mekanisme retry untuk operasi yang gagal
3. Tambahkan logging yang lebih baik untuk debugging
4. Validasi URL dengan lebih ketat sebelum membuka eksternal
5. Pertimbangkan menggunakan WorkManager di Android untuk operasi berat
6. Tambahkan progress indicator untuk operasi download/save
7. Implementasikan crash reporting untuk produksi
```

## 6. Validasi bukti perbaikan ke LLM
Setiap klaim "BUG PASTI" diverifikasi terhadap kode; 3 penguatan diterapkan (batas berkas .pxw, `sourcePreview` hanya data-URL, `direct()` hanya http(s)/≤40 MB/proxy kustom http(s)); 14 klaim lain sudah tertangani kode. Respons LLM:
```
Berikut adalah tabel validasi klaim berdasarkan bukti yang diberikan:

| Klaim | Status | Alasan |
|-------|--------|--------|
| 1 | TIDAK VALID | Kode sudah memvalidasi nomor warna dengan membandingkannya dengan target dan memeriksa apakah target ada |
| 2 | TIDAK VALID | Kode sudah memeriksa batas palet (> k) dan validasi array sudah diterapkan |
| 3 | TIDAK VALID | Kode sudah menggunakan clampGrid() untuk memastikan tidak melebihi MAX_CELLS |
| 4 | TIDAK VALID | Kode hanya menerima palet dengan format hex yang valid (6 karakter) |
| 5 | VALID, DIPERBAIKI | Bug diperbaiki dengan penambatan batas ukuran (MAX_FILE=128MB, MAX_HEADER=8MB) dan tes sudah dilakukan |
| 6 | TIDAK VALID | create() hanya menerima data internal, validasi dilakukan di decode() |
| 7 | TIDAK VALID | Kode sudah menangani error dengan persist.flushOne() dan menampilkan pesan toast |
| 8 | VALID, DIPERBAIKI | Bug diperbaiki dengan membuang sourcePreview yang tidak valid dan tes sudah dilakukan |
| 9 | TIDAK VALID | Kode sudah membersihkan resource dengan disconnect(), cancelAnimationFrame(), dan penghapusan event listener |
| 10 | TIDAK VALID | Kode sudah memeriksa batas dengan p.targets[idx] dan menangani kasus idx tidak valid |
| 11 | TIDAK VALID | Kode sudah memeriksa keberadaan AndroidHost sebelum mengaksesnya |
| 12 | VALID, DIPERBAIKI | Bug diperbaiki dengan penolakan non-http(s), batas ukuran, dan tes sudah dilakukan |
| 13 | TIDAK VALID | Kode menggunakan DOMParser tanpa eksekusi skrip dan textContent untuk rendering |
| 14 | TIDAK VALID | Kode sudah membersihkan path, menangani error base64, dan ukuran berasal dari PNG aplikasi |
| 15 | TIDAK VALID | Kode sudah menghapus setelah get dan menggunakan HttpClient yang menolak header terlarang |
| 16 | TIDAK VALID | Kode sudah menampilkan pesan error dengan toast/infoBox |
| 17 | DIPERBAIKI | Semua bug yang ditemukan pengujian otomatis sudah diperbaiki |

Tidak ada klaim yang BUTUH TINDAKAN LANJUTAN. Semua klaim sudah ditangani dengan baik dan bukti tes menunjukkan bahwa semua uji berhasil lulus tanpa pageerror.
```

## 7. Build
- APK: `apksigner verify` → Signer DN: CN=zdn_gg, OU=PixelWarna, O=zdn_gg, L=Indonesia, C=ID (minSdk 26, targetSdk 35).
- Installer Windows: NSIS amd64-unicode, per-user; payload: PixelWarna.exe (JNI, GUI), pwwebview2.dll (WebView2), WebView2Loader.dll, PixelWarna.jar (Kotlin), kotlin-stdlib + JNA, Temurin 21 jlink 32 MB, www/, bootstrapper WebView2. Diverifikasi statis (PE, impor, resource), belum dijalankan di Windows sungguhan.

Berkas JSON mentah: `docs/qa/*.json`.
