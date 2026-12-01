// Khatmah (الختمة) — pure logic + localStorage persistence for Rukn.
// Plain JS, no imports, no JSX: unit-testable in plain Node.
// Storage key: 'rukn-khatmah-v1'.
// State shape: { plan: Plan|null, groups: Group[], activeGroupId: string|null }
//
// Plan: { id, name, type: 'personal', durationDays, dailyPages, startDate,
//         currentPage (1..604, next page to read), pagesReadToday, lastReadDate,
//         streak, reminderTime ('HH:MM' or ''), reminderEnabled, completed }
// Group: { id, name, createdDate, members: [{ name, juz }] , doneJuz: [1..30] }
//   Each of the 30 juz is assigned to at most one member (local only, no server).

export const TOTAL_PAGES = 604;
export const TOTAL_JUZ = 30;
export const STORAGE_KEY = 'rukn-khatmah-v1';
/* Rukn 1.1.13: when the khatmah last changed on THIS device (ms epoch).
 * Sync needs a real timestamp per section: 1.1.4 stamped "now" at sync
 * time, so stale local data could overwrite a newer remote plan. The
 * stamp is written on every saveState and read by the Account page when
 * it builds the snapshot. Device-only, like the khatmah itself. */
export const KHATMAH_UPDATED_KEY = 'rukn-khatmah-updated-v1';

export function loadKhatmahUpdatedAt() {
    const store = safeStorage();
    if (!store) return 0;
    try { return Number(store.getItem(KHATMAH_UPDATED_KEY)) || 0; } catch (_) { return 0; }
}

export const DURATIONS = [7, 15, 30];

// ---------- date helpers (local calendar day, YYYY-MM-DD) ----------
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

function makeId() {
    return `k-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function clampInt(n, min, max, fallback) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(v)));
}

// ---------- surah start pages (standard Madinah mushaf) ----------
// Start page of each surah (1..114) in the printed Madinah mushaf.
// Used only to jump the reader to the surah containing a page —
// a one-page difference on a few surahs only opens the neighbouring surah.
export const SURAH_START_PAGES = [
    1, 2, 50, 77, 106, 128, 151, 177, 187, 208, 221, 235, 249, 255, 262, 267,
    282, 293, 305, 312, 322, 332, 342, 350, 359, 367, 377, 385, 396, 404, 411,
    415, 418, 428, 434, 440, 446, 453, 458, 467, 477, 483, 489, 496, 499, 502,
    507, 511, 515, 518, 520, 523, 526, 528, 531, 534, 537, 542, 545, 549, 551,
    553, 554, 556, 558, 560, 562, 564, 566, 568, 570, 572, 574, 575, 577, 578,
    580, 582, 583, 585, 586, 587, 589, 589, 590, 591, 591, 592, 593, 594, 595,
    595, 596, 596, 597, 597, 598, 598, 599, 599, 600, 600, 601, 601, 601, 602,
    602, 602, 603, 603, 603, 604, 604, 604,
];

export function surahOfPage(page) {
    const p = clampInt(page, 1, TOTAL_PAGES, 1);
    let surah = 1;
    for (let i = 0; i < SURAH_START_PAGES.length; i++) {
        if (SURAH_START_PAGES[i] <= p) surah = i + 1;
        else break;
    }
    return surah;
}

// ---------- catch-up (better than a fixed daily wird) ----------
// Days elapsed since the plan started (0 on the start day).
export function daysElapsed(plan, today = todayStr()) {
    if (!plan || !plan.startDate) return 0;
    const start = new Date(`${plan.startDate}T12:00:00`);
    const now = new Date(`${today}T12:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(now.getTime())) return 0;
    return Math.max(0, Math.floor((now - start) / 86400000));
}

export function daysLeft(plan, today = todayStr()) {
    if (!plan) return 0;
    const total = Number(plan.durationDays) || 0;
    if (!total) return 0;
    return Math.max(1, total - daysElapsed(plan, today));
}

