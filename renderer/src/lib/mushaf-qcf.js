/* Rukn 1.1.25 — QCF V2 mushaf engine.
 *
 * The authentic Madinah page, rendered with the King Fahd Complex (KFGQPC)
 * page fonts — the same technique as Quran.com: page N's words are glyphs of
 * the font qcf-v2-p{N}.woff2, addressed by the glyph codes stored in
 * resources/data/mushaf-qcf.json (built from the public api.quran.com v4).
 *
 * Data sources and licenses:
 *   - Fonts: KFGQPC Hafs 1421H page fonts, served from static.qurancdn.com
 *     (open CORS). KFGQPC terms allow redistribution free of cost
 *     (dm.qurancomplex.gov.sa/copyright-2). Pages 1-2 + the surah-name
 *     ornament font are bundled for offline first-open; the rest download
 *     once per page and are cached forever (Cache Storage).
 *   - Layout (mushaf-qcf.json): per-page line structure + glyph codes, from
 *     the public Quran Foundation API v4 (free for non-commercial use).
 *   - Reference renderer: github.com/ahmad-anbarje/Quran-On-Web (MIT) — the
 *     fit constants, centering rule and ayah-counting approach below follow
 *     its verified implementation.
 *
 * IMPORTANT (master spec §5/§6): glyph codes are NOT Unicode Arabic. They
 * are never used for copy/share/search/tafsir — the app's Unicode sources
 * (quran.json / qcf-lines.json) keep serving those. No Quran text is ever
 * generated or modified here; everything renders the verified glyph codes.
 */

import { TOTAL_MUSHAF_PAGES } from './mushaf-pages.js';

export const QCF_VERSION = 'v2';
export const QCF_FONT_BASE = 'https://static.qurancdn.com/fonts/quran/hafs/v2/woff2/';
export const QCF_FONT_URL = (p) => `${QCF_FONT_BASE}p${p}.woff2`;
/* Page metrics (Quran-On-Web, verified against the print): one full line is
 * 15.98em wide; a line whose natural width is under 92% of the measure is
 * centred instead of justified (only ~22 of 8807 lines); the line grid is
 * fixed at 1.92em so the page proportions never drift. */
export const QCF_FIT_BODY = 15.98;
export const QCF_CENTRE_BELOW = 0.92;
export const QCF_LINE_RATIO = 1.92;
export const QCF_CENTRE_GAP = 0.32;

export const QCF_CACHE_NAME = 'rukn-mushaf-qcf-v2';
export const QCF_FONT_FAMILY = (p) => `QCF-V2-p${p}`;
export const SURA_NAMES_FAMILY = 'QcfSuraNames';
export const BASMALAH_PAGE = 1; /* the Basmalah's glyphs are Al-Fatiha 1:1 */

/* Surah-name ornament font (bundled qcf-sura-names.woff2): U+E000 draws the
 * word سورة; a surah's name lives at U+E000 + its decimal number read as hex
 * (4 -> U+E004, 10 -> U+E010, 114 -> U+E114). KFGQPC calligraphy. */
export const SURAH_WORD_GLYPH = String.fromCharCode(0xE000);
export function surahNameGlyph(n) {
    const s = Math.min(114, Math.max(1, Number(n) || 1));
    return String.fromCharCode(0xE000 + parseInt(String(s).padStart(3, '0'), 16));
}

/* ------------------------------------------------------------------ */
/* Layout data                                                         */
/* ------------------------------------------------------------------ */

let LAYOUT = null;

export function setQcfLayout(data) {
    LAYOUT = data && typeof data === 'object' && data.pages ? data : null;
    return LAYOUT !== null;
}
export function hasQcfLayout() { return LAYOUT !== null; }
export function qcfLayout() { return LAYOUT; }

/* ------------------------------------------------------------------ */
/* Page model + ayah mapping                                           */
/*                                                                     */
/* Ayah numbers are recovered by counting the ayah-end marker glyphs   */
/* (data.marks[page]) from each surah's start — the approach the       */
/* reference reader verifies against all 114 surah verse counts.       */
/* ------------------------------------------------------------------ */

let MODELS = null; /* { pages: {page: linesModel}, began: {'s:a': page} } */

