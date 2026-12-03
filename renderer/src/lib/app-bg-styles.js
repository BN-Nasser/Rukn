/* Rukn 1.1.21 — premium Islamic background styles (نقوش الخلفية).
 *
 * Seven user-selectable backdrop styles for the whole app (research:
 * Muslim Pro's emerald + dynamic accents, Athan's time-of-day palettes,
 * Sajda's night minimalism, Pillars' calm low-alpha approach, Tarteel's
 * modern dark premium, Quran.com's sepia light, plus Moroccan zellige /
 * muqarnas / square-kufic / Andalusian geometry). Chosen set: star
 * (default), arabesque, plain glass, kufic, zellige, muqarnas,
 * andalusian.
 *
 * Everything is RUNTIME-DRAWN: each pattern is a small SVG tile built
 * here as a data URI — no image assets, negligible size cost. The art
 * is painted on the existing fixed `.app-bg` layer (styles/theme.css)
 * behind all content; `plain` keeps the original dot texture exactly.
 *
 * Dark/light variant follows the EFFECTIVE theme darkness (the light
 * colour themes + the day mode get the light variant; everything else,
 * including liquid glass, gets the dark variant).
 *
 * Stored as settings.bg_style. Pure functions only except applyBgStyle,
 * which guards on `document` — the module is testable in node. */

import { normalizeAppThemeMode } from './app-themes.js';

/* ---------- SVG tile builders (stroke colour injected) ---------- */

function tileSvg(w, h, stroke, sw, inner) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g fill="none" stroke="${stroke}" stroke-width="${sw}">${inner}</g></svg>`;
}

function star8Points(cx, cy, R, r) {
    const pts = [];
    for (let i = 0; i < 16; i++) {
        const ang = (Math.PI / 8) * i - Math.PI / 2;
        const rr = i % 2 === 0 ? R : r;
        pts.push(`${(cx + rr * Math.cos(ang)).toFixed(1)},${(cy + rr * Math.sin(ang)).toFixed(1)}`);
    }
    return pts.join(' ');
}

/** نجمة إسلامية — 8-point star lattice (two rotated squares + diamonds). */
function starTile(c) {
    const star = (cx, cy, r) =>
        `<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}"/>` +
        `<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" transform="rotate(45 ${cx} ${cy})"/>`;
    const dia = (cx, cy, d) =>
        `<rect x="${cx - d}" y="${cy - d}" width="${2 * d}" height="${2 * d}" transform="rotate(45 ${cx} ${cy})"/>`;
    return tileSvg(92, 92, c, 1.4,
        star(46, 46, 20) + star(0, 0, 20) + star(92, 0, 20) + star(0, 92, 20) + star(92, 92, 20) +
        dia(46, 0, 7) + dia(0, 46, 7) + dia(92, 46, 7) + dia(46, 92, 7));
}

/** أرابيسك — interlaced ring lattice. */
function arabesqueTile(c) {
    const ring = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
    return tileSvg(84, 84, c, 1.3,
        ring(0, 0, 27) + ring(84, 0, 27) + ring(0, 84, 27) + ring(84, 84, 27) + ring(42, 42, 27));
}

/** كوفي مربع — square-kufic spiral maze + corner blocks. */
function kuficTile(c) {
    const spiral = '<polyline points="10,10 66,10 66,66 18,66 18,18 58,18 58,58 26,58 26,26 50,26 50,50 34,50 34,34 44,34 44,44 38,44"/>';
    const block = (cx, cy) => `<rect x="${cx - 5}" y="${cy - 5}" width="10" height="10"/>`;
    return tileSvg(76, 76, c, 2.2,
        spiral + block(0, 0) + block(76, 0) + block(0, 76) + block(76, 76));
}

/** زليج مغربي — Moroccan star-and-cross mosaic. */
function zelligeTile(c) {
    const star = (cx, cy) => `<polygon points="${star8Points(cx, cy, 30, 13)}"/>`;
    return tileSvg(88, 88, c, 1.3,
        star(44, 44) + star(0, 0) + star(88, 0) + star(0, 88) + star(88, 88));
}