// Effective daily target: if days were missed, the remaining pages are
// redistributed over the remaining days instead of just falling behind.
export function effectiveDailyTarget(plan, today = todayStr()) {
    if (!plan) return 0;
    const base = dailyTarget(plan);
    if (!base) return 0;
    const left = daysLeft(plan, today);
    const catchUp = Math.ceil(remainingPages(plan) / left);
    return Math.min(remainingPages(plan), Math.max(base, catchUp));
}

// ---------- daily amount in Quran units (rub' / hizb / juz) ----------
// Quran structure: 30 juz, each juz = 2 hizb, each hizb = 4 rub' (quarters),
// so the whole mushaf = 240 rub' and 1 rub' ≈ 604/240 ≈ 2.5 pages.
// A daily amount is stored as a count of rub' — the app then calculates
// automatically in how many days the khatmah finishes (and vice versa).
export const TOTAL_RUB = 240;
export const RUB_PER_JUZ = 8;

export const DAILY_AMOUNTS = [
    { id: 'rub', label: 'ربع', rubUnits: 1 },
    { id: 'hizb', label: 'حزب', rubUnits: 4 },
    { id: 'hizb2', label: 'حزبان', rubUnits: 8 },
    { id: 'juz', label: 'جزء', rubUnits: 8 },
    { id: 'juz-rub', label: 'جزء وربع', rubUnits: 9 },
    { id: 'juz-hizb', label: 'جزء وحزب', rubUnits: 12 },
    { id: 'juz2', label: 'جزءان', rubUnits: 16 },
];

export function dailyAmountById(id) {
    return DAILY_AMOUNTS.find((a) => a.id === id) || null;
}

// Exact (possibly fractional) pages per day for a daily amount,
// over a span of spanPages pages (604 for a full mushaf).
export function pagesPerDayForAmount(id, spanPages = TOTAL_PAGES) {
    const a = dailyAmountById(id);
    if (!a) return 0;
    const span = clampInt(spanPages, 1, TOTAL_PAGES, TOTAL_PAGES);
    return (a.rubUnits * span) / TOTAL_RUB;
}

// In how many days the khatmah finishes at this daily amount.
// (span cancels out: days = 240 / rubUnits, rounded up.)
export function finishDaysForAmount(id) {
    const a = dailyAmountById(id);
    if (!a) return 0;
    return Math.ceil(TOTAL_RUB / a.rubUnits);
}

// The closest named daily amount for a chosen duration (days).
// The plan itself is still created from the duration; the amount shown
// is the nearest Quran unit, so the user sees what they will read daily.
// Returns { amount, pagesPerDay, finishDays }.
export function amountForDuration(days, spanPages = TOTAL_PAGES) {
    const d = clampInt(days, 1, 365, 30);
    const span = clampInt(spanPages, 1, TOTAL_PAGES, TOTAL_PAGES);
    const pagesPerDay = Math.ceil(span / d);
    const rubExact = (pagesPerDay * TOTAL_RUB) / span;
    let best = DAILY_AMOUNTS[0];
    let bestDiff = Infinity;
    for (const a of DAILY_AMOUNTS) {
        // On a tie (حزبان = جزء = 8 rub') prefer the juz wording.
        const diff = Math.abs(a.rubUnits - rubExact) + (a.id === 'juz' ? -0.01 : 0);
        if (diff < bestDiff) { bestDiff = diff; best = a; }
    }
    return { amount: best, pagesPerDay, finishDays: finishDaysForAmount(best.id) };
}

// ---------- start point (Step 1 of the creation wizard) ----------
// A khatmah may start at the beginning of the mushaf or at a given juz;
// reading then continues to the end of the mushaf.
export function planSpan(plan) {
    const start = clampInt(plan && plan.startPage ? plan.startPage : 1, 1, TOTAL_PAGES, 1);
    return TOTAL_PAGES - start + 1;
}

export function startPageOfPlan(plan) {
    return clampInt(plan && plan.startPage ? plan.startPage : 1, 1, TOTAL_PAGES, 1);
}

