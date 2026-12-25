/* Pure helpers for the full-screen adhkar reader (Stage 3 §2).
 * No DOM, no React — unit-tested in test/adhkar-stage3.test.mjs. */

/** Hard floor: reader text never shrinks below this, even if it overflows
 *  (the container scrolls instead of making the dhikr unreadable). */
export const MIN_READER_FONT = 15;

/* Arabic combining marks (tashkeel) take no horizontal space, so they must
 * not inflate the line estimate. */
const COMBINING = /[ً-ٰٟۖ-ۭ]/g;

function visibleLength(text) {
    return String(text || '').replace(COMBINING, '').length;
}

/** Rough line count for `text` at `fontSize` inside `availableWidth`.
 *  Average Arabic glyph advance ≈ 0.52em at these sizes. */
export function estimateLines(text, fontSize, availableWidth) {
    const size = Math.max(1, Number(fontSize) || MIN_READER_FONT);
    const width = Math.max(1, Number(availableWidth) || 1);
    const charsPerLine = Math.max(1, Math.floor(width / (size * 0.52)));
    let lines = 0;
    for (const paragraph of String(text || '').split('\n')) {
        lines += Math.max(1, Math.ceil(visibleLength(paragraph) / charsPerLine));
    }
    return Math.max(1, lines);
}

/**
 * Largest font size ≤ base whose estimated block height fits the box,
 * stepping down 1px at a time. Never returns below MIN_READER_FONT (15),
 * even when `base` or a caller-supplied `min` is smaller.
 */
/**
 * Starting size for the full-screen reader before fitFontSize shrinks it
 * to the measured body. Short adhkar read large; long ones (Ayat al-Kursi)
 * start smaller but still far above the old ~19px. The user's adhkar
 * font setting scales it (20 = default).
 */
export function readerBaseFont(text, setting = 20) {
    const len = visibleLength(text);
    const target = len <= 60 ? 52 : len <= 160 ? 44 : len <= 420 ? 38 : 34;
    const scale = Math.min(1.6, Math.max(0.7, (Number(setting) || 20) / 20));
    return Math.round(target * scale);
}

export function fitFontSize(text, { base, availableHeight, availableWidth, lineHeight = 2.1, min = MIN_READER_FONT } = {}) {
    const floor = Math.max(MIN_READER_FONT, Number(min) || MIN_READER_FONT);
    const start = Math.max(floor, Math.floor(Number(base) || floor));
    const height = Number(availableHeight);
    const width = Number(availableWidth);
    if (!Number.isFinite(height) || height <= 0 || !Number.isFinite(width) || width <= 0) return start;
    const lh = Number(lineHeight) > 0 ? Number(lineHeight) : 2.1;
    for (let size = start; size > floor; size -= 1) {
        if (estimateLines(text, size, width) * size * lh <= height) return size;
    }
    return floor;
}

/** A swipe is a mostly-horizontal drag past the threshold. */
export function isSwipe(dx, dy, threshold = 48) {
    const x = Math.abs(Number(dx) || 0);
    const y = Math.abs(Number(dy) || 0);
    return x >= threshold && x > y * 1.5;
}

/**
 * RTL swipe direction: swiping RIGHT advances to the NEXT dhikr
 * (the page follows the finger toward the reading direction),
 * swiping left goes back. Returns 'next' | 'prev' | null.
 */
export function swipeDirection(dx, dy, threshold = 48) {
    if (!isSwipe(dx, dy, threshold)) return null;
    return dx > 0 ? 'next' : 'prev';
}

const pointXY = (p) => (Array.isArray(p) ? [Number(p[0]) || 0, Number(p[1]) || 0] : [Number(p?.x) || 0, Number(p?.y) || 0]);

/**
 * Tap guard over a pointer sequence: if any point moved further than
 * `threshold` px from the first point, the sequence is a drag/swipe,
 * NOT a tap — so a swipe can never also count a repetition.
 */
export function tapGuard(points, threshold = 12) {
    if (!Array.isArray(points) || points.length === 0) return false;
    const [x0, y0] = pointXY(points[0]);
    for (const p of points) {
        const [x, y] = pointXY(p);
        if (Math.hypot(x - x0, y - y0) > threshold) return false;
    }
    return true;
}

/** Stateful tap guard for pointer handlers in the reader component. */
export function createTapGuard(threshold = 12) {
    let points = [];
    return {
        start(x, y) { points = [{ x, y }]; },
        move(x, y) { if (points.length) points.push({ x, y }); },
        /* Returns true when the finished sequence counts as a tap. */
        end(x, y) {
            if (x !== undefined && points.length) points.push({ x, y });
            const ok = tapGuard(points, threshold);
            points = [];
            return ok;
        },
        reset() { points = []; },
        get active() { return points.length > 0; },
    };
}

/** Clamped index step: never wraps, never leaves [0, length-1]. */
export function nextIndex(current, delta, length) {
    const len = Math.floor(Number(length) || 0);
    if (len <= 0) return 0;
    const cur = Math.floor(Number(current) || 0);
    return Math.min(len - 1, Math.max(0, cur + (Math.floor(Number(delta) || 0))));
}