/** مقرنص — stacked niche arches. */
function muqarnasTile(c) {
    const arch = (cx, base, w, h) => {
        const l = cx - w / 2, r = cx + w / 2, top = base - h, sh = base - h * 0.35;
        return `<path d="M${l},${base} L${l},${sh} Q${l},${top} ${cx},${top} Q${r},${top} ${r},${sh} L${r},${base}"/>`;
    };
    return tileSvg(64, 64, c, 1.2,
        arch(0, 64, 32, 20) + arch(32, 64, 32, 20) + arch(64, 64, 32, 20) +
        arch(16, 42, 32, 20) + arch(48, 42, 32, 20) +
        arch(0, 20, 32, 18) + arch(32, 20, 32, 18) + arch(64, 20, 32, 18));
}

/** أندلسي — Andalusian chevron bands. */
function andalusianTile(c) {
    const band = (y) =>
        `<polyline points="0,${y} 16,${y - 16} 32,${y} 48,${y - 16} 64,${y}"/>`;
    return tileSvg(64, 64, c, 1.6, band(24) + band(40) + band(56));
}

/* ---------- the seven styles ---------- */

export const BG_STYLES = [
    {
        key: 'star', label: 'نجمة إسلامية', desc: 'النقشة الأيقونية — هوية رُكن الخضراء مع الذهب',
        swatch: 'linear-gradient(135deg, #10544a 55%, #c9a85c 55%)',
        tile: 92, art: starTile,
        dark: { pat: 'rgba(255,255,255,0.06)', tint: 'linear-gradient(155deg, rgba(16,84,74,0.34) 0%, rgba(9,26,30,0.40) 100%)' },
        light: { pat: 'rgba(15,118,110,0.07)', tint: 'linear-gradient(155deg, rgba(202,232,224,0.55) 0%, rgba(246,244,238,0.50) 100%)' },
    },
    {
        key: 'arabesque', label: 'أرابيسك', desc: 'حلقات متشابكة كلاسيكية على أزرق عميق',
        swatch: 'linear-gradient(135deg, #113452 55%, #14b8a6 55%)',
        tile: 84, art: arabesqueTile,
        dark: { pat: 'rgba(255,255,255,0.055)', tint: 'linear-gradient(155deg, rgba(17,52,84,0.34) 0%, rgba(9,20,36,0.40) 100%)' },
        light: { pat: 'rgba(17,52,84,0.06)', tint: 'linear-gradient(155deg, rgba(208,224,240,0.55) 0%, rgba(246,244,238,0.50) 100%)' },
    },
    {
        key: 'plain', label: 'زجاجي بسيط', desc: 'الشكل الأصلي بدون نقشة — هدوء كامل',
        swatch: 'linear-gradient(135deg, #202c3a 55%, #14b8a6 55%)',
        tile: 0, art: null,
        dark: { pat: '', tint: '' },
        light: { pat: '', tint: '' },
    },
    {
        key: 'kufic', label: 'كوفي مربع', desc: 'هندسة الكوفي على أزرق ملكي حديث',
        swatch: 'linear-gradient(135deg, #142a6e 55%, #c9a85c 55%)',
        tile: 76, art: kuficTile,
        dark: { pat: 'rgba(255,255,255,0.055)', tint: 'linear-gradient(155deg, rgba(20,42,110,0.32) 0%, rgba(10,18,44,0.40) 100%)' },
        light: { pat: 'rgba(20,42,110,0.06)', tint: 'linear-gradient(155deg, rgba(210,220,246,0.55) 0%, rgba(246,244,238,0.50) 100%)' },
    },
    {
        key: 'zellige', label: 'زليج مغربي', desc: 'فسيفساء النجمة والصليب بلون عنابي فاخر',
        swatch: 'linear-gradient(135deg, #5e1a26 55%, #c9a85c 55%)',
        tile: 88, art: zelligeTile,
        dark: { pat: 'rgba(255,220,220,0.055)', tint: 'linear-gradient(155deg, rgba(94,26,38,0.34) 0%, rgba(28,10,14,0.40) 100%)' },
        light: { pat: 'rgba(94,26,38,0.06)', tint: 'linear-gradient(155deg, rgba(246,214,218,0.55) 0%, rgba(250,245,240,0.50) 100%)' },
    },
    {
        key: 'muqarnas', label: 'مقرنص', desc: 'مقرنصات متدرجة على بنفسجي ليلي هادئ',
        swatch: 'linear-gradient(135deg, #3a205c 55%, #c9a85c 55%)',
        tile: 64, art: muqarnasTile,
        dark: { pat: 'rgba(255,255,255,0.055)', tint: 'linear-gradient(155deg, rgba(58,32,92,0.32) 0%, rgba(18,12,32,0.40) 100%)' },
        light: { pat: 'rgba(58,32,92,0.06)', tint: 'linear-gradient(155deg, rgba(226,218,244,0.55) 0%, rgba(247,244,240,0.50) 100%)' },
    },
    {
        key: 'andalusian', label: 'أندلسي', desc: 'زخارف أندلسية برملي وذهبي دافئ',
        swatch: 'linear-gradient(135deg, #604a22 55%, #c9a85c 55%)',
        tile: 64, art: andalusianTile,
        dark: { pat: 'rgba(255,225,160,0.055)', tint: 'linear-gradient(155deg, rgba(96,74,34,0.32) 0%, rgba(28,22,12,0.40) 100%)' },
        light: { pat: 'rgba(120,92,40,0.06)', tint: 'linear-gradient(155deg, rgba(246,236,214,0.55) 0%, rgba(250,247,240,0.50) 100%)' },
    },
];

