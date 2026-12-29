#!/usr/bin/env bash
# PixelWarna — tools/fetch-toolchain.sh
# Mengunduh seluruh toolchain build ke $TOOLCHAIN tanpa hak root (Linux x64):
# JDK 21, Gradle, Android SDK, Zig, JRE Windows, NSIS, SDK WebView2, windres mingw, jmods JDK Windows.
# Penulis: zdn_gg
set -u
TOOLCHAIN="${TOOLCHAIN:-$HOME/toolchain}"
mkdir -p "$TOOLCHAIN" "$TOOLCHAIN/_dl"
cd "$TOOLCHAIN" || exit 1
log() { echo "[$(date +%H:%M:%S)] $*"; }

dl() { # dl <url> <out>
  log "GET $1"
  curl -fL --retry 3 --retry-delay 3 --connect-timeout 20 -o "$2" "$1" && log "OK $2 ($(du -h "$2" | cut -f1))" || log "FAIL $1"
}

# 1) Temurin JDK 21 (linux x64)
if [ ! -x "$TOOLCHAIN/jdk21/bin/javac" ]; then
  dl "https://api.adoptium.net/v3/binary/latest/21/ga/linux/x64/jdk/hotspot/normal/eclipse?checksum=none" _dl/jdk21.tar.gz
  mkdir -p jdk21 && tar -xzf _dl/jdk21.tar.gz -C jdk21 --strip-components=1 && rm -f _dl/jdk21.tar.gz
fi
log "JDK: $(jdk21/bin/java -version 2>&1 | head -1)"

# 2) Gradle
if [ ! -x "$TOOLCHAIN/gradle-8.11.1/bin/gradle" ]; then
  dl "https://services.gradle.org/distributions/gradle-8.11.1-bin.zip" _dl/gradle.zip
  unzip -q -o _dl/gradle.zip && rm -f _dl/gradle.zip
fi

# 3) Android command line tools (latest listed in repository manifest)
if [ ! -d "$TOOLCHAIN/android-sdk/cmdline-tools/latest" ]; then
  curl -fsSL --retry 3 -o _dl/repo.xml "https://dl.google.com/android/repository/repository2-3.xml" || true
  URL=$(grep -oE 'https://dl.google.com/android/repository/commandlinetools-linux-[0-9]+_latest.zip' _dl/repo.xml | sort -t- -k3 -n | tail -1)
  [ -z "$URL" ] && URL="https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
  dl "$URL" _dl/cmdline.zip
  mkdir -p android-sdk/cmdline-tools && rm -rf android-sdk/cmdline-tools/latest
  unzip -q -o _dl/cmdline.zip -d _dl/cmdline && mv _dl/cmdline/cmdline-tools android-sdk/cmdline-tools/latest && rm -rf _dl/cmdline _dl/cmdline.zip
fi

# 4) Zig (cross compiler -> windows x64 shim)
if [ ! -x "$TOOLCHAIN/zig/zig" ]; then
  dl "https://ziglang.org/download/0.13.0/zig-linux-x86_64-0.13.0.tar.xz" _dl/zig.tar.xz
  tar -xJf _dl/zig.tar.xz && mv zig-linux-x86_64-0.13.0 zig && rm -f _dl/zig.tar.xz
fi

# 5) Windows x64 JRE 21 (bundled into the installer)
if [ ! -f "$TOOLCHAIN/win-jre/bin/javaw.exe" ]; then
  dl "https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jre/hotspot/normal/eclipse" _dl/winjre.zip
  rm -rf win-jre && mkdir -p win-jre && unzip -q -o _dl/winjre.zip -d _dl/wj && mv _dl/wj/jdk-*/* win-jre/ 2>/dev/null || mv _dl/wj/*/ win-jre/ ; rm -rf _dl/wj _dl/winjre.zip
fi

