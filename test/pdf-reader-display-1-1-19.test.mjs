/* Rukn 1.1.19 — PDF reader display fixes.
 *
 * Bug report (MOHAMED, 2026-12-01, desktop only, screenshot of
 * الأربعون النووية): the reader opened at 256% zoom — giant blurry
 * scanned text, he could not zoom out, the top toolbar/frame stayed
 * visible in focus mode, the whole page never showed, and he wants
 * TWO ways to turn pages: scroll down OR left/right arrows.
 *
 * Root causes found:
 * 1. Default fit was 'width' and the fit was only applied when the
 *    container happened to resize (layout race) — on a narrow scanned
 *    page fit-width means ~256%, i.e. only the top of a giant page.
 *    Fix: default fit is 'page', applied deterministically once the
 *    document is in, and reset for every book.
 * 2. Ctrl+- did nothing on his Arabic keyboard: the global shortcuts
 *    system matches by physical key and dispatches `rukn:shortcut`
 *    (zoom-out = Quran font size), while the reader's own handler
 *    read e.key — which is not '-' on an Arabic layout. The toolbar
 *    − button worked, but 256% → 250% looks like nothing changed.
 *    Fix: the reader listens for `rukn:shortcut` zoom-in/out, and
 *    its local handler reads e.code with a defaultPrevented guard so
 *    one press never zooms twice.
 * 3. Focus mode kept the toolbar on top by design ("exactly like
 *    Edge"). He does not want the frame while reading. Fix: the top
 *    chrome auto-hides in focus mode, mouse to the top edge brings
 *    it back, plus a minimal floating exit button.
 * 4. Only continuous scroll existed. Fix: a second mode — one page,
 *    flipped by the toolbar arrows, arrow keys, or Alt+arrows —
 *    saved globally.
 * 5. Scanned pages blurred when zoomed past their own pixels. Fix:
 *    zoom-in stops at the scan's native resolution (1:1 canvas px).
 *    The blur in the source scan itself cannot be fixed in code. */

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
    clampZoomPct, nextZoomPct, fitScale, scanZoomCapPct,
    normalizeFlipMode, flipModeStorageKey,
} = await import('../renderer/src/lib/pdf-reader-utils.js');

/* --- 1. default fit-page: the whole page shows on open --- */

test('1.1.19 pdf display: default fit is page, not width', () => {
    assert.ok(pdfReader.includes("const [fit, setFit] = useState('page')"),
        'fit must default to page so the whole page shows on open');
    assert.ok(!pdfReader.includes("const [fit, setFit] = useState('width')"),
        'width must no longer be the default fit');
});

test('1.1.19 pdf display: fit is applied deterministically after load, reset per book', () => {
    assert.ok(pdfReader.includes('requestAnimationFrame'), 'fit must be applied after the doc is in, not only on resize');
    assert.ok(pdfReader.includes("setFit('page');") || pdfReader.includes("setFit('page')"),
        'opening a book must reset the fit to page');
});

test('1.1.19 pdf display: fit-page fits a narrow tall scanned page whole', () => {
    /* الأربعون النووية page ~410x585pt in a ~1400x700 container:
     * fit-page is limited by height, so the whole page is visible. */
    const s = fitScale({ pageW: 410, pageH: 585, containerW: 1400, containerH: 700, mode: 'page' });
    assert.ok(Math.abs(s - 700 / 585) < 1e-9, 'fit-page scale must be min(w,h), got ' + s);
    const w = fitScale({ pageW: 410, pageH: 585, containerW: 1400, containerH: 700, mode: 'width' });
    assert.ok(w > 3, 'fit-width on this page is ~' + w.toFixed(2) + 'x — the old 256% bug');
});

test('1.1.19 pdf display: Ctrl+0 resets to fit-page (not fit-width)', () => {
    assert.ok(pdfReader.includes("code === 'Digit0'"), 'Ctrl+0 must be read by physical key (Arabic layout)');
    const keyBlock = pdfReader.slice(pdfReader.indexOf("Digit0"));
    assert.ok(keyBlock.slice(0, 200).includes("applyFit('page')"),
        'Ctrl+0 must reset to fit-page');
});

/* --- 2. zoom-out works (from the reported 256%) --- */

test('1.1.19 pdf display: zoom-out steps down from 256%', () => {
    assert.equal(nextZoomPct(256, -1), 250);
    assert.equal(nextZoomPct(250, -1), 200);
    assert.equal(nextZoomPct(200, -1), 175);
    assert.equal(nextZoomPct(256, 1), 300);
});

test('1.1.19 pdf display: zoom keys arrive via rukn:shortcut (layout-independent)', () => {
    assert.ok(pdfReader.includes("window.addEventListener('rukn:shortcut'"),
        'reader must listen for the global shortcut events');
    assert.ok(pdfReader.includes('shortcutActionFromEvent'),
        'reader must read the action from the shortcut event');
    assert.ok(pdfReader.includes("action === 'zoom-in'") && pdfReader.includes("action === 'zoom-out'"),
        'zoom-in / zoom-out shortcut actions must drive the reader zoom');
});

test('1.1.19 pdf display: local zoom keys read e.code and never double-fire', () => {
    assert.ok(pdfReader.includes("code === 'Minus'"), 'minus must be read by physical key (e.code)');
    assert.ok(pdfReader.includes("code === 'Equal'"), 'plus must be read by physical key (e.code)');
    assert.ok(pdfReader.includes('e.defaultPrevented'),
        'local handler must skip keys the global system already handled');
});

/* --- 3. focus mode: top chrome auto-hides --- */

