# Rukn Android build — working state (agent-internal)
Updated: Dec 2, 2026 ~16:00 EET. Task: Android app with every desktop feature, very premium, SMALL apk, from private repo BN-Nasser/Rukn @ v1.1.19.

## Done
- Toolchain ready: ~/android (jdk-17.0.21.1+2, gradle-8.7, sdk with android-34 + build-tools 34). Env: export JAVA_HOME=$HOME/android/jdk-17.0.21.1+2 ANDROID_HOME=$HOME/android/sdk PATH=$HOME/android/gradle-8.7/bin:$JAVA_HOME/bin:$PATH
- Keystore: /downloads/rukn-release.keystore + /downloads/STORE_PASS.txt (from Drive folder "Rukn Mobile/keys"). Sign as release, alias? (check wip2 android/app/build.gradle for RUKN_KEYSTORE env pattern, ~/wip2/rukn).
- Repo tree at ~/rukn = full 1.1.19 source (fetched via github connector; 747+92+3 files; 0 fails). npm install done (root 318 pkgs, mobile 105). vite build OK (dist/renderer). node --test: 191/195 pass; 4 fails were missing aux files, 3 fixed (PPA-AUTOMATION.md, ABDULRAHMAN-PLAYLISTS.md, sync.config.example.json), 1 left = resources/icons/16x16.png missing (icons still corrupted/absent, see below). daily-1-1-17.test fail unexamined.
- Library: real LFS content fetched from PUBLIC upstream rn0x/altaqwaa-desktop via anonymous LFS batch API, sha256-verified against Rukn's LFS pointers: /home/sandbox/rukn/resources/library/items_{fatwa,history,khutbahs,quiz}.json + list_index_* + meta.json from the 1.1.13 deb. Script: /tmp/lfs_fetch.sh.
- From deb 1.1.13 (/tmp/deb/opt/Rukn/resources): audio/ (30 mp3s incl الأذان 8 + أذكار), courses-covers/, courses-avatars/, books-seed/ already copied into ~/rukn/resources/.
- Repo already has mobile/ (Capacitor 8.6.3, appId org.rukn.Rukn, widget, auth PKCE, notifications, downloads). Bridge mobile/src/capacitor-bridge.js (2468 lines) implements most of window.altaqwaa; sync-web.mjs builds mobile/www from dist/renderer + resources.
- Existing public state: Rukn-releases has v1.1.16 incl Rukn-1.1.16-android-debug.apk (149MB, debug-signed). README points to it. Site rukn-monasser.vercel.app.

## TODO (in order)
1. REFETCH CORRUPTED BINARIES (connector mangles high bytes; ~175 files). Route: cloud browser config-h (signed into github as BN-Nasser), navigate to repo, execute-js fetch raw URLs https://github.com/BN-Nasser/Rukn/raw/main/<path> in batches (~8 files, base64 JSON out), write to ~/rukn. List: /tmp/binary-todo.txt (114 surah-headers + icons/logos/splash/mipmap) + resources/icons/* (16) + resources/fonts/*.ttf (6, also copy to renderer/public/fonts — identical files) + renderer/public/pdfjs/*.wasm (3, verify) + website/assets/icon.png. Verify each with `file`.
2. Size plan: modify mobile/scripts/sync-web.mjs to NOT bundle library gz; instead bundle a library-manifest.json (file list + sizes + sha256 + URLs). Patch capacitor-bridge.js library loaders to download from release assets on first use (it already has downloadToFile/Filesystem + progress) into files dir, then read locally. Host assets on Rukn-releases.
3. Check updates.check in bridge (MIRROR_LATEST=releases/latest). DANGER: desktop electron-updater shares Rukn-releases/latest. Use a dedicated android tag (e.g. releases/tags/android-latest) for the mobile channel; do not disturb desktop latest. Decide after reading bridge updates section (line ~26,917).
4. Bump versions: bridge APP_VERSION/BRIDGE_VERSION to 1.1.19, mobile/package.json 1.1.19, android app build.gradle versionName 1.1.19 versionCode 119 (> debug apk).
5. Build www: node mobile/scripts/sync-web.mjs (needs dist/renderer — built; uses gzip; check it skips missing adhan audio gracefully — audio copied already).
6. cap sync android + gradle assembleRelease with RUKN_KEYSTORE/RUKN_STORE_PASS env (pattern in ~/wip2/rukn/android/app/build.gradle). Verify: apksigner verify, aapt package name/version, APK size target <50MB.
7. Tests: npm test again; honest REAL/SIMULATED/NOT RUN labels. No emulator here — note it.
8. Publish: cloud browser (config-h, github.com) create release tag android-latest (or per decision in 3) on BN-Nasser/Rukn-releases with APK + library gz assets; fix "N-" prefixed asset names before publishing; may need Mohamed's GitHub Mobile approval → report to parent if so. Release flow notes: ~/rukn/PUBLISHING.md, RELEASE-FLOW.md.
9. Report to parent: release links, sizes, test labels, caveats (debug-signed 1.1.16 must be uninstalled first; old org.rukn.mobile 1.0.0 separate app; library is in-app download ~XX MB).

