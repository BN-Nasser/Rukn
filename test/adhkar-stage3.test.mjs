import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    MIN_READER_FONT, fitFontSize, readerBaseFont, estimateLines,
    isSwipe, swipeDirection, tapGuard, createTapGuard, nextIndex,
} from '../renderer/src/lib/adhkar-reader.js';
import { QURANIC_DUAS, resolveDuas, groupDuas } from '../renderer/src/lib/quranic-duas.js';

const ROOT = path.join(import.meta.dirname, '..');

/* Datasets may carry a UTF-8 BOM (tafseerMouaser.json does) — strip it. */
function readJson(rel) {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, ''));
}

/* ---------------- fitFontSize ---------------- */

test('fitFontSize never goes below the 15px floor', () => {
    const long = 'ذكر '.repeat(400);
    assert.equal(fitFontSize(long, { base: 32, availableHeight: 60, availableWidth: 200 }), MIN_READER_FONT);
    assert.equal(fitFontSize(long, { base: 10, availableHeight: 60, availableWidth: 200 }), 15);
    assert.equal(fitFontSize('سبحان الله', { base: 12, availableHeight: 500, availableWidth: 500 }), 15);
    /* a caller asking for a lower min cannot break the floor */
    assert.equal(fitFontSize(long, { base: 32, availableHeight: 10, availableWidth: 100, min: 8 }), 15);
});

test('fitFontSize keeps base when the text already fits', () => {
    assert.equal(fitFontSize('سبحان الله وبحمده', { base: 24, availableHeight: 600, availableWidth: 800 }), 24);
    /* unmeasured container (0/NaN) returns base untouched */
    assert.equal(fitFontSize('أي نص', { base: 22, availableHeight: 0, availableWidth: 0 }), 22);
});

test('fitFontSize steps down until the estimated block fits', () => {
    const text = 'اللهم إني أسألك العفو والعافية في الدنيا والآخرة '.repeat(6).trim();
    const box = { availableHeight: 220, availableWidth: 420 };
    const size = fitFontSize(text, { base: 32, ...box });
    assert.ok(size < 32, `expected shrink, got ${size}`);
    assert.ok(size >= MIN_READER_FONT);
    assert.ok(estimateLines(text, size, box.availableWidth) * size * 2.1 <= box.availableHeight,
        'chosen size must fit the box');
    if (size < 32) {
        assert.ok(estimateLines(text, size + 1, box.availableWidth) * (size + 1) * 2.1 > box.availableHeight,
            'one step larger must not fit (largest fitting size)');
    }
});

test('estimateLines ignores tashkeel and counts paragraphs', () => {
    const plain = estimateLines('بسم الله الرحمن الرحيم', 20, 800);
    const vocalized = estimateLines('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', 20, 800);
    assert.equal(vocalized, plain);
    assert.equal(estimateLines('سطر\nسطر\nسطر', 20, 800), 3);
});

test('readerBaseFont: short adhkar large, long ones still readable', () => {
    assert.equal(readerBaseFont('سبحان الله', 20), 52);
    assert.ok(readerBaseFont('أ'.repeat(300), 20) >= 38);
    assert.ok(readerBaseFont('أ'.repeat(900), 20) >= 34);
    /* user setting scales it */
    assert.ok(readerBaseFont('سبحان الله', 32) > readerBaseFont('سبحان الله', 20));
    assert.ok(readerBaseFont('سبحان الله', 14) < readerBaseFont('سبحان الله', 20));
});

/* ---------------- swipe + tap guard ---------------- */

test('swipeDirection: RTL swipe right = next, left = prev', () => {
    assert.equal(swipeDirection(90, 5), 'next');
    assert.equal(swipeDirection(-90, 5), 'prev');
    assert.equal(swipeDirection(20, 2), null, 'below threshold');
    assert.equal(swipeDirection(80, 90), null, 'mostly vertical is a scroll, not a swipe');
    assert.equal(isSwipe(48, 0), true);
    assert.equal(isSwipe(47, 0), false);
});

