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
#   2. Builds the .orig tarball and the source package with debuild -S
#   3. Uploads it to the PPA with dput (signed with your GPG key)
# Launchpad then builds the .deb for each Ubuntu series in the PPA.
set -euo pipefail

PPA_USER="bn-nasser"
PPA_NAME="apps"
GPG_KEYID="FILL-IN-GPG-KEY-ID"
VERSION="$(node -p "require('./package.json').version")"
DIST="noble"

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
mkdir -p "$SRC"
cp -a dist/linux-unpacked "$SRC/linux-unpacked"
cp -a resources "$SRC/resources"
cp -a debian "$SRC/debian"
# debian/rules must be executable — the GitHub web upload does not preserve
# the exec bit, so set it here every time.
chmod +x "$SRC/debian/rules"

cd "$WORK"
tar --exclude-vcs -czf "rukn_${VERSION}.orig.tar.gz" "rukn-$VERSION"
cd "$SRC"
debuild -S -sa -k"$GPG_KEYID"
# The Ubuntu revision comes from debian/changelog (e.g. 1.1.3-0ubuntu2),
# so re-uploads with a bumped revision need no hand-editing here.
CHANGES="../rukn_$(dpkg-parsechangelog -S Version)_source.changes"
dput "ppa:$PPA_USER/$PPA_NAME" "$CHANGES"

echo "Uploaded. Watch the build at: https://launchpad.net/~$PPA_USER/+archive/ubuntu/$PPA_NAME"
echo "Users will install with: sudo add-apt-repository ppa:$PPA_USER/$PPA_NAME && sudo apt update && sudo apt install rukn"
