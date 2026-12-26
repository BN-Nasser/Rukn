# Changelog

All notable changes to Rukn are documented here, in English.

---

## [1.3.1] - 2026-12-26 — Phone fit and restored program books

### Fixed

- **Compact, phone-fitting layout.** Phone screens now use tighter spacing so more content fits without crowding.
- **Built-in program books restored.** The 222 built-in program books are available again.

## [1.3.0] - 2026-12-26 — In-app updates, update notifications and Android home-screen widgets

### ✨ Added

- **Premium in-app updates on desktop and Android.** Rukn checks the
  official GitHub Releases feed on launch and then at the cadence chosen
  in Settings (6 hours / daily / weekly, daily by default), shows a
  simple premium dialog with the new version, size and release notes,
  downloads the correct package inside the app with a progress bar and
  cancel, verifies its size and SHA-256 digest, then installs it.
  "Later" snoozes for a day and "Skip this version" silences that
  version only. Snap installs show honest `snap refresh rukn` guidance
  instead of a fake install, because Snap refreshes itself.
- **Update notifications outside the app.** On desktop, a system
  notification appears when an update is found while Rukn sits in the
  tray; on Android, a native background check (AlarmManager, re-armed
  after reboot) posts a notification even when the app is closed.
  Tapping either notification opens Rukn on the update dialog. Each
  version notifies at most once.
- **Android home-screen widgets**: next prayer with countdown, morning /
  evening adhkar, and khatma/wird progress — charcoal-slate with amber
  accents, refreshed by the app and every 30 minutes, tapping opens the
  matching screen. For mobile in-app updates to work, each GitHub
  release must attach the Android APK next to the desktop packages
  (see docs/UPDATES.md).

---

## [1.3.0] — Electron 45 upgrade

### 🛠️ Fixed

- **Electron upgraded from 43.5.1 to 45.8.2**, bringing the app onto a
  currently supported Electron line with the latest security fixes.
  The sandboxed preload, clipboard bridge and encrypted session
  storage were verified against the Electron 44/45 breaking changes;
  the full test suite, production build and a visual check of every
  main tab pass with no feature removed.

---

## [1.3.0] — Smaller bundle: moment replaced by built-in Intl

### 🛠️ Fixed

- **The moment, moment-timezone, moment-hijri and
  moment-duration-format libraries are gone.** Hijri dates now use the
  platform Intl Umm al-Qura calendar, timezone civil dates and clock
  formatting use Intl.DateTimeFormat, and the countdown is plain
  arithmetic — cutting about 800 KB from the renderer bundle with no
  feature removed. Prayer instants and Hijri dates were verified
  against the previous output across cities, dates and timezones;
  prayer computation is now also independent of the device timezone
  (previously a device west of UTC could shift the computed day).

---

## [1.3.0] — Dynamic prayer-period hero with the next prayer inside its frame

### ✨ New

- **The Home hero is now dynamic by prayer period**: Fajr, sunrise,
  Dhuhr, Asr, Maghrib and Isha — tied to the calculated prayer times
  for your location (night/Isha before Fajr, clock fallback with no
  location): the period sky, its glow and stars, a sun disc that rises
  from Fajr to Dhuhr and sets toward Maghrib, and a crescent and stars
  at Isha. The greeting changes with the period (good morning / good
  day / blessed times / good evening) with a badge such as "Maghrib
  time · at sunset", switching automatically every 30 seconds. Period
  colors blend with the theme tokens, so choosing a theme still
  recolors every surface including the hero, and light themes get calm
  cream versions of the same sky. The hero background chosen in
  Settings is unchanged and its picker stays in Settings only.
- **The next prayer is integrated directly into the main hero frame**:
  no separate card, rectangle or frame around it — "Next prayer", the
  "All prayer times" button, the name and time in large type, the
  live "remaining" countdown and today's five prayer-time chips with
  the next one highlighted, all on the period scene itself. Premium
  default Home as it was: no search and no browse/shortcut icons
  (browse is optional from Settings), the khatma card and flexible
  wird unchanged, and the charcoal/amber default and original icon
  untouched.

