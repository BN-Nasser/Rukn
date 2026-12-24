// Design vs colour separation («تصميم عرض المصحف» ≠ «لون المصحف»):
// Mohamed asked for two independent choices — design picks the
// shape/layout, colour picks the page colour, and every design
// must work with every colour, with previews showing the real
// Quran text and the real tools/icons. These tests lock that in:
// the full 4x5 matrix in CSS tokens, independent persistence
// (including a legacy stored pair), and a real-text preview sample
// taken verbatim from the embedded Quran data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    MUSHAF_DESIGNS, MUSHAF_DESIGN_VALUES, MUSHAF_COLORS, MUSHAF_THEMES,
    normalizeMushafDesign, normalizeMushafColor,
    resolveMushafAppearance, mushafPreviewSample,
} from '../renderer/src/lib/mushaf-qcf.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('all five colours exist with Arabic labels', () => {
    assert.deepEqual(MUSHAF_COLORS, ['dark', 'white', 'sepia', 'blue', 'olive']);
    assert.deepEqual(MUSHAF_THEMES.map((t) => t.label),
        ['داكن', 'أبيض', 'كريمي ذهبي', 'أزرق فاتح', 'زيتوني']);
});

test('design and colour resolve independently; legacy pair is preserved', () => {
    // every combination survives resolution untouched (4 x 5 matrix)
    for (const design of MUSHAF_DESIGN_VALUES) {
        for (const color of MUSHAF_COLORS) {
            assert.deepEqual(
                resolveMushafAppearance({ mushaf_design: design, mushaf_color: color }),
                { design, color },
                `${design} + ${color}`,
            );
        }
    }
    // a pair stored before the split (design wrote its paired colour)
    // keeps BOTH halves exactly as stored — no silent re-pairing
    assert.deepEqual(
        resolveMushafAppearance({ mushaf_design: 'madani-print', mushaf_color: 'sepia' }),
        { design: 'madani-print', color: 'sepia' });
    assert.deepEqual(
        resolveMushafAppearance({ mushaf_design: 'golden-mihrab', mushaf_color: 'dark' }),
        { design: 'golden-mihrab', color: 'dark' });
    // one bad half never resets the other half
    assert.deepEqual(
        resolveMushafAppearance({ mushaf_design: 'glass-focus', mushaf_color: 'junk' }),
        { design: 'glass-focus', color: 'dark' });
    assert.deepEqual(
        resolveMushafAppearance({ mushaf_design: 'junk', mushaf_color: 'olive' }),
        { design: 'charcoal-night', color: 'olive' });
    assert.deepEqual(resolveMushafAppearance(null),
        { design: 'charcoal-night', color: 'dark' });
    // legacy aliases still migrate on each half separately
    assert.equal(normalizeMushafColor('cream'), 'sepia');
    assert.equal(normalizeMushafColor('light'), 'white');
    assert.equal(normalizeMushafDesign('mihrab'), 'golden-mihrab');
});

test('CSS matrix: colour owns page tokens, design owns shape only', () => {
    const css = read('renderer/src/styles/mushaf-designs.css');
    // one canonical colour token block per colour, applying in the
    // reader under ANY design + both picker previews
    const pageBgs = new Set();
    for (const color of MUSHAF_COLORS) {
        const block = new RegExp(
            `\\.mr-reader\\[data-mushaf-design\\]\\[data-mushaf="${color}"\\],[\\s\\S]*?\\{([^}]*)\\}`);
        const m = css.match(block);
        assert.ok(m, `${color} token block`);
        for (const token of ['--page-bg', '--ink', '--gold', '--banner-bg', '--banner-ink']) {
            assert.ok(m[1].includes(`${token}:`), `${color} defines ${token}`);
        }
        pageBgs.add(m[1].match(/--page-bg:\s*([^;]+);/)[1]);
        assert.ok(css.includes(`.md-preview[data-mushaf="${color}"]`),
            `${color} tints the design preview`);
        assert.ok(css.includes(`.mr-theme-preview[data-mushaf="${color}"]`),
            `${color} tints the colour card`);
    }
    assert.equal(pageBgs.size, 5, 'five visibly different page colours');
    // design blocks define accent/chrome only — never page tokens,
    // so no design can override the chosen colour
    for (const design of MUSHAF_DESIGN_VALUES) {
        const m = css.match(new RegExp(
            `\\.mr-reader\\[data-mushaf-design="${design}"\\] \\{([^}]*)\\}`));
        assert.ok(m, `${design} token block`);
        assert.ok(m[1].includes('--design-accent:'), `${design} accent`);
        for (const token of ['--page-bg', '--ink:', '--gold:', '--banner-']) {
            assert.ok(!m[1].includes(token), `${design} must not set ${token}`);
        }
    }
    // no paired-colour override rules left (sepia-only-in-dark-designs etc.)
    assert.doesNotMatch(css, /data-mushaf-design="(madani-print|charcoal-night|golden-mihrab|glass-focus)"\]\[data-mushaf=/);
});

