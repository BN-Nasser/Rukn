/* Rukn 1.1.17 — mushaf marks (bookmarks / notes / highlights) tests.
 * node:test, no deps. Run: node --test test/mushaf-marks-1-1-17.test.mjs
 * localStorage is stubbed in-memory (the module reads it at call time,
 * so the stub is installed before the dynamic import). */

import test from 'node:test';
import assert from 'node:assert/strict';

function makeStorageStub() {
    const store = new Map();
    return {
        _store: store,
        getItem(key) { return store.has(key) ? store.get(key) : null; },
        setItem(key, value) { store.set(String(key), String(value)); },
        removeItem(key) { store.delete(key); },
        clear() { store.clear(); },
    };
}

const stub = makeStorageStub();
globalThis.localStorage = stub;

const marks = await import('../renderer/src/lib/mushaf-marks.js');
const KEY = marks.STORAGE_KEY;

test.beforeEach(() => stub.clear());

test('emptyMarks shape', () => {
    assert.deepEqual(marks.emptyMarks(), {
        lastPage: null, pages: [], ayahs: [], notes: [], highlights: [], journal: [],
    });
});

test('last page: record + get round-trip, invalid input rejected', () => {
    assert.equal(marks.getLastPage(), null);
    const saved = marks.recordLastPage({ surah: 2, page: 18, ayah: 113 });
    assert.equal(saved.surah, 2);
    assert.equal(saved.page, 18);
    assert.equal(saved.ayah, 113);
    assert.ok(typeof saved.at === 'number' && saved.at > 0);
    assert.deepEqual(marks.getLastPage(), saved);
    // Overwrite with a later page.
    marks.recordLastPage({ surah: 2, page: 19, ayah: 120 });
    assert.equal(marks.getLastPage().page, 19);
    // Out-of-range values do not overwrite the saved position.
    assert.equal(marks.recordLastPage({ surah: 2, page: 605, ayah: 1 }), null);
    assert.equal(marks.recordLastPage({ surah: 200, page: 5, ayah: 1 }), null);
    assert.equal(marks.getLastPage().page, 19);
});

test('page bookmarks: toggle twice = off, newest first', () => {
    assert.equal(marks.isPageBookmarked(18), false);
    assert.equal(marks.togglePageBookmark(18, 2), true);
    assert.equal(marks.isPageBookmarked(18), true);
    assert.equal(marks.togglePageBookmark(18, 2), false);
    assert.equal(marks.isPageBookmarked(18), false);

    marks.togglePageBookmark(5, 2);
    marks.togglePageBookmark(18, 2);
    marks.togglePageBookmark(62, 3);
    const list = marks.listPageBookmarks();
    assert.deepEqual(list.map((e) => e.page), [62, 18, 5]);
    assert.equal(list[0].surah, 3);
    // Invalid page/surah are ignored.
    assert.equal(marks.togglePageBookmark(0, 2), false);
    assert.equal(marks.togglePageBookmark(605, 2), false);
    assert.equal(marks.togglePageBookmark(10, 0), false);
    assert.equal(marks.listPageBookmarks().length, 3);
});

test('ayah bookmarks: toggle twice = off, newest first', () => {
    assert.equal(marks.toggleAyahBookmark(2, 113), true);
    assert.equal(marks.isAyahBookmarked(2, 113), true);
    assert.equal(marks.toggleAyahBookmark(2, 113), false);
    assert.equal(marks.isAyahBookmarked(2, 113), false);

    marks.toggleAyahBookmark(2, 113);
    marks.toggleAyahBookmark(3, 92);
    marks.toggleAyahBookmark(114, 6);
    assert.deepEqual(
        marks.listAyahBookmarks().map((e) => [e.surah, e.ayah]),
        [[114, 6], [3, 92], [2, 113]],
    );
    assert.equal(marks.toggleAyahBookmark(0, 1), false);
    assert.equal(marks.toggleAyahBookmark(2, 0), false);
});

test('notes: set, overwrite, blank clears, get/has/list', () => {
    assert.equal(marks.getNote(2, 255), '');
    assert.equal(marks.hasNote(2, 255), false);
    assert.equal(marks.setNote(2, 255, 'آية الكرسي'), true);
    assert.equal(marks.getNote(2, 255), 'آية الكرسي');
    assert.equal(marks.hasNote(2, 255), true);
    // Overwrite replaces the text (one note per ayah).
    assert.equal(marks.setNote(2, 255, 'أعظم آية'), true);
    assert.equal(marks.getNote(2, 255), 'أعظم آية');
    assert.equal(marks.listNotes().length, 1);
    // Blank / whitespace-only text removes the note.
    assert.equal(marks.setNote(2, 255, '   '), false);
    assert.equal(marks.getNote(2, 255), '');
    assert.equal(marks.hasNote(2, 255), false);
    assert.equal(marks.setNote(2, 255, ''), false);

    marks.setNote(2, 113, 'first');
    marks.setNote(3, 92, 'second');
    assert.deepEqual(
        marks.listNotes().map((e) => [e.surah, e.ayah]),
        [[3, 92], [2, 113]],
    );
    // Invalid surah/ayah rejected.
    assert.equal(marks.setNote(115, 1, 'x'), false);
    assert.equal(marks.getNote(115, 1), '');
});

test('notes: text clamped to 2000 chars', () => {
    const long = 'ن'.repeat(2500);
    assert.equal(marks.setNote(2, 1, long), true);
    assert.equal(marks.getNote(2, 1).length, 2000);
});

