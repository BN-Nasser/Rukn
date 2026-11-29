# Rukn — Publishing: Snap, APT (PPA) and Flatpak (Flathub)

One GitHub release updates everything. MOHAMED tags a version
(`git tag v1.1.3 && git push origin v1.1.3`) and the workflow in
`.github/workflows/release.yml` builds Linux, Windows, Snap and Flatpak
and attaches them to the GitHub Release. The three stores below then
pick the release up — each one still needs its own one-time setup by
MOHAMED (account, secret or key). Nothing here is published by Muse
alone.

Status checked 2026-11-28 — **none of the three stores is live yet**.
Do not tell users a store works until its listing below is verified live.

## Install commands (for users, once each store is live)

### Snap — Snap Store

```bash
sudo snap install rukn
```

### APT — Ubuntu PPA on Launchpad

```bash
sudo add-apt-repository ppa:bn-nasser/apps
sudo apt update
sudo apt install rukn
```

Add the PPA once per machine — after that, every new Rukn update arrives
automatically with the system's updates.

### Flatpak — Flathub

```bash
flatpak install flathub org.rukn.Rukn
```

Until Flathub accepts the listing, the Flatpak file attached to the
GitHub Release installs directly instead:

```bash
flatpak install --user Rukn-1.1.3.flatpak
```

## Status per store

| Store | Status (2026-11-28) | What is ready | What MOHAMED must still do |
|---|---|---|---|
| Snap Store | **Not live.** No listing at snapcraft.io/rukn (404). The Snap build in CI failed: `sg lxd` asked for a group password because the runner was never added to the `lxd` group. Fixed in release.yml (runner is now added to the group) — the next run will tell if the .snap builds. | Workflow builds the .snap with electron-builder + LXD and publishes it when the secret is set. | 1. Ubuntu One account, `snapcraft register rukn`. 2. `snapcraft export-login` → GitHub secret `SNAPCRAFT_STORE_CREDENTIALS` (see RELEASE-FLOW.md). Without the secret the publish step is skipped by design. |
| APT / Launchpad PPA | **Not live.** No packages uploaded yet. PPA is `ppa:bn-nasser/apps` (confirmed 2026-11-28). | `debian/` packaging (control, changelog 1.1.3-0ubuntu1, rules, copyright) and `scripts/ppa-upload.sh` are in the repo, with the PPA name filled in. The package installs the upstream release build under `/opt/rukn` — see `debian/README.source` for why it is a repack. | 1. On his machine: build the app, run `scripts/ppa-upload.sh` (it builds the source package with `debuild -S` and uploads with `dput`). Signing needs his private GPG key — nobody else can do that step. |
| Flatpak / Flathub | **Not live.** No listing at flathub.org/apps/org.rukn.Rukn (404). No Flathub submission made. | Workflow now builds a `.flatpak` with electron-builder and attaches it to the GitHub Release (installable directly, see above). A draft Flathub manifest is in `flatpak/org.rukn.Rukn.yml`. | 1. Generate `generated-sources.json` (npm deps for the offline Flathub build) and create the AppStream metainfo file — both are listed in the manifest header. 2. Test-build locally with flatpak-builder. 3. Submit a PR to github.com/flathub/flathub from his account. |

## How the three stay in sync

Every store is fed by the same GitHub Release:

1. MOHAMED bumps the version and pushes a tag (`vX.Y.Z`).
2. GitHub Actions builds AppImage + .deb, Windows Portable, Snap and
   Flatpak, and creates the Release with all files attached.
3. Snap Store gets the new version automatically once the store secret
   is set (workflow publishes it to `stable`).
4. The PPA gets the new version when MOHAMED runs `scripts/ppa-upload.sh`
   for that version (Launchpad cannot pull it from GitHub by itself).
   Re-uploads of the same upstream version reuse the original
   `.orig.tar.gz` (the script does this automatically — a rebuilt one is
   byte-different and Launchpad rejects it).
5. Flathub gets the new version when the manifest's `tag:` is bumped and
   the Flathub bot rebuilds it — a small PR per release.

## Files

- `.github/workflows/release.yml` — builds everything on a tag.
- `debian/` — PPA packaging (control, changelog, rules, copyright).
- `scripts/ppa-upload.sh` — builds the source package, uploads to the PPA.
- `flatpak/org.rukn.Rukn.yml` — DRAFT Flathub manifest (see its header).
- `RELEASE-FLOW.md` — the one-tag release flow and the Snap one-time setup.