## Key refs
- wip2 old mobile codebase: ~/wip2/rukn (old shim, RuknNativePlugin.java with dbOpen/dbQuery/download/pickAudio — reuse if bridge gaps found).
- Old agent's keystore env pattern: ~/wip2/rukn/android/app/build.gradle.
- Bridge API inventory: electron/preload.cjs (desktop) vs mobile/src/capacitor-bridge.js.
- Do NOT push code without parent approval. No dates in user-facing text. SVG icons. No "premium" in commits. Religious content: reuse, never rewrite.
## Update 16:08
- 11 empty JSON refetched via cloud browser (/tmp/bigfetch.py), all valid, copied in. Next: step 2 (sync-web / bridge patches), see TODO list.
## 16:23 APK built: mobile/android/app/build/outputs/apk/release/app-release.apk 58.3MB, signed. Build via /tmp/build.sh (jdk21+gradle 8.13, --no-daemon, UTF-8 locale). Release assets in mobile/release-assets (lib-*.gz, athan-*). Next: publish tag android-latest on Rukn-releases (browser), then report.

## 1.1.20 — released Dec 3
- Update fix: updatesApi.check returns updateAvailable + error + manual; startup check pushes up-to-date state. Bridge/APP_VERSION 1.1.20.
- Backup feature: RuknBackupPlugin.java (SAF pickFolder/hasAccess/saveText/readText/syncFiles), window.altaqwaa.backup in bridge, BackupSection in SettingsPage.jsx, test/backup-1-1-20.test.mjs (4/4). npm test 208/209 (only known daily-1-1-17 DST fail).
- APK rebuilt 06:13: 57,608,428 bytes (57.6MB). Cert f3b6078e...e947b (same as 1.1.19, updates in place). versionCode 12000 / 1.1.20.
- Release android-latest edited in place: title "Rukn 1.1.20 Android", new APK uploaded (old 1.1.19 APK deleted), 14 assets, label None. /releases/latest still v1.1.19 desktop. Verified via public API + download URL 200.
- android-app branch: 6 commits via web upload, all 8 files verified byte-identical to local (github connector).
- Lease L-4h7oyljoe37bjnba6thuolt7tlopjgtn reported+released.
- NEXT: desktop backup plan reported to parent; no desktop builds until confirmed.

## Desktop 1.1.20 — code+builds Dec 3, NOT published
- Backup feature desktop: electron/services/backup.service.mjs + electron/ipc/backup.ipc.mjs (native folder dialog, rukn-backup v1 format shared with Android, secret deny-regex, undo snapshot, 20s-debounce JSON-only auto-save), preload.cjs backup API (collectLocal rukn[-_:] keys), renderer/src/lib/backup-auto.js + main.jsx init, SettingsPage mounts the shared BackupSection. Version bump 1.1.20 (package.json + 2 test asserts).
- Tests: new test/backup-desktop-1-1-20.test.mjs 6/6; full suite 214/215 (only known DST fail). vite build OK. Desktop app NOT RUN.
- Builds: AppImage 324,339,956B sha256 5be01cd4...5c0b; deb 283,521,320B sha256 da13fdc8...224e; tar.gz 319,781,627B sha256 096480de...390a. rpm FAILED (no rpmbuild; not in 1.1.19 set). snap NOT BUILT (no snapcraft). Windows: NOT BUILT. 2 attempts (nsis+portable x64), both died at signing: spawn wine EACCES; builder 26 still needs wine for signtool stub + rcedit even with CSC_IDENTITY_AUTO_DISCOVERY=false; msi needs wine too. Partial 308KB exe stub deleted. Needs a wine/snapcraft-capable builder or CI.
- Branch android-app: 8 commits (services, ipc, preload, lib, main.jsx, SettingsPage, 3 test files, package.json), all 11 files verified byte-identical. Lease L-yrhgsaf2jsfpphims3jaczpmeynwz5ve reported (github.com success/submitted) + released.
- NOT published; /releases/latest still v1.1.19. Awaiting Mohamed's OK via parent (in-app updater would push to his desktop).

