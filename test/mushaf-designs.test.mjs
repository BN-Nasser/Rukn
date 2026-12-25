// Mushaf display designs («تصميم عرض المصحف»): the four designs ship
// as a Settings choice, LAYOUT ONLY — fully independent from
// «لون المصحف» (every design works with every colour; see
// mushaf-design-colors.test.mjs for the separation matrix).
// Pure-logic + source-contract tests: values/labels, normalisation,
// progress, persisted setting (desktop + mobile + sync), picker
// wiring, reader rails, and that a design never touches the text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    MUSHAF_DESIGNS, MUSHAF_DESIGN_VALUES, DEFAULT_MUSHAF_DESIGN,
    normalizeMushafDesign, mushafDesign, mushafProgressPercent,
    MUSHAF_COLORS, MUSHAF_BACKGROUND_VALUES,
} from '../renderer/src/lib/mushaf-qcf.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('four designs in preview order, layout only (no paired colour/background)', () => {
    assert.deepEqual(MUSHAF_DESIGN_VALUES,
        ['madani-print', 'charcoal-night', 'golden-mihrab', 'glass-focus']);
    assert.deepEqual(MUSHAF_DESIGNS.map((d) => d.label), [
        'المطبوع المدني الفاخر', 'ليلي فحمي عنبري', 'محراب ذهبي', 'زجاجي عصري للتركيز',
    ]);
    for (const d of MUSHAF_DESIGNS) {
        assert.ok(d.desc.length > 10, d.value);
        // a design carries NO colour and NO background: those are
        // separate choices, available in full with every design
        assert.equal(d.color, undefined, `${d.value} must not pair a colour`);
        assert.equal(d.background, undefined, `${d.value} must not pair a background`);
    }
    assert.equal(MUSHAF_COLORS.length, 5);
    assert.equal(MUSHAF_BACKGROUND_VALUES.length, 7);
});

test('default is charcoal-night (matches charcoal-amber app theme)', () => {
    assert.equal(DEFAULT_MUSHAF_DESIGN, 'charcoal-night');
    assert.equal(normalizeMushafDesign(undefined), 'charcoal-night');
    assert.equal(normalizeMushafDesign(null), 'charcoal-night');
    assert.equal(normalizeMushafDesign(''), 'charcoal-night');
    assert.equal(normalizeMushafDesign('nonsense'), 'charcoal-night');
    assert.equal(normalizeMushafDesign(42), 'charcoal-night');
});

test('normalise keeps valid values, trims/cases, resolves aliases', () => {
    for (const v of MUSHAF_DESIGN_VALUES) assert.equal(normalizeMushafDesign(v), v);
    assert.equal(normalizeMushafDesign('  Glass-Focus '), 'glass-focus');
    assert.equal(normalizeMushafDesign('print'), 'madani-print');
    assert.equal(normalizeMushafDesign('night'), 'charcoal-night');
    assert.equal(normalizeMushafDesign('mihrab'), 'golden-mihrab');
    assert.equal(normalizeMushafDesign('glass'), 'glass-focus');
});

test('progress percent is page/604, clamped', () => {
    assert.equal(mushafProgressPercent(1), 0);
    assert.equal(mushafProgressPercent(293), 49);
    assert.equal(mushafProgressPercent(302), 50);
    assert.equal(mushafProgressPercent(604), 100);
    assert.equal(mushafProgressPercent(9999), 100);
    assert.equal(mushafProgressPercent(0), 0);
});

test('setting persisted + validated on desktop, mobile and sync', () => {
    const svc = read('electron/services/settings.service.mjs');
    assert.match(svc, /mushaf_design: 'charcoal-night'/);
    assert.match(svc, /\['madani-print', 'charcoal-night', 'golden-mihrab', 'glass-focus'\]\.includes\(out\.mushaf_design\)/);
    const mobile = read('renderer/src/mobile/settings.js');
    assert.match(mobile, /mushaf_design: 'charcoal-night'/);
    assert.match(mobile, /\['madani-print', 'charcoal-night', 'golden-mihrab', 'glass-focus'\]\.includes\(out\.mushaf_design\)/);
    assert.match(read('renderer/src/lib/sync-core.js'), /'mushaf_design'/);
});

