# Rukn — Official Website (Landing Page)

Premium landing page for **Rukn** 1.1.2. The landing page itself is in
Arabic (it is the product website); this README and all GitHub text are in English.

100% static — a single self-contained `index.html` (inline CSS + JS, system
fonts only, no build step, no external dependencies). All screenshots are real
captures from the running Rukn app, stored under `assets/screenshots/`.

## Structure

```text
website/
├── index.html             ← the landing page (English, premium gold-dark)
├── robots.txt
├── sitemap.xml
├── assets/
│   ├── icon.png           ← new gold Rukn icon (1024×1024)
│   ├── favicon.svg        ← gold star + R mark
│   ├── stats.json         ← honest figures (no invented download counts)
│   └── screenshots/       ← 8 real app screenshots (1.1.0 / 1.1.1 / 1.1.2)
```

Sections: hero + download buttons · stats · Features · Khatmah / Current Wird ·
Reading (fullscreen, single-page, index) · 8 Themes · Screenshots gallery
(click to enlarge) · Download (AppImage / .deb / Windows Portable) · Terminal
install commands · Snap / Ubuntu section · FAQ · footer (GPL-3.0).

## Download links — honest status

The buttons point at the v1.1.2 GitHub Release:

- `https://github.com/BN-Nasser/Rukn/releases/download/v1.1.2/Rukn-1.1.2.AppImage` (~283 MB)
- `https://github.com/BN-Nasser/Rukn/releases/download/v1.1.2/rukn_1.1.2_amd64.deb` (~250 MB)
- `https://github.com/BN-Nasser/Rukn/releases/download/v1.1.2/Rukn-1.1.2-Windows-Portable.zip` (~316 MB)

**These links 404 until the v1.1.2 release is published on GitHub.** The page says
so in the hero. The source push is currently blocked (403), so no release exists
yet — do not claim the downloads work until a release is published.

## Snap / Ubuntu

- Snap is **configured** in `package.json` (`snapcraft`: base `core24`, strict
  confinement, stable grade; build with `npm run pack:snap`), but **no .snap has
  been built** — snapcraft + LXD are not installed in the build VM.
- Publishing needs a free **Ubuntu One account** + `snapcraft login` +
  `snapcraft register rukn` + `snapcraft upload --release=edge` (then promote to
  stable). The name `rukn` has no public Snap Store listing today; availability
  is confirmed only at registration time. Muse cannot do the login/registration
  — those belong to the publisher.
- The page shows `sudo snap install rukn` as **“Coming soon”**, and the working
  terminal commands are the AppImage / .deb ones.

## Deploy on GitHub Pages (automatic)

1. Push the source to `main` — `.github/workflows/deploy-pages.yml` deploys
   automatically whenever anything under `website/**` changes.
2. In the repo: **Settings → Pages → Source: GitHub Actions**.
3. The site appears at: `https://bn-nasser.github.io/Rukn/`

It also works by hosting the `website/` folder anywhere static
(Netlify Drop / Cloudflare Pages / any server) — all paths are relative.
