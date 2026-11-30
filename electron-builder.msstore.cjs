// electron-builder config for the Microsoft Store (MSIX) build of Rukn.
// NOTE: this file MUST keep the .cjs extension. The repo's package.json
// has "type": "module", so a .js config is loaded as an ES module and
// `require` is undefined there (build failed 2026-11-30 with
// "require is not defined in ES module scope"). .cjs forces CommonJS.
//
// WHAT THIS IS
//   A Store-only build config. It reuses the main build config from
//   package.json and overrides ONLY the Windows target (msix) and the
//   Store identity. The normal release build (NSIS / MSI / portable) is
//   untouched and keeps using package.json.
//
// STATUS: PLACEHOLDERS ONLY — NOT READY TO BUILD YET
//   The three identity values below do NOT exist yet. They are created
//   when MOHAMED reserves the app name in Partner Center:
//     Partner Center > Apps and games > [Rukn] > Product management
//     > Product identity
//   Until then the placeholders below are literal strings, and the
//   msstore.yml workflow refuses to run the build (it checks that the
//   MSSTORE_* secrets exist first).
//
// HOW TO FINISH IT (after the name reservation):
//   1. Add these GitHub repo secrets (names only — values stay in
//      Partner Center / GitHub Secrets, never in this file):
//        MSSTORE_IDENTITY_NAME            e.g. MohamedNasser.Rukn
//        MSSTORE_PUBLISHER               e.g. CN=12345678-XXXX-XXXX-XXXX-XXXXXXXXXXXX
//        MSSTORE_PUBLISHER_DISPLAY_NAME  e.g. Mohamed Nasser
//   2. The workflow reads them from the environment; nothing else
//      needs to change in this file.
//
// NOTES
//   - MSIX target is beta in electron-builder 26; the version is pinned
//     in package.json (electron-builder ^26.15.3) — re-test after upgrades.
//   - toolsets.winCodeSign >= 1.0.0 is REQUIRED for MSIX (the legacy
//     0.0.0 bundle has no MSIX-capable Windows SDK).
//   - MSIX can only be built on Windows (GitHub windows-latest runner).
//     Linux cannot build it.
//   - No code-signing certificate is needed for the Store: Microsoft
//     re-signs the package during certification. electron-builder uses
//     CN=ms as a placeholder publisher when no certificate is configured.
//   - Tile/logo assets live in resources/appx/ (buildResources + /appx):
//     StoreLogo.png 50x50, Square150x150Logo.png, Square44x44Logo.png,
//     Wide310x150Logo.png, BadgeLogo.png 24x24, LargeTile.png 310x310,
//     SmallTile.png 71x71, SplashScreen.png 620x300 — all generated
//     from resources/icon.png (1024x1024 gold Rukn icon).
//   - languages: Arabic first (the app UI is Arabic-first), then English.
//   - minVersion 10.0.17763.0 = Windows 10 1809, the Store minimum.

const pkg = require('./package.json');
const build = pkg.build || {};

module.exports = {
  ...build,

  win: {
    ...(build.win || {}),
    target: 'msix',
  },

  toolsets: {
    winCodeSign: '1.1.0',
  },

  msix: {
    applicationId: 'Rukn',
    identityName:
      process.env.MSSTORE_IDENTITY_NAME || 'REPLACE-ME.AfterNameReservation',
    publisher: process.env.MSSTORE_PUBLISHER || 'CN=REPLACE-ME',
    publisherDisplayName:
      process.env.MSSTORE_PUBLISHER_DISPLAY_NAME || 'REPLACE-ME',
    displayName: 'Rukn',
    languages: ['ar-SA', 'en-US'],
    minVersion: '10.0.17763.0',
    backgroundColor: '#1e1d22',
    createMsixupload: true,
    capabilities: ['runFullTrust', 'internetClient'],
  },
};
