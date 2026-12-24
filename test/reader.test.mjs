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
