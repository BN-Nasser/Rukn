/**
 * Rukn 1.1.5 — premium Prayer tab, Adhkar reader, counter inputs,
 * location permission, mini widget autostart.
 *
 * Pure-logic tests only (no Electron, no DOM). Run with:
 *   node --test test/premium-1-1-5.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/* ---------- adhkar counter ---------- */
import {
    createReaderState,
    restartReader,
    tapReader,
    readerProgress,
    currentRepetition,
    normalizeCountInputs,
    isCountInputEnabled,
    arabicRepeatWord,
} from '../renderer/src/lib/adhkar-counter.js';

const THREE = [
    { id: 'a', adhkar: 'ذِكر أول', repetition: 3 },
    { id: 'b', adhkar: 'ذِكر ثانٍ', repetition: 1 },
    { id: 'c', adhkar: 'ذِكر ثالث', repetition: 100 },
];

test('counter: one tap counts once, reaches the repeat count then auto-advances', () => {
    let s = createReaderState(THREE);
    assert.equal(s.index, 0);
    assert.equal(s.count, 0);
    s = tapReader(s, THREE); // 1/3
    assert.equal(s.count, 1);
    assert.equal(s.index, 0);
    s = tapReader(s, THREE); // 2/3
    assert.equal(s.count, 2);
    assert.equal(s.index, 0);
    s = tapReader(s, THREE); // 3/3 -> advance, count resets
    assert.equal(s.index, 1);
    assert.equal(s.count, 0);
});

test('counter: repetition 1 advances on the very first tap', () => {
    let s = { index: 1, count: 0, done: false };
    s = tapReader(s, THREE); // b repeats once -> next (c)
    assert.equal(s.index, 2);
    assert.equal(s.count, 0);
});

test('counter: after the last dhikr it finishes instead of overflowing', () => {
    let s = { index: 2, count: 99, done: false };
    s = tapReader(s, THREE); // 100/100 -> done
    assert.equal(s.done, true);
    assert.equal(s.index, 2);
    const again = tapReader(s, THREE);
    assert.deepEqual(again, s); // tapping a finished reader is a no-op
});

test('counter: restart returns to the first dhikr with a zero count', () => {
    const s = restartReader(THREE);
    assert.deepEqual(s, { index: 0, count: 0, done: false });
});

test('counter: progress + current repetition helpers', () => {
    assert.deepEqual(readerProgress({ index: 1, count: 0, done: false }, THREE), { current: 2, total: 3 });
    assert.deepEqual(readerProgress({ index: 2, count: 0, done: true }, THREE), { current: 3, total: 3 });
    assert.deepEqual(readerProgress({ index: 0, count: 0, done: false }, THREE), { current: 1, total: 3 });
    assert.equal(currentRepetition({ index: 0, count: 0, done: false }, THREE), 3);
    assert.equal(currentRepetition({ index: 1, count: 0, done: false }, THREE), 1);
    assert.equal(currentRepetition({ index: 0, count: 0, done: false }, []), 1);
});

test('counter: empty category never crashes', () => {
    const s = createReaderState([]);
    assert.deepEqual(s, { index: 0, count: 0, done: true });
    assert.deepEqual(tapReader(s, []), s); // already done: no-op
    assert.deepEqual(readerProgress(s, []), { current: 0, total: 0 });
});

test('count inputs: defaults are all on; partial objects fill the rest', () => {
    assert.deepEqual(normalizeCountInputs(undefined), { mouse: true, space: true, enter: true });
    assert.deepEqual(normalizeCountInputs(null), { mouse: true, space: true, enter: true });
    assert.deepEqual(normalizeCountInputs({}), { mouse: true, space: true, enter: true });
    assert.deepEqual(normalizeCountInputs({ space: false }), { mouse: true, space: false, enter: true });
    /* Only a literal false disables a key; any other value stays on. */
    assert.deepEqual(normalizeCountInputs({ mouse: 0, space: 1, enter: 'x' }), { mouse: true, space: true, enter: true });
    assert.deepEqual(normalizeCountInputs({ mouse: false, space: false, enter: false }), { mouse: false, space: false, enter: false });
});

test('count inputs: disabled keys report as disabled', () => {
    const inputs = { mouse: true, space: false, enter: true };
    assert.equal(isCountInputEnabled(inputs, 'mouse'), true);
    assert.equal(isCountInputEnabled(inputs, 'space'), false);
    assert.equal(isCountInputEnabled(inputs, 'enter'), true);
    assert.equal(isCountInputEnabled(inputs, 'unknown'), false);
});