// ---------- personal plan ----------
export function dailyTarget(plan) {
    if (!plan) return 0;
    if (plan.dailyPages && Number(plan.dailyPages) > 0) return Number(plan.dailyPages);
    if (plan.durationDays && Number(plan.durationDays) > 0) {
        return Math.ceil(TOTAL_PAGES / Number(plan.durationDays));
    }
    return 0;
}

export function createPlan({ durationDays, dailyPages, dailyAmount, startJuz, startPage, name = 'ختمتي' } = {}) {
    // Start point: a juz number (1-30) or an exact page; default = beginning.
    let start = 1;
    if (startJuz) start = juzPages(startJuz).start;
    else if (startPage) start = clampInt(startPage, 1, TOTAL_PAGES, 1);
    const span = TOTAL_PAGES - start + 1;
    let days = Number(durationDays) || 0;
    let pages = Number(dailyPages) || 0;
    let amountId = '';
    if (dailyAmount && dailyAmountById(dailyAmount)) {
        amountId = dailyAmount;
        days = finishDaysForAmount(dailyAmount);
        pages = Math.ceil(span / days);
    } else if (pages > 0) {
        pages = clampInt(pages, 1, TOTAL_PAGES, 20);
        days = Math.ceil(span / pages);
    } else {
        days = clampInt(days, 1, 365, 30);
        pages = Math.ceil(span / days);
    }
    return {
        id: makeId(),
        name: String(name || 'ختمتي'),
        type: 'personal',
        durationDays: days,
        dailyPages: pages,
        dailyAmount: amountId,
        startPage: start,
        startJuz: juzOfPage(start),
        startDate: todayStr(),
        currentPage: start,
        pagesReadToday: 0,
        lastReadDate: '',
        streak: 0,
        reminderTime: '',
        reminderEnabled: false,
        completed: false,
    };
}

export function pagesRead(plan) {
    if (!plan) return 0;
    const span = planSpan(plan);
    if (plan.completed) return span;
    const start = startPageOfPlan(plan);
    return clampInt((plan.currentPage || start) - start, 0, span, 0);
}

export function percentComplete(plan) {
    if (!plan) return 0;
    if (plan.completed) return 100;
    return Math.min(100, Math.round((pagesRead(plan) / planSpan(plan)) * 100));
}

export function remainingPages(plan) {
    if (!plan) return TOTAL_PAGES;
    return planSpan(plan) - pagesRead(plan);
}

export function remainingDays(plan) {
    if (!plan) return 0;
    const target = dailyTarget(plan);
    if (!target) return 0;
    return Math.ceil(remainingPages(plan) / target);
}

// Today's wird: pages from currentPage, effective daily target pages
// (catch-up included when days were missed), clamped to 604.
// Returns { start, end, count, juzStart, juzEnd, done } — done when plan completed.
export function todaysWird(plan, today = todayStr()) {
    if (!plan) return { start: 1, end: 1, count: 0, juzStart: 1, juzEnd: 1, done: true };
    if (plan.completed) {
        return { start: TOTAL_PAGES, end: TOTAL_PAGES, count: 0, juzStart: 30, juzEnd: 30, done: true };
    }
    const start = clampInt(plan.currentPage || 1, 1, TOTAL_PAGES, 1);
    const count = Math.min(effectiveDailyTarget(plan, today), TOTAL_PAGES - start + 1);
    const end = start + count - 1;
    return { start, end, count, juzStart: juzOfPage(start), juzEnd: juzOfPage(end), done: false };
}