function buildModels(data) {
    const src = data || LAYOUT;
    if (!src || !src.pages) return null;
    const pages = {};
    const began = {};
    let s = 0, a = 0;
    for (let p = 1; p <= TOTAL_MUSHAF_PAGES; p++) {
        const raw = src.pages[String(p)] || [];
        const marks = src.marks && src.marks[String(p)] ? src.marks[String(p)] : '';
        const lines = [];
        for (const line of raw) {
            if (line.t === 'surah') {
                s = line.s; a = 1;
                lines.push({ type: 'surah', surah: s });
                continue;
            }
            if (line.t === 'basmalah') {
                lines.push({ type: 'basmalah' });
                continue;
            }
            if (line.t !== 'ayah' || typeof line[QCF_VERSION] !== 'string') continue;
            const tokens = line[QCF_VERSION].split('|');
            const segments = [];
            let cur = null;
            const flush = () => { if (cur) { segments.push(cur); cur = null; } };
            for (const tok of tokens) {
                if (marks.indexOf(tok) >= 0) {
                    /* Ayah-end medallion: closes the running ayah (or opens
                     * the line when the words ended on the previous one). */
                    flush();
                    segments.push({ surah: s, ayah: a, words: [], marker: tok });
                    const key = `${s}:${a}`;
                    if (!began[key]) began[key] = p;
                    a++;
                } else {
                    if (!cur) cur = { surah: s, ayah: a, words: [], marker: null };
                    cur.words.push(tok);
                    const key = `${s}:${a}`;
                    if (!began[key]) began[key] = p;
                }
            }
            flush();
            lines.push({ type: 'ayah', segments });
        }
        pages[p] = lines;
    }
    return { pages, began };
}

/* Model for one Madinah page: [{type:'surah',surah} | {type:'basmalah'} |
 * {type:'ayah', segments:[{surah,ayah,words:[glyph],marker}] }]. Null when
 * the layout has not been loaded or the page is out of range. */
export function pageModel(page, data) {
    if (!MODELS || (data && data !== LAYOUT)) {
        MODELS = buildModels(data);
        if (!MODELS) return null;
    }
    const p = Number(page);
    if (!Number.isInteger(p) || p < 1 || p > TOTAL_MUSHAF_PAGES) return null;
    return MODELS.pages[p] || null;
}

/* Page where an ayah's first printed word lives: {'s:a': page}. */
export function ayahBeginPages(data) {
    if (!MODELS || (data && data !== LAYOUT)) MODELS = buildModels(data);
    return MODELS ? MODELS.began : {};
}

/* The Basmalah's glyph words (drawn from page 1's font, per the print). */
export function basmalahGlyphs(data) {
    const src = data || LAYOUT;
    return src && src.basmalah && typeof src.basmalah[QCF_VERSION] === 'string'
        ? src.basmalah[QCF_VERSION].split('|')
        : [];
}

/* ------------------------------------------------------------------ */
/* Validation (master spec §25) — pure, exercised by the test suite    */
/* ------------------------------------------------------------------ */

/* Checks the layout against the Quran's structure:
 *   - all 604 pages present, with at least one line each;
 *   - exactly 114 surah headers, in order 1..114;
 *   - per-surah marker counts equal the surah's ayah count (verseCounts);
 *   - every ayah begins somewhere (began map complete, 6236 entries);
 *   - Basmalah placement: surah 1 carries it as ayah 1 (no separate line);
 *     surah 9 (At-Tawbah) has NO basmalah; every other surah has one right
 *     after its header — on the same page, or atop the next page when the
 *     header is the page's last line (the print's own rule);
 *   - no page exceeds the print's 15 text lines + header + basmalah.
 * Returns { ok, errors, stats }. */
