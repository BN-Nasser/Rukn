import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOME_HEROES, DEFAULT_HOME_HERO, normalizeHomeHero } from '../renderer/src/lib/home-hero.js';
import { WALLPAPERS } from '../renderer/src/lib/wallpapers.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('home hero: seven distinct labelled options, safe resolver', () => {
    assert.equal(HOME_HEROES.length, 7);
    assert.equal(new Set(HOME_HEROES.map((h) => h.key)).size, 7);
    assert.equal(new Set(HOME_HEROES.map((h) => h.label)).size, 7);
    assert.equal(DEFAULT_HOME_HERO, 'mihrab-lantern');
    for (const h of HOME_HEROES) assert.equal(normalizeHomeHero(h.key), h.key);
    for (const bad of ['', null, undefined, 'bogus', 'calm-time', 42]) {
        assert.equal(normalizeHomeHero(bad), DEFAULT_HOME_HERO, String(bad));
    }
});

test('home hero: every option has its own scene composition (not a recolor)', () => {
    const src = read('renderer/src/components/HeroScenes.jsx');
    const names = new Set();
    for (const { key } of HOME_HEROES) {
        const m = src.match(new RegExp(`'?${key}'?:\\s*(Scene\\w+)`));
        assert.ok(m, `no scene mapped for ${key}`);
        assert.ok(!names.has(m[1]), `${key} reuses scene ${m[1]}`);
        names.add(m[1]);
        assert.match(src, new RegExp(`function ${m[1]}\\(`), `missing ${m[1]}`);
    }
    const bodies = [...names].map((name) => {
        const start = src.indexOf(`function ${name}(`);
        const next = src.indexOf('\nfunction ', start + 1);
        return src.slice(start, next === -1 ? undefined : next)
            .replace(/#[0-9A-Fa-f]{3,8}/g, '#C').replace(/\s+/g, ' ');
    });
    assert.equal(new Set(bodies).size, bodies.length, 'two hero scenes identical modulo colors');
    /* theme-aware: every design owns a dark AND a light-cream palette */
    for (const { key } of HOME_HEROES) {
        const block = src.slice(src.indexOf(`'${key}'`) >= 0 ? src.indexOf(`'${key}'`) : src.indexOf(`${key}:`));
        assert.ok(block.includes('dark:'), `${key} missing dark palette`);
        assert.ok(block.includes('light:'), `${key} missing light palette`);
    }
    assert.ok(src.includes('#fffaf0') || src.includes('#fdf6e3'), 'cream light palette missing');
});

test('home hero: persisted setting on desktop + mobile, synced, settings picker only', () => {
    for (const p of ['electron/services/settings.service.mjs', 'renderer/src/mobile/settings.js']) {
        const src = read(p);
        assert.ok(src.includes("home_hero_bg: 'mihrab-lantern'"), `${p} default missing`);
        for (const { key } of HOME_HEROES) assert.ok(src.includes(`'${key}'`), `${p} allowlist missing ${key}`);
    }
    assert.ok(read('renderer/src/lib/sync-core.js').includes("'home_hero_bg'"), 'sync allowlist missing');
    assert.ok(read('renderer/src/lib/drive-core.js').includes('home_hero_bg'), 'drive backgrounds missing');
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes('خلفية هيرو الرئيسية'), 'settings hero picker missing');
    assert.ok(settings.includes("t('home_hero_bg', key)"), 'settings pick not persisted');
    assert.ok(settings.includes('HeroBackgroundPicker'), 'settings hero picker component missing');
    const home = read('renderer/src/pages/Home.jsx');
    assert.ok(!home.includes('HeroBackgroundPicker'), 'hero picker must not be on Home');
    assert.ok(!home.includes('heroPickerOpen'), 'home hero picker state must be gone');
    assert.ok(!home.includes('خلفية الهيرو'), 'home hero picker toggle must be gone');
    assert.ok(!home.includes('hero-picker-card'), 'home hero picker panel must be gone');
    assert.ok(home.includes('heroBg={normalizeHomeHero(settings && settings.home_hero_bg)}'), 'saved hero choice not rendered on Home');
    assert.ok(!home.includes('search-shell'), 'home search bar must not return');
    const titlebar = read('renderer/src/components/Titlebar.jsx');
    assert.ok(titlebar.includes("route.path === '/' ? null"), 'titlebar search must hide on Home');
    assert.ok(titlebar.includes('titlebar-search'), 'titlebar search kept off Home');
});

