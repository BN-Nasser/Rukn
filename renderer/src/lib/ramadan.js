/* Ramadan mode (وضع رمضان) — Rukn 1.1.17.
 * Suhoor/iftar countdown helpers, monthly imsakia support and fasting
 * tracking. Pure logic + localStorage persistence, shared by desktop
 * and mobile.
 *
 * Imsak = 10 minutes before Fajr (the common practice the app's
 * imsakia shows); iftar = Maghrib. Prayer instants come from the
 * existing prayer service (today) or from prayer-times-calc.js
 * (any day — used for the monthly imsakia table).
 *
 * Storage key 'rukn-ramadan-v1', shape:
 *   { years: { [hijriYear]: { days: { 'YYYY-MM-DD': 'fasted'|'missed'|'exempt' } } },
 *     updatedAt: ms }
 * A missed fast also counts toward qada fasts — the Ramadan page offers
 * a one-tap "أضفها إلى القضاء" that the qada store consumes.
 */

import { hijriParts, hijriMonthLength, gregorianFromHijri } from './hijri-calendar.js';

export const STORAGE_KEY = 'rukn-ramadan-v1';
export const RAMADAN_UPDATED_KEY = 'rukn-ramadan-updated-v1';

export const RAMADAN_MONTH = 9;

export const FAST_STATUSES = [
    { key: 'fasted', label: 'صمتُه' },
    { key: 'missed', label: 'أفطرتُه' },
    { key: 'exempt', label: 'معذور' },
];
export const FAST_STATUS_KEYS = FAST_STATUSES.map((s) => s.key);

export function fastStatusLabel(key) {
    return (FAST_STATUSES.find((s) => s.key === key) || {}).label || '';
}

/** Local calendar day 'YYYY-MM-DD'. */
export function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Imsak instant (ms) = Fajr minus 10 minutes. */
export function imsakMs(fajrMs) {
    if (fajrMs == null) return null;
    const f = Number(fajrMs);
    if (!Number.isFinite(f)) return null;
    return f - 10 * 60000;
}

/** Iftar instant (ms) = Maghrib. */
export function iftarMs(maghribMs) {
    const m = Number(maghribMs);
    return Number.isFinite(m) ? m : null;
}

/**
 * Is the given date inside Ramadan? Returns { inRamadan, hijriYear, hijriDay }
 * (hijriYear = the Ramadan year). Pure — needs only the Hijri date.
 */
export function ramadanInfo(date = new Date()) {
    const h = hijriParts(date);
    if (!h) return { inRamadan: false, hijriYear: null, hijriDay: null };
    return {
        inRamadan: h.month === RAMADAN_MONTH,
        hijriYear: h.year,
        hijriDay: h.month === RAMADAN_MONTH ? h.day : null,
    };
}

/**
 * Next Ramadan: { hijriYear, startGregorian: Date|null, daysLeft }.
 * When inside Ramadan, returns the current one (daysLeft 0).
 */
export function nextRamadan(date = new Date()) {
    const h = hijriParts(date);
    if (!h) return { hijriYear: null, startGregorian: null, daysLeft: null };
    let year = h.year;
    if (h.month > RAMADAN_MONTH) year += 1;
    const start = gregorianFromHijri(year, RAMADAN_MONTH, 1);
    const now = new Date(date);
    const startDay = start ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) : null;
    const todayDay = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const daysLeft = startDay ? Math.max(0, Math.round((startDay - todayDay) / 86400000)) : null;
    return { hijriYear: year, startGregorian: start, daysLeft };
}

/** Gregorian dates of every day of Ramadan in a Hijri year. */
export function ramadanDays(hijriYear) {
    const len = hijriMonthLength(hijriYear, RAMADAN_MONTH);
    const first = gregorianFromHijri(hijriYear, RAMADAN_MONTH, 1);
    if (!first) return [];
    const out = [];
    for (let i = 0; i < len; i++) {
        const g = new Date(first.getTime() + i * 86400000);
        out.push({ hijriDay: i + 1, gregorian: g, dateStr: todayStr(new Date(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate())) });
    }
    return out;
}

/* ---------- fasting log ---------- */

export function emptyRamadan() {
    return { years: {}, updatedAt: 0 };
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
    const out = emptyRamadan();
    if (!raw || typeof raw !== 'object') return out;
    const years = raw.years && typeof raw.years === 'object' ? raw.years : {};
    for (const [year, entry] of Object.entries(years)) {
        if (!/^\d{3,4}$/.test(year)) continue;
        const days = (entry && entry.days && typeof entry.days === 'object') ? entry.days : {};
        const clean = {};
        for (const [date, status] of Object.entries(days)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
            if (FAST_STATUS_KEYS.includes(status)) clean[date] = status;
        }
        out.years[year] = { days: clean };
    }
    out.updatedAt = Number(raw.updatedAt) || 0;
    return out;
}

export function loadRamadan() {
    const store = safeStorage();
    if (!store) return emptyRamadan();
    let raw;
    try { raw = store.getItem(STORAGE_KEY); } catch (_) { return emptyRamadan(); }
    if (!raw) return emptyRamadan();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyRamadan(); }
    try { return sanitize(parsed); } catch (_) { return emptyRamadan(); }
}

export function saveRamadan(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const next = sanitize(state);
        next.updatedAt = Date.now();
        store.setItem(STORAGE_KEY, JSON.stringify(next));
        try { store.setItem(RAMADAN_UPDATED_KEY, String(next.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

/** Mark one Ramadan day. Pure — returns a new state. */
export function markFast(state, hijriYear, dateStr, status) {
    const base = sanitize(state);
    const year = String(hijriYear || '');
    if (!/^\d{3,4}$/.test(year) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return base;
    const years = { ...base.years };
    const entry = { days: { ...((years[year] && years[year].days) || {}) } };
    if (FAST_STATUS_KEYS.includes(status)) entry.days[dateStr] = status;
    else delete entry.days[dateStr];
    years[year] = entry;
    return { ...base, years };
}

/** Fasting stats for one Ramadan: { total, fasted, missed, exempt, unmarked, percent }. */
export function fastingStats(state, hijriYear) {
    const base = sanitize(state);
    const days = ramadanDays(Number(hijriYear));
    const total = days.length;
    const logged = ((base.years[String(hijriYear)] || {}).days) || {};
    let fasted = 0;
    let missed = 0;
    let exempt = 0;
    for (const d of days) {
        const s = logged[d.dateStr];
        if (s === 'fasted') fasted += 1;
        else if (s === 'missed') missed += 1;
        else if (s === 'exempt') exempt += 1;
    }
    return {
        total,
        fasted,
        missed,
        exempt,
        unmarked: Math.max(0, total - fasted - missed - exempt),
        percent: total ? Math.round((fasted / total) * 100) : 0,
    };
}
