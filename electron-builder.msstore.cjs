// electron-builder config for the Microsoft Store build of Rukn.
//
// WHAT THIS IS
//   A Store-only build config. It reuses the main build config from
//   package.json and overrides ONLY the Windows target and the Store
//   identity. The normal release build (NSIS / MSI / portable) is
//   untouched and keeps using package.json.
//
// WHY .cjs — this file MUST keep the .cjs extension. The repo's
// package.json has "type": "module", so a .js config is loaded as an
// ES module and `require` is undefined there (build failed 2026-11-30
// with "require is not defined in ES module scope"). .cjs forces
// CommonJS.
//
// WHY appx, NOT msix — electron-builder 26.15.3 (pinned in
// package.json / package-lock.json) has NO `msix` target and NO
// top-level `msix` config key (verified in the installed
// app-builder-lib 26.15.3 scheme.json + targets/ — only AppxTarget
// exists; the `msix` target/key came in a later 26.x release).
// The `appx` target produces a `.appx` package, which Partner Center
// accepts for Store submission exactly like .msix/.msixupload.
// If electron-builder is ever bumped to a version with the msix
// target, switch win.target to 'msix' and the config key to `msix:`
// (which also gains createMsixupload).
//
// IDENTITY — real values, from Partner Center (reserved 2026-11-30):
//   Identity name BNNASSER.Rukn, Publisher
//   CN=7DDBAD36-A03A-4DF4-9CB9-D9B102CC788E, display name BN_NASSER.
// They arrive as MSSTORE_* env vars from GitHub Secrets via the
// msstore.yml workflow; the fallbacks below are placeholders only.
//
// NOTES
//   - MSIX/AppX can only be built on Windows (GitHub windows-latest).
//   - No code-signing certificate is needed for the Store: Microsoft
//     re-signs the package during certification.
//   - Tile/logo assets live in resources/appx/ (buildResources +
//     /appx): StoreLogo.png 50x50, Square150x150Logo.png,
//     Square44x44Logo.png, Wide310x150Logo.png, BadgeLogo.png 24x24,
//     LargeTile.png 310x310, SmallTile.png 71x71, SplashScreen.png
//     620x300 — all generated from resources/icon.png (1024x1024).
//   - languages: Arabic first (the app UI is Arabic-first), then English.
//   - minVersion 10.0.17763.0 = Windows 10 1809, the Store minimum.

const pkg = require('./package.json');
const build = pkg.build || {};

module.exports = {
  ...build,

  win: {
    ...(build.win || {}),
    target: 'appx',
  },

  toolsets: {
    winCodeSign: '1.1.0',
  },

  appx: {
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
    capabilities: ['runFullTrust', 'internetClient'],
  },
};
