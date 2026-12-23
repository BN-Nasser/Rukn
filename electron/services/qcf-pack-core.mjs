/* QCF V2 pack — pure logic (no Electron, no fs, no network).
 *
 * Licence path (Quran Foundation Developer Terms, updated 2026-11-20,
 * https://api-docs.quran.com/legal/developer-terms/ §3.1): font files
 * from the documented QF CDN may be cached/bundled inside the app when
 * the developer holds an active Developer Console account and credits
 * Quran Foundation in a reasonably accessible place. Rukn is a public
 * repo, and §2.2 treats QF content/raw data in a public repo as
 * redistribution — so NO QCF font or code_v2 data is ever committed or
 * shipped in the installer. The user downloads the pack on first run
 * (Settings «مصحف QCF») from the documented CDN into userData only,
 * and can delete it at any time. Without the pack the reader falls
 * back to the bundled DigitalKhatt Madina (OFL-1.1) rendering.
 *
 * The code_v2 word data itself comes from the Content APIs / Content
 * Sync (mushafs:1), which need Developer Console credentials. A
 * backend client_secret must never ship in a desktop app or repo, so
 * until a credential-safe sync path exists the data file is simply
 * absent and the UI says so plainly (see qcfRenderMode in the
 * renderer). This module only validates data that a future sync
 * writes into userData/qcf-v2/data/code_v2.json. */

export const QCF_PAGE_COUNT = 604;
export const QCF_FONT_CDN = 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2';
export const QCF_SURAH_NAMES_URL =
    'https://verses.quran.foundation/fonts/quran/surah-names/v1/sura_names.woff2';
export const QCF_CREDIT = 'Quran Foundation';
export const QCF_TERMS_URL = 'https://api-docs.quran.com/legal/developer-terms/';
export const QCF_DEV_CONSOLE_URL = 'https://dev-console.quran.foundation';

/* One font file per Madani page (p1..p604) + the surah-names font. */
export function qcfFontFiles() {
    const files = [];
    for (let p = 1; p <= QCF_PAGE_COUNT; p++) {
        files.push({ name: `p${p}.woff2`, page: p, url: `${QCF_FONT_CDN}/p${p}.woff2` });
    }
    files.push({ name: 'sura_names.woff2', page: null, url: QCF_SURAH_NAMES_URL });
    return files;
}

export const QCF_TOTAL_FILES = QCF_PAGE_COUNT + 1;

/* Strict whitelist for serving pack fonts over rukn://qcf-fonts/… —
 * anything else (traversal, other extensions) is refused. */
const FONT_NAME_RE = /^(?:p([1-9]\d{0,2})|sura_names)\.woff2$/;
export function isQcfFontName(name) {
    const m = FONT_NAME_RE.exec(String(name || ''));
    if (!m) return false;
    return m[1] === undefined || (Number(m[1]) >= 1 && Number(m[1]) <= QCF_PAGE_COUNT);
}

/* woff2 magic "wOF2" + a sane floor: a truncated/HTML error page must
 * never count as a downloaded font. Real QCF page fonts are tens of KB. */
export const QCF_MIN_FONT_BYTES = 1024;
export function isWoff2(buffer) {
    return Boolean(buffer) && buffer.length >= QCF_MIN_FONT_BYTES
        && buffer[0] === 0x77 && buffer[1] === 0x4f
        && buffer[2] === 0x46 && buffer[3] === 0x32; // w O F 2
}

/**
 * Pack status from a directory listing: entries = [{name, size, valid}]
 * (valid = woff2 magic checked by the caller). Only whitelisted names
 * count; partial (.part) files never do.
 */
export function packStatusFromEntries(entries, { downloading = false } = {}) {
    const byName = new Map();
    for (const e of entries || []) {
        if (e && isQcfFontName(e.name)) byName.set(e.name, e);
    }
    let present = 0;
    let bytes = 0;
    const missing = [];
    for (const f of qcfFontFiles()) {
        const e = byName.get(f.name);
        if (e && e.valid && e.size >= QCF_MIN_FONT_BYTES) {
            present++;
            bytes += e.size;
        } else {
            missing.push(f.name);
        }
    }
    return {
        totalFiles: QCF_TOTAL_FILES,
        presentFiles: present,
        missingFiles: missing.length,
        bytes,
        complete: present === QCF_TOTAL_FILES,
        downloading: Boolean(downloading),
    };
}

