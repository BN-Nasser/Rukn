/* Qada tracking (متابعة القضاء) — Rukn 1.1.17.
 * Counter for missed prayers and missed fasts + recording making them up.
 * Pure logic + localStorage persistence, shared by desktop and mobile.
 *
 * Storage key 'rukn-qada-v1', shape:
 *   { prayers: { fajr, dhuhr, asr, maghrib, isha }, fasts: n,
 *     log: [{ id, kind: 'prayer'|'fast', prayer, change: +1|-1, at, date }],
 *     updatedAt: ms }
 * `change` is +1 when a missed prayer/fast is added, -1 when one is made
 * up. Counts never go below zero; making up more than owed is a no-op.
 * The log is capped (newest 200) — it is a recent-activity list, not an
 * archive. Follows the safeStorage + JSON pattern of khatmah.js. */

import { PRAYER_NAMES_AR } from './prayer-time.js';

export const STORAGE_KEY = 'rukn-qada-v1';
export const QADA_UPDATED_KEY = 'rukn-qada-updated-v1';
export const MAX_LOG_ENTRIES = 200;

export const QADA_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const QADA_PRAYER_LABELS = {
    fajr: PRAYER_NAMES_AR.fajr,
    dhuhr: PRAYER_NAMES_AR.dhuhr,
    asr: PRAYER_NAMES_AR.asr,
    maghrib: PRAYER_NAMES_AR.maghrib,
    isha: PRAYER_NAMES_AR.isha,
};

/** Local calendar day 'YYYY-MM-DD'. */
export function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function makeId() {
    return `q-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function clampCount(n) {
    const v = Math.floor(Number(n) || 0);
    return Math.max(0, Math.min(100000, v));
}

export function emptyQada() {
    return {
        prayers: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
        fasts: 0,
        log: [],
        updatedAt: 0,
    };
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

function sanitize(raw) {
    const out = emptyQada();
    if (!raw || typeof raw !== 'object') return out;
    const p = raw.prayers && typeof raw.prayers === 'object' ? raw.prayers : {};
    for (const k of QADA_PRAYERS) out.prayers[k] = clampCount(p[k]);
    out.fasts = clampCount(raw.fasts);
    if (Array.isArray(raw.log)) {
        out.log = raw.log
            .filter((e) => e && typeof e === 'object' && (e.kind === 'prayer' || e.kind === 'fast'))
            .slice(0, MAX_LOG_ENTRIES)
            .map((e) => ({
                id: typeof e.id === 'string' ? e.id : makeId(),
                kind: e.kind,
                prayer: e.kind === 'prayer' && QADA_PRAYERS.includes(e.prayer) ? e.prayer : null,
                change: e.change === -1 ? -1 : 1,
                at: Number(e.at) || 0,
                date: typeof e.date === 'string' ? e.date : '',
            }));
    }
    out.updatedAt = Number(raw.updatedAt) || 0;
    return out;
}

export function loadQada() {
    const store = safeStorage();
    if (!store) return emptyQada();
    let raw;
    try { raw = store.getItem(STORAGE_KEY); } catch (_) { return emptyQada(); }
    if (!raw) return emptyQada();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyQada(); }
    try { return sanitize(parsed); } catch (_) { return emptyQada(); }
}

export function saveQada(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const next = sanitize(state);
        next.updatedAt = Date.now();
        store.setItem(STORAGE_KEY, JSON.stringify(next));
        try { store.setItem(QADA_UPDATED_KEY, String(next.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

/* ---------- pure operations (return { state, applied }) ----------
 * `applied` is how many were actually added/removed (0 when the
 * request would have gone below zero, or the count was invalid). */

function applyChange(state, { kind, prayer = null, delta, at = Date.now(), date = todayStr() }) {
    const base = sanitize(state);
    const mag = clampCount(Math.abs(Number(delta) || 0));
    if (mag <= 0) return { state: base, applied: 0 };
    const dir = Number(delta) > 0 ? 1 : -1;
    if (kind === 'prayer') {
        if (!QADA_PRAYERS.includes(prayer)) return { state: base, applied: 0 };
        const cur = base.prayers[prayer];
        const next = dir > 0 ? cur + mag : Math.max(0, cur - mag);
        const applied = Math.abs(next - cur);
        if (!applied) return { state: base, applied: 0 };
        const log = [{ id: makeId(), kind: 'prayer', prayer, change: dir, at, date }, ...base.log]
            .slice(0, MAX_LOG_ENTRIES);
        return { state: { ...base, prayers: { ...base.prayers, [prayer]: next }, log }, applied };
    }
    if (kind === 'fast') {
        const cur = base.fasts;
        const next = dir > 0 ? cur + mag : Math.max(0, cur - mag);
        const applied = Math.abs(next - cur);
        if (!applied) return { state: base, applied: 0 };
        const log = [{ id: makeId(), kind: 'fast', prayer: null, change: dir, at, date }, ...base.log]
            .slice(0, MAX_LOG_ENTRIES);
        return { state: { ...base, fasts: next, log }, applied };
    }
    return { state: base, applied: 0 };
}

/** Add missed prayers (count defaults to 1). */
export function addMissedPrayer(state, prayer, count = 1, opts = {}) {
    return applyChange(state, { kind: 'prayer', prayer, delta: Math.abs(Number(count) || 1), ...opts });
}

/** Record making up prayers (count defaults to 1). */
export function makeUpPrayer(state, prayer, count = 1, opts = {}) {
    return applyChange(state, { kind: 'prayer', prayer, delta: -Math.abs(Number(count) || 1), ...opts });
}

/** Add a whole missed day (all five prayers at once). */
export function addMissedDay(state, count = 1, opts = {}) {
    let next = sanitize(state);
    let applied = 0;
    for (const p of QADA_PRAYERS) {
        const r = applyChange(next, { kind: 'prayer', prayer: p, delta: Math.abs(Number(count) || 1), ...opts });
        next = r.state;
        applied += r.applied;
    }
    return { state: next, applied };
}

/** Make up a whole day (one of each prayer). */
export function makeUpDay(state, count = 1, opts = {}) {
    let next = sanitize(state);
    let applied = 0;
    for (const p of QADA_PRAYERS) {
        const r = applyChange(next, { kind: 'prayer', prayer: p, delta: -Math.abs(Number(count) || 1), ...opts });
        next = r.state;
        applied += r.applied;
    }
    return { state: next, applied };
}

/** Add missed fasts (count defaults to 1). */
export function addMissedFast(state, count = 1, opts = {}) {
    return applyChange(state, { kind: 'fast', delta: Math.abs(Number(count) || 1), ...opts });
}

/** Record making up fasts (count defaults to 1). */
export function makeUpFast(state, count = 1, opts = {}) {
    return applyChange(state, { kind: 'fast', delta: -Math.abs(Number(count) || 1), ...opts });
}

/* ---------- derived totals ---------- */

export function totalMissedPrayers(state) {
    const s = sanitize(state);
    return QADA_PRAYERS.reduce((sum, p) => sum + s.prayers[p], 0);
}

export function totalMissedFasts(state) {
    return sanitize(state).fasts;
}

/** Whole missed prayer-days (total missed prayers / 5, rounded up). */
export function missedPrayerDays(state) {
    return Math.ceil(totalMissedPrayers(state) / 5);
}

export function qadaSummary(state) {
    const s = sanitize(state);
    return {
        perPrayer: { ...s.prayers },
        totalPrayers: totalMissedPrayers(s),
        prayerDays: missedPrayerDays(s),
        fasts: s.fasts,
        logCount: s.log.length,
    };
}
