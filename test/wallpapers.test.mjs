import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WALLPAPERS, resolveWallpaper, normalizeWallpaper } from '../renderer/src/lib/wallpapers.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const designs = WALLPAPERS.filter((w) => w.key !== 'none');

test('wallpapers: at least 8 distinct designs plus none, unique keys/labels', () => {
    assert.ok(designs.length >= 8, `only ${designs.length} designs`);
    assert.equal(new Set(WALLPAPERS.map((w) => w.key)).size, WALLPAPERS.length);
    assert.equal(new Set(WALLPAPERS.map((w) => w.label)).size, WALLPAPERS.length);
    assert.equal(WALLPAPERS.at(-1).key, 'none');
});

test('wallpapers: every design has its own scene component (not a recolor)', () => {
    const src = read('renderer/src/components/WallpaperScenes.jsx');
    const sceneNames = new Set();
    for (const { key } of designs) {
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

test('wallpapers: resolver accepts every design, falls back safely', () => {
    for (const { key } of designs) {
        assert.equal(resolveWallpaper(key), key);
        assert.equal(normalizeWallpaper(key), key);
    }
    assert.equal(resolveWallpaper('none'), null);
    assert.equal(normalizeWallpaper('bogus'), 'midnight-geometric');
});

test('wallpapers: desktop + mobile settings allowlists cover every key', () => {
    for (const p of ['electron/services/settings.service.mjs', 'renderer/src/mobile/settings.js']) {
        const src = read(p);
        for (const { key } of WALLPAPERS) {
            assert.ok(src.includes(`'${key}'`), `${p} missing ${key}`);
        }
    }
});

test('wallpapers: shell + picker render the scene, old lattice CSS is gone', () => {
    assert.match(read('renderer/src/App.jsx'), /WallpaperScene/);
    assert.match(read('renderer/src/pages/SettingsPage.jsx'), /WallpaperScene/);
    const css = read('renderer/src/styles/theme.css');
    assert.ok(!css.includes('.wp-midnight-geometric'), 'old gradient swatches remain');
    assert.ok(!/\.app-bg\[data-wallpaper="[^"]+"\]/.test(css), 'per-key recolor CSS remains');
});
