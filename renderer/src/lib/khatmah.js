// Khatmah (الختمة) — pure logic + localStorage persistence for Rukn.
// Plain JS, no imports, no JSX: unit-testable in plain Node.
// Storage key: 'rukn-khatmah-v1'.
// State shape: { plan: Plan|null, groups: Group[], activeGroupId: string|null,
//                completedKhatmas: ArchivedKhatma[] }
//
// Plan: { id, name, type: 'personal', durationDays, dailyPages, startDate,
//         currentPage (1..604, next page to read), pagesReadToday, lastReadDate,
//         streak, reminderTime ('HH:MM' or ''), reminderEnabled, completed,
//         history: [{ date, pages }] (per-day read log, additive — plans
//         saved before it existed simply have no log), completedDate,
//         completions: [{ date, startPage, endPage, pages, prevLastReadDate,
//         prevStreak }] (wird-completion stack, additive — powers undo;
//         plans saved before it existed simply have no stack) }
// ArchivedKhatma: { id, name, startDate, finishedDate, pages, durationDays }
//   A finished plan is archived here (once, by plan id) so starting the
//   next khatma never erases the record of the completed ones.
// Group: { id, name, createdDate, members: [{ name, juz }] , doneJuz: [1..30] }
//   Each of the 30 juz is assigned to at most one member (local only, no server).

export const TOTAL_PAGES = 604;
export const TOTAL_JUZ = 30;
export const STORAGE_KEY = 'rukn-khatmah-v1';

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
    580, 582, 583, 585, 586, 587, 587, 589, 590, 591, 591, 592, 593, 594, 595,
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

