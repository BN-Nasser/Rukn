// Mushaf background («خلفية المصحف»): selectable premium scene around
// the book. Pure-logic + wiring checks; the scene must never sit
// behind the Quranic text (page colours/layout untouched).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    MUSHAF_BACKGROUNDS, MUSHAF_BACKGROUND_VALUES, DEFAULT_MUSHAF_BACKGROUND,
    MUSHAF_BACKGROUND_KEY, normalizeMushafBackground,
    loadMushafBackground, saveMushafBackground,
} from '../renderer/src/lib/mushaf-qcf.js';

const mem = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test('backgrounds: 7 options, emerald-night default, none keeps flat stage', () => {
    assert.equal(MUSHAF_BACKGROUNDS.length, 7);
    assert.equal(DEFAULT_MUSHAF_BACKGROUND, 'emerald-night');
    assert.ok(MUSHAF_BACKGROUND_VALUES.includes('none'));
    for (const b of MUSHAF_BACKGROUNDS) assert.ok(b.label.length > 2, b.value);
});

test('normalizeMushafBackground: valid kept, unknown -> default', () => {
    for (const v of MUSHAF_BACKGROUND_VALUES) assert.equal(normalizeMushafBackground(v), v);
    assert.equal(normalizeMushafBackground(' Midnight '), 'midnight');
    assert.equal(normalizeMushafBackground('purple'), 'emerald-night');
    assert.equal(normalizeMushafBackground(''), 'emerald-night');
    assert.equal(normalizeMushafBackground(null), 'emerald-night');
    assert.equal(normalizeMushafBackground(42), 'emerald-night');
});

test('load/save round-trip persists the choice', () => {
    const store = mem();
    assert.equal(loadMushafBackground(store), 'emerald-night');
    assert.equal(saveMushafBackground('desert-dusk', store), 'desert-dusk');
    assert.equal(store.m.get(MUSHAF_BACKGROUND_KEY), 'desert-dusk');
    assert.equal(loadMushafBackground(store), 'desert-dusk');
    assert.equal(saveMushafBackground('bogus', store), 'emerald-night');
    assert.equal(loadMushafBackground(store), 'emerald-night');
});

test('corrupt/blocked storage never throws', () => {
    const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
    assert.equal(loadMushafBackground(bad), 'emerald-night');
    assert.equal(saveMushafBackground('ivory', bad), 'ivory');
});

test('reader wiring: scene + picker in sheet and settings, page untouched', () => {
    const page = readFileSync(new URL('../renderer/src/pages/QuranPage.jsx', import.meta.url), 'utf8');
    assert.match(page, /data-mushaf-bg=\{mushafBg\}/);
    assert.match(page, /className="mr-scene"/);
    assert.match(page, /خلفية المصحف/);
    assert.equal((page.match(/<MushafBackgroundPicker/g) || []).length, 2);
    const css = readFileSync(new URL('../renderer/src/styles/mushaf-background.css', import.meta.url), 'utf8');
    for (const v of MUSHAF_BACKGROUND_VALUES) {
        if (v !== 'none') assert.match(css, new RegExp(`data-mushaf-bg="${v}"`), v);
    }
    // scene is behind the stage, never over/behind page text
    assert.match(css, /\.mr-scene \{[^}]*z-index: 0/);
    assert.doesNotMatch(css, /\.mr-page[^{]*\{[^}]*background/);
    // the book is not transform-shrunk into side voids: bookSize()
    // reserves the scene frame, rendered size == pointer geometry
    assert.doesNotMatch(css, /\.mr-book \{[^}]*transform:\s*scale/);
});
