/* Rukn 1.1.21 — dynamic premium touches (لمسات ديناميكية).
 *
 * Two optional, research-backed effects on top of the colour themes +
 * background styles (MOHAMED approved both 2026-12-03):
 *
 *  (approved by MOHAMED on WhatsApp 2026-12-03, wamid
 *  HBgMMjAxMDI3NjUyNzczFQIAEhggQUNGMTUyNDlBMDc5MTJENzk3Q0Q0Mzkx
 *  NEMzMERFOTMA: «ايوا ضيفهم وضيف كل ده في البرنامج».)
 *
 *  1. لون يتبع الصلاة الحالية (accent follows the current prayer —
 *     Muslim Pro's signature): while a prayer is current, --accent and
 *     its companions take that prayer's colour (dawn blue for الفجر,
 *     amber for الشروق, teal for الظهر, orange for العصر, sunset rose
 *     for المغرب, night indigo for العشاء). Gold elements (--gold) stay
 *     gold. Off → the theme accent is restored untouched.
 *
 *  2. ألوان تتبع وقت اليوم (time-of-day palette — Athan's sunrise /
 *     day / sunset / night shift): a soft extra tint layer under the
 *     background art, following the local hour bands.
 *
 * Pure functions except the apply* wrappers (document-guarded), so the
 * module is testable in node. The accent override uses inline custom
 * properties on <html>, which beat every :root[data-theme] rule, and
 * removing them restores the theme exactly. */

import { bgStyleVariant } from './app-bg-styles.js';

/* ---------- 1. accent follows the current prayer ---------- */

export const PRAYER_ACCENT_ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_ACCENTS = {
    fajr:    { label: 'الفجر',   dark: '#7d9bff', light: '#3b5bd6' },
    sunrise: { label: 'الشروق', dark: '#f0b35e', light: '#b97a1a' },
    dhuhr:   { label: 'الظهر',   dark: '#2dd4bf', light: '#0f766e' },
    asr:     { label: 'العصر',   dark: '#fb923c', light: '#c2410c' },
    maghrib: { label: 'المغرب',  dark: '#fb7185', light: '#be123c' },
    isha:    { label: 'العشاء',  dark: '#a78bfa', light: '#6d28d9' },
};

/** The prayer whose time has most recently started (isha before dawn). */
export function currentPrayerKey(instants, nowMs) {
    const now = Number(nowMs) || Date.now();
    let best = 'isha';
    let bestAt = -Infinity;
    for (const key of PRAYER_ACCENT_ORDER) {
        const t = instants && Number(instants[key]);
        if (Number.isFinite(t) && t <= now && t > bestAt) {
            bestAt = t;
            best = key;
        }
    }
    return best;
}

function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(hex, a) {
    const c = hexToRgb(hex);
    return c ? `rgba(${c.r}, ${c.g}, ${c.b}, ${a})` : hex;
}

/** Mix a hex colour toward white (0..1) — for --accent-2 highlights. */
function mixWhite(hex, w) {
    const c = hexToRgb(hex);
    if (!c) return hex;
    const m = (x) => Math.round(x + (255 - x) * w);
    return `#${[m(c.r), m(c.g), m(c.b)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Accent colour for a prayer in a variant ('dark' | 'light'). */
export function prayerAccentColor(prayerKey, variant) {
    const p = PRAYER_ACCENTS[prayerKey] || PRAYER_ACCENTS.dhuhr;
    return variant === 'light' ? p.light : p.dark;
}

/* ---------- 2. time-of-day tint ---------- */

export const TOD_PARTS = [
    { key: 'night', label: 'ليل', from: 0, tint: 'linear-gradient(155deg, rgba(8,10,30,0.20) 0%, rgba(4,6,18,0.24) 100%)' },
    { key: 'dawn', label: 'فجر', from: 4, tint: 'linear-gradient(155deg, rgba(90,110,190,0.14) 0%, rgba(30,40,80,0.10) 100%)' },
    { key: 'day', label: 'نهار', from: 7, tint: 'linear-gradient(155deg, rgba(255,244,214,0.08) 0%, rgba(255,250,235,0.05) 100%)' },
    { key: 'sunset', label: 'مغرب', from: 16, tint: 'linear-gradient(155deg, rgba(224,122,60,0.12) 0%, rgba(120,50,60,0.12) 100%)' },
    { key: 'night2', label: 'ليل', from: 19, tint: 'linear-gradient(155deg, rgba(8,10,30,0.20) 0%, rgba(4,6,18,0.24) 100%)' },
];

/** Daypart for a local time: dawn 4-7, day 7-16, sunset 16-19, night else. */
export function daypartKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    const h = d.getHours();
    if (h >= 4 && h < 7) return 'dawn';
    if (h >= 7 && h < 16) return 'day';
    if (h >= 16 && h < 19) return 'sunset';
    return 'night';
}

/** Tint layer for a daypart key. */
export function daypartTint(key) {
    const part = TOD_PARTS.find((p) => p.key === key) || TOD_PARTS[0];
    return part.tint;
}

/* ---------- settings + apply wrappers ---------- */

export function normalizeOnOff(value, dflt) {
    if (value === undefined || value === null || value === '') return Boolean(dflt);
    return Boolean(value);
}

export const DEFAULT_ACCENT_FOLLOWS_PRAYER = true;
export const DEFAULT_BG_TIME_OF_DAY = true;

/**
 * Apply (or restore) the prayer accent. Reads the applied theme + mode
 * from <html> for the dark/light variant. instants: the bridge.prayer()
 * instants map (epoch ms per prayer) — null leaves the fajr..isha
 * fallback on currentPrayerKey's 'isha' default, so callers should pass
 * real instants whenever they can; without them the accent is restored.
 */
export function applyPrayerAccent(settings, instants, nowMs) {
    const on = normalizeOnOff(settings && settings.accent_follows_prayer, DEFAULT_ACCENT_FOLLOWS_PRAYER);
    try {
        if (typeof document === 'undefined' || !document.documentElement) return on;
        const el = document.documentElement;
        if (!on || !instants) {
            el.style.removeProperty('--accent');
            el.style.removeProperty('--accent-2');
            el.style.removeProperty('--accent-soft');
            el.style.removeProperty('--accent-border');
            return on;
        }
        const variant = bgStyleVariant(el.dataset.theme, el.dataset.appMode);
        const c = prayerAccentColor(currentPrayerKey(instants, nowMs), variant);
        el.style.setProperty('--accent', c);
        el.style.setProperty('--accent-2', mixWhite(c, 0.25));
        el.style.setProperty('--accent-soft', rgba(c, 0.13));
        el.style.setProperty('--accent-border', rgba(c, 0.45));
    } catch (_) { /* ignore */ }
    return on;
}

/** Apply (or restore) the time-of-day tint layer under the bg art. */
export function applyTimeOfDay(settings, date) {
    const on = normalizeOnOff(settings && settings.bg_time_of_day, DEFAULT_BG_TIME_OF_DAY);
    try {
        if (typeof document === 'undefined' || !document.documentElement) return on;
        const el = document.documentElement;
        if (!on) {
            el.style.removeProperty('--bg-tod');
            return on;
        }
        el.style.setProperty('--bg-tod', daypartTint(daypartKey(date || new Date())));
    } catch (_) { /* ignore */ }
    return on;
}
