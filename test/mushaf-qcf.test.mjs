import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    createMushaf,
    normalizeMushafColor,
    normalizeMushafHeader,
    MUSHAF_COLORS,
    MUSHAF_THEMES,
    swipeToPageDelta,
    clampPage,
    nextPage,
} from '../renderer/src/lib/mushaf-qcf.js';
import {
    AYAH_NOTES_KEY,
    listNotes,
    getNote,
    setNote,
    deleteNote,
    noteKey,
} from '../renderer/src/lib/ayah-notes.js';
import {
    READER_STATE_KEY,
    loadReaderState,
    saveReaderState,
    rememberPage,
} from '../renderer/src/lib/reader-state.js';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'data');
const readJson = (name) =>
    JSON.parse(readFileSync(join(dataDir, name), 'utf8').replace(/^\uFEFF/, ''));

const qcfLines = readJson('qcf-lines.json');
const mushafData = readJson('mushaf-qcf.json');
const mushaf = createMushaf(mushafData);

function fakeStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        map,
    };
}

// ---------- qcf-lines source layout ----------

test('qcf-lines: all 604 pages have lines and non-empty token text', () => {
    assert.equal(Object.keys(qcfLines).length, 604);
    for (let page = 1; page <= 604; page += 1) {
        const lines = qcfLines[String(page)];
        assert.ok(Array.isArray(lines) && lines.length > 0, `page ${page} has lines`);
        for (const line of lines) {
            assert.ok(Array.isArray(line) && line.length > 0, `page ${page} line non-empty`);
            for (const token of line) {
                assert.equal(typeof token.t, 'string');
                assert.ok(token.t.trim().length > 0, `page ${page} token text non-empty`);
                assert.ok(Number.isInteger(token.s) && token.s >= 1 && token.s <= 114);
                assert.ok(Number.isInteger(token.a) && token.a >= 1);
            }
        }
    }
});

test('anchors: page 1 = 7 lines / 36 tokens, 1:1-1:7', () => {
    const lines = qcfLines['1'];
    assert.equal(lines.length, 7);
    assert.equal(lines.flat().length, 36);
    assert.deepEqual(mushafData.pages['1'].first, [1, 1]);
    assert.deepEqual(mushafData.pages['1'].last, [1, 7]);
    assert.deepEqual(mushafData.pages['1'].starts, [1]);
    assert.deepEqual(mushafData.pages['1'].surahs, [1]);
});

test('anchors: page 2 = 6 lines / 41 tokens, 2:1-2:5', () => {
    const lines = qcfLines['2'];
    assert.equal(lines.length, 6);
    assert.equal(lines.flat().length, 41);
    assert.deepEqual(mushafData.pages['2'].first, [2, 1]);
    assert.deepEqual(mushafData.pages['2'].last, [2, 5]);
    assert.deepEqual(mushafData.pages['2'].starts, [2]);
});

test('anchors: page 604 = 9 lines / 73 tokens, 112:1-114:6', () => {
    const lines = qcfLines['604'];
    assert.equal(lines.length, 9);
    assert.equal(lines.flat().length, 73);
    assert.deepEqual(mushafData.pages['604'].first, [112, 1]);
    assert.deepEqual(mushafData.pages['604'].last, [114, 6]);
    assert.deepEqual(mushafData.pages['604'].starts, [112, 113, 114]);
    assert.deepEqual(mushafData.pages['604'].surahs, [112, 113, 114]);
});

// ---------- generated index structure ----------

test('mushaf-qcf.json: meta, 604 pages, 6236 ayat, honest derivation note', () => {
    assert.equal(mushafData.meta.version, 1);
    assert.equal(mushafData.meta.pageCount, 604);
    assert.deepEqual(mushafData.meta.derivedFrom, [
        'resources/data/qcf-lines.json',
        'resources/data/tafseerMouaser.json',
    ]);
    assert.match(mushafData.meta.derivation, /approximate/);
    assert.equal(Object.keys(mushafData.pages).length, 604);
    assert.equal(Object.keys(mushafData.ayahPage).length, 6236);
    let ayatTotal = 0;
    for (let page = 1; page <= 604; page += 1) {
        const entry = mushafData.pages[String(page)];
        assert.ok(entry, `page ${page} present`);
        assert.ok(entry.ayat.length > 0, `page ${page} has ayat`);
        assert.deepEqual(entry.first, entry.ayat[0]);
        assert.deepEqual(entry.last, entry.ayat[entry.ayat.length - 1]);
        ayatTotal += entry.ayat.length;
    }
    assert.equal(ayatTotal, 6236);
});

