# Rukn — Microsoft Store asset checklist

Checked 2026-11-30 against the real files in `~/workspace/rukn/source/`.
Sizes are the exact ones Microsoft / electron-builder require.

## 1. Source icon — READY

| File | Size | Status |
|---|---|---|
| `resources/icon.png` (gold open book, "Rukn", dark background) | 1024×1024 PNG | ✅ READY — source for every tile below |

## 2. MSIX package tiles — GENERATED ✅

Location in the repo: `resources/appx/` (buildResources `resources` + `/appx`).
Generated 2026-11-30 from `resources/icon.png` with PIL (Lanczos).
Wide tile and splash screen: icon centred on the matching dark
background `#1e1d22` so the full gold mark is preserved.

| File | Size | Required? | Status |
|---|---|---|---|
| `resources/appx/StoreLogo.png` | 50×50 | Yes | ✅ Generated (3,574 B) |
| `resources/appx/Square150x150Logo.png` | 150×150 | Yes | ✅ Generated (23,067 B) |
| `resources/appx/Square44x44Logo.png` | 44×44 | Yes | ✅ Generated (2,903 B) |
| `resources/appx/Wide310x150Logo.png` | 310×150 | Yes | ✅ Generated (24,058 B) |
| `resources/appx/BadgeLogo.png` | 24×24 | Optional | ✅ Generated (1,055 B) |
| `resources/appx/LargeTile.png` | 310×310 | Optional | ✅ Generated (75,856 B) |
| `resources/appx/SmallTile.png` | 71×71 | Optional | ✅ Generated (6,408 B) |
| `resources/appx/SplashScreen.png` | 620×300 | Optional | ✅ Generated (75,417 B) |

If a tile is ever missing, electron-builder substitutes a default asset —
but with these files present the Store package uses the real gold branding.

## 3. Store listing images (uploaded in Partner Center, not in the package)

| Asset | Size | Status |
|---|---|---|
| App tile icon (1:1) | **300×300 PNG** | ✅ Generated — `windows-stores/msstore/assets/store-tile-300.png` (72,377 B); copy also at `docs/microsoft-store/assets/store-tile-300.png` in the repo |
| Desktop screenshots | **≥1366×768 PNG, 1–10 per language** | ⚠️ **STALE — must be re-captured from 1.1.13** (see §4) |
| Super hero art (16:9, optional) | 1920×1080 or 3840×2160, no text in the bottom third | ❌ MISSING — make from a 1.1.13 screenshot + gold branding before submission (optional but recommended) |
| Store logos override (optional) | 1080×1080 or 2160×2160 | ❌ Not needed — the 300×300 tile + package tiles cover it |

## 4. Screenshots — what exists vs what is needed

**Needed:** 8 fresh screenshots from **Rukn 1.1.13**, 1920×1080 preferred
(1440×900 also passes the ≥1366×768 minimum), one per feature:

1. Home (with wird progress) — 2. Quran reader — 3. Khatmah / wird —
4. Adhkar — 5. Prayer times — 6. Books / library grid —
7. Seer (biography) — 8. Courses

**What exists in `screenshots/` (75 files):**
- 52 files are ≥1366×768 (mostly 1440×900, some 1432×896) — size-OK.
- 23 files are too small for the Store (1100×700, 1280×800, 360×480…)
  — do NOT upload those.
- **All 75 are STALE: the newest are from 1.1.8; none show 1.1.12 or
  1.1.13.** The UI changed a lot since (premium fill, no voids, gold
  theme, fullscreen focus mode). Uploading them would misrepresent the
  app and could fail certification for misleading screenshots.

Best size-OK candidates to re-capture the same screens from (not to
upload as-is): `rukn-1-1-8-books-grid.png`, `rukn-1-1-8-reader.png`,
`rukn-1-1-7-seer-prophet.png`, `rukn-1-1-5-prayer.png`,
`rukn-1-1-3-khatmah.png`, `rukn-1-1-3-quran-reader.png`,
`rukn-1-1-5-home.png`, `rukn-1-1-5-adhkar-gold.png` (all 1440×900).

**Action:** re-capture the 8 screens from a Windows 1.1.13 install at
1920×1080 before the first submission (needs MOHAMED's Windows machine
or a Windows VM — cannot be done from this Linux VM).

## 5. Non-image requirements

| Item | Status |
|---|---|
| Privacy policy page (`https://rukn-monasser.vercel.app/privacy.html`) | ❌ MISSING — draft text ready in `LISTING.md` §5; website worker to publish |
| App name reservation ("Rukn") | ❌ PENDING — MOHAMED, in Partner Center |
| Product identity (identity name / publisher / display name) | ❌ PENDING — only exists after the reservation |
| Store ID + Seller ID | ❌ PENDING — Partner Center, after account creation |
| MSIX package (`.msixupload`) | ❌ PENDING — built by `msstore.yml` once the 8 secrets exist (Windows runner) |
| Age rating (IARC questionnaire → Everyone) | ❌ PENDING — filled in Partner Center at first submission |
| Pricing (Free) + availability (all markets) | ❌ PENDING — filled in Partner Center at first submission |
