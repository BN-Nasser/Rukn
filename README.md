<p align="center">
  <img src="resources/icon.png" alt="Rukn logo" width="160" height="160" />
</p>

<h1 align="center">رُكن — Rukn</h1>

<p align="center">
  <b>The complete Quran, library and Khatmah companion for your desktop.</b><br/>
  Offline-first · Free and open source forever (GPL-3.0)
</p>

<p align="center">
  <a href="https://github.com/BN-Nasser/Rukn/releases/latest"><img src="https://img.shields.io/github/v/release/BN-Nasser/Rukn?color=%23d9b45b&label=Release" alt="Latest release" /></a>
  <a href="https://github.com/BN-Nasser/Rukn/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-success" alt="License: GPL-3.0" /></a>
  <a href="https://github.com/BN-Nasser/Rukn/releases"><img src="https://img.shields.io/badge/Platforms-Linux%20%7C%20Windows-teal" alt="Platforms: Linux and Windows" /></a>
  <a href="https://github.com/BN-Nasser/Rukn/releases"><img src="https://img.shields.io/github/downloads/BN-Nasser/Rukn/total?color=%23d9b45b&label=Downloads" alt="Total downloads" /></a>
  <a href="https://github.com/BN-Nasser/Rukn/stargazers"><img src="https://img.shields.io/github/stars/BN-Nasser/Rukn?label=Stars" alt="Stars" /></a>
</p>

<p align="center">
  <a href="https://github.com/BN-Nasser/Rukn/releases/latest"><b>Download Rukn 1.2.0</b></a>
</p>

---

Rukn is a premium, offline-first Islamic desktop application built with Electron + React. It puts the full Quran, its Tafsir, adhkar, prayer times, a 35,000+ item Islamic library and a complete Khatmah system on your computer — with no accounts, no tracking and no third-party servers. Everything runs locally, on your machine, forever.

> **The name:** *Rukn* means "cornerstone" — a firm pillar of faith to return to every day.

---

## What's new in 1.2.0

- **604-page Madani Mushaf** — a two-page RTL spread with a page-turn, plan themes and the full index; rendered today with the bundled Uthmani font (the QCF page-font pack is still pending its licence/distribution check)
- **A dedicated Khatmah tab** — ختمة with its own calendar, pace, group khatmahs and wird, one tap from the sidebar
- **Courses you can keep** — download lectures (video at your chosen quality, or audio-only) into a folder you choose, then play them locally inside Rukn, offline
- **Desktop widgets** — a widget studio with floating, always-on-top widgets (next prayer, wird ring, adhkar, tasbih and more), each copy with its own preset, illustrated scene, size and position
- **Stage 5 polish** — per-prayer iqama settings, fasting tracker, imsakiya with PDF export, a daily share card, home-layout customization and local backup/restore

Full notes, including honest limits: [CHANGELOG.md](CHANGELOG.md).

---

## Table of Contents