test('surah starts: all 114 present, incl. 3->50, 4->77, 5->106, 114->604', () => {
    assert.equal(mushafData.surahStartPage.length, 115);
    assert.equal(mushafData.surahStartPage[0], null);
    for (let s = 1; s <= 114; s += 1) {
        const page = mushafData.surahStartPage[s];
        assert.ok(Number.isInteger(page) && page >= 1 && page <= 604, `surah ${s} start page`);
        assert.ok(mushafData.pages[String(page)].starts.includes(s), `surah ${s} starts on ${page}`);
        assert.equal(mushaf.surahStartPage(s), page);
        assert.equal(mushaf.pageOfAyah(s, 1), page);
    }
    assert.equal(mushaf.surahStartPage(1), 1);
    assert.equal(mushaf.surahStartPage(2), 2);
    assert.equal(mushaf.surahStartPage(3), 50);
    assert.equal(mushaf.surahStartPage(4), 77);
    assert.equal(mushaf.surahStartPage(5), 106);
    assert.equal(mushaf.surahStartPage(114), 604);
    assert.equal(mushaf.surahStartPage(0), null);
    assert.equal(mushaf.surahStartPage(115), null);
});

test('round-trip: every ayah on sample pages maps back to that page', () => {
    for (const page of [1, 2, 50, 100, 300, 604]) {
        const ayat = mushaf.ayatOnPage(page);
        assert.ok(ayat.length > 0);
        for (const [s, a] of ayat) {
            assert.equal(mushaf.pageOfAyah(s, a), page, `${s}:${a} on page ${page}`);
        }
    }
    assert.equal(mushaf.pageCount(), 604);
    assert.equal(mushaf.pageOfAyah(2, 142), 22);
    assert.equal(mushaf.pageOfAyah(78, 1), 582);
    assert.equal(mushaf.pageOfAyah(114, 6), 604);
    assert.equal(mushaf.pageOfAyah(2, 999), null);
    assert.equal(mushaf.pageOfAyah(0, 1), null);
    assert.equal(mushaf.pageOfAyah(115, 1), null);
    assert.deepEqual(mushaf.surahStartsOnPage(604), [112, 113, 114]);
    assert.deepEqual(mushaf.surahsOnPage(106), [4, 5]);
});

// ---------- divisions ----------

test('juz divisions: 30 exact starts, juz 1 p1, juz 2 = 2:142 p22, juz 30 = 78:1 p582, monotonic', () => {
    const { juz } = mushafData.divisions;
    assert.equal(juz.length, 30);
    assert.deepEqual(juz[0], { n: 1, page: 1, surah: 1, ayah: 1 });
    assert.deepEqual(juz[1], { n: 2, page: 22, surah: 2, ayah: 142 });
    assert.deepEqual(juz[29], { n: 30, page: 582, surah: 78, ayah: 1 });
    for (let i = 0; i < 30; i += 1) {
        assert.equal(juz[i].n, i + 1);
        assert.equal(mushaf.pageOfAyah(juz[i].surah, juz[i].ayah), juz[i].page);
        assert.equal(mushaf.juzStartPage(i + 1), juz[i].page);
        if (i > 0) assert.ok(juz[i].page > juz[i - 1].page, 'juz pages strictly increase');
    }
    assert.equal(mushaf.juzStartPage(0), null);
    assert.equal(mushaf.juzStartPage(31), null);
});

test('hizb/quarter divisions: 60/240, start at page 1, monotonic, hizb aligns with quarters', () => {
    const { hizb, quarter } = mushafData.divisions;
    assert.equal(hizb.length, 60);
    assert.equal(quarter.length, 240);
    assert.deepEqual(hizb[0], { n: 1, page: 1 });
    assert.deepEqual(quarter[0], { n: 1, page: 1 });
    for (let i = 1; i < quarter.length; i += 1) {
        assert.equal(quarter[i].n, i + 1);
        assert.ok(quarter[i].page > quarter[i - 1].page, 'quarter pages strictly increase');
        assert.ok(quarter[i].page <= 604);
    }
    for (let h = 1; h <= 60; h += 1) {
        assert.equal(hizb[h - 1].n, h);
        assert.equal(hizb[h - 1].page, quarter[(h - 1) * 4].page); // 1 hizb = 4 quarters
        if (h > 1) assert.ok(hizb[h - 1].page > hizb[h - 2].page);
    }
    // First quarter of each juz is the juz start page itself.
    for (let j = 1; j <= 30; j += 1) {
        assert.equal(quarter[(j - 1) * 8].page, mushafData.divisions.juz[j - 1].page);
    }
});

