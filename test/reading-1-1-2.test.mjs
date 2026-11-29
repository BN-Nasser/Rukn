import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { wirdReadingProgress, todaysWird, createPlan } from '../renderer/src/lib/khatmah.js';

const ROOT = path.join(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ---------- 1.1.2: wird reading progress (position inside today's wird) ---------- */

test('wirdReadingProgress: start of wird → 0 read, all remaining, 0%', () => {
    const wird = { start: 43, end: 63, count: 21, done: false };
    const p = wirdReadingProgress(wird, 2, 0);
    assert.equal(p.currentPage, 43);
    assert.equal(p.read, 0);
    assert.equal(p.remaining, 21);
    assert.equal(p.percent, 0);
});

test('wirdReadingProgress: end of first surah → remaining decreases', () => {
    const wird = { start: 43, end: 63, count: 21, done: false };
    // Al-Baqarah spans pp. 2–49; overlap with the wird is 43–49 (7 pages).
    const p = wirdReadingProgress(wird, 2, 1);
    assert.equal(p.currentPage, 49);
    assert.equal(p.read, 7);
    assert.equal(p.remaining, 14);
    assert.equal(p.percent, 33); // round(7/21*100)
});

test('wirdReadingProgress: next surah continues where the first left off', () => {
    const wird = { start: 43, end: 63, count: 21, done: false };
    // Aal-Imran starts p. 50; opening it means the 7 Baqarah pages are past.
    const p0 = wirdReadingProgress(wird, 3, 0);
    assert.equal(p0.currentPage, 50);
    assert.equal(p0.read, 7);
    assert.equal(p0.remaining, 14);
    const p1 = wirdReadingProgress(wird, 3, 1);
    assert.equal(p1.currentPage, 63);
    assert.equal(p1.read, 21);
    assert.equal(p1.remaining, 0);
    assert.equal(p1.percent, 100);
});

test('wirdReadingProgress: half-way through a single-surah wird is 50%', () => {
    const wird = { start: 2, end: 49, count: 48, done: false };
    const p = wirdReadingProgress(wird, 2, 0.5);
    assert.equal(p.read, 24);
    assert.equal(p.remaining, 24);
    assert.equal(p.percent, 50);
});

test('wirdReadingProgress: null when done, empty, or surah outside the wird', () => {
    assert.equal(wirdReadingProgress({ start: 43, end: 63, count: 21, done: true }, 2, 0.5), null);
    assert.equal(wirdReadingProgress({ start: 43, end: 63, count: 0, done: false }, 2, 0.5), null);
    assert.equal(wirdReadingProgress(null, 2, 0.5), null);
    // Wird 43–63 lives in surahs 2–3; surah 114 is outside it.
    assert.equal(wirdReadingProgress({ start: 43, end: 63, count: 21, done: false }, 114, 0.5), null);
});

test('wirdReadingProgress: fraction is clamped to 0..1', () => {
    const wird = { start: 2, end: 49, count: 48, done: false };
    assert.equal(wirdReadingProgress(wird, 2, -0.5).read, 0);
    assert.equal(wirdReadingProgress(wird, 2, 2).read, 48);
});

test('wirdReadingProgress: works on a real plan from todaysWird', () => {
    const plan = createPlan({ durationDays: 30, name: 'ختمتي' });
    const wird = todaysWird(plan);
    assert.equal(wird.start, 1);
    assert.equal(wird.count, 21);
    const p = wirdReadingProgress(wird, 1, 0);
    assert.equal(p.read, 0);
    assert.equal(p.remaining, 21);
});

/* ---------- 1.1.2: fullscreen wiring (Electron, Windows + Linux) ---------- */

test('fullscreen: main-process IPC handlers + preload bridge + renderer bridge', () => {
    const ipc = read('electron/ipc/system.ipc.mjs');
    assert.ok(ipc.includes("'window:fullscreen:set'"), 'missing set handler');
    assert.ok(ipc.includes("'window:fullscreen:toggle'"), 'missing toggle handler');
    assert.ok(ipc.includes("'window:fullscreen:get'"), 'missing get handler');
    assert.ok(ipc.includes('setFullScreen'), 'must use BrowserWindow.setFullScreen');
    assert.ok(ipc.includes("'window:fullscreen-changed'"), 'must notify renderer on OS-level exit');
    const preload = read('electron/preload.cjs');
    assert.ok(preload.includes('setFullscreen'), 'preload must expose setFullscreen');
    assert.ok(preload.includes('onFullscreenChange'), 'preload must expose onFullscreenChange');
    const bridge = read('renderer/src/lib/bridge.js');
    assert.ok(bridge.includes('setFullscreen') && bridge.includes('onFullscreenChange'));
    const fsLib = read('renderer/src/lib/fullscreen.js');
    assert.ok(fsLib.includes('requestFullscreen'), 'DOM fallback must exist');
    assert.ok(fsLib.includes('rukn:reader-fullscreen'), 'must notify App to hide chrome');
    assert.ok(fsLib.includes('rukn-open-fullscreen'), 'must support open-in-fullscreen requests');
});

test('fullscreen: reader has button + F11/F/Esc, hides chrome, App hides titlebar/sidebar', () => {
    const reader = read('renderer/src/pages/QuranPage.jsx');
    assert.ok(reader.includes('ملء الشاشة'), 'reader needs a fullscreen button');
    assert.ok(reader.includes('خروج من ملء الشاشة'), 'reader needs a premium exit control');
    assert.ok(reader.includes("e.key === 'F11'"), 'F11 must toggle fullscreen');
    assert.ok(reader.includes("e.key === 'f'"), 'F must toggle fullscreen');
    assert.ok(reader.includes("e.key === 'Escape'"), 'Esc must exit fullscreen');
    assert.ok(reader.includes('reader-fs-bar'), 'fullscreen bar must exist');
    assert.ok(!reader.includes('setFullScreen(true)') || reader.includes('enterFullscreen'), 'must go through the fullscreen helper');
    const app = read('renderer/src/App.jsx');
    assert.ok(app.includes('reader-fullscreen'), 'App must hide chrome in fullscreen');
    assert.ok(app.includes('rukn:reader-fullscreen'), 'App must listen for the fullscreen event');
});

test('fullscreen: Settings → القراءة offers it, Wird page offers fullscreen wird reading', () => {
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes('ملء الشاشة'), 'Settings must offer fullscreen');
    assert.ok(settings.includes('فتح المصحف بملء الشاشة'), 'Settings needs an open-in-fullscreen button');
    assert.ok(settings.includes('F11'), 'Settings must show the shortcut hint');
    const wird = read('renderer/src/pages/CurrentWirdPage.jsx');
    assert.ok(wird.includes('اقرأ الورد بملء الشاشة'), 'Wird page needs a fullscreen button');
    const reader = read('renderer/src/pages/QuranPage.jsx');
    assert.ok(reader.includes('منحنى تقدم الورد'), 'reader must show the wird progress curve');
    assert.ok(reader.includes('WirdProgressStrip'), 'reader must render the wird progress strip');
    assert.ok(reader.includes('wirdReadingProgress'), 'reader must use the progress helper');
});

/* ---------- 1.1.2: Adhkar premium (visual only — data untouched) ---------- */

/* 1.1.5: the old small-card list was replaced by the full-screen reader
 * (per the user's request); the same guards now assert the reader design. */
test('adhkar premium: hero, category progress, dhikr counters, section progress', () => {
    const adhkar = read('renderer/src/pages/AdhkarPage.jsx');
    assert.ok(adhkar.includes('adhkar-hero'), 'Adhkar needs a premium hero');
    assert.ok(adhkar.includes('adhkar-cat-grad'), 'category cards must be premium gradient cards');
    assert.ok(adhkar.includes('adhkar-reader'), 'must have a full-screen single-dhikr reader');
    assert.ok(adhkar.includes('reader-counter'), 'repeat counter must be a big premium circle');
    assert.ok(adhkar.includes('reader-progress'), 'progress bars must exist');
    assert.ok(adhkar.includes('أتممت'), 'must show completed counts');
    assert.ok(adhkar.includes('فَاذْكُرُونِي'), 'hero keeps a Quranic verse');
    const hisn = read('renderer/src/pages/HisnPage.jsx');
    assert.ok(hisn.includes('hisn-hero'), 'Hisn needs a premium hero');
    assert.ok(hisn.includes('hisn-chapter-card'), 'Hisn chapters must be premium cards');
    assert.ok(hisn.includes('adhkar-num'), 'Hisn items must be numbered');
    const css = read('renderer/src/styles/theme.css');
    for (const cls of ['.adhkar-hero', '.adhkar-cat-grad', '.adhkar-reader', '.reader-counter', '.reader-progress', '.hisn-hero', '.reader-fs-bar', '.wird-progress-strip']) {
        assert.ok(css.includes(cls), `theme.css missing ${cls}`);
    }
});

test('adhkar premium: no dhikr data or logic removed', () => {
    const adhkar = read('renderer/src/pages/AdhkarPage.jsx');
    for (const fn of ['flatten', 'tap(', 'restart', 'copy(', 'pickRandom']) {
        assert.ok(adhkar.includes(fn), `AdhkarPage lost ${fn}`);
    }
    assert.ok(adhkar.includes("bridge.data('azkar')"), 'must still load the azkar dataset');
    const hisn = read('renderer/src/pages/HisnPage.jsx');
    assert.ok(hisn.includes("bridge.data('hisnmuslim')"), 'must still load the hisn dataset');
    assert.ok(hisn.includes('safeMedia(entry.audio)'), 'Hisn audio must still play');
});

/* ---------- 1.1.2: still single page only ---------- */

test('single-page only: no two-page view anywhere in the changed files', () => {
    for (const rel of [
        'renderer/src/pages/QuranPage.jsx',
        'renderer/src/pages/SettingsPage.jsx',
        'renderer/src/pages/CurrentWirdPage.jsx',
        'renderer/src/styles/theme.css',
    ]) {
        const src = read(rel);
        assert.ok(!src.includes('صفحتان'), `${rel} still mentions صفحتان`);
        assert.ok(!src.includes('two-col'), `${rel} still has two-col layout`);
    }
});
