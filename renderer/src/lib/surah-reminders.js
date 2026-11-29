/* Rukn 1.1.6 — Surah Al-Kahf / Al-Mulk reminders: pure logic, testable
 * in node. No imports from Electron or the DOM (except the optional
 * screenshot/test override hook, which production never sets). */

export const KAHF_SURAH = 18;
export const MULK_SURAH = 67;
export const KAHF_DEFAULT_TIME = '08:00'; /* Friday morning */
export const MULK_DEFAULT_TIME = '21:00'; /* evening */

export function isFriday(date) {
    return date.getDay() === 5;
}

/**
 * Night window for the Mulk card (evening/night): 18:00–05:00 by default.
 * Optional maghribMs/fajrMs (today's instants) make it exact: night is
 * now >= Maghrib OR now < Fajr.
 */
export function isNightTime(now, maghribMs = null, fajrMs = null) {
    if (maghribMs != null && fajrMs != null) {
        const t = now.getTime();
        /* Fajr is the next morning (after Maghrib): night is the single
         * interval [Maghrib, Fajr). If Fajr were earlier the same day,
         * the window wraps midnight instead. */
        if (fajrMs > maghribMs) return t >= maghribMs && t < fajrMs;
        return t >= maghribMs || t < fajrMs;
    }
    const h = now.getHours();
    return h >= 18 || h < 5;
}

/**
 * Screenshot/test hook: the app sets window.__RUKN_NOW_OVERRIDE__ to a
 * timestamp to preview time-gated cards (e.g. a Friday for the Kahf
 * card); production never sets it.
 */
export function effectiveNow() {
    try {
        const v = typeof window !== 'undefined' ? window.__RUKN_NOW_OVERRIDE__ : null;
        if (v) {
            const d = new Date(Number(v));
            if (!Number.isNaN(d.getTime())) return d;
        }
    } catch (_) { /* ignore */ }
    return new Date();
}

/** Kahf card: Fridays only, and only when its toggle is ON. */
export function shouldShowKahfCard(settings, now = effectiveNow()) {
    if (settings && settings.kahf_reminder === false) return false;
    return isFriday(now);
}

/** Mulk card: every evening/night, and only when its toggle is ON. */
export function shouldShowMulkCard(settings, now = effectiveNow(), maghribMs = null, fajrMs = null) {
    if (settings && settings.mulk_reminder === false) return false;
    return isNightTime(now, maghribMs, fajrMs);
}

/** Hash route that opens the reader at a surah (Home combines it with
 * requestFullscreenOnNextReader so the reader opens in fullscreen). */
export function surahReaderRoute(surahNumber) {
    return '#/quran/' + Number(surahNumber);
}

/**
 * Next occurrence (ms) of `weekday` (0=Sun..6=Sat) at wall-clock HH:MM,
 * strictly after `from` — the same day when the time is still ahead,
 * otherwise a week later. Used to arm the Friday Kahf reminder.
 */
export function nextWeekdayTime(weekday, hhmm, from = new Date()) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    const hh = m ? Number(m[1]) % 24 : 8;
    const mm = m ? Number(m[2]) : 0;
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), hh, mm, 0, 0);
    let add = (weekday - d.getDay() + 7) % 7;
    if (add === 0 && d.getTime() <= from.getTime()) add = 7;
    d.setDate(d.getDate() + add);
    return d.getTime();
}

/** Next occurrence (ms) of a daily wall-clock HH:MM after `from`. */
export function nextDailyTime(hhmm, from = new Date()) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    const hh = m ? Number(m[1]) % 24 : 21;
    const mm = m ? Number(m[2]) : 0;
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), hh, mm, 0, 0);
    if (d.getTime() <= from.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
}