test('divisionsOnPage: containing division + startsHere flags', () => {
    assert.deepEqual(mushaf.divisionsOnPage(1), {
        page: 1, juz: 1, hizb: 1, quarter: 1,
        juzStartsHere: true, hizbStartsHere: true, quarterStartsHere: true,
    });
    const p22 = mushaf.divisionsOnPage(22);
    assert.equal(p22.juz, 2);
    assert.equal(p22.juzStartsHere, true);
    assert.equal(p22.hizb, 3);
    assert.equal(p22.quarter, 9);
    const p21 = mushaf.divisionsOnPage(21);
    assert.equal(p21.juz, 1);
    assert.equal(p21.juzStartsHere, false);
    const p582 = mushaf.divisionsOnPage(582);
    assert.equal(p582.juz, 30);
    assert.equal(p582.juzStartsHere, true);
    const p604 = mushaf.divisionsOnPage(604);
    assert.equal(p604.juz, 30);
    assert.equal(p604.hizb, 60);
    assert.equal(p604.quarter, 240);
    assert.equal(p604.juzStartsHere, false);
    // Out-of-range pages clamp instead of throwing.
    assert.equal(mushaf.divisionsOnPage(0).page, 1);
    assert.equal(mushaf.divisionsOnPage(9999).page, 604);
});

test('createMushaf is null-safe before data loads', () => {
    for (const empty of [null, undefined, {}, 'nope']) {
        const m = createMushaf(empty);
        assert.equal(m.pageCount(), 604);
        assert.equal(m.pageOfAyah(1, 1), null);
        assert.deepEqual(m.ayatOnPage(1), []);
        assert.deepEqual(m.surahStartsOnPage(1), []);
        assert.deepEqual(m.surahsOnPage(1), []);
        assert.equal(m.surahStartPage(1), null);
        assert.equal(m.juzStartPage(1), null);
        assert.deepEqual(m.divisionsOnPage(1), {
            page: 1, juz: null, hizb: null, quarter: null,
            juzStartsHere: false, hizbStartsHere: false, quarterStartsHere: false,
        });
    }
});

// ---------- appearance + navigation helpers ----------

test('normalizeMushafColor: valid values, aliases, unknown -> dark', () => {
    for (const color of ['dark', 'white', 'sepia', 'blue', 'olive']) {
        assert.equal(normalizeMushafColor(color), color);
    }
    assert.equal(normalizeMushafColor('light'), 'white');
    assert.equal(normalizeMushafColor('cream'), 'sepia');
    // 'blue' is its own pale-blue theme now, no longer an olive alias;
    // a stored legacy 'olive' stays valid as the fifth theme.
    assert.equal(normalizeMushafColor('blue'), 'blue');
    assert.equal(normalizeMushafColor(' Blue '), 'blue');
    assert.equal(normalizeMushafColor('olive'), 'olive');
    assert.equal(normalizeMushafColor(' Light '), 'white');
    assert.equal(normalizeMushafColor('SEPIA'), 'sepia');
    assert.equal(normalizeMushafColor('purple'), 'dark');
    assert.equal(normalizeMushafColor(''), 'dark');
    assert.equal(normalizeMushafColor(null), 'dark');
    assert.equal(normalizeMushafColor(undefined), 'dark');
    assert.equal(normalizeMushafColor(42), 'dark');
});

test('mushaf themes list: picker order, labels, stored values', () => {
    assert.deepEqual(MUSHAF_COLORS, ['dark', 'white', 'sepia', 'blue', 'olive']);
    assert.deepEqual(MUSHAF_THEMES.map((t) => t.label),
        ['داكن', 'أبيض', 'كريمي ذهبي', 'أزرق فاتح', 'زيتوني']);
    // cream-gold keeps the legacy stored value 'sepia' for compatibility
    assert.equal(MUSHAF_THEMES[2].value, 'sepia');
    for (const t of MUSHAF_THEMES) assert.equal(normalizeMushafColor(t.value), t.value);
});

