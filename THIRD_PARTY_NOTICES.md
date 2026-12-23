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
covers U+0671 (ٱ) and nearly all waqf marks used by the bundled
qcf-lines layout (only U+06EA/U+06EB, once each, fall back
per-glyph), which the previous Quran.ttf missed more broadly.

## Mushaf layout data (qcf-lines)

The 604-page line layout (`resources/data/qcf-lines.json`) is word
tokens only. No QCF/QPC per-page glyph fonts are bundled: their
terms (see https://qul.tarteel.ai/docs/glyph-based and
https://api-docs.quran.foundation — font rendering) are not clear
for bundling, so justification is solved by measuring the
DigitalKhatt words instead. A first-run download from the official
source may be added later; nothing is fetched today.
