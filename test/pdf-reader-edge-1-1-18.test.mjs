/* Rukn 1.1.18 — PDF reader rebuilt Edge-style.
 *
 * Bug report (MOHAMED, 2026-12-01, desktop only): the built-in PDF
 * reader is bad — blurry scanned pages (الأربعون النووية), old toolbar,
 * page does not fill the screen. He wants it EXACTLY like Microsoft
 * Edge's PDF viewer: clean white page, dark top toolbar, fullscreen
 * with the page centered and the toolbar present.
 *
 * Fix: pages now render at devicePixelRatio (up to 2.5x) so scans are
 * crisp; one dark premium toolbar (gold active states) with page nav,
 * Edge-style zoom 25–400% + fit-width/fit-page, rotate, search (Ctrl+F,
 * diacritic-insensitive), freehand draw pen (saved per book), print
 * (current page) and save; fullscreen switches to fit-page with the
 * dark surround — like Edge. Old features kept: lazy rendering, saved
 * position + resume banner, «احفظ موضعي», highlight pen, TOC drawer,
 * «تظليلاتي». */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const pdfReader = read('renderer/src/components/PdfReader.jsx');
const theme = read('renderer/src/styles/theme.css');

const {
    PDF_POINT_PX, clampZoomPct, nextZoomPct, rotateDeg, rotatedDims,
    fitScale, zoomedScale, scaleToZoomPct, normalizeSearchText,
    findMatchesInText, buildPageText, nextMatchIndex, DRAW_COLORS,
    normalizeStroke, drawStorageKey, pointSegDistance,
} = await import('../renderer/src/lib/pdf-reader-utils.js');

/* --- zoom --- */

test('1.1.18 pdf zoom: clamp 25–400%, bad input falls back to 100%', () => {
    assert.equal(clampZoomPct(10), 25);
    assert.equal(clampZoomPct(500), 400);
    assert.equal(clampZoomPct(100), 100);
    assert.equal(clampZoomPct('abc'), 100);
    assert.equal(clampZoomPct(133.6), 134);
});

test('1.1.18 pdf zoom: Edge-style steps up and down', () => {
    assert.equal(nextZoomPct(100, 1), 110);
    assert.equal(nextZoomPct(100, -1), 90);
    assert.equal(nextZoomPct(120, 1), 125);
    assert.equal(nextZoomPct(120, -1), 110);
    assert.equal(nextZoomPct(400, 1), 400);
    assert.equal(nextZoomPct(25, -1), 25);
    assert.equal(nextZoomPct(67, 1), 75);
});

test('1.1.18 pdf zoom: 100% is actual size (96 CSS dpi)', () => {
    assert.equal(PDF_POINT_PX, 96 / 72);
    assert.equal(scaleToZoomPct(96 / 72), 100);
    assert.equal(scaleToZoomPct((96 / 72) * 2), 200);
    assert.equal(zoomedScale(96 / 72, 150), (96 / 72) * 1.5);
});

/* --- rotation + fit --- */

test('1.1.18 pdf rotate: normalized to 0/90/180/270', () => {
    assert.equal(rotateDeg(450), 90);
    assert.equal(rotateDeg(-90), 270);
    assert.equal(rotateDeg(360), 0);
    assert.equal(rotateDeg('x'), 0);
});

test('1.1.18 pdf rotate: 90°/270° swap width and height', () => {
    assert.deepEqual(rotatedDims(100, 200, 90), { w: 200, h: 100 });
    assert.deepEqual(rotatedDims(100, 200, 270), { w: 200, h: 100 });
    assert.deepEqual(rotatedDims(100, 200, 0), { w: 100, h: 200 });
    assert.deepEqual(rotatedDims(100, 200, 180), { w: 100, h: 200 });
});