// ---------- in-reader wird position (Rukn 1.1.2) ----------
// Where the reader currently is inside today's wird, as a *position*
// (not a completion log — flipping back moves the position back).
// `fraction` is how far through the current surah the reader is
// (0 = its first verse, 1 = its last): flip mode uses the flip index,
// scroll mode uses the scroll depth. The surah's mushaf pages come from
// SURAH_START_PAGES, so the position is an estimate to the nearest page
// when a surah spans several pages — the label in the UI says "موضعك".
// Returns { currentPage, read, remaining, percent, inWird } where
// read/remaining are pages of *today's wird* (not the whole khatmah).
export function wirdReadingProgress(wird, surahNo, fraction) {
    if (!wird || wird.done || !wird.count) return null;
    const s = clampInt(surahNo, 1, 114, 1);
    const f = Math.min(1, Math.max(0, Number(fraction) || 0));
    const surahStart = SURAH_START_PAGES[s - 1];
    const surahEnd = s < 114 ? SURAH_START_PAGES[s] - 1 : TOTAL_PAGES;
    const overlapStart = Math.max(wird.start, surahStart);
    const overlapEnd = Math.min(wird.end, surahEnd);
    if (overlapEnd < overlapStart) return null; // this surah is outside today's wird
    const overlapCount = overlapEnd - overlapStart + 1;
    /* Pages of the wird completed: the wird pages in earlier surahs
     * (you opened a later surah, so you are past them) plus the fraction
     * of this surah's overlap already read. At fraction 1 the whole
     * overlap counts as read and the position shown is its last page. */
    const pagesBefore = overlapStart - wird.start;
    const within = Math.floor(f * overlapCount);
    const read = Math.min(wird.count, pagesBefore + within);
    const currentPage = Math.min(overlapEnd, overlapStart + within);
    return {
        currentPage,
        read,
        remaining: Math.max(0, wird.count - read),
        percent: wird.count ? Math.round((read / wird.count) * 100) : 0,
        inWird: true,
    };
}

// Mark n pages as read. Pure: returns a new plan object.
// Streak increments only once per calendar day: +1 if last read day was
// yesterday, reset to 1 if the gap is longer, unchanged if already read today.
export function markPagesRead(plan, n, today = todayStr()) {
    if (!plan) return plan;
    const count = clampInt(n, 0, TOTAL_PAGES, 0);
    if (count <= 0) return { ...plan };
    const alreadyToday = plan.lastReadDate === today;
    const isNewDay = !alreadyToday;
    const pagesToday = isNewDay ? count : (plan.pagesReadToday || 0) + count;
    let streak = plan.streak || 0;
    if (isNewDay) streak = isYesterday(plan.lastReadDate, today) ? streak + 1 : 1;
    const newPage = (plan.currentPage || 1) + count;
    const completed = newPage > TOTAL_PAGES;
    return {
        ...plan,
        currentPage: completed ? TOTAL_PAGES : newPage,
        pagesReadToday: pagesToday,
        lastReadDate: today,
        streak,
        completed: Boolean(completed || plan.completed),
    };
}

// Mark the whole of today's wird as read (the "تم الورد" action).
// Returns a new plan; a no-op when there is no wird left today.
export function completeWird(plan, today = todayStr()) {
    if (!plan) return plan;
    const w = todaysWird(plan, today);
    if (w.done || w.count <= 0) return { ...plan };
    return markPagesRead(plan, w.count, today);
}

// Current-wird statistics for the Current Wird page / Home card:
// how many daily awrad are already done, how many remain, and whether
// the reader is ahead of (or behind) their schedule, in whole days.
export function wirdStats(plan, today = todayStr()) {
    if (!plan) return { previousAwrad: 0, futureAwrad: 0, aheadDays: 0, behindDays: 0 };
    const target = dailyTarget(plan) || 1;
    const read = pagesRead(plan);
    const previousAwrad = Math.floor(read / target);
    const futureAwrad = Math.ceil(remainingPages(plan) / target);
    const scheduled = daysElapsed(plan, today) * target;
    const delta = read - scheduled;
    return {
        previousAwrad,
        futureAwrad,
        aheadDays: delta >= 0 ? Math.floor(delta / target) : 0,
        behindDays: delta < 0 ? Math.ceil(-delta / target) : 0,
    };
}