export const BG_STYLE_KEYS = BG_STYLES.map((s) => s.key);
export const DEFAULT_BG_STYLE = 'star';

/** Light colour themes — they get the light variant of every style. */
const LIGHT_THEMES = new Set(['light', 'sand', 'ivory', 'sepia']);

/** Normalize a stored style key; anything unknown falls back to 'star'. */
export function normalizeBgStyle(value) {
    const v = String(value || '').trim().toLowerCase();
    return BG_STYLE_KEYS.includes(v) ? v : DEFAULT_BG_STYLE;
}

/** Label for a style key (Arabic). */
export function bgStyleLabel(key) {
    return (BG_STYLES.find((s) => s.key === normalizeBgStyle(key)) || BG_STYLES[0]).label;
}

/** Which variant a style should paint with, from the effective theme. */
export function bgStyleVariant(themeName, appMode) {
    const mode = normalizeAppThemeMode(appMode);
    if (mode === 'day') return 'light';
    if (mode === 'glass') return 'dark';
    return LIGHT_THEMES.has(String(themeName || '').trim().toLowerCase()) ? 'light' : 'dark';
}

/**
 * Build the CSS variables for a style + variant, or null for 'plain'
 * (which keeps the original dot texture untouched). Pure — the SVG is
 * URL-encoded here so no quoting can break the CSS.
 */
export function buildBgStyleVars(key, variant) {
    const k = normalizeBgStyle(key);
    if (k === 'plain') return null;
    const s = BG_STYLES.find((x) => x.key === k);
    const v = variant === 'light' ? s.light : s.dark;
    const svg = s.art(v.pat);
    return {
        '--bg-art': `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
        '--bg-tile': `${s.tile}px`,
        '--bg-tint': v.tint,
    };
}

/**
 * Apply the style to the document root. Reads the already-applied
 * colour theme + app mode from <html> (applyTheme sets them first),
 * so call it after those. No-op outside a browser.
 */
export function applyBgStyle(settings) {
    const key = normalizeBgStyle(settings && settings.bg_style);
    try {
        if (typeof document === 'undefined' || !document.documentElement) return key;
        const el = document.documentElement;
        if (key === 'plain') {
            delete el.dataset.bgStyle;
            el.style.removeProperty('--bg-art');
            el.style.removeProperty('--bg-tile');
            el.style.removeProperty('--bg-tint');
            return key;
        }
        const variant = bgStyleVariant(el.dataset.theme, el.dataset.appMode);
        const vars = buildBgStyleVars(key, variant);
        el.dataset.bgStyle = key;
        el.style.setProperty('--bg-art', vars['--bg-art']);
        el.style.setProperty('--bg-tile', vars['--bg-tile']);
        el.style.setProperty('--bg-tint', vars['--bg-tint']);
    } catch (_) { /* ignore */ }
    return key;
}
