#!/usr/bin/env bash
# PixelWarna — tools/llm-review.sh
# Sesi tanya jawab QA dengan model LLM (z-ai CLI): 7 pertanyaan audit yang sama, 5 ronde,
# tiap ronde menyasar modul berbeda dengan kode sumber lengkap dilampirkan.
# Hasil: /tmp/llm/r<ronde>.json   Penulis: zdn_gg
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
OUT=${1:-/tmp/llm}; mkdir -p "$OUT"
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
  [3]="www/js/screens/game.js www/js/screens/wizard.js www/js/screens/gallery.js www/js/screens/settings.js www/js/screens/menu.js www/js/ui.js www/js/app.js"
  [4]="www/js/bridge.js www/js/providers.js www/js/samples.js www/js/theme.js"
  [5]="android/app/src/main/java/gg/zdn/pixelwarna/MainActivity.kt android/app/src/main/java/gg/zdn/pixelwarna/Host.kt windows/src/main/kotlin/gg/zdn/pixelwarna/Host.kt windows/src/main/kotlin/gg/zdn/pixelwarna/Main.kt windows/native/launcher.c windows/native/pwwebview2.cpp windows/installer.nsi"
)
declare -A SYS
for r in 1 2 3 4 5; do SYS[$r]="Kamu insinyur QA perangkat lunak senior (web, Android, Windows) yang ketat dan berbasis bukti. Ronde $r/5: audit modul $(echo "${FILES[$r]}" | tr '\n' ' ')."; done
for r in "$@"; do
  [ -z "$r" ] && continue
  { echo "$Q"; echo; echo "===== KODE MODUL RONDE $r ====="; for f in ${FILES[$r]}; do echo; echo "----- $f -----"; cat "$f"; done; } > "$OUT/prompt-r$r.txt"
  echo "[llm] ronde $r: $(wc -c < "$OUT/prompt-r$r.txt") bait"
  for try in 1 2 3; do
    if z-ai chat -p "$(cat "$OUT/prompt-r$r.txt")" --system "${SYS[$r]}" -o "$OUT/r$r.json" > "$OUT/r$r.log" 2>&1; then break; fi
    echo "[llm] ronde $r gagal (percobaan $try), ulangi setelah 20 dtk"; sleep 20
  done
  sleep 8
done
echo "[llm] selesai"
