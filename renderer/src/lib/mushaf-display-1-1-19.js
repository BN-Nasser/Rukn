/* Rukn 1.1.19 — Mushaf DISPLAY data + pure logic (Task B).
 *
 * Pure logic only: no React, no DOM, no storage, no network.
 * Wires up three things the UI needs:
 *   1. Division labels (juz / hizb / rub') from mushaf-hizb.js.
 *   2. Exact QCF line breaks per Madinah page (resources/data/qcf-lines.json).
 *   3. Two-page spreads (RTL) + transform-only page-turn animations.
 *
 * QCF DATA FORMAT (resources/data/qcf-lines.json):
 *   { "1": [[{"s":1,"a":1,"t":"..."}, ...], ...], ... }
 *   One entry per line, lines in ascending QCF line_number order, words in
 *   reading order with surah (s) / ayah (a) / Uthmani word text (t).
 *   Source: Quran.com API v4 /verses/by_page/{n}?words=true
 *   (word_fields=text_uthmani,line_number), fetched 2026-12-01: all 604
 *   pages, 8,820 lines, 83,665 words, 6,236 verses.
 *   NOTE — a stored page can have fewer than 15 lines: the QCF line numbers
 *   skip the rows taken by a surah-header band + basmala (e.g. page 2 stores
 *   lines 3-8; page 600 stores lines 1,4-9,12-15 because surahs 101 and 102
 *   start mid-page). The app renders the real header image (see
 *   surahHeaderFile) in those gaps; the stored lines are the text lines only.
 *
 * SURAH HEADERS (resources/images/surah-headers/<surah>.png):
 *   Real crops from KSU Ayat Madinah page images
 *   (https://quran.ksu.edu.sa/ayat/safahat1/<page>.png, Hafs).
 *   Normal case: the gold ornamental band with the surah name. Surahs 1-2
 *   live on decorated opening pages: the name cartouche is cropped instead.
 *   On some pages this print omits the band when a surah starts at the top
 *   of the page (e.g. pp. 77, 208); there the surah name lives in the
 *   frame-top medallion, which is cropped instead. Nothing is drawn.
 *
 * DIVISION SEMANTICS (agreed 2026-12-01):
 *   - Juz shown in WORDS only (الجزء الأول … الجزء الثلاثون).
 *   - Hizb in numbers, CONTINUING across juz (juz 2 / hizb 1 = الحزب رقم 3).
 *   - Rub' in numbers 1-8 per juz (resets each juz); 1-4 per hizb is also
 *     returned as quarterInHizb. The label is sticky: it only changes when
 *     the division itself changes (see nextDivisionChange).
 *   - ONE-AYAH EDGE (from mushaf-hizb.js): Rukn's JUZ_STARTS puts juz 4 at
 *     3:92, but the quarter list puts 3:92 in quarter 24 (the 8th rub' of
 *     juz 3). So for 3:92 the label reads الجزء الرابع / الحزب رقم 6 /
 *     الربع رقم 8 — the rub' of the quarter it belongs to. Every other
 *     verse has rubJuz === juz.
 *
 * ANIMATION RULE (agreed 2026-12-01): flip/slide are transform-only.
 *   Text must NEVER be erased or faded during a page turn, so no helper in
 *   this file ever returns an opacity value. */

import { HIZB_QUARTERS, JUZ_STARTS, hizbOf, juzOfAyah } from './mushaf-hizb.js';
import { TOTAL_MUSHAF_PAGES, pageOfVerse } from './mushaf-pages.js';

/* ------------------------------------------------------------------ */
/* Juz words (1-30), ordinal words only — never digits for the juz.    */
/* ------------------------------------------------------------------ */

export const JUZ_WORDS = [
    'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس',
    'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
    'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر',
    'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
    'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون',
    'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون',
    'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون',
];

/* ------------------------------------------------------------------ */
/* Division labels                                                     */
/* ------------------------------------------------------------------ */

/* Stacked division label for a verse.
 * Returns { juz, juzWord, hizb, hizbNumber, rub, rubNumber,
 *           quarterInHizb, quarterIndex, rubJuz }.
 *   juzWord: 'الجزء الأول' (words only).
 *   hizb:    'الحزب رقم 3' (overall 1-60, continues across juz).
 *   rub:     'الربع رقم 1' (1-8 inside the juz; see the 3:92 edge above). */
export function divisionLabel(surah, ayah) {
    const juz = juzOfAyah(surah, ayah);
    const { hizb, quarter, quarterIndex } = hizbOf(surah, ayah);
    const rubJuz = Math.ceil(quarterIndex / 8);
    const rubNumber = quarterIndex - (rubJuz - 1) * 8;
    return {
        juz,
        juzWord: `الجزء ${JUZ_WORDS[juz - 1]}`,
        hizb: `الحزب رقم ${hizb}`,
        hizbNumber: hizb,
        rub: `الربع رقم ${rubNumber}`,
        rubNumber,
        quarterInHizb: quarter,
        quarterIndex,
        rubJuz,
    };
}