test('1.1.18 pdf fit: width fills the container, page fits the whole page', () => {
    const base = { pageW: 612, pageH: 792, containerW: 600, containerH: 800 };
    assert.ok(Math.abs(fitScale({ ...base, mode: 'width' }) - 600 / 612) < 1e-9);
    assert.ok(Math.abs(fitScale({ ...base, mode: 'page' }) - 600 / 612) < 1e-9);
    /* Tall page: fit-page is limited by height, fit-width is not. */
    assert.ok(Math.abs(fitScale({ ...base, pageH: 1200, mode: 'page' }) - 800 / 1200) < 1e-9);
    assert.ok(Math.abs(fitScale({ ...base, pageH: 1200, mode: 'width' }) - 600 / 612) < 1e-9);
    /* Rotated page: fit uses the swapped dimensions. */
    assert.ok(Math.abs(fitScale({ ...base, mode: 'width', rotation: 90 }) - 600 / 792) < 1e-9);
});

/* --- search --- */

test('1.1.18 pdf search: diacritics, tatweel and alef forms are ignored', () => {
    assert.equal(normalizeSearchText('الْقُرْآنُ'), 'القران');
    assert.equal(normalizeSearchText('آمَنَ'), 'امن');
    assert.equal(normalizeSearchText('مُوسَى'), 'موسي');
    assert.equal(normalizeSearchText('Hello'), 'hello');
});

test('1.1.18 pdf search: matches map back to ORIGINAL text offsets', () => {
    assert.deepEqual(findMatchesInText('بسم الله الرحمن الرحيم', 'الرحمن'), [{ index: 9, length: 6 }]);
    /* «القران» (no diacritics) finds «الْقُرْآنُ» (with them) at 0..8. */
    assert.deepEqual(findMatchesInText('الْقُرْآنُ الْكَرِيمُ', 'القران'), [{ index: 0, length: 9 }]);
    assert.deepEqual(findMatchesInText('Hello World hello', 'hello'), [{ index: 0, length: 5 }, { index: 12, length: 5 }]);
    assert.deepEqual(findMatchesInText('abc', ''), []);
    assert.deepEqual(findMatchesInText('abc', 'z'), []);
});

test('1.1.18 pdf search: page text keeps per-item offsets for the marks', () => {
    assert.deepEqual(buildPageText([{ str: 'ab' }, { str: 'cd' }, { str: '' }]), { text: 'abcd', starts: [0, 2, 4] });
    assert.deepEqual(buildPageText([]), { text: '', starts: [] });
});

test('1.1.18 pdf search: next/previous match cycles, none → -1', () => {
    assert.equal(nextMatchIndex(5, 4, 1), 0);
    assert.equal(nextMatchIndex(5, 0, -1), 4);
    assert.equal(nextMatchIndex(3, -1, 1), 0);
    assert.equal(nextMatchIndex(3, -1, -1), 2);
    assert.equal(nextMatchIndex(0, -1, 1), -1);
});

/* --- draw pen --- */

test('1.1.18 pdf draw: strokes are clamped to 0..1 and need 2+ points', () => {
    assert.deepEqual(normalizeStroke([{ x: 0.1, y: 0.2 }, { x: 1.5, y: -0.1 }]), [{ x: 0.1, y: 0.2 }, { x: 1, y: 0 }]);
    assert.equal(normalizeStroke([{ x: 0.5, y: 0.5 }]), null);
    assert.equal(normalizeStroke([]), null);
    assert.equal(normalizeStroke(null), null);
});

test('1.1.18 pdf draw: 4 pen colors, gold first; storage key per book', () => {
    assert.equal(DRAW_COLORS.length, 4);
    assert.equal(DRAW_COLORS[0], '#c9a227');
    assert.equal(drawStorageKey('book:42'), 'rukn:pdf-draw:book:42');
});

test('1.1.18 pdf draw: eraser hits a stroke segment', () => {
    assert.equal(pointSegDistance({ x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }), 0);
    assert.ok(Math.abs(pointSegDistance({ x: 0.5, y: 0.6 }, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }) - 0.1) < 1e-9);
});

/* --- reader component: Edge-style toolbar + features present --- */

test('1.1.18 pdf reader: crisp rendering at devicePixelRatio', () => {
    assert.match(pdfReader, /Math\.min\(window\.devicePixelRatio \|\| 1, 2\.5\)/);
    assert.match(pdfReader, /page\.getViewport\(\{ scale: scale \* dpr, rotation \}\)/);
    assert.match(pdfReader, /canvas\.style\.width = cssViewport\.width \+ 'px'/);
});

