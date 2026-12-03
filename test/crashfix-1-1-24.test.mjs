/* Rukn 1.1.24: startup black-screen crash fix + splash branding.
 *
 * The bug: since 1.1.20 the Android bridge returned hijri/gregorian as
 * {day, month, year, formatted} objects while the renderer prints them
 * directly; React error #31 unmounted the whole app on launch (black
 * screen) on every Android release 1.1.20-1.1.23. The desktop calendar
 * service contract is strings, so the bridge now returns strings, and
 * the renderer also coerces through calText() so a future shape drift
 * degrades to text instead of a crash. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { calText } from '../renderer/src/lib/cal-text.js';

const SRC = fs.readFileSync(new URL('../mobile/src/capacitor-bridge.js', import.meta.url), 'utf8');
const readSrc = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

function makeLocalStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
        key: (i) => [...m.keys()][i] ?? null,
        get length() { return m.size; },
    };
}
function bootBridge() {
    const win = { addEventListener() {}, dispatchEvent() {}, Capacitor: { Plugins: {} } };
    const ctx = {
        window: win, localStorage: makeLocalStorage(), console, Intl, URL, URLSearchParams, TextDecoder, TextEncoder, Promise, JSON, Date, Math,
        document: { addEventListener() {}, body: {}, getElementById() { return null; }, createElement() { return { style: {} }; } },
        navigator: { userAgent: 'x', language: 'ar' }, location: { href: 'http://localhost/' },
        setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {},
        fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
        Blob: class {}, Response: class {}, crypto: {}, atob, btoa,
    };
    ctx.self = ctx.globalThis = ctx; Object.assign(win, ctx); win.window = win;
    vm.createContext(ctx);
    vm.runInContext(SRC, ctx);
    return win.__ruknMobileBridge._internals;
}

test('mobile bridge calendar returns STRINGS (the desktop contract)', () => {
    const { calendarApi } = bootBridge();
    const cal = calendarApi(new Date('2026-12-03T10:00:00Z'));
    assert.equal(typeof cal.hijri, 'string', 'hijri must be a string, not an object');
    assert.equal(typeof cal.gregorian, 'string', 'gregorian must be a string, not an object');
    assert.equal(typeof cal.weekday, 'string');
    assert.ok(cal.hijri.length > 3, 'hijri has content');
    assert.ok(/^\d{4}\/\d{2}\/\d{2}$/.test(cal.gregorian), 'gregorian matches desktop yyyy/mm/dd');
    assert.ok(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].includes(cal.weekday));
    /* The hijri string matches the desktop shape: "14 رجب 1447" (no هـ —
     * the renderer adds it). */
    assert.ok(!cal.hijri.endsWith('هـ'), 'no هـ suffix inside the string (renderer adds it)');
    /* Rich fields stay available for callers that need parts. */
    assert.equal(typeof cal.hijriDay, 'number');
    assert.equal(typeof cal.hijriYear, 'number');
});

test('calText coerces every shape that ever shipped', () => {
    assert.equal(calText('14 رجب 1447'), '14 رجب 1447');
    assert.equal(calText({ day: 14, month: 'رجب', year: 1447, formatted: '14 رجب 1447' }), '14 رجب 1447');
    assert.equal(calText(null), '');
    assert.equal(calText(undefined), '');
    assert.equal(calText({}), '');
    assert.equal(calText(2026), '2026');
});

test('renderer never prints raw calendar fields (all sites use calText)', () => {
    for (const rel of [
        'renderer/src/pages/Home.jsx',
        'renderer/src/components/Titlebar.jsx',
        'renderer/src/pages/PrayerPage.jsx',
        'renderer/src/pages/PrayerHomePage.jsx',
        'renderer/src/components/WidgetView.jsx',
    ]) {
        const src = readSrc(rel);
        assert.ok(src.includes('calText('), rel + ' uses calText');
        /* No direct render of the object-shaped fields. */
        assert.ok(!/\{cal(?:endar)?\.hijri\s*[|}]/.test(src), rel + ' no raw {cal.hijri} render');
        assert.ok(!/\{cal(?:endar)?\.gregorian\s*[|}]/.test(src), rel + ' no raw {cal.gregorian} render');
    }
});

test('1.1.24 version stamps everywhere', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    const mpkg = JSON.parse(readSrc('mobile/package.json'));
    assert.equal(pkg.version, '1.1.26');
    assert.equal(mpkg.version, '1.1.26');
    const gradle = readSrc('mobile/android/app/build.gradle');
    assert.match(gradle, /versionCode 12006/);
    assert.match(gradle, /versionName "1\.1\.26"/);
    assert.ok(SRC.includes("var APP_VERSION = '1.1.26';"));
    assert.ok(SRC.includes("var BRIDGE_VERSION = '1.1.26-mobile';"));
});

test('splash + boot logos are the Rukn gold mark, not the old leaves art', () => {
    const OLD_LOGO_MD5 = '4bbde8ab65b598a5d07e4857adc43489'; /* old logo.png */
    const md5 = (rel) => crypto.createHash('md5').update(fs.readFileSync(new URL('../' + rel, import.meta.url))).digest('hex');
    for (const rel of [
        'renderer/public/logo.png',
        'renderer/public/logo-2.png',
        'renderer/src/assets/logo.png',
        'renderer/src/assets/logo-2.png',
        'mobile/android/app/src/main/res/drawable/rukn_splash_icon.png',
    ]) {
        assert.notEqual(md5(rel), OLD_LOGO_MD5, rel + ' is not the old art');
    }
    /* Web boot splash and the Android 12+ splash icon are the same mark. */
    /* 1.1.25: the Android splash icon is the same mark with a transparent background (no boxed halo), so bytes differ by design. */
    assert.ok(fs.statSync(new URL('../mobile/android/app/src/main/res/drawable/rukn_splash_icon.png', import.meta.url)).size > 1000);
});
