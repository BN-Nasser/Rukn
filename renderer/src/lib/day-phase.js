/* Day phase (home critique): the calm background and the greeting follow
 * the actual time of day — fajr / duha / maghrib / night — tied to the
 * computed prayer instants when a location is set, with an honest hour
 * fallback when it is not. Pure + unit-testable in plain Node.
 *
 * Numerals: the home surface uses ONE numeral system (Arabic-Indic,
 * ٠١٢٣…) — the hijri year, the gregorian year, prayer times and the
 * countdown all render through toArabicDigits so «١٤٤٨» never sits next
 * to «2026» again. */

export const DAY_PHASES = ['fajr', 'duha', 'maghrib', 'night'];

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toArabicDigits(value) {
    return String(value == null ? '' : value).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

/* '5:32 AM' -> '٥:٣٢ ص' · '12:05 PM' -> '١٢:٠٥ م' (already-Arabic input
 * just gets its digits unified). */
export function formatPrayerTimeAr(value) {
    const s = String(value || '').trim();
    const m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return toArabicDigits(s);
    const suffix = m[3] ? (m[3].toUpperCase() === 'AM' ? ' ص' : ' م') : '';
    return `${toArabicDigits(m[1])}:${toArabicDigits(m[2])}${suffix}`;
}

/* Phase from prayer instants (ms): fajr→sunrise is fajr, sunrise→maghrib
 * is duha (the bright part of the day), maghrib→isha is maghrib, the
 * rest is night. Missing/invalid instants fall back to the local hour. */
export function phaseForTime(nowMs = Date.now(), instants = null) {
    const now = Number(nowMs);
    const t = instants && typeof instants === 'object' ? instants : null;
    const fajr = t ? Number(t.fajr) : NaN;
    const sunrise = t ? Number(t.sunrise) : NaN;
    const maghrib = t ? Number(t.maghrib) : NaN;
    const isha = t ? Number(t.isha) : NaN;
    if ([fajr, sunrise, maghrib, isha].every(Number.isFinite) && Number.isFinite(now)) {
        if (now >= fajr && now < sunrise) return 'fajr';
        if (now >= sunrise && now < maghrib) return 'duha';
        if (now >= maghrib && now < isha) return 'maghrib';
        return 'night';
    }
    const h = new Date(Number.isFinite(now) ? now : Date.now()).getHours();
    if (h >= 4 && h < 6) return 'fajr';
    if (h >= 6 && h < 17) return 'duha';
    if (h >= 17 && h < 19) return 'maghrib';
    return 'night';
}

/* The greeting always matches the phase (never «صباح الخير» over a night
 * sky): fajr/duha mornings greet the morning, maghrib greets the
 * evening, night wishes a good night. */
export function greetingForPhase(phase, hour = new Date().getHours()) {
    if (phase === 'fajr') return 'صباح الخير';
    if (phase === 'duha') return hour < 12 ? 'صباح الخير' : 'طابت أوقاتك';
    if (phase === 'maghrib') return 'مساء الخير';
    return 'طاب مساؤك';
}

export function greetingForTime(nowMs = Date.now(), instants = null) {
    const d = new Date(Number(nowMs) || Date.now());
    return greetingForPhase(phaseForTime(d.getTime(), instants), d.getHours());
}

/* ===== Dynamic home hero: six prayer periods =====
 * The hero card follows the current prayer period — fajr, sunrise,
 * dhuhr, asr, maghrib, isha/night — tied to the computed prayer
 * instants when a location is set, with an honest hour fallback when
 * it is not. Each period owns its greeting (never «صباح الخير» at
 * night), a short scene hint for the hero pill, and — in theme.css —
 * its sky/glow/celestial position, blended with the chosen theme's
 * tokens so the theme still recolors every surface. */
export const PRAYER_PERIODS = [
    { key: 'fajr', label: 'الفجر', greeting: 'صباح الخير', hint: 'قبل الشروق' },
    { key: 'sunrise', label: 'الشروق', greeting: 'صباح الخير', hint: 'شمس الصباح' },
    { key: 'dhuhr', label: 'الظهر', greeting: 'طاب نهارك', hint: 'منتصف النهار' },
    { key: 'asr', label: 'العصر', greeting: 'طابت أوقاتك', hint: 'آخر النهار' },
    { key: 'maghrib', label: 'المغرب', greeting: 'مساء الخير', hint: 'عند الغروب' },
    { key: 'isha', label: 'العشاء', greeting: 'طاب مساؤك', hint: 'سكون الليل' },
];

export const PERIOD_KEYS = PRAYER_PERIODS.map((p) => p.key);

export function periodMeta(key) {
    return PRAYER_PERIODS.find((p) => p.key === key) || PRAYER_PERIODS[5];
}

/* Period from prayer instants (ms): the last prayer event that has
 * started owns the hero; before fajr is still the night (isha).
 * Missing/invalid instants fall back to the local hour. */
export function periodForTime(nowMs = Date.now(), instants = null) {
    const now = Number(nowMs);
    const t = instants && typeof instants === 'object' ? instants : null;
    const times = PERIOD_KEYS.map((k) => (t ? Number(t[k]) : NaN));
    if (times.every(Number.isFinite) && Number.isFinite(now)) {
        let current = 'isha';
        PERIOD_KEYS.forEach((k, i) => { if (now >= times[i]) current = k; });
        return current;
    }
    const h = new Date(Number.isFinite(now) ? now : Date.now()).getHours();
    if (h >= 4 && h < 6) return 'fajr';
    if (h >= 6 && h < 11) return 'sunrise';
    if (h >= 11 && h < 15) return 'dhuhr';
    if (h >= 15 && h < 17) return 'asr';
    if (h >= 17 && h < 19) return 'maghrib';
    return 'isha';
}

export function greetingForPeriod(key) {
    return periodMeta(key).greeting;
}

/* Preview override for QA/screenshots: `#/?period=fajr` pins the hero
 * to one period (greeting, scene and next-prayer card together) so
 * every variant can be shown and approved without waiting for the
 * clock. Unknown values are ignored — the real period wins. */
export function periodOverrideFromHash(hash) {
    const m = String(hash || '').match(/[?&]period=([a-z]+)/);
    return m && PERIOD_KEYS.includes(m[1]) ? m[1] : null;
}

/* A coherent simulated "now" inside a period, from today's instants:
 * shortly after the period starts. Used only with the preview
 * override so the next-prayer card and countdown agree with the
 * greeting/scene being previewed. Returns null without instants. */
export function simulatedNowForPeriod(key, instants) {
    const t = instants && typeof instants === 'object' ? Number(instants[key]) : NaN;
    if (!Number.isFinite(t)) return null;
    return t + (key === 'isha' ? 30 : 15) * 60 * 1000;
}
