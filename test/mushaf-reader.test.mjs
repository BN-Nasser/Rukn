import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    PAGE_ASPECT, BOOK_FRAME_X, BOOK_FRAME_Y, READER_THEMES, spreadOf, singlePageFromSpread, bookSize,
    resolveMode, leafTurn, leafAngle, turnShade, dragCommits,
    createTurnMachine, keyAction, marginAction, pageWindow, stackEdges,
    normalizeViewMode, mushafSpreadFit,
} from '../renderer/src/lib/mushaf-reader.js';

test('spread pairing: odd right, even left', () => {
    assert.deepEqual(spreadOf(1), { right: 1, left: 2 });
    assert.deepEqual(spreadOf(2), { right: 1, left: 2 });
    assert.deepEqual(spreadOf(3), { right: 3, left: 4 });
    assert.deepEqual(spreadOf(50), { right: 49, left: 50 });
    assert.deepEqual(spreadOf(187), { right: 187, left: 188 });
    assert.deepEqual(spreadOf(603), { right: 603, left: 604 });
    assert.deepEqual(spreadOf(604), { right: 603, left: 604 });
});

test('spread -> single keeps selected page else right', () => {
    assert.equal(singlePageFromSpread({ right: 3, left: 4 }, 4), 4);
    assert.equal(singlePageFromSpread({ right: 3, left: 4 }, 3), 3);
    assert.equal(singlePageFromSpread({ right: 3, left: 4 }, null), 3);
    assert.equal(singlePageFromSpread({ right: 3, left: 4 }, 99), 3);
});

test('sizing: fixed aspect, slim scene frame, no overflow', () => {
    for (const [w, h] of [[1600, 896], [1280, 624], [1920, 984], [2560, 1344], [390, 700]]) {
        for (const mode of ['spread', 'single']) {
            const s = bookSize({ availW: w, availH: h, mode });
            assert.ok(Math.abs(s.pageWidth / s.pageHeight - PAGE_ASPECT) < 1e-9);
            assert.ok(s.bookWidth <= w - BOOK_FRAME_X * 2 + 1e-6, `${mode} ${w}`);
            assert.ok(s.pageHeight <= h - BOOK_FRAME_Y * 2 + 1e-6);
            // the limiting dimension is actually filled, not shrunk
            assert.ok(
                Math.abs(s.bookWidth - (w - BOOK_FRAME_X * 2)) < 1e-6
                || Math.abs(s.pageHeight - (h - BOOK_FRAME_Y * 2)) < 1e-6,
                `${mode} ${w}x${h} fills stage`,
            );
        }
    }
    // 1600x1000 window (896px stage after the two bars): the spread
    // is height-bound, so it now stands 872px tall / ~1221px wide
    // with ~190px of scene framing each side (was ~1069px wide
    // visually under the old 24px frame + scale(.90), ~266px voids).
    const s = bookSize({ availW: 1600, availH: 896, mode: 'spread' });
    assert.equal(s.pageHeight, 872);
    assert.ok(s.bookWidth > 1220 && s.bookWidth < 1222, `bookWidth ${s.bookWidth}`);
    assert.ok((1600 - s.bookWidth) / 2 < 200, 'side voids reduced');
    assert.ok(BOOK_FRAME_X >= 12 && BOOK_FRAME_Y >= 8, 'scene frame kept');
});

test('resolveMode: spread default when page >= 420, single narrow/user', () => {
    assert.equal(resolveMode({ setting: 'auto', availW: 1600, availH: 900 }), 'spread');
    assert.equal(resolveMode({ setting: 'auto', availW: 390, availH: 760, isMobile: true }), 'single');
    assert.equal(resolveMode({ setting: 'single', availW: 1920, availH: 1000 }), 'single');
    assert.equal(resolveMode({ setting: 'spread', availW: 1280, availH: 700 }), 'spread');
    assert.equal(normalizeViewMode('bogus'), 'auto');
});

test('leaf turn faces RTL next/prev and ends', () => {
    const next = leafTurn({ right: 3, left: 4 }, 1);
    assert.deepEqual([next.front, next.back, next.revealed], [4, 5, 6]);
    assert.deepEqual(next.target, { right: 5, left: 6 });
    const prev = leafTurn({ right: 5, left: 6 }, -1);
    assert.deepEqual([prev.front, prev.back, prev.revealed], [5, 4, 3]);
    assert.deepEqual(prev.target, { right: 3, left: 4 });
    assert.equal(leafTurn({ right: 603, left: 604 }, 1), null);
    assert.equal(leafTurn({ right: 1, left: 2 }, -1), null);
    assert.equal(leafAngle(1, 0.5), 90);
    assert.equal(leafAngle(-1, 0.5), -90);
    assert.ok(turnShade(0.5) > turnShade(0.1));
    assert.equal(turnShade(0), 0);
});

test('drag threshold 35% or flick', () => {
    assert.equal(dragCommits(0.36, 0), true);
    assert.equal(dragCommits(0.35, 0), false);
    assert.equal(dragCommits(0.1, 0.6), true);
    assert.equal(dragCommits(0.1, 0.2), false);
});

test('turn machine: new input finishes current, never queues', () => {
    const m = createTurnMachine();
    const a = { dir: 1 }, b = { dir: 1 };
    assert.equal(m.start(a).finished, null);
    m.setProgress(0.4);
    const r = m.start(b);
    assert.equal(r.finished, a);
    assert.equal(m.state.turn, b);
    assert.equal(m.finish(), b);
    assert.equal(m.state.phase, 'idle');
    m.start(a); assert.equal(m.cancel(), null);
    assert.equal(m.state.phase, 'idle');
});

