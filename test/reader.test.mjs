import test from 'node:test';
import assert from 'node:assert/strict';
import {
    addNote, addStroke, buildChapters, clearPageStrokes, loadPrefs,
    loadReaderState, pageOfBlock, paginate, parseBlocks, sanitizePrefs,
    sanitizeReaderState, saveReaderState, searchBlocks, toggleBookmark,
    undoStroke,
} from '../renderer/src/lib/reader-core.js';

const mem = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const sample = [
    'المقدمة', '', 'فقرة أولى عن الصبر والثبات في الطريق.', '',
    'الفصل الأول: البداية', '', 'بدأت الرحلة بهدوء وتأمل طويل في المعاني.', '',
    'فقرة أخرى تشرح الفكرة بتفصيل مترابط وواضح للقارئ.', '',
    'الخاتمة', '', 'انتهت الرحلة بدرس عظيم عن النور والهداية.',
].join('\n');

test('parseBlocks finds headings and paragraphs', () => {
    const blocks = parseBlocks(sample);
    assert.deepEqual(blocks.filter((b) => b.type === 'h').map((b) => b.text),
        ['المقدمة', 'الفصل الأول: البداية', 'الخاتمة']);
    assert.equal(blocks.filter((b) => b.type === 'p').length, 4);
});

test('chapters + pagination + pageOfBlock agree', () => {
    const blocks = parseBlocks(sample.repeat(30));
    const chapters = buildChapters(blocks);
    const pages = paginate(blocks, 900);
    assert.ok(pages.length > 3);
    assert.equal(pages.flat().length, blocks.length);
    for (const c of chapters) assert.ok(pages[pageOfBlock(pages, c.blockIndex)].includes(c.blockIndex));
});

test('search is text-only and returns snippets', () => {
    const blocks = parseBlocks(sample);
    const hits = searchBlocks(blocks, 'الصبر');
    assert.equal(hits.length, 1);
    assert.match(hits[0].snippet, /الصبر/);
    assert.deepEqual(searchBlocks(blocks, 'x'), []);
});

test('resume state round-trips page, notes, strokes, highlights', () => {
    const st = mem();
    let s = loadReaderState('book:1', st);
    s = { ...s, page: 7 };
    s = addNote(s, 7, 'ملاحظة مهمة');
    s = addStroke(s, 7, { color: '#e4572e', width: 4, points: [[0.1, 0.2], [0.3, 0.4], [2, -1]] });
    s = toggleBookmark(s, 7);
    s.highlights = [{ id: 'h1', page: 7, text: 'الصبر', color: '#8fd694' }];
    saveReaderState('book:1', s, st);
    const back = loadReaderState('book:1', st);
    assert.equal(back.page, 7);
    assert.equal(back.notes[0].text, 'ملاحظة مهمة');
    assert.deepEqual(back.strokes[7][0].points, [[0.1, 0.2], [0.3, 0.4], [1, 0]]);
    assert.deepEqual(back.bookmarks, [7]);
    assert.equal(back.highlights[0].color, '#8fd694');
});

test('pen undo/clear and corrupt state are safe', () => {
    let s = sanitizeReaderState({ page: -3, strokes: { 2: [{ points: [[0, 0], [1, 1]] }, { points: 'x' }] }, notes: 'x' });
    assert.equal(s.page, 0);
    assert.equal(s.strokes[2].length, 1);
    s = undoStroke(s, 2);
    assert.equal(s.strokes[2], undefined);
    s = addStroke(s, 1, { points: [[0, 0], [0.5, 0.5]] });
    s = clearPageStrokes(s, 1);
    assert.deepEqual(s.strokes, {});
});

test('prefs sanitize theme/font/margins incl night', () => {
    const p = sanitizePrefs({ theme: 'midnight', fontSize: 99, margin: 2, mode: 'scroll' });
    assert.equal(p.theme, 'midnight');
    assert.equal(p.fontSize, 30);
    assert.equal(p.margin, 24);
    assert.equal(p.mode, 'scroll');
    assert.equal(loadPrefs(mem()).theme, 'emerald');
});

test('navigation mode persists and sanitizes', async () => {
    const { savePrefs } = await import('../renderer/src/lib/reader-core.js');
    const st = mem();
    savePrefs({ mode: 'scroll' }, st);
    assert.equal(loadPrefs(st).mode, 'scroll');
    savePrefs({ mode: 'page' }, st);
    assert.equal(loadPrefs(st).mode, 'page');
    assert.equal(sanitizePrefs({ mode: 'diagonal' }).mode, 'page');
});

test('pageBudget fits one full page and shrinks with the stage', async () => {
    const { pageBudget } = await import('../renderer/src/lib/reader-core.js');
    const big = pageBudget({ stageW: 1600, stageH: 820, fontSize: 21, lineHeight: 2.05, width: 820, margin: 64 });
    const small = pageBudget({ stageW: 900, stageH: 520, fontSize: 21, lineHeight: 2.05, width: 820, margin: 64 });
    assert.ok(big > small && small >= 500);
    /* lines that fit at 820px stage height, chars must not exceed them */
    const lines = Math.floor((820 - 44 - 116) / (21 * 2.05));
    assert.ok(big <= lines * 82);
    assert.ok(pageBudget({}) > 0);
});

test('scroll ratio <-> page mapping round-trips', async () => {
    const { pageFromScrollRatio, scrollRatioForPage } = await import('../renderer/src/lib/reader-core.js');
    for (const p of [0, 1, 5, 19]) assert.equal(pageFromScrollRatio(scrollRatioForPage(p, 20), 20), p);
    assert.equal(scrollRatioForPage(3, 1), 0);
    assert.equal(pageFromScrollRatio(2, 20), 19);
});

test('pdf fragment: page fits whole page, scroll fits width', async () => {
    const { pdfFragment } = await import('../renderer/src/lib/reader-core.js');
    assert.equal(pdfFragment('page', 3, null), '#page=3&view=Fit');
    assert.equal(pdfFragment('scroll', 3, null), '#page=3&view=FitH');
    assert.equal(pdfFragment('scroll', 0, 130), '#page=1&zoom=130');
});

test('paginate first page budget leaves room for the title block', () => {
    const blocks = parseBlocks(sample.repeat(20));
    const pages = paginate(blocks, 1200, 600);
    const size = (pg) => pg.reduce((n, i) => n + blocks[i].text.length + 40, 0);
    assert.ok(size(pages[0]) <= 600 + 400); /* one block may overshoot alone */
    assert.equal(pages.flat().length, blocks.length);
});
