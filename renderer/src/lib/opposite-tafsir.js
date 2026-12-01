/* Dynamic opposite-page tafsir panel — Rukn 1.1.19.
 *
 * Pure JS, no React/DOM — unit-testable in plain Node. The UI wiring
 * (rendering the tafsir view in QuranPage.jsx, Esc handling) is the
 * integration step; this module owns only the spread logic.
 *
 * The rule (MOHAMED's feature): in a two-page spread the ayah's own
 * page stays FULLY visible with the ayah highlighted, and the
 * OPPOSITE page is temporarily replaced by the tafsir view:
 *   ayah on the RIGHT page → tafsir replaces the LEFT page
 *   ayah on the LEFT page  → tafsir replaces the RIGHT page
 * close() / Esc restores the EXACT same page pair.
 *
 * REJECTED by design (never implement here): a floating panel over a
 * page, or splitting one page in half — the tafsir always takes a
 * whole opposite page, never covers the ayah's page.
 *
 * A spread is { right: <page>, left: <page> } or [rightPage, leftPage]
 * (right first — the RTL mushaf order). Which side an ayah sits on
 * comes from mushaf-pages.js pageOfVerse (the canonical 604-page
 * model); tafsir options come from mushaf-fill.js (TAFSIR_OPTIONS —
 * only the per-ayah datasets the app actually ships). Ayah counts
 * per surah are injected like hifz.js does it (verseCounts:
 * { surahNo: ayahCount }, built by the caller from quran.json) —
 * they are needed for prev/next ayah across surah boundaries. */

import { pageOfVerse, TOTAL_MUSHAF_PAGES } from './mushaf-pages.js';
import { TAFSIR_OPTIONS, normalizeTafsirId } from './mushaf-fill.js';

/* The page opposite `page` in a two-page spread: 'right' ↔ 'left'. */
export function oppositePageOf(page) {
    if (page === 'right') return 'left';
    if (page === 'left') return 'right';
    throw new RangeError(`page must be 'right' or 'left', got ${page}`);
}

/* Normalize a spread to { right, left } and validate it: two
 * distinct Madinah pages (1–604). Accepts { right, left } or
 * [rightPage, leftPage]. */
export function normalizeSpread(spread) {
    const right = Number(Array.isArray(spread) ? spread[0] : spread && spread.right);
    const left = Number(Array.isArray(spread) ? spread[1] : spread && spread.left);
    if (!Number.isInteger(right) || right < 1 || right > TOTAL_MUSHAF_PAGES) {
        throw new RangeError(`spread right page must be 1–${TOTAL_MUSHAF_PAGES}, got ${spread && spread.right}`);
    }
    if (!Number.isInteger(left) || left < 1 || left > TOTAL_MUSHAF_PAGES) {
        throw new RangeError(`spread left page must be 1–${TOTAL_MUSHAF_PAGES}, got ${spread && spread.left}`);
    }
    if (right === left) throw new RangeError('a spread needs two different pages');
    return { right, left };
}

/* Which side of the spread holds (surah, ayah): 'right' | 'left',
 * or null when the ayah's page is not in this spread. */
export function ayahPageInSpread(spread, surah, ayah) {
    const s = Number(surah);
    const a = Number(ayah);
    if (!Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a) || a < 1) return null;
    const norm = normalizeSpread(spread);
    const page = pageOfVerse(s, a);
    if (page === norm.right) return 'right';
    if (page === norm.left) return 'left';
    return null;
}

/* Open the tafsir for one ayah on a two-page spread. Returns the
 * open state:
 *   { ayah: { surah, ayah }, ayahPage, ayahPageNumber,
 *     tafsirPage, replacedPageNumber, tafsirId,
 *     spread: { right, left }, restoreSpread, close() }
 * The ayah's own page (ayahPage) is untouched; the opposite page
 * (tafsirPage) is the one the UI replaces with the tafsir view.
 * restoreSpread is a copy of the spread EXACTLY as passed in
 * (same shape — object stays an object, array stays an array) so
 * close() hands the reader back its own pair. Throws when the
 * ayah's page is not in the spread. */
