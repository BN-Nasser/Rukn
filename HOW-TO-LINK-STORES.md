# Linking Rukn to Snap, FlatHub and APT — step by step (take it easy)

The whole idea in one line:
**You update on GitHub only, and GitHub distributes the update to all
three by itself.**

How: every update you tag, e.g. `v1.1.4`, and the
`.github/workflows/release.yml` file in the repo builds Linux, Windows,
Snap and Flatpak and publishes them.
APT (PPA) is the only one needing an extra step from your machine,
because Launchpad needs signing with your private key.

Everything below is done **once only**. After that, every update = a
tag and nothing else.

---

## 0. Already done (do not redo it)

- The repo on GitHub: https://github.com/BN-Nasser/Rukn
- Release v1.1.3 is published, and the website works: https://bn-nasser.github.io/Rukn/
- The automation file `.github/workflows/release.yml` is in the repo.
- Package files are ready in the repo: `debian/` for APT, and `flatpak/org.rukn.Rukn.yml` for Flatpak.
- `PUBLISHING.md` has each store's status and the commands.

---

## 1. Snap Store — once

### Step 1: Create an Ubuntu One account
- Open https://login.ubuntu.com and create an account (free).
- This is the same account you will sign in to the Snap Store with.

### Step 2: Register the app name
In the terminal on your machine:
```bash
snapcraft login
snapcraft register rukn
```
- The name `rukn` must be free and never registered before. If it is
  taken, try another name and tell us to change it in the repo.
- Registration is once only, and the name never changes after that.

### Step 3: Put the store secret in GitHub
```bash
snapcraft export-login --snaps rukn --channels stable -
```
- This command prints a long password (token). Copy all of it.
- Open the repo on GitHub → Settings → Secrets and variables → Actions → New repository secret.
- The name must be exactly: `SNAPCRAFT_STORE_CREDENTIALS`
- Paste the token in the field and save.

### After that (automatic)
- Any new tag: GitHub builds the Snap and publishes it to the `stable`
  channel by itself.
- Users install with:
```bash
sudo snap install rukn
```

---

## 2. APT / Launchpad PPA — once + a small step per update

### Step 1: The PPA already exists
- You created the PPA and the GPG key and activated it on Launchpad.
- The PPA name is **`ppa:bn-nasser/apps`** (confirmed by MOHAMED 2026-11-28).
  The install command is ready and recorded everywhere.

### Step 2: Every update, from your own machine (not from GitHub)
Launchpad builds the package on its servers and needs signing with your
private key, so this step must be done from your machine, not
automatically from GitHub:
```bash
cd Rukn
./scripts/ppa-upload.sh
```
- This script is in the repo. It prepares the source package and
  uploads it with `dput`.
- The first time it will ask for your GPG key password. Type it.
- After uploading, Launchpad builds the package by itself (it takes a
  while), then it appears in the PPA.

### After that (for the user)
```bash
sudo add-apt-repository ppa:bn-nasser/apps
sudo apt update
sudo apt install rukn
```

Typed once only on each user's machine — after that, any new update
reaches them automatically with their system updates.

---

## 3. FlatHub (Flatpak) — once

### Step 1: Prepare two missing files
The main file `flatpak/org.rukn.Rukn.yml` is in the repo, but missing:
1. `generated-sources.json` — made with the `flatpak-builder` tool from
   the same file.
2. The AppStream metainfo file — the app description, icon and images
   for the store.

### Step 2: Try the build on your machine
```bash
flatpak-builder --install-deps-from=flathub build-dir flatpak/org.rukn.Rukn.yml
flatpak-builder --run build-dir flatpak/org.rukn.Rukn.yml rukn
```
- If the build succeeds, the file is sound.

### Step 3: Send a request to Flathub
- Fork the repo https://github.com/flathub/flathub
- Put our `flatpak/` files in a new folder named `org.rukn.Rukn`
- Open a Pull Request from your account.
- The Flathub team reviews (they may ask for small changes), and after
  acceptance the app appears at https://flathub.org/apps/org.rukn.Rukn

### After that (automatic)
- Any new tag on GitHub: the workflow builds a `.flatpak` file and
  attaches it to the Release.
- Users install with (after Flathub acceptance):
```bash
flatpak install flathub org.rukn.Rukn
```

---

## Updating after that — every time (the same three steps)

```
1) Change the version number in package.json (e.g. 1.1.3 -> 1.1.4)
2) git add .  +  git commit  +  git push origin main
3) git tag v1.1.4  +  git push origin v1.1.4
```

What happens by itself after the tag:
- GitHub Actions builds AppImage, .deb, Windows Portable, Snap and Flatpak.
- It creates a GitHub Release and attaches the files.
- It publishes the Snap to the Snap Store (if the store secret is set — step 1).
- It builds the Flatpak file and attaches it to the Release.
- The website https://bn-nasser.github.io/Rukn/ updates by itself.

And the only manual step that remains:
- APT: run `./scripts/ppa-upload.sh` from your machine after each tag.

---

## Status table (2026-11-28)

| Store | Status | What is missing from you |
|---|---|---|
| Snap Store | Build ready, publishing waiting | Ubuntu One account + register `rukn` + `SNAPCRAFT_STORE_CREDENTIALS` secret |
| APT / PPA | Package ready, upload waiting | Run `ppa-upload.sh` from your machine (the name `ppa:bn-nasser/apps` is recorded) |
| FlatHub | File ready, submission waiting | Two missing files + a test build + a Pull Request from your account |
| GitHub Release | Working | Nothing — a tag only |
| Website | Working | Nothing |
