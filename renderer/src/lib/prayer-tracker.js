/* Prayer tracking + streaks + stats (تتبّع الصلوات) — Rukn 1.1.17.
 * Pure logic + localStorage persistence, shared by desktop and mobile.
 * Builds on the existing prayer times + adhan (those tell WHEN a prayer
 * is due; this records WHETHER the user prayed it).
 *
 * Storage key 'rukn-prayer-tracker-v1', shape:
 *   { days: { 'YYYY-MM-DD': { fajr, dhuhr, asr, maghrib, isha } },
 *     updatedAt: ms }
 * Each prayer value: 'done' (صليتها) | 'late' (صليتها متأخرة) |
 * 'missed' (فاتتني) | null/undefined (not marked yet).
 * A day is COMPLETE when all five are 'done' or 'late' (prayed).
 * Streak = consecutive complete days. Device-only (like the khatmah
 * groups): not synced yet — see the report.
 * Follows the safeStorage + JSON pattern of khatmah.js. */

import { PRAYER_NAMES_AR } from './prayer-time.js';

export const STORAGE_KEY = 'rukn-prayer-tracker-v1';
export const TRACKER_UPDATED_KEY = 'rukn-prayer-tracker-updated-v1';

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABELS = {
    fajr: PRAYER_NAMES_AR.fajr,
    dhuhr: PRAYER_NAMES_AR.dhuhr,
    asr: PRAYER_NAMES_AR.asr,
    maghrib: PRAYER_NAMES_AR.maghrib,
    isha: PRAYER_NAMES_AR.isha,
};

/* Status labels shown in the UI. */
export const PRAYER_STATUSES = [
    { key: 'done', label: 'صليتها' },
    { key: 'late', label: 'صليتها متأخرة' },
    { key: 'missed', label: 'فاتتني' },
];
export const STATUS_KEYS = PRAYER_STATUSES.map((s) => s.key);

export function statusLabel(key) {
    return (PRAYER_STATUSES.find((s) => s.key === key) || {}).label || '';
}

/** Local calendar day 'YYYY-MM-DD'. */
export function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function shiftDay(dateStr, delta) {
    const t = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(t.getTime())) return '';
    t.setDate(t.getDate() + delta);
    return todayStr(t);
}

function clampStatus(v) {
    return STATUS_KEYS.includes(v) ? v : null;
}

function cleanDay(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const p of PRAYERS) {
        const v = clampStatus(raw[p]);
        if (v) out[p] = v;
    }
    return out;
}

/* ---------- state ---------- */

export function emptyTracker() {
    return { days: {}, updatedAt: 0 };
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

export function loadTracker() {
    const store = safeStorage();
    if (!store) return emptyTracker();
    let raw;
    try { raw = store.getItem(STORAGE_KEY); } catch (_) { return emptyTracker(); }
    if (!raw) return emptyTracker();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyTracker(); }
    if (!parsed || typeof parsed !== 'object') return emptyTracker();
    const days = {};
    const src = parsed.days && typeof parsed.days === 'object' ? parsed.days : {};
    for (const [date, day] of Object.entries(src)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const clean = cleanDay(day);
        if (Object.keys(clean).length) days[date] = clean;
    }
    return { days, updatedAt: Number(parsed.updatedAt) || 0 };
}

