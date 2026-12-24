import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = read('renderer/src/styles/theme.css');

/* Theme changes every surface: feature/scene/reader tokens exist for the
 * light family (cream paper + emerald ink) and the dark defaults keep the
 * original emerald hero, so no hero stays dark in a light theme. */
test('theme surfaces: light/sand own cream feature tokens, dark keeps emerald', () => {
    for (const name of ['light', 'sand']) {
        const block = css.match(new RegExp(`:root\\[data-theme="${name}"\\] \\{([\\s\\S]*?)\\n\\}`))[1];
        assert.match(block, /--feature-bg:[^;]*#fffaf0/, `${name} hero is cream paper`);
        assert.match(block, /--feature-text: #0b3d2e/, `${name} hero ink is deep emerald`);
        assert.match(block, /--reader-bg:[^;]*#fffaf0/, `${name} full-screen readers are cream`);
        assert.match(block, /--rukn-gold-bright: #7a5c0a/, `${name} gold deepens for cream contrast`);
    }
    assert.match(css, /--feature-bg: radial-gradient\(75% 120% at 50% -30%, rgba\(231,196,106,\.2\)[^;]*rgba\(11,61,46,\.88\)/,
        'dark default hero gradient unchanged');
    for (const name of ['midnight', 'teal', 'rose']) {
        const block = css.match(new RegExp(`:root\\[data-theme="${name}"\\] \\{([\\s\\S]*?)\\n\\}`))[1];
        assert.match(block, /--feature-bg:/, `${name} hero follows its own hue`);
    }
});

test('theme surfaces: heroes/readers/sidebar use tokens, not hard dark colours', () => {
    for (const sel of ['.premium-header {', '.prayer-hero {', '.home-next-prayer {']) {
        const i = css.indexOf(sel);
        assert.ok(i >= 0, sel);
        assert.match(css.slice(i, i + 700), /var\(--feature-/, `${sel} uses feature tokens`);
    }
    assert.match(css, /\.adhkar-reader \{[^}]*background:var\(--reader-bg\)/);
    assert.match(css, /\.book-reader\{[^}]*background:var\(--reader-bg\)/);
    assert.match(css, /\.kh-hero-shade \{[^}]*background: var\(--scene-shade\)/);
    assert.match(css, /\.sidebar \{\s*background: var\(--sidebar-tint\), var\(--surface\)/);
    assert.doesNotMatch(css, /\.premium-header \{[^}]*rgba\(11,61,46/);
    assert.doesNotMatch(css, /\.prayer-hero \{[^}]*rgba\(11,61,46/);
});

test('theme surfaces: sand is a light theme everywhere (window + mushaf sync)', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /bridge\.win\.theme\(!\['light', 'sand', 'ivory-mushaf', 'desert-terracotta'\]\.includes\(name\)\)/);
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(settings, /lightTheme && \(settings\.mushaf_color \|\| 'dark'\) === 'dark'\) save\('mushaf_color', 'sepia'\)/);
    assert.match(settings, /!lightTheme && settings\.mushaf_color === 'sepia'\) save\('mushaf_color', 'dark'\)/);
});
