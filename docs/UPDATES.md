# In-app updates

Rukn updates itself from inside the app on desktop and Android. The single
source of truth is the official GitHub Releases feed of `BN-Nasser/Rukn`:
one release carries every platform package, and each install picks its own
asset (`renderer/src/lib/update-core.js`).

## How it works

1. **Check** — on launch, then at the cadence chosen in
   Settings > Data > Updates (6 hours / daily / weekly, daily by default).
   Offline failures are silent. A skipped version and "remind me later"
   (one day) are honoured; a manual "Check now" overrides both.
2. **Notify** — if the app window is visible, the premium update dialog
   opens. Otherwise a system notification appears (desktop tray, or
   Android background check via AlarmManager, re-armed after reboot).
   Tapping the notification opens Rukn on the update dialog
   (`rukn://update` on Android). Each version notifies at most once.
3. **Download** — inside the app, with progress percentage and cancel.
   The package is verified against the size and SHA-256 digest GitHub
   publishes for the asset before anything is installed. Only assets
   from the cached official release can be downloaded.
4. **Install** — Windows NSIS/portable and Linux AppImage launch the
   downloaded package and quit so it can replace the app; `.deb` and
   Flatpak open in the system software center; Android hands the APK to
   the package installer (asking for the "install unknown apps"
   permission first when needed).

## Per-platform honesty

| Install kind | Asset | Install path |
| --- | --- | --- |
| Windows NSIS | `Rukn Setup x.y.z.exe` | Launch installer, quit |
| Windows portable | `Rukn x.y.z.exe` | Launch new portable, quit |
| Linux AppImage | `Rukn-x.y.z.AppImage` | chmod +x, launch, quit |
| Linux .deb | `rukn_x.y.z_amd64.deb` | System software center |
| Linux Flatpak | `*.flatpak` | System software center |
| Linux Snap | — | Snap refreshes itself; dialog shows `snap refresh rukn` |
| Android | `*.apk` | Package installer intent |
| iOS | — | Not built; App Store only when an iOS build exists |

## Release checklist (required for updates to reach users)

Every GitHub release must attach, next to the desktop packages:

- the **Android APK** (any `*.apk` asset name) — without it, Android
  shows the update but honestly reports the package is not attached yet;
- asset names the updater recognises: `*Setup*.exe` (NSIS), other `.exe`
  (portable), `.AppImage`, `.deb`, `.flatpak`, `.apk`.

The release workflow therefore needs an Android job that builds the APK
and attaches it to the same release as the desktop packages.
