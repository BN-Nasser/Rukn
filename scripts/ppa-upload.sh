#!/bin/bash
# Upload Rukn to the Launchpad PPA (ppa:bn-nasser/apps).
#
# Fill in the GPG key id below (the PPA name is ppa:bn-nasser/apps,
# confirmed by MOHAMED 2026-11-28):
#   PPA_USER  - Launchpad username (bn-nasser)
#   PPA_NAME  - the PPA name (apps — the part after the slash in ppa:bn-nasser/apps)
#   GPG_KEYID - your GPG key id (the key activated on Launchpad)
#
# Run from the repo root, after a local Linux build:
#   npm ci && npm run build && npx electron-builder --linux deb --publish never
#
# What it does:
#   1. Assembles a source tree (linux-unpacked + resources + debian/)
#   2. Reuses the existing .orig tarball if one is around (see below —
#      Launchpad rejects a re-upload whose .orig differs), otherwise
#      builds it once and saves a copy to $HOME for future uploads
#   3. Builds the source package with debuild -S
#   4. Uploads it to the PPA with dput (signed with your GPG key)
# Launchpad then builds the .deb for each Ubuntu series in the PPA.
set -euo pipefail

PPA_USER="bn-nasser"
PPA_NAME="apps"
GPG_KEYID="D2441961B21F22BE"
VERSION="$(node -p "require('./package.json').version")"
DIST="noble"
REPO_ROOT="$(pwd)"

if [[ "$GPG_KEYID" == FILL-IN-* ]]; then
  echo "ERROR: edit this script first — set GPG_KEYID (your Launchpad GPG key id)." >&2
  exit 1
fi

command -v debuild >/dev/null || { echo "ERROR: install devscripts (debuild) first." >&2; exit 1; }
command -v dput >/dev/null || { echo "ERROR: install dput first." >&2; exit 1; }
[ -d dist/linux-unpacked ] || { echo "ERROR: dist/linux-unpacked missing — run the Linux build first." >&2; exit 1; }
[ -d debian ] || { echo "ERROR: debian/ missing — run from the repo root." >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
SRC="$WORK/rukn-$VERSION"
cd "$WORK"

# The .orig tarball must be byte-identical across uploads of the same
# upstream version. Launchpad rejects a re-upload whose .orig differs
# ("File rukn_1.1.3.orig.tar.gz already exists in BN_NASSER Apps, but
# uploaded version has different contents"), and a fresh `tar -czf` is
# never byte-identical because gzip embeds timestamps. So never rebuild
# it when one already exists: look in $HOME first, then the repo root,
# then the repo's parent directory. Only if none exists, create it once
# and save a copy to $HOME so later uploads reuse it.
ORIG="rukn_${VERSION}.orig.tar.gz"
ORIG_FOUND=""
for cand in "$HOME/$ORIG" "$REPO_ROOT/$ORIG" "$(dirname "$REPO_ROOT")/$ORIG"; do
  if [ -f "$cand" ]; then ORIG_FOUND="$cand"; break; fi
done
if [ -n "$ORIG_FOUND" ]; then
  echo "Reusing existing .orig tarball: $ORIG_FOUND"
  cp "$ORIG_FOUND" "$WORK/$ORIG"
  if [[ "$VERSION" == 1.1.3 ]]; then
    echo "5f9bf489f91194b2dbf76ee6f2094e75960bb788f3bb7b05f671105a19d1c674  $ORIG" | sha256sum --check
  fi
  tar -xzf "$ORIG"
  rm -rf "$SRC/debian"
else
  echo "No existing .orig tarball found — creating a fresh one."
  if [[ "$VERSION" == 1.1.3 ]]; then
    echo "Download $ORIG from the PPA before uploading this version." >&2
    exit 1
  fi
  mkdir -p "$SRC"
  cp -a "$REPO_ROOT/dist/linux-unpacked" "$REPO_ROOT/resources" "$SRC/"
  tar --exclude-vcs -czf "$ORIG" "rukn-$VERSION"
  cp "$WORK/$ORIG" "$HOME/$ORIG"
  echo "Saved a copy of the .orig tarball to $HOME/$ORIG for future uploads."
fi
cp -a "$REPO_ROOT/debian" "$SRC/debian"
chmod +x "$SRC/debian/rules"
cd "$SRC"
debuild -S -sa -k"$GPG_KEYID"
# The Ubuntu revision comes from debian/changelog (e.g. 1.1.3-0ubuntu2),
# so re-uploads with a bumped revision need no hand-editing here.
CHANGES="../rukn_$(dpkg-parsechangelog -S Version)_source.changes"
dput "ppa:$PPA_USER/$PPA_NAME" "$CHANGES"

echo "Uploaded. Watch the build at: https://launchpad.net/~$PPA_USER/+archive/ubuntu/$PPA_NAME"
echo "Users will install with: sudo add-apt-repository ppa:$PPA_USER/$PPA_NAME && sudo apt update && sudo apt install rukn"
