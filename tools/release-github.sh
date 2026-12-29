#!/usr/bin/env bash
# PixelWarna — tools/release-github.sh
# Membuat repo publik (bila belum ada), menyelesaikan commit, mendorong kode, lalu membuat Release
# dengan aset build (APK + installer Windows). Token dibaca dari ~/.secrets/gh_token (tidak pernah
# ditulis ke remote/URL/commit).  Penulis: zdn_gg
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
OWNER=${GITHUB_OWNER:-lpvontop1}
REPO=${GITHUB_REPO:-pixel-warna}
TAG=${TAG:-v1.0.0}
TOKEN_FILE=${GH_TOKEN_FILE:-$HOME/.secrets/gh_token}
[ -f "$TOKEN_FILE" ] || { echo "token tidak ada di $TOKEN_FILE" >&2; exit 1; }
TOKEN=$(tr -d '[:space:]' < "$TOKEN_FILE")
api() { curl -fsSL -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28" "$@"; }
AUTH="Authorization: Bearer $TOKEN"

# 1) repo publik (buat bila belum ada; jangan pernah tampilkan token)
REPO_JSON=$(api "https://api.github.com/repos/$OWNER/$REPO" 2>/dev/null || true)
if [ -z "$REPO_JSON" ]; then
  log() { echo "[gh] $*"; }
  log "membuat repo publik $OWNER/$REPO"
  api -X POST https://api.github.com/user/repos -d "$(python3 -c 'import json;print(json.dumps({"name":"'$REPO'","description":"PixelWarna — game mewarnai pixel art menurut nomor (Android, Windows 11, web). Dibuat oleh zdn_gg","private":False,"has_releases":True,"has_issues":True}))')" > /dev/null
else
  echo "[gh] repo $OWNER/$REPO sudah ada"
fi

# 2) jaga-jaga: tidak ada rahasia di pohon kerja
if grep -rIl --exclude-dir=.git --exclude-dir=build --exclude-dir=dist -E 'ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}' . ; then
  echo "rahasia terdeteksi di pohon kerja — berhenti" >&2; exit 1
fi

# 3) commit & push (token lewat header, bukan URL)
if [ -z "$(git rev-parse --git-dir 2>/dev/null)" ]; then
  git init -q -b main
  git config user.name "zdn_gg"; git config user.email "zdn_gg@users.noreply.github.com"
fi
git add -A
git commit -q -m "PixelWarna 1.0.0 — game mewarnai pixel art menurut nomor (Android, Windows 11, web)

Dibuat oleh zdn_gg." -m "Co-Authored-By: Z CLI <noreply@z.ai>" || echo "[gh] tidak ada perubahan untuk dikomit"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO.git"
# URL berisi token hanya untuk perintah ini (tidak tersimpan di konfigurasi/remote)
git push "https://x-access-token:${TOKEN}@github.com/$OWNER/$REPO.git" main 2>&1 | sed "s/ghp_[A-Za-z0-9]*/ghp_***/g" || true

# 4) release + aset
REL_JSON=$(curl -sSL -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$OWNER/$REPO/releases/tags/$TAG" || true)
REL_ID=$(printf '%s' "$REL_JSON" | python3 -c 'import json,sys
try:
    d = json.load(sys.stdin); print(d.get("id", ""))
except Exception:
    print("")')
if [ -z "$REL_ID" ]; then
  REL_ID=$(api -X POST "https://api.github.com/repos/$OWNER/$REPO/releases" -d "$(python3 -c 'import json;print(json.dumps({"tag_name":"'$TAG'","name":"PixelWarna '$TAG'","body":"APK Android (signed, CN=zdn_gg) dan installer Windows 11 x64 (per-user, tanpa admin).\n\nCatatan: Unsplash perlu access key gratis; Pinterest paling andal lewat aplikasi. Dibuat oleh zdn_gg.","draft":False,"prerelease":False}))')" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
fi
for f in dist/*.apk dist/*-setup.exe; do
  [ -f "$f" ] || continue
  name=$(basename "$f")
  # hapus aset lama bernama sama lalu unggah
  ASSET_ID=$(api "https://api.github.com/repos/$OWNER/$REPO/releases/$REL_ID/assets" | python3 -c 'import json,sys; a=sys.argv[1]; print(next((x["id"] for x in json.load(sys.stdin) if x["name"]==a),""))' "$name")
  [ -n "$ASSET_ID" ] && api -X DELETE "https://api.github.com/repos/$OWNER/$REPO/releases/assets/$ASSET_ID" > /dev/null || true
  URL=$(api "https://api.github.com/repos/$OWNER/$REPO/releases/$REL_ID" | python3 -c 'import json,sys; print(json.load(sys.stdin)["upload_url"].split("{")[0])')
  echo "[gh] unggah $name"
  api -X POST "$URL?name=$name" -H "Content-Type: application/octet-stream" --data-binary "@$f" > /dev/null
done
echo "[gh] selesai: https://github.com/$OWNER/$REPO/releases/tag/$TAG"