## Parity audit + widget/nav designs Dec 3 (nothing shipped)
- Android 1.1.20 vs desktop: mobile bridge covers 40/41 desktop APIs (missing copyText, appPath; adds qibla). Stubs: drive connect/pickFile/uploadBook, courses stream+ytdlp update, updates visiblePlan/runVisible, books exportShare. Quran reading modes (scroll/flip/verse + mushaf display) PRESENT. No hide-verses scope on either platform (Hifz page has hide-and-repeat). Hidden scopes: books, bookFolders, courses, adhkar, seer.
- Widgets: bridge has widget.push() expecting native RuknWidget Capacitor plugin (AppWidgetProvider) — not built yet. 10 design mockups (dark+light) + drawer + bottom-bar-customize mockups in /downloads/widgets/*.png sent to parent. n1/n2 are shim-only changes. Awaiting Mohamed's picks.

## Widget background styles 5-12 (Dec 3)
- Delivered 8 more premium Islamic widget background style sheets to parent (2 batches, SIMULATED static mockups, dark+light per sheet): 5 girih2, 6 kufic, 7 zellige, 8 muqarnas, 9 islimi, 10 crescent, 11 hex, 12 chevron. Files in /downloads/widgets/.
- Grounded in competitor research: Muslim Pro (emerald, dynamic per-prayer widget color), Athan (time-of-day palettes, teal+gold), Sajda (dark navy minimal), Quran.com (sepia minimal), Hisnii (soft cards).
- Fixed teal-on-teal highlighted-prayer time bug; re-rendered style 4 glass with gold time and sent corrected sheet to parent.
- Awaiting Mohamed's style picks; runtime implementation would be low-alpha vector (small APK impact).

## Style set selection (Dec 3)
- Mohamed delegated the pick. Research widened to 10+ apps (added Pillars, Tarteel, Muslim Assistant, Dhikr & Dua, premium dribbble work). Chosen 7-style set: 1 star (default, refined with gold header divider -> style-star-refined.png), 2 arabesque, 4 glass (fixed), 6 kufic, 7 zellige, 8 muqarnas, 12 chevron. Dropped: 5 girih (dup of 1), 10 crescent (motif reads as circles), 11 hex (generic), 9 islimi (weak contrast), 3 mashrabiya (first alternate). Reported to parent with grounded reasons; proposed Muslim Pro dynamic accent + Athan time-of-day as future settings.

## 1.1.21 — premium Islamic background styles + dynamic looks (Dec 3)
- Implemented the chosen 7 bg styles (star default, arabesque, plain, kufic, zellige, muqarnas, andalusian) as runtime-drawn SVG tiles on the .app-bg layer, dark+light variants follow effective theme; settings.bg_style picker in Settings > المظهر. Gold divider under .page-title (all but plain).
- Both Mohamed-approved extras (WhatsApp wamid ...NEMzMERFOTMA): accent follows current prayer (settings.accent_follows_prayer, default on; overrides --accent* from bridge.prayer() instants, 60s refresh) and time-of-day tint (settings.bg_time_of_day, default on; --bg-tod layer, dawn/day/sunset/night bands).
- Fixed dayOfYear DST bug (Cairo 23/25h days duplicated/skipped daily ayah; now UTC calendar math).
- Version 1.1.21 / versionCode 12001. Tests 224/224 REAL (incl. new bg-styles + dynamic-looks suites). APK signed (cert f3b6078e...e947b, updates in place), 57,608,428 B, sha256 6fc1c3a10af82f566d541f596585e526e847077697c30ade0c981af45c159788. Device run: NOT RUN (no emulator).
- gradle-wrapper.jar in tree is corrupt (pre-existing); built with ~/android/gradle-8.13 directly.

## 1.1.22 (Dec 3, 2026)
Premium features batch (Mohamed approved all 7): monthly imsakiya page (share image/copy text) + voluntary fasting tracker + mosque iqama (manual, offline) + tahajjud last-third (+qiyam card on prayer page) + rawatib/duha/tahajjud reminders (settings, default OFF) + persistent next-prayer notification (RuknPrayerTools plugin, ongoing notif with chronometer countdown) + auto-silent at adhan (ringer silent + scheduled restore; DND intent if granted). New libs: tahajjud.js, voluntary-fasting.js, iqama.js, imsakiya.js, prayer-tools.js. New Java: RuknPrayerToolsPlugin/PrayerAlertReceiver/SilentReceiver. Manifest: SCHEDULE_EXACT_ALARM + ACCESS_NOTIFICATION_POLICY + 2 receivers. Tests 243/243 REAL (TZ=Africa/Cairo). vite build ok. APK 57,610,136 B sha256 a3feb4435128c0534ddd6ff07baa2acdca6d51c02699fc59035dda4a1f6704db, versionCode 12002, same cert f3b6078e. Device run NOT RUN. Imsakiya PDF export deferred (image + text shipped).

## 1.1.23 (Dec 3, 2026)
Approved batch: imsakiya PDF export (pdf-export.js, zero-dep single-page A4 landscape, JPEG inside) + home-screen widgets w1 (RuknTimesWidgetProvider: six times 3x2 grid, next highlighted) + w2 (RuknNextWidgetProvider: compact next prayer + chronometer) + nav n1 (MobileNav.jsx: drawer with settings pinned top + every tab, customizable bottom bar up to 5 icons stored in settings nav_bottom_items so backup restores it). nav-items.js is the shared source for sidebar + drawer. Widget data auto-pushes every minute from syncPrayerTools (widgetPayload: times + next + iqama + hijri); RuknWidgetPlugin merges payloads (studio shape/ayah preserved) and broadcasts to all 3 providers. Tests 248/248 REAL (TZ=Africa/Cairo). vite build + sync-web ok. APK 57,617,364 B sha256 ee20755154be7531e48cefa9c7941ec2b6c9ba4197edb3ca6eff74164df88df8, versionCode 12003, cert f3b6078e. Device run NOT RUN (widgets, drawer, PDF tap, auto-push).

## 1.1.24 (Dec 3, 2026) — EMERGENCY black-screen fix + splash branding + pipeline fix
- Mohamed reported (1:22 PM, Galaxy A23): app opens to black screen, Taqwa icon at start.
- ROOT CAUSE 1 (crash): since 1.1.20 the Android bridge calendarApi() returned hijri/gregorian as objects {day,month,year,formatted}; renderer prints them directly (desktop contract is strings) → React error #31 unmounted the whole app at startup. Reproduced REAL with shipped 1.1.23 assets in headless Chrome (same black screen + exact error). Affected 1.1.20/21/22/23 — identical bundle in all four APKs. Fix: bridge returns strings (desktop shape: hijri "14 رجب 1447", gregorian yyyy/mm/dd, weekday) + renderer coerces via lib/cal-text.js at all 5 render sites so future drift degrades instead of crashing.
- ROOT CAUSE 2 (stale bundle): since 1.1.20 every APK shipped the SAME old bundle (index-DW0T7ong) — vite wrote renderer/dist but sync-web.mjs reads root dist/renderer, and the www→android-assets copy last ran before the new builds. The 1.1.21 styles, 1.1.22 features, 1.1.23 drawer/PDF were NEVER in any shipped APK. Fixed chain this release: vite build → rsync renderer/dist to dist/renderer → sync-web → manual copy www→android assets → verified bundle md5 matches inside the APK (index-YLK1umiZ).
- Branding: renderer logo.png/logo-2.png (public + src/assets) and drawable/rukn_splash_icon.png were still the Taqwa leaves art; replaced all 5 with resources/rukn-logo.png resized 256px (md5 3e841439f61b0d18cc496af851b5c850). Launcher icon was already Rukn gold.
- Verified REAL: full suite 253/253 (incl. new test/crashfix-1-1-24.test.mjs, 5 tests: bridge returns strings, calText shapes, no raw renders, version stamps, logo hashes). APK 57,715,554 B sha256 8a4abad52dfe7cd3c8c8806af7b45c143faa87fe3faf6d6ce49c508fdc5ee031, versionCode 12004, same cert f3b6078e...e947b. Headless-Chrome startup smoke test on the ACTUAL APK assets: no errors, home page renders with "23 جمادى الآخرة 1448 هـ" (the exact string that crashed). Device run (widgets, drawer, PDF tap) still NOT RUN.
