/* Prayer-time calculation inside the renderer — Rukn 1.1.17.
 * The main process computes TODAY's times (electron/services/
 * prayer.service.mjs) and the Capacitor bridge does the same on
 * mobile. This module computes ANY day's times in the renderer
 * itself (same `adhan` package, same method parameters) so pages
 * that need a whole month — the Ramadan imsakia — do not need a new
 * main-process or bridge channel.
 *
 * NOTE: the day is taken from the date's LOCAL components (the
 * device timezone). That matches the main service whenever the
 * device timezone equals the prayer location's timezone, which is
 * the normal case (the user sets one home location). Times are
 * absolute ms instants; the page formats them in the location
 * timezone via Intl. */

import { Coordinates, CalculationMethod, CalculationParameters, PrayerTimes } from 'adhan';
import { PRAYER_METHOD_KEYS } from './prayer-methods.js';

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
        France: () => {
            const p = new CalculationParameters('France');
            p.fajrAngle = 12;
            p.ishaAngle = 12;
            return p;
        },
    };
    const fn = map[method] || null;
    return fn ? fn() : CalculationMethod.NorthAmerica();
}

function validLatLon(lat, lon) {
    if (lat == null || lon == null) return false;
    const la = Number(lat);
    const lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

/**
 * Prayer instants (ms) for one day: { fajr, sunrise, dhuhr, asr, maghrib, isha }.
 * `date` may be a Date or 'YYYY-MM-DD'. Returns null when the location
 * or method is invalid, or the calculation throws.
 */
export function dayTimes({ lat, lon, method = 'UmmAlQura', date = new Date() } = {}) {
    if (!validLatLon(lat, lon)) return null;
    const key = PRAYER_METHOD_KEYS.includes(method) ? method : 'UmmAlQura';
    let d;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const [y, m, dd] = date.split('-').map(Number);
        d = new Date(y, m - 1, dd, 12, 0, 0);
    } else if (date instanceof Date) {
        d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
    } else {
        return null;
    }
    if (Number.isNaN(d.getTime())) return null;
    try {
        const pt = new PrayerTimes(new Coordinates(Number(lat), Number(lon)), d, paramsFor(key));
        const toMs = (x) => (x && !Number.isNaN(x.getTime()) ? x.getTime() : null);
        return {
            fajr: toMs(pt.fajr),
            sunrise: toMs(pt.sunrise),
            dhuhr: toMs(pt.dhuhr),
            asr: toMs(pt.asr),
            maghrib: toMs(pt.maghrib),
            isha: toMs(pt.isha),
        };
    } catch (_) {
        return null;
    }
}

/**
 * Prayer instants for every day of a Gregorian month:
 * [{ dateStr: 'YYYY-MM-DD', times: {...}|null }].
 */
export function monthTimes({ lat, lon, method = 'UmmAlQura', year, month } = {}) {
    const y = Number(year);
    const m = Number(month);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return [];
    const daysInMonth = new Date(y, m, 0).getDate();
    const out = [];
    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        out.push({ dateStr, times: dayTimes({ lat, lon, method, date: dateStr }) });
    }
    return out;
}
