/* Rukn 1.1.18 — PDF reader (Edge-style) pure helpers.
 * No imports, no DOM — testable in plain node. Used by PdfReader.jsx.
 *
 * - Zoom: Edge-like percentage steps, clamped 25–400% (100% = actual
 *   size at 96 CSS dpi, i.e. a PDF point renders at 96/72 CSS px).
 * - Fit: 'width' (page width fills the container) or 'page' (whole
 *   page visible, like Edge's fullscreen screenshots).
 * - Rotation: 0/90/180/270 — rotating swaps the page dimensions.
 * - Search: Arabic-diacritic-insensitive matching (tashkeel + tatweel
 *   are ignored, so «القرآن» finds «القران» and vice versa), with
 *   results mapped back to the ORIGINAL text offsets.
 * - Draw pen: strokes are normalized 0..1 polylines, so they survive
 *   zoom, rotation and window resizing. */

/* 100% = actual size: 1 PDF point = 1/72 inch = 96/72 CSS px. */
export const PDF_POINT_PX = 96 / 72;
export const MIN_ZOOM_PCT = 25;
export const MAX_ZOOM_PCT = 400;

export const ZOOM_STEPS = [25, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400];

export function clampZoomPct(pct) {
    const p = Math.round(Number(pct));
    if (!Number.isFinite(p)) return 100;
    return Math.min(MAX_ZOOM_PCT, Math.max(MIN_ZOOM_PCT, p));
}

/** Next Edge-style zoom step. dir: +1 zoom in, -1 zoom out. */
export function nextZoomPct(current, dir) {
    const c = clampZoomPct(current);
    if (dir > 0) {
        for (const s of ZOOM_STEPS) if (s > c) return s;
        return MAX_ZOOM_PCT;
    }
    for (let i = ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
        if (ZOOM_STEPS[i] < c) return ZOOM_STEPS[i];
    }
    return MIN_ZOOM_PCT;
}

/** Normalize a rotation to 0 / 90 / 180 / 270. */
export function rotateDeg(deg) {
    const d = Math.round(Number(deg));
    if (!Number.isFinite(d)) return 0;
    return ((d % 360) + 360) % 360;
}

/** Page dimensions after rotation (90°/270° swap width and height). */
export function rotatedDims(pageW, pageH, rotation) {
    const r = rotateDeg(rotation);
    return (r === 90 || r === 270) ? { w: pageH, h: pageW } : { w: pageW, h: pageH };
}

/**
 * Scale (CSS px per PDF point) that fits the page in the container.
 * mode: 'width' → fill the width; 'page' → whole page visible.
 * containerW/H are the usable CSS px of the scroll area.
 */
export function fitScale({ pageW, pageH, containerW, containerH, mode = 'width', rotation = 0 }) {
    const { w, h } = rotatedDims(pageW, pageH, rotation);
    const cw = Math.max(1, Number(containerW) || 1);
    const ch = Math.max(1, Number(containerH) || 1);
    if (mode === 'page') return Math.min(cw / w, ch / h);
    return cw / w;
}

/** Effective render scale from a fit scale and a zoom percentage. */
export function zoomedScale(fit, zoomPct) {
    return fit * (clampZoomPct(zoomPct) / 100);
}

/* ---- 1.1.19 — flip modes + scanned-page zoom ceiling ---- */

/** Flip modes: continuous scroll, or one page at a time (arrows). */
export const FLIP_MODES = ['scroll', 'single'];

export function normalizeFlipMode(v) {
    return v === 'single' ? 'single' : 'scroll';
}

/** localStorage key for the reader's flip mode (global, all books). */
export function flipModeStorageKey() {
    return 'rukn:pdf-flip-mode';
}

/**
 * Highest useful zoom (%) for a scanned (image) page: the zoom at which
 * the rendered canvas pixels equal the scan's own pixels. Past it the
 * browser only upscales the scan — bigger, not sharper — so zoom-in
 * stops here. imgW: the scan's width in px; displayedWpt: the image's
 * width on the page in PDF points; dpr: the render pixel-ratio used.
 * Returns null when the inputs are unusable (no cap).
 */
