// Habits — daily reading goals, streaks, levels and statistics (Rukn 1.1.17).
// Pure logic + localStorage persistence, shared by desktop and mobile.
// Follows the safeStorage + JSON pattern of khatmah.js / mushaf-marks.js,
// so it is unit-testable in plain Node (no localStorage there: load
// returns an empty state, save returns false).
//
// The Khatmah plan already tracks its own progress and streak, but it has
// no daily goal outside a plan, no levels and no statistics — this module
// is the home for those. Reading is recorded automatically whenever a
// wird is marked complete (Khatmah / Current Wird / reader), and the user
// can also log pages / ayahs / minutes manually (including past days).
//
// Storage key 'rukn-habits-v1', shape:
//   { goal: { type: 'pages'|'ayahs'|'minutes', amount },
//     log: { 'YYYY-MM-DD': { pages, ayahs, minutes } },
//     updatedAt: ms-epoch }
// Levels are derived from the TOTAL ayahs read (6,236 = one full mushaf):
// they never go down, and they say nothing about memorisation — only
// about how much was read.

export const STORAGE_KEY = 'rukn-habits-v1';
export const HABITS_UPDATED_KEY = 'rukn-habits-updated-v1';

export const GOAL_TYPES = [
    { id: 'pages', label: 'صفحات', max: 604 },
    { id: 'ayahs', label: 'آيات', max: 6236 },
    { id: 'minutes', label: 'دقائق', max: 1440 },
];

/* One hizb (10 pages) a day — the classic daily wird. */
export const DEFAULT_GOAL = { type: 'pages', amount: 10 };

export const MAX_LOG_DAYS = 730;
export const MAX_DAY_VALUE = 100000;
export const TOTAL_PAGES = 604;

/* Levels by total ayahs read. Thresholds are cumulative mushaf reads:
 * 100 / 500 / 1,500 / 3,000 ayahs, then 1 / 2 / 5 full readings
 * (6,236 ayahs = one complete mushaf). */
export const LEVELS = [
    { min: 0, name: 'مبتدئ' },
    { min: 100, name: 'مواظب' },
    { min: 500, name: 'قارئ' },
    { min: 1500, name: 'مثابر' },
    { min: 3000, name: 'متميز' },
    { min: 6236, name: 'متقدم' },
    { min: 12472, name: 'سفير القرآن' },
    { min: 31180, name: 'قدوة' },
];

export function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function isYesterday(dateStr, today = todayStr()) {
    if (!dateStr) return false;
    const t = new Date(`${today}T12:00:00`);
    t.setDate(t.getDate() - 1);
    return todayStr(t) === dateStr;
}

