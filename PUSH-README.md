# Rukn — push this folder to GitHub yourself

This folder is the full Rukn 1.1.3 source, ready to push. A git repo is
already initialised inside it, with the remote set to your repo and
everything committed. You only have to push.

## What is inside

- Full source, version **1.1.3** (`package.json`): fullscreen reading,
  wird reading with live progress curve, premium Adhkar/Hisn, sidebar-gap
  fix (content now fills the width next to the sidebar), premium landing
  page in `website/`, English README, release automation in
  `.github/workflows/release.yml` (see `RELEASE-FLOW.md`).
- `resources/library/` holds **LFS pointer files only** (~133 bytes each),
  not the real 508 MB library data — see step 3 below.
- Not included: `node_modules/`, `dist/`, the 1 GB Complete zips, or the
  audio files (`resources/audio/`, 88 MB) — see step 4.

## Step 1 — install git and git-lfs (once)

Ubuntu:
```bash
sudo apt install git git-lfs
git lfs install
```
Windows: install "Git for Windows" (tick the Git LFS option during setup),
then in Git Bash run `git lfs install`.

## Step 2 — push the source

```bash
cd Rukn
git push -u origin main --force
```

**Why `--force` (read this):** a plain `git push -u origin main` will be
rejected. GitHub already has 29 old commits (the partial 1.0.0 upload from
this morning, head `16a8f86b`), and this folder is a fresh repo with no
shared history with them. `--force` replaces that partial upload with this
complete 1.1.3 tree. That is safe here because the remote holds nothing
except that partial upload — but do not use `--force` on any other repo.

If GitHub asks for a login, use a **Personal Access Token** (GitHub →
Settings → Developer settings → Personal access tokens → Generate, scope
`repo`), or `gh auth login`. GitHub no longer accepts your account
password for git push.

## Step 3 — upload the library data (Git LFS, 508 MB)

The library files are big (`search.json` alone is 292 MB — GitHub rejects
any single file over 100 MB unless it goes through LFS). The real files are
in the Complete zip you already have: `Rukn-1.1.2-Complete.zip`, folder
`Rukn-1.1.2-Complete/Source/rukn-source/resources/library/`.

```bash
# 1. Copy the real library files over the pointer files:
cp "/path/to/Rukn-1.1.2-Complete/Source/rukn-source/resources/library/"* resources/library/
# 2. Stage them (git-lfs converts them to pointers automatically):
git add resources/library
git commit -m "Add library data (LFS)"
git push
git lfs push origin main --all
```

LFS-tracked patterns (from `.gitattributes`):
```text
resources/library/**
```

## Step 4 — audio files (optional)

The 88 MB of mp3 files are not in this folder. They are in the same
Complete zip under `.../resources/audio/`. To add them:

```bash
cp -r "/path/to/Rukn-1.1.2-Complete/Source/rukn-source/resources/audio" resources/
git add resources/audio
git commit -m "Add audio files"
git push
```

## Step 5 — publish the release (one tag updates everywhere)

```bash
git tag v1.1.3
git push origin v1.1.3
```

GitHub Actions then builds Linux AppImage + .deb and Windows Portable and
creates the GitHub Release automatically. The Snap Store updates too, once
you have done the one-time store setup — see `RELEASE-FLOW.md`.

## Check it worked

- Repo page: https://github.com/BN-Nasser/Rukn — the README should be the
  new English one, and `package.json` should say `1.1.3`.
- Website (after you enable it once: repo → Settings → Pages → Source:
  GitHub Actions): https://bn-nasser.github.io/Rukn/
