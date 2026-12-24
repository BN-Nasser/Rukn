/* «كارت الختمة الحالية» — one shared model for the Home card and the
 * desktop widget, built only from real plan data (lib/khatmah) plus
 * the exact page↔ayah index (lib/mushaf-qcf over mushaf-qcf.json) and
 * surah names from the bundled quran dataset. No invented numbers
 * live here: an endpoint whose ayah is unknown keeps ayah=null and
 * the UI shows surah + page only. The wird's first ayah text is
 * resolved verbatim from that same bundled quran dataset (the
 * reader's source) — never typed or rewritten here; a long ayah is
 * excerpted by ayahExcerpt as an exact prefix cut at a space. */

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

/* quran.json rows -> Map { 'surah:ayah': verbatim ayah text }.
 * Same rows and same Array_Verses `ar` field the mushaf reader
 * renders (QuranPage ayahText), so the excerpt can never drift
 * from the printed text. Rows/verses that are missing or malformed
 * are skipped — the UI then simply shows no excerpt. */
export function ayahTextsFromQuran(rows) {
    const out = new Map();
    for (const r of Array.isArray(rows) ? rows : []) {
        const surah = Number(r && (r.Number ?? r.number));
        if (!Number.isInteger(surah) || surah < 1 || surah > 114) continue;
        const holder = Array.isArray(r.Array_Verses) ? r.Array_Verses[0] : r.Array_Verses;
        const verses = Array.isArray(holder) ? holder : Object.values(holder || {});
        for (const v of verses) {
            const ayah = Number(v && v.id);
            if (Number.isInteger(ayah) && ayah >= 1 && typeof v.ar === 'string' && v.ar) {
                out.set(`${surah}:${ayah}`, v.ar);
            }
        }
    }
    return out;
}

/**
 * ayahExcerpt(text, maxChars) -> { text, truncated }
 * A short ayah is returned whole. A long one is cut at the last
 * space at or before maxChars, so the result is always an exact
 * verbatim prefix of the ayah (text.startsWith(result.text)) and
 * never splits a word; the caller renders the «…» OUTSIDE the
 * excerpt. If even the first word is longer than the limit, that
 * whole first word is kept rather than cutting inside it.
 */
export function ayahExcerpt(text, maxChars = 170) {
    const full = typeof text === 'string' ? text : '';
    const limit = Math.max(1, Math.floor(Number(maxChars) || 170));
    if (full.length <= limit) return { text: full, truncated: false };
    const cut = full.lastIndexOf(' ', limit);
    if (cut > 0) return { text: full.slice(0, cut), truncated: true };
    const firstSpace = full.indexOf(' ');
    return firstSpace > 0
        ? { text: full.slice(0, firstSpace), truncated: true }
        : { text: full, truncated: false };
}

/* The wird's first ayah, resolved from its exact start endpoint:
 * { surah, ayah, surahName, text } with the dataset's verbatim
 * text, or null when the endpoint ayah or its text is unknown. */
export function firstAyahFor(from, ayahTexts) {
    if (!from || !from.surah || !from.ayah || !ayahTexts) return null;
    const key = `${from.surah}:${from.ayah}`;
    const text = typeof ayahTexts.get === 'function' ? ayahTexts.get(key) : ayahTexts[key];
    if (typeof text !== 'string' || !text) return null;
    return { surah: from.surah, ayah: from.ayah, surahName: from.surahName || '', text };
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

function rangeOf(wird, mushaf, names, ayahTexts) {
    if (!wird || wird.done || !wird.count) return null;
    const from = endpoint(wird.start, 'first', mushaf, names);
    return {
        start: wird.start,
        end: wird.end,
        count: wird.count,
        juzStart: juzAt(wird.start, wird.juzStart, mushaf),
        juzEnd: juzAt(wird.end, wird.juzEnd, mushaf),
        from,
        to: endpoint(wird.end, 'last', mushaf, names),
        /* first ayah of this wird (verbatim dataset text), for the
         * excerpt beside the wird details on every surface */
        firstAyah: firstAyahFor(from, ayahTexts),
    };
}

/**
 * buildKhatmaCard(plan, { mushaf, surahNames, today })
 * -> { hasPlan:false } without a plan, otherwise the full card model:
 * plan name, percent/read/total/remaining, previous + upcoming awrad,
 * schedule ('ahead'|'behind'|'on-time') with day counts, streak,
 * expected finish date, today's wird range (surah/ayah/page at both
 * ends, juz, pages read today / left today, and firstAyah — the
 * wird's first ayah verbatim from the bundled dataset, excerpted
 * at render time by ayahExcerpt) and tomorrow's wird range
 * (null when today's wird finishes the khatma).
 */
export function buildKhatmaCard(plan, { mushaf = null, surahNames = null, ayahTexts = null, today = todayStr() } = {}) {
    if (!plan) return { hasPlan: false, completed: false, today: null, tomorrow: null };
    const hp = homeProgress(plan, today);
    const wird = todaysWird(plan, today);
    const todayRange = rangeOf(wird, mushaf, surahNames, ayahTexts);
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
        tomorrow: rangeOf(tomorrowsWird(plan, today), mushaf, surahNames, ayahTexts),
    };
}