// Home progress-bar data (Rukn 1.1.1): the same khatmah progress measure
// shown on the Current Wird page, reused on Home so the user sees it
// without opening the Wird page. Single source of truth — Home.jsx only
// renders what this returns, it does not recompute it.
export function homeProgress(plan, today = todayStr()) {
    if (!plan) return null;
    const stats = wirdStats(plan, today);
    const schedule = stats.aheadDays > 0 ? 'ahead' : stats.behindDays > 0 ? 'behind' : 'on-time';
    return {
        percent: percentComplete(plan),
        read: pagesRead(plan),
        total: planSpan(plan),
        remaining: remainingPages(plan),
        previousAwrad: stats.previousAwrad,
        futureAwrad: stats.futureAwrad,
        aheadDays: stats.aheadDays,
        behindDays: stats.behindDays,
        schedule,
        done: Boolean(plan.completed),
    };
}

// Reset today's counter when a new day starts (does not touch the streak).
export function rolloverDay(plan, today = todayStr()) {
    if (!plan) return plan;
    if (plan.lastReadDate === today) return { ...plan };
    return { ...plan, pagesReadToday: 0 };
}

export function setReminder(plan, { time, enabled }) {
    if (!plan) return plan;
    const t = typeof time === 'string' ? time : plan.reminderTime || '';
    const ok = /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    return {
        ...plan,
        reminderTime: ok ? t : '',
        reminderEnabled: typeof enabled === 'boolean' ? enabled : Boolean(plan.reminderEnabled),
    };
}

// ---------- juz mapping ----------
// NOTE (approximate): the standard mushaf has 604 pages / 30 juz, but real
// juz boundaries do not fall exactly every 20 pages. This mapping uses
// juz = min(30, floor((page-1)/20)+1) as a documented approximation, so the
// displayed juz for a page may differ by a page or two from the printed mushaf.
export function juzOfPage(page) {
    const p = clampInt(page, 1, TOTAL_PAGES, 1);
    return Math.min(TOTAL_JUZ, Math.floor((p - 1) / 20) + 1);
}

// Returns { start, end } page range of a juz under the same approximation.
// Juz 30 runs to page 604 so the last four pages (601-604) are included.
export function juzPages(juz) {
    const j = clampInt(juz, 1, TOTAL_JUZ, 1);
    return { start: (j - 1) * 20 + 1, end: j === TOTAL_JUZ ? TOTAL_PAGES : j * 20 };
}

// ---------- group khatmah (local only, no server) ----------
export function createGroup(name = 'ختمة جماعية') {
    return {
        id: makeId(),
        name: String(name || 'ختمة جماعية').trim() || 'ختمة جماعية',
        type: 'group',
        createdDate: todayStr(),
        members: [], // [{ name, juz }]
        doneJuz: [], // [juz numbers completed]
    };
}

export function juzStatus(group, juz) {
    if (!group) return 'available';
    if ((group.doneJuz || []).includes(juz)) return 'done';
    if ((group.members || []).some((m) => m.juz === juz)) return 'assigned';
    return 'available';
}

// Assign a juz (1-30) to a member name. Returns { group, error } — pure.
// Error when the juz is already assigned/done or the name is empty.
export function assignJuz(group, juz, memberName) {
    if (!group) return { group, error: 'لا توجد ختمة جماعية' };
    const j = clampInt(juz, 1, TOTAL_JUZ, 0);
    const name = String(memberName || '').trim();
    if (!j) return { group, error: 'رقم الجزء غير صحيح (1-30)' };
    if (!name) return { group, error: 'اكتب اسم العضو' };
    if (juzStatus(group, j) !== 'available') {
        return { group, error: `الجزء ${j} محجوز أو مكتمل بالفعل` };
    }
    return { group: { ...group, members: [...(group.members || []), { name, juz: j }] }, error: '' };
}

export function unassignJuz(group, juz) {
    if (!group) return group;
    const j = Number(juz);
    return {
        ...group,
        members: (group.members || []).filter((m) => m.juz !== j),
        doneJuz: (group.doneJuz || []).filter((x) => x !== j),
    };
}

