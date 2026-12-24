// Ornate surah banner («برواز أسماء السور», PR #19) in previews:
// Mohamed, 2026-12-24 — «هو فين البرواز اللي احنا عاملينه بتاع
// الأسماء السابقة»: the mushaf colour preview cards showed a plain
// rounded rectangle with «سورة البقرة» instead of the ornate banner.
// These tests lock in ONE shared SurahPlaque component used by the
// reader pages AND every colour preview card (all five colours, in
// both Settings and the reader sheet, which share MushafColorPicker),
// tinted per colour by the --banner-* tokens — never a plain box.
// Clean previews (Mohamed, later 2026-12-24): the colour cards show
// that ornate frame EMPTY — no «سورة البقرة», no surah name at all —
// while the reader pages keep the real name inside the banner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MUSHAF_COLORS } from '../renderer/src/lib/mushaf-qcf.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the shared banner is the ornate PR #19 plaque, not a plain box', () => {
    const banner = read('renderer/src/components/SurahBanner.jsx');
    assert.match(banner, /export default function SurahPlaque/);
    assert.match(banner, /viewBox="0 0 880 88"/);
    // interlace panel, crescent, 8-petal rosette, pointed cartouche
    assert.match(banner, /mr-banner-side/);
    assert.match(banner, /mr-banner-crescent/);
    assert.match(banner, /mr-banner-petal/);
    assert.match(banner, /mr-banner-cartouche/);
    assert.match(banner, /translate\(880 0\) scale\(-1 1\)/); // mirrored side
});

test('colour previews render the ornate banner for all five colours', () => {
    assert.deepEqual(MUSHAF_COLORS, ['dark', 'white', 'sepia', 'blue', 'olive']);
    const picker = read('renderer/src/components/MushafColorPicker.jsx');
    assert.match(picker, /import SurahPlaque from '\.\/SurahBanner';/);
    // rendered inside the MUSHAF_THEMES map => one banner per colour card
    const mapAt = picker.indexOf('MUSHAF_THEMES.map');
    const plaqueAt = picker.indexOf('<SurahPlaque');
    assert.ok(mapAt >= 0 && plaqueAt > mapAt, 'plaque inside the colour map');
    assert.match(picker, /data-mushaf=\{value\}/); // per-colour token scope
    // the plain rectangle is gone
    assert.doesNotMatch(picker, /mr-theme-banner/);
});

test('reader pages use the same shared banner (no local duplicate)', () => {
    const page = read('renderer/src/pages/QuranPage.jsx');
    assert.match(page, /import SurahPlaque from '\.\.\/components\/SurahBanner';/);
    assert.match(page, /<SurahPlaque name=\{name\}/);
    assert.doesNotMatch(page, /function BannerSide/);
    assert.doesNotMatch(page, /function SurahPlaque/);
});

test('every colour tints the preview banner via --banner-* tokens', () => {
    const css = read('renderer/src/styles/mushaf-designs.css');
    for (const color of MUSHAF_COLORS) {
        const scope = new RegExp(
            `\\.mr-theme-preview\\[data-mushaf="${color}"\\] \\{[^}]*--banner-bg:[^}]*--banner-gold:[^}]*--banner-ink:`,
        );
        assert.match(css, scope, `${color} banner tokens`);
    }
    // card-size stroke boost so the ornament stays readable, and the
    // old plain-box banner styles are gone
    assert.match(css, /\.mr-theme-plaque \.mr-banner-line \{ stroke-width:/);
    assert.doesNotMatch(css, /\.mr-theme-banner \{/);
});

test('colour preview banner is the ornate frame EMPTY — no surah name', () => {
    const picker = read('renderer/src/components/MushafColorPicker.jsx');
    // empty name passed to the shared plaque, inside the colour map
    assert.match(picker, /<SurahPlaque name="" variant="madani"\s+className="mr-theme-plaque" decorative \/>/);
    // no surah name text anywhere in the colour cards (head included)
    assert.doesNotMatch(picker, /البقرة|الفاتحة|سورة [\u0600-\u06FF]/);
    // the banner component renders its name text ONLY when named,
    // so an empty name leaves the cartouche/frame empty
    const banner = read('renderer/src/components/SurahBanner.jsx');
    assert.match(banner, /const named = Boolean\(name/);
    assert.match(banner, /\{named \? \(\s*<text[^>]*className="mr-plaque-name"/);
    assert.match(banner, /decorative \|\| !named/);
    // frame geometry still fully drawn when empty
    for (const part of ['mr-banner-cartouche', 'mr-banner-crescent', 'mr-banner-petal', 'mr-plaque-fill']) {
        assert.ok(banner.includes(part), `${part} frame kept`);
    }
    // reader unchanged: real name still passed and rendered
    const page = read('renderer/src/pages/QuranPage.jsx');
    assert.match(page, /<SurahPlaque name=\{name\} variant=\{style === 'gold' \? 'gold' : 'madani'\} \/>/);
});
