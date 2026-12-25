/* Date helpers on the platform Intl APIs — no date library.
 *
 * Hijri dates use the Umm al-Qura calendar built into ICU
 * ('islamic-umalqura'), the same calendar the app has always shown.
 * Timezone civil dates and clock formatting use Intl.DateTimeFormat
 * with an explicit timeZone, so results do not depend on the device
 * timezone. Mirrored in electron/services/intl-date.mjs (the packaged
 * app only ships electron/**, so the main process cannot import
 * renderer libs) — parity is enforced by tests. */

const hijriLocal = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
    day: 'numeric', month: 'numeric', year: 'numeric',
});
const hijriUtc = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
    day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
});

function partsOf(formatter, date) {
    const out = {};
    for (const part of formatter.formatToParts(date)) {
        if (part.type === 'day' || part.type === 'month' || part.type === 'year') {
            out[part.type] = Number(part.value);
        }
    }
    return out;
}

/* Hijri { year, month, day } of a Date, in the device's local civil day. */
export function hijriParts(date = new Date()) {
    return partsOf(hijriLocal, date);
}

const hijriOrdinal = (p) => p.year * 10000 + p.month * 100 + p.day;
const gregorianCache = new Map();

/* Gregorian date (local midnight) of a Hijri date, or null when the
 * Hijri date does not exist (e.g. day 30 of a 29-day month).
 * Intl only converts Gregorian -> Hijri, so invert it with a binary
 * search over civil days; the Hijri ordinal is monotonic in time. */
export function gregorianOfHijri(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 30) return null;
    const key = `${year}-${month}-${day}`;
    if (gregorianCache.has(key)) return gregorianCache.get(key);
    const target = hijriOrdinal({ year, month, day });
    /* Civil-day numbers (days since the Unix epoch) bracketing any
     * plausible Hijri year the app can ask about. */
    let lo = Math.floor(Date.UTC(600, 0, 1) / 86_400_000);
    let hi = Math.floor(Date.UTC(2200, 0, 1) / 86_400_000);
    let found = null;
    while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        const noonUtc = new Date(mid * 86_400_000 + 43_200_000);
        const ordinal = hijriOrdinal(partsOf(hijriUtc, noonUtc));
        if (ordinal === target) { found = noonUtc; break; }
        if (ordinal < target) lo = mid + 1; else hi = mid - 1;
    }
    const result = found
        ? new Date(found.getUTCFullYear(), found.getUTCMonth(), found.getUTCDate())
        : null;
    gregorianCache.set(key, result);
    return result;
}

const civilFormatters = new Map();
function civilFormatter(timeZone) {
    let formatter = civilFormatters.get(timeZone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-GB', {
            day: 'numeric', month: 'numeric', year: 'numeric', timeZone,
        });
        civilFormatters.set(timeZone, formatter);
    }
    return formatter;
}

/* Civil { year, month, day } of an instant in the given timezone. */
export function civilPartsInTimeZone(date, timeZone) {
    return partsOf(civilFormatter(timeZone), date);
}

const timeFormatters = new Map();

/* "h:mm AM" clock time of an instant in the given timezone, ASCII digits. */
export function formatTimeInTimeZone(ms, timeZone) {
    let formatter = timeFormatters.get(timeZone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-US', {
            hour: 'numeric', minute: '2-digit', hour12: true, timeZone,
        });
        timeFormatters.set(timeZone, formatter);
    }
    return formatter.format(new Date(ms));
}
