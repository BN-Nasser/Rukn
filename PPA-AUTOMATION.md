# PPA automation — Rukn uploads itself to Launchpad

Every `v*` tag now triggers **two** workflows: the release build
(`release.yml`) and the PPA upload (`.github/workflows/ppa.yml`).
The PPA job builds the Linux app, stages a source package
(`linux-unpacked + resources + debian/`), bumps `debian/changelog` to
`<version>-0ubuntu1`, signs it and uploads it to `ppa:bn-nasser/apps`
with `dput`. Launchpad then builds the `.deb` for **noble**.

Users install with (once):

```sh
sudo add-apt-repository ppa:bn-nasser/apps
sudo apt install rukn
```

## One-time setup (MOHAMED — do this once, on your machine)

The workflow needs three secrets in the repo:
**GitHub → BN-Nasser/Rukn → Settings → Secrets and variables →
Actions → New repository secret.** Paste keys **only** there —
never in chat, never in a file.

### 1. `PPA_GPG_PRIVATE_KEY` — your GPG signing key

```sh
gpg --export-secret-keys 50348BF8B7825686 | base64 -w0
```

Copy the whole output (one long line) into the secret.

### 2. `PPA_GPG_PASSPHRASE` — the passphrase of that key

Only if your key has a passphrase. Paste the passphrase itself
as the secret value.

### 3. `PPA_SSH_PRIVATE_KEY` — an SSH key for Launchpad uploads

```sh
ssh-keygen -t ed25519 -f ~/.ssh/launchpad-rukn -N "" -C "rukn-ci"
cat ~/.ssh/launchpad-rukn.pub
```

Add the `.pub` line at https://launchpad.net/~bn-nasser/+editsshkeys
("Add a new SSH key"), then paste the **private** key into the secret:

```sh
cat ~/.ssh/launchpad-rukn
```

## After the secrets are added

Nothing else to do for future releases: every new tag uploads
automatically. To upload the **current** version (1.1.11) right away,
re-run the workflow once by hand: GitHub → Actions → "Upload to PPA
(Launchpad)" → Run workflow (branch: main). It will upload
`1.1.11-0ubuntu1`.

## What stays manual

- **Nothing for the series**: the workflow uploads every release to
  **both noble and resolute** automatically (one source package per
  series) — no manual noble → resolute copy is needed any more. The
  two series get different full versions (noble `1.1.11-0ubuntu1`,
  resolute `1.1.11-0ubuntu1resolute1` — same upstream, same `.orig`),
  because dput silently skips a second upload whose `.changes`/`.dsc`
  filenames match the first. The repo's own `debian/changelog` stays
  on noble.
- **The manual script still works**: `scripts/ppa-upload.sh` (needs a
  local Linux build first). It now also reads `GPG_KEYID` from the
  environment, so set it once in `~/.config/fish/config.fish`
  (`set -gx GPG_KEYID 50348BF8B7825686`) and a `git pull` will never
  wipe it again.

## Notes

- The `.orig` tarball is cached between runs (GitHub cache key
  `ppa-orig-<version>`), because Launchpad rejects a re-upload whose
  `.orig` differs byte-for-byte.
- If the secrets are missing, the job still builds the source package
  (unsigned) to validate the packaging, then skips the upload — the
  release is never blocked by the PPA.
- The packaged app's library (`resources/library`, Git LFS) is **not**
  pulled in CI — exactly like the GitHub Release builds — so the PPA
  `.deb` matches the GitHub `.deb`. Pulling 508 MB of LFS files on
  every tag would burn the GitHub LFS bandwidth quota.
