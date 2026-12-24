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