test('highlights: set, change, clear, invalid colour rejected', () => {
    assert.equal(marks.getHighlight(2, 113), null);
    assert.equal(marks.setHighlight(2, 113, 'gold'), true);
    assert.equal(marks.getHighlight(2, 113), 'gold');
    assert.equal(marks.setHighlight(2, 113, 'rose'), true);
    assert.equal(marks.getHighlight(2, 113), 'rose');
    assert.equal(marks.listHighlights().length, 1);
    assert.equal(marks.setHighlight(2, 113, null), false);
    assert.equal(marks.getHighlight(2, 113), null);
    assert.equal(marks.listHighlights().length, 0);
    // Unknown colour id is rejected and changes nothing.
    assert.equal(marks.setHighlight(2, 113, 'purple'), false);
    assert.equal(marks.getHighlight(2, 113), null);
    assert.equal(marks.setHighlight(2, 113, ''), false);
});

test('HIGHLIGHT_COLORS has the five specified colours', () => {
    assert.deepEqual(marks.HIGHLIGHT_COLORS.map((c) => c.id), ['gold', 'rose', 'teal', 'green', 'blue']);
    assert.equal(marks.HIGHLIGHT_COLORS[0].label, 'ذهبي');
    assert.equal(marks.HIGHLIGHT_COLORS[0].bg, 'rgba(232,201,106,.35)');
});

test('persistence round-trip through the storage key', () => {
    marks.togglePageBookmark(18, 2);
    marks.toggleAyahBookmark(2, 113);
    marks.setNote(2, 113, 'note');
    marks.setHighlight(2, 113, 'teal');
    marks.recordLastPage({ surah: 2, page: 18, ayah: 113 });

    const raw = stub.getItem(KEY);
    assert.ok(raw);
    const parsed = JSON.parse(raw);
    assert.equal(parsed.pages.length, 1);
    assert.equal(parsed.ayahs.length, 1);
    assert.equal(parsed.notes[0].text, 'note');
    assert.equal(parsed.highlights[0].color, 'teal');
    assert.equal(parsed.lastPage.page, 18);

    // A fresh load from the same stored JSON returns the same state.
    const loaded = marks.loadMarks();
    assert.equal(loaded.pages[0].page, 18);
    assert.equal(loaded.ayahs[0].ayah, 113);
    assert.equal(loaded.notes[0].text, 'note');
    assert.equal(loaded.highlights[0].color, 'teal');
    assert.equal(loaded.lastPage.ayah, 113);
});

test('corrupt / foreign data on load is sanitized, never throws', () => {
    stub.setItem(KEY, '{not json');
    assert.deepEqual(marks.loadMarks(), marks.emptyMarks());

    stub.setItem(KEY, JSON.stringify({ pages: 'nope', ayahs: 42, notes: null }));
    assert.deepEqual(marks.loadMarks(), marks.emptyMarks());

    stub.setItem(KEY, JSON.stringify({
        lastPage: { surah: 999, page: 9999, ayah: -1, at: 'soon' },
        pages: [
            { page: 18, surah: 2, at: 100 },
            { page: 700, surah: 2, at: 200 },
            { page: 'x', surah: 2, at: 300 },
            { page: 18, surah: 2, at: 400 },
        ],
        ayahs: [{ surah: 2, ayah: 113, at: 50 }, { surah: 0, ayah: 5, at: 60 }],
        notes: [
            { surah: 2, ayah: 255, text: 'ok', at: 10 },
            { surah: 2, ayah: 256, text: 'n'.repeat(3000), at: 20 },
            { surah: 2, ayah: 257, text: 123, at: 30 },
            { surah: 2, ayah: 258, text: '   ', at: 40 },
        ],
        highlights: [
            { surah: 2, ayah: 113, color: 'gold', at: 70 },
            { surah: 2, ayah: 114, color: 'magenta', at: 80 },
        ],
        extraField: { anything: true },
    }));
    const loaded = marks.loadMarks();
    assert.equal(loaded.lastPage, null);
    assert.deepEqual(loaded.pages, [{ page: 18, surah: 2, at: 100 }]);
    assert.deepEqual(loaded.ayahs, [{ surah: 2, ayah: 113, at: 50 }]);
    assert.equal(loaded.notes.length, 2);
    assert.equal(loaded.notes[0].text.length, 2000); // clamped, newest first
    assert.equal(loaded.notes[1].text, 'ok');
    assert.deepEqual(loaded.highlights, [{ surah: 2, ayah: 113, color: 'gold', at: 70 }]);
});

test('works with no localStorage at all (never throws)', () => {
    const saved = globalThis.localStorage;
    delete globalThis.localStorage;
    try {
        assert.deepEqual(marks.loadMarks(), marks.emptyMarks());
        assert.equal(marks.saveMarks(marks.emptyMarks()), false);
        assert.equal(marks.recordLastPage({ surah: 2, page: 5, ayah: 1 }), null);
        assert.equal(marks.getLastPage(), null);
        assert.equal(marks.togglePageBookmark(5, 2), false);
        assert.equal(marks.isPageBookmarked(5), false);
        assert.deepEqual(marks.listPageBookmarks(), []);
        assert.equal(marks.toggleAyahBookmark(2, 1), false);
        assert.equal(marks.setNote(2, 1, 'x'), false);
        assert.equal(marks.getNote(2, 1), '');
        assert.equal(marks.setHighlight(2, 1, 'gold'), false);
        assert.equal(marks.getHighlight(2, 1), null);
    } finally {
        globalThis.localStorage = saved;
    }
});