test('1.1.18 pdf reader: one Edge-style dark toolbar with all the tools', () => {
    assert.match(pdfReader, /className="pdf-edge-toolbar"/);
    assert.match(pdfReader, /className="pdf-edge-page-input"/);
    assert.match(pdfReader, /ZoomOut/);
    assert.match(pdfReader, /ZoomIn/);
    assert.match(pdfReader, /applyFit\('width'\)/);
    assert.match(pdfReader, /applyFit\('page'\)/);
    assert.match(pdfReader, /RotateCw/);
    assert.match(pdfReader, /Printer/);
    assert.match(pdfReader, /Download/);
    assert.match(pdfReader, /printCurrentPage/);
    assert.match(pdfReader, /savePdf/);
    assert.match(pdfReader, /<FullscreenButton className="pdf-edge-btn" \/>/);
});

test('1.1.18 pdf reader: search bar (Ctrl+F) with match count and jump', () => {
    assert.match(pdfReader, /className="pdf-edge-findbar"/);
    assert.match(pdfReader, /runSearch\(searchQuery\)/);
    assert.match(pdfReader, /jumpToMatch\(/);
    assert.match(pdfReader, /pdf-search-hit/);
    assert.match(pdfReader, /pdf-search-current/);
    assert.match(pdfReader, /Ctrl\+F/);
});

test('1.1.18 pdf reader: freehand draw pen with colors, eraser, per-book save', () => {
    assert.match(pdfReader, /className="pdf-edge-drawbar"/);
    assert.match(pdfReader, /className="pdf-draw-layer"/);
    assert.match(pdfReader, /onDrawPointerDown/);
    assert.match(pdfReader, /eraseAt\(pageNum, pt\)/);
    assert.match(pdfReader, /localStorage\.setItem\(drawStorageKey\(docId\)/);
    assert.match(pdfReader, /clearPageDrawings/);
});

test('1.1.18 pdf reader: fullscreen switches to fit-page (Edge look), restores on exit', () => {
    /* 1.1.19: entering fullscreen now saves the zoom too (not just the
     * fit) — restoring a 'custom' fit used to re-fit to width and snap
     * the reader to a huge zoom on exit. */
    assert.match(pdfReader, /prevFitRef\.current = \{ fit: viewRef\.current\.fit, zoomPct: viewRef\.current\.zoomPct \}/);
    assert.match(pdfReader, /if \(viewRef\.current\.fit !== 'page'\) applyFit\('page'\)/);
    assert.match(pdfReader, /pdf-reader-fullscreen/);
    assert.match(pdfReader, /back\.fit === 'custom'/);
});

test('1.1.18 pdf reader: old features kept — position, resume, bookmark, highlight pen, TOC', () => {
    assert.match(pdfReader, /bridge\.readerState\.setPage\(docId, n\)/);
    assert.match(pdfReader, /متابعة من حيث توقفت/);
    assert.match(pdfReader, /saveBookmark/);
    assert.match(pdfReader, /احفظ موضعي/);
    assert.match(pdfReader, /addHighlight\(docId/);
    assert.match(pdfReader, /drawer === 'toc'/);
    assert.match(pdfReader, /drawer === 'highlights'/);
    assert.doesNotMatch(pdfReader, /className="pdf-toolbar"/);
});

/* --- CSS: Edge-style toolbar + fullscreen --- */

test('1.1.18 pdf reader CSS: dark Edge toolbar, find/draw bars, fullscreen fill', () => {
    assert.match(theme, /\.pdf-edge-toolbar \{/);
    assert.match(theme, /background: #232323;/);
    assert.match(theme, /\.pdf-edge-findbar/);
    assert.match(theme, /\.pdf-edge-drawbar/);
    assert.match(theme, /\.pdf-draw-layer \{ position: absolute; inset: 0; \}/);
    assert.match(theme, /\.pdf-search-current \{/);
    assert.match(theme, /\.app\.reader-fullscreen \.pdf-reader \{ height: calc\(100vh - 80px\); \}/);
    assert.match(theme, /\.app\.reader-fullscreen \.pdf-pages \{/);
    assert.match(theme, /background: #1e1e1e;/);
});
