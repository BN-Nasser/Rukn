import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WALLPAPERS, resolveWallpaper, normalizeWallpaper } from '../renderer/src/lib/wallpapers.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const designs = WALLPAPERS.filter((w) => w.key !== 'none');
const scenes = designs.filter((w) => !w.key.startsWith('classic-'));
const classics = designs.filter((w) => w.key.startsWith('classic-'));
const calm = designs.filter((w) => w.key.startsWith('calm-'));

const CLASSIC_LABELS = {
    'classic-midnight-geometric': 'ليل هندسي كلاسيك',
    'classic-emerald-mihrab': 'محراب زمردي كلاسيك',
    'classic-golden-arch': 'قوس ذهبي كلاسيك',
    'classic-desert-dawn': 'فجر صحراوي كلاسيك',
    'classic-ivory-manuscript': 'مخطوطة عاجية كلاسيك',
    'classic-royal-indigo': 'نيلي ملكي كلاسيك',
};

test('wallpapers: 22 designs (7 calm + 9 scenes + 6 restored classics) plus none, unique keys/labels', () => {
    assert.equal(designs.length, 22);
    assert.equal(calm.length, 7);
    assert.equal(scenes.length, 16);
    assert.equal(classics.length, 6);
    assert.equal(WALLPAPERS.length, 23);
    /* calm first in the picker, grouped, labelled calm; the time-aware
     * calm design leads and is the default (home critique) */
    assert.deepEqual(WALLPAPERS.slice(0, 7).map((w) => w.key), calm.map((w) => w.key));
    assert.equal(WALLPAPERS[0].key, 'calm-time');
    for (const w of calm) { assert.equal(w.group, 'calm', w.key); assert.match(w.label, /هادئ/, w.key); }
    /* every pre-existing design is still offered — nothing was deleted */
    for (const key of ['midnight-geometric', 'emerald-mihrab', 'starry-dome', 'calm-emerald-mist']) {
        assert.ok(WALLPAPERS.some((w) => w.key === key), `${key} was deleted`);
    }
    assert.equal(new Set(WALLPAPERS.map((w) => w.key)).size, WALLPAPERS.length);
    assert.equal(new Set(WALLPAPERS.map((w) => w.label)).size, WALLPAPERS.length);
    assert.equal(WALLPAPERS.at(-1).key, 'none');
    for (const w of classics) assert.equal(w.label, CLASSIC_LABELS[w.key], w.key);
});

