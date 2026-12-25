/* Prayer times service: 100% local — computes from coordinates stored in
 * settings (user-entered). No external APIs. */

import { Coordinates, CalculationMethod, CalculationParameters, PrayerTimes } from 'adhan';
import { civilPartsInTimeZone, formatTimeInTimeZone } from './intl-date.mjs';
import logger from '../core/logger.mjs';

export const METHODS = ['UmmAlQura', 'MuslimWorldLeague', 'Egyptian', 'Karachi', 'Dubai', 'Qatar', 'Kuwait', 'Singapore', 'Turkey', 'Tehran', 'France'];

const ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

function paramsFor(method) {
    const map = {
        MuslimWorldLeague: CalculationMethod.MuslimWorldLeague(),
        Egyptian: CalculationMethod.Egyptian(),
        Karachi: CalculationMethod.Karachi(),
        UmmAlQura: CalculationMethod.UmmAlQura(),
        Dubai: CalculationMethod.Dubai(),
        Qatar: CalculationMethod.Qatar(),
        Kuwait: CalculationMethod.Kuwait(),
        Singapore: CalculationMethod.Singapore(),
        Turkey: CalculationMethod.Turkey(),
        Tehran: CalculationMethod.NorthAmerica(),
        /* The adhan library does not ship a "France" method in v4, so build
         * it from the UOIF (Union des organisations islamiques de France)
         * parameters: a fixed angle method (Approximate) with 12° for both
         * Fajr and Isha (Issue #58). */
        France: (() => {
            const p = new CalculationParameters('France');
            p.fajrAngle = 12;
            p.ishaAngle = 12;
            return p;
        })(),
    };
    return map[method] || CalculationMethod.NorthAmerica();
}

function tzOf(settings) {
    return settings?.prayer_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/* The location's civil date as a local-noon Date. The adhan library
 * derives the calendar day from the date it is given via local getters
 * (getFullYear/getMonth/getDate), so local noon carries the intended
 * civil date on any device timezone, while the civil date itself is
 * read in the prayer location's timezone via Intl. */
function civilDate({ year, month, day }) {
    return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/* The adhan library builds its results as absolute UTC instants. */
function toInstant(dt) {
    return dt && !Number.isNaN(dt.getTime()) ? dt.getTime() : null;
}

/* All five instants (plus sunrise) as absolute ms timestamps — the same
 * values used for display, countdown and the notification timers, so every
 * consumer sees one consistent, exact schedule. */
function computeForCivilDate(settings, civil, now) {
    const lat = Number(settings?.prayer_lat);
    const lon = Number(settings?.prayer_lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return { error: 'no_location' };
    }
    try {
        const tz = tzOf(settings);
        const params = paramsFor(settings?.Calculation || 'UmmAlQura');
        const pt = new PrayerTimes(new Coordinates(lat, lon), civilDate(civil), params);
        return {
            tz,
            now,
            instants: {
                fajr: toInstant(pt.fajr),
                sunrise: toInstant(pt.sunrise),
                dhuhr: toInstant(pt.dhuhr),
                asr: toInstant(pt.asr),
                maghrib: toInstant(pt.maghrib),
                isha: toInstant(pt.isha),
            },
        };
    } catch (e) {
        logger.error('Prayer times failed', { error: e.message, stack: String(e && e.stack || '') });
        return { error: 'calculation_failed' };
    }
}

function computeInstants(settings, at) {
    const now = at instanceof Date ? at : new Date();
    try {
        return computeForCivilDate(settings, civilPartsInTimeZone(now, tzOf(settings)), now);
    } catch (e) {
        logger.error('Prayer times failed', { error: e.message, stack: String(e && e.stack || '') });
        return { error: 'calculation_failed' };
    }
}

const pad2 = (n) => String(n).padStart(2, '0');
function hms(ms) {
    const t = Math.max(0, Math.floor(ms / 1000));
    return `${pad2(Math.floor(t / 3600))}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}`;
}

/* Coordinates come from settings (prayer_lat / prayer_lon) — user-entered, local. */
export function times(settings) {
    const r = computeInstants(settings);
    if (r.error) return { error: r.error };
    const { instants, tz, now } = r;
    const nowMs = now.getTime();

    /* next prayer = first instant strictly after now; after Isha roll to
     * tomorrow's Fajr (matches the old sunrise/none handling). */
    let nextKey = null;
    let nextMs = null;
    for (const key of ORDER) {
        const ms = instants[key];
        if (ms != null && ms > nowMs) { nextKey = key; nextMs = ms; break; }
    }
    if (!nextMs || nextMs <= nowMs) {
        /* After Isha: compute tomorrow's Fajr from the location's next
         * civil date, so it is correct even when the device timezone
         * differs from the prayer location. */
        const civil = civilPartsInTimeZone(now, tz);
        const next = new Date(Date.UTC(civil.year, civil.month - 1, civil.day + 1));
        const tomorrow = computeForCivilDate(settings,
            { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() }, now);
        if (!tomorrow.error && tomorrow.instants.fajr != null && tomorrow.instants.fajr > nowMs) {
            nextKey = 'fajr';
            nextMs = tomorrow.instants.fajr;
        }
    }

    /* ASCII digits only: the renderer countdown regex cannot parse
     * Arabic-Indic digits. */
    const remaining = nextMs != null && nextMs > nowMs ? hms(nextMs - nowMs) : '00:00:00';
    const fmt = (ms) => (ms != null ? formatTimeInTimeZone(ms, tz) : '--:--');

    /* current prayer = most recently started (sunrise is not a prayer);
     * currentPrayerAt = its adhan instant (ms) so the UI can show an
     * elapsed-since-adhan counter */
    let current = 'none';
    let currentAt = null;
    for (const key of ORDER) {
        if (key === 'sunrise') continue;
        const ms = instants[key];
        if (ms != null && ms <= nowMs) { current = key; currentAt = ms; }
    }

    return {
        fajr: fmt(instants.fajr),
        sunrise: fmt(instants.sunrise),
        dhuhr: fmt(instants.dhuhr),
        asr: fmt(instants.asr),
        maghrib: fmt(instants.maghrib),
        isha: fmt(instants.isha),
        nextPrayer: nextKey || 'none',
        nextPrayerAt: nextMs,
        remainingNext: remaining,
        currentPrayer: current,
        currentPrayerAt: currentAt,
        /* Stage 4 widgets: absolute instants for day-progress + lists */
        instants,
    };
}

/* Absolute timestamps (ms) of today's five prayer instants — used by the
 * notification service to arm precise timers without doing timezone math
 * on the formatted strings. */
export function targets(settings) {
    const r = computeInstants(settings);
    if (r.error) return { error: r.error };
    return r.instants;
}

/* Instants for an arbitrary day (qiyam: yesterday maghrib / tomorrow fajr). */
export function targetsAt(settings, at) {
    const r = computeInstants(settings, at);
    if (r.error) return { error: r.error };
    return r.instants;
}

/* Stage 5 imsakiya: every day of a month from the same computation.
 * Rows carry formatted times + absolute fajr/maghrib instants. */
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