test('arabic repeat words cover the real repetition values in azkar.json', () => {
    assert.equal(arabicRepeatWord(1), 'مرة واحدة');
    assert.equal(arabicRepeatWord(2), 'مرتان');
    assert.equal(arabicRepeatWord(3), 'ثلاث مرات');
    assert.equal(arabicRepeatWord(7), 'سبع مرات');
    assert.equal(arabicRepeatWord(10), 'عشر مرات');
    assert.equal(arabicRepeatWord(33), 'ثلاث وثلاثون مرة');
    assert.equal(arabicRepeatWord(100), 'مئة مرة');
    assert.equal(arabicRepeatWord(4), 'أربع مرات');
    assert.equal(arabicRepeatWord(25), 'خمس وعشرون مرة');
    assert.equal(arabicRepeatWord(9), 'تسع مرات');
    assert.equal(arabicRepeatWord(0), 'مرة واحدة');
    assert.equal(arabicRepeatWord(undefined), 'مرة واحدة');
});

/* ---------- prayer time helpers ---------- */
import {
    formatHMS,
    formatHMSString,
    getNextPrayer,
    remainingSecUntil,
    normalizeAdhanBells,
    isBellOn,
} from '../renderer/src/lib/prayer-time.js';

const NOW = Date.UTC(2026, 10, 29, 10, 0, 0); // 10:00 UTC
const INSTANTS = {
    fajr: Date.UTC(2026, 10, 29, 3, 0),
    sunrise: Date.UTC(2026, 10, 29, 4, 30),
    dhuhr: Date.UTC(2026, 10, 29, 10, 0),   // exactly now
    asr: Date.UTC(2026, 10, 29, 13, 0),
    maghrib: Date.UTC(2026, 10, 29, 15, 30),
    isha: Date.UTC(2026, 10, 29, 17, 0),
};

test('prayer: next prayer is the first instant strictly after now', () => {
    const next = getNextPrayer(INSTANTS, NOW);
    assert.equal(next.key, 'asr'); // dhuhr is exactly now, so it is not "next"
    assert.equal(next.atMs, INSTANTS.asr);
    assert.equal(next.remainingSec, 3 * 3600);
});

test('prayer: after isha there is no next prayer today (caller refetches tomorrow)', () => {
    const late = Date.UTC(2026, 10, 29, 18, 0, 0);
    assert.equal(getNextPrayer(INSTANTS, late), null);
});

test('prayer: missing/empty instants return null (no fake prayer)', () => {
    assert.equal(getNextPrayer(null, NOW), null);
    assert.equal(getNextPrayer({}, NOW), null);
});

test('prayer: countdown formatting', () => {
    assert.deepEqual(formatHMS(0), { h: '00', m: '00', s: '00' });
    assert.deepEqual(formatHMS(65), { h: '00', m: '01', s: '05' });
    assert.deepEqual(formatHMS(2 * 3600 + 24 * 60 + 49), { h: '02', m: '24', s: '49' });
    assert.deepEqual(formatHMS(-5), { h: '00', m: '00', s: '00' });
    assert.equal(formatHMSString(2 * 3600 + 24 * 60 + 49), '02:24:49');
    assert.equal(formatHMSString(0), '00:00:00');
    assert.equal(formatHMSString('garbage'), '00:00:00');
    assert.equal(formatHMSString(null), '00:00:00');
    assert.equal(remainingSecUntil(INSTANTS.asr, NOW), 3 * 3600);
    assert.equal(remainingSecUntil(INSTANTS.fajr, NOW), 0); // past -> 0, never negative
});

test('prayer: adhan bell toggles default on; per-prayer off is respected', () => {
    assert.deepEqual(normalizeAdhanBells(undefined), { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true });
    assert.deepEqual(normalizeAdhanBells({}), { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true });
    const bells = normalizeAdhanBells({ fajr: false, isha: false });
    assert.equal(bells.fajr, false);
    assert.equal(bells.isha, false);
    assert.equal(bells.dhuhr, true);
    assert.equal(isBellOn(bells, 'fajr'), false);
    assert.equal(isBellOn(bells, 'dhuhr'), true);
    assert.equal(isBellOn(bells, 'sunrise'), false); // sunrise never has an adhan
    assert.equal(isBellOn(null, 'fajr'), true); // missing config -> on
});

