/* Prayer times: computed on the device with the adhan library, same logic as the
 * desktop app (prayer.service.mjs). Coordinates come from the user's settings. */
import { civilPartsInTimeZone, formatTimeInTimeZone } from '../lib/intl-date.js';
import { Coordinates, CalculationMethod, CalculationParameters, PrayerTimes } from 'adhan';

export const METHODS = ['UmmAlQura', 'MuslimWorldLeague', 'Egyptian', 'Karachi', 'Dubai', 'Qatar', 'Kuwait', 'Singapore', 'Turkey', 'Tehran', 'France'];
const ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

function paramsFor(method) {
    const map = {
        MuslimWorldLeague: () => CalculationMethod.MuslimWorldLeague(),
        Egyptian: () => CalculationMethod.Egyptian(),
        Karachi: () => CalculationMethod.Karachi(),
        UmmAlQura: () => CalculationMethod.UmmAlQura(),
        Dubai: () => CalculationMethod.Dubai(),
        Qatar: () => CalculationMethod.Qatar(),
        Kuwait: () => CalculationMethod.Kuwait(),
        Singapore: () => CalculationMethod.Singapore(),
        Turkey: () => CalculationMethod.Turkey(),
        Tehran: () => CalculationMethod.NorthAmerica(),
        France: () => { const p = new CalculationParameters('France'); p.fajrAngle = 12; p.ishaAngle = 12; return p; },
    };
    return (map[method] || map.UmmAlQura)();
}
const tzOf = (s) => s?.prayer_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
/* The location's civil date as a local-noon Date: the adhan library
 * reads the calendar day via local getters, so local noon carries the
 * intended civil date on any device timezone. */
const civilDate = ({ year, month, day }) => new Date(year, month - 1, day, 12, 0, 0, 0);
const locationDate = (now, tz) => civilDate(civilPartsInTimeZone(now, tz));
const toInstant = (dt) => (dt && !Number.isNaN(dt.getTime()) ? dt.getTime() : null);

const hasLocation = (settings) => {
    const lat = Number(settings?.prayer_lat);
    const lon = Number(settings?.prayer_lon);
    return !(settings?.prayer_lat === '' || settings?.prayer_lon === '' || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180);
};

function computeForCivilDate(settings, civil, now) {
    const lat = Number(settings?.prayer_lat);
    const lon = Number(settings?.prayer_lon);
    if (!hasLocation(settings)) return { error: 'no_location' };
    try {
        const tz = tzOf(settings);
        const pt = new PrayerTimes(new Coordinates(lat, lon), civilDate(civil), paramsFor(settings?.Calculation || 'UmmAlQura'));
        return { tz, now, instants: { fajr: toInstant(pt.fajr), sunrise: toInstant(pt.sunrise), dhuhr: toInstant(pt.dhuhr), asr: toInstant(pt.asr), maghrib: toInstant(pt.maghrib), isha: toInstant(pt.isha) } };
    } catch (_) { return { error: 'calculation_failed' }; }
}

export function computeInstants(settings, at) {
    if (!hasLocation(settings)) return { error: 'no_location' };
    const now = at instanceof Date ? at : new Date();
    try {
        return computeForCivilDate(settings, civilPartsInTimeZone(now, tzOf(settings)), now);
    } catch (_) { return { error: 'calculation_failed' }; }
}

const pad2 = (n) => String(n).padStart(2, '0');
function hms(ms) {
    const t = Math.max(0, Math.floor(ms / 1000));
    return `${pad2(Math.floor(t / 3600))}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}`;
}

export function monthTimes(settings, year, month) {
    const y = Number(year); const m = Number(month);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 0 || m > 11) return { error: 'bad_month' };
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const rows = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
        const r = computeForCivilDate(settings, { year: y, month: m + 1, day: d }, new Date(y, m, d, 12, 0, 0));
        if (r.error) return { error: r.error };
        const fmt = (ms) => (ms != null ? formatTimeInTimeZone(ms, r.tz) : null);
        rows.push({
            day: d,
            fajr: fmt(r.instants.fajr), sunrise: fmt(r.instants.sunrise),
            dhuhr: fmt(r.instants.dhuhr), asr: fmt(r.instants.asr),
            maghrib: fmt(r.instants.maghrib), isha: fmt(r.instants.isha),
            fajrMs: r.instants.fajr, maghribMs: r.instants.maghrib,
        });
    }
    return { year: y, month: m, rows };
}

export function times(settings) {
    const r = computeInstants(settings);
    if (r.error) return { error: r.error };
    const { instants, tz, now } = r;
    const nowMs = now.getTime();
    let nextKey = null; let nextMs = null;
    for (const key of ORDER) { const ms = instants[key]; if (ms != null && ms > nowMs) { nextKey = key; nextMs = ms; break; } }
    if (!nextMs || nextMs <= nowMs) {
        const civil = civilPartsInTimeZone(now, tz);
        const next = new Date(Date.UTC(civil.year, civil.month - 1, civil.day + 1));
        const tomorrow = computeForCivilDate(settings,
            { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() }, now);
        if (!tomorrow.error && tomorrow.instants.fajr != null && tomorrow.instants.fajr > nowMs) { nextKey = 'fajr'; nextMs = tomorrow.instants.fajr; }
    }
    const fmt = (ms) => (ms != null ? formatTimeInTimeZone(ms, tz) : '--:--');
    let current = 'none'; let currentAt = null;
    for (const key of ORDER) { if (key === 'sunrise') continue; const ms = instants[key]; if (ms != null && ms <= nowMs) { current = key; currentAt = ms; } }
    return {
        fajr: fmt(instants.fajr), sunrise: fmt(instants.sunrise), dhuhr: fmt(instants.dhuhr), asr: fmt(instants.asr), maghrib: fmt(instants.maghrib), isha: fmt(instants.isha),
        nextPrayer: nextKey || 'none', nextPrayerAt: nextMs,
        remainingNext: nextMs != null && nextMs > nowMs ? hms(nextMs - nowMs) : '00:00:00',
        currentPrayer: current, currentPrayerAt: currentAt, instants,
    };
}