export function createPlan({ durationDays, dailyPages, dailyAmount, startJuz, startPage, startSurah, name = 'ختمتي' } = {}) {
    // Start point: a juz number (1-30) or an exact page; default = beginning.
    let start = 1;
    if (startJuz) start = juzPages(startJuz).start;
    else if (startSurah) start = SURAH_START_PAGES[clampInt(startSurah, 1, 114, 1) - 1];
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
        history: [],
        completions: [],
        completedDate: '',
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
// Flexible wird (2026-12-24): there is NO daily cap — after today's
// wird is completed the next wird is offered immediately, and the one
// after it, as many as the reader wants in one day. Extra wirds run
// at the plan's normal daily pace (dailyTarget), not the catch-up
// pace, exactly like tomorrow's wird would have.
// Returns { start, end, count, juzStart, juzEnd, done } — done when plan completed.
export function todaysWird(plan, today = todayStr()) {
    if (!plan) return { start: 1, end: 1, count: 0, juzStart: 1, juzEnd: 1, done: true };
    if (plan.completed) {
        return { start: TOTAL_PAGES, end: TOTAL_PAGES, count: 0, juzStart: 30, juzEnd: 30, done: true };
    }
    const start = clampInt(plan.currentPage || 1, 1, TOTAL_PAGES, 1);
    const pace = wirdsDoneOn(plan, today) >= 1
        ? (dailyTarget(plan) || effectiveDailyTarget(plan, today))
        : effectiveDailyTarget(plan, today);
    const count = Math.min(pace, TOTAL_PAGES - start + 1);
    const end = start + count - 1;
    return { start, end, count, juzStart: juzOfPage(start), juzEnd: juzOfPage(end), done: false };
}

// Tomorrow's wird: the pages that start tomorrow, right after today's
// wird ends, at the plan's normal daily pace. Shown on Home so the
// reader sees what tomorrow brings without opening the khatma page.
// Returns { start, end, count, juzStart, juzEnd, done } — done when
// there is no tomorrow left in this khatma (today's wird reaches the
// last page, or the plan is already completed / absent).
export function tomorrowsWird(plan, today = todayStr()) {
    if (!plan || plan.completed) {
        return { start: TOTAL_PAGES, end: TOTAL_PAGES, count: 0, juzStart: 30, juzEnd: 30, done: true };
    }
    const todayWird = todaysWird(plan, today);
    if (todayWird.done || todayWird.end >= TOTAL_PAGES) {
        return { start: TOTAL_PAGES, end: TOTAL_PAGES, count: 0, juzStart: 30, juzEnd: 30, done: true };
    }
    const start = todayWird.end + 1;
    const pace = dailyTarget(plan) || todayWird.count || 1;
    const count = Math.min(pace, TOTAL_PAGES - start + 1);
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
    // Per-day read log (additive): merge into today's entry when present.
    const history = Array.isArray(plan.history) ? plan.history.map((h) => ({ ...h })) : [];
    const entry = history.find((h) => h && h.date === today);
    if (entry) entry.pages = (Number(entry.pages) || 0) + count;
    else history.push({ date: today, pages: count });
    return {
        ...plan,
        currentPage: completed ? TOTAL_PAGES : newPage,
        pagesReadToday: pagesToday,
        lastReadDate: today,
        streak,
        completed: Boolean(completed || plan.completed),
        history,
        completedDate: completed && !plan.completed ? today : (plan.completedDate || ''),
    };
}

// ---------- flexible wird: unlimited awrad per day + undo ----------
// The completion stack: every «أتممت القراءة» records exactly which
// pages it advanced, so undo can revert the last completion — and
// the one before it, and so on — back to not-completed, even after
// leaving the page or restarting the app. Additive field; plans
// saved before it existed have no stack and fall back to a
// pagesReadToday-based undo for today's completion (see below).
export function wirdCompletions(plan) {
    if (!plan || !Array.isArray(plan.completions)) return [];
    return plan.completions.filter((c) => c && typeof c.date === 'string'
        && Number(c.pages) > 0 && Number(c.startPage) >= 1);
}

// How many whole awrad were completed on a given day. From the
// completion stack when it has entries that day; for older plans
// without a stack, estimated from pagesReadToday (whole daily
// targets read today) — never invented beyond what was recorded.
export function wirdsDoneOn(plan, date = todayStr()) {
    if (!plan) return 0;
    const recorded = wirdCompletions(plan).filter((c) => c.date === date).length;
    if (recorded > 0) return recorded;
    if (plan.lastReadDate === date && Number(plan.pagesReadToday) > 0) {
        const target = dailyTarget(plan) || 1;
        return Math.floor(Number(plan.pagesReadToday) / target);
    }
    return 0;
}

// Mark the whole of the current wird as read (the "تم الورد" action).
// No daily cap: completing again the same day completes the next
// wird (tomorrow's, then the day after's, …) at the normal pace.
// Returns a new plan; a no-op when there is no wird left.
export function completeWird(plan, today = todayStr()) {
    if (!plan) return plan;
    const w = todaysWird(plan, today);
    if (w.done || w.count <= 0) return { ...plan };
    const next = markPagesRead(plan, w.count, today);
    const entry = {
        date: today,
        startPage: w.start,
        endPage: w.end,
        pages: w.count,
        prevLastReadDate: plan.lastReadDate || '',
        prevStreak: Math.max(0, Number(plan.streak) || 0),
    };
    // Keep the stack bounded (undo only ever needs recent entries).
    next.completions = [...wirdCompletions(plan), entry].slice(-500);
    return next;
}

// Can the last wird completion be undone? With a stack: yes, once
// per recorded completion (multiple undos). Legacy plan (no stack):
// today's recorded reading can be undone one daily wird at a time.
export function canUndoWird(plan, today = todayStr()) {
    if (!plan) return false;
    if (wirdCompletions(plan).length > 0) return true;
    return plan.lastReadDate === today
        && Number(plan.pagesReadToday) > 0
        && (plan.completed || (plan.currentPage || 1) > startPageOfPlan(plan));
}

export function undoableWirdCount(plan, today = todayStr()) {
    if (!plan) return 0;
    const recorded = wirdCompletions(plan).length;
    if (recorded > 0) return recorded;
    return canUndoWird(plan, today) ? wirdsDoneOn(plan, today) || 1 : 0;
}

// Dynamic label for the undo control that sits beside the wird
// details (Mohamed, 2026-12-24): completing two awrad in a row shows
// «متبقي تراجعان», one undo makes it «متبقي تراجع واحد», the next
// disables the control («لا يوجد ورد للتراجع عنه»). fmt formats the
// count (Arabic-Indic digits in the UI).
export function undoWirdLabel(undoable, fmt = (n) => String(n)) {
    const n = Math.max(0, Math.floor(Number(undoable) || 0));
    if (n === 0) {
        return {
            count: 0, disabled: true,
            title: 'لا يوجد ورد للتراجع عنه',
            detail: 'أتمم وردًا أولًا وسيظهر التراجع هنا',
            aria: 'لا يوجد ورد مكتمل للتراجع عنه',
        };
    }
    const detail = n === 1 ? 'متبقي تراجع واحد'
        : n === 2 ? 'متبقي تراجعان'
            : n <= 10 ? `متبقي ${fmt(n)} تراجعات`
                : `متبقي ${fmt(n)} تراجعًا`;
    return {
        count: n, disabled: false,
        title: 'تراجع عن آخر ورد',
        detail,
        aria: `تراجع عن آخر ورد مكتمل — ${detail}، اضغط مرة لكل ورد`,
    };
}

// Undo the LAST wird completion: the wird goes back to
// not-completed (currentPage, today's page count, per-day history,
// streak and the completed flag all revert). Call repeatedly to
// undo several completions. Pure; a no-op when nothing is undoable.
export function undoLastWird(plan, today = todayStr()) {
    if (!plan || !canUndoWird(plan, today)) return plan ? { ...plan } : plan;
    const stack = wirdCompletions(plan);
    let entry;
    let completions;
    if (stack.length > 0) {
        entry = stack[stack.length - 1];
        completions = stack.slice(0, -1);
    } else {
        // Legacy fallback: revert one daily wird from today's reading.
        const pages = Math.min(
            Number(plan.pagesReadToday) || 0,
            dailyTarget(plan) || Number(plan.pagesReadToday) || 0,
        );
        const endPage = plan.completed ? TOTAL_PAGES : (plan.currentPage || 1) - 1;
        entry = {
            date: today, pages,
            startPage: Math.max(startPageOfPlan(plan), endPage - pages + 1),
            endPage, prevLastReadDate: '', prevStreak: Math.max(0, (Number(plan.streak) || 1) - 1),
        };
        completions = [];
    }
    const pages = clampInt(entry.pages, 1, TOTAL_PAGES, 1);
    // Position: back to the wird's start, preserving any partial
    // reading done after it (advance beyond the wird's end stays).
    const position = plan.completed ? TOTAL_PAGES + 1 : (plan.currentPage || 1);
    const beyond = Math.max(0, position - (Number(entry.endPage) + 1));
    const currentPage = Math.min(TOTAL_PAGES,
        Math.max(startPageOfPlan(plan), Number(entry.startPage) + beyond));
    // Per-day history: give the pages back to the completion's day.
    const history = (Array.isArray(plan.history) ? plan.history : [])
        .map((h) => ({ ...h }))
        .map((h) => (h && h.date === entry.date
            ? { ...h, pages: Math.max(0, (Number(h.pages) || 0) - pages) }
            : h))
        .filter((h) => h && Number(h.pages) > 0);
    let pagesReadToday = Math.max(0, Number(plan.pagesReadToday) || 0);
    let lastReadDate = plan.lastReadDate || '';
    let streak = Math.max(0, Number(plan.streak) || 0);
    if (entry.date === today && lastReadDate === today) {
        pagesReadToday = Math.max(0, pagesReadToday - pages);
        if (pagesReadToday === 0 && entry.prevLastReadDate !== today) {
            // That was the day's only reading: the day (and its
            // streak step) never happened.
            lastReadDate = entry.prevLastReadDate || '';
            streak = Math.max(0, Number(entry.prevStreak) || 0);
        }
    } else if (lastReadDate === entry.date) {
        const leftThatDay = history.find((h) => h.date === entry.date);
        if (!leftThatDay && entry.prevLastReadDate !== entry.date) {
            lastReadDate = entry.prevLastReadDate || '';
            streak = Math.max(0, Number(entry.prevStreak) || 0);
            pagesReadToday = 0;
        }
    }
    return {
        ...plan,
        currentPage,
        pagesReadToday,
        lastReadDate,
        streak,
        completed: false,
        completedDate: '',
        history,
        completions,
    };
}

// Undo inside the whole stored state: also drops the archived
// «completed khatma» record when undoing un-completes the plan, so
// a mistaken final «أتممت» leaves no false archive behind.
export function undoLastWirdInState(state, today = todayStr()) {
    if (!state || !state.plan) return state;
    const plan = undoLastWird(state.plan, today);
    const completedKhatmas = plan.completed
        ? (Array.isArray(state.completedKhatmas) ? state.completedKhatmas : [])
        : (Array.isArray(state.completedKhatmas) ? state.completedKhatmas : [])
            .filter((k) => !k || k.id !== plan.id);
    return { ...state, plan, completedKhatmas };
}

// Flexible-wird summary for the UI: how many awrad are done today,
// how many of them are extra (beyond today's wird = days ahead of
// the daily pace), pages read today (unclamped), and undo state.
export function flexibleWird(plan, today = todayStr()) {
    if (!plan) {
        return {
            doneToday: 0, extraToday: 0, daysAhead: 0, pagesToday: 0,
            canUndo: false, undoable: 0, nextIsExtra: false,
        };
    }
    const doneToday = wirdsDoneOn(plan, today);
    const extraToday = Math.max(0, doneToday - 1);
    return {
        doneToday,
        extraToday,
        daysAhead: extraToday,
        pagesToday: plan.lastReadDate === today
            ? Math.max(0, Number(plan.pagesReadToday) || 0) : 0,
        canUndo: canUndoWird(plan, today),
        undoable: undoableWirdCount(plan, today),
        nextIsExtra: doneToday >= 1 && !plan.completed,
    };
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

// ---------- detailed khatma page: finish date, streak, calendar, pace ----------

function addDays(dateStr, n) {
    const d = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    d.setDate(d.getDate() + n);
    return todayStr(d);
}

// Expected finish date (YYYY-MM-DD) at the current daily pace, counting
// today's wird as the first of the remaining days. Null without a plan;
// a completed plan reports the day it was finished.
export function expectedFinishDate(plan, today = todayStr()) {
    if (!plan) return null;
    if (plan.completed) return plan.completedDate || plan.lastReadDate || today;
    const days = remainingDays(plan);
    if (!days) return null;
    return addDays(today, days - 1);
}

// The streak that is actually alive today: the stored streak counts
// only when the last read day was today or yesterday — a longer gap
// means the chain is broken even though the stored number remains.
export function currentStreak(plan, today = todayStr()) {
    if (!plan || !plan.lastReadDate) return 0;
    if (plan.lastReadDate === today || isYesterday(plan.lastReadDate, today)) {
        return Math.max(0, Number(plan.streak) || 0);
    }
    return 0;
}

// Map of read days: date -> { pages: number|null, recorded: boolean }.
// Recorded days come from plan.history (exact page counts). Older plans
// have no log; their streak still proves the last `streak` consecutive
// days ending at lastReadDate were read, so those days are included
// with pages=null (unknown count) and recorded=false — never invented
// page numbers.
export function readDayMap(plan) {
    const map = {};
    if (!plan) return map;
    if (Array.isArray(plan.history)) {
        for (const h of plan.history) {
            if (h && typeof h.date === 'string' && Number(h.pages) > 0) {
                map[h.date] = { pages: Number(h.pages), recorded: true };
            }
        }
    }
    const streak = Math.max(0, Number(plan.streak) || 0);
    if (plan.lastReadDate && streak > 0) {
        for (let i = 0; i < streak; i++) {
            const date = addDays(plan.lastReadDate, -i);
            if (!map[date]) map[date] = { pages: null, recorded: false };
        }
    }
    return map;
}

// The last n calendar days ending today (oldest first), each
// { date, pages, recorded, isToday } — pages 0 when nothing was read.
export function lastNDays(plan, n = 35, today = todayStr()) {
    const map = readDayMap(plan);
    const count = clampInt(n, 1, 366, 35);
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
        const date = addDays(today, -i);
        const hit = map[date];
        out.push({
            date,
            pages: hit ? hit.pages : 0,
            recorded: Boolean(hit && hit.recorded),
            read: Boolean(hit),
            isToday: i === 0,
        });
    }
    return out;
}

// Per-juz state for the 30-juz map: 'done' | 'current' | 'upcoming'
// (juz boundaries use the documented ~20-pages approximation).
export function juzProgress(plan) {
    const out = [];
    const current = plan && !plan.completed ? clampInt(plan.currentPage || 1, 1, TOTAL_PAGES, 1) : null;
    for (let j = 1; j <= TOTAL_JUZ; j++) {
        const { start, end } = juzPages(j);
        let status = 'upcoming';
        if (plan && plan.completed) status = 'done';
        else if (current !== null && end < current) status = 'done';
        else if (current !== null && start <= current && current <= end) status = 'current';
        out.push({ juz: j, start, end, status });
    }
    return out;
}

// Preview a pace for the remaining pages: exact pages/day + days left
// + finish date. Accepts { dailyPages } or { dailyAmount } (named unit).
export function pacePreview(plan, { dailyPages, dailyAmount } = {}, today = todayStr()) {
    if (!plan) return null;
    const remaining = remainingPages(plan);
    let perDay = 0;
    if (dailyAmount && dailyAmountById(dailyAmount)) {
        perDay = pagesPerDayForAmount(dailyAmount, planSpan(plan));
    } else if (Number(dailyPages) > 0) {
        perDay = clampInt(dailyPages, 1, TOTAL_PAGES, 1);
    }
    if (!perDay) return null;
    const days = remaining > 0 ? Math.ceil(remaining / perDay) : 0;
    return {
        pagesPerDay: Math.ceil(perDay),
        days,
        finishDate: days > 0 ? addDays(today, days - 1) : today,
    };
}

// Change the pace of a running plan (presets or a custom page count).
// Keeps progress/start untouched; durationDays is re-based so the
// catch-up math (daysLeft/effectiveDailyTarget) follows the new pace.
export function setPace(plan, { dailyPages, dailyAmount } = {}, today = todayStr()) {
    if (!plan || plan.completed) return plan;
    const preview = pacePreview(plan, { dailyPages, dailyAmount }, today);
    if (!preview) return plan;
    return {
        ...plan,
        dailyPages: preview.pagesPerDay,
        dailyAmount: dailyAmount && dailyAmountById(dailyAmount) ? dailyAmount : '',
        durationDays: daysElapsed(plan, today) + Math.max(1, preview.days),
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
    return { plan: null, groups: [], activeGroupId: null, completedKhatmas: [] };
}

// Archive a finished plan into completedKhatmas (idempotent by plan id).
// Pure: returns a new state. Called from loadState so a khatma finished
// anywhere (reader «تم الورد», wird page, khatma page) is recorded once,
// and starting the next khatma keeps the history of completed ones.
export function withArchivedCompletion(state, today = todayStr()) {
    const base = {
        plan: state && state.plan ? state.plan : null,
        groups: state && Array.isArray(state.groups) ? state.groups : [],
        activeGroupId: state && typeof state.activeGroupId === 'string' ? state.activeGroupId : null,
        completedKhatmas: state && Array.isArray(state.completedKhatmas) ? state.completedKhatmas : [],
    };
    const plan = base.plan;
    if (!plan || !plan.completed) return base;
    if (base.completedKhatmas.some((k) => k && k.id === plan.id)) return base;
    return {
        ...base,
        completedKhatmas: [...base.completedKhatmas, {
            id: plan.id,
            name: plan.name || 'ختمتي',
            startDate: plan.startDate || '',
            finishedDate: plan.completedDate || plan.lastReadDate || today,
            pages: planSpan(plan),
            durationDays: Number(plan.durationDays) || 0,
        }],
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
    return withArchivedCompletion({
        plan: parsed.plan && typeof parsed.plan === 'object' ? parsed.plan : null,
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        activeGroupId: typeof parsed.activeGroupId === 'string' ? parsed.activeGroupId : null,
        completedKhatmas: Array.isArray(parsed.completedKhatmas) ? parsed.completedKhatmas : [],
    });
}

export function saveState(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        store.setItem(STORAGE_KEY, JSON.stringify(state || emptyState()));
        return true;
    } catch (_) {
        return false;
    }
}

/* Khatma plan distribution (صورة الختمة): split today's pages across
 * reminder times, day-grid model, Hijri/Gregorian label via Intl. */
export function distributePages(totalPages, times = ['05:30', '13:00', '21:00']) {
    const total = Math.max(0, Math.round(totalPages) || 0);
    const slots = (Array.isArray(times) && times.length ? times : ['05:30']).slice(0, 6);
    const base = Math.floor(total / slots.length);
    let rest = total - base * slots.length;
    return slots.map((time) => ({ time, pages: base + (rest-- > 0 ? 1 : 0) }));
}
export function khatmaDayGrid(totalDays, doneDays, todayIndex) {
    return Array.from({ length: Math.max(0, totalDays) }, (_, i) => ({
        day: i + 1,
        state: i < doneDays ? 'done' : i === todayIndex ? 'today' : 'todo',
    }));
}
export function calendarLabel(date = new Date(), calendar = 'hijri') {
    try {
        return new Intl.DateTimeFormat(calendar === 'hijri' ? 'ar-SA-u-ca-islamic' : 'ar-EG',
            { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
    } catch { return date.toISOString().slice(0, 10); }
}
