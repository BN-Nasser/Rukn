import React from 'react';

/* Shared ornate surah banner (the «برواز أسماء السور» from PR #19):
 * ONE component for the reader pages AND every preview card, so a
 * preview can never drift into a plain rectangle again. Colours come
 * from the surrounding --banner-* tokens (reader colour theme or a
 * preview card's data-mushaf scope), so the same banner is tinted
 * correctly on dark / white / cream / blue / olive. */

/* Surah banner: ornate gold/cream SVG drawn in the reader, after the
 * printed Madinah banner — tan-gold double rounded border, side
 * geometric panels (interlace eye with concentric circles, crescent,
 * 8-petal rosette in a ring, small triangles), and a central
 * pointed-end cartouche carrying the surah name large in Quran
 * Uthmani. `madani` = filled cream/deep banner, `gold` = same
 * geometry as an unfilled outline, `minimal` = plain name over a
 * hairline. Same layout slot as before (880x88, ~10cqw tall) so line
 * fit/overflow are untouched, and vector-crisp at any size.
 * Theme tokens (--banner-*) come from the mushaf colour theme: light
 * themes get cream + gold + dark name, the dark theme a deep surface
 * with gold ornament and a cream name. The name is existing data
 * only; its size steps down by length so the longest names
 * (المنافقون، آل عمران، الممتحنة…) fit the cartouche with no
 * clipping and no scaleX/letter-spacing on the Arabic. */
function bannerNameSize(name) {
    const len = `سورة ${name}`.length;
    if (len <= 9) return 50;
    if (len <= 11) return 45;
    if (len <= 13) return 40;
    return 36;
}

/* One side panel (left); the right panel is the same group mirrored.
 * Coordinates in the 880x88 banner box: interlace panel x18-142,
 * crescent ~146-174, rosette centre (206,44) r30, cartouche tip 256. */
function BannerSide() {
    const petals = Array.from({ length: 8 }, (_, i) => i * 45);
    const dots = Array.from({ length: 8 }, (_, i) => {
        const a = ((i * 45 + 22.5) * Math.PI) / 180;
        return [206 + 20.5 * Math.cos(a), 44 + 20.5 * Math.sin(a)];
    });
    return (
        <g className="mr-banner-side">
            {/* interlace panel */}
            <rect className="mr-banner-line thin" x="18" y="17" width="124" height="54" rx="3" />
            <path className="mr-banner-line" d="M30 44 Q80 9 130 44 Q80 79 30 44 Z" />
            <path className="mr-banner-line thin" d="M45 44 Q82 19 119 44 Q82 69 45 44" />
            <path className="mr-banner-line thin" d="M24 20 Q44 44 24 68 M24 68 Q44 44 24 20" />
            <path className="mr-banner-line thin" d="M32 21 Q40 33 55 27 M32 67 Q40 55 55 61" />
            <path className="mr-banner-line thin" d="M70 31 Q63 44 70 57" />
            <circle className="mr-banner-line" cx="89" cy="44" r="12.5" />
            <circle className="mr-banner-line thin" cx="89" cy="44" r="5.5" />
            <circle className="mr-banner-dot" cx="89" cy="44" r="2.2" />
            <circle className="mr-banner-dot" cx="56" cy="44" r="2.4" />
            <circle className="mr-banner-dot" cx="42" cy="25" r="2.3" />
            <circle className="mr-banner-dot" cx="42" cy="63" r="2.3" />
            <circle className="mr-banner-dot" cx="126" cy="25" r="2.3" />
            <circle className="mr-banner-dot" cx="126" cy="63" r="2.3" />
            {/* crescent with three dots, opening toward the panel */}
            <path className="mr-banner-crescent"
                d="M150 19 A26 26 0 1 1 150 69 A20.5 20.5 0 1 0 150 19 Z" />
            <circle className="mr-banner-dot" cx="163" cy="35" r="2.2" />
            <circle className="mr-banner-dot" cx="166" cy="44" r="2.2" />
            <circle className="mr-banner-dot" cx="163" cy="53" r="2.2" />
            {/* small triangles above/below the crescent-rosette gap */}
            <path className="mr-banner-line thin" d="M166 15 H192 L179 28 Z" />
            <path className="mr-banner-line thin" d="M166 73 H192 L179 60 Z" />
            {/* 8-petal rosette in a double ring */}
            <circle className="mr-banner-rosette-bg" cx="206" cy="44" r="30" />
            <circle className="mr-banner-line" cx="206" cy="44" r="30" />
            <circle className="mr-banner-line thin" cx="206" cy="44" r="26.5" />
            <g transform="translate(206 44)">
                {petals.map((deg) => (
                    <path key={deg} className="mr-banner-petal" transform={`rotate(${deg})`}
                        d="M0 -23.5 Q6.5 -13 0 -4.5 Q-6.5 -13 0 -23.5 Z" />
                ))}
            </g>
            {dots.map(([cx, cy], i) => (
                <circle key={i} className="mr-banner-dot" cx={cx.toFixed(1)} cy={cy.toFixed(1)} r="1.9" />
            ))}
            <circle className="mr-banner-line thin" cx="206" cy="44" r="4.6" />
            <circle className="mr-banner-dot" cx="206" cy="44" r="1.8" />
            {/* small triangles in the rosette-cartouche gap */}
            <path className="mr-banner-line thin" d="M233 13 H261 L247 26 Z" />
            <path className="mr-banner-line thin" d="M233 75 H261 L247 62 Z" />
            <circle className="mr-banner-dot soft" cx="247" cy="18.5" r="1.7" />
            <circle className="mr-banner-dot soft" cx="247" cy="69.5" r="1.7" />
        </g>
    );
}

/* `name` empty => the ornate frame/shape ONLY, cartouche empty and
 * no name text at all (clean colour previews, Mohamed 2026-12-24:
 * «متكتبش سورة البقرة… البرواز بس فاضي»). The reader always passes
 * the real surah name, so actual pages are unchanged. */
export default function SurahPlaque({ name, variant = 'madani', className = '', decorative = false }) {
    const named = Boolean(name && String(name).trim());
    return (
        <svg className={`mr-plaque ${variant}${className ? ` ${className}` : ''}`} viewBox="0 0 880 88"
            {...(decorative || !named ? { 'aria-hidden': true, focusable: 'false' } : { role: 'img', 'aria-label': `سورة ${name}` })}>
            <rect className="mr-plaque-fill" x="3" y="3" width="874" height="82" rx="10" />
            <rect className="mr-banner-line outer" x="3" y="3" width="874" height="82" rx="10" />
            <rect className="mr-banner-line thin" x="10.5" y="10.5" width="859" height="67" rx="7" />
            <BannerSide />
            <g transform="translate(880 0) scale(-1 1)"><BannerSide /></g>
            {/* central cartouche with pointed ends, double-ruled */}
            <path className="mr-banner-cartouche"
                d="M256 44 L292 17 H588 L624 44 L588 71 H292 Z" />
            <path className="mr-banner-line thin"
                d="M268 44 L298 22 H582 L612 44 L582 66 H298 Z" />
            {named ? (
                <text x="440" y="43" textAnchor="middle" dominantBaseline="central"
                    className="mr-plaque-name" style={{ fontSize: bannerNameSize(name) }}>
                    {`سورة ${name}`}
                </text>
            ) : null}
        </svg>
    );
}