/* ---------- location permission ---------- */
import {
    normalizeLocationPermission,
    isLocationAllowed,
    locationStatus,
} from '../renderer/src/lib/location.js';

test('location: unset / denied / missing are never treated as allowed', () => {
    assert.equal(normalizeLocationPermission(undefined), 'unset');
    assert.equal(normalizeLocationPermission(null), 'unset');
    assert.equal(normalizeLocationPermission(''), 'unset');
    assert.equal(normalizeLocationPermission('maybe'), 'unset');
    assert.equal(normalizeLocationPermission('granted'), 'granted');
    assert.equal(normalizeLocationPermission('denied'), 'denied');
    assert.equal(isLocationAllowed({}), false);
    assert.equal(isLocationAllowed({ location_permission: 'unset' }), false);
    assert.equal(isLocationAllowed({ location_permission: 'denied' }), false);
    assert.equal(isLocationAllowed({ location_permission: 'granted' }), true);
});

test('location: status labels are Arabic and match the state', () => {
    assert.deepEqual(locationStatus({}), { permission: 'unset', allowed: false, label: 'لم يُحدد بعد' });
    assert.deepEqual(locationStatus({ location_permission: 'granted' }), { permission: 'granted', allowed: true, label: 'مفعّل' });
    assert.deepEqual(locationStatus({ location_permission: 'denied' }), { permission: 'denied', allowed: false, label: 'متوقف' });
});

/* ---------- autostart service (pure, injected deps) ---------- */
import {
    autostartTarget,
    desktopEntryContent,
    applyAutostart,
} from '../electron/services/autostart.service.mjs';

test('autostart: --prayer-widget wins over --hidden', () => {
    const t = autostartTarget({ autostart: false, startHidden: true, prayer_widget_autostart: true });
    assert.equal(t.enabled, true);
    assert.deepEqual(t.args, ['--prayer-widget']);
    const t2 = autostartTarget({ autostart: true, startHidden: true, prayer_widget_autostart: false });
    assert.deepEqual(t2.args, ['--hidden']);
    const t3 = autostartTarget({ autostart: false, startHidden: false, prayer_widget_autostart: false });
    assert.equal(t3.enabled, false);
    assert.deepEqual(t3.args, []);
});

test('autostart: desktop entry carries the Exec line and the widget flag', () => {
    const content = desktopEntryContent('/usr/bin/rukn', ['--prayer-widget']);
    assert.match(content, /\[Desktop Entry\]/);
    assert.match(content, /Type=Application/);
    assert.match(content, /Exec="\/usr\/bin\/rukn" --prayer-widget/);
    assert.match(content, /X-GNOME-Autostart-enabled=true/);
    const hidden = desktopEntryContent('/opt/rukn/rukn', ['--hidden']);
    assert.match(hidden, /Exec="\/opt\/rukn\/rukn" --hidden/);
});

test('autostart: Linux writes the .desktop file, then removes it when disabled', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-autostart-'));
    const deps = {
        platform: 'linux',
        execPath: '/usr/bin/rukn',
        autostartDir: dir,
        setLoginItem: () => { throw new Error('setLoginItem must not be called on Linux'); },
    };
    await applyAutostart({ autostart: false, prayer_widget_autostart: true }, deps);
    const file = path.join(dir, 'org.rukn.Rukn.desktop');
    assert.ok(fs.existsSync(file));
    assert.match(fs.readFileSync(file, 'utf8'), /--prayer-widget/);
    await applyAutostart({ autostart: false, prayer_widget_autostart: false }, deps);
    assert.equal(fs.existsSync(file), false);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('autostart: non-Linux delegates to setLoginItem with openAtLogin', async () => {
    const calls = [];
    const deps = {
        platform: 'win32',
        execPath: 'C:\\Program Files\\Rukn\\rukn.exe',
        setLoginItem: (opts) => { calls.push(opts); },
    };
    await applyAutostart({ autostart: false, prayer_widget_autostart: true }, deps);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].openAtLogin, true);
    assert.deepEqual(calls[0].args, ['--prayer-widget']);
    await applyAutostart({ autostart: false, prayer_widget_autostart: false }, deps);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].openAtLogin, false);
});

/* ---------- system settings launcher ---------- */
import { openOsLocationSettings } from '../electron/services/system-settings.mjs';

