// Design vs colour separation («تصميم عرض المصحف» ≠ «لون المصحف»):
// Mohamed asked for two independent choices — design picks the
// shape/layout, colour picks the page colour, and every design
// must work with every colour, with previews showing the design
// layout (elegant line placeholders + ayah-end rings, NO Quranic
// text — Mohamed, 2026-12-24) and the real tools/icons. These
// tests lock that in: the full 4x5 matrix in CSS tokens,
// independent persistence (including a legacy stored pair), and
// text-free preview cards tinted by the chosen colour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    MUSHAF_DESIGNS, MUSHAF_DESIGN_VALUES, MUSHAF_COLORS, MUSHAF_THEMES,
    normalizeMushafDesign, normalizeMushafColor,
    resolveMushafAppearance,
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

test('preview cards carry no Quranic text — line placeholders only', () => {
    const design = read('renderer/src/components/MushafDesignPicker.jsx');
    const color = read('renderer/src/components/MushafColorPicker.jsx');
    const lines = read('renderer/src/components/MushafPreviewLines.jsx');
    const page = read('renderer/src/pages/QuranPage.jsx');
    const qcf = read('renderer/src/lib/mushaf-qcf.js');
    // no sample plumbing anywhere: pickers never receive ayat text
    for (const src of [design, color, page, qcf]) {
        assert.doesNotMatch(src, /mushafPreviewSample|mushafSample|pickerSample/);
    }
    assert.doesNotMatch(design, /sample\.|md-text|md-basmala|md-ayah/);
    assert.doesNotMatch(color, /sample\.|mr-theme-sample|mr-theme-basmala/);
    // both pickers render the shared line placeholders + basmala rule
    for (const src of [design, color]) {
        assert.match(src, /from '.\/MushafPreviewLines'/);
        assert.match(src, /<MushafPreviewLines rows=\{PREVIEW_LINE_ROWS[.\[]/);
        assert.match(src, /<PreviewBasmalaLine \/>/);
    }
    // design spread uses both pages, colour card the single page
    assert.match(design, /PREVIEW_LINE_ROWS\[side\]/);
    assert.match(color, /PREVIEW_LINE_ROWS\.single/);
    // the placeholder rows: varying widths, some ayah-end markers,
    // and no Arabic verse text hiding in the pattern data
    for (const key of ['right', 'left', 'single']) {
        assert.match(lines, new RegExp(`${key}: \\[`));
    }
    assert.match(lines, /mpl-end/);
    assert.match(lines, /mpl-diamond/);
    const widths = [...lines.matchAll(/\{ w: (\d+)(?:, end: (\d+))? \}/g)];
    assert.ok(widths.length >= 20, 'enough placeholder rows');
    assert.ok(new Set(widths.map((m) => m[1])).size >= 8, 'varying widths');
    assert.ok(widths.filter((m) => m[2]).length >= 5, 'ayah-end markers');
    for (const m of widths) {
        const w = Number(m[1]);
        assert.ok(w >= 40 && w <= 100, `row width ${w}`);
    }
    // lines + rings are drawn from the colour tokens, so changing
    // «لون المصحف» recolours every preview card
    const css = read('renderer/src/styles/mushaf-designs.css');
    assert.match(css, /\.mpl-bar \{[^}]*var\(--ink\)/);
    assert.match(css, /\.mpl-end \{[^}]*var\(--gold\)/);
    assert.match(css, /\.mpl-basmala \.mpl-rule \{[^}]*var\(--gold\)/);
    assert.doesNotMatch(css, /\.md-text|\.md-basmala/);
});

test('design preview shows real icons, banner shape and side rails', () => {
    const picker = read('renderer/src/components/MushafDesignPicker.jsx');
    assert.match(picker, /md-plaque/);
    assert.match(picker, /data-design=\{design\} data-mushaf=\{color\}/);
    // the reader's real tool icons appear in the miniature
    for (const icon of ['List', 'Search', 'Bookmark', 'NotebookPen', 'Palette', 'Settings2']) {
        assert.match(picker, new RegExp(`<${icon} ?/>`), `${icon} in preview`);
    }
    // each design's own rails are miniaturised
    for (const rail of ['md-rail-card', 'md-tool', 'md-medal', 'md-ring', 'md-gchip', 'md-vbar']) {
        assert.ok(picker.includes(rail), `${rail} rail`);
    }
    const css = read('renderer/src/styles/mushaf-designs.css');
    const previewCss = css.slice(css.indexOf('Design picker'));
    assert.match(previewCss, /\.md-page \{[^}]*background: linear-gradient\([^}]*var\(--page-bg\)/);
});

test('colour picker is shared and lists every colour', () => {
    const picker = read('renderer/src/components/MushafColorPicker.jsx');
    assert.match(picker, /MUSHAF_THEMES\.map/);
    assert.match(picker, /role="radiogroup" aria-label="لون المصحف"/);
    assert.match(picker, /data-mushaf=\{value\}/);
    // ornate surah banner (shared SurahPlaque), never a plain box
    assert.match(picker, /<SurahPlaque[^>]*mr-theme-plaque/);
    assert.doesNotMatch(picker, /mr-theme-banner/);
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

test('design preview carries no surah names — shape and lines only', () => {
    // Mohamed, 2026-12-24: «تشيل أسماء الصور من التخمين التصاميم» —
    // the design cards show layout, icons, rails and the banner
    // SHAPE, never a surah name; the named ornate banner belongs
    // to the colour previews (see mushaf-surah-banner.test.mjs).
    const picker = read('renderer/src/components/MushafDesignPicker.jsx');
    assert.doesNotMatch(picker, /البقرة|الفاتحة|سورة [؀-ۿ]/);
    assert.doesNotMatch(picker, /SurahPlaque|SurahBanner/);
    // the banner shape + name slots remain as soft gold rules
    assert.match(picker, /md-plaque-line/);
    assert.ok((picker.match(/md-name-line/g) || []).length >= 5,
        'name slots in page head, rails, chip and top bar');
    const css = read('renderer/src/styles/mushaf-designs.css');
    assert.match(css, /\.md-name-line \{[^}]*var\(--gold\)/);
    assert.match(css, /\.md-plaque \.md-plaque-line \{[^}]*var\(--banner-ink\)/);
    // colour preview KEEPS the named ornate banner
    const color = read('renderer/src/components/MushafColorPicker.jsx');
    assert.match(color, /<SurahPlaque name="البقرة"/);
});