/* Every ayah where any division changes, in Quran order: the union of
 * JUZ_STARTS and HIZB_QUARTERS (deduped). The first entry is [1, 1]
 * (everything starts there); callers usually want the next one after
 * the current verse — see nextDivisionChange. */
export function divisionChanges() {
    const seen = new Set();
    const out = [];
    for (const [s, a] of [...JUZ_STARTS, ...HIZB_QUARTERS]) {
        const key = `${s}:${a}`;
        if (!seen.has(key)) { seen.add(key); out.push([s, a]); }
    }
    out.sort((x, y) => (x[0] - y[0]) || (x[1] - y[1]));
    return out;
}

/* Next ayah AFTER (surah, ayah) where juz, hizb or rub' changes.
 * Returns { surah, ayah } or null when no division changes any more
 * (after the last quarter, 100:9, the labels stay put to 114:6). */
export function nextDivisionChange(surah, ayah) {
    const s = Math.min(114, Math.max(1, Number(surah) || 1));
    const a = Math.max(1, Number(ayah) || 1);
    for (const [cs, ca] of divisionChanges()) {
        if (cs > s || (cs === s && ca > a)) return { surah: cs, ayah: ca };
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* QCF lines                                                           */
/* ------------------------------------------------------------------ */

/* The JSON is big (~3.2 MB); the UI loads it once and injects it here
 * (or passes it per call). Pure module state, no fs/DOM access. */
let cachedQcfLines = null;

export function setQcfLines(data) {
    cachedQcfLines = data && typeof data === 'object' ? data : null;
    return cachedQcfLines !== null;
}

export function hasQcfData(data) {
    const src = data || cachedQcfLines;
    return !!src && typeof src === 'object';
}

/* Exact QCF lines for a Madinah page: array of lines, each an array of
 * { s, a, t } words in reading order. `data` overrides the cached set
 * (tests inject the JSON they read from disk). Returns null for an
 * out-of-range page or when no data has been loaded. */
export function qcfLinesForPage(page, data) {
    const src = data || cachedQcfLines;
    const p = Number(page);
    if (!src || !Number.isInteger(p) || p < 1 || p > TOTAL_MUSHAF_PAGES) return null;
    const lines = src[String(p)];
    return Array.isArray(lines) ? lines : null;
}

/* First/last verse on a page, from the QCF data: { first: {s,a}, last: {s,a} }.
 * Null when the page has no data. */
export function qcfPageRange(page, data) {
    const lines = qcfLinesForPage(page, data);
    if (!lines || lines.length === 0) return null;
    const firstLine = lines.find((l) => l.length > 0);
    const lastLine = [...lines].reverse().find((l) => l.length > 0);
    if (!firstLine || !lastLine) return null;
    return {
        first: { s: firstLine[0].s, a: firstLine[0].a },
        last: { s: lastLine[lastLine.length - 1].s, a: lastLine[lastLine.length - 1].a },
    };
}

/* ------------------------------------------------------------------ */
/* Spreads + surah headers                                             */
/* ------------------------------------------------------------------ */

/* Two-page spread for the open-book view. RTL: the RIGHT page is the
 * earlier one (reading starts on the right). Returns [rightPage, leftPage];
 * a null side means the page stands alone (page 1, and page 604). */
export function spreadForPage(page) {
    const p = Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, Number(page) || 1));
    if (p === 1) return [1, null];
    if (p === TOTAL_MUSHAF_PAGES) return [TOTAL_MUSHAF_PAGES, null];
    if (p % 2 === 0) return [p, p + 1];
    return [p - 1, p];
}

/* Madinah page where a surah starts (its header lives on this page). */
export function surahStartPage(surah) {
    const s = Math.min(114, Math.max(1, Number(surah) || 1));
    return pageOfVerse(s, 1);
}

export const SURAH_HEADER_DIR = 'resources/images/surah-headers';

/* File name of the real ornamental header image for a surah. */
export function surahHeaderFile(surah) {
    const s = Math.min(114, Math.max(1, Number(surah) || 1));
    return `${s}.png`;
}

/* Path of the header image relative to the app source root. */
export function surahHeaderPath(surah) {
    return `${SURAH_HEADER_DIR}/${surahHeaderFile(surah)}`;
}

/* ------------------------------------------------------------------ */
/* Page-turn animation (transform-only — NEVER opacity)                */
/* ------------------------------------------------------------------ */

export const ANIMATION_MODES = ['flip', 'slide'];
export const DEFAULT_ANIMATION_MODE = 'flip';
export const PAGE_TURN_MS = 350;

/* User setting -> mode, defaulting to 'flip' for anything unknown. */
export function resolveAnimationMode(setting) {
    return setting === 'slide' ? 'slide' : 'flip';
}

/* Clamp a 0..1 animation progress value. */
function clampProgress(p) {
    const n = Number(p);
    if (!Number.isFinite(n)) return 0;
    return Math.min(1, Math.max(0, n));
}

/* CSS transform for a page mid-turn.
 *   flip:  rotateY around the spine (perspective kept, page never fades).
 *   slide: translateX across the screen.
 * `direction` is 'next' (forward in reading order) or 'prev'.
 * Returns a transform string only — no opacity, ever. */
