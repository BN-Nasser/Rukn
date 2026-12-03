/* Prayer tools sync — Rukn 1.1.22.
 * Feeds the native Android layer (RuknPrayerTools plugin) through
 * bridge.prayerTools. On desktop the bridge has no prayerTools, so every
 * call degrades to a no-op. Times are computed by the renderer's own
 * engine (prayer-times-calc) — fully offline. */

import { dayTimes } from './prayer-times-calc.js';
import { PRAYER_NAMES_AR } from './prayer-time.js';
import { loadIqama, selectedMosque, DEFAULT_OFFSETS } from './iqama.js';
import { hijriParts, hijriMonthName } from './hijri-calendar.js';
import * as bridge from './bridge.js';

export const ALERT_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

function locOf(settings) {
    const lat = Number(settings && settings.prayer_lat);
    const lon = Number(settings && settings.prayer_lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon, method: (settings && settings.Calculation) || 'UmmAlQura' };
}

/** [{ name, atMs }] for today's and tomorrow's remaining prayers. */
export function prayerAlertPayload(settings, nowMs = Date.now()) {
    const enabled = !!(settings && settings.nextprayer_alert === true);
    const loc = locOf(settings);
    if (!enabled || !loc) return { enabled: false, prayers: [] };
    const prayers = [];
    for (const offset of [0, 1]) {
        const t = dayTimes({ ...loc, date: new Date(nowMs + offset * 86400000) });
        if (!t) continue;
        for (const key of ALERT_PRAYERS) {
            const atMs = t[key];
            if (Number.isFinite(atMs) && atMs > nowMs - 60_000) {
                prayers.push({ name: PRAYER_NAMES_AR[key] || key, atMs });
            }
        }
    }
    return { enabled: true, prayers };
}

/** { enabled, events:[atMs], restoreMinutes } for auto-silent at adhan. */
export function autoSilentPayload(settings, nowMs = Date.now()) {
    const enabled = !!(settings && settings.auto_silent === true);
    const loc = locOf(settings);
    if (!enabled || !loc) return { enabled: false, events: [], restoreMinutes: 30 };
    let restoreMinutes = Math.round(Number(settings.auto_silent_restore_minutes));
    if (!Number.isFinite(restoreMinutes) || restoreMinutes < 5 || restoreMinutes > 180) restoreMinutes = 30;
    const events = [];
    for (const offset of [0, 1]) {
        const t = dayTimes({ ...loc, date: new Date(nowMs + offset * 86400000) });
        if (!t) continue;
        for (const key of ALERT_PRAYERS) {
            const atMs = t[key];
            if (Number.isFinite(atMs) && atMs > nowMs) events.push(atMs);
        }
    }
    return { enabled: true, events, restoreMinutes };
}

const WIDGET_TIME_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

function hijriLabel(date) {
    const p = hijriParts(date);
    if (!p) return '';
    return `${p.day} ${hijriMonthName(p.month)} ${p.year}`;
}

/** Home-screen widget payload (Rukn 1.1.23): today's six times + the
 * next prayer + its iqama offset + the Hijri date. null without a
 * location. The native plugin merges this into the stored widget
 * data, so keys it does not carry (shape, ayah — set from the widget
 * studio) are preserved. */
export function widgetPayload(settings, nowMs = Date.now()) {
    if (!settings) return null; // Number(null) is 0 — locOf would read it as lat 0
    const loc = locOf(settings);
    if (!loc) return null;
    const today = dayTimes({ ...loc, date: new Date(nowMs) });
    if (!today) return null;
    const times = {};
    for (const key of WIDGET_TIME_KEYS) {
        if (Number.isFinite(today[key])) times[key] = today[key];
    }
    let nextPrayer = '';
    let nextPrayerAt = 0;
    for (const key of ALERT_PRAYERS) {
        const atMs = today[key];
        if (Number.isFinite(atMs) && atMs > nowMs) { nextPrayer = key; nextPrayerAt = atMs; break; }
    }
    if (!nextPrayer) {
        const tomorrow = dayTimes({ ...loc, date: new Date(nowMs + 86400000) });
        if (tomorrow && Number.isFinite(tomorrow.fajr)) { nextPrayer = 'fajr'; nextPrayerAt = tomorrow.fajr; }
    }
    let iqamaMinutes = -1;
    if (nextPrayer) {
        let offsets = DEFAULT_OFFSETS;
        try {
            const sel = selectedMosque(loadIqama());
            if (sel && sel.offsets) offsets = sel.offsets;
        } catch (_) { /* defaults */ }
        const v = offsets[nextPrayer];
        iqamaMinutes = Number.isFinite(v) ? v : -1;
    }
    return {
        nextPrayer,
        nextPrayerAt,
        iqamaMinutes,
        hijri: hijriLabel(new Date(nowMs)),
        times,
    };
}

let lastSyncMinute = -1;

/**
 * Push both payloads to the native layer. Throttled to one sync per
 * minute; cheap no-op on desktop (no bridge.prayerTools).
 */
export async function syncPrayerTools(settings, nowMs = Date.now()) {
    const api = bridge && bridge.prayerTools;
    if (!api || typeof api.syncAlert !== 'function') return { synced: false, reason: 'no-plugin' };
    const minute = Math.floor(nowMs / 60_000);
    if (minute === lastSyncMinute) return { synced: false, reason: 'throttled' };
    lastSyncMinute = minute;
    try {
        await api.syncAlert(prayerAlertPayload(settings, nowMs));
        await api.syncAutoSilent(autoSilentPayload(settings, nowMs));
        /* Rukn 1.1.23: keep the home-screen widgets (w1 times, w2 next
         * prayer) fresh on the same one-minute cadence. On desktop
         * widget.push resolves { updated: false } — harmless. */
        try {
            if (bridge.widget && typeof bridge.widget.push === 'function') {
                const payload = widgetPayload(settings, nowMs);
                if (payload) await bridge.widget.push(payload);
            }
        } catch (_) { /* widget push must never break the sync */ }
        return { synced: true };
    } catch (_) {
        return { synced: false, reason: 'error' };
    }
}

/** Test hook: reset the throttle. */
export function resetPrayerToolsThrottle() {
    lastSyncMinute = -1;
}