export function openTafsir({ spread, ayahSurah, ayahNo, tafsirId } = {}) {
    const surah = Number(ayahSurah);
    const ayah = Number(ayahNo);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
        throw new RangeError(`ayahSurah must be 1–114, got ${ayahSurah}`);
    }
    if (!Number.isInteger(ayah) || ayah < 1) {
        throw new RangeError(`ayahNo must be >= 1, got ${ayahNo}`);
    }
    const norm = normalizeSpread(spread);
    const ayahPage = ayahPageInSpread(norm, surah, ayah);
    if (!ayahPage) {
        throw new RangeError(
            `ayah ${surah}:${ayah} is on page ${pageOfVerse(surah, ayah)}, not in spread ${norm.right}/${norm.left}`,
        );
    }
    const tafsirPage = oppositePageOf(ayahPage);
    const state = {
        ayah: { surah, ayah },
        ayahPage,
        ayahPageNumber: norm[ayahPage],
        tafsirPage,
        replacedPageNumber: norm[tafsirPage],
        tafsirId: normalizeTafsirId(tafsirId),
        spread: norm,
        restoreSpread: Array.isArray(spread)
            ? [norm.right, norm.left]
            : { right: norm.right, left: norm.left },
    };
    /* close() (and Esc in the UI) restores the exact same page pair. */
    state.close = () => closeTafsir(state);
    return state;
}

/* Close an open tafsir state: returns the original spread, in the
 * exact shape it was passed to openTafsir. */
export function closeTafsir(openState) {
    if (!openState || !openState.restoreSpread) {
        throw new RangeError('closeTafsir needs an open state from openTafsir()');
    }
    return openState.restoreSpread;
}

/* ---------- prev / next ayah (crossing surah boundaries) ----------
 * verseCounts: { surahNo: ayahCount }. 1:1 is the first ayah (no
 * prev), 114:6 is the last (no next). Crossing a boundary needs the
 * count of the surah being left/entered; without it the function
 * returns null at a potential boundary instead of guessing. */

export function prevAyahRef(surah, ayah, verseCounts) {
    const s = Number(surah);
    const a = Number(ayah);
    if (!Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a) || a < 1) return null;
    if (a > 1) return { surah: s, ayah: a - 1 };
    if (s === 1) return null; // 1:1 — first ayah of the Quran
    const prevCount = verseCounts ? Number(verseCounts[s - 1]) : NaN;
    if (!Number.isFinite(prevCount) || prevCount <= 0) return null;
    return { surah: s - 1, ayah: prevCount };
}

export function nextAyahRef(surah, ayah, verseCounts) {
    const s = Number(surah);
    const a = Number(ayah);
    if (!Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a) || a < 1) return null;
    const count = verseCounts ? Number(verseCounts[s]) : NaN;
    if (Number.isFinite(count) && count > 0) {
        if (a < count) return { surah: s, ayah: a + 1 };
        if (s === 114) return null; // 114:6 — last ayah of the Quran
        return { surah: s + 1, ayah: 1 };
    }
    /* Count unknown: only safe when the ayah cannot be the last one
     * of its surah — which we cannot know — so stay inside the surah
     * is also a guess; return null rather than invent a boundary. */
    return null;
}

/* ---------- tafsir page content ----------
 * The content of the opposite page once it shows tafsir:
 *   { title, ayahLabel, ayahText, tafsirText, tafsirName, sourceName,
 *     prevAyah, nextAyah }
 * title is the surah name (pass surahName from the reader, which has
 * quran.json; without it the fallback is «سورة <n>»). sourceName is
 * the tafsir's full attribution from its option (verbatim source, as
 * in mushaf-fill.js TAFSIR_OPTIONS). All tafsir text is verbatim
 * from its source — nothing is written here. */

export function tafsirPageContent({
    surah,
    ayah,
    ayahText,
    tafsirText,
    tafsirId,
    allTafsirOptions,
    surahName,
    verseCounts,
} = {}) {
    const s = Number(surah);
    const a = Number(ayah);
    if (!Number.isInteger(s) || s < 1 || s > 114) {
        throw new RangeError(`surah must be 1–114, got ${surah}`);
    }
    if (!Number.isInteger(a) || a < 1) {
        throw new RangeError(`ayah must be >= 1, got ${ayah}`);
    }
    const options = Array.isArray(allTafsirOptions) && allTafsirOptions.length
        ? allTafsirOptions
        : TAFSIR_OPTIONS;
    const id = normalizeTafsirId(tafsirId);
    const option = options.find((o) => o.id === id) || options[0];
    const title = surahName || `سورة ${s}`;
    return {
        title,
        ayahLabel: `الآية ${a} من ${title}`,
        ayahText: ayahText || '',
        tafsirText: tafsirText || '',
        tafsirName: option ? option.name : '',
        sourceName: option ? option.source || option.name || '' : '',
        prevAyah: prevAyahRef(s, a, verseCounts),
        nextAyah: nextAyahRef(s, a, verseCounts),
    };
}