export function saveTracker(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const next = { days: (state && state.days) || {}, updatedAt: Date.now() };
        store.setItem(STORAGE_KEY, JSON.stringify(next));
        try { store.setItem(TRACKER_UPDATED_KEY, String(next.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

/* ---------- pure operations (return new state) ---------- */

/** Mark one prayer on one day. Pure — returns a new state object. */
export function markPrayer(state, dateStr, prayer, status) {
    const base = state && typeof state === 'object' ? state : emptyTracker();
    if (!PRAYERS.includes(prayer) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) {
        return { days: { ...(base.days || {}) }, updatedAt: base.updatedAt || 0 };
    }
    const days = { ...(base.days || {}) };
    const day = { ...(days[dateStr] || {}) };
    const v = clampStatus(status);
    if (v) day[prayer] = v;
    else delete day[prayer];
    if (Object.keys(day).length) days[dateStr] = day;
    else delete days[dateStr];
    return { days, updatedAt: base.updatedAt || 0 };
}

/** Mark the whole day as prayed (all five 'done'). */
export function markDayDone(state, dateStr) {
    let next = state && typeof state === 'object' ? state : emptyTracker();
    for (const p of PRAYERS) next = markPrayer(next, dateStr, p, 'done');
    return next;
}

/* ---------- derived stats ---------- */

/** One day's summary: { prayed, missed, marked, complete }. */
export function daySummary(day) {
    const d = day && typeof day === 'object' ? day : {};
    let prayed = 0;
    let missed = 0;
    let marked = 0;
    for (const p of PRAYERS) {
        const v = d[p];
        if (!v) continue;
        marked += 1;
        if (v === 'done' || v === 'late') prayed += 1;
        else if (v === 'missed') missed += 1;
    }
    return { prayed, missed, marked, complete: prayed === PRAYERS.length };
}

export function isDayComplete(day) {
    return daySummary(day).complete;
}

/**
 * Current streak: consecutive complete days ending today. When today is
 * not complete yet, the streak counts back from yesterday (so an
 * unfinished today never zeroes a live streak at noon).
 */
export function currentStreak(state, today = todayStr()) {
    const days = (state && state.days) || {};
    let streak = 0;
    let cursor = today;
    if (!isDayComplete(days[cursor])) cursor = shiftDay(cursor, -1);
    while (cursor && isDayComplete(days[cursor])) {
        streak += 1;
        cursor = shiftDay(cursor, -1);
    }
    return streak;
}

/** Longest run of consecutive complete days anywhere in the record. */
export function bestStreak(state) {
    const days = (state && state.days) || {};
    const dates = Object.keys(days).filter((d) => isDayComplete(days[d])).sort();
    if (!dates.length) return 0;
    let best = 1;
    let run = 1;
    for (let i = 1; i < dates.length; i++) {
        if (shiftDay(dates[i - 1], 1) === dates[i]) {
            run += 1;
            if (run > best) best = run;
        } else {
            run = 1;
        }
    }
    return best;
}

/** Last 7 days (ending today): { prayed, total, daysComplete, percent }. */
export function weekStats(state, today = todayStr()) {
    const days = (state && state.days) || {};
    let prayed = 0;
    let daysComplete = 0;
    for (let i = 0; i < 7; i++) {
        const s = daySummary(days[shiftDay(today, -i)]);
        prayed += s.prayed;
        if (s.complete) daysComplete += 1;
    }
    const total = 7 * PRAYERS.length;
    return { prayed, total, daysComplete, percent: Math.round((prayed / total) * 100) };
}

/** Current calendar month so far: { prayed, total, daysComplete, percent, daysSoFar }. */
export function monthStats(state, today = todayStr()) {
    const days = (state && state.days) || {};
    const dayNum = Number(String(today).slice(8, 10)) || 1;
    let prayed = 0;
    let daysComplete = 0;
    for (let i = 0; i < dayNum; i++) {
        const s = daySummary(days[shiftDay(today, -i)]);
        prayed += s.prayed;
        if (s.complete) daysComplete += 1;
    }
    const total = dayNum * PRAYERS.length;
    return { prayed, total, daysComplete, daysSoFar: dayNum, percent: Math.round((prayed / total) * 100) };
}

/** Total prayed prayers on record. */
export function totalPrayed(state) {
    const days = (state && state.days) || {};
    let n = 0;
    for (const day of Object.values(days)) n += daySummary(day).prayed;
    return n;
}

/** Total missed prayers on record. */
export function totalMissed(state) {
    const days = (state && state.days) || {};
    let n = 0;
    for (const day of Object.values(days)) n += daySummary(day).missed;
    return n;
}