test('wallpapers: every scene design has its own scene component (not a recolor)', () => {
    const src = read('renderer/src/components/WallpaperScenes.jsx');
    const sceneNames = new Set();
    for (const { key } of scenes) {
        const m = src.match(new RegExp(`'${key}':\\s*(Scene\\w+)`));
        assert.ok(m, `no scene mapped for ${key}`);
        assert.ok(!sceneNames.has(m[1]), `${key} reuses scene ${m[1]}`);
        sceneNames.add(m[1]);
        assert.match(src, new RegExp(`function ${m[1]}\\(`), `missing ${m[1]}`);
    }
    /* scene bodies must actually differ, not copy-paste with new colors */
    const bodies = [...sceneNames].map((name) => {
        const start = src.indexOf(`function ${name}(`);
        const next = src.indexOf('\nfunction ', start + 1);
        return src.slice(start, next === -1 ? undefined : next)
            .replace(/#[0-9A-Fa-f]{3,8}/g, '#C').replace(/\s+/g, ' ');
    });
    assert.equal(new Set(bodies).size, bodies.length, 'two scenes are identical modulo colors');
});

test('wallpapers: resolver accepts every design incl. classics, falls back safely', () => {
    for (const { key } of designs) {
        assert.equal(resolveWallpaper(key), key);
        assert.equal(normalizeWallpaper(key), key);
    }
    for (const key of Object.keys(CLASSIC_LABELS)) {
        assert.equal(resolveWallpaper(key), key);
        assert.equal(normalizeWallpaper(key), key);
    }
    assert.equal(resolveWallpaper('none'), null);
    assert.equal(normalizeWallpaper('bogus'), 'calm-time');
});

test('wallpapers: desktop + mobile settings allowlists cover every key', () => {
    for (const p of ['electron/services/settings.service.mjs', 'renderer/src/mobile/settings.js']) {
        const src = read(p);
        for (const { key } of WALLPAPERS) {
            assert.ok(src.includes(`'${key}'`), `${p} missing ${key}`);
        }
    }
});

test('wallpapers: shell + picker render scenes; classics restore original lattice CSS', () => {
    assert.match(read('renderer/src/App.jsx'), /WallpaperScene/);
    assert.match(read('renderer/src/pages/SettingsPage.jsx'), /WallpaperScene/);
    const css = read('renderer/src/styles/theme.css');
    /* scene designs: no per-key recolor CSS, no old swatch classes */
    for (const { key } of scenes) {
        assert.ok(!css.includes(`.app-bg[data-wallpaper="${key}"]`), `per-key CSS for scene ${key}`);
        assert.ok(!css.includes(`.wp-${key} `), `old swatch for scene ${key}`);
    }
    /* classics: original full-screen gradients + lattice + picker swatches */
    assert.ok(css.includes('.app-bg[data-wallpaper^="classic-"]::after'), 'classic lattice layer missing');
    assert.ok(css.includes('stroke-opacity=\'.13\''), 'original lattice stroke missing');
    assert.ok(css.includes('.wallpaper-tile .wp-art[class*="wp-classic-"]::after'), 'classic picker lattice missing');
    for (const { key } of classics) {
        assert.ok(css.includes(`.app-bg[data-wallpaper="${key}"]`), `full-screen CSS missing ${key}`);
        assert.ok(css.includes(`.wp-${key} {`), `picker swatch missing ${key}`);
    }
    /* original gradient stops, verbatim */
    assert.ok(css.includes('linear-gradient(165deg, #07141f 0%, #06231b 55%, #04120e 100%)'));
    assert.ok(css.includes('linear-gradient(170deg, #f3ead9, #e9dcbf 70%, #dcc9a0)'));
    assert.ok(css.includes('linear-gradient(165deg, #0d1233, #101a4a 55%, #070b24)'));
});

test('wallpapers: calm designs stay muted under the UI (no bright accents, quiet scrim)', () => {
    const src = read('renderer/src/components/WallpaperScenes.jsx');
    for (const { key } of calm) {
        const name = src.match(new RegExp(`'${key}':\\s*(Scene\\w+)`))[1];
        const start = src.indexOf(`function ${name}(`);
        const next = src.indexOf('\nfunction ', start + 1);
        const body = src.slice(start, next === -1 ? undefined : next);
        /* no bright lit-window / glow palette from the vivid scenes */
        for (const bright of ['#FFF3D0', '#FFC978', '#F8D98A', '#F6D98B', '#E7C46A']) {
            assert.ok(!body.includes(bright), `${key} uses bright ${bright}`);
        }
        assert.ok(!body.includes('<Stars'), `${key} has a star field`);
        assert.ok(!body.includes('<LitWindows'), `${key} has lit windows`);
        assert.ok(!body.includes('<Lantern'), `${key} has lanterns`);
    }
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.app-bg[data-wallpaper^="calm-"] .app-bg-scene'), 'calm desaturation missing');
    assert.ok(css.includes('saturate(.66)'), 'calm saturation cap missing');
    assert.ok(css.includes('.app-bg[data-wallpaper^="calm-"]::after'), 'calm scrim missing');
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes('هادئة — تحت الأيقونات'), 'calm picker group missing');
});

test('wallpapers: picker is full-width per group, labels wrap, settings rows never clip', () => {
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    /* one block per group (7/9/6/1) instead of one shared fixed grid */
    assert.ok(settings.includes('wallpaper-picker'), 'picker wrapper missing');
    assert.ok(settings.includes('wallpaper-group-${group}'), 'per-group block missing');
    assert.ok(!settings.includes('flatMap(([group'), 'shared-grid picker is back');
    const css = read('renderer/src/styles/theme.css');
    /* flex rows stretch edge-to-edge: 2 cols narrow, 3 mid, 6/5/6/1 wide */
    assert.match(css, /\.wallpaper-grid \{\s*display: flex; flex-wrap: wrap;/);
    assert.ok(css.includes('flex: 1 1 calc((100% - 12px) / 2)'), 'narrow 2-col basis missing');
    assert.ok(css.includes('flex-basis: calc((100% - 24px) / 3)'), 'mid 3-col basis missing');
    assert.ok(css.includes('flex-basis: calc((100% - 60px) / 6)'), 'wide 6-col basis missing');
    assert.ok(css.includes('flex-basis: calc((100% - 72px) / 7)'), 'wide calm 7-col basis missing');
    assert.ok(css.includes('flex-basis: calc((100% - 48px) / 5)'), 'wide scene 5-col basis missing');
    assert.match(css, /\.wallpaper-group-none \.wallpaper-tile \{ flex-basis: 100%;/);
    /* labels wrap inside the tile instead of being cut off */
    assert.match(css, /\.wallpaper-tile \.wp-label \{[^}]*white-space: normal;/s);
    /* settings rows wrap the control instead of overflowing narrow windows */
    assert.match(css, /\.setting-row \{ flex-wrap: wrap;/);
    assert.match(css, /\.setting-row \.s-info \{ flex: 1 1 240px; min-width: 0; \}/);
});