- [Features](#features)
- [Khatmah](#khatmah)
- [Download](#download)
- [Screenshots](#screenshots)
- [Development](#development)
- [Building and Packaging](#building-and-packaging)
- [Project Structure](#project-structure)
- [Security and Privacy](#security-and-privacy)
- [Contributing](#contributing)
- [Credits](#credits)
- [License](#license)

---

## Features

### The Quran

- **The complete Quran** — full text in the Uthmani script (King Fahd Complex edition), with adjustable font size and a comfortable reading mode
- **604-page Madani Mushaf** — read in a two-page RTL spread with a page-turn, exactly like the printed mushaf's pagination; rendered with the bundled Uthmani font today, with the QCF page-font pack pending its licence check
- **Index (الفهرس)** — jump to any surah (114) or juz (30) from the Quran page or from inside the reader
- **Reading your way** — spread, single page, or continuous scrolling; your choice is saved in Settings → القراءة and applies to every surah
- **Fullscreen reading** — read the Quran in true fullscreen on Windows and Linux: a premium "ملء الشاشة" button in the reader (or F11 / F, Esc to exit) hides the sidebar, title bar and all chrome, leaving only the reading content, the flip/scroll controls, the index button and a premium exit control; also available from Settings → القراءة
- **Audio recitation** — listen to the Quran with a choice of reciters, online streaming or local downloads for offline listening
- **Tafsir** — clear, contemporary Tafsir for every verse, shown right beside the verse
- **Quran radio** — live streaming of Quran radio stations

### Worship

- **Prayer times** — calculated locally on your device with 10 calculation methods; your location is never sent anywhere, and can be set manually or by GPS
- **Adhan** — audio adhan alert when prayer time begins, with the option to add your own adhan sound from your device
- **Adhkar** — morning and evening adhkar with reminders at the times you choose, in a premium gold design with a clear repeat counter and progress for every category and every dhikr
- **Hisn al-Muslim** — the Fortress of the Muslim: adhkar and supplications for every occasion, carefully revised, in a premium gold design with numbered chapters and audio recitation for every chapter
- **Tasbih** — a digital tasbih with daily, monthly and yearly statistics, plus your own custom adhkar
- **Qibla direction** — the bearing and distance to Makkah from your saved prayer location or manual coordinates, with a compass dial

### Courses, downloads and widgets

- **Course downloads with local playback** — save lectures at your chosen quality (or audio-only, in your chosen format) into a folder you pick in Settings → التنزيلات, then play them inside Rukn with no connection; downloaded lessons are badged in the course list
- **Desktop widgets** — floating widgets for the next prayer, prayer times, wird ring, adhkar, tasbih, qibla, Hijri date and more, in illustrated scene presets; every copy keeps its own design, size and position, and stays in sync with the app

### The Library

- **35,000+ items** — sermons, fatwas, books, Islamic history, questions and quizzes, all searchable with smart Arabic search (spelling correction, suggestions and BM25 semantic ranking across the whole library)
- **Fully offline** — the library ships with the app; no internet connection or download pipeline is needed

### Design

- **Eight premium themes** — Gold Dark (the default), Dark, Light, Emerald, Midnight, plus Deep Teal, Warm Rose and Soft Sand — switch between them from the Settings page
- **Beautiful, calm interface** — built for long reading sessions, day and night

### Privacy first

- All data is local: no accounts, no tracking, no third-party servers
- Automatic update check — Rukn checks the official GitHub repository for a new version and tells you when one is available

---

## Khatmah

Rukn includes a complete Khatmah system in its own dedicated tab (الختمة) — plan a full reading of the Quran, keep your daily wird, and never lose track.

- **Choose your Khatmah** — finish in 7, 15 or 30 days, or set a custom daily page amount
- **Two-step creation wizard** — first pick where to start (the beginning of the Mushaf or any juz 1–30), then pick either the duration (with a day stepper) or your daily amount (a quarter, a hizb, two hizbs, a juz, a juz and a hizb, a juz and a quarter, and more) — the app calculates your finish date and daily pages live as you choose
- **Current Wird page** — today's wird with its opening verse, from/to surah and page, juz, "Read the Wird" and "I Finished Reading" buttons, khatmah progress, and previous and coming awrad; the same wird also shows on the Home page with a "Continue the Wird" button, a premium counter of what is left today, and the full khatmah progress measure (percent, pages read / remaining, previous and coming awrad, ahead of or behind schedule) right inside the Current Wird card, so progress is visible without opening the Wird page
- **Read your wird from the Mushaf** — open today's wird directly in the Quran reader, in normal mode or in fullscreen ("اقرأ الورد بملء الشاشة"); while you read, a premium progress curve shows your position inside today's wird — pages read, pages remaining and percent — updating as you flip or scroll
- **Daily wird reminder** — a reminder at the time you choose, every day
- **Progress and streaks** — track your percentage, pages read and daily streak
- **Group Khatmah** — create a group Khatmah, share the 30 juz among friends and family, and see who has finished each juz; works fully offline, with JSON export and import
- **Missed-day catch-up** — if you miss a day, the remaining pages are automatically redistributed over the remaining days
- **Jump to the surah** — "Read the wird" jumps straight to the surah where today's wird begins
- **Friday Al-Kahf reminder** — a reminder card for Surah Al-Kahf every Friday
- **Personal and group Khatmahs at the same time** — run your own Khatmah and join group Khatmahs simultaneously

---

## Download

All releases: [GitHub Releases](https://github.com/BN-Nasser/Rukn/releases). Files are not digitally signed — Windows SmartScreen may show a warning.

### Windows

| Version | Link |
|---|---|
| **Portable** (no installation — unzip and run `Rukn.exe`) | [Rukn-1.2.0-Windows-Portable.zip](https://github.com/BN-Nasser/Rukn/releases/download/v1.2.0/Rukn-1.2.0-Windows-Portable.zip) |

### Linux

| Version | Link |
|---|---|
| **AppImage** | [Rukn-1.2.0.AppImage](https://github.com/BN-Nasser/Rukn/releases/download/v1.2.0/Rukn-1.2.0.AppImage) — then `chmod +x` |
| **deb** (Debian / Ubuntu) | [rukn_1.2.0_amd64.deb](https://github.com/BN-Nasser/Rukn/releases/download/v1.2.0/rukn_1.2.0_amd64.deb) |

Other Linux formats (rpm, Flatpak, Snap, tar.gz) can be built from source — see [Building and Packaging](#building-and-packaging).

### From source

> **Prerequisite: [Git LFS](https://git-lfs.com)** — the large data files (Quran, library, audio) are stored with Git LFS; without it the app will not work.

```bash
git lfs install                                   # once, on your machine
git clone https://github.com/BN-Nasser/Rukn.git
cd Rukn
npm install
npm start
```

---

## Screenshots

Every screenshot below is taken from the real Rukn 1.1.2 app — no mockups — in the default Gold Dark theme.

### Fullscreen reading — the reader in true fullscreen

![Fullscreen reading — Al-Baqarah, sidebar and title bar hidden](screenshots/rukn-1-1-2-reader-fullscreen.png)

*True fullscreen on Windows and Linux: the sidebar, title bar and all chrome hide, leaving only the reading content, the flip/scroll controls, the index button and the gold "خروج من ملء الشاشة" exit control. Enter with the "ملء الشاشة" button, F11 or F; exit with Esc.*

### Fullscreen wird reading — live progress curve

![Fullscreen wird reading — live progress curve](screenshots/rukn-1-1-2-wird-fullscreen-progress.png)

*Reading today's wird in fullscreen: the progress curve (منحنى تقدم الورد) shows your position inside the wird — pages read, pages remaining and percent — and moves as you flip or scroll.*

### Adhkar — premium gold redesign

![Adhkar — premium gold redesign](screenshots/rukn-1-1-2-adhkar.png)

*The Adhkar page redesigned in Rukn gold: a hero with counts and a Quranic verse, and premium category cards with a progress bar per category. No dhikr was changed — visual redesign only.*

### Adhkar — morning adhkar, dhikr cards and repeat counters

![Adhkar — morning adhkar category](screenshots/rukn-1-1-2-adhkar-category.png)

*Inside a category: dhikr cards with a gold number badge, a premium repeat counter ("المتبقي: X من Y") with its own progress bar, and a section progress header.*

### Hisn al-Muslim — premium gold redesign

![Hisn al-Muslim — premium gold redesign](screenshots/rukn-1-1-2-hisn.png)

*Hisn al-Muslim redesigned in Rukn gold: a hero with counts and a verse, and numbered chapters with audio recitation for every chapter.*

### Settings — reading: fullscreen option

![Settings — reading settings, fullscreen option](screenshots/rukn-1-1-2-settings-reading.png)

*Settings → القراءة: single-page reading (scroll down or flip with the side arrows) and the fullscreen row — "فتح المصحف بملء الشاشة" with the F11 / F / Esc shortcut hint.*

### Home — Gold Dark (default theme), with the Current Wird card

![Home — Gold Dark theme, Current Wird card](screenshots/rukn-1-1-1-home-progress.png)

*The Home page: the Current Wird card with "Continue the Wird", a counter of the pages left today, and the khatmah progress measure — percent, pages read / remaining, previous and coming awrad, and ahead of / behind schedule.*

### Current Wird — today's wird, gold theme

![Current Wird page](screenshots/rukn-1-1-wird.png)

*Today's wird with its opening verse, from/to surah and page, juz, "Read the Wird" and "I Finished Reading" buttons, and khatmah progress with previous and coming awrad.*

### Khatmah — two-step creation wizard, step 1: where to start

![Khatmah wizard — step 1](screenshots/rukn-1-1-khatmah-wizard-step1.png)

*Step 1: start from the beginning of the Mushaf or from any juz (1–30).*

### Khatmah — wizard step 2: duration

![Khatmah wizard — step 2, duration](screenshots/rukn-1-1-khatmah-wizard-step2-duration.png)

*Step 2, by duration: a day stepper and 7 / 15 / 30-day shortcuts, with your daily amount calculated live.*

### Khatmah — wizard step 2: daily amount

![Khatmah wizard — step 2, daily amount](screenshots/rukn-1-1-khatmah-wizard-step2-amount.png)

*Step 2, by daily amount: a quarter, a hizb, a juz, two hizbs, a juz and a quarter, and more — the finish date is calculated automatically.*

### The Mushaf — single-page scrolling view

![Mushaf — single-page scrolling view, Al-Baqarah](screenshots/rukn-1-1-quran-single.png)

*Surah Al-Baqarah in the Uthmani script, single-page scrolling view.*

### The Mushaf — single-page flip view

![Mushaf — single-page flip view, Al-Baqarah](screenshots/rukn-1-1-1-quran-flip.png)

*The same surah in single-page flip view, with side arrows to turn the one page.*

### The Quran — all 114 surahs

![Quran — all 114 surahs](screenshots/rukn-1-1-quran-index-surahs.png)

*Every surah with its name, revelation type and verse count — switch to the 30 juz with one tap.*

### The Quran — all 30 juz

![Quran — all 30 juz](screenshots/rukn-1-1-quran-index-juz.png)

*The juz index, with the page range of every juz.*

### The reader index — surahs and juz inside the reader

![Reader index](screenshots/rukn-1-1-quran-reader-index.png)

*The index (الفهرس) inside the reader: jump to any surah or juz without leaving your reading.*

### Prayer times — Cairo, with a live countdown

![Prayer times — Cairo](screenshots/rukn-prayer.png)

*Prayer times calculated locally on your device, with a live countdown to the next prayer.*

### Settings — eight premium themes and reading settings

![Settings — eight premium themes and reading settings](screenshots/rukn-1-1-settings-themes.png)

*Eight switchable themes — Gold Dark (default), Dark, Light, Emerald, Midnight, Deep Teal, Warm Rose and Soft Sand — plus the reading settings: scrolling or flip pages, single page only, and fullscreen reading (F11 / F, Esc to exit).*

---

## Development

Requirements: **Node.js 20+**, **npm** and **Git LFS**.

```bash
npm install                # install dependencies
npm run dev                # development environment (Hot Reload) — Vite + Electron
npm test                   # run the tests (64 tests)
```

> The library ships complete inside `resources/library/`: it is copied into the user data folder automatically on first run — no internet and no build pipeline needed.

---

## Building and Packaging

> Every packaging command builds the interface (React) automatically first, then packages — output goes to `dist/`.

```bash
npm run pack:linux         # AppImage + deb + rpm + flatpak + tar.gz
npm run pack:snap          # Snap only (requires snapcraft + LXD)
npm run pack:win           # Windows: Setup.exe (NSIS) + Portable
npm run pack:win:portable  # Windows Portable only
npm run pack:mac           # macOS (must be built from macOS or CI)
```

More detailed commands: `pack:appimage` · `pack:deb` · `pack:rpm` · `pack:flatpak` · `pack:pacman` · `pack:tar` · `dist` (for the current platform) · `clean`.

### Requirements per platform

| Package | Extra requirements |
|---|---|
| **deb / rpm** | `libxcrypt-compat` on Fedora/RHEL (provides `libcrypt.so.1` for fpm) |
| **Flatpak** | `flatpak` + `flatpak-builder` + the `org.freedesktop.Platform//24.08` runtime and `Electron2.BaseApp//24.08` base |
| **Snap** | `snapcraft` + `LXD`; on Fedora, add `lxdbr0` to the trusted zone in firewalld, otherwise the container hangs on "Timed out waiting for networking" |
| **Windows (from Linux)** | Wine (to embed the icon and version info) — not needed when building from Windows itself |
| **pacman** | `makepkg` — requires Arch Linux or CI |

> **Fedora note:** `/tmp` is a tmpfs and can fill up with the size of the library — use `TMPDIR=/var/tmp npx electron-builder --linux …` if packaging fails with `Disk quota exceeded`.

---

## Project Structure

```
├── electron/            ← Backend (ESM)
│   ├── main.mjs           Entry point: startup, tray, update checks
│   ├── preload.cjs        Isolated bridge → window.rukn
│   ├── core/              Pure logic: paths, Arabic search (BM25), library…
│   ├── services/          Domain services: prayer, adhan, updates, reminders…
│   ├── ipc/               IPC handlers (validation + rate limiting)
│   └── window/            Window + rukn:// protocol
├── renderer/             ← Interface (React 19 + Vite) — 21 pages, RTL, eight themes
├── resources/            ← Bundled assets: Quran, library, adhkar, sounds (Git LFS)
│   ├── icon.png           Rukn app icon (1024×1024)
│   └── rukn-logo.png      Rukn logo for documentation (512×512)
├── screenshots/          Documentation screenshots
├── test/                 ESM tests (node --test)
└── scripts/              dev.mjs (development environment)
```

---

## Security and Privacy

- `contextIsolation: true` + `sandbox: true` + `nodeIntegration: false`
- The interface communicates only through the narrow `window.rukn` bridge
- HTTPS enforced, response size limits, atomic file writes
- Your data is never sent anywhere: the library, tasbih counts, coordinates and settings are all local

---

## Contributing

Contributions are welcome! You can:

- Report a bug or suggest a feature via [Issues](https://github.com/BN-Nasser/Rukn/issues)
- Contribute code via [Pull Requests](https://github.com/BN-Nasser/Rukn/pulls)

Before starting: run `npm test` and make sure all tests pass.

---

## Credits

Rukn is free software under the GPL-3.0 licence. See `LICENSE` and `debian/copyright` for the full copyright notices.

Quran text and the Madinah mushaf page layout (604 pages): King Fahd Complex for the Printing of the Holy Quran / Quran Foundation. The QCF v2 page fonts are not bundled; the reader uses the bundled Uthmani font and is ready to load the QCF fonts under their own licence once obtained from the Quran Foundation font distribution.

- Repository: [github.com/BN-Nasser/Rukn](https://github.com/BN-Nasser/Rukn)
- Releases: [GitHub Releases](https://github.com/BN-Nasser/Rukn/releases)

---

## License

This project is licensed under the **[GNU General Public License v3.0](LICENSE)** — free and open source forever.

> This app is an ongoing charity (sadaqah jariyah) for everyone who contributed to it or shared it — please keep us in your prayers.
