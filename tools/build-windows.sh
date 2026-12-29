#!/usr/bin/env bash
# PixelWarna — tools/build-windows.sh
# Membangun pemasang Windows 11 (x64) dari nol:
#   1) pwwebview2.dll  — shim C WebView2 (zig c++, target x86_64-windows-gnu) + ikon/versi
#   2) host Kotlin/JVM  — dikompilasi dengan kotlin-compiler-embeddable (cache Gradle / mirror Maven)
#   3) runtime Java     — jlink ringan dari jmods JDK Windows (java.base, java.net.http, …)
#   4) PixelWarna.exe   — peluncur C (JNI_CreateJavaVM, subsistem GUI) + ikon
#   5) payload/ → NSIS per-user (tools: NSIS 3, windres mingw)
# Hasil: dist/PixelWarna-<versi>-windows-x64-setup.exe
#
# Penulis: zdn_gg
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)                 # game/
TC=${TOOLCHAIN:-$HOME/toolchain}
ZIG=$TC/zig/zig
JDK=$TC/jdk21
NSIS_BIN=$TC/nsis/usr/bin/makensis
WINDRES=$TC/mingw-binutils/usr/bin/x86_64-w64-mingw32-windres
WV2INC=$TC/webview2/build/native/include
WV2LOADER=$TC/webview2/build/native/x64/WebView2Loader.dll
MAVEN=${MAVEN_MIRROR:-https://maven-central.storage-download.googleapis.com/maven2}
VERSION=1.0.0
KOTLIN_VER=2.1.0
JNA_VER=5.6.0
BUILD=$ROOT/build/win
PAYLOAD=$BUILD/payload
NATIVE=$BUILD/native
DIST=$ROOT/dist
GC=$HOME/.gradle/caches/modules-2/files-2.1

log() { printf '\n\033[1;33m[build-windows]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[build-windows] gagal:\033[0m %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "perintah tidak ditemukan: $1"; }
need curl; need unzip; need python3; need rsync
[ -x "$JDK/bin/jar" ] || die "jar tidak ada di $JDK/bin"
[ -x "$ZIG" ] || die "zig tidak ada di $ZIG (jalankan scripts/fetch-toolchain.sh)"
[ -x "$JDK/bin/jlink" ] || die "JDK tidak ada di $JDK"
[ -x "$NSIS_BIN" ] || die "makensis tidak ada di $NSIS_BIN"
[ -f "$WINDRES" ] || die "windres tidak ada di $WINDRES"
[ -f "$WV2INC/WebView2.h" ] || die "WebView2.h tidak ada di $WV2INC"
[ -f "$WV2LOADER" ] || die "WebView2Loader.dll tidak ada di $WV2LOADER"
WIN_JMODS=$(ls -d "$TC"/dl/winjdk/*/jmods 2>/dev/null | head -1)
[ -n "$WIN_JMODS" ] || die "jmods JDK Windows tidak ada ($TC/dl/winjdk/*/jmods)"

# jar dari cache Gradle, atau unduh dari mirror Maven
gjar() { # gjar <path-relatif-gabungan/<group>/<artifact>/<version>> <nama-berkas>
  local rel=$1 file=$2
  local hit; hit=$(find "$GC/$rel" -name "$file" 2>/dev/null | head -1)
  if [ -n "$hit" ]; then echo "$hit"; return; fi
  local group=${rel%/*/*} artifact=${rel#*/}; artifact=${artifact%/*} ver=${rel##*/}
  local path=${group//.//}/$artifact/$ver/$file
  local out=$BUILD/deps/$file; mkdir -p "$BUILD/deps"
  log "unduh $path"
  curl -fsSL --retry 4 -o "$out" "$MAVEN/$path" || die "gagal mengunduh $file"
  echo "$out"
}

log "1/6 shim WebView2 (pwwebview2.dll)"
mkdir -p "$NATIVE" "$BUILD/deps"
cd "$ROOT/windows/native"
MWINC=$TC/zig/lib/libc/include/any-windows-any
"$WINDRES" --target pe-x86-64 -I"$MWINC" -I. --define _WIN32 --define _WIN64 --define __WIN32__ --define __WIN64__ --define __x86_64__ --define __MSVCRT__ \
  -O coff app.rc -o "$NATIVE/app-res.o"
"$ZIG" c++ -target x86_64-windows-gnu -O2 -shared -static -o "$NATIVE/pwwebview2.dll" pwwebview2.cpp "$NATIVE/app-res.o" \
  -I. -I"$WV2INC" -lole32 -loleaut32 -luser32 -lgdi32 -lshell32 -lshlwapi -lcomdlg32 -lwindowscodecs -luuid 2> "$BUILD/shim.log" || { tail -30 "$BUILD/shim.log"; die "kompilasi shim gagal"; }
grep -E "error:" "$BUILD/shim.log" | head -5 || true
cp "$NATIVE/pwwebview2.dll" "$ROOT/windows/native/pwwebview2.dll"   # simpan hasil untuk inspeksi/README
cp "$WV2LOADER" "$NATIVE/WebView2Loader.dll"

log "2/6 host Kotlin/JVM"
STDLIB=$(gjar org.jetbrains.kotlin/kotlin-stdlib/$KOTLIN_VER kotlin-stdlib-$KOTLIN_VER.jar)
JNA=$(gjar net.java.dev.jna/jna/$JNA_VER jna-$JNA_VER.jar)
ANN=$(gjar org.jetbrains/annotations/13.0 annotations-13.0.jar)
KCOMP=$(gjar org.jetbrains.kotlin/kotlin-compiler-embeddable/$KOTLIN_VER kotlin-compiler-embeddable-$KOTLIN_VER.jar)
KSCRIPT=$(gjar org.jetbrains.kotlin/kotlin-script-runtime/$KOTLIN_VER kotlin-script-runtime-$KOTLIN_VER.jar)
KREFLECT=$(gjar org.jetbrains.kotlin/kotlin-reflect/1.6.10 kotlin-reflect-1.6.10.jar)
TROVE=$(gjar org.jetbrains.intellij.deps/trove4j/1.0.20200330 trove4j-1.0.20200330.jar)
COR=$(gjar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm/1.6.4 kotlinx-coroutines-core-jvm-1.6.4.jar)
rm -rf "$BUILD/classes" "$BUILD/kotlin.log"; mkdir -p "$BUILD/classes"
KCP="$KCOMP:$KSCRIPT:$KREFLECT:$TROVE:$COR:$STDLIB:$ANN"
"$JDK/bin/java" -cp "$KCP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -no-stdlib -no-reflect -jvm-target 17 -jdk-home "$JDK" -Werror \
  -cp "$STDLIB:$JNA:$ANN" -d "$BUILD/classes" "$ROOT"/windows/src/main/kotlin/gg/zdn/pixelwarna/*.kt 2> "$BUILD/kotlin.log" \
  || { tail -40 "$BUILD/kotlin.log"; die "kompilasi Kotlin gagal"; }
[ -s "$BUILD/kotlin.log" ] && { echo "--- catatan compiler:"; head -20 "$BUILD/kotlin.log"; }
mkdir -p "$BUILD/app"
rm -f "$BUILD/app/PixelWarna.jar"
"$JDK/bin/jar" cfe "$BUILD/app/PixelWarna.jar" gg.zdn.pixelwarna.MainKt -C "$BUILD/classes" . || die "jar gagal"

log "3/6 runtime Java (jlink, $WIN_JMODS)"
rm -rf "$BUILD/runtime"
"$JDK/bin/jlink" --module-path "$WIN_JMODS" \
  --add-modules java.base,java.net.http,java.logging,jdk.crypto.ec,jdk.crypto.cryptoki,jdk.unsupported \
  --strip-debug --no-header-files --no-man-pages --compress zip-6 --output "$BUILD/runtime" 2> "$BUILD/jlink.log" \
  || { tail -5 "$BUILD/jlink.log"; "$JDK/bin/jlink" --module-path "$WIN_JMODS" --add-modules java.base,java.net.http,java.logging,jdk.crypto.ec,jdk.crypto.cryptoki,jdk.unsupported --strip-debug --no-header-files --no-man-pages --compress 2 --output "$BUILD/runtime" || die "jlink gagal"; }
rm -f "$BUILD/runtime/bin/java.exe" "$BUILD/runtime/bin/javaw.exe" "$BUILD/runtime/bin/jcmd.exe" "$BUILD/runtime/bin/jlink.exe" 2>/dev/null || true
du -sh "$BUILD/runtime"

log "4/6 peluncur PixelWarna.exe"
cd "$ROOT/windows/native"
"$ZIG" cc -target x86_64-windows-gnu -O2 -static -mwindows -o "$NATIVE/PixelWarna.exe" launcher.c "$NATIVE/app-res.o" \
  -I. -I"$JDK/include" -lole32 -luser32 -lshlwapi -ladvapi32 2> "$BUILD/launcher.log" || { tail -30 "$BUILD/launcher.log"; die "kompilasi peluncur gagal"; }
cp "$NATIVE/PixelWarna.exe" "$ROOT/windows/native/PixelWarna.exe"
# Zig tidak meneruskan -mwindows → pastikan subsistem GUI (2) dan stack 8 MB untuk thread utama JVM
python3 - "$NATIVE/PixelWarna.exe" "$NATIVE/pwwebview2.dll" <<'PY'
import struct, sys
exe = sys.argv[1]
d = bytearray(open(exe, 'rb').read())
pe = struct.unpack_from('<I', d, 0x3c)[0]; opt = pe + 24
assert struct.unpack_from('<H', d, opt)[0] == 0x20b, 'PE32+ diharapkan'
struct.pack_into('<H', d, opt + 68, 2)          # IMAGE_SUBSYSTEM_WINDOWS_GUI (tanpa jendela konsol)
struct.pack_into('<Q', d, opt + 72, 8 << 20)   # stack reserve 8 MB
struct.pack_into('<Q', d, opt + 80, 64 << 10)   # stack commit 64 KB
open(exe, 'wb').write(d)
for p in sys.argv[1:]:
    d = open(p, 'rb').read()
    pe = struct.unpack_from('<I', d, 0x3c)[0]
    machine, = struct.unpack_from('<H', d, pe + 4)
    opt = pe + 24
    magic, = struct.unpack_from('<H', d, opt)
    sub, = struct.unpack_from('<H', d, opt + 68)
    stack, = struct.unpack_from('<Q', d, opt + 72)
    chars, = struct.unpack_from('<H', d, opt + 70)
    kind = 'DLL' if chars & 0x2000 else ('GUI' if sub == 2 else 'konsol' if sub == 3 else '?')
    print(f'  {p.split("/")[-1]}: machine=0x{machine:x} PE{32 if magic == 0x10b else 32}+ {kind} stack={stack // 1024 // 1024}MB size={len(d) // 1024}KB')
PY

log "5/6 payload"
rm -rf "$PAYLOAD"; mkdir -p "$PAYLOAD/app" "$PAYLOAD/lib" "$PAYLOAD/redist"
cp "$NATIVE/PixelWarna.exe" "$NATIVE/pwwebview2.dll" "$NATIVE/WebView2Loader.dll" "$PAYLOAD/"
cp "$BUILD/app/PixelWarna.jar" "$PAYLOAD/app/"
cp "$STDLIB" "$PAYLOAD/lib/kotlin-stdlib.jar"
cp "$JNA" "$PAYLOAD/lib/jna.jar"
cp "$ANN" "$PAYLOAD/lib/annotations.jar"
cp -r "$BUILD/runtime" "$PAYLOAD/runtime"
mkdir -p "$PAYLOAD/www"
# hanya aset yang dipakai browser (tanpa sumber/tes); sinkron dan hapus yang usang
rsync -a --delete --exclude '.git*' "$ROOT/www/" "$PAYLOAD/www/"
cp "$PAYLOAD/www/assets/logo.svg" "$PAYLOAD/" 2>/dev/null || true
[ -f "$TC/dl/redist/MicrosoftEdgeWebview2Setup.exe" ] && cp "$TC/dl/redist/MicrosoftEdgeWebview2Setup.exe" "$PAYLOAD/redist/" \
  || log "bootstrapper WebView2 tidak ada di cache — pemasang akan melewati langkah WebView2"
du -sh "$PAYLOAD" | cut -f1 | xargs -I{} echo "  payload: {}"

log "6/6 NSIS"
cp "$ROOT/windows/native/app.ico" "$ROOT/windows/native/license-notice.txt" "$NATIVE/" 2>/dev/null || die "app.ico / license-notice.txt tidak ada"
cd "$BUILD"   # path relatif di installer.nsi: native\..., payload\..., ..\..\dist\
NSISDIR="$TC/nsis/usr/share/nsis" "$NSIS_BIN" -V2 -NOCD "$ROOT/windows/installer.nsi" || die "NSIS gagal"
mkdir -p "$DIST"
OUT="$DIST/PixelWarna-$VERSION-windows-x64-setup.exe"
[ -f "$OUT" ] || die "pemasang tidak ditemukan di $OUT"
ls -la "$DIST"
log "selesai: $OUT"