test('tapGuard: movement past threshold is not a tap', () => {
    assert.equal(tapGuard([{ x: 100, y: 100 }, { x: 103, y: 101 }, { x: 104, y: 100 }]), true);
    assert.equal(tapGuard([{ x: 100, y: 100 }, { x: 160, y: 102 }]), false, 'swipe must never count');
    assert.equal(tapGuard([]), false);
    assert.equal(tapGuard([[0, 0], [5, 5]]), true, 'array points accepted');
});

test('createTapGuard tracks a pointer sequence', () => {
    const g = createTapGuard();
    g.start(50, 50); g.move(53, 51);
    assert.equal(g.end(54, 50), true);
    g.start(50, 50); g.move(140, 55);
    assert.equal(g.end(150, 55), false);
    g.start(0, 0); g.reset();
    assert.equal(g.end(0, 0), false, 'reset sequence is not a tap');
});

test('nextIndex clamps at both ends', () => {
    assert.equal(nextIndex(0, 1, 31), 1);
    assert.equal(nextIndex(30, 1, 31), 30);
    assert.equal(nextIndex(0, -1, 31), 0);
    assert.equal(nextIndex(5, 0, 31), 5);
    assert.equal(nextIndex(0, 1, 0), 0);
});

/* ---------------- quranic duas ---------------- */

test('exactly 40 unique dua references', () => {
    assert.equal(QURANIC_DUAS.length, 40);
    const refs = QURANIC_DUAS.map((d) => `${d.surah}:${d.ayah}`);
    assert.equal(new Set(refs).size, 40);
    for (const d of QURANIC_DUAS) {
        assert.ok(Number.isInteger(d.surah) && d.surah >= 1 && d.surah <= 114);
        assert.ok(Number.isInteger(d.ayah) && d.ayah >= 1);
        assert.ok(typeof d.theme === 'string' && d.theme.length > 0);
    }
});

test('every ref exists in quran.json verse counts and tafseerMouaser, text resolves verbatim', () => {
    const quranMeta = readJson('resources/data/quran.json');
    const tafseerRows = readJson('resources/data/tafseerMouaser.json');
    const metaBySurah = new Map(quranMeta.map((m) => [Number(m.Number), m]));
    const rowByRef = new Map(tafseerRows.map((r) => [`${Number(r.sura_no)}:${Number(r.aya_no)}`, r]));

    for (const { surah, ayah } of QURANIC_DUAS) {
        const meta = metaBySurah.get(surah);
        assert.ok(meta, `surah ${surah} missing from quran.json`);
        assert.ok(ayah <= Number(meta.Number_Verses),
            `${surah}:${ayah} exceeds verse count ${meta.Number_Verses}`);
        assert.ok(rowByRef.has(`${surah}:${ayah}`), `${surah}:${ayah} missing from tafseerMouaser.json`);
    }

    const resolved = resolveDuas(tafseerRows, quranMeta);
    assert.equal(resolved.length, 40);
    for (const dua of resolved) {
        const row = rowByRef.get(`${dua.surah}:${dua.ayah}`);
        assert.equal(dua.text, row.aya_text, `${dua.surah}:${dua.ayah} text must equal dataset aya_text`);
        assert.ok(dua.text.length > 0);
        assert.equal(dua.surahName, metaBySurah.get(dua.surah).Name);
        assert.ok(dua.reference.includes(dua.surahName));
    }
});

test('groupDuas groups by theme preserving order, losing nothing', () => {
    const groups = groupDuas(resolveDuas(readJson('resources/data/tafseerMouaser.json'), readJson('resources/data/quran.json')));
    assert.equal(groups.reduce((n, g) => n + g.duas.length, 0), 40);
    for (const g of groups) assert.ok(g.duas.every((d) => d.theme === g.theme));
    assert.equal(new Set(groups.map((g) => g.theme)).size, groups.length);
});
