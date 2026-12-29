#!/usr/bin/env bash
# PixelWarna — tools/release-github.sh
# Menyelesaikan commit, mendorong kode ke repo publik, lalu membuat/memperbarui Release
# dengan aset build VERSI INI (APK + installer Windows). Token dibaca dari ~/.secrets/gh_token
# (tidak pernah ditulis ke remote/URL tersimpan/commit).  Penulis: zdn_gg
# Pemakaian:  tools/release-github.sh ["pesan commit"]        (TAG=v1.0.1 tools/release-github.sh untuk tag lain)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
OWNER=${GITHUB_OWNER:-lpvontop1}
REPO=${GITHUB_REPO:-pixel-warna}
VERSION=$(node -p "require('$ROOT/windows/package.json').version")
TAG=${TAG:-v$VERSION}
TOKEN_FILE=${GH_TOKEN_FILE:-$HOME/.secrets/gh_token}
[ -f "$TOKEN_FILE" ] || { echo "token tidak ada di $TOKEN_FILE" >&2; exit 1; }
TOKEN=$(tr -d '[:space:]' < "$TOKEN_FILE")
api() { curl -fsSL -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28" "$@"; }
# keluaran yang mungkin memuat URL bertoken disamarkan
redact() { sed -E "s/(ghp_|github_pat_)[A-Za-z0-9_]+/\1***/g; s#x-access-token:[^@]+@#x-access-token:***@#g"; }

# 1) repo publik (buat bila belum ada; jangan pernah tampilkan token)
REPO_JSON=$(api "https://api.github.com/repos/$OWNER/$REPO" 2>/dev/null || true)
if [ -z "$REPO_JSON" ]; then
  echo "[gh] membuat repo publik $OWNER/$REPO"
  api -X POST https://api.github.com/user/repos -d "$(python3 -c 'import json;print(json.dumps({"name":"'$REPO'","description":"PixelWarna — game mewarnai pixel art menurut nomor (Android, Windows 11, web). Dibuat oleh zdn_gg","private":False,"has_releases":True,"has_issues":True}))')" > /dev/null
else
  echo "[gh] repo $OWNER/$REPO sudah ada"
fi

# 2) jaga-jaga: tidak ada rahasia di pohon kerja (token, kunci API, keystore)
if grep -rIl --exclude-dir=.git --exclude-dir=build --exclude-dir=dist --exclude-dir=node_modules --exclude-dir=target \
     -E 'ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}' . ; then
  echo "rahasia terdeteksi di pohon kerja — berhenti" >&2; exit 1
fi
if git ls-files --cached | grep -Eq '\.(jks|keystore|pfx)$|keystore\.properties$'; then
  echo "keystore rilis tidak boleh masuk repo — berhenti" >&2; exit 1
fi
if git ls-files --cached | grep -Eq '^(dist|build)/|node_modules/|^windows/target/'; then
  echo "berkas build/node_modules tidak boleh masuk repo — berhenti" >&2; exit 1
fi

# 3) identitas & commit (email author atas permintaan pemilik repo)
[ -z "$(git rev-parse --git-dir 2>/dev/null)" ] && git init -q -b main
git config user.name "zdn_gg"
git config user.email "lpvontop1@gmail.com"
MSG=${1:-"PixelWarna $VERSION — game mewarnai pixel art menurut nomor (Android, Windows 11, web)

Dibuat oleh zdn_gg."}
git add -A
git commit -q -m "$MSG" -m "Co-Authored-By: Z CLI <noreply@z.ai>" || echo "[gh] tidak ada perubahan untuk dikomit"

# 4) dorong (token hanya di URL sekali-pakai; remote tersimpan selalu bersih)
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO.git"
git push "https://x-access-token:${TOKEN}@github.com/$OWNER/$REPO.git" main 2>&1 | redact

# 5) release (buat bila belum ada) + aset versi ini
NOTES="$ROOT/docs/release-notes-$VERSION.md"
[ -f "$NOTES" ] || NOTES="$ROOT/docs/release-notes.md"
BODY=$( [ -f "$NOTES" ] && cat "$NOTES" || printf 'APK Android (signed, CN=zdn_gg) dan pemasang Windows 11 x64 (per-pengguna, tanpa admin).\n\nDibuat oleh zdn_gg.' )
REL_JSON=$(curl -sSL -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$OWNER/$REPO/releases/tags/$TAG" || true)
REL_ID=$(printf '%s' "$REL_JSON" | python3 -c 'import json,sys
try:
    d = json.load(sys.stdin); print(d.get("id", ""))
except Exception:
    print("")')
if [ -z "$REL_ID" ]; then
  echo "[gh] membuat release $TAG"
  REL_ID=$(api -X POST "https://api.github.com/repos/$OWNER/$REPO/releases" -d "$(python3 -c 'import json,sys; print(json.dumps({"tag_name":sys.argv[1],"name":"PixelWarna "+sys.argv[1],"body":open(sys.argv[2],encoding="utf-8").read(),"draft":False,"prerelease":False}))' "$TAG" "$NOTES")" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
else
  echo "[gh] release $TAG sudah ada — perbarui catatan"
  api -X PATCH "https://api.github.com/repos/$OWNER/$REPO/releases/$REL_ID" -d "$(python3 -c 'import json,sys; print(json.dumps({"name":"PixelWarna "+sys.argv[1],"body":open(sys.argv[2],encoding="utf-8").read(),"draft":False,"prerelease":False,"make_latest":"true"}))' "$TAG" "$NOTES")" > /dev/null
fi
for f in "dist/PixelWarna-$VERSION-android.apk" "dist/PixelWarna-$VERSION-windows-x64-setup.exe"; do
  [ -f "$f" ] || { echo "[gh] lewati (tidak ada): $f"; continue; }
  name=$(basename "$f")
  ASSET_ID=$(api "https://api.github.com/repos/$OWNER/$REPO/releases/$REL_ID/assets" | python3 -c 'import json,sys; a=sys.argv[1]; print(next((x["id"] for x in json.load(sys.stdin) if x["name"]==a),""))' "$name")
  [ -n "$ASSET_ID" ] && api -X DELETE "https://api.github.com/repos/$OWNER/$REPO/releases/assets/$ASSET_ID" > /dev/null || true
  URL=$(api "https://api.github.com/repos/$OWNER/$REPO/releases/$REL_ID" | python3 -c 'import json,sys; print(json.load(sys.stdin)["upload_url"].split("{")[0])')
  echo "[gh] unggah $name ($(du -h "$f" | cut -f1))"
  api -X POST "$URL?name=$name" -H "Content-Type: application/octet-stream" --data-binary "@$f" > /dev/null
done
echo "[gh] selesai: https://github.com/$OWNER/$REPO/releases/tag/$TAG"