test('normalizeMushafHeader: valid values, unknown -> madani', () => {
    for (const header of ['madani', 'gold', 'minimal']) {
        assert.equal(normalizeMushafHeader(header), header);
    }
    assert.equal(normalizeMushafHeader(' Gold '), 'gold');
    assert.equal(normalizeMushafHeader('fancy'), 'madani');
    assert.equal(normalizeMushafHeader(''), 'madani');
    assert.equal(normalizeMushafHeader(null), 'madani');
    assert.equal(normalizeMushafHeader(undefined), 'madani');
});

test('swipe RTL: right = next page (+1), left = previous (-1), else 0', () => {
    assert.equal(swipeToPageDelta('right'), 1);
    assert.equal(swipeToPageDelta('left'), -1);
    assert.equal(swipeToPageDelta('Right'), 1);
    assert.equal(swipeToPageDelta('up'), 0);
    assert.equal(swipeToPageDelta(''), 0);
    assert.equal(swipeToPageDelta(null), 0);
    assert.equal(swipeToPageDelta(undefined), 0);
});

test('clampPage / nextPage clamp at 1 and 604', () => {
    assert.equal(clampPage(1), 1);
    assert.equal(clampPage(604), 604);
    assert.equal(clampPage(0), 1);
    assert.equal(clampPage(-10), 1);
    assert.equal(clampPage(605), 604);
    assert.equal(clampPage(9999), 604);
    assert.equal(clampPage(300.9), 300);
    assert.equal(clampPage('42'), 42);
    assert.equal(clampPage('nope'), 1);
    assert.equal(clampPage(null), 1);
    assert.equal(clampPage(undefined), 1);
    assert.equal(nextPage(1, swipeToPageDelta('right')), 2);
    assert.equal(nextPage(2, swipeToPageDelta('left')), 1);
    assert.equal(nextPage(1, -1), 1);
    assert.equal(nextPage(604, 1), 604);
    assert.equal(nextPage(600, 10), 604);
    assert.equal(nextPage(10, 0), 10);
    assert.equal(nextPage(10, 'nope'), 10);
});

// ---------- ayah notes ----------

test('ayah-notes: CRUD, one note per ayah, sorted list, persistence', () => {
    const storage = fakeStorage();
    assert.equal(noteKey(2, 255), '2:255');
    assert.deepEqual(listNotes(storage), []);
    assert.equal(getNote(2, 255, storage), null);

    const saved = setNote(2, 255, '  آية الكرسي  ', storage);
    assert.equal(saved.surah, 2);
    assert.equal(saved.ayah, 255);
    assert.equal(saved.text, 'آية الكرسي');
    assert.equal(typeof saved.updatedAt, 'string');
    assert.ok(!Number.isNaN(Date.parse(saved.updatedAt)));

    // Persisted under the versioned key and readable back ("reload").
    assert.ok(storage.map.has(AYAH_NOTES_KEY));
    assert.equal(getNote(2, 255, storage).text, 'آية الكرسي');

    // One note per ayah: setting again overwrites, never duplicates.
    setNote(2, 255, 'ملاحظة جديدة', storage);
    assert.equal(listNotes(storage).length, 1);
    assert.equal(getNote(2, 255, storage).text, 'ملاحظة جديدة');

    // Sorted by surah then ayah regardless of insertion order.
    setNote(36, 1, 'يس', storage);
    setNote(2, 1, 'الم', storage);
    setNote(1, 1, 'الفاتحة', storage);
    assert.deepEqual(
        listNotes(storage).map((n) => [n.surah, n.ayah]),
        [[1, 1], [2, 1], [2, 255], [36, 1]],
    );

    // Delete: true once, false when already gone.
    assert.equal(deleteNote(2, 1, storage), true);
    assert.equal(deleteNote(2, 1, storage), false);
    assert.equal(getNote(2, 1, storage), null);

    // Empty text deletes.
    assert.equal(setNote(36, 1, '   ', storage), null);
    assert.equal(getNote(36, 1, storage), null);
    assert.equal(setNote(1, 1, '', storage), null);
    assert.deepEqual(listNotes(storage).map((n) => n.surah), [2]);
});