test('Settings: separate design picker and colour picker, neither overwrites the other', () => {
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(settings, /تصميم عرض المصحف/);
    assert.match(settings, /لون المصحف/);
    assert.match(settings, /<MushafDesignPicker/);
    assert.match(settings, /<MushafColorPicker/);
    assert.match(settings, /t\('mushaf_design', d\.value\)/);
    assert.match(settings, /save\('mushaf_color', v\)/);
    // picking a design must not write colour/background any more
    assert.doesNotMatch(settings, /d\.color|d\.background|saveMushafBackground/);
    const picker = read('renderer/src/components/MushafDesignPicker.jsx');
    assert.match(picker, /role="radiogroup" aria-label="تصميم عرض المصحف"/);
    assert.match(picker, /MUSHAF_DESIGNS\.map/);
    assert.match(picker, /data-design=\{design\} data-mushaf=\{color\}/);
});

test('reader applies the design and offers it in panel + colour sheet', () => {
    const page = read('renderer/src/pages/QuranPage.jsx');
    assert.match(page, /normalizeMushafDesign\(settings\?\.mushaf_design\)/);
    assert.equal((page.match(/data-mushaf-design=\{design\}/g) || []).length, 2);
    assert.match(page, /setSetting\('mushaf_design', d\.value\)/);
    assert.doesNotMatch(page, /d\.color|d\.background/);
    assert.equal((page.match(/<MushafDesignPicker/g) || []).length, 2);
});

test('side rails are functional: live data + real actions, never cover the page', () => {
    const page = read('renderer/src/pages/QuranPage.jsx');
    for (const v of MUSHAF_DESIGN_VALUES) {
        assert.match(page, new RegExp(`design === '${v}'`), v);
    }
    assert.match(page, /railSurahNames/);
    assert.match(page, /mushafProgressPercent\(headPage\)/);
    assert.match(page, /setPanel\('index'\)/);
    assert.match(page, /setPanel\('search'\)/);
    assert.match(page, /setPanel\('notes'\)/);
    assert.match(page, /toggleBookmarkFor\(railBookmarkAyah\.s, railBookmarkAyah\.a\)/);
    // rails only when the side void fits them and no panel/sheet is open
    assert.match(page, /const showRails = !panel && !colorOpen && \(stageBox\.w - size\.bookWidth\) \/ 2 >= 178/);
});

test('design CSS covers all four designs + picker previews, text untouched', () => {
    const css = read('renderer/src/styles/mushaf-designs.css');
    for (const v of MUSHAF_DESIGN_VALUES) {
        assert.match(css, new RegExp(`data-mushaf-design="${v}"`), v);
        assert.match(css, new RegExp(`\\.md-preview\\[data-design="${v}"\\]`), `${v} preview`);
    }
    // signature pieces of each previewed design
    assert.match(css, /madani-print"\] \.mr-frame::before/); // double gold frame rosettes
    assert.match(css, /charcoal-night"\] \.mr-rail \.vbar/); // vertical progress
    assert.match(css, /golden-mihrab"\] \.mr-rail \.medal/); // medallion
    assert.match(css, /golden-mihrab"\] \.mr-rail \.ring/); // progress ring
    assert.match(css, /glass-focus"\] \.mr-book \{ gap: 20px/); // separated glass pages
    assert.match(css, /glass-focus"\] \.mr-frame \{ display: none/);
    // rails fade with the chrome only in reading-focus fullscreen;
    // outside it the reader chrome and titlebar stay visible
    assert.match(css, /\.mr-reader\.is-fullscreen\.chrome-hidden \.mr-rail \{ opacity: 0; pointer-events: none; \}/);
    // colour picker stays functional on top of a design
    assert.match(css, /data-mushaf-design\]\[data-mushaf="white"\]/);
    // no text-layout properties are restyled by a design
    assert.doesNotMatch(css, /\.mr-line|\.mr-word|font-size:[^;]*cqw[^;]*;[^}]*\.mr-lines/);
});
