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
    /* Rukn 1.1.18: fullscreen is owned by the user's customizable
     * shortcut now — F11 is the DEFAULT of the `toggle-fullscreen`
     * action (Settings → الاختصارات), handled globally in App.jsx.
     * The hardcoded F11 / 'f' branches were removed from the reader
     * so a reassigned shortcut never double-toggles. */
    const shortcuts = read('renderer/src/lib/keyboard-shortcuts.js');
    assert.ok(shortcuts.includes("id: 'toggle-fullscreen'"), 'missing toggle-fullscreen action');
    assert.ok(shortcuts.includes("default: 'f11'"), 'F11 must stay the fullscreen default');
    const app = read('renderer/src/App.jsx');
    assert.ok(app.includes("'toggle-fullscreen'"), 'App must handle the fullscreen action');
    assert.ok(reader.includes("e.key === 'Escape'"), 'Esc must exit fullscreen');
    assert.ok(reader.includes('reader-fs-bar'), 'fullscreen bar must exist');
    assert.ok(!reader.includes('setFullScreen(true)') || reader.includes('enterFullscreen'), 'must go through the fullscreen helper');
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
    /* Rukn 1.1.16: حصن المسلم merged into the unified tab — its hero
     * and chapter cards live in AdhkarPage now, in the SAME
     * .adhkar-cat-grad style as the adhkar categories (one uniform
     * premium look). HisnPage.jsx is only a thin wrapper. */
    assert.ok(adhkar.includes("bridge.data('hisnmuslim')"), 'unified tab loads the hisn dataset');
    assert.ok(adhkar.includes('dedupeHisnChapters'), 'hisn chapters are deduplicated against adhkar');
    assert.ok(adhkar.includes('hisnReaderCat'), 'hisn chapters open in the same reader');
    assert.ok(adhkar.includes('أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ'), 'hisn section keeps its verse');
    const hisn = read('renderer/src/pages/HisnPage.jsx');
    assert.ok(hisn.includes('AdhkarPage'), 'HisnPage wraps the unified Adhkar tab');
    assert.ok(hisn.includes('initialSection'), 'HisnPage routes into the hisn section');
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
    /* Rukn 1.1.16: the hisn dataset + audio moved into the unified tab
     * (AdhkarPage) — HisnPage.jsx is a thin wrapper, not the owner. */
    assert.ok(adhkar.includes("bridge.data('hisnmuslim')"), 'must still load the hisn dataset');
    assert.ok(adhkar.includes('safeMedia(readerCat._hisnAudio)'), 'Hisn audio must still play');
    assert.ok(adhkar.includes('useAudio'), 'unified tab owns the hisn audio player');
});

/* ---------- 1.1.16 SUPERSEDES the 1.1.2 single-page-only rule (see
 * reading-1-1-1.test.mjs): MOHAMED ordered the one/two-page setting.
 * The old "no two-page view anywhere" assertions are replaced below. */

test('1.1.16 mushaf pages: two-page option in reader, settings UI and CSS', () => {
    const reader = read('renderer/src/pages/QuranPage.jsx');
    assert.ok(reader.includes("setSetting('mushaf_pages', '2')"), 'reader offers two pages');
    assert.ok(reader.includes('mushaf_pages'), 'setting is persisted as mushaf_pages');
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes("t('mushaf_pages', '1')"), 'settings offer one page');
    assert.ok(settings.includes("t('mushaf_pages', '2')"), 'settings offer two pages');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.reader-pages-two'), 'two-page grid rule exists');
    assert.ok(css.includes('.mushaf-reader-page'), 'full-screen page rules exist');
});
