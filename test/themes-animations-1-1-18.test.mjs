/* Rukn 1.1.18 — premium themes + view animations.
 *
 * Research first (MOHAMED, 2026-12-01): popular Quran apps offer
 * night/sepia/gold reading themes — eQuran has 6 schemes × light/dark
 * (Emerald, Sapphire, Purple, Sepia, Black-AMOLED, Ruby); Al-Qur'an
 * al-Kareem has 9 bespoke themes (OLED Black, Dark Luxury, Mocha
 * Night, Vintage Sepia, Golden Glint, Classic Light); Muslim Pro /
 * iQuran offer night mode + sepia + gold accents. Rukn improves on
 * them: 16 themes (the original 8 + 8 new premium ones), higher text
 * contrast than the originals, a distinct gold kept in every dark
 * theme, and a live preview swatch per theme — plus a user-chosen
 * animation style (fade / slide / zoom / page-turn / gold shimmer /
 * none) that applies app-wide to theme switching and page transitions.
 * Desktop only; nothing here touches mobile or any store. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { APP_COLOR_THEMES, APP_COLOR_THEME_KEYS } from '../renderer/src/lib/app-themes.js';
import { ANIMATIONS, ANIMATION_KEYS, normalizeAnimation, animationLabel, applyAnimation } from '../renderer/src/lib/app-animations.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const themeCss = read('renderer/src/styles/theme.css');
const settingsPage = read('renderer/src/pages/SettingsPage.jsx');
const appJsx = read('renderer/src/App.jsx');
const syncJs = read('renderer/src/lib/sync.js');

/* WCAG contrast: relative luminance + ratio, same maths browsers use. */
function luminance(hex) {
    const c = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => {
        const v = parseInt(c.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}
function themeBlock(key) {
    const m = themeCss.match(new RegExp(`:root\\[data-theme="${key}"\\] \\{([\\s\\S]*?)\\n\\}`, 'm'));
    assert.ok(m, `theme.css missing :root[data-theme="${key}"]`);
    return m[1];
}
function varOf(block, name) {
    const m = block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
    return m ? m[1] : null;
}

/* --- 1. the registry: 16 themes, unique, with label + live swatch --- */

test('1.1.18 themes: 16 premium themes (8 original + 8 new), unique keys', () => {
    assert.equal(APP_COLOR_THEMES.length, 16);
    assert.equal(new Set(APP_COLOR_THEME_KEYS).size, 16);
    for (const t of APP_COLOR_THEMES) {
        assert.ok(t.label && t.label.length >= 2, t.value + ' needs an Arabic label');
        assert.match(t.swatch, /^linear-gradient\(135deg, #[0-9a-f]{6} 55%, #[0-9a-f]{6} 55%\)$/, t.value + ' needs a live preview swatch');
    }
    for (const v of ['royal-gold', 'oled', 'emerald-night', 'sapphire', 'ivory', 'rose-gold', 'mocha', 'sepia']) {
        assert.ok(APP_COLOR_THEME_KEYS.includes(v), 'missing new theme ' + v);
    }
});

/* --- 2. every theme has a full CSS block with all variables --- */

test('1.1.18 themes: every theme key has a complete :root[data-theme] block', () => {
    const required = ['bg', 'surface', 'surface-2', 'surface-3', 'text', 'text-2', 'muted', 'accent', 'accent-2', 'gold', 'border', 'titlebar-bg', 'overlay', 'scrollbar'];
    for (const key of APP_COLOR_THEME_KEYS) {
        const block = themeBlock(key);
        for (const v of required) assert.ok(block.includes(`--${v}:`), `${key} missing --${v}`);
        assert.match(block, /color-scheme: (light|dark);/, key + ' needs a color-scheme');
    }
});

/* --- 3. readability: text contrast ≥ 4.5 on every theme --- */

test('1.1.18 themes: main text contrast ≥ 4.5 and secondary text ≥ 3 on every theme', () => {
    for (const key of APP_COLOR_THEME_KEYS) {
        const block = themeBlock(key);
        const bg = varOf(block, 'bg');
        const text = varOf(block, 'text');
        const text2 = varOf(block, 'text-2');
        assert.ok(bg && text && text2, key + ' needs --bg/--text/--text-2 hex values');
        assert.ok(contrast(text, bg) >= 4.5, `${key}: text/bg contrast ${contrast(text, bg).toFixed(2)} < 4.5`);
        assert.ok(contrast(text2, bg) >= 3, `${key}: text-2/bg contrast ${contrast(text2, bg).toFixed(2)} < 3`);
    }
});

/* --- 4. App.jsx applies the theme + the animation --- */

test('1.1.18 themes: App.jsx applies all 16 themes and the animation setting', () => {
    assert.match(appJsx, /APP_COLOR_THEME_KEYS/);
    assert.match(appJsx, /applyAnimation\(settings && settings\.animation_style\)/);
    assert.match(appJsx, /from '\.\/lib\/app-animations'/);
});

/* --- 5. Settings shows all themes + the animation picker --- */

test('1.1.18 themes: Settings uses the shared theme registry and offers the animation picker', () => {
    assert.match(settingsPage, /APP_COLOR_THEMES/);
    assert.match(settingsPage, /حركة التنقل/);
    assert.match(settingsPage, /ANIMATIONS\.map\(\(a\) =>/);
    assert.match(settingsPage, /t\('animation_style', a\.key\)/);
    assert.match(settingsPage, /normalizeAnimation\(settings\.animation_style\)/);
});

/* --- 6. animations: 6 options incl. none; normalize + labels --- */

test('1.1.18 animations: six styles including a real "no animation" choice', () => {
    assert.deepEqual(ANIMATION_KEYS, ['fade', 'slide', 'zoom', 'page-turn', 'shimmer', 'none']);
    for (const a of ANIMATIONS) assert.ok(a.label && a.desc, a.key + ' needs label + desc');
    assert.equal(normalizeAnimation('none'), 'none');
    assert.equal(normalizeAnimation('PAGE-TURN'), 'page-turn');
    assert.equal(normalizeAnimation('bogus'), 'fade');
    assert.equal(normalizeAnimation(''), 'fade');
    assert.equal(animationLabel('zoom'), 'تكبير خفيف');
    assert.equal(animationLabel('none'), 'بدون حركة');
    assert.equal(applyAnimation('slide'), 'slide');
});

/* --- 7. CSS: keyframes + per-animation selectors, none disables --- */

test('1.1.18 animations: keyframes and data-animation selectors exist in theme.css', () => {
    for (const k of ['ruknFadeIn', 'ruknSlideIn', 'ruknZoomIn', 'ruknPageTurn', 'ruknShimmerGlow']) {
        assert.match(themeCss, new RegExp(`@keyframes ${k} \\{`), 'missing keyframe ' + k);
    }
    for (const key of ANIMATION_KEYS) {
        assert.ok(themeCss.includes(`:root[data-animation="${key}"]`), 'missing data-animation selector for ' + key);
    }
    assert.match(themeCss, /:root\[data-animation="none"\] \.page,\n:root\[data-animation="none"\] \.fade-in \{ animation: none; \}/);
    assert.match(themeCss, /transition: background-color var\(--t-med\), color var\(--t-med\)/);
});

/* --- 8. the animation choice syncs across devices --- */

test('1.1.18 animations: animation_style is a syncable setting', () => {
    assert.match(syncJs, /'animation_style',/);
});