# 6) NSIS (Debian packages, extracted locally)
if [ ! -x "$TOOLCHAIN/nsis/usr/bin/makensis" ]; then
  curl -fsSL -o _dl/nsis.idx "https://deb.debian.org/debian/pool/main/n/nsis/" || true
  NSIS_DEB=$(grep -oE 'nsis_[0-9][^"]*_amd64.deb' _dl/nsis.idx | sort -V | tail -1)
  COMMON_DEB=$(grep -oE 'nsis-common_[0-9][^"]*_all.deb' _dl/nsis.idx | sort -V | tail -1)
  [ -z "$NSIS_DEB" ] && NSIS_DEB="nsis_3.10-3_amd64.deb"
  [ -z "$COMMON_DEB" ] && COMMON_DEB="nsis-common_3.10-3_all.deb"
  dl "https://deb.debian.org/debian/pool/main/n/nsis/$NSIS_DEB" _dl/nsis.deb
  dl "https://deb.debian.org/debian/pool/main/n/nsis/$COMMON_DEB" _dl/nsis-common.deb
  rm -rf nsis && mkdir -p nsis
  for d in _dl/nsis.deb _dl/nsis-common.deb; do dpkg-deb -x "$d" nsis 2>/dev/null || ar x "$d" --output=_dl/x_$$ ; done
  rm -f _dl/nsis.deb _dl/nsis-common.deb
fi

# 7) WebView2 SDK (header + loader dll) from NuGet
if [ ! -f "$TOOLCHAIN/webview2/WebView2.h" ]; then
  VER=$(curl -fsSL "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/index.json" | grep -oE '"1\.0\.[0-9]+\.[0-9]+"' | sort -V | tail -1 | tr -d '"')
  [ -z "$VER" ] && VER="1.0.2903.40"
  dl "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$VER/microsoft.web.webview2.$VER.nupkg" _dl/webview2.nupkg
  rm -rf webview2 && mkdir -p webview2 && unzip -q -o _dl/webview2.nupkg -d webview2 'build/native/*' 'runtimes/win-x64/native/*' && rm -f _dl/webview2.nupkg
fi

# 8) Android SDK pieces (needs JDK)
export JAVA_HOME="$TOOLCHAIN/jdk21"
SDKM="$TOOLCHAIN/android-sdk/cmdline-tools/latest/bin/sdkmanager"
if [ ! -d "$TOOLCHAIN/android-sdk/build-tools/35.0.0" ]; then
  yes | "$SDKM" --sdk_root="$TOOLCHAIN/android-sdk" --licenses >/dev/null 2>&1
  "$SDKM" --sdk_root="$TOOLCHAIN/android-sdk" "platform-tools" "platforms;android-35" "build-tools;35.0.0" </dev/null
fi

# 9) mingw-w64 binutils (windres: ikon + VERSIONINFO untuk DLL/exe Windows) — paket Debian diekstrak lokal
if [ ! -f "$TOOLCHAIN/mingw-binutils/usr/bin/x86_64-w64-mingw32-windres" ]; then
  curl -fsSL -o _dl/mingw-bfd.deb "https://deb.debian.org/debian/pool/main/b/binutils-mingw-w64/binutils-mingw-w64-x86-64_2.44-3+12+b1_amd64.deb" \
    || curl -fsSL -o _dl/mingw-bfd.deb "$(curl -fsSL https://deb.debian.org/debian/pool/main/b/binutils-mingw-w64/ | grep -oE 'binutils-mingw-w64-x86-64_[^"]*_amd64.deb' | sort -V | tail -1 | sed 's#^#https://deb.debian.org/debian/pool/main/b/binutils-mingw-w64/#')"
  rm -rf mingw-binutils && mkdir -p mingw-binutils && dpkg-deb -x _dl/mingw-bfd.deb mingw-binutils && rm -f _dl/mingw-bfd.deb
fi

# 10) jmods JDK Windows 21 (untuk jlink lintas-platform → runtime Java ringan di installer)
if ! ls -d "$TOOLCHAIN"/dl/winjdk/*/jmods >/dev/null 2>&1; then
  V=$(grep JAVA_RUNTIME_VERSION= win-jre/release | cut -d'"' -f2 | sed 's/-LTS//')
  dl "https://api.adoptium.net/v3/binary/version/jdk-$V/windows/x64/jdk/hotspot/normal/eclipse" _dl/winjdk.zip
  mkdir -p dl/winjdk && unzip -q -o _dl/winjdk.zip '*/jmods/*' '*/release' -d dl/winjdk && rm -f _dl/winjdk.zip
fi

# 11) Bootstrapper WebView2 resmi (dibundel di installer; ~2 MB)
if [ ! -f "$TOOLCHAIN/dl/redist/MicrosoftEdgeWebview2Setup.exe" ]; then
  mkdir -p dl/redist && dl "https://go.microsoft.com/fwlink/p/?LinkId=2124703" dl/redist/MicrosoftEdgeWebview2Setup.exe
fi

log "ALL DONE"
ls -la "$TOOLCHAIN"