function validDateStr(v) {
    if (typeof v !== 'string') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const d = new Date(`${v}T12:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    return todayStr(d) === v ? v : null;
}

function clampInt(n, min, max, fallback) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(v)));
}

function cleanDay(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const pages = clampInt(raw.pages, 0, MAX_DAY_VALUE, 0);
    const ayahs = clampInt(raw.ayahs, 0, MAX_DAY_VALUE, 0);
    const minutes = clampInt(raw.minutes, 0, MAX_DAY_VALUE, 0);
    if (!pages && !ayahs && !minutes) return null;
    return { pages, ayahs, minutes };
}

function cleanGoal(raw) {
    const type = raw && typeof raw.type === 'string' ? raw.type : '';
    const found = GOAL_TYPES.find((g) => g.id === type);
    if (!found) return { ...DEFAULT_GOAL };
    return { type: found.id, amount: clampInt(raw.amount, 1, found.max, DEFAULT_GOAL.amount) };
}

/* --- state --- */

export function emptyHabits() {
    return { goal: { ...DEFAULT_GOAL }, log: {}, updatedAt: 0 };
}

/* Sanitise any raw object into a valid habits state (never throws).
 * Keeps at most MAX_LOG_DAYS entries (newest first) and drops empty days. */
export function normalizeHabits(raw) {
    const out = emptyHabits();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    out.goal = cleanGoal(raw.goal);
    out.updatedAt = Number(raw.updatedAt) || 0;
    if (raw.log && typeof raw.log === 'object') {
        const dates = Object.keys(raw.log).filter((d) => validDateStr(d)).sort().reverse();
        for (const d of dates.slice(0, MAX_LOG_DAYS)) {
            const day = cleanDay(raw.log[d]);
            if (day) out.log[d] = day;
        }
    }
    return out;
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

export function loadHabits() {
    const store = safeStorage();
    if (!store) return emptyHabits();
    let raw;
    try { raw = store.getItem(STORAGE_KEY); } catch (_) { return emptyHabits(); }
    if (!raw) return emptyHabits();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyHabits(); }
    try { return normalizeHabits(parsed); } catch (_) { return emptyHabits(); }
}

export function loadHabitsUpdatedAt() {
    const store = safeStorage();
    if (!store) return 0;
    try { return Number(store.getItem(HABITS_UPDATED_KEY)) || 0; } catch (_) { return 0; }
}

export function saveHabits(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const clean = normalizeHabits(state);
        clean.updatedAt = Date.now();
        store.setItem(STORAGE_KEY, JSON.stringify(clean));
        try { store.setItem(HABITS_UPDATED_KEY, String(clean.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

/* --- recording --- */

/* Pure: add a reading amount to one day. Returns a new state. */
export function addReading(state, { date, pages = 0, ayahs = 0, minutes = 0 } = {}) {
    const s = normalizeHabits(state);
    const d = validDateStr(date) || todayStr();
    const day = s.log[d] || { pages: 0, ayahs: 0, minutes: 0 };
    const next = {
        pages: clampInt(day.pages + Number(pages || 0), 0, MAX_DAY_VALUE, day.pages),
        ayahs: clampInt(day.ayahs + Number(ayahs || 0), 0, MAX_DAY_VALUE, day.ayahs),
        minutes: clampInt(day.minutes + Number(minutes || 0), 0, MAX_DAY_VALUE, day.minutes),
    };
    if (!next.pages && !next.ayahs && !next.minutes) return s;
    return { ...s, log: { ...s.log, [d]: next }, updatedAt: Date.now() };
}

/* Storage version: record reading for a day (today by default) and save.
 * Returns the new state, or null when there is nothing to record. */
export function recordReading(input) {
    const pages = Number((input && input.pages) || 0);
    const ayahs = Number((input && input.ayahs) || 0);
    const minutes = Number((input && input.minutes) || 0);
    if (pages <= 0 && ayahs <= 0 && minutes <= 0) return null;
    const next = addReading(loadHabits(), input);
    if (!saveHabits(next)) return null;
    return next;
}

/* The automatic hook: a completed wird read N pages today. */
export function recordWirdDone(pages) {
    const n = clampInt(pages, 1, TOTAL_PAGES, 0);
    if (!n) return null;
    return recordReading({ pages: n });
}

/* Pure: set the daily goal. Returns a new state (does not save). */
export function setGoal(state, type, amount) {
    const s = normalizeHabits(state);
    const next = cleanGoal({ type, amount });
    return { ...s, goal: next, updatedAt: Date.now() };
}

/* Storage version of setGoal. */
export function saveGoal(type, amount) {
    const next = setGoal(loadHabits(), type, amount);
    if (!saveHabits(next)) return null;
    return next;
}

/* --- reading totals --- */

export function dayTotal(log, date) {
    const d = validDateStr(date);
    if (!d) return { pages: 0, ayahs: 0, minutes: 0 };
    const day = (log && typeof log === 'object' ? log[d] : null) || { pages: 0, ayahs: 0, minutes: 0 };
    return {
        pages: clampInt(day.pages, 0, MAX_DAY_VALUE, 0),
        ayahs: clampInt(day.ayahs, 0, MAX_DAY_VALUE, 0),
        minutes: clampInt(day.minutes, 0, MAX_DAY_VALUE, 0),
    };
}

/* Totals over a log (or a filtered subset): { pages, ayahs, minutes, days }. */
export function totals(log) {
    const out = { pages: 0, ayahs: 0, minutes: 0, days: 0 };
    if (!log || typeof log !== 'object') return out;
    for (const d of Object.keys(log)) {
        const day = cleanDay(log[d]);
        if (!day) continue;
        out.pages += day.pages;
        out.ayahs += day.ayahs;
        out.minutes += day.minutes;
        out.days += 1;
    }
    return out;
}

/* Totals for the last N days ending today (inclusive). */
export function lastNDaysTotals(log, n, today = todayStr()) {
    const days = Math.max(1, Math.floor(Number(n) || 7));
    const end = new Date(`${today}T12:00:00`);
    const out = { pages: 0, ayahs: 0, minutes: 0, days: 0 };
    for (let i = 0; i < days; i++) {
        const d = new Date(end);
        d.setDate(d.getDate() - i);
        const day = cleanDay(log && log[todayStr(d)]);
        if (!day) continue;
        out.pages += day.pages;
        out.ayahs += day.ayahs;
        out.minutes += day.minutes;
        out.days += 1;
    }
    return out;
}

/* Per-day series for the last N days (oldest first) — for the week chart. */
export function lastNDays(log, n, today = todayStr()) {
    const days = Math.max(1, Math.floor(Number(n) || 7));
    const end = new Date(`${today}T12:00:00`);
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(end);
        d.setDate(d.getDate() - i);
        const key = todayStr(d);
        out.push({ date: key, ...dayTotal(log, key) });
    }
    return out;
}

/* --- goal --- */

/* Progress toward today's goal: { target, done, pct, met }. */
export function goalProgress(state, date = todayStr()) {
    const s = normalizeHabits(state);
    const day = dayTotal(s.log, date);
    const target = s.goal.amount || 0;
    const done = s.goal.type === 'ayahs' ? day.ayahs : s.goal.type === 'minutes' ? day.minutes : day.pages;
    return {
        type: s.goal.type,
        target,
        done,
        pct: target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0,
        met: target > 0 && done >= target,
    };
}

export function goalMet(state, date = todayStr()) {
    return goalProgress(state, date).met;
}

/* --- streaks --- */

/* Current streak: consecutive days with any reading, ending today — or
 * ending yesterday when today is not logged yet (the streak is not lost
 * before the user has read today). */
export function currentStreak(log, today = todayStr()) {
    if (!log || typeof log !== 'object') return 0;
    let cursor = new Date(`${today}T12:00:00`);
    if (!cleanDay(log[todayStr(cursor)])) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    for (;;) {
        if (!cleanDay(log[todayStr(cursor)])) break;
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
        if (streak > MAX_LOG_DAYS) break;
    }
    return streak;
}

/* Longest run of consecutive reading days in the whole log. */
export function longestStreak(log) {
    if (!log || typeof log !== 'object') return 0;
    const dates = Object.keys(log).filter((d) => validDateStr(d) && cleanDay(log[d])).sort();
    let best = 0;
    let run = 0;
    let prev = null;
    for (const d of dates) {
        if (prev && isYesterday(prev, d)) run += 1;
        else run = 1;
        if (run > best) best = run;
        prev = d;
    }
    return best;
}

/* --- levels --- */

/* Level for a total number of ayahs read.
 * Returns { index, name, min, nextMin, nextName, progress } — progress is
 * the fraction toward the next level (1 at the top level). */
export function levelFor(totalAyahs) {
    const total = Math.max(0, Math.floor(Number(totalAyahs) || 0));
    let idx = 0;
    for (let i = 0; i < LEVELS.length; i++) {
        if (total >= LEVELS[i].min) idx = i;
        else break;
    }
    const cur = LEVELS[idx];
    const next = LEVELS[idx + 1] || null;
    const progress = next
        ? Math.min(1, Math.max(0, (total - cur.min) / (next.min - cur.min)))
        : 1;
    return {
        index: idx,
        level: idx + 1,
        name: cur.name,
        min: cur.min,
        nextMin: next ? next.min : null,
        nextName: next ? next.name : null,
        progress,
    };
}

/* --- sync merge --- */

/* Merge two habits states (local + remote). Pure, never mutates inputs.
 * Goal: latest updatedAt wins. Log: per-day max per counter — reading
 * only ever grows, so the max is the union (same rule as tasbih stats).
 * Never subtracts. */
export function mergeHabits(local, remote) {
    const L = normalizeHabits(local);
    const R = normalizeHabits(remote);
    const goal = (Number(R.updatedAt) || 0) >= (Number(L.updatedAt) || 0) ? R.goal : L.goal;
    const log = {};
    for (const d of new Set([...Object.keys(L.log), ...Object.keys(R.log)])) {
        const a = L.log[d] || { pages: 0, ayahs: 0, minutes: 0 };
        const b = R.log[d] || { pages: 0, ayahs: 0, minutes: 0 };
        const day = {
            pages: Math.max(a.pages || 0, b.pages || 0),
            ayahs: Math.max(a.ayahs || 0, b.ayahs || 0),
            minutes: Math.max(a.minutes || 0, b.minutes || 0),
        };
        if (day.pages || day.ayahs || day.minutes) log[d] = day;
    }
    return {
        goal: { ...goal },
        log,
        updatedAt: Math.max(Number(L.updatedAt) || 0, Number(R.updatedAt) || 0),
    };
}