export function markJuzDone(group, juz) {
    if (!group) return group;
    const j = clampInt(juz, 1, TOTAL_JUZ, 0);
    if (!j) return group;
    if ((group.doneJuz || []).includes(j)) return { ...group };
    return { ...group, doneJuz: [...(group.doneJuz || []), j] };
}

export function markJuzUndone(group, juz) {
    if (!group) return group;
    const j = Number(juz);
    return { ...group, doneJuz: (group.doneJuz || []).filter((x) => x !== j) };
}

export function groupPercent(group) {
    if (!group) return 0;
    return Math.round((((group.doneJuz || []).length) / TOTAL_JUZ) * 100);
}

export function groupDoneCount(group) {
    if (!group) return 0;
    return (group.doneJuz || []).length;
}

export function memberOfJuz(group, juz) {
    if (!group) return null;
    return (group.members || []).find((m) => m.juz === Number(juz)) || null;
}

// ---------- export / import (JSON for clipboard sharing) ----------
export function exportGroupJSON(group) {
    if (!group) return '';
    try {
        return JSON.stringify(group, null, 2);
    } catch (_) {
        return '';
    }
}

// Parse pasted JSON back into a group. Returns { group, error }.
export function parseGroupJSON(text) {
    if (typeof text !== 'string' || !text.trim()) return { group: null, error: 'الصق نص الختمة أولاً' };
    let raw;
    try {
        raw = JSON.parse(text);
    } catch (_) {
        return { group: null, error: 'النص ليس بصيغة JSON صحيحة' };
    }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.members) || !Array.isArray(raw.doneJuz)) {
        return { group: null, error: 'هذا النص ليس ختمة جماعية صحيحة' };
    }
    const members = raw.members
        .filter((m) => m && typeof m.name === 'string' && m.name.trim())
        .map((m) => ({ name: m.name.trim().slice(0, 60), juz: clampInt(m.juz, 1, TOTAL_JUZ, 0) }))
        .filter((m) => m.juz >= 1);
    // Keep at most one member per juz (first wins).
    const seen = new Set();
    const unique = members.filter((m) => (seen.has(m.juz) ? false : (seen.add(m.juz), true)));
    const doneJuz = [...new Set(raw.doneJuz.map((j) => clampInt(j, 1, TOTAL_JUZ, 0)).filter((j) => j >= 1))];
    const group = {
        id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : 'ختمة جماعية',
        type: 'group',
        createdDate: typeof raw.createdDate === 'string' ? raw.createdDate : todayStr(),
        members: unique,
        doneJuz,
    };
    return { group, error: '' };
}

export async function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (_) { /* fall through to prompt fallback */ }
    }
    try {
        if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
            window.prompt('انسخ نص الختمة:', text);
            return true;
        }
    } catch (_) { /* clipboard unavailable */ }
    return false;
}

// ---------- persistence ----------
export function emptyState() {
    return { plan: null, groups: [], activeGroupId: null };
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

// Alias used by the prayer home page (PrayerHomePage.jsx): the khatmah
// state { plan, groups, activeGroupId }. Other pages import the same
// function as `loadState as loadKhatmahState`.
export function loadKhatmah() {
    return loadState();
}

export function loadState() {
    const store = safeStorage();
    if (!store) return emptyState();
    let raw;
    try {
        raw = store.getItem(STORAGE_KEY);
    } catch (_) {
        return emptyState();
    }
    if (!raw) return emptyState();
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (_) {
        return emptyState();
    }
    if (!parsed || typeof parsed !== 'object') return emptyState();
    return {
        plan: parsed.plan && typeof parsed.plan === 'object' ? parsed.plan : null,
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        activeGroupId: typeof parsed.activeGroupId === 'string' ? parsed.activeGroupId : null,
    };
}

export function saveState(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        store.setItem(STORAGE_KEY, JSON.stringify(state || emptyState()));
        /* Rukn 1.1.13: stamp the change time so sync can tell which side
         * is genuinely newer (see KHATMAH_UPDATED_KEY above). */
        try { store.setItem(KHATMAH_UPDATED_KEY, String(Date.now())); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}