export function pageTurnTransform(mode, direction, progress) {
    const p = clampProgress(progress);
    const dir = direction === 'prev' ? -1 : 1;
    if (mode === 'slide') {
        // Incoming page slides in from the reading direction; at p=1 it rests.
        const from = dir > 0 ? 100 : -100;
        const x = from * (1 - p);
        return `translateX(${x.toFixed(2)}%)`;
    }
    // flip (default): page rotates around its spine edge; 0 = flat/open.
    const angle = dir > 0 ? -180 * p : 180 * p;
    return `perspective(1400px) rotateY(${angle.toFixed(2)}deg)`;
}

/* Full CSS for a page at a given turn progress: transform + transition.
 * Only transform-related properties are ever returned. */
export function pageTurnStyle(mode, direction, progress) {
    return {
        transform: pageTurnTransform(mode, direction, progress),
        transition: `transform ${PAGE_TURN_MS}ms ease`,
        willChange: 'transform',
        transformOrigin: mode === 'slide' ? 'center center' : 'right center',
        backfaceVisibility: 'hidden',
    };
}

/* Keyframe steps (Web Animations API) for a whole page turn.
 * Every step carries transform only — the text is never faded. */
export function pageTurnKeyframes(mode, direction, steps = 5) {
    const n = Math.min(16, Math.max(2, Math.floor(steps) || 5));
    const frames = [];
    for (let i = 0; i < n; i++) {
        frames.push({ transform: pageTurnTransform(mode, direction, i / (n - 1)) });
    }
    return frames;
}

/* ------------------------------------------------------------------ */
/* Rukn 1.1.19 — UI wiring helpers (Task D2). Pure logic, no React.   */
/* ------------------------------------------------------------------ */

/* Next / previous spread's RIGHT page, in reading order — null at the
 * ends (before spread [1] / after spread [604]). Spreads in order:
 * [1], [2,3], [4,5], …, [602,603], [604]. */
export function nextSpreadPage(page) {
    const p = Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, Number(page) || 1));
    if (p >= TOTAL_MUSHAF_PAGES) return null;
    if (p === 1) return 2;
    const [, left] = spreadForPage(p);
    return left ? left + 1 : null;
}

export function prevSpreadPage(page) {
    const p = Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, Number(page) || 1));
    if (p <= 1) return null;
    if (p === TOTAL_MUSHAF_PAGES) return TOTAL_MUSHAF_PAGES - 2;
    const [right] = spreadForPage(p);
    return right - 2 >= 1 ? right - 2 : 1;
}

/* A QCF word whose text is only Arabic-Indic digits ('١', '٢٨٦'): the
 * ayah-end number for its ayah — it is rendered as the ornamental
 * end marker, never as running text. Verified: all 6,236 digit words
 * in qcf-lines.json have a === their number. */
const AYAH_END_WORD_RE = /^[٠-٩]+$/;

export function isAyahEndWord(word) {
    return !!word && typeof word.t === 'string' && AYAH_END_WORD_RE.test(word.t);
}

/* Split one QCF line into ayah segments for rendering:
 *   [{ surah, ayah, words: ['...'], endNum: '١' | null }]
 * words are the text words of that ayah on this line (in order);
 * endNum is the digit word that closes the ayah (it may open a line
 * when the ayah's words ended on the previous line — then words is
 * empty and only the marker renders). A line never wraps: one QCF
 * line is one visual line. */
export function lineAyahSegments(line) {
    const segments = [];
    let cur = null;
    const flush = () => { if (cur) { segments.push(cur); cur = null; } };
    for (const w of line || []) {
        if (!w || typeof w.t !== 'string') continue;
        if (isAyahEndWord(w)) {
            if (cur && cur.surah === w.s && cur.ayah === w.a) {
                cur.endNum = w.t;
            } else {
                flush();
                segments.push({ surah: w.s, ayah: w.a, words: [], endNum: w.t });
            }
            continue;
        }
        if (!cur || cur.surah !== w.s || cur.ayah !== w.a) {
            flush();
            cur = { surah: w.s, ayah: w.a, words: [], endNum: null };
        }
        cur.words.push(w.t);
    }
    flush();
    return segments;
}

/* Where surahs start inside a page's lines: [{ surah, lineIndex }].
 * A surah always starts at a line start (verified on all 604 pages),
 * so the UI renders the real header image + basmala above that line.
 * Digit (ayah-end) words never count as a start. */
export function surahStartsInLines(lines) {
    const starts = [];
    let prevSurah = null;
    (lines || []).forEach((line, lineIndex) => {
        for (const w of line || []) {
            if (!w || typeof w.t !== 'string') continue;
            if (isAyahEndWord(w)) { prevSurah = w.s; continue; }
            if (w.a === 1 && w.s !== prevSurah) starts.push({ surah: w.s, lineIndex });
            prevSurah = w.s;
        }
    });
    return starts;
}

/* <img> URL of a surah's real header image, served by the app's own
 * altaqwaa:// protocol (see electron/window/main-window.mjs). */
export function surahHeaderImgUrl(surah) {
    return `altaqwaa://mushaf-headers/${surahHeaderFile(surah)}`;
}