export function validateLayout(data, verseCounts) {
    const errors = [];
    if (!data || !data.pages) return { ok: false, errors: ['no layout data'], stats: {} };
    const models = buildModels(data);
    let surahHeaders = 0, basmalahLines = 0, ayahLines = 0, markers = 0;
    const order = [];
    for (let p = 1; p <= TOTAL_MUSHAF_PAGES; p++) {
        const lines = models.pages[p];
        if (!lines || !lines.length) { errors.push(`page ${p}: empty`); continue; }
        const textLines = lines.filter((l) => l.type === 'ayah').length;
        const heads = lines.filter((l) => l.type === 'surah').length;
        const bas = lines.filter((l) => l.type === 'basmalah').length;
        if (textLines + heads + bas > 20) errors.push(`page ${p}: ${textLines + heads + bas} lines (>20)`);
        /* Several short surahs can share a page (e.g. 601-604), each with its own basmalah. */
        if (bas > heads + 1) errors.push(`page ${p}: ${bas} basmalah lines for ${heads} headers`);
        for (const l of lines) {
            if (l.type === 'surah') { surahHeaders++; order.push(l.surah); }
            else if (l.type === 'basmalah') basmalahLines++;
            else {
                ayahLines++;
                for (const seg of l.segments) if (seg.marker) markers++;
            }
        }
    }
    if (surahHeaders !== 114) errors.push(`surah headers: ${surahHeaders} (expected 114)`);
    for (let i = 0; i < order.length; i++) {
        if (order[i] !== i + 1) { errors.push(`surah order broken at position ${i + 1}: found ${order[i]}`); break; }
    }
    /* Per-surah marker counts == ayah counts. */
    const perSurah = {};
    for (let p = 1; p <= TOTAL_MUSHAF_PAGES; p++) {
        for (const l of models.pages[p] || []) {
            if (l.type !== 'ayah') continue;
            for (const seg of l.segments) {
                if (seg.marker) perSurah[seg.surah] = (perSurah[seg.surah] || 0) + 1;
            }
        }
    }
    if (verseCounts && typeof verseCounts === 'object') {
        for (let sn = 1; sn <= 114; sn++) {
            const want = Number(verseCounts[sn]);
            const got = perSurah[sn] || 0;
            if (Number.isFinite(want) && got !== want) {
                errors.push(`surah ${sn}: ${got} markers vs ${want} ayahs`);
            }
        }
    }
    if (markers !== 6236) errors.push(`total markers: ${markers} (expected 6236)`);
    /* Basmalah rules. */
    for (let sn = 2; sn <= 114; sn++) {
        const hp = headerPageOf(models, sn);
        if (hp == null) { errors.push(`surah ${sn}: no header`); continue; }
        const lines = models.pages[hp];
        const hi = lines.findIndex((l) => l.type === 'surah' && l.surah === sn);
        const nextIsBas = hi + 1 < lines.length && lines[hi + 1].type === 'basmalah';
        const headerIsLast = hi === lines.length - 1;
        const nextPageBas = hp + 1 <= TOTAL_MUSHAF_PAGES && models.pages[hp + 1] && models.pages[hp + 1][0] && models.pages[hp + 1][0].type === 'basmalah';
        if (sn === 9) {
            if (nextIsBas || (headerIsLast && nextPageBas)) errors.push('surah 9 (At-Tawbah): unexpected basmalah');
        } else if (!nextIsBas && !(headerIsLast && nextPageBas)) {
            errors.push(`surah ${sn} (page ${hp}): missing basmalah after header`);
        }
    }
    /* Fatiha: no standalone basmalah line (its basmalah is ayah 1:1). */
    const p1 = models.pages[1] || [];
    if (p1.some((l) => l.type === 'basmalah')) errors.push('page 1: unexpected standalone basmalah line');
    /* began map completeness. */
    const beganCount = Object.keys(models.began).length;
    if (beganCount !== 6236) errors.push(`began entries: ${beganCount} (expected 6236)`);
    if (models.began['1:1'] !== 1) errors.push('1:1 does not begin on page 1');
    if (models.began['2:1'] !== 2) errors.push('2:1 does not begin on page 2');
    if (models.began['114:6'] !== TOTAL_MUSHAF_PAGES) errors.push('114:6 does not begin on page 604');
    return {
        ok: errors.length === 0,
        errors,
        stats: { surahHeaders, basmalahLines, ayahLines, markers, beganCount },
    };
}

