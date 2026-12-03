/* Voluntary fasting tracker — Rukn 1.1.22.
 * Sunnah fasting days: Mondays and Thursdays, the white days (13/14/15
 * of every Hijri month), Tasu'a and Ashura (9/10 Muharram), the day of
 * Arafah (9 Dhul-Hijjah), and the six of Shawwal. Suggestions are pure
 * functions of the Gregorian date + Hijri parts (hijri-calendar.js), and
 * the tracker mirrors the Ramadan lib's storage pattern. Fully offline. */

import { hijriParts } from './hijri-calendar.js';

export const FASTING_STORAGE_KEY = 'rukn-voluntary-fasting-v1';
export const FASTING_UPDATED_KEY = 'rukn-voluntary-fasting-updated-v1';

export const FAST_MARK = 'fasted';

const PROHIBITED = [
    { month: 10, day: 1, name: 'عيد الفطر — يحرم صيامه' },
    { month: 12, day: 10, name: 'يوم النحر — يحرم صيامه' },
    { month: 12, day: 11, name: 'أيام التشريق — يحرم صيامها' },
    { month: 12, day: 12, name: 'أيام التشريق — يحرم صيامها' },
    { month: 12, day: 13, name: 'أيام التشريق — يحرم صيامها' },
];

/**
 * Why this date is (or is not) a fasting day.
 * Returns { fast:boolean, prohibited:boolean, reasons:string[] }.
 */
export function fastingSuggestion(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const reasons = [];
    const weekday = d.getDay(); /* 1 = Monday, 4 = Thursday */
    if (weekday === 1) reasons.push('سنة الاثنين');
    if (weekday === 4) reasons.push('سنة الخميس');
    const h = hijriParts(d);
    let prohibited = false;
    if (h) {
        for (const p of PROHIBITED) {
            if (p.month === h.month && p.day === h.day) {
                prohibited = true;
                reasons.push(p.name);
            }
        }
        if (!prohibited) {
            if (h.day >= 13 && h.day <= 15) reasons.push('الأيام البيض');
            if (h.month === 1 && h.day === 9) reasons.push('يوم تاسوعاء');
            if (h.month === 1 && h.day === 10) reasons.push('يوم عاشوراء');
            if (h.month === 12 && h.day === 9) reasons.push('يوم عرفة');
            if (h.month === 10 && h.day >= 2 && h.day <= 29) reasons.push('الست من شوال');
        }
    }
    return { fast: !prohibited && reasons.length > 0, prohibited, reasons };
}

function emptyState() {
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

function sanitize(raw) {
    const out = emptyState();
    if (!raw || typeof raw !== 'object') return out;
    const days = raw.days && typeof raw.days === 'object' ? raw.days : {};
    for (const [date, mark] of Object.entries(days)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(date) && mark === FAST_MARK) out.days[date] = mark;
    }
    out.updatedAt = Number(raw.updatedAt) || 0;
    return out;
}

export function loadFasting() {
    const store = safeStorage();
    if (!store) return emptyState();
    let raw;
    try { raw = store.getItem(FASTING_STORAGE_KEY); } catch (_) { return emptyState(); }
    if (!raw) return emptyState();
    try { return sanitize(JSON.parse(raw)); } catch (_) { return emptyState(); }
}

export function saveFasting(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const next = sanitize(state);
        next.updatedAt = Date.now();
        store.setItem(FASTING_STORAGE_KEY, JSON.stringify(next));
        try { store.setItem(FASTING_UPDATED_KEY, String(next.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

/** Toggle one day as fasted. Pure — returns a new state. */
export function markFastingDay(state, dateStr, fasted) {
    const base = sanitize(state);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return base;
    const days = { ...base.days };
    if (fasted) days[dateStr] = FAST_MARK;
    else delete days[dateStr];
    return { ...base, days };
}

export function isFasted(state, dateStr) {
    return sanitize(state).days[dateStr] === FAST_MARK;
}

/**
 * Stats over a list of 'YYYY-MM-DD' dates:
 * { suggested, fastedSuggested, fastedTotal }.
 */
export function fastingSummary(state, dateStrs = []) {
    const base = sanitize(state);
    let suggested = 0;
    let fastedSuggested = 0;
    for (const ds of dateStrs) {
        const s = fastingSuggestion(new Date(ds + 'T12:00:00'));
        if (s.fast) {
            suggested += 1;
            if (base.days[ds] === FAST_MARK) fastedSuggested += 1;
        }
    }
    return { suggested, fastedSuggested, fastedTotal: Object.keys(base.days).length };
}

/** The next suggested fasting day strictly after `fromDate` (scan ≤ 40 days). */
export function nextFastingDay(fromDate = new Date()) {
    const start = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), 12, 0, 0);
    for (let i = 0; i < 40; i += 1) {
        const d = new Date(start.getTime() + i * 86400000);
        const s = fastingSuggestion(d);
        if (s.fast) return { date: d, reasons: s.reasons };
    }
    return null;
}
