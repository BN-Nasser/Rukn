/* Quran reading goals & stats (Stage 5 §5.11): a daily page goal (off
 * by default), a 120-day log of pages read, stats today / streak /
 * 7d / 30d / distinct pages. A page counts only after the reader has
 * stayed on it ~8 seconds, never on a swipe past, and once per day.
 * Stored locally in `rukn-goals-v1`, separate from the khatma plan.
 * Pure logic with an injectable clock + storage for tests. */

export const GOALS_KEY = 'rukn-goals-v1';
export const DWELL_MS = 8000;
export const LOG_DAYS = 120;

export const dayKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function emptyGoals() {
    return { goalPages: 0, log: {} }; /* goalPages 0 = off */
}

export function normalizeGoals(raw) {
    const out = emptyGoals();
    if (!raw || typeof raw !== 'object') return out;
    const g = Number(raw.goalPages);
    out.goalPages = Number.isFinite(g) && g > 0 && g <= 604 ? Math.round(g) : 0;
    if (raw.log && typeof raw.log === 'object' && !Array.isArray(raw.log)) {
        for (const [k, v] of Object.entries(raw.log)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(v)) continue;
            const pages = [...new Set(v.map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= 604))].sort((a, b) => a - b);
            if (pages.length) out.log[k] = pages;
        }
    }
    return out;
}

function prune(state, now) {
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (LOG_DAYS - 1));
    const cutKey = dayKey(cutoff);
    for (const k of Object.keys(state.log)) if (k < cutKey) delete state.log[k];
    return state;
}

/* Dwell tracker: call `see(page, nowMs)` when a page becomes visible
 * and `tick(nowMs)` (or see another page) to settle. Returns the pages
 * newly counted. A page seen for < DWELL_MS never counts. */
export function createDwellTracker(state, { dwellMs = DWELL_MS } = {}) {
    let current = null; /* { pages:[...], since } */
    const settle = (nowMs) => {
        if (!current) return [];
        const { pages, since } = current;
        current = null;
        if (nowMs - since < dwellMs) return [];
        const counted = [];
        const key = dayKey(new Date(nowMs));
        const day = new Set(state.log[key] || []);
        for (const p of pages) {
            if (!day.has(p)) { day.add(p); counted.push(p); }
        }
        if (counted.length) {
            state.log[key] = [...day].sort((a, b) => a - b);
            prune(state, new Date(nowMs));
        }
        return counted;
    };
    return {
        see(pages, nowMs = Date.now()) {
            const list = (Array.isArray(pages) ? pages : [pages])
                .map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= 604);
            const same = current && current.pages.length === list.length
                && current.pages.every((p, i) => p === list[i]);
            if (same) return [];
            const counted = settle(nowMs);
            current = list.length ? { pages: list, since: nowMs } : null;
            return counted;
        },
        tick(nowMs = Date.now()) {
            if (!current || nowMs - current.since < dwellMs) return [];
            const pages = current.pages;
            const counted = settle(nowMs);
            current = { pages, since: nowMs }; /* staying longer: already counted once today */
            return counted;
        },
        leave(nowMs = Date.now()) { return settle(nowMs); },
    };
}

export function goalsStats(state, now = new Date()) {
    const s = normalizeGoals(state);
    const todayK = dayKey(now);
    const countOn = (offset) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
        return (s.log[dayKey(d)] || []).length;
    };
    const sum = (days) => Array.from({ length: days }, (_, i) => countOn(i)).reduce((a, b) => a + b, 0);
    /* streak: consecutive days (ending today, or yesterday if today is
     * still empty) meeting the goal — or any reading when goal is off. */
    const meets = (offset) => {
        const c = countOn(offset);
        return s.goalPages > 0 ? c >= s.goalPages : c > 0;
    };
    let streak = 0;
    let start = meets(0) ? 0 : 1;
    if (start === 1 && !meets(1)) streak = 0;
    else { for (let i = start; meets(i); i += 1) streak += 1; }
    const distinct = new Set(Object.values(s.log).flat());
    const today = countOn(0);
    return {
        goalPages: s.goalPages,
        goalOn: s.goalPages > 0,
        today,
        todayPct: s.goalPages > 0 ? Math.min(100, Math.round((today / s.goalPages) * 100)) : null,
        streak,
        last7: sum(7),
        last30: sum(30),
        distinct: distinct.size,
        daysLogged: Object.keys(s.log).length,
        todayKey: todayK,
    };
}

/* Last N days for a mini bar chart: [{key, count, goal}] oldest first. */
export function goalsSeries(state, days = 14, now = new Date()) {
    const s = normalizeGoals(state);
    return Array.from({ length: days }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i));
        const key = dayKey(d);
        return { key, count: (s.log[key] || []).length, goal: s.goalPages, weekday: d.getDay() };
    });
}

function store(storage) {
    if (storage) return storage;
    try { return globalThis.localStorage || null; } catch (_) { return null; }
}
export function loadGoals(storage) {
    const st = store(storage);
    if (!st) return emptyGoals();
    try { return normalizeGoals(JSON.parse(st.getItem(GOALS_KEY) || 'null')); }
    catch (_) { return emptyGoals(); }
}
export function saveGoals(state, storage) {
    const st = store(storage);
    const clean = prune(normalizeGoals(state), new Date());
    if (st) { try { st.setItem(GOALS_KEY, JSON.stringify(clean)); } catch (_) { /* quota */ } }
    return clean;
}