test('1.1.19 pdf display: focus mode hides the top chrome, mouse to top brings it back', () => {
    assert.ok(pdfReader.includes('pdf-chrome-hidden'), 'reader must toggle a chrome-hidden class in focus mode');
    assert.ok(pdfReader.includes('onReaderMouseMove'), 'mouse movement must drive the chrome visibility');
    assert.ok(pdfReader.includes('clientY <= 64'), 'moving to the top edge must reveal the chrome');
    assert.ok(theme.includes('.pdf-reader.pdf-focus.pdf-chrome-hidden .pdf-edge-toolbar'),
        'CSS must hide the toolbar in focus mode when chrome is hidden');
    assert.ok(theme.includes('.pdf-reader.pdf-focus.pdf-chrome-hidden .pdf-resume-banner'),
        'CSS must hide the resume banner too — no frame while reading');
});

test('1.1.19 pdf display: floating exit button in focus mode', () => {
    assert.ok(pdfReader.includes('pdf-focus-exit'), 'a minimal floating exit control must exist');
    assert.ok(pdfReader.includes('exitFullscreen'), 'floating control must exit fullscreen');
    assert.ok(theme.includes('.pdf-focus-exit'), 'floating exit button must be styled');
});

/* --- 4. two flip modes --- */

test('1.1.19 pdf display: flip modes normalize + persist globally', () => {
    assert.equal(normalizeFlipMode('single'), 'single');
    assert.equal(normalizeFlipMode('scroll'), 'scroll');
    assert.equal(normalizeFlipMode('x'), 'scroll');
    assert.equal(normalizeFlipMode(undefined), 'scroll');
    assert.equal(flipModeStorageKey(), 'rukn:pdf-flip-mode');
});

test('1.1.19 pdf display: toolbar toggle for scroll vs single page', () => {
    assert.ok(pdfReader.includes('pdf-edge-flip'), 'toolbar must have a flip-mode toggle');
    assert.ok(pdfReader.includes('تمرير مستمر'), 'scroll mode must be labelled');
    assert.ok(pdfReader.includes('صفحة واحدة'), 'single-page mode must be labelled');
    assert.ok(pdfReader.includes('localStorage.setItem(flipModeStorageKey()'),
        'flip mode choice must be saved');
});

test('1.1.19 pdf display: single mode renders only the current page, arrows flip', () => {
    assert.ok(pdfReader.includes('pdf-flip-single'), 'single mode must restyle the pages container');
    assert.ok(pdfReader.includes("flipMode === 'single' ? [currentPage]"),
        'single mode must render only the current page');
    assert.ok(pdfReader.includes("e.key === 'ArrowLeft'") && pdfReader.includes("e.key === 'ArrowRight'"),
        'arrow keys must flip pages in single mode');
    assert.ok(pdfReader.includes("action === 'next-page'") && pdfReader.includes("action === 'prev-page'"),
        'Alt+arrows (global shortcuts) must flip pages in single mode');
    assert.ok(pdfReader.includes('renderedRef.current.delete(target)'),
        'flipping must clear the remounted page render flag so it redraws');
});

/* --- 5. scanned-page zoom ceiling --- */

test('1.1.19 pdf display: scan zoom cap is the 1:1 canvas-to-scan zoom', () => {
    /* 1700px scan, 410pt wide on the page, dpr 2:
     * 1700 / (410 * 96/72 * 2) * 100 = 155%. */
    assert.equal(scanZoomCapPct({ imgW: 1700, displayedWpt: 410, dpr: 2 }), 155);
    /* A sharper 2400px scan of the same page allows further zoom. */
    assert.equal(scanZoomCapPct({ imgW: 2400, displayedWpt: 410, dpr: 2 }), 219);
    /* At dpr 1 the ceiling is twice as high. */
    assert.equal(scanZoomCapPct({ imgW: 1700, displayedWpt: 410, dpr: 1 }), 310);
});

test('1.1.19 pdf display: scan cap is null on bad input, clamped to 25–400%', () => {
    assert.equal(scanZoomCapPct({ imgW: 0, displayedWpt: 410, dpr: 2 }), null);
    assert.equal(scanZoomCapPct({ imgW: 1700, displayedWpt: 0, dpr: 2 }), null);
    assert.equal(scanZoomCapPct({ imgW: NaN, displayedWpt: 410, dpr: 2 }), null);
    assert.equal(scanZoomCapPct({ imgW: 99999, displayedWpt: 410, dpr: 1 }), 400);
    assert.equal(scanZoomCapPct({ imgW: 100, displayedWpt: 410, dpr: 2 }), 25);
});

test('1.1.19 pdf display: reader detects the scan ceiling and caps zoom-in', () => {
    assert.ok(pdfReader.includes('scanCapForPage'), 'reader must detect each page scan ceiling');
    assert.ok(pdfReader.includes('getOperatorList'), 'detection must read the page operator list');
    assert.ok(pdfReader.includes('paintImageXObject'), 'detection must find the page image');
    assert.ok(pdfReader.includes('clampToScanCap'), 'manual zoom must be clamped to the scan ceiling');
    assert.ok(pdfReader.includes('ممسوحة ضوئيًا'), 'reader must tell the user when the scan itself limits zoom');
    /* The 2.5x DPR crisp path must still be in place. */
    assert.ok(pdfReader.includes('Math.min(window.devicePixelRatio || 1, 2.5)'),
        'rendering must still use devicePixelRatio up to 2.5x');
});

/* --- fullscreen exit must restore the previous zoom (no snap to width) --- */

test('1.1.19 pdf display: exiting fullscreen restores the exact previous zoom', () => {
    assert.ok(pdfReader.includes('zoomPct: viewRef.current.zoomPct'),
        'entering fullscreen must save the zoom, not just the fit');
    assert.ok(pdfReader.includes("back.fit === 'custom'"),
        'a custom fit must be restored as-is, not re-fit to width');
});