---

## [1.3.0] — Clean mushaf previews: no ayah markers, no surah names, empty color banner

### 🛠️ Fixed

- **"Mushaf display design" and "Mushaf color" previews are now
  clean**, at Mohamed's request: in the four design cards the
  ayah-marker icons (the numbered circles) and the surah name were
  removed — both were unnecessary — leaving the elegant lines that
  show the layout, the real tool icons, each design's side cards and
  the surah panel shape, with a soft gold line where the name would
  be. In the five color cards no surah name is written anywhere,
  neither in the miniature page header nor inside the banner: the
  ornamented banner shows its shape only, empty inside. This applies
  in Settings → Appearance → Reading and in the reader sheet alike;
  the design/color split, saved choices and charcoal/amber default
  are unchanged, and the reader itself is untouched: real text and
  the banner with its real name on actual pages.

---

## [1.3.0] — Surah banner in color previews, no surah names in design previews

### 🛠️ Fixed

- **The ornamented surah-name banner is back in the "Mushaf color"
  cards**, at Mohamed's request: the five cards (dark, white, golden
  cream, light blue, olive) in Settings and the reader sheet were
  showing a plain rectangle with a surah name instead of the golden
  ornamented banner. The preview and the reader now use the same real
  banner component (interlace, crescent, rosette and cartouche),
  recolored with each color's tokens, with the elegant preview lines
  and no Quranic text as before, so the preview can never fall back
  to a rectangle again. The design/color split and saved choices are
  unchanged.
- **"Mushaf display design" previews without surah names**, at
  Mohamed's request: the four design cards in Settings and the reader
  sheet now show the layout shape only — elegant lines, the surah
  panel shape, tool icons and side cards — with a soft gold line and
  no name where the surah name would be.

---

## [1.3.0] — Four mushaf display designs to choose from

### ✨ New

- **"Mushaf display design" in Settings → Appearance → Reading**: the
  four designs shown to Mohamed are now real choices with a live
  preview, and the user picks: **Luxury Madani print** (cream, double
  gold frame, side cards), **Charcoal/amber night** (the default,
  matching the app's charcoal theme; side toolbar and vertical
  progress), **Golden mihrab** (ornamented ivory, surah medallion,
  progress ring), **Modern glass focus** (two separate glass pages,
  floating chips). The choice is saved and applied immediately, and
  it is also in the reading settings and the "Mushaf design, color
  and background" sheet inside the reader.
- Side cards and tools run on real data (surah, juz, pages, progress
  percent) with real buttons (index/search/bookmark/notes), and they
  hide in focus mode or when the side space is too narrow so they
  never cover the page. The mushaf text, script and fonts are
  untouched in every design.
