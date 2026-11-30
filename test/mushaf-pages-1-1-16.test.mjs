import { test } from 'node:test';
import assert from 'node:assert';
import {
    TOTAL_MUSHAF_PAGES, PAGE_STARTS, pageOfVerse, pageStart, flipStepForKey,
} from '../renderer/src/lib/mushaf-pages.js';

test('1.1.16 mushaf pages: 604 page starts, strictly increasing', () => {
    assert.strictEqual(TOTAL_MUSHAF_PAGES, 604);
    assert.strictEqual(PAGE_STARTS.length, 604);
    for (let i = 0; i < PAGE_STARTS.length - 1; i++) {
        const [s1, a1] = PAGE_STARTS[i];
        const [s2, a2] = PAGE_STARTS[i + 1];
        assert.ok(s2 > s1 || (s2 === s1 && a2 > a1), `page ${i + 1} start must precede page ${i + 2}`);
    }
});

test('1.1.16 mushaf pages: known Madinah boundaries', () => {
    assert.deepStrictEqual(pageStart(1), [1, 1]);
    assert.deepStrictEqual(pageStart(2), [2, 1]);
    assert.deepStrictEqual(pageStart(3), [2, 6]);
    assert.deepStrictEqual(pageStart(50), [3, 1]);
    assert.deepStrictEqual(pageStart(604), [112, 1]);
});

test('1.1.16 mushaf pages: pageOfVerse matches the printed mushaf', () => {
    assert.strictEqual(pageOfVerse(1, 1), 1);
    assert.strictEqual(pageOfVerse(1, 7), 1);
    assert.strictEqual(pageOfVerse(2, 1), 2);
    assert.strictEqual(pageOfVerse(2, 5), 2);
    assert.strictEqual(pageOfVerse(2, 6), 3);
    assert.strictEqual(pageOfVerse(3, 1), 50);
    assert.strictEqual(pageOfVerse(4, 135), 100);
    assert.strictEqual(pageOfVerse(114, 1), 604);
    assert.strictEqual(pageOfVerse(114, 6), 604);
    assert.strictEqual(pageOfVerse(2, 255), 42);
});

test('1.1.16 mushaf pages: pageOfVerse clamps out-of-range input', () => {
    assert.strictEqual(pageOfVerse(0, 0), 1);
    assert.strictEqual(pageOfVerse(200, 1), 604);
});

test('1.1.16 mushaf pages: RTL arrow keys — left is forward, right is back', () => {
    assert.strictEqual(flipStepForKey('ArrowLeft'), 1);
    assert.strictEqual(flipStepForKey('ArrowRight'), -1);
    assert.strictEqual(flipStepForKey('ArrowUp'), 0);
    assert.strictEqual(flipStepForKey(' '), 0);
});