function headerPageOf(models, surah) {
    for (let p = 1; p <= TOTAL_MUSHAF_PAGES; p++) {
        if ((models.pages[p] || []).some((l) => l.type === 'surah' && l.surah === surah)) return p;
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* Fonts — lazy per-page loading with a persistent offline cache       */
/* ------------------------------------------------------------------ */

const loadedPages = new Set();
const pending = new Map();

export function qcfFontLoaded(page) {
    if (typeof document === 'undefined' || !document.fonts) return false;
    /* document.fonts.check() is true for an undeclared family, so only our own registry counts. */
    return loadedPages.has(page);
}

/* Fonts that ship inside the app (pages 1-2): always available offline. */
const BUNDLED_FONTS = {
    1: new URL('../fonts/qcf-v2-p1.woff2', import.meta.url).href,
    2: new URL('../fonts/qcf-v2-p2.woff2', import.meta.url).href,
};

async function fetchFontUrl(url, page) {
    if (page && BUNDLED_FONTS[page]) {
        try {
            const res = await fetch(BUNDLED_FONTS[page]);
            if (res.ok) return await res.blob();
        } catch (_) { /* fall through to the network copy */ }
    }
    /* Cache Storage first (survives restarts → offline after first read). */
    try {
        if (typeof caches !== 'undefined') {
            const cache = await caches.open(QCF_CACHE_NAME);
            const hit = await cache.match(url);
            if (hit) return await hit.blob();
            const res = await fetch(url, { mode: 'cors' });
            if (!res.ok) throw new Error(`font ${res.status}`);
            try { await cache.put(url, res.clone()); } catch (_) { /* quota */ }
            return await res.blob();
        }
    } catch (e) {
        /* fall through to a plain fetch below */
        if (e && e.message && e.message.startsWith('font ')) throw e;
    }
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`font ${res.status}`);
    return await res.blob();
}

async function loadPageFont(page) {
    const family = QCF_FONT_FAMILY(page);
    if (typeof document === 'undefined' || !document.fonts) return false;
    if (loadedPages.has(page)) return true;
    if (pending.has(page)) return pending.get(page);
    const job = (async () => {
        try {
            const blob = await fetchFontUrl(QCF_FONT_URL(page), page);
            const face = new FontFace(family, await blob.arrayBuffer(), { display: "swap" });
            await face.load();
            document.fonts.add(face);
            loadedPages.add(page);
            return true;
        } catch (_) {
            return false; /* caller keeps the classic renderer as fallback */
        } finally {
            pending.delete(page);
        }
    })();
    pending.set(page, job);
    return job;
}

/* Load the fonts for the given pages (page 1's = the Basmalah, always).
 * Resolves true when the requested open page's font is usable. Never throws. */
export async function ensureQcfFonts(openPage, warmPages = []) {
    const p = Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, Number(openPage) || 1));
    const want = [BASMALAH_PAGE, p];
    const warm = (warmPages || []).filter((n) => Number.isInteger(n) && n >= 1 && n <= TOTAL_MUSHAF_PAGES && !want.includes(n));
    const results = await Promise.all(want.map(loadPageFont));
    /* Adjacent pages warm in the background; their failure is harmless. */
    if (warm.length) Promise.all(warm.map(loadPageFont)).catch(() => {});
    return results.every(Boolean);
}

/* ------------------------------------------------------------------ */
/* Optional "download all pages" pack (off by default, ~90 MB)         */
/* ------------------------------------------------------------------ */

/* Page numbers whose font is already usable (loaded or in the cache). */
export async function cachedQcfPages() {
    const have = new Set([1, 2]);
    try {
        if (typeof caches !== 'undefined') {
            const cache = await caches.open(QCF_CACHE_NAME);
            const keys = await cache.keys();
            for (const k of keys) {
                const m = /\/p(\d+)\.woff2$/.exec(k.url);
                if (m) have.add(Number(m[1]));
            }
        }
    } catch (_) { /* no Cache Storage */ }
    return have;
}

/* Downloads every missing page font (4 at a time) into the cache. Calls
 * onProgress(done, total); stops when isCancelled() is true or the network
 * fails twice in a row. Returns { done, total, cancelled, failed }. */
export async function downloadAllQcfFonts(onProgress, isCancelled) {
    const have = await cachedQcfPages();
    const todo = [];
    for (let p = 1; p <= TOTAL_MUSHAF_PAGES; p++) if (!have.has(p)) todo.push(p);
    const total = TOTAL_MUSHAF_PAGES;
    let done = total - todo.length, failed = 0, strikes = 0, i = 0, cancelled = false;
    const worker = async () => {
        while (i < todo.length) {
            if (isCancelled && isCancelled()) { cancelled = true; return; }
            if (strikes >= 2) return;
            const page = todo[i++];
            let ok = false;
            try {
                if (typeof caches !== 'undefined') {
                    const cache = await caches.open(QCF_CACHE_NAME);
                    const url = QCF_FONT_URL(page);
                    if (!(await cache.match(url))) {
                        const res = await fetch(url, { mode: 'cors' });
                        if (res.ok) { await cache.put(url, res); ok = true; }
                    } else ok = true;
                }
            } catch (_) { ok = false; }
            if (ok) { done++; strikes = 0; } else { failed++; strikes++; }
            if (onProgress) onProgress(done, total);
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return { done, total, cancelled, failed };
}