test('input map plan 3.6', () => {
    assert.equal(keyAction({ key: 'ArrowLeft' }), 'next');
    assert.equal(keyAction({ key: 'PageDown' }), 'next');
    assert.equal(keyAction({ key: ' ' }), 'next');
    assert.equal(keyAction({ key: ' ', shiftKey: true }), 'prev');
    assert.equal(keyAction({ key: 'ArrowRight' }), 'prev');
    assert.equal(keyAction({ key: 'PageUp' }), 'prev');
    assert.equal(keyAction({ key: 'Home' }), 'first');
    assert.equal(keyAction({ key: 'End' }), 'last');
    assert.equal(keyAction({ key: 'g' }), 'goto');
    assert.equal(keyAction({ key: 'f', ctrlKey: true }), 'search');
    assert.equal(keyAction({ key: 'f' }), 'focus');
    assert.equal(keyAction({ key: 'Escape' }), 'escape');
    assert.equal(keyAction({ key: 'a' }), null);
    assert.equal(marginAction(10, 1000), 'next');
    assert.equal(marginAction(990, 1000), 'prev');
    assert.equal(marginAction(500, 1000), null);
});

test('theme tokens exactly per plan (+olive extra)', () => {
    assert.equal(READER_THEMES.dark.appBg, '#07120F');
    assert.equal(READER_THEMES.dark.pageBg, '#0F1C18');
    assert.equal(READER_THEMES.dark.ink, '#F1E9D2');
    assert.equal(READER_THEMES.dark.gold, '#C9A45C');
    assert.equal(READER_THEMES.sepia.pageBg, '#F6ECD2');
    assert.equal(READER_THEMES.sepia.gold, '#9C7A32');
    assert.equal(READER_THEMES.white.appBg, '#E9E6DF');
    assert.equal(READER_THEMES.white.pageBg, '#FDFBF5');
    assert.equal(READER_THEMES.white.gold, '#A8843A');
    assert.ok(READER_THEMES.olive.pageBg);
});

test('page window and stack edges', () => {
    assert.deepEqual(pageWindow(3, 'spread'), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(pageWindow(1, 'spread'), [1, 2, 3, 4]);
    assert.deepEqual(pageWindow(604, 'single'), [602, 603, 604]);
    assert.equal(stackEdges(604, 'right'), 3);
    assert.equal(stackEdges(1, 'left'), 3);
});

/* Measured line fit: fake token widths (em), frame = 100/4.42 em. */
const tok = (t, s = 2, a = 1) => ({ t, s, a });
const lineOf = (n, w, s = 2) => Array.from({ length: n }, () => tok('x'.repeat(Math.round(w * 10)), s));
const widthEm = (t) => t.length / 10;

test('mushafSpreadFit: widest justified line fills the frame, spread shares one scale', () => {
    const dense = { lines: [lineOf(10, 1.8), lineOf(10, 1.6)], surahStarts: 0, basmalas: 0 };
    const sparse = { lines: [lineOf(10, 1.4), lineOf(10, 1.3)], surahStarts: 0, basmalas: 0 };
    const [a, b] = mushafSpreadFit({ pages: [dense, sparse], tokenWidthEm: widthEm });
    assert.equal(a.scale, b.scale);
    // widest line: 18em + 9*0.16em gaps over a 22.62em frame
    const widestRatio = (18 + 9 * 0.16) / (100 / 4.42);
    assert.ok(Math.abs(a.scale - 0.995 / widestRatio) < 0.01, `scale ${a.scale}`);
    assert.deepEqual(a.centered, [false, false]);
});

test('mushafSpreadFit: short and short surah-ending lines centre, full endings justify', () => {
    const page = {
        lines: [
            lineOf(10, 1.8, 2),          // full
            lineOf(4, 1.0, 2),           // short ending of surah 2
            lineOf(10, 1.8, 3),          // full, surah 3 starts
            lineOf(10, 1.75, 3),         // near-full ending of surah 3 (page end)
        ],
        pageEndsSurah: true, surahStarts: 1, basmalas: 1,
    };
    const [fit] = mushafSpreadFit({ pages: [page], tokenWidthEm: widthEm });
    assert.deepEqual(fit.centered, [false, true, false, false]);
});

test('mushafSpreadFit: few-token cavernous lines centre; scale clamped and vertical-capped', () => {
    const page = {
        lines: [lineOf(4, 3.4), ...Array.from({ length: 14 }, () => lineOf(10, 1.2))],
        surahStarts: 0, basmalas: 0,
    };
    const [fit] = mushafSpreadFit({ pages: [page], tokenWidthEm: widthEm });
    assert.equal(fit.centered[0], true); // 4 long words would gap ~2em
    assert.ok(fit.scale <= 1.32 && fit.scale >= 0.92);
    // 15 text slots: vertical cap keeps the column inside the page
    assert.ok(fit.scale <= 141 / (15 * 4.42 * 1.68) + 1e-9, `scale ${fit.scale}`);
});

test('mushafSpreadFit: special opening pages centre everything', () => {
    const page = { lines: [lineOf(5, 1.5, 1), lineOf(3, 1.2, 1)], special: true, surahStarts: 1, basmalas: 0 };
    const [fit] = mushafSpreadFit({ pages: [page], tokenWidthEm: widthEm });
    assert.deepEqual(fit.centered, [true, true]);
});