- **Design is completely separate from color** (Mohamed's request):
  "Mushaf display design" chooses shape and layout only, and "Mushaf
  color" is its own independent choice in Settings and inside the
  reader — all five colors (dark, white, golden cream, light blue,
  olive) work with all four designs, and changing one never changes
  the other or the background. The design preview is a miniature of
  the reader with each design's real tool icons and side cards,
  drawn in the current mushaf color so the difference between design
  and color is clear.
- **Preview cards with no Quranic text** (Mohamed's request): the
  preview with real text was crowded, so it became elegant lines of
  varying lengths, ayah-end marker rings, the surah panel shape and a
  decorative line where the basmala would be — shape, layout, icons
  and side cards only, in Settings and the reader sheet, for both
  design and color cards. The lines are drawn in the current mushaf
  color and change with it; the reader itself keeps the real text.

---

## [1.3.0] — Smaller balanced hero, charcoal actually applied

### 🛠️ Fixed

- **The Home hero card is smaller and balanced, as Mohamed approved**:
  about 633×178 instead of 717×178 at 1600 wide, hero height 204,
  the five prayer-time chips in one row, and a wider greeting area
  facing the next-prayer card (the same reference-image design: next
  prayer, name and time, remaining, "All prayer times").
- **Green will not reappear for anyone on the old default**: anyone
  still on the old "dark gold" default moves once to
  "charcoal-slate and amber-copper", and if they later choose any
  theme, their choice stands. The splash screen draws the saved
  theme itself from the first moment.
- **The title-bar search bar is hidden on Home** and present on other
  pages; the hero background picker stays in Settings only.
- **The website is now charcoal and amber like the app**: background,
  surfaces, text and amber from the app theme, green removed from the
  home and privacy pages, and the verse, all sections and the
  original icon unchanged.

---

## [1.3.0] — The icon is back as it was

### 🛠️ Fixed

- **The app icon is back to the original, at Mohamed's request**: the
  original logo returned to the splash screen, sidebar, title bar,
  lock screen, mobile, the About page, the website favicon and the
  Android adaptive icon, and the mihrab/crescent icon and its
  generator script were removed. The binary icon files (ico/icns/png,
  splash, Android launcher) had never actually changed on GitHub, so
  they are the originals as they were. Everything else (hero, themes,
  Home) is untouched.

---

## [1.3.0] — Premium Home: today and tomorrow wird and khatma progress

### ✨ New

- **Default Home is now for your daily worship only**: the next
  prayer, and the wird/khatma card with today's wird, **tomorrow's
  wird starting tomorrow**, and khatma progress with a ring, a bar
  and the expected finish date, plus adhkar for the time
  (morning/evening/sleep by prayer times), continue reading from the
  last position, and the today card. **"Browse the app" is hidden by
  default** and can be enabled optionally from Settings → Appearance
  → Home sections, and the six shortcut cards are permanently
  removed. The sidebar footer is a brand panel with your khatma
  summary and today/tomorrow wird, and every surface follows the
  chosen theme.

---

## [1.3.0] — Home without the shortcut cards

### 🛠️ Fixed

- **The six shortcut cards were removed at Mohamed's request**:
  current wird, tasbih, qibla, Hisn al-Muslim, prayer times and
  adhkar are no longer pinned cards under the sidebar, and the four
  duplicates in the "Browse the app" grid were removed too, leaving
  a full 5×2 grid. The features themselves are untouched: wird in the
  wird card and Khatma tab, adhkar/Hisn al-Muslim/tasbih in the
  Adhkar tab, prayer times and qibla in the Prayer tab and the
  next-prayer card. The sidebar is balanced with a calm brand panel
  and distributed nav rows instead of a void, and every surface
  follows the chosen theme.

---

## [1.3.0] — Default theme: charcoal-slate and amber-copper

### ✨ New

- **"Charcoal-slate and amber-copper" is now the default theme** for
  new installs and anyone who has not chosen a theme yet; anyone who
  already chose a theme keeps their choice unchanged. The theme
  recolors every surface: next-prayer card, sidebar, cards, buttons,
  tabs, Settings, Prayer, Adhkar, Library, Courses, Knowledge,
  Khatma and mushaf chrome, while adhkar scene artwork keeps its
  colors.
- **Five extra premium themes in Settings → Appearance** alongside
  the original eight: navy and champagne gold, mushaf ivory and
  golden brown, burgundy and rose gold, royal indigo and silver
  gold, desert sand and clay — each with a live preview, recoloring
  the whole app.

---

## [1.3.0] — Cleaner Home: no search bar

### ✨ New

- **The search bar was removed from Home** at Mohamed's request (it
  looked bad) — search remains as it was in the rest of the app.
- **The main card matches the reference image** (Mohamed's latest
  instructions): the next prayer and its time, the live countdown, a
  row of today's five prayer-time chips with the next one highlighted
  in gold, and an "All prayer times" button that takes you to the
  Prayer tab. The hero is balanced between the greeting and the card
  with no void.

---

## [1.3.0] — Hero background picker in Settings only

### 🛠️ Fixed

- **The "Hero background" button and panel were removed from Home**:
  choosing the Home hero background is now from Settings → Appearance
  only, and the seven designs, saved choice, theme and hero content
  are unchanged, with nothing deleted.

---

## [1.3.0] — Home main card in the reference next-prayer design

### ✨ New

- **The main card now matches the reference design exactly**: a deep
  emerald card (cream in the light/sand theme) with "Next prayer" and
  the pill "All prayer times" button, the next prayer's name and time
  in large type, the live "remaining" countdown, and below it a row
  of pill chips for today's five prayer times with the next prayer
  highlighted by a gold frame. The rejected shape was removed: the
  side "Today's times" panel and the "percent elapsed since the
  previous prayer" bar. The greeting, date and quick buttons sit
  beside the card with no void, the seven hero backgrounds still work
  with their picker in Settings only, and there is no search bar on
  Home.

---

## [1.3.0] — Lecturer and course photos restored, Amjad Samir is an engineer

### 🛠️ Fixed

- **Person photos and course covers are back**: the images existed in
  `resources/courses-avatars` and `resources/courses-covers` (3
  person photos + 99 course covers) but were never packaged with the
  app nor shown by the UI, so cards fell back to initials and remote
  images. They are now built with the UI itself (desktop, web and
  mobile, working offline), the person photo on program course cards
  and the person page, the local course cover first and then the
  remote image, with initials as a graceful fallback if an image
  fails.
- **Eng. Amjad Samir is an engineer**: his name and title are now
  "Eng. Amjad Samir / Engineer" (written under his name on the card
  and page), his avatar initial matches his photo and its fallback,
  and he has no "Sheikh" title anywhere in the catalog or lecture
  titles.

---

## [1.3.0] — Selectable Home hero backgrounds

### ✨ New

- **Seven Home hero backgrounds** chosen from Settings → Appearance
  only and saved automatically: mihrab and lantern, geometric star,
  dunes and crescent, ornamented manuscript, arcade of arches, olive
  garden, and calm minimal — genuinely different designs, calm and
  muted, adapting to the theme: cream like mushaf paper in
  light/sand themes and muted dark in night. All app backgrounds
  remain as they were, with nothing deleted.
- **The hero is now three balanced zones with no void in the
  middle**: greeting, Hijri and Gregorian dates and quick buttons
  (today's adhkar / today's wird); the next prayer with countdown and
  a progress bar for the time since the previous prayer; and today's
  five prayer times in their own column with the next one
  highlighted.

---

## [1.3.0] — The theme recolors every surface

### ✨ New

- **The hero in the cream light theme is now cream**: a mushaf-paper
  surface with dark emerald text, dark gold and a subtle arch/mosque,
  with the next prayer, countdown and prayer-time chips readable —
  instead of the dark green that clashed with the cream. The same
  treatment applies to the prayer hero, khatma banner, adhkar,
  fullscreen adhkar and book readers, sidebar, sheets, folder chips
  and download buttons: `--feature-*`/`--scene-*`/`--reader-*` tokens
  per theme, with gold darkening in light mode for contrast. The dark
  theme is unchanged, and night/turquoise/rose heroes keep their own
  color. Choosing a light theme switches the default mushaf color to
  golden cream and vice versa (a deliberate white/blue/olive choice
  stands). Adhkar scene cards, background previews and widgets are
  intentional artwork and stay as they are.

---

## [1.3.0] — Home: next prayer and a calm time-based background

### ✨ New

- **Next prayer in the top hero card**: name, time, live countdown
  and today's five prayer times, instead of a void — and with no
  location set, an explicit invitation to set the location appears.
- **A calm default background by time of day**: a deep green gradient
  and a transparent eight-point geometric star (3–5%) that changes
  with Fajr, forenoon, Maghrib and night by the prayer times; the
  mosque is in the hero card only. All 21 old backgrounds remain in
  the picker as they were, and the greeting always matches the time.
  The light theme is warm cream like mushaf paper.
- **Bottom page padding** so the player bar never covers content and
  the last icon row is never clipped; side navigation for wide
  screens and the bottom bar for mobile only, with the narrow sidebar
  icons visible again.
- **One filled gold button (the wird)** and the rest gold-outlined;
  mushaf/wird/khatma icons are distinct with a purpose note under
  each card, and all icons are gold. Desktop widgets live in Settings
  only.
- **The Hijri date appears once** (the hero) and numbers are unified
  (1448 AH · 2026); small gray text is larger with higher contrast.

---

## [1.3.0] — Large empty voids removed from every tab

### ✨ New

- **Dense layouts that fill the window**: content at full width up to
  1480px, and the hero spread across the width (title and arch at the
  start, lantern at the far end) instead of a narrow column in the
  middle with voids on the sides.
- **Cards sized to their content in more columns**: Adhkar 3 columns,
  Knowledge 3 uniform columns without stretching, Courses 4 columns,
  the surah index 5 columns, and Library, Khatma and Settings
  narrower and denser.
- **Prayer**: under the location settings, quick links (imsakiya,
  voluntary fasting, qibla, halal maps) and upcoming Hijri occasions
  instead of the bottom void.
- **Background picker**: a full-width grid with no clipping or
  crowding.

---

## [1.3.0] — Sub-tabs, favorites and custom tabs

### ✨ New

- **Courses with clear sub-tabs**: "Program courses" (first and
  default), then "My additions", then "Favorites", which gathers
  favorite books and courses (a heart on any card) in one place.
  Library follows the same model: Program books / My books /
  Favorites.
- **Custom tabs for books and courses**: the owner makes a private
  tab or a program tab for all users; a user makes a private tab or
  requests publishing it, and on owner approval it becomes part of
  the program automatically. Permission is enforced on the server
  (Supabase RLS + Trigger in `20261224030000_rukn_custom_tabs.sql`),
  and owner tools are hidden from everyone else.

---

## [1.3.0] — Program courses and books first, and course vs playlist

### ✨ New

- **Program courses / program books first** — the Courses tab opens
  on the "Program courses" section with "My courses and playlists"
  below it, and Library opens on the "Program books" tab before "My
  books". The old naming was removed from the whole UI and replaced
  with the "program" wording.
- **A course is not a playlist** — a course: one ready-made playlist
  link and the app fetches all its videos automatically, with the
  option to add a lecture from another source anywhere during review.
  A playlist: the user builds it video by video, each with its own
  link from anywhere.

---

## [1.3.0] — User courses and playlists and owner additions

### ✨ New

- **My courses and playlists** — any user can add a **course or
  playlist** from a link (YouTube/Telegram/SoundCloud/the lecturer's
  site): **private to them only** (their device + their backup) or
  **shared in the program after owner approval**, with a notification
  of approval or rejection and its reason. A video link inside a
  playlist (`list=`) is detected and offers fetching the rest of the
  playlist and choosing all, a range, or specific lectures.
- **Lecture review screen** before saving/publishing/approval: edit
  each lecture's name, reorder by dragging or by position number,
  delete, add a missing lecture from any source (even another
  playlist) at any position, and check every link with broken ones
  flagged.
- **Owner management** (a hidden Settings tab + tools in Courses):
  add a new lecturer and a course that **publishes immediately**,
  edit/delete/reorder lecturers and courses, a share review queue
  with full editing before approval, and export the program catalog.
  Cross-user publishing runs through Supabase (RLS + moderators) or a
  JSON catalog — `docs/COURSES.md`.

---

## [1.3.0] — User books and program books

### ✨ New

- **My books and program books** — a new Library section: add your
  book (PDF/EPUB/TXT, title, author, category, summary and cover
  color) into your own folders (create/name/color/icon/order/drag to
  move) and read it inside the app. A **private** book stays on your
  device and auto-uploads to the `Rukn/books` folder in your Google
  Drive once connected (sync and backup in `Rukn/sync` in the same
  folder). **Sharing in the program** goes to the app owner's review
  queue first, and only after approval does the book appear in
  program books for download and reading — even for a guest with no
  account — with reports, approval notifications and unified search
  across books and the library. On approval the owner chooses: the
  user's folder or a ready shelf, and manages program shelves and
  moves books between them (tools hidden from other users, protection
  on the server via RLS). The free one-time setup is in
  `docs/BOOKS.md`; without it everything is local, honestly stated.

---

## [1.3.0] — Free hybrid sync

### ✨ New

- **Account and sync** — the first Settings tab: sign in with Gmail
  or GitHub (Supabase Auth + PKCE) and sync light data only between
  desktop and Android: settings, prayer settings, khatma progress,
  bookmarks, adhkar counters, reading position and goals. Notes,
  downloads and videos never leave the device. Automatic sync +
  offline queue + conflict merging (newest wins, adhkar counters by
  maximum), with every user protected by Row Level Security. The
  one-time setup is in `docs/SYNC.md`; without it the app is fully
  local and says so honestly.
- **Second tier (optional): your Google Drive** — ayah notes, custom
  adhkar, background choices and the full backup in a hidden
  `appDataFolder` with the `drive.appdata` scope only, with real
  quota handling, per-section switches and disconnect/delete. The
  first tier also grew: fasting/prayer/charity/deeds logs and custom
  adhkar with correct merging.

---

## [1.2.1] — 2026-12-23

### ✨ New

- **Next-prayer widget in two variants** — the same approved scene
  panel, with the background changing by the next prayer (Fajr,
  sunrise, Dhuhr, Asr, Maghrib, Isha); choose the variant in the
  widget studio or the widget window settings, and each copy saves
  its variant independently:
  - **Next prayer only** — the prayer name large over the scene, with
    a bottom bar holding the countdown and adhan time in glowing gold
    type.
  - **Next and all prayers** — the same panel and scene, with tiles
    for the six prayer times below and the next prayer highlighted
    with a glowing gold frame.
  - Live real data: the next prayer, a countdown from the actual
    adhan moment, the adhan, and the location name if set.

---

## [1.2.0] — 2026-12-23

A major release: the complete Madani Mushaf, a dedicated Khatmah tab,
course downloads with local playback, illustrated desktop widgets, and
Stage 5 polish across the app.

### ✨ New

- **604-page Madani Mushaf** — a two-page RTL spread (right and left
  as in the printed mushaf) with a page-turn, plan themes, and a full
  surah/juz index.
- **A dedicated Khatmah tab** — khatma calendar and pace, group
  khatmahs and the daily wird in their own main tab, instead of being
  buried inside other pages.
- **Course downloads with local playback** — download a lecture as
  video at your chosen quality or audio-only in your chosen format,
  into a folder you pick in Settings → Downloads, then play it inside
  Rukn offline. Downloaded lessons carry a clear badge in the course
  list.
- **Desktop widgets** — a full widget studio: next prayer with a live
  countdown, prayer times, wird ring, adhkar, tasbih, qibla, Hijri
  date and more, as floating windows over the desktop with
  illustrated scenes (dusk sky, crescent, a mosque skyline with lit
  windows, dunes). Every copy keeps its own settings: design, scene,
  size and position, synced to the app's real data.
- **Per-prayer iqama settings** — minutes after adhan or a fixed
  time, per prayer, shown in the times list, the next-prayer card and
  widgets.
- **Fasting tracker and imsakiya** — log today's fast and its streak;
  a monthly imsakiya exportable as PDF.
- **Daily share card** — a designed card with today's times and wird,
  saved as an image to share.
- **Home customization and local backup** — arrange the home cards
  your way, and save a backup of your data to a folder you choose and
  restore from it.
- **Cleaner navigation** — focused main tabs: Home, Mushaf, Adhkar
  (including Hisn al-Muslim), Prayer, Khatmah, Library (including
  Courses), Settings — with full-scene adhkar cards and no empty
  voids.

### ⚠️ Honest limits in this release

- **The Mushaf currently renders with the bundled Uthmani font.** The
  QCF page-font pack (the page-exact Madani mushaf fonts, letter for
  letter) is not bundled yet, pending a check of its licensing and
  distribution terms; the text itself is untouched and the 604-page
  pagination stands.
- **The Windows build is produced on GitHub Actions and has not yet
  been user-tested on a real Windows machine.** If you hit a problem,
  please open an issue in the repository.
- Release files are not digitally signed; Windows SmartScreen may
  warn on first run.
