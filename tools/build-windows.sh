#!/usr/bin/env bash
# PixelWarna — tools/build-windows.sh
# Membangun pemasang Windows 11 (x64) dari Linux dengan tautan silang (cross-compile):
#   host Tauri 2 (Rust) + Microsoft Edge WebView2; antarmuka www/ disematkan ke exe;
#   pemasang NSIS per-pengguna (bahasa Indonesia/Inggris, memasang WebView2 bila belum ada).
# Perlu (lihat tools/fetch-toolchain.sh): Rust + target x86_64-pc-windows-gnu, mingw-w64
# (gcc, windres, dlltool), NSIS 3 (paket Debian), Node.js (CLI Tauri @tauri-apps/cli),
# koneksi internet (plugin nsis-tauri-utils & bootstrapper WebView2 diunduh sekali oleh CLI Tauri).
# Hasil: dist/PixelWarna-<versi>-windows-x64-setup.exe
#
# Penulis: zdn_gg
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)                 # game/
TC=${TOOLCHAIN:-$HOME/toolchain}
export PATH="$HOME/.cargo/bin:$TC/mingw/bin:$PATH"
VERSION=$(node -p "require('$ROOT/windows/package.json').version")
DIST=$ROOT/dist
BUILD=$ROOT/build/win-tauri
export CARGO_TARGET_DIR=$BUILD/target
export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-2}
# NSIS untuk host Linux: CLI Tauri hanya mengunduhnya di Windows (lihat tools/fetch-toolchain.sh langkah 11)
[ -d "$TC/nsis/usr/bin" ] && export NSIS_PATH="$TC/nsis/usr/bin" NSISDIR="$TC/nsis/usr/share/nsis"

log() { printf '\n\033[1;33m[build-windows]\033[0m %s\n' "$*"; }
die() { printf '\033[1;33m[build-windows]\033[0m \033[1;31mgagal:\033[0m %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "perintah tidak ditemukan: $1 (jalankan tools/fetch-toolchain.sh)"; }
need cargo; need rustc; need node; need npm
need x86_64-w64-mingw32-gcc; need x86_64-w64-mingw32-windres; need x86_64-w64-mingw32-dlltool
[ -x "$TC/nsis/usr/bin/makensis" ] || die "makensis tidak ada di $TC/nsis (tools/fetch-toolchain.sh langkah 11)"
[ -f "$ROOT/www/index.html" ] || die "www/index.html tidak ada"
rustup target list --installed | grep -q x86_64-pc-windows-gnu || die "target Rust x86_64-pc-windows-gnu belum terpasang (rustup target add x86_64-pc-windows-gnu)"
mkdir -p "$BUILD" "$DIST"

# versi disamakan antara package.json (CLI) dan tauri.conf.json / Cargo.toml
CONF_VERSION=$(node -p "require('$ROOT/windows/tauri.conf.json').version")
[ "$CONF_VERSION" = "$VERSION" ] || die "versi tauri.conf.json ($CONF_VERSION) ≠ package.json ($VERSION)"
grep -q "^version = \"$VERSION\"" "$ROOT/windows/Cargo.toml" || die "versi Cargo.toml bukan $VERSION"

cd "$ROOT/windows"
if [ ! -x node_modules/.bin/tauri ]; then
  log "pasang CLI Tauri (npm, binari resmi)"
  npm install --no-audit --no-fund
fi

log "tauri build --target x86_64-pc-windows-gnu (host Rust + aset www/ disematkan)"
./node_modules/.bin/tauri build --target x86_64-pc-windows-gnu --bundles nsis 2>&1 | tee "$BUILD/tauri-build.log"
grep -Eq "^error" "$BUILD/tauri-build.log" && die "lihat $BUILD/tauri-build.log" || true

BUNDLE="$CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/bundle/nsis"
SETUP=$(ls -t "$BUNDLE"/*-setup.exe 2>/dev/null | head -1 || true)
[ -n "$SETUP" ] || die "pemasang NSIS tidak ditemukan di $BUNDLE"
EXE="$CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/pixelwarna.exe"
[ -f "$EXE" ] || die "pixelwarna.exe tidak ditemukan"

log "verifikasi statis"
# 1) hanya bergantung pada DLL sistem Windows + WebView2Loader.dll (tanpa runtime mingw)
PE="$BUILD/exe-pe.txt"; x86_64-w64-mingw32-objdump -p "$EXE" > "$PE"   # satu kali baca (grep -q + pipefail memotong keluaran)
grep "DLL Name" "$PE" | sort -u | tee "$BUILD/exe-imports.txt" | tr '\n' ' '; echo
if grep -Ei "libgcc|libstdc|winpthread|libmingw" "$BUILD/exe-imports.txt"; then die "exe masih bergantung pada DLL runtime mingw"; fi
# 2) subsistem GUI (tanpa jendela konsol)
grep -q "Subsystem.*Windows GUI" "$PE" || die "exe bukan subsistem GUI"
# 3) alat pengembang dimatikan: fitur devtools tidak aktif & konfigurasi menonaktifkannya
! grep -q "^devtools" "$ROOT/windows/Cargo.toml" || die "fitur devtools tidak boleh aktif"
grep -q '"devtools": false' "$ROOT/windows/tauri.conf.json" || die "devtools harus false di tauri.conf.json"
# 4) ikon sumber daya (ikon, versi, aset) tertanam di exe
grep -q "\.rsrc" "$PE" || die "sumber daya (ikon/versi) tidak tertanam"

OUT="$DIST/PixelWarna-$VERSION-windows-x64-setup.exe"
cp "$SETUP" "$OUT"
cp "$EXE" "$BUILD/pixelwarna.exe"
log "selesai: ${OUT#$ROOT/} ($(du -h "$OUT" | cut -f1)) · exe $(du -h "$EXE" | cut -f1)"
echo "Catatan: pemasang memasang WebView2 Runtime (bootstrapper) bila belum ada di komputer tujuan."