test('system settings: Linux without gnome-control-center resolves ok:false (never throws)', async () => {
    const deps = { platform: 'linux', spawn: () => { throw new Error('no gnome-control-center'); }, open: async () => {} };
    const res = await openOsLocationSettings('linux', deps);
    assert.equal(res.ok, false);
});

test('system settings: Windows uses the ms-settings location URI', async () => {
    const opened = [];
    const deps = { platform: 'win32', open: async (target) => { opened.push(target); } };
    const res = await openOsLocationSettings('win32', deps);
    assert.equal(res.ok, true);
    assert.equal(opened[0], 'ms-settings:privacy-location');
});

/* ---------- settings defaults carry the 1.1.5 keys ----------
 * settings.service.mjs cannot be imported in plain node (it depends on
 * paths.mjs which imports electron), so — like font-settings.test.mjs —
 * assert on the source: the DEFAULTS literal and the sanitize() wiring. */
test('settings: defaults include the new 1.1.5 keys with safe values', () => {
    const src = fs.readFileSync(new URL('../electron/services/settings.service.mjs', import.meta.url), 'utf8');
    assert.match(src, /location_permission: 'unset'/);
    assert.match(src, /adhan_bells: \{ fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true \}/);
    assert.match(src, /count_inputs: \{ mouse: true, space: true, enter: true \}/);
    assert.match(src, /prayer_widget_autostart: false/);
    assert.match(src, /prayer_widget_bounds: null/);
    assert.ok(src.includes('out.location_permission = normalizeLocationPermission(out.location_permission)'), 'sanitize must normalize location_permission');
    assert.ok(src.includes('out.adhan_bells = normalizeAdhanBells(out.adhan_bells)'), 'sanitize must normalize adhan_bells');
    assert.ok(src.includes('out.count_inputs = normalizeCountInputs(out.count_inputs)'), 'sanitize must normalize count_inputs');
    /* The normalizers themselves (what sanitize calls) are unit-tested
     * above: 'maybe' -> 'unset', { space: false } keeps the rest on,
     * { fajr: false } turns that bell off. */
    assert.equal(normalizeLocationPermission('maybe'), 'unset');
    assert.deepEqual(normalizeCountInputs({ space: false }), { mouse: true, space: false, enter: true });
    assert.equal(normalizeAdhanBells({ fajr: false }).fajr, false);
});

/* ---------- packaging regression: shared libs must ship in the asar ----------
 * electron/services/*.mjs import the pure libs from renderer/src/lib/.
 * electron-builder only packages what `build.files` lists, so if
 * renderer/src/lib is ever dropped from that list the packaged app crashes
 * at startup (ERR_MODULE_NOT_FOUND) while dev + unit tests still pass. */
test('packaging: renderer/src/lib is in build.files (main process imports it)', () => {
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.ok(Array.isArray(pkg.build.files), 'build.files must exist');
    assert.ok(pkg.build.files.some((f) => f.includes('renderer/src/lib')), 'build.files must include renderer/src/lib/**/*');
    /* Every electron -> renderer/src import must stay inside renderer/src/lib. */
    const electronDir = new URL('../electron/', import.meta.url).pathname;
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
    for (const file of walk(electronDir).filter((f) => /\.(mjs|js)$/.test(f))) {
        const src = fs.readFileSync(file, 'utf8');
        for (const m of src.matchAll(/from\s+['"]([^'"]*renderer\/src\/[^'"]*)['"]/g)) {
            assert.ok(m[1].includes('renderer/src/lib/'), `${file} imports ${m[1]} — only renderer/src/lib may be imported from the main process`);
        }
    }
});

/* ---------- prayer service returns instants for the countdown ---------- */
test('prayer service: times() returns instants + nextPrayerAt (Cairo, UmmAlQura)', async () => {
    const { times } = await import('../electron/services/prayer.service.mjs');
    const settings = {
        prayer_lat: 30.0444,
        prayer_lon: 31.2357,
        prayer_timezone: 'Africa/Cairo',
        Calculation: 'UmmAlQura',
    };
    const t = times(settings);
    assert.ok(t.instants);
    assert.equal(typeof t.instants.fajr, 'number');
    assert.equal(typeof t.instants.isha, 'number');
    assert.ok(t.instants.fajr < t.instants.isha);
    assert.equal(typeof t.nextPrayerAt, 'number');
    assert.equal(typeof t.remainingNext, 'string');
    assert.match(t.remainingNext, /^\d{2}:\d{2}:\d{2}$/);
});
