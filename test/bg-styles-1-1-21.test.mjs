/* Rukn 1.1.21 — premium Islamic background styles (نقوش الخلفية).
 * Keeps lib/app-bg-styles.js self-consistent: the picker list, the
 * normalizer, the variant resolver and the SVG builders must all agree,
 * and every style must produce a valid, URL-safe SVG data URI for both
 * dark and light variants. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    BG_STYLES,
    BG_STYLE_KEYS,
    DEFAULT_BG_STYLE,
    normalizeBgStyle,
    bgStyleLabel,
    bgStyleVariant,
    buildBgStyleVars,
} from '../renderer/src/lib/app-bg-styles.js';

test('bg styles: exactly the chosen 7, star first and default', () => {
    assert.deepEqual(BG_STYLE_KEYS, ['star', 'arabesque', 'plain', 'kufic', 'zellige', 'muqarnas', 'andalusian']);
    assert.equal(BG_STYLES[0].key, 'star');
    assert.equal(DEFAULT_BG_STYLE, 'star');
    for (const s of BG_STYLES) {
        assert.ok(s.label && s.desc && s.swatch, `style ${s.key} needs picker metadata`);
    }
});

test('bg styles: normalize falls back to star for unknown/empty', () => {
    assert.equal(normalizeBgStyle('star'), 'star');
    assert.equal(normalizeBgStyle('Zellige'), 'zellige');
    assert.equal(normalizeBgStyle('nope'), 'star');
    assert.equal(normalizeBgStyle(''), 'star');
    assert.equal(normalizeBgStyle(undefined), 'star');
    assert.equal(bgStyleLabel('zellige'), 'زليج مغربي');
    assert.equal(bgStyleLabel('nope'), 'نجمة إسلامية');
});

test('bg styles: variant follows the effective theme darkness', () => {
    assert.equal(bgStyleVariant('gold-dark', 'night'), 'dark');
    assert.equal(bgStyleVariant('emerald', 'night'), 'dark');
    assert.equal(bgStyleVariant('light', 'night'), 'light');
    assert.equal(bgStyleVariant('sepia', 'night'), 'light');
    assert.equal(bgStyleVariant('ivory', 'night'), 'light');
    assert.equal(bgStyleVariant('sand', 'night'), 'light');
    assert.equal(bgStyleVariant('gold-dark', 'day'), 'light', 'day mode forces the light variant');
    assert.equal(bgStyleVariant('light', 'glass'), 'dark', 'glass mode forces the dark variant');
    assert.equal(bgStyleVariant('light', undefined), 'light', 'unknown mode falls back to night, theme decides');
});

test('bg styles: every patterned style builds a valid SVG data URI, both variants', () => {
    for (const key of BG_STYLE_KEYS) {
        for (const variant of ['dark', 'light']) {
            const vars = buildBgStyleVars(key, variant);
            if (key === 'plain') {
                assert.equal(vars, null, 'plain keeps the original dots');
                continue;
            }
            assert.ok(vars, `${key}/${variant} builds vars`);
            assert.match(vars['--bg-art'], /^url\("data:image\/svg\+xml,/);
            assert.match(vars['--bg-tile'], /^\d+px$/);
            assert.ok(vars['--bg-tint'].startsWith('linear-gradient('), `${key}/${variant} tint`);
            const svg = decodeURIComponent(vars['--bg-art'].slice('url("data:image/svg+xml,'.length, -2));
            assert.ok(svg.startsWith('<svg xmlns='), `${key}/${variant} decodes to SVG`);
            assert.ok(svg.includes('stroke="rgba('), `${key}/${variant} carries the ornament colour`);
            assert.ok(!svg.includes('#'), `${key}/${variant} has no unencoded '#' that would break the URI`);
        }
    }
});