/* ---------------- code_v2 word data (future Content Sync) ----------------
 * Stored shape (userData only, never the repo):
 *   { version: 1, mushaf: 1, syncedAt, source,
 *     pages: { "3": { words: [ { verse_key, position, code_v2,
 *                                line_v2|line_number, v2_page,
 *                                char_type_name } ] } } }
 * The raw Content API shape { verses: [{ verse_key, words: [...] }] }
 * is also accepted per page so a sync writer can store it verbatim.
 * Validation is strict: every word must carry a non-empty code_v2, a
 * verse_key "surah:ayah", and a line number; a single bad word
 * invalidates the page (the reader then falls back to DigitalKhatt
 * for that page instead of rendering wrong glyphs). */

const VERSE_KEY_RE = /^(\d{1,3}):(\d{1,3})$/;

export function parseVerseKey(key) {
    const m = VERSE_KEY_RE.exec(String(key || ''));
    if (!m) return null;
    const surah = Number(m[1]);
    const ayah = Number(m[2]);
    if (surah < 1 || surah > 114 || ayah < 1) return null;
    return { surah, ayah };
}

function normalizeWord(word, fallbackVerseKey) {
    if (!word || typeof word !== 'object') return null;
    const verseKey = word.verse_key || fallbackVerseKey;
    if (!parseVerseKey(verseKey)) return null;
    const code = typeof word.code_v2 === 'string' ? word.code_v2 : '';
    if (!code) return null;
    /* V2 layout line: line_v2 when present, else line_number. */
    const line = Number(word.line_v2 ?? word.line_number);
    if (!Number.isInteger(line) || line < 1 || line > 30) return null;
    const v2Page = Number(word.v2_page ?? word.page_number);
    return {
        verse_key: verseKey,
        position: Number.isInteger(Number(word.position)) ? Number(word.position) : null,
        code_v2: code,
        line_number: line,
        v2_page: Number.isInteger(v2Page) && v2Page >= 1 && v2Page <= QCF_PAGE_COUNT
            ? v2Page : null,
        char_type_name: typeof word.char_type_name === 'string' ? word.char_type_name : 'word',
    };
}

/**
 * Normalise one page of code_v2 data to a flat word list in reading
 * order, or null when the data is missing/invalid. Accepts
 * { words: [...] }, { verses: [{ verse_key, words }] }, or a bare
 * words array. Words keep API order (position order within a verse);
 * grouping by line happens in the renderer.
 */
export function normalizeCodeV2Page(pageData) {
    let raw = null;
    if (Array.isArray(pageData)) raw = pageData.map((w) => [w, null]);
    else if (pageData && Array.isArray(pageData.words)) {
        raw = pageData.words.map((w) => [w, null]);
    } else if (pageData && Array.isArray(pageData.verses)) {
        raw = [];
        for (const verse of pageData.verses) {
            if (!verse || !Array.isArray(verse.words)) return null;
            for (const w of verse.words) raw.push([w, verse.verse_key]);
        }
    }
    if (!raw || raw.length === 0) return null;
    const words = [];
    for (const [w, vk] of raw) {
        const n = normalizeWord(w, vk);
        if (!n) return null;
        words.push(n);
    }
    return words;
}

/**
 * Optional per-page line layout meta (Content Sync mushafs:1 gives
 * line types; the QUL 15-line layout has the same shape):
 *   lines: [{ line, type: 'ayah'|'surah_name'|'basmallah',
 *             centered: bool, surah: number|null }]
 * Returns a validated copy, or null when absent/invalid — words
 * still render (grouped by line_number) without it.
 */
export function normalizeCodeV2Lines(pageData) {
    const raw = pageData && Array.isArray(pageData.lines) ? pageData.lines : null;
    if (!raw || raw.length === 0 || raw.length > 30) return null;
    const out = [];
    for (const l of raw) {
        if (!l || typeof l !== 'object') return null;
        const line = Number(l.line ?? l.line_number);
        const type = typeof l.type === 'string' ? l.type : (l.line_type || 'ayah');
        if (!Number.isInteger(line) || line < 1 || line > 30) return null;
        if (!['ayah', 'surah_name', 'basmallah'].includes(type)) return null;
        const surah = Number(l.surah ?? l.surah_number);
        out.push({
            line, type,
            centered: Boolean(l.centered ?? l.is_centered),
            surah: Number.isInteger(surah) && surah >= 1 && surah <= 114 ? surah : null,
        });
    }
    return out.sort((a, b) => a.line - b.line);
}

/** Page numbers with valid code_v2 data in a stored data document. */
export function codeV2PagesPresent(doc) {
    const pages = doc && typeof doc === 'object' && doc.pages && typeof doc.pages === 'object'
        ? doc.pages : {};
    const present = [];
    for (let p = 1; p <= QCF_PAGE_COUNT; p++) {
        if (normalizeCodeV2Page(pages[String(p)])) present.push(p);
    }
    return present;
}
