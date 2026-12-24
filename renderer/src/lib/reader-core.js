/* Premium book/article reader — pure logic (no React/DOM).
 * Parses raw TXT/EPUB/article text into headed blocks, chapters and
 * pages; owns reading prefs, resume position, bookmarks, highlights,
 * pen annotations (strokes per page) and side notes. Storage is
 * injectable for tests; defaults to localStorage. Annotations/notes
 * stay LOCAL (never in light sync) — they can be large. */

export const READER_THEMES = ['emerald', 'sepia', 'paper', 'midnight'];
export const DEFAULT_PREFS = Object.freeze({
    theme: 'emerald', fontSize: 21, lineHeight: 2.05, width: 820, margin: 64, mode: 'page',
});

const HEADING_RE = /^(#{1,3}\s+.+|(المقدمة|التمهيد|الخاتمة|الفصل|الباب|المبحث|المطلب|القسم|الجزء|الكتاب|الدرس|المحاضرة|السيرة|المولد|الهجرة|الغزوة|الوفاة)(?:\s|:|$).{0,70}|[٠-٩0-9]{1,3}\s*[-–.)]\s*.{2,60})$/;

export function isHeadingLine(line) {
    const s = String(line || '').trim();
    if (!s || s.length > 90) return false;
    if (/[.!؟؛،]$/.test(s) && s.split(/\s+/).length > 7) return false;
    return HEADING_RE.test(s);
}

/* Split one long paragraph into pieces of at most `max` chars WITHOUT
 * altering the text: cuts land on existing spaces only (preferring a
 * sentence end, then a clause mark ،؛:), so joining the pieces with a
 * single space reproduces the paragraph exactly. Classical seerah /
 * history texts are single walls of thousands of chars with almost no
 * sentence punctuation — a wall bigger than one page used to be placed
 * alone on a page and clipped by the sheet's overflow:hidden. */
export function splitLongText(text, max = 850) {
    const s = String(text || '').trim();
    if (s.length <= max) return s ? [s] : [];
    const out = [];
    let rest = s;
    while (rest.length > max) {
        const window = rest.slice(0, max + 1);
        let cut = -1;
        for (const re of [/[.!؟…]\s/g, /[،؛:]\s/g]) {
            let m; let last = -1;
            while ((m = re.exec(window))) last = m.index + 1;
            if (last > max * 0.45) { cut = last; break; }
        }
        if (cut < 0) cut = window.lastIndexOf(' ');
        if (cut <= 0) cut = max; /* one giant word: hard cut, still lossless */
        out.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
    return out.filter(Boolean);
}

/* Split raw text into blocks: {id,type:'h'|'p',text}. Long paragraphs
 * are split on sentence ends so pages never hold one giant wall. */
export function parseBlocks(raw) {
    const text = String(raw || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
    const chunks = text.split(/\n\s*\n+/).map((c) => c.trim()).filter(Boolean);
    const blocks = [];
    let n = 0;
    const push = (type, t) => { if (t.trim()) blocks.push({ id: `b${n++}`, type, text: t.trim() }); };
    for (const chunk of chunks) {
        const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
        /* A chunk whose first line is a heading + body on later lines. */
        if (lines.length > 1 && isHeadingLine(lines[0])) {
            push('h', lines[0].replace(/^#{1,3}\s+/, ''));
            lines.slice(1).forEach((l) => push('p', l));
            continue;
        }
        if (lines.length === 1 && isHeadingLine(lines[0])) {
            push('h', lines[0].replace(/^#{1,3}\s+/, ''));
            continue;
        }
        const joined = lines.join(' ');
        for (const piece of splitLongText(joined, 850)) push('p', piece);
    }
    if (!blocks.length) push('p', 'مفيش نص قابل للقراءة في الملف ده.');
    return blocks;
}

export function buildChapters(blocks) {
    const chapters = [];
    blocks.forEach((b, i) => {
        if (b.type === 'h') chapters.push({ title: b.text, blockIndex: i });
    });
    if (!chapters.length || chapters[0].blockIndex > 0) {
        chapters.unshift({ title: 'البداية', blockIndex: 0 });
    }
    return chapters;
}

/* Re-split paragraph blocks so none is bigger than one page's budget
 * (small stage / large font => small budget). The first page also
 * carries the title block, so early blocks are fitted to the smaller
 * first-page budget cumulatively. Headings pass through (charged
 * against the first page). Text is preserved exactly. */
export function fitBlocks(blocks, maxChars, firstMaxChars = maxChars) {
    const max = Math.max(240, Math.floor(maxChars) || 850);
    let firstLeft = Math.max(240, Math.floor(firstMaxChars) || max);
    const out = [];
    for (const b of blocks) {
        if (b.type === 'h') { out.push(b); firstLeft -= blockCost(b); continue; }
        let rest = b.text;
        let k = 0;
        while (rest.length > 0) {
            const cap = firstLeft > 240 ? Math.min(max, firstLeft - 40) : max;
            if (rest.length <= cap) {
                out.push(k ? { id: `${b.id}.${k}`, type: 'p', text: rest } : b);
                firstLeft -= rest.length + 40;
                break;
            }
            const [piece] = splitLongText(rest, Math.max(200, cap));
            out.push({ id: `${b.id}.${k++}`, type: 'p', text: piece });
            firstLeft -= piece.length + 40;
            rest = rest.slice(piece.length).trim();
        }
    }
    return out;
}

/* Vertical cost of a block in "chars": a paragraph adds its bottom
 * margin (~half a line); a heading is 1.28em with margins + rule, so
 * it costs far more than its short text suggests. */
export const blockCost = (b) => (b.type === 'h' ? Math.max(190, b.text.length + 150) : b.text.length + 40);

/* Paginate by character budget; a heading starts a fresh page when
 * the current page already has real content (chapter feel). With
 * fitBlocks applied first, no page ever exceeds its budget, so the
 * full page is always visible — nothing is clipped. */
export function paginate(blocks, budget = 2400, firstBudget = budget) {
    const pages = [];
    let page = []; let size = 0;
    const flush = () => { if (page.length) { pages.push(page); page = []; size = 0; } };
    const cap = () => (pages.length === 0 ? firstBudget : budget);
    blocks.forEach((b, i) => {
        const len = blockCost(b);
        if (b.type === 'h' && size > cap() * 0.35) flush();
        if (size + len > cap() && page.length) flush();
        page.push(i); size += len;
    });
    flush();
    return pages.length ? pages : [[0]];
}

export function pageOfBlock(pages, blockIndex) {
    const at = pages.findIndex((p) => p.includes(blockIndex));
    return at < 0 ? 0 : at;
}

export function searchBlocks(blocks, query, limit = 40) {
    const q = String(query || '').trim();
    if (q.length < 2) return [];
    const out = [];
    blocks.forEach((b, i) => {
        const at = b.text.indexOf(q);
        if (at >= 0 && out.length < limit) {
            out.push({
                blockIndex: i,
                snippet: b.text.slice(Math.max(0, at - 45), at + q.length + 65),
            });
        }
    });
    return out;
}

export const wordCount = (blocks) =>
    blocks.reduce((sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length, 0);
export const readingMinutes = (blocks) => Math.max(1, Math.round(wordCount(blocks) / 160));

export function sanitizePrefs(p) {
    const d = DEFAULT_PREFS; const v = p && typeof p === 'object' ? p : {};
    const num = (x, lo, hi, fb) => (Number.isFinite(+x) ? Math.min(hi, Math.max(lo, +x)) : fb);
    return {
        theme: READER_THEMES.includes(v.theme) ? v.theme : d.theme,
        fontSize: num(v.fontSize, 16, 30, d.fontSize),
        lineHeight: num(v.lineHeight, 1.6, 2.6, d.lineHeight),
        width: num(v.width, 620, 1040, d.width),
        margin: num(v.margin, 24, 110, d.margin),
        mode: v.mode === 'scroll' ? 'scroll' : 'page',
    };
}

const cleanStroke = (s) => {
    if (!s || !Array.isArray(s.points)) return null;
    const points = s.points
        .filter((p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite))
        .map((p) => [Math.min(1, Math.max(0, p[0])), Math.min(1, Math.max(0, p[1]))])
        .slice(0, 600);
    if (points.length < 2) return null;
    return {
        id: String(s.id || `s${Date.now()}`),
        color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#e7c46a',
        width: Math.min(10, Math.max(1, +s.width || 3)),
        points,
    };
};

export function sanitizeReaderState(s) {
    const v = s && typeof s === 'object' ? s : {};
    const notes = Array.isArray(v.notes) ? v.notes.filter((x) => x && x.text)
        .map((x) => ({
            id: String(x.id || `n${Date.now()}`),
            page: Math.max(0, Math.floor(+x.page) || 0),
            text: String(x.text).slice(0, 4000),
            at: +x.at || Date.now(),
        })).slice(0, 300) : [];
    const strokes = {};
    if (v.strokes && typeof v.strokes === 'object') {
        for (const [page, list] of Object.entries(v.strokes)) {
            const clean = (Array.isArray(list) ? list : []).map(cleanStroke).filter(Boolean).slice(0, 200);
            if (clean.length) strokes[String(Math.max(0, Math.floor(+page) || 0))] = clean;
        }
    }
    return {
        page: Math.max(0, Math.floor(+v.page) || 0),
        scrollRatio: Math.min(1, Math.max(0, +v.scrollRatio || 0)),
        bookmarks: [...new Set((Array.isArray(v.bookmarks) ? v.bookmarks : [])
            .map((x) => Math.max(0, Math.floor(+x) || 0)))].sort((a, b) => a - b),
        highlights: (Array.isArray(v.highlights) ? v.highlights : [])
            .filter((x) => x && x.text)
            .map((x) => ({ id: String(x.id || `h${Date.now()}`), page: Math.max(0, Math.floor(+x.page) || 0), text: String(x.text).slice(0, 500), color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#e7c46a' }))
            .slice(0, 300),
        notes, strokes,
        updatedAt: +v.updatedAt || 0,
    };
}

const storeOf = (storage) => {
    if (storage) return storage;
    try { return globalThis.localStorage || null; } catch (_) { return null; }
};
const readJson = (storage, key, fb) => {
    const st = storeOf(storage); if (!st) return fb;
    try { const v = st.getItem(key); return v ? JSON.parse(v) : fb; } catch (_) { return fb; }
};
const writeJson = (storage, key, value) => {
    const st = storeOf(storage); if (!st) return false;
    try { st.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
};

export const PREFS_KEY = 'rukn-reader-prefs-v1';
export const stateKey = (id) => `rukn-reader-state-v1:${id}`;
export const loadPrefs = (storage) => sanitizePrefs(readJson(storage, PREFS_KEY, null));
export const savePrefs = (prefs, storage) => writeJson(storage, PREFS_KEY, sanitizePrefs(prefs));
export const loadReaderState = (id, storage) => sanitizeReaderState(readJson(storage, stateKey(id), null));
export const saveReaderState = (id, state, storage) =>
    writeJson(storage, stateKey(id), { ...sanitizeReaderState(state), updatedAt: Date.now() });

export const toggleBookmark = (state, page) => {
    const s = sanitizeReaderState(state);
    s.bookmarks = s.bookmarks.includes(page)
        ? s.bookmarks.filter((p) => p !== page)
        : [...s.bookmarks, page].sort((a, b) => a - b);
    return s;
};
export const addNote = (state, page, text) => {
    const s = sanitizeReaderState(state);
    if (String(text || '').trim()) {
        s.notes = [{ id: `n${Date.now()}`, page, text: String(text).trim(), at: Date.now() }, ...s.notes];
    }
    return sanitizeReaderState(s);
};
export const addStroke = (state, page, stroke) => {
    const s = sanitizeReaderState(state);
    const clean = cleanStroke(stroke);
    if (clean) s.strokes[page] = [...(s.strokes[page] || []), clean];
    return s;
};
export const undoStroke = (state, page) => {
    const s = sanitizeReaderState(state);
    if (s.strokes[page]?.length) {
        s.strokes[page] = s.strokes[page].slice(0, -1);
        if (!s.strokes[page].length) delete s.strokes[page];
    }
    return s;
};
export const clearPageStrokes = (state, page) => {
    const s = sanitizeReaderState(state);
    delete s.strokes[page];
    return s;
};

/* ---- navigation mode: left/right page turn vs vertical scroll ---- */
export const READER_MODES = ['page', 'scroll'];

/* Character budget for ONE fully-visible page at the current viewport:
 * page mode must never cut content, so paginate from the real stage
 * size (lines that fit x chars per line), with a safety factor for
 * headings, paragraph gaps and the title page. */
export function pageBudget({ stageW = 0, stageH = 0, fontSize = 21, lineHeight = 2.05, width = 820, margin = 64, charWidth = 0 } = {}) {
    if (!stageW || !stageH) return Math.round(30000 / fontSize);
    const sheetW = Math.min(width, Math.max(320, stageW - 56));
    const innerW = Math.max(240, sheetW - margin * 2);
    const innerH = Math.max(240, stageH - 44 /* scroll padding */ - 116 /* sheet padding */);
    const lines = Math.max(6, Math.floor(innerH / (fontSize * lineHeight)));
    const charsPerLine = Math.max(24, Math.floor(innerW / (charWidth > 0 ? charWidth : fontSize * 0.42)));
    return Math.max(500, Math.floor(lines * charsPerLine * 0.88));
}

export const scrollRatioForPage = (page, total) =>
    (total > 1 ? Math.min(1, Math.max(0, page / (total - 1))) : 0);
export const pageFromScrollRatio = (ratio, total) =>
    (total > 1 ? Math.min(total - 1, Math.max(0, Math.round(ratio * (total - 1)))) : 0);

/* PDF open-parameters per mode: page = whole page fitted (Fit),
 * scroll = fit-width continuous vertical scroll (FitH). A numeric
 * zoom chosen by the user overrides the fit in either mode. */
export function pdfFragment(mode, page, zoom) {
    const p = Math.max(1, Math.floor(+page) || 1);
    const fit = mode === 'scroll' ? 'FitH' : 'Fit';
    const z = Number.isFinite(+zoom) && +zoom > 0 ? `&zoom=${Math.round(+zoom)}` : `&view=${fit}`;
    return `#page=${p}${z}`;
}
