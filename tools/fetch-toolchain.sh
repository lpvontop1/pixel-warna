#!/usr/bin/env bash
# PixelWarna — tools/fetch-toolchain.sh
# Mengunduh seluruh toolchain build ke $TOOLCHAIN tanpa hak root (Linux x64):
# JDK 21, Gradle, Android SDK (APK), Rust + target Windows GNU + mingw-w64 + NSIS (Tauri untuk Windows).
# NSIS & WebView2 bootstrapper diunduh otomatis oleh Tauri saat bundling.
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

# 8) Android SDK pieces (needs JDK)
export JAVA_HOME="$TOOLCHAIN/jdk21"
SDKM="$TOOLCHAIN/android-sdk/cmdline-tools/latest/bin/sdkmanager"
if [ ! -d "$TOOLCHAIN/android-sdk/build-tools/35.0.0" ]; then
  yes | "$SDKM" --sdk_root="$TOOLCHAIN/android-sdk" --licenses >/dev/null 2>&1
  "$SDKM" --sdk_root="$TOOLCHAIN/android-sdk" "platform-tools" "platforms;android-35" "build-tools;35.0.0" </dev/null
fi

# 9) Rust (Tauri) + target Windows GNU
if [ ! -x "$HOME/.cargo/bin/cargo" ]; then
  dl "https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init" _dl/rustup-init
  chmod +x _dl/rustup-init && _dl/rustup-init -y --profile minimal --default-toolchain stable --no-modify-path >/dev/null 2>&1 && rm -f _dl/rustup-init
fi
export PATH="$HOME/.cargo/bin:$PATH"
rustup target add x86_64-pc-windows-gnu >/dev/null 2>&1 || true
log "Rust: $(cargo --version 2>/dev/null)"

# 10) mingw-w64 (linker + windres untuk target x86_64-pc-windows-gnu) — paket Debian diekstrak lokal
if [ ! -x "$TOOLCHAIN/mingw/usr/bin/x86_64-w64-mingw32-gcc" ]; then
  deb() { # deb <pool-rel> <paket>
    local idx pkg url
    idx=$(curl -fsSL "https://deb.debian.org/debian/pool/main/$1/" || true)
    pkg=$(echo "$idx" | grep -oE "$2"'_[0-9][^"]*_(amd64|all)\.deb' | sort -u | sort -V | tail -1)
    [ -z "$pkg" ] && { log "FAIL paket $2"; return 1; }
    dl "https://deb.debian.org/debian/pool/main/$1/$pkg" "_dl/$pkg" && dpkg-deb -x "_dl/$pkg" mingw && rm -f "_dl/$pkg"
  }
  mkdir -p mingw
  deb "b/binutils-mingw-w64" "binutils-mingw-w64-x86-64" || true
  deb "b/binutils-mingw-w64" "binutils-mingw-w64-common" || true
  deb "m/mingw-w64" "mingw-w64-common" || true
  deb "m/mingw-w64" "mingw-w64-x86-64-dev" || true
  deb "g/gcc-mingw-w64" "gcc-mingw-w64-base" || true
  deb "g/gcc-mingw-w64" "gcc-mingw-w64-x86-64-win32" || true
fi
export PATH="$TOOLCHAIN/mingw/usr/bin:$PATH"
log "mingw: $(x86_64-w64-mingw32-gcc --version 2>/dev/null | head -1) | windres: $(x86_64-w64-mingw32-windres --version 2>/dev/null | head -1) | dlltool: $(command -v x86_64-w64-mingw32-dlltool >/dev/null && echo ada || echo TIDAK ADA)"

# 11) NSIS 3 (kompilasi pemasang Windows dari Linux; paket Debian diekstrak lokal) — CLI Tauri tidak
#     mengunduh NSIS di host Linux: arahkan NSIS_PATH & NSISDIR (lihat tools/build-windows.sh)
if [ ! -x "$TOOLCHAIN/nsis/usr/bin/makensis" ]; then
  debns() { # debns <paket>
    local idx pkg
    idx=$(curl -fsSL "https://deb.debian.org/debian/pool/main/n/nsis/" || true)
    pkg=$(echo "$idx" | grep -oE "$1"'_[0-9][^"]*_(amd64|all)\.deb' | sort -u | sort -V | tail -1)
    [ -z "$pkg" ] && { log "FAIL paket $1"; return 1; }
    dl "https://deb.debian.org/debian/pool/main/n/nsis/$pkg" "_dl/$pkg" && dpkg-deb -x "_dl/$pkg" nsis && rm -f "_dl/$pkg"
  }
  mkdir -p nsis
  debns "nsis" || true
  debns "nsis-common" || true
fi
log "NSIS: $(NSISDIR="$TOOLCHAIN/nsis/usr/share/nsis" "$TOOLCHAIN/nsis/usr/bin/makensis" -VERSION 2>/dev/null || echo TIDAK ADA) | bahasa Indonesia: $(ls "$TOOLCHAIN/nsis/usr/share/nsis/Contrib/Language files/" 2>/dev/null | grep -ci indonesian)"

log "ALL DONE"
ls -la "$TOOLCHAIN"
