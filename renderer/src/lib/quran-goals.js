/* Rukn 1.1.25: Quran reading goals and progress stats.
 * Pure helpers over a small log: { days: { 'YYYY-MM-DD': [page, ...] },
 * goal: pagesPerDay } kept in localStorage under STORAGE_KEY. The goal is
 * 0 (off) until the user sets one. Nothing is sent anywhere.
 * A page counts as read once it stays open for DWELL_MS; each page counts
 * once per day. Only page numbers and dates are stored, never text. */

export const STORAGE_KEY = 'rukn-goals-v1';
export const DWELL_MS = 8000;
export const KEEP_DAYS = 400;
export const TOTAL_PAGES = 604;
export const GOAL_CHOICES = [1, 2, 5, 10, 20];

export function dayStr(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function emptyLog() { return { days: {}, goal: 0 }; }

export function normalizeLog(raw) {
    const out = emptyLog();
    if (!raw || typeof raw !== 'object') return out;
    const g = Number(raw.goal);
    out.goal = Number.isFinite(g) && g > 0 ? Math.min(TOTAL_PAGES, Math.floor(g)) : 0;
    const days = raw.days && typeof raw.days === 'object' ? raw.days : {};
    for (const [k, v] of Object.entries(days)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(v)) continue;
        const pages = [...new Set(v.map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= TOTAL_PAGES))];
        if (pages.length) out.days[k] = pages;
    }
    return out;
}

export function loadLog(storage = globalThis.localStorage) {
    try { return normalizeLog(JSON.parse(storage.getItem(STORAGE_KEY))); } catch (_) { return emptyLog(); }
}

export function saveLog(log, storage = globalThis.localStorage) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(log)); } catch (_) { /* quota */ }
}

function prune(log, now) {
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - KEEP_DAYS);
    const c = dayStr(cutoff);
    for (const k of Object.keys(log.days)) if (k < c) delete log.days[k];
}

/** Record a page as read today. Returns the (new) log. */
export function recordPage(log, page, now = new Date()) {
    const p = Number(page);
    if (!Number.isInteger(p) || p < 1 || p > TOTAL_PAGES) return log;
    const k = dayStr(now);
    const cur = log.days[k] || [];
    if (cur.includes(p)) return log;
    const next = { ...log, days: { ...log.days, [k]: [...cur, p] } };
    prune(next, now);
    return next;
}

export function setGoal(log, pagesPerDay) {
    const g = Number(pagesPerDay);
    return { ...log, goal: Number.isFinite(g) && g > 0 ? Math.min(TOTAL_PAGES, Math.floor(g)) : 0 };
}

function shift(now, days) { return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days); }

export function pagesOn(log, d) { return (log.days[dayStr(d)] || []).length; }

/** Stats for the goals page. Streak counts consecutive days that met the
 * goal (or any reading when no goal is set); today does not break it. */
export function computeStats(log, now = new Date()) {
    const goal = log.goal || 0;
    const today = pagesOn(log, now);
    const met = (n) => (goal > 0 ? n >= goal : n > 0);
    let streak = 0;
    let i = met(today) ? 0 : 1;
    for (; i < KEEP_DAYS; i += 1) {
        if (met(pagesOn(log, shift(now, -i)))) streak += 1; else break;
    }
    let week = 0; let month = 0;
    for (let j = 0; j < 30; j += 1) {
        const n = pagesOn(log, shift(now, -j));
        month += n; if (j < 7) week += n;
    }
    const unique = new Set();
    Object.values(log.days).forEach((a) => a.forEach((p) => unique.add(p)));
    const last7 = [];
    for (let j = 6; j >= 0; j -= 1) { const d = shift(now, -j); last7.push({ date: dayStr(d), pages: pagesOn(log, d) }); }
    return { goal, today, goalDone: goal > 0 && today >= goal, remainingToday: goal > 0 ? Math.max(0, goal - today) : 0, streak, week, month, distinctPages: unique.size, last7 };
}
