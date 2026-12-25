# Third-party notices

## DigitalKhatt Madina font

- File: `renderer/public/fonts/DigitalKhattMadina.woff2`
  (also copied to `resources/fonts/DigitalKhattMadina.woff2`)
- Source: https://github.com/DigitalKhatt/madinafont (`madina.woff2`,
  unmodified)
- Copyright © 2020-present DigitalKhatt contributors
- Licence: SIL Open Font License, Version 1.1 (OFL-1.1). The full
  licence text ships beside the font as
  `DigitalKhattMadina-LICENSE.txt` in the same folders, as the OFL
  requires for bundled copies. The font is not sold by itself and
  keeps its original name, per the OFL conditions.

DigitalKhatt Madina is the mushaf page font (`--font-mushaf`): it
covers U+0671 (superscript alef) and nearly all waqf marks used by the bundled
qcf-lines layout (only U+06EA/U+06EB, once each, fall back
per-glyph), which the previous Quran.ttf missed more broadly.

## Mushaf layout data (qcf-lines)

The 604-page line layout (`resources/data/qcf-lines.json`) is word
tokens only. Justification is solved by measuring the DigitalKhatt
words, which remains the bundled fallback rendering.

## Quran Foundation QCF V2 fonts (user-downloaded, not bundled)

Credit: **Quran Foundation** — QCF V2 Madani page fonts
(p1–p604) and the surah-names font.

No QCF font or `code_v2` data is in this repository or the
installer. Per the Quran Foundation Developer Terms (updated
2026-11-20, https://api-docs.quran.com/legal/developer-terms/):
§3.1 allows font files from QF APIs / the documented CDN
(`verses.quran.foundation`) to be cached inside an application when
the developer holds an active Developer Console account
(https://dev-console.quran.foundation) and credits Quran Foundation
in a reasonably accessible place (Settings "QCF Mushaf" and here);
§2.2 treats QF content/raw data in a public repository as
redistribution. Rukn therefore downloads the pack only when the
user asks (Settings "QCF Mushaf"), stores it in the user's app-data
folder for use inside Rukn only, verifies every file, and lets the
user delete it at any time. The `code_v2` word data comes from the
Content APIs / Content Sync under the same terms; no client secret
is ever shipped in the app or this repo.

## Recitation audio (streamed / user-downloaded, not bundled)

Per-ayah recitation MP3s are streamed from, or downloaded by the user
from, the **Islamic Network CDN** (AlQuran Cloud,
`cdn.islamic.network`), whose published terms license the recitations
for free non-commercial redistribution and personal/educational
download with the reciter credited. Full-surah recitations in the
Reciters page stream from **mp3quran.net** servers. No recitation
audio is in this repository or the installer; downloads are stored
only in the user's app-data folder, the reciter is named wherever
audio plays, and downloaded audio can be deleted at any time.
Recordings belong to their reciters and rights holders. No qiraat
(Warsh/Qalun/Duri...) text or audio pack is included, because no
clearly licensed source was found, and no AI-generated content is
included at all.

## Tafsir / translation packages (user-downloaded, not bundled)

Optional tafsir and translation editions are downloaded on demand
from the **AlQuran Cloud API** (`api.alquran.cloud`), whose terms
allow free use with the author/translator credited by name; the
credit is shown in the mushaf panel for every pack. Classical tafsir
authors are public domain; translations remain their translators'
work. Packs live only in the user's app-data folder and can be
deleted at any time.