test('preview sample is verbatim ayat from the embedded Quran data', () => {
    const quran = JSON.parse(read('resources/data/quran.json'));
    const sample = mushafPreviewSample(quran);
    const verse = (s, a) => quran.find((x) => x.Number === s)
        .Array_Verses[0].find((v) => v.id === a).ar;
    assert.equal(sample.basmala, verse(1, 1));
    assert.deepEqual(sample.right.map((x) => x.n), [1, 2]);
    assert.deepEqual(sample.left.map((x) => x.n), [3, 4, 5]);
    for (const { n, text } of [...sample.right, ...sample.left]) {
        assert.equal(text, verse(2, n), `2:${n} verbatim`);
        assert.ok(text.length > 0);
    }
    // missing/corrupt data yields empty text, never invented text
    assert.deepEqual(mushafPreviewSample(null),
        { basmala: '', right: [{ n: 1, text: '' }, { n: 2, text: '' }],
          left: [{ n: 3, text: '' }, { n: 4, text: '' }, { n: 5, text: '' }] });
});

test('design preview shows real text + real icons, no placeholder lines', () => {
    const picker = read('renderer/src/components/MushafDesignPicker.jsx');
    // real ayat text rendered from the sample, in the mushaf font
    assert.match(picker, /sample\.basmala/);
    assert.match(picker, /sample\.right/);
    assert.match(picker, /sample\.left/);
    assert.match(picker, /md-plaque/);
    // the reader's real tool icons appear in the miniature
    for (const icon of ['List', 'Search', 'Bookmark', 'NotebookPen', 'Palette', 'Settings2']) {
        assert.match(picker, new RegExp(`<${icon} ?/>`), `${icon} in preview`);
    }
    // each design's own rails are miniaturised
    for (const rail of ['md-rail-card', 'md-tool', 'md-medal', 'md-ring', 'md-gchip', 'md-vbar']) {
        assert.ok(picker.includes(rail), `${rail} rail`);
    }
    const css = read('renderer/src/styles/mushaf-designs.css');
    // the old grey placeholder lines are gone from the preview pages
    const previewCss = css.slice(css.indexOf('Design picker'));
    assert.doesNotMatch(previewCss, /\.md-page::before/);
    assert.match(previewCss, /\.md-text \{[^}]*font-family: var\(--font-mushaf\)/);
    assert.match(previewCss, /\.md-page \{[^}]*background: linear-gradient\([^}]*var\(--page-bg\)/);
});

test('colour picker is shared and lists every colour', () => {
    const picker = read('renderer/src/components/MushafColorPicker.jsx');
    assert.match(picker, /MUSHAF_THEMES\.map/);
    assert.match(picker, /role="radiogroup" aria-label="لون المصحف"/);
    assert.match(picker, /data-mushaf=\{value\}/);
    assert.match(picker, /sample\.basmala/);
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    const page = read('renderer/src/pages/QuranPage.jsx');
    assert.match(settings, /from '..\/components\/MushafColorPicker'/);
    assert.match(page, /from '..\/components\/MushafColorPicker'/);
    // design previews are tinted with the current colour everywhere
    assert.match(settings, /<MushafDesignPicker[\s\S]*?color=\{normalizeMushafColor\(settings\.mushaf_color\)\}/);
    assert.equal((page.match(/<MushafDesignPicker[^>]*color=\{tint\}/g) || []).length, 2);
    // the old "fine-tuning on top of the design" wording is gone
    assert.doesNotMatch(page, /تعديل فوق التصميم/);
    assert.doesNotMatch(settings, /فوق التصميم/);
});

test('persistence keys unchanged (saved design + colour survive)', () => {
    for (const rel of ['electron/services/settings.service.mjs', 'renderer/src/mobile/settings.js']) {
        const src = read(rel);
        assert.match(src, /mushaf_color: 'dark'/, rel);
        assert.match(src, /mushaf_design: 'charcoal-night'/, rel);
        assert.match(src, /\['dark', 'white', 'sepia', 'blue', 'olive'\]\.includes\(out\.mushaf_color\)/, rel);
    }
    const sync = read('renderer/src/lib/sync-core.js');
    assert.match(sync, /'mushaf_color'/);
    assert.match(sync, /'mushaf_design'/);
    // designs themselves carry no colour/background pairing any more
    for (const d of MUSHAF_DESIGNS) {
        assert.deepEqual(Object.keys(d).sort(), ['desc', 'label', 'value']);
    }
});