export function scanZoomCapPct({ imgW, displayedWpt, dpr = 1 }) {
    const w = Number(imgW);
    const d = Number(displayedWpt);
    const r = Number(dpr) || 1;
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(d) || d <= 0 || !(r > 0)) return null;
    const pct = (w / (d * PDF_POINT_PX * r)) * 100;
    if (!Number.isFinite(pct)) return null;
    return clampZoomPct(Math.floor(pct));
}

/** Zoom percentage (Edge-style, 100% = actual size) for a render scale. */
export function scaleToZoomPct(scale) {
    return clampZoomPct((Number(scale) / PDF_POINT_PX) * 100);
}

/* ---- search ---- */

const AR_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

/** Strip Arabic diacritics + tatweel and lower-case Latin, for search. */
export function normalizeSearchText(s) {
    return String(s == null ? '' : s)
        .replace(AR_DIACRITICS, '')
        .replace(/\u0622/g, '\u0627') /* آ → ا */
        .replace(/\u0623/g, '\u0627') /* أ → ا */
        .replace(/\u0625/g, '\u0627') /* إ → ا */
        .replace(/\u0649/g, '\u064A') /* ى → ي */
        .replace(/\u0629/g, '\u0647') /* ة → ه */
        .toLowerCase();
}

/**
 * Find all occurrences of query in text, ignoring Arabic diacritics.
 * Returns [{ index, length }] in ORIGINAL text coordinates.
 */
export function findMatchesInText(text, query) {
    const src = String(text == null ? '' : text);
    const q = normalizeSearchText(query);
    if (!q || !src) return [];
    /* Map each normalized char back to its original index. */
    const map = [];
    let norm = '';
    for (let i = 0; i < src.length; i += 1) {
        const ch = src[i];
        const code = ch.charCodeAt(0);
        /* Skip Arabic diacritics + tatweel (they vanish in the search). */
        if ((code >= 0x064B && code <= 0x0652) || code === 0x0670 || code === 0x0640) continue;
        const n = normalizeSearchText(ch);
        if (!n) continue;
        for (let k = 0; k < n.length; k += 1) { norm += n[k]; map.push(i); }
    }
    const out = [];
    let from = 0;
    for (;;) {
        const at = norm.indexOf(q, from);
        if (at < 0) break;
        const startOrig = map[at];
        const endOrig = map[at + q.length - 1];
        out.push({ index: startOrig, length: endOrig - startOrig + 1 });
        from = at + 1;
        if (out.length >= 500) break;
    }
    return out;
}

/**
 * Join pdf.js text items into one string, keeping each item's start
 * offset so a match can be mapped back to its text-layer span.
 * items: [{ str }] → { text, starts: [offset per item] }.
 */
export function buildPageText(items) {
    const starts = [];
    let text = '';
    for (const it of Array.isArray(items) ? items : []) {
        starts.push(text.length);
        text += String(it && it.str != null ? it.str : '');
    }
    return { text, starts };
}

/** Cycle through matches: dir +1 next, -1 previous; -1 when no matches. */
export function nextMatchIndex(count, current, dir) {
    const n = Math.floor(Number(count));
    if (!Number.isFinite(n) || n <= 0) return -1;
    const c = Math.floor(Number(current));
    if (dir > 0) return Number.isFinite(c) && c >= 0 ? (c + 1) % n : 0;
    return Number.isFinite(c) && c >= 0 ? (c - 1 + n) % n : n - 1;
}

/* ---- draw pen ---- */

export const DRAW_COLORS = ['#c9a227', '#d23b3b', '#2563eb', '#15803d'];

export function clamp01(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.min(1, Math.max(0, v));
}

/**
 * Normalize a freehand stroke: [{x, y}] in 0..1 page coordinates.
 * Returns null when the stroke is too short to draw.
 */
export function normalizeStroke(points) {
    if (!Array.isArray(points)) return null;
    const pts = points
        .map((p) => (p && typeof p === 'object' ? { x: clamp01(p.x), y: clamp01(p.y) } : null))
        .filter(Boolean);
    if (pts.length < 2) return null;
    return pts;
}

/** localStorage key for one book's freehand drawings. */
export function drawStorageKey(docId) {
    return 'rukn:pdf-draw:' + String(docId);
}

/** Distance (0..1 page units) from point p to segment a–b. */
export function pointSegDistance(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    t = Math.min(1, Math.max(0, t));
    const cx = a.x + t * dx;
    const cy = a.y + t * dy;
    return Math.hypot(p.x - cx, p.y - cy);
}
