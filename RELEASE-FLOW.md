# Rukn — Release Flow (one update point)

**One tag on GitHub updates everywhere.** You update only on GitHub
(a Release). GitHub Actions then builds the packages and publishes them:
the GitHub Release, and the Snap Store too (once the store secret is set).

## Release in 4 steps

1. **Bump the version** in `package.json`
   (for example `"version": "1.1.3"`), commit and push:
   ```bash
   git add -A
   git commit -m "Rukn 1.1.3: ..."
   git push -u origin main
   ```

2. **Tag the version** and push the tag:
   ```bash
   git tag v1.1.3
   git push origin v1.1.3
   ```

3. **Wait for GitHub Actions** (repo → Actions tab → "Build release and publish").
   It builds Linux AppImage + .deb and Windows Portable, then creates the
   GitHub Release with those files attached. Download links on the website
   (`https://github.com/BN-Nasser/Rukn/releases/download/v1.1.3/...`)
   start working when the Release is published.

4. **That is all.** No manual uploads.

## Snap Store — one-time setup (you must do this yourself)

The Snap is built and published automatically **only after** this one-time
setup. It cannot be done from here, because the store login belongs to you.

1. Create a free **Ubuntu One** account at https://snapcraft.io/account
2. Register the name (names are global, first come first served):
   ```bash
   snapcraft login
   snapcraft register rukn
   ```
3. Export a login token and add it as a GitHub secret:
   ```bash
   snapcraft export-login --snaps rukn --channels stable --acls package_upload --expires 2030-01-01 snap-login.txt
   ```
   Then in GitHub: repo → **Settings → Secrets and variables → Actions →
   New repository secret**, name `SNAPCRAFT_STORE_CREDENTIALS`, value =
   the whole contents of `snap-login.txt`. Delete the file afterwards.
4. From the next tag on, the workflow builds the Snap and publishes it to
   the `stable` channel, so `sudo snap install rukn` installs the new
   version. If the secret is not set, the Snap step is skipped cleanly
   and the GitHub Release still happens — nothing fails.

## What happens automatically after a tag

| Step | Where | Automatic? |
|---|---|---|
| Build Linux AppImage + .deb | GitHub Actions | Yes |
| Build Windows Portable | GitHub Actions | Yes |
| Create GitHub Release + attach files | GitHub Releases | Yes |
| Build + publish Snap to Snap Store | Snap Store (`stable`) | Yes, once the secret above is set |
| Update the website download stats | GitHub Actions (`update-stats.yml`) | Yes, on release |

## Notes

- The version in `package.json` and the tag must match
  (`1.1.3` → `v1.1.3`). The website download links use the tag.
- The workflow is `.github/workflows/release.yml`. Do not edit the
  `SNAPCRAFT_STORE_CREDENTIALS` value into any file — it lives only in
  GitHub Secrets.
