/* «كارت الختمة الحالية» — one shared model for the Home card and the
 * desktop widget, built only from real plan data (lib/khatmah) plus
 * the exact page↔ayah index (lib/mushaf-qcf over mushaf-qcf.json) and
 * surah names from the bundled quran dataset. No Quranic text and no
 * invented numbers live here: an endpoint whose ayah is unknown keeps
 * ayah=null and the UI shows surah + page only. */

import {
    todaysWird, tomorrowsWird, homeProgress, currentStreak,
    expectedFinishDate, surahOfPage, todayStr, flexibleWird,
} from './khatmah.js';

/* quran.json rows -> { 1: 'الفاتحة', ... } (Name/Number fields). */
export function surahNamesFromQuran(rows) {
    const out = {};
    for (const r of Array.isArray(rows) ? rows : []) {
        const n = Number(r && (r.Number ?? r.number));
        const name = r && (r.Name ?? r.name);
        if (Number.isInteger(n) && n >= 1 && n <= 114 && typeof name === 'string' && name.trim()) {
            out[n] = name.trim();
        }
    }
    return out;
}

function endpoint(page, which, mushaf, names) {
    const range = mushaf && typeof mushaf.pageRange === 'function' ? mushaf.pageRange(page) : null;
    const pair = range ? range[which] : null;
    const surah = pair ? pair[0] : surahOfPage(page);
    return {
        page,
        surah,
        ayah: pair ? pair[1] : null,
        surahName: (names && names[surah]) || '',
    };
}

function juzAt(page, fallback, mushaf) {
    const d = mushaf && typeof mushaf.divisionsOnPage === 'function'
        ? mushaf.divisionsOnPage(page) : null;
    return d && d.juz ? d.juz : fallback;
}

function rangeOf(wird, mushaf, names) {
    if (!wird || wird.done || !wird.count) return null;
    return {
        start: wird.start,
        end: wird.end,
        count: wird.count,
        juzStart: juzAt(wird.start, wird.juzStart, mushaf),
        juzEnd: juzAt(wird.end, wird.juzEnd, mushaf),
        from: endpoint(wird.start, 'first', mushaf, names),
        to: endpoint(wird.end, 'last', mushaf, names),
    };
}

/**
 * buildKhatmaCard(plan, { mushaf, surahNames, today })
 * -> { hasPlan:false } without a plan, otherwise the full card model:
 * plan name, percent/read/total/remaining, previous + upcoming awrad,
 * schedule ('ahead'|'behind'|'on-time') with day counts, streak,
 * expected finish date, today's wird range (surah/ayah/page at both
 * ends, juz, pages read today / left today) and tomorrow's wird range
 * (null when today's wird finishes the khatma).
 */
export function buildKhatmaCard(plan, { mushaf = null, surahNames = null, today = todayStr() } = {}) {
    if (!plan) return { hasPlan: false, completed: false, today: null, tomorrow: null };
    const hp = homeProgress(plan, today);
    const wird = todaysWird(plan, today);
    const todayRange = rangeOf(wird, mushaf, surahNames);
    /* Flexible wird: pages read today are NOT clamped to one wird —
     * the reader may complete any number of awrad today. `today`
     * is always the NEXT wird to read; leftToday is what remains
     * of it (the full wird once today's is already done). */
    const flex = flexibleWird(plan, today);
    const readToday = flex.pagesToday;
    return {
        hasPlan: true,
        completed: Boolean(plan.completed),
        planName: plan.name || 'ختمتي',
        percent: hp ? hp.percent : 0,
        read: hp ? hp.read : 0,
        total: hp ? hp.total : 604,
        remaining: hp ? hp.remaining : 0,
        previousAwrad: hp ? hp.previousAwrad : 0,
        futureAwrad: hp ? hp.futureAwrad : 0,
        schedule: hp ? hp.schedule : 'on-time',
        aheadDays: hp ? hp.aheadDays : 0,
        behindDays: hp ? hp.behindDays : 0,
        streak: currentStreak(plan, today),
        finishDate: expectedFinishDate(plan, today),
        /* flexible-wird state (unlimited awrad/day + undo) */
        doneToday: flex.doneToday,
        extraToday: flex.extraToday,
        daysAhead: flex.daysAhead,
        pagesToday: flex.pagesToday,
        canUndo: flex.canUndo,
        undoable: flex.undoable,
        nextIsExtra: flex.nextIsExtra,
        today: todayRange
            ? {
                ...todayRange, readToday,
                leftToday: flex.doneToday >= 1
                    ? todayRange.count
                    : Math.max(0, todayRange.count - readToday),
            }
            : null,
        tomorrow: rangeOf(tomorrowsWird(plan, today), mushaf, surahNames),
    };
}
