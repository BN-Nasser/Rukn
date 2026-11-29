/* Rukn 1.1.8 — shared reader state (position, highlights, TOC).
 * Pure helpers, no imports, testable in plain node. Used by the Books
 * PDF reader now; the Seer text reader rework uses the same store and
 * the same shapes — do not duplicate this logic per page.
 *
 * Store shape (one JSON file in user data, written by the main process):
 *   { [docId]: {
 *       page: number,            // last page/section the reader was on
 *       bookmarkPage: number|null,// explicit «احفظ موضعي» bookmark
 *       updatedAt: ms,
 *       highlights: [{ id, page, text, rects: [{x,y,w,h}] }],
 *   } }
 * - docId: 'book:<id>' for built-in books, 'book:custom:<id>' for user
 *   books, 'seer:<id>' for biographies (rework).
 * - Highlight rects are normalized 0..1 relative to the page/text
 *   container, so they survive zoom and window resizing.
 * - A manual TOC entry (from the add-book / add-biography form):
 *   { title, page } — page = PDF page number, or section index for text. */

export const MAX_HIGHLIGHTS_PER_DOC = 500;
export const MAX_HIGHLIGHT_TEXT_LEN = 500;

export function newHighlightId() {
    try {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) return 'h-' + crypto.randomUUID();
    } catch (_) { /* fall through */ }
    return 'h-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36);
}

function clamp01(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.min(1, Math.max(0, v));
}

function cleanRect(r) {
    if (!r || typeof r !== 'object') return null;
    const x = clamp01(r.x), y = clamp01(r.y), w = clamp01(r.w), h = clamp01(r.h);
    if (w <= 0 || h <= 0) return null;
    return { x, y, w, h };
}

/** Validate/normalize one highlight. Returns null when invalid. */
export function normalizeHighlight(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const page = Math.floor(Number(raw.page));
    if (!Number.isFinite(page) || page < 1) return null;
    const text = String(raw.text == null ? '' : raw.text).trim().slice(0, MAX_HIGHLIGHT_TEXT_LEN);
    if (!text) return null;
    const rects = (Array.isArray(raw.rects) ? raw.rects : []).map(cleanRect).filter(Boolean);
    if (!rects.length) return null;
    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : newHighlightId(),
        page,
        text,
        rects,
        createdAt: Number(raw.createdAt) || Date.now(),
    };
}

/** Normalize one reader-state entry (or return the empty default). */
export function normalizeReaderEntry(raw) {
    const base = { page: 1, bookmarkPage: null, updatedAt: 0, highlights: [] };
    if (!raw || typeof raw !== 'object') return base;
    const page = Math.floor(Number(raw.page));
    const bookmarkPage = raw.bookmarkPage == null ? null : Math.floor(Number(raw.bookmarkPage));
    const highlights = (Array.isArray(raw.highlights) ? raw.highlights : [])
        .map(normalizeHighlight)
        .filter(Boolean)
        .slice(0, MAX_HIGHLIGHTS_PER_DOC);
    return {
        page: Number.isFinite(page) && page >= 1 ? page : 1,
        bookmarkPage: Number.isFinite(bookmarkPage) && bookmarkPage >= 1 ? bookmarkPage : null,
        updatedAt: Number(raw.updatedAt) || 0,
        highlights,
    };
}

export function emptyReaderStore() { return {}; }

export function getReaderEntry(store, docId) {
    const s = store && typeof store === 'object' ? store : {};
    return normalizeReaderEntry(s[String(docId)]);
}

/** Set the last-read page (write-through: caller persists immediately). */
export function setReaderPage(store, docId, page, now = Date.now()) {
    const next = { ...(store || {}) };
    const entry = getReaderEntry(next, docId);
    const p = Math.floor(Number(page));
    next[String(docId)] = { ...entry, page: Number.isFinite(p) && p >= 1 ? p : 1, updatedAt: now };
    return next;
}

/** Explicit «احفظ موضعي» bookmark at the current page. */
export function setReaderBookmark(store, docId, page, now = Date.now()) {
    const next = { ...(store || {}) };
    const entry = getReaderEntry(next, docId);
    const p = Math.floor(Number(page));
    next[String(docId)] = { ...entry, bookmarkPage: Number.isFinite(p) && p >= 1 ? p : entry.page, updatedAt: now };
    return next;
}

export function addHighlight(store, docId, raw, now = Date.now()) {
    const h = normalizeHighlight(raw);
    if (!h) throw new Error('invalid highlight');
    const next = { ...(store || {}) };
    const entry = getReaderEntry(next, docId);
    if (entry.highlights.length >= MAX_HIGHLIGHTS_PER_DOC) throw new Error('too many highlights');
    next[String(docId)] = { ...entry, highlights: [...entry.highlights, h], updatedAt: now };
    return { store: next, highlight: h };
}

export function removeHighlight(store, docId, highlightId) {
    const next = { ...(store || {}) };
    const entry = getReaderEntry(next, docId);
    const before = entry.highlights.length;
    const highlights = entry.highlights.filter((h) => h.id !== String(highlightId));
    if (highlights.length === before) return { store: next, removed: false };
    next[String(docId)] = { ...entry, highlights, updatedAt: Date.now() };
    return { store: next, removed: true };
}

export function highlightsForPage(store, docId, page) {
    return getReaderEntry(store, docId).highlights.filter((h) => h.page === Number(page));
}

/** Merge manual TOC entries with a PDF outline. Manual entries come first
 * (they are the author's own table of contents); both are { title, page }.
 * Duplicates (same title+page) are dropped. Sorted by page. */
export function mergeToc(manualEntries, outlineEntries) {
    const seen = new Set();
    const out = [];
    const push = (e, source) => {
        if (!e || typeof e !== 'object') return;
        const title = String(e.title == null ? '' : e.title).trim();
        const page = Math.floor(Number(e.page));
        if (!title || !Number.isFinite(page) || page < 1) return;
        const key = title + '@' + page;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ title, page, source });
    };
    (Array.isArray(manualEntries) ? manualEntries : []).forEach((e) => push(e, 'manual'));
    (Array.isArray(outlineEntries) ? outlineEntries : []).forEach((e) => push(e, 'outline'));
    out.sort((a, b) => a.page - b.page);
    return out;
}

/** Where should the reader open? The bookmark wins over the last page. */
export function resumePage(store, docId) {
    const entry = getReaderEntry(store, docId);
    return entry.bookmarkPage || entry.page;
}

/** True when there is a saved position worth offering «متابعة». */
export function hasSavedPosition(store, docId) {
    const entry = getReaderEntry(store, docId);
    return entry.page > 1 || entry.bookmarkPage != null;
}
