# Rukn — Official Website (Landing Page)

Premium landing page for **Rukn** 1.2.1, live at
<https://rukn-two-zeta.vercel.app> (production deploys from `main`). The page
itself is in Arabic RTL (it is the product website); this README and all GitHub
text are in English.

100% static — `index.html` plus `privacy.html`, inline CSS/JS, no build step.
Screenshots are real captures of the current charcoal-amber UI under
`assets/screenshots/`; the `*-current.svg` files wrap WebP captures the same way
`rukn-home-charcoal.svg` and `rukn-mushaf-charcoal.svg` already do, so they can
ship through text-only snapshot pushes.

## Downloads (honest status)

- Linux: Rukn 1.2.1 is on the Snap Store stable channel —
  <https://snapcraft.io/rukn> (`sudo snap install rukn`) — plus AppImage and
  `.deb` assets on the GitHub release.
- Windows: NSIS installer and portable build on the GitHub release. The
  binaries are unsigned, so SmartScreen may warn (More info → Run anyway);
  the page says so.
- Sync and shared books are optional features that need activation/setup;
  the page does not present them as live for everyone by default.

## Structure

```text
website/
├── index.html      ← landing page (Arabic RTL, charcoal-slate/amber-copper)
├── privacy.html    ← privacy policy (Arabic + English)
├── robots.txt      ← points at the production sitemap
├── sitemap.xml     ← production URLs (home + privacy)
└── assets/
    ├── icon.png    ← original golden mushaf icon
    ├── favicon.svg
    ├── stats.json  ← generated download statistics (do not hand-edit)
    └── screenshots/
```

Hosting the `website/` folder anywhere static also works — all paths are
relative except canonical/Open Graph URLs, which point at production.
