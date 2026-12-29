#!/usr/bin/env bash
# PixelWarna — tools/test-windows-host.sh
# Menguji logika host Kotlin Windows (Host.kt, Json.kt, Pw.kt) di Linux dengan Pw.Api palsu,
# dua kali: (a) JDK penuh, (b) runtime jlink Linux dengan daftar modul yang SAMA dengan payload
# Windows → membuktikan java.base,java.net.http,java.logging,jdk.crypto.ec,cryptoki,unsupported
# cukup untuk JNA, HttpClient HTTPS, dan host.
#
# Penulis: zdn_gg
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TC=${TOOLCHAIN:-$HOME/toolchain}
JDK=$TC/jdk21
BUILD=$ROOT/build/win
GC=$HOME/.gradle/caches/modules-2/files-2.1
STDLIB=$(find "$GC/org.jetbrains.kotlin/kotlin-stdlib/2.1.0" -name "kotlin-stdlib-2.1.0.jar" | head -1)
JNA=$(find "$GC/net.java.dev.jna/jna/5.6.0" -name "jna-5.6.0.jar" | head -1)
ANN=$(find "$GC/org.jetbrains/annotations/13.0" -name "annotations-13.0.jar" | head -1)
KCOMP=$(find "$GC/org.jetbrains.kotlin/kotlin-compiler-embeddable/2.1.0" -name "kotlin-compiler-embeddable-2.1.0.jar" | head -1)
g() { find "$GC/$1" -name "$2" | head -1; }
KCP="$KCOMP:$(g org.jetbrains.kotlin/kotlin-script-runtime/2.1.0 kotlin-script-runtime-2.1.0.jar):$(g org.jetbrains.kotlin/kotlin-reflect/1.6.10 kotlin-reflect-1.6.10.jar):$(g org.jetbrains.intellij.deps/trove4j/1.0.20200330 trove4j-1.0.20200330.jar):$(g org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm/1.6.4 kotlinx-coroutines-core-jvm-1.6.4.jar):$STDLIB:$ANN"
OUT=$BUILD/hosttest; rm -rf "$OUT/classes"; mkdir -p "$OUT/classes"
"$JDK/bin/java" -cp "$KCP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 -jdk-home "$JDK" \
  -cp "$STDLIB:$JNA:$ANN" -d "$OUT/classes" "$ROOT"/tools/hosttest/HostTest.kt "$ROOT"/windows/src/main/kotlin/gg/zdn/pixelwarna/*.kt || { echo "kompilasi uji gagal"; exit 1; }
CP="$OUT/classes:$STDLIB:$JNA:$ANN"
export HOME_TMP=$(mktemp -d); export USERPROFILE=$HOME_TMP; export LOCALAPPDATA=$HOME_TMP
echo "=== (a) JDK penuh"; "$JDK/bin/java" -cp "$CP" gg.zdn.pixelwarna.hosttest.HostTestKt
echo "=== (b) runtime jlink (modul sama dengan payload Windows)"
RT=$BUILD/hosttest/runtime-linux
LIN_JMODS=$(ls -d "$TC"/dl/linjdk/*/jmods 2>/dev/null | head -1)
[ -n "$LIN_JMODS" ] || { echo "jmods JDK Linux tidak ada ($TC/dl/linjdk) — unduh JDK linux versi sama, ekstrak */jmods"; exit 1; }
[ -d "$RT" ] || "$JDK/bin/jlink" --module-path "$LIN_JMODS" --add-modules java.base,java.net.http,java.logging,jdk.crypto.ec,jdk.crypto.cryptoki,jdk.unsupported \
  --strip-debug --no-header-files --no-man-pages --compress zip-6 --output "$RT"
"$RT/bin/java" -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -cp "$CP" gg.zdn.pixelwarna.hosttest.HostTestKt
rm -rf "$HOME_TMP"
