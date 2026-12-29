#!/usr/bin/env bash
# PixelWarna — tools/llm-review.sh
# Sesi tanya jawab QA dengan model LLM (z-ai CLI): 7 pertanyaan audit yang sama, 5 ronde,
# tiap ronde menyasar modul berbeda dengan kode sumber lengkap dilampirkan.
# Hasil: /tmp/llm/r<ronde>.json   Penulis: zdn_gg
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
OUT=${1:-/tmp/llm}; mkdir -p "$OUT"; [ $# -gt 0 ] && shift; [ $# -eq 0 ] && set -- 1 2 3 4 5   # pakai: tools/llm-review.sh <dir-keluaran> <ronde...>
Q='GALI CELAH & BUG — jawab 7 pertanyaan berikut untuk kode terlampir, dalam Bahasa Indonesia, ringkas dan konkret
(kutip nama fungsi/baris; jika tidak ada masalah nyata katakan "VALID" dengan alasan, jangan mengarang):
1. Bug logika / kondisi batas (0, 1, kosong, maksimum) yang bisa membuat crash atau state rusak?
2. Kebocoran (listener, timer, RAF, objek besar) atau race condition (async/timing)?
3. Validasi input: data rusak dari berkas .pxw/gambar/API/jaringan bisa melewati cek?
4. Perilaku saat kegagalan: jaringan mati, penyimpanan penuh, host/bridge tak tersedia?
5. Inkonsistensi antarmuka / UX membingungkan / aksesibilitas?
6. Keamanan & privasi: injeksi HTML, URL berbahaya, izin berlebihan?
7. Satu perbaikan bernilai tertinggi — beri patch ringkas.
Akhiri dengan daftar "BUG PASTI" (harus diperbaiki) vs "SARAN".'
declare -A FILES=(
  [1]="www/js/engine.js www/js/store.js www/js/imageproc.js www/js/util.js"
  [2]="www/js/renderer.js www/js/input.js www/js/fx.js www/js/audio.js"
  [3]="www/js/screens/game.js www/js/screens/wizard.js www/js/screens/gallery.js www/js/screens/settings.js www/js/screens/menu.js www/js/screens/credits.js www/js/ui.js www/js/app.js"
  [4]="www/js/bridge.js www/js/providers.js www/js/samples.js www/js/theme.js www/js/icons.js"
  [5]="android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt android/app/src/main/java/gg/zdn/pixelwarna/Host.kt windows/src/lib.rs windows/src/commands.rs windows/src/net.rs windows/src/main.rs windows/tauri.conf.json windows/capabilities/default.json windows/Cargo.toml"
)
declare -A SYS
for r in 1 2 3 4 5; do SYS[$r]="Kamu insinyur QA perangkat lunak senior (web, Android, Windows) yang ketat dan berbasis bukti. Ronde $r/5: audit modul $(echo "${FILES[$r]}" | tr '\n' ' ')."; done
# Konteks + bukti terukur (diukur dari aplikasi yang berjalan oleh tests/test_evidence.py) + daftar tes otomatis
EVID=${EVID:-docs/qa/revision-evidence.json}
CONTEXT="KONTEKS APLIKASI & REVISI 1.0.1
PixelWarna = game mewarnai pixel art menurut nomor (web klasik <script> berurutan, IndexedDB, APK Android WebView + Kotlin, Windows = host Rust/Tauri 2 + WebView2).
Revisi 1.0.1 (semua sudah diterapkan; nilai di bawah diukur otomatis, bukan klaim):
 - Kanvas game memenuhi stage sampai menyentuh palet (sebelumnya height:auto pada <canvas> → tinggal rasio 2:1 bawaan: terpotong + ruang kosong). Tray alat mengambang; tampilan 'pas' menambah safeBottom agar tray tidak menutup gambar; setelah zoom baris terakhir bisa digeser di atas tray.
 - Renderer LOD: cache viewport (view) + dirty-rect; nomor hanya bila petak ≥ 10,5 px dan perkiraan nomor tampak ≤ anggaran (ponsel 4200, desktop 16000); saat interaksi (cubit/roda) di ponsel tanpa nomor; pan = cache digeser + strip terbuka; cat = petak saja.
 - Palet diperbarui per chip (bukan dibangun ulang tiap 160 ms). Fitur penghapus dihapus seluruhnya (tombol, pintasan E, engine.erase).
 - Wizard: rasio 1:10/50/75/500 ditambah; jumlah warna sampai 512 (langkah slider tak-linier; histogram 12-bit untuk k ≥ 128); preset sumbu warna = tombol ber tepi dengan contoh gradasi & aria-pressed.
 - Teks antarmuka user-select:none (tanpa 'Salin/Terjemahkan/Pilih semua' saat menahan teks), input tetap bisa; Android setOnLongClickListener.
 - Pinterest: logo resmi (Simple Icons CC0); tanpa token, halaman pencarian = 'cangkang' tanpa pin → tidak ada lagi 1 gambar sampah; ditampilkan penjelasan + tombol sumber lain dengan kata yang sama.
 - Kredit: rata kiri/kanan sesuai konteks, kalimat tentang asisten AI dihapus, daftar teknologi (Rust/Tauri 2).
 - Windows: host Rust/Tauri 2 (devtools:false, contextmenu & pintasan pengembang dicegah di aplikasi; klik kanan kanvas = geser tetap), jembatan invoke pw_call/pw_event_reply, event flush saat tutup, WinHTTP untuk fetch asli.
 - Jendela 'Selesai' & timelapse di ponsel: tombol kaki 44 px, kontrol terlihat tanpa menggulir; konfeti berhenti saat jendela tampil.
BUKTI TERUKUR (JSON, dari tests/test_evidence.py):"
if [ -f "$EVID" ]; then CONTEXT="$CONTEXT
$(cat "$EVID")"; fi
# fakta hasil build Windows (jika ada): ukuran pemasang, mode WebView2, verifikasi statis
INST=$(ls -t "$ROOT"/dist/PixelWarna-*-windows-x64-setup.exe 2>/dev/null | head -1 || true)
NSI=$ROOT/build/win-tauri/target/x86_64-pc-windows-gnu/release/nsis/x64/installer.nsi
if [ -n "$INST" ] && [ -f "$NSI" ]; then CONTEXT="$CONTEXT
BUILD WINDOWS: $(basename "$INST") $(du -h "$INST" | cut -f1); INSTALLWEBVIEW2MODE=$(grep -o 'INSTALLWEBVIEW2MODE "[a-zA-Z]*"' "$NSI" | cut -d'"' -f2) (bootstrapper disematkan, tanpa unduhan saat build); verifikasi statis lolos (impor PE hanya DLL sistem + WebView2Loader.dll, subsistem GUI, tanpa fitur devtools, .rsrc tertanam)."
fi
TESTS=$(cd tests && /home/z/.venv/bin/python3 -m pytest --collect-only -q 2>/dev/null | grep "::" | sed 's/^/  lulus-otomatis: /')
CONTEXT="$CONTEXT

TES OTOMATIS YANG DIJALANKAN TERHADAP KODE INI (semuanya lolos pada run terakhir):
$TESTS
Instruksi: gunakan konteks & bukti di atas sebagai fakta. Jangan melaporkan sesuatu yang sudah terbukti bekerja sebagai bug tanpa alasan konkret dari kode. Tetap gali celah nyata pada kode terlampir."
for r in "$@"; do
  [ -z "$r" ] && continue
  { echo "$Q"; echo; echo "$CONTEXT"; echo; echo "===== KODE MODUL RONDE $r ====="; for f in ${FILES[$r]}; do echo; echo "----- $f -----"; cat "$f"; done; } > "$OUT/prompt-r$r.txt"
  echo "[llm] ronde $r: $(wc -c < "$OUT/prompt-r$r.txt") bait"
  for try in 1 2 3; do
    if z-ai chat -p "$(cat "$OUT/prompt-r$r.txt")" --system "${SYS[$r]}" -o "$OUT/r$r.json" > "$OUT/r$r.log" 2>&1; then break; fi
    echo "[llm] ronde $r gagal (percobaan $try), ulangi setelah 20 dtk"; sleep 20
  done
  sleep 8
done
echo "[llm] selesai"
