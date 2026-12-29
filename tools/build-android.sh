#!/usr/bin/env bash
# Build APK rilis PixelWarna (signed). Butuh: JDK 17+, Android SDK (android-35, build-tools 35), Gradle 8.11+.
# Pakai toolchain lokal ~/toolchain bila ada (lihat scripts/fetch-toolchain.sh di ruang kerja).
set -euo pipefail
cd "$(dirname "$0")/../android"
export JAVA_HOME="${JAVA_HOME:-$HOME/toolchain/jdk21}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/toolchain/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
[ -x "$JAVA_HOME/bin/java" ] || { echo "JAVA_HOME tidak valid: $JAVA_HOME"; exit 1; }
GRADLE="${GRADLE:-$HOME/toolchain/gradle-8.11.1/bin/gradle}"
if [ ! -x "$GRADLE" ]; then
  [ -x ./gradlew ] || { echo "Gradle tidak ditemukan. Set GRADLE=... atau jalankan 'gradle wrapper'."; exit 1; }
  GRADLE=./gradlew
fi
"$GRADLE" --version | grep -E "^Gradle" || true
"$GRADLE" wrapper --gradle-version 8.11.1 --distribution-type bin -q 2>/dev/null || true
"$GRADLE" --stop >/dev/null 2>&1 || true
"$GRADLE" assembleRelease --no-daemon --console=plain
OUT=app/build/outputs/apk/release
ls -la "$OUT"
APK="$OUT/PixelWarna-release.apk"
[ -f "$APK" ] || APK=$(ls "$OUT"/*.apk | head -1)
echo "== Verifikasi tanda tangan =="
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --print-certs "$APK"
echo "== Info APK =="
"$ANDROID_HOME/build-tools/35.0.0/aapt2" dump badging "$APK" | grep -E "package:|sdkVersion|targetSdkVersion|application-label|launchable-activity" || true
mkdir -p ../dist
cp "$APK" "../dist/PixelWarna-$(grep -oE 'versionName=.[0-9.]+' <<< "$("$ANDROID_HOME/build-tools/35.0.0/aapt2" dump badging "$APK")" | cut -d= -f2 | tr -d "'")-android.apk" 2>/dev/null || cp "$APK" ../dist/PixelWarna-android.apk
ls -la ../dist
