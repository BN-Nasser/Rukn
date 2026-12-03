# Surah header: fonts, art and licences (Rukn 1.1.25)

## Name calligraphy: Quran Foundation `sura_names.ttf` v1.1
- Source: https://verses.quran.foundation/fonts/quran/surah-names/v1/sura_names.ttf (same file as .woff2/.woff).
- Mapping used: the documented three-digit ligatures `001`..`114` (114 verified) and `surah` for the word سورة (verified in the font's GSUB `liga`). The app draws the ligature outputs (private-use U+E000 + number read as hex), checked equal to the ligature widths for all 114 by `scripts/surah-header-check.mjs`. No other font's mapping is mixed in.
- Terms (api-docs.quran.com font-rendering page): bundling is allowed if (1) an active Quran Foundation Developer Console account is maintained, and (2) Quran Foundation is credited reasonably accessibly. The credit line is in About, Sources. **Condition (1) is the owner's to confirm.** The file may be distributed only as part of the app.
- Considered and not used as primary: Tarteel QUL `header-surah-name.ttf` (CC BY 4.0, Naveed Ahmad / Muath Ahmed Ibn-Hassan). It has ligatures `surahNNN` for surahs 2 to 114 only: there is no Al-Fatihah glyph, so "all 114" fails. Using it for 113 and another font for one would mix styles.

## Frame art: quran.ws quran-assets, `surah-headers/mushaf-hafs-madinah-mumtaza`
- A recolourable SVG tracing of the header of the Madinah (Mumtaza) mushaf printed by the King Fahd Glorious Qur'an Printing Complex. Catalog licence entry: `LicenseRef-KFGQPC`, status confirmed: reuse and republication permitted for any purpose other than printing. Attribution: name the Complex and the mushaf. Not for printing.
- Metadata and source URLs were stripped from the bundled SVGs. Used as `madani.svg` (colour) and `ornament-mono.svg` (single-colour mask for the gold style).