test('home hero: next prayer integrated into the hero frame, no separate card (chips, no side list/progress)', () => {
    const home = read('renderer/src/pages/Home.jsx');
    assert.ok(home.includes('NextPrayerPanel'), 'next-prayer block missing');
    assert.ok(home.includes('الصلاة التالية'), 'reference label missing');
    assert.ok(home.includes('كل المواقيت'), 'reference all-times pill missing');
    assert.ok(home.includes("navigate('/prayer')"), 'all-times pill must open prayer tab');
    assert.ok(home.includes('المتبقي '), 'reference countdown label missing');
    assert.ok(!home.includes('المتبقي على الأذان'), 'old countdown wording must not return');
    /* Mohamed's latest instruction (reference image): today's five
       times as outlined pill chips under the countdown. */
    assert.ok(home.includes('hnp-today'), 'today chips row missing');
    assert.ok(home.includes('hnp-chip'), 'today chip missing');
    assert.ok(home.includes('nextChip'), 'next-chip highlight missing');
    /* Mohamed explicitly rejected this shape */
    assert.ok(!home.includes('TodayTimesPanel'), 'side today-times panel must not return');
    assert.ok(!home.includes('hnp-progress'), 'interval progress bar must not return');
    assert.ok(!home.includes('انقضى'), 'interval progress caption must not return');
    assert.ok(home.includes('heroBg={normalizeHomeHero'), 'hero background not wired');
    assert.ok(home.includes("['light', 'sand', 'ivory-mushaf', 'desert-terracotta']"), 'light-theme hero variant not wired');
    const header = read('renderer/src/components/PremiumHeader.jsx');
    assert.ok(header.includes('HeroScene'), 'header does not render the hero scene');
    assert.ok(header.includes('data-hero'), 'header data-hero missing');
    const css = read('renderer/src/styles/theme.css');
    assert.match(css, /\.hero-picker \{[^}]*display: flex; flex-wrap: wrap;/s);
    /* Mohamed: next-prayer content directly inside the main hero
     * frame — NO separate card/rectangle/frame around it. Pill chips
     * and the all-times pill stay; the block itself is frameless. */
    const card = css.slice(css.indexOf('next prayer integrated into the hero frame'));
    assert.ok(card.includes('.home-next-prayer'), 'integrated next-prayer CSS missing');
    const block = card.match(/\.home-next-prayer \{[^}]*\}/s)[0];
    assert.match(block, /border: none;/);
    assert.match(block, /border-radius: 0;/);
    assert.match(block, /background: transparent;/);
    assert.match(block, /box-shadow: none;/);
    assert.ok(!block.includes('var(--feature-bg)'), 'separate card background must not return');
    assert.ok(!block.includes('var(--feature-panel)'), 'separate panel background must not return');
    /* no frameless regression anywhere the class is styled */
    for (const m of css.matchAll(/\.home-next-prayer \{([^}]*)\}/g)) {
        assert.ok(!/border:\s*1px/.test(m[1]), 'next-prayer border must not return');
        assert.ok(!/background:\s*var\(--feature/.test(m[1]), 'next-prayer panel fill must not return');
        assert.ok(!/box-shadow:(?!\s*none\b)/.test(m[1]), 'next-prayer shadow must not return');
    }
    assert.match(card, /\.hnp-chip \{[^}]*border-radius: 999px;/s);
    assert.match(card, /\.hnp-chip\.on \{[^}]*var\(--feature-gold\)/s);
    assert.ok(!css.includes('.home-today-times'), 'dead today-times CSS left behind');
    assert.match(card, /\.hnp-all \{[^}]*border-radius: 999px;/s);
    /* balanced compact hero zones */
    assert.ok(css.includes('.premium-header--hero { min-height: 0; }'));
    assert.match(card, /grid-template-columns: minmax\(280px, 1\.01fr\) minmax\(0, 1fr\)/);
    assert.match(card, /\.hnp-name \{ font-size: 38px;/);
    assert.match(card, /\.hnp-chip \{[\s\S]*?padding: 5px 10px;/);
    assert.ok(!card.includes('font-size: 44px'), 'oversized prayer name must not return');
});

test('home hero: existing app wallpapers untouched (22 designs + none)', () => {
    assert.equal(WALLPAPERS.length, 23);
    assert.equal(WALLPAPERS.filter((w) => w.key !== 'none').length, 22);
    assert.equal(WALLPAPERS[0].key, 'calm-time');
});