test('ayah-notes: invalid refs and corrupt storage never throw', () => {
    const storage = fakeStorage();
    assert.equal(setNote(0, 1, 'x', storage), null);
    assert.equal(setNote(115, 1, 'x', storage), null);
    assert.equal(setNote(2, 0, 'x', storage), null);
    assert.equal(getNote(0, 1, storage), null);
    assert.equal(deleteNote(999, 1, storage), false);
    assert.deepEqual(listNotes(storage), []);

    const corrupt = fakeStorage({ [AYAH_NOTES_KEY]: '{not json' });
    assert.deepEqual(listNotes(corrupt), []);
    assert.equal(getNote(1, 1, corrupt), null);
    // Writing over corrupt data recovers cleanly.
    setNote(1, 1, 'بعد الفساد', corrupt);
    assert.equal(getNote(1, 1, corrupt).text, 'بعد الفساد');

    const wrongShape = fakeStorage({ [AYAH_NOTES_KEY]: '["array"]' });
    assert.deepEqual(listNotes(wrongShape), []);

    const mixed = fakeStorage({
        [AYAH_NOTES_KEY]: JSON.stringify({
            '1:1': { surah: 1, ayah: 1, text: 'ok', updatedAt: '2026-01-01T00:00:00.000Z' },
            'bad': { surah: 999, ayah: 1, text: 'no' },
            '2:2': { surah: 2, ayah: 2, text: '' },
        }),
    });
    assert.deepEqual(listNotes(mixed).map((n) => n.text), ['ok']);
});

// ---------- reader state ----------

test('reader-state: defaults when absent or corrupt', () => {
    assert.deepEqual(loadReaderState(fakeStorage()), { page: 1, surah: 1, ayah: 1 });
    const corrupt = fakeStorage({ [READER_STATE_KEY]: 'not json{' });
    assert.deepEqual(loadReaderState(corrupt), { page: 1, surah: 1, ayah: 1 });
    const wrongShape = fakeStorage({ [READER_STATE_KEY]: '"string"' });
    assert.deepEqual(loadReaderState(wrongShape), { page: 1, surah: 1, ayah: 1 });
    const partial = fakeStorage({ [READER_STATE_KEY]: JSON.stringify({ page: 42 }) });
    assert.deepEqual(loadReaderState(partial), { page: 42, surah: 1, ayah: 1 });
});

test('reader-state: save/load persistence with clamping', () => {
    const storage = fakeStorage();
    const saved = saveReaderState({ page: 300, surah: 26, ayah: 10 }, storage);
    assert.deepEqual(saved, { page: 300, surah: 26, ayah: 10 });
    assert.ok(storage.map.has(READER_STATE_KEY));
    assert.deepEqual(loadReaderState(storage), { page: 300, surah: 26, ayah: 10 });

    assert.deepEqual(saveReaderState({ page: 0, surah: 0, ayah: 0 }, storage), { page: 1, surah: 1, ayah: 1 });
    assert.deepEqual(saveReaderState({ page: 9999, surah: 999, ayah: 5 }, storage), { page: 604, surah: 114, ayah: 5 });
    assert.deepEqual(loadReaderState(storage), { page: 604, surah: 114, ayah: 5 });
    assert.deepEqual(saveReaderState(null, storage), { page: 1, surah: 1, ayah: 1 });
    assert.deepEqual(saveReaderState({ page: 'nope', surah: 'x', ayah: null }, storage), { page: 1, surah: 1, ayah: 1 });
});

test('reader-state: rememberPage updates position, keeps omitted fields', () => {
    const storage = fakeStorage();
    assert.deepEqual(rememberPage(50, 3, 1, storage), { page: 50, surah: 3, ayah: 1 });
    // Page-only move (swipe) keeps the saved surah/ayah.
    assert.deepEqual(rememberPage(51, undefined, undefined, storage), { page: 51, surah: 3, ayah: 1 });
    // New surah without ayah resets ayah to 1.
    rememberPage(77, 4, 6, storage);
    assert.deepEqual(rememberPage(106, 5, undefined, storage), { page: 106, surah: 5, ayah: 1 });
    // Object form.
    assert.deepEqual(rememberPage({ page: 604, surah: 114, ayah: 6 }, storage), { page: 604, surah: 114, ayah: 6 });
    assert.deepEqual(loadReaderState(storage), { page: 604, surah: 114, ayah: 6 });
    // Clamping applies here too.
    assert.deepEqual(rememberPage(9999, 200, 1, storage), { page: 604, surah: 114, ayah: 1 });
});
