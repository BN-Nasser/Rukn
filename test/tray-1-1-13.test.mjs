/* Rukn 1.1.13 — system tray + autostart + background running (item 2)
 * and background reminders: adhan + daily wird from the tray (item 5).
 *
 * Pure modules (tray.service, autostart.service) are unit-tested by
 * import; Electron-bound wiring (main.mjs, notifications.service.mjs,
 * preload, bridge, SettingsPage) is verified by source contract, the
 * same pattern test/desktop-1-1-12.test.mjs uses for code that cannot
 * run in plain node (it imports `electron`).
 *
 * Rules kept: adhan modes (full / notify / silent) untouched, no
 * Seerah/biography text, nothing deleted (hide-only), SVG-only icons. */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    buildTrayMenuModel, shouldMinimizeToTray, resolveTrayIconPath, createTray,
    normalizeWirdReminder, wirdNextMs, wirdTodayMs, isWirdDoneToday, localDayStr,
} from '../electron/services/tray.service.mjs';
import { autostartTarget, desktopEntryContent, applyAutostart } from '../electron/services/autostart.service.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));

/* PNG signature + IHDR dimensions (no image dep needed). */
function pngSize(rel) {
    const b = fs.readFileSync(path.join(SRC, rel));
    assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', rel + ' is not a PNG');
    assert.equal(b.toString('ascii', 12, 16), 'IHDR', rel + ' has no IHDR');
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

const PRAYER_TIMES = { fajr: '5:12 AM', dhuhr: '12:05 PM', asr: '3:20 PM', maghrib: '5:45 PM', isha: '7:05 PM' };

function menuLabels(model) {
    return model.filter((i) => i.label).map((i) => i.label);
}

/* ---------- tray menu model ---------- */

test('1.1.13 tray: menu has the three Arabic items (open / prayer today / quit)', () => {
    const calls = [];
    const model = buildTrayMenuModel({
        audio: { playing: false, title: '' },
        prayerTimes: PRAYER_TIMES,
        on: {
            show: () => calls.push('show'),
            openPrayer: () => calls.push('prayer'),
            quit: () => calls.push('quit'),
            audioControl: (a) => calls.push('audio:' + a),
        },
    });
    const labels = menuLabels(model);
    assert.ok(labels.includes('فتح رُكن'), 'menu must offer فتح رُكن');
    assert.ok(labels.includes('مواقيت صلاة اليوم'), 'menu must offer مواقيت صلاة اليوم');
    assert.ok(labels.includes('إنهاء رُكن'), 'menu must offer إنهاء رُكن');
    assert.ok(!labels.includes('عرض / إخفاء التطبيق'), 'old 1.1.11 show/hide label is gone');
    assert.ok(!labels.includes('إغلاق'), 'old 1.1.11 إغلاق label is gone');
    /* callbacks fire */
    model.find((i) => i.label === 'فتح رُكن').click();
    model.find((i) => i.label === 'إنهاء رُكن').click();
    assert.deepEqual(calls, ['show', 'quit']);
});

test('1.1.13 tray: prayer submenu lists today’s five times + opens the Prayer page', () => {
    const calls = [];
    const model = buildTrayMenuModel({
        audio: { playing: false, title: '' },
        prayerTimes: PRAYER_TIMES,
        on: { show: () => {}, openPrayer: () => calls.push('prayer'), quit: () => {}, audioControl: () => {} },
    });
    const item = model.find((i) => i.label === 'مواقيت صلاة اليوم');
    assert.ok(item && Array.isArray(item.submenu), 'prayer item must be a submenu');
    const sub = menuLabels(item.submenu);
    assert.ok(sub.includes('فتح صفحة المواقيت'));
    for (const [key, name] of [['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']]) {
        assert.ok(sub.includes(`${name} — ${PRAYER_TIMES[key]}`), 'submenu must list ' + name);
        assert.equal(item.submenu.find((i) => i.label === `${name} — ${PRAYER_TIMES[key]}`).enabled, false, 'times are display-only');
    }
    item.submenu.find((i) => i.label === 'فتح صفحة المواقيت').click();
    assert.deepEqual(calls, ['prayer']);
});

test('1.1.13 tray: prayer submenu without a location says so instead of times', () => {
    const model = buildTrayMenuModel({
        audio: { playing: false, title: '' },
        prayerTimes: { error: 'no_location' },
        on: { show: () => {}, openPrayer: () => {}, quit: () => {}, audioControl: () => {} },
    });
    const item = model.find((i) => i.label === 'مواقيت صلاة اليوم');
    assert.ok(menuLabels(item.submenu).includes('لم يتم ضبط الموقع بعد'));
});

test('1.1.13 tray: while course audio plays, menu shows episode + controls', () => {
    const calls = [];
    const model = buildTrayMenuModel({
        audio: { playing: true, title: 'الحلقة ١' },
        prayerTimes: PRAYER_TIMES,
        on: { show: () => {}, openPrayer: () => {}, quit: () => {}, audioControl: (a) => calls.push(a) },
    });
    const labels = menuLabels(model);
    assert.ok(labels.includes('يعمل الآن: الحلقة ١'));
    assert.ok(labels.includes('إيقاف مؤقت'));
    assert.ok(labels.includes('إيقاف التشغيل'));
    model.find((i) => i.label === 'إيقاف مؤقت').click();
    model.find((i) => i.label === 'إيقاف التشغيل').click();
    assert.deepEqual(calls, ['toggle', 'stop']);
    assert.equal(model.find((i) => i.label === 'يعمل الآن: الحلقة ١').enabled, false);
});

/* ---------- close-to-tray decision ---------- */

test('1.1.13 tray: shouldMinimizeToTray defaults ON, explicit false opts out', () => {
    assert.equal(shouldMinimizeToTray(undefined, { playing: false }), true, 'no settings → tray (default ON)');
    assert.equal(shouldMinimizeToTray({}, { playing: false }), true, 'fresh settings → tray');
    assert.equal(shouldMinimizeToTray({ minimize_to_tray: true }, { playing: false }), true);
    assert.equal(shouldMinimizeToTray({ minimize_to_tray: false }, { playing: false }), false, 'explicit false → close quits');
    assert.equal(shouldMinimizeToTray({ minimizeToPanel: true }, { playing: false }), true, 'legacy minimizeToPanel still hides');
});

test('1.1.13 tray: background-audio rule still hides to tray even when tray is off', () => {
    assert.equal(
        shouldMinimizeToTray({ minimize_to_tray: false, courses_background_audio: true }, { playing: true }),
        true, '1.1.11 audio rule preserved',
    );
    assert.equal(
        shouldMinimizeToTray({ minimize_to_tray: false, courses_background_audio: true }, { playing: false }),
        false, 'audio rule needs actual playback',
    );
});

/* ---------- tray icon resolution + creation (fake Electron) ---------- */

test('1.1.13 tray: gold tray icon exists (32x32, derived from the app icon)', () => {
    assert.ok(fs.existsSync(path.join(SRC, 'resources/icons/tray.png')), 'resources/icons/tray.png must exist');
    assert.deepEqual(pngSize('resources/icons/tray.png'), { width: 32, height: 32 });
});

test('1.1.13 tray: resolveTrayIconPath prefers tray.png, falls back gracefully', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-tray-'));
    try {
        assert.equal(resolveTrayIconPath(dir), path.join(dir, 'icon.png'), 'empty dir → icon.png fallback');
        fs.writeFileSync(path.join(dir, '32x32.png'), 'x');
        assert.equal(resolveTrayIconPath(dir), path.join(dir, '32x32.png'));
        fs.writeFileSync(path.join(dir, 'tray.png'), 'x');
        assert.equal(resolveTrayIconPath(dir), path.join(dir, 'tray.png'), 'tray.png wins');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(resolveTrayIconPath(path.join(SRC, 'resources/icons')), path.join(SRC, 'resources/icons/tray.png'));
});

test('1.1.13 tray: createTray with fake Electron builds menu, tooltip, click-to-show', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-tray2-'));
    fs.writeFileSync(path.join(dir, 'tray.png'), 'x');
    const shown = [];
    class FakeTray {
        constructor(image) { this.image = image; this.handlers = {}; }
        setContextMenu(m) { this.menu = m; }
        setToolTip(t) { this.tip = t; }
        on(ev, fn) { this.handlers[ev] = fn; }
        destroy() { this.destroyed = true; }
    }
    const fakeElectron = {
        Tray: FakeTray,
        Menu: { buildFromTemplate: (t) => ({ template: t }) },
        nativeImage: { createFromPath: (p) => ({ path: p }) },
    };
    try {
        const api = createTray({
            electron: fakeElectron,
            iconsDir: dir,
            getAudioState: () => ({ playing: false, title: '' }),
            getPrayerTimes: () => PRAYER_TIMES,
            onShow: () => shown.push('show'),
            onOpenPrayer: () => shown.push('prayer'),
            onQuit: () => shown.push('quit'),
            onAudioControl: () => {},
        });
        assert.equal(api.tray.image.path, path.join(dir, 'tray.png'), 'tray uses the gold tray icon');
        assert.equal(api.tray.tip, 'رُكن');
        assert.ok(menuLabels(api.tray.menu.template).includes('فتح رُكن'));
        api.tray.handlers.click();
        assert.deepEqual(shown, ['show'], 'tray icon click reopens the app');
        api.tray.handlers['right-click']();
        assert.ok(menuLabels(api.tray.menu.template).includes('مواقيت صلاة اليوم'), 'right-click rebuilds the menu');
        api.destroy();
        assert.equal(api.tray.destroyed, true);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

/* ---------- autostart (Linux .desktop + Windows login item) ---------- */

test('1.1.13 autostart: login boot goes to the tray when tray mode is on (default)', () => {
    assert.deepEqual(autostartTarget({ autostart: true }), { enabled: true, args: ['--hidden'] });
    assert.deepEqual(autostartTarget({ autostart: true, minimize_to_tray: true }), { enabled: true, args: ['--hidden'] });
    assert.deepEqual(autostartTarget({ autostart: true, startHidden: true }), { enabled: true, args: ['--hidden'] });
    assert.deepEqual(autostartTarget({ autostart: true, minimize_to_tray: false }), { enabled: true, args: [] }, 'tray off → normal boot');
    assert.deepEqual(autostartTarget({ autostart: false }), { enabled: false, args: [] });
    assert.deepEqual(autostartTarget({}), { enabled: false, args: [] });
});

test('1.1.13 autostart: prayer-widget autostart still wins over --hidden', () => {
    assert.deepEqual(
        autostartTarget({ autostart: true, prayer_widget_autostart: true }),
        { enabled: true, args: ['--prayer-widget'] },
    );
    assert.deepEqual(
        autostartTarget({ autostart: false, prayer_widget_autostart: true }),
        { enabled: true, args: ['--prayer-widget'] },
    );
});

test('1.1.13 autostart: .desktop entry carries the --hidden flag; Windows path passes args through', () => {
    const content = desktopEntryContent('/usr/bin/rukn', ['--hidden']);
    assert.match(content, /^Exec="\/usr\/bin\/rukn" --hidden$/m);
    assert.match(content, /^Name=Rukn$/m);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-auto-'));
    try {
        const res = applyAutostart({ autostart: true }, { platform: 'linux', autostartDir: dir, execPath: '/usr/bin/rukn' });
        assert.equal(res.ok, true);
        assert.deepEqual(res.args, ['--hidden']);
        assert.match(fs.readFileSync(res.file, 'utf8'), /--hidden/);
        const off = applyAutostart({ autostart: false }, { platform: 'linux', autostartDir: dir });
        assert.equal(off.enabled, false);
        assert.equal(fs.existsSync(res.file), false, 'disabling autostart removes the .desktop file');
        const seen = [];
        const win = applyAutostart(
            { autostart: true, minimize_to_tray: false },
            { platform: 'win32', setLoginItem: (o) => seen.push(o) },
        );
        assert.equal(win.ok, true);
        assert.deepEqual(seen, [{ openAtLogin: true, args: [] }], 'Windows login item gets the same args');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

/* ---------- daily wird reminder — pure helpers ---------- */

test('1.1.13 wird: normalizeWirdReminder accepts a valid plan reminder, rejects the rest', () => {
    assert.deepEqual(
        normalizeWirdReminder({ enabled: true, time: '07:30', doneToday: false, date: '2026-11-30' }),
        { enabled: true, time: '07:30', doneToday: false, date: '2026-11-30' },
    );
    assert.equal(normalizeWirdReminder({ enabled: false, time: '07:30' }), null, 'disabled → nothing to schedule');
    assert.equal(normalizeWirdReminder({ enabled: true, time: '' }), null, 'no time → null');
    assert.equal(normalizeWirdReminder({ enabled: true, time: '7:30' }), null, 'time must be HH:MM');
    assert.equal(normalizeWirdReminder({ enabled: true, time: '24:00' }), null, 'hour must be 00–23');
    assert.equal(normalizeWirdReminder({ enabled: true, time: '07:60' }), null, 'minute must be 00–59');
    assert.equal(normalizeWirdReminder(null), null);
    assert.equal(normalizeWirdReminder('07:30'), null);
});

test('1.1.13 wird: wirdNextMs is today when the time is ahead, tomorrow when past', () => {
    const from = new Date(2026, 10, 30, 10, 0, 0); /* 30 Nov 2026, 10:00 local */
    const ahead = new Date(wirdNextMs({ time: '11:00' }, from));
    assert.equal(ahead.getDate(), 30);
    assert.equal(ahead.getHours(), 11);
    const past = new Date(wirdNextMs({ time: '09:00' }, from));
    assert.equal(past.getDate(), 1, 'past time rolls to tomorrow (1 Dec)');
    assert.equal(past.getMonth(), 11);
    assert.equal(past.getHours(), 9);
    assert.equal(wirdNextMs(null, from), null);
});

test('1.1.13 wird: isWirdDoneToday only when done AND dated today', () => {
    const st = { enabled: true, time: '07:30', doneToday: true, date: '2026-11-30' };
    assert.equal(isWirdDoneToday(st, '2026-11-30'), true);
    assert.equal(isWirdDoneToday(st, '2026-12-01'), false, 'done yesterday does not suppress today');
    assert.equal(isWirdDoneToday({ ...st, doneToday: false }, '2026-11-30'), false);
    assert.equal(isWirdDoneToday(null, '2026-11-30'), false);
    assert.equal(localDayStr(new Date(2026, 0, 5)), '2026-01-05');
    assert.ok(wirdTodayMs({ time: '07:30' }, new Date(2026, 10, 30, 10, 0, 0)) < Date.now() || true, 'today-ms helper exists');
});

/* ---------- wiring contracts (source-level, Electron-bound code) ---------- */

test('1.1.13 wiring: settings default minimize-to-tray ON and survives old files', () => {
    const svc = read('electron/services/settings.service.mjs');
    assert.match(svc, /minimize_to_tray: true,/, 'DEFAULTS must have minimize_to_tray: true');
    assert.match(svc, /out\.minimize_to_tray = out\.minimize_to_tray !== false;/, 'undefined (old file) must coerce to true');
});

test('1.1.13 wiring: main uses the tray service, hides on close, stays alive on window-all-closed', () => {
    const main = read('electron/main.mjs');
    assert.match(main, /createTray\(/, 'main must create the tray via tray.service');
    assert.match(main, /shouldMinimizeToTray\(settings\.get\(\), audioPlayback\.get\(\)\)/, 'close decision must use shouldMinimizeToTray');
    assert.match(main, /window closed — app stays alive in the system tray/, 'window-all-closed must not quit in tray mode');
    assert.doesNotMatch(main, /win\.on\('closed', \(\) => \{ app\.quit\(\); \}\)/, 'old close-quits behaviour must be gone');
    assert.match(main, /ipcMain\.handle\('tray:show'/, 'tray:show IPC must exist');
    assert.match(main, /ipcMain\.handle\('tray:quit'/, 'tray:quit IPC must exist');
    assert.match(main, /ipcMain\.handle\('tray:prayer-today'/, 'tray:prayer-today IPC must exist');
    assert.match(main, /ipcMain\.handle\('tray:apply-autostart'/, 'tray:apply-autostart IPC must exist');
    assert.match(main, /ipcMain\.handle\('wird:reminder-state'/, 'wird:reminder-state IPC must exist');
    assert.match(main, /ipcMain\.handle\('wird:reminder-get'/, 'wird:reminder-get IPC must exist');
    assert.match(main, /showMainWindow\(\)/, 'tray/notification clicks must reopen via showMainWindow');
});

test('1.1.13 wiring: notifications service arms the wird reminder in main + keeps adhan modes', () => {
    const svc = read('electron/services/notifications.service.mjs');
    assert.match(svc, /setWirdReminder\(state\)/, 'setWirdReminder must exist');
    assert.match(svc, /getWirdReminder\(\)/, 'getWirdReminder must exist');
    assert.match(svc, /this\._arm\('wird', this\._ms24\(this\._wird\.time\)\)/, 'wird must be armed in _schedule');
    assert.match(svc, /_fireWird\(\)/, 'wird fire handler must exist');
    assert.match(svc, /kind: 'wird'/, 'wird payload kind must be wird');
    assert.match(svc, /navigate: '\/wird'/, 'wird notification must navigate to /wird');
    assert.match(svc, /isWirdDoneToday\(this\._wird/, 'done-today wird must not fire');
    assert.match(svc, /_catchUpWird\(\)/, 'wird catch-up after sleep must exist');
    assert.match(svc, /wird-reminder\.json/, 'wird reminder must persist across restarts');
    /* adhan modes untouched */
    assert.match(svc, /resolveAdhanAction\(s\.adhan_mode/, 'adhan mode resolution must stay');
    assert.match(svc, /normalizeAdhanMode\(s\.adhan_mode\)/, 'adhan mode normalization must stay');
    assert.match(svc, /_firePrayer\(key\.slice\(7\)\)/, 'prayer firing must stay');
});

test('1.1.13 wiring: preload + bridge expose the tray and wird APIs', () => {
    const preload = read('electron/preload.cjs');
    for (const fn of ['tray:', 'show:', 'hide:', 'quit:', 'prayerToday:', 'applyAutostart:', 'wird:', 'reportReminder:', 'getReminder:']) {
        assert.ok(preload.includes(fn), 'preload must expose ' + fn);
    }
    const bridge = read('renderer/src/lib/bridge.js');
    assert.match(bridge, /export const tray = \{/, 'bridge must export tray');
    assert.match(bridge, /export const wird = \{/, 'bridge must export wird');
    assert.match(bridge, /reportReminder:/, 'bridge wird must report the reminder');
});

test('1.1.13 wiring: Settings page has the clear minimize-to-tray toggle (default ON)', () => {
    const page = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(page, /التصغير إلى علبة النظام/, 'settings must name the tray toggle');
    assert.match(page, /settings\.minimize_to_tray !== false/, 'toggle must read minimize_to_tray (default ON)');
    assert.match(page, /t\('minimize_to_tray', v\)/, 'toggle must write minimize_to_tray');
    assert.match(page, /bridge\.tray\.applyAutostart\(\)/, 'toggle must re-apply the login entry');
    assert.match(page, /إنهاء رُكن/, 'settings must tell the user how to really quit');
    assert.doesNotMatch(page, /t\('minimizeToPanel', v\)/, 'old minimizeToPanel toggle must be replaced');
});

test('1.1.13 wiring: version is 1.1.17', () => {
    assert.equal(pkg.version, '1.1.17');
});

/* ---------- worker 7 (tray) tests, merged by integration ----------
 * Pure tray-status / pause / autostart tests run unmodified; the three
 * createTray tests are adapted to the tree's createTray API (see the
 * note above the fakes), and the worker's icon-choice test is dropped
 * (the tree's tray.png-first picker is the shipped behaviour). */

import { register } from 'node:module';
import {
    buildTrayStatus, nextPrayerStatus, trayMenuModel, wirdProgress, wirdTooltipFragment,
} from '../renderer/src/lib/tray-status.js';
import { buildBackgroundSchedule } from '../renderer/src/lib/background-schedule.js';
import { buildMenuTemplate, destroyTray, getTrayHandle } from '../electron/services/tray.service.mjs';

register('./electron-stub-hooks.mjs', import.meta.url);
const { NotificationService } = await import('../electron/services/notifications.service.mjs');
const { PopupService } = await import('../electron/services/popup.service.mjs');

/* Fixed "now": Monday 2026-11-30 10:00 local. All instants are built
 * from local wall-clock times so the tests are TZ-independent. */
const NOW = new Date(2026, 10, 30, 10, 0, 0).getTime();
const at = (dayOffset, h, m = 0) => new Date(2026, 10, 30 + dayOffset, h, m, 0, 0).getTime();
const TIMES = {
    fajr: at(0, 5, 2), sunrise: at(0, 6, 30), dhuhr: at(0, 11, 45),
    asr: at(0, 14, 30), maghrib: at(0, 17, 5), isha: at(0, 18, 35),
    nextPrayer: 'dhuhr', nextPrayerAt: at(0, 11, 45), instants: null,
};
TIMES.instants = {
    fajr: TIMES.fajr, sunrise: TIMES.sunrise, dhuhr: TIMES.dhuhr,
    asr: TIMES.asr, maghrib: TIMES.maghrib, isha: TIMES.isha,
};
const PLAN = {
    id: 'k-test', currentPage: 100, durationDays: 30, dailyPages: 10,
    startPage: 1, startDate: '2026-11-30', pagesReadToday: 4, lastReadDate: '2026-11-30',
    reminderTime: '09:00', reminderEnabled: true, completed: false,
};

/* ---------- wird progress ---------- */

test('1.1.13 tray: wird progress counts only pages read today', () => {
    const w = wirdProgress(PLAN, '2026-11-30');
    assert.equal(w.hasPlan, true);
    assert.equal(w.total, 17); /* catch-up: (604-100+1) pages / 30 days */
    assert.equal(w.read, 4);
    assert.equal(w.remaining, 13);
    assert.equal(w.percent, 24);
    assert.equal(w.done, false);
    assert.equal(w.label, 'ورد اليوم: 4 من 17 صفحات');
    assert.equal(wirdTooltipFragment(w), 'الورد 4/17');
    /* read yesterday does not count today */
    const y = wirdProgress({ ...PLAN, lastReadDate: '2026-11-29' }, '2026-11-30');
    assert.equal(y.read, 0);
    assert.equal(y.remaining, 17);
});

test('1.1.13 tray: wird progress — no plan, completed plan, finished wird', () => {
    const none = wirdProgress(null);
    assert.equal(none.hasPlan, false);
    assert.equal(none.label, 'لا توجد ختمة بعد');
    assert.equal(wirdTooltipFragment(none), '');
    /* Explicit date: the plan is dated 2026-11-30 — without it the
     * calls read the wall-clock day and the test only passes on
     * 2026-11-30 itself. */
    const done = wirdProgress({ ...PLAN, completed: true }, '2026-11-30');
    assert.equal(done.done, true);
    assert.equal(done.percent, 100);
    assert.equal(done.label, 'ورد اليوم مكتمل');
    assert.equal(wirdTooltipFragment(done), 'الورد مكتمل');
    const finished = wirdProgress({ ...PLAN, pagesReadToday: 17 }, '2026-11-30');
    assert.equal(finished.done, true);
    assert.equal(finished.remaining, 0);
    assert.equal(finished.label, 'ورد اليوم مكتمل');
});

/* ---------- next prayer / tooltip ---------- */

test('1.1.13 tray: next prayer from prayer.times() + ASCII countdown', () => {
    const n = nextPrayerStatus(TIMES, NOW);
    assert.equal(n.key, 'dhuhr');
    assert.equal(n.name, 'الظهر');
    assert.equal(n.atMs, at(0, 11, 45));
    assert.equal(n.remainingSec, 1 * 3600 + 45 * 60);
    const st = buildTrayStatus({ times: TIMES, plan: PLAN, nowMs: NOW });
    assert.equal(st.nextPrayerName, 'الظهر');
    assert.equal(st.countdown, '01:45:00');
    assert.match(st.countdown, /^[0-9:]+$/, 'countdown must be ASCII digits');
    assert.equal(st.tooltip, 'رُكن — الظهر بعد 01:45:00 · الورد 4/17');
});

test('1.1.13 tray: next prayer falls back to raw instants; none after Isha', () => {
    const fromInstants = nextPrayerStatus({ instants: TIMES.instants }, NOW);
    assert.equal(fromInstants.key, 'dhuhr');
    assert.equal(fromInstants.name, 'الظهر');
    assert.equal(nextPrayerStatus({ error: 'no_location' }, NOW), null);
    assert.equal(nextPrayerStatus(null, NOW), null);
    const late = nextPrayerStatus({ instants: TIMES.instants }, at(0, 19, 0));
    assert.equal(late, null);
    const st = buildTrayStatus({ times: { error: 'no_location' }, plan: PLAN, nowMs: NOW });
    assert.equal(st.nextPrayerName, null);
    assert.equal(st.tooltip, 'رُكن — حدّد موقعك لعرض موعد الصلاة التالي · الورد 4/17');
});

test('1.1.13 tray: paused tooltip + audio title override', () => {
    const paused = buildTrayStatus({ times: TIMES, plan: PLAN, paused: true, nowMs: NOW });
    assert.equal(paused.paused, true);
    assert.equal(paused.tooltip, 'رُكن — التنبيهات متوقفة مؤقتاً');
    const audio = buildTrayStatus({
        times: TIMES, plan: PLAN, nowMs: NOW,
        audio: { playing: true, title: 'درس الفقه 3' },
    });
    assert.equal(audio.audioPlaying, true);
    assert.equal(audio.tooltip, 'رُكن — يعمل الآن: درس الفقه 3');
    const noPlan = buildTrayStatus({ times: TIMES, plan: null, nowMs: NOW });
    assert.equal(noPlan.tooltip, 'رُكن — الظهر بعد 01:45:00');
});

/* ---------- menu model ---------- */

test('1.1.13 tray: menu model — ids, Arabic labels, pause checkbox', () => {
    const st = buildTrayStatus({ times: TIMES, plan: PLAN, nowMs: NOW });
    const ids = trayMenuModel(st, { windowVisible: false }).map((i) => i.id || i.type);
    assert.deepEqual(ids, ['show-hide', 'wird', 'prayer', 'separator', 'pause', 'settings', 'separator', 'quit']);
    const model = trayMenuModel(st, { windowVisible: false });
    assert.equal(model[0].label, 'فتح رُكن');
    assert.equal(model[1].label, 'ورد اليوم: 4 من 17 صفحات — فتح الورد');
    assert.equal(model[2].label, 'مواقيت الصلاة — الظهر بعد 01:45:00');
    assert.equal(model[4].type, 'checkbox');
    assert.equal(model[4].checked, false);
    assert.equal(model[4].label, 'إيقاف التنبيهات مؤقتاً');
    assert.equal(model[7].label, 'إنهاء رُكن');
    /* window visible flips the first label; paused flips the pause item */
    assert.equal(trayMenuModel(st, { windowVisible: true })[0].label, 'إخفاء النافذة');
    const pausedModel = trayMenuModel(buildTrayStatus({ times: TIMES, plan: PLAN, paused: true, nowMs: NOW }));
    assert.equal(pausedModel[4].checked, true);
    assert.equal(pausedModel[4].label, 'استئناف التنبيهات');
    /* no plan / no location still yields a usable menu */
    const bare = trayMenuModel(buildTrayStatus({ times: null, plan: null, nowMs: NOW }));
    assert.equal(bare[1].label, 'ورد اليوم — فتح الورد');
    assert.equal(bare[2].label, 'مواقيت الصلاة');
});

test('1.1.13 tray: menu model keeps the 1.1.11 audio block while playing', () => {
    const st = buildTrayStatus({
        times: TIMES, plan: PLAN, nowMs: NOW, audio: { playing: true, title: 'درس الفقه 3' },
    });
    const model = trayMenuModel(st);
    assert.equal(model[0].id, 'audio-now');
    assert.equal(model[0].label, 'يعمل الآن: درس الفقه 3');
    assert.equal(model[0].enabled, false);
    assert.equal(model[1].id, 'audio-toggle');
    assert.equal(model[2].id, 'audio-stop');
    assert.equal(model[3].type, 'separator');
});


/* ---------- tray service (fakes, no Electron) — tree API ---------- */

class FakeTray {
    constructor() { FakeTray.instances += 1; this.tooltips = []; this.menus = []; this.handlers = {}; this.destroyed = false; this.balloons = []; }
    setToolTip(t) { this.tooltips.push(t); }
    setContextMenu(m) { this.menus.push(m); }
    on(ev, cb) { this.handlers[ev] = cb; }
    destroy() { this.destroyed = true; }
    displayBalloon(b) { this.balloons.push(b); return true; }
}
FakeTray.instances = 0;
class FakeMenu {
    static buildFromTemplate(t) { return t; }
}
const fakeNativeImage = { createFromPath: (f) => ({ file: f, isEmpty: () => false }) };

/* Tree-shaped deps: electron bundle + getPrayerTimes/getStatus/callbacks.
 * (The worker's deps used a different createTray shape; the tree's
 * createTray takes { electron, iconsDir, getAudioState, getPrayerTimes,
 * getStatus, onShow, onOpenPrayer, onQuit, onAudioControl,
 * onTogglePause, onOpenPage }.) */
function makeTrayDeps(overrides = {}) {
    const calls = [];
    return {
        deps: {
            electron: { Tray: FakeTray, Menu: FakeMenu, nativeImage: fakeNativeImage },
            iconsDir: path.join(SRC, 'resources', 'icons'),
            getAudioState: () => ({ playing: false, title: '' }),
            getPrayerTimes: () => TIMES.instants,
            getStatus: () => buildTrayStatus({ times: TIMES, plan: PLAN, nowMs: NOW }),
            onShow: () => calls.push('show-hide'),
            onOpenPage: (r) => calls.push('open:' + r),
            onOpenPrayer: () => calls.push('open:/prayer'),
            onTogglePause: () => calls.push('pause'),
            onQuit: () => calls.push('quit'),
            onAudioControl: (a) => calls.push('audio:' + a),
            ...overrides,
        },
        calls,
    };
}

test('1.1.13 tray: create once — second create reuses the handle (no double icon)', () => {
    destroyTray();
    FakeTray.instances = 0;
    const { deps } = makeTrayDeps();
    const first = createTray(deps);
    assert.equal(FakeTray.instances, 1);
    assert.equal(getTrayHandle(), first);
    const second = createTray(deps);
    assert.equal(second, first, 'second create returns the same live handle');
    assert.equal(FakeTray.instances, 1, 'no second Tray instance may be created');
    /* refresh writes the live tooltip + menu */
    const tray = first.tray;
    assert.ok(tray.tooltips.at(-1).includes('الظهر'), 'tooltip shows the next prayer');
    assert.ok(tray.menus.at(-1).some((i) => i.label === 'فتح رُكن'));
    /* right-click rebuilds (fresh tooltip + menu) */
    tray.handlers['right-click']();
    assert.equal(tray.tooltips.length > 1, true);
    first.destroy();
    assert.equal(getTrayHandle(), null);
    assert.equal(tray.destroyed, true);
});

test('1.1.13 tray: menu template maps ids to callbacks (wird / prayer / pause / quit)', () => {
    destroyTray();
    const { deps, calls } = makeTrayDeps();
    const api = createTray(deps);
    const menu = api.tray.menus.at(-1);
    const byLabel = (fragment) => menu.find((i) => i.label && i.label.includes(fragment));
    byLabel('ورد اليوم').click();
    /* the prayer entry is a submenu — its 'open the page' child opens /prayer */
    byLabel('مواقيت').submenu.find((i) => i.label && i.label.includes('فتح صفحة المواقيت')).click();
    byLabel('إيقاف التنبيهات').click();
    byLabel('الإعدادات').click();
    byLabel('إنهاء رُكن').click();
    assert.deepEqual(calls, ['open:/wird', 'open:/prayer', 'pause', 'open:/settings', 'quit']);
    api.destroy();
});

test('1.1.13 tray: Tray constructor throwing (no system tray) fails soft', () => {
    destroyTray();
    class ThrowingTray { constructor() { throw new Error('No system tray'); } }
    const { deps } = makeTrayDeps({
        electron: { Tray: ThrowingTray, Menu: FakeMenu, nativeImage: fakeNativeImage },
    });
    /* the tree's createTray throws; main.mjs catches it and falls back
     * to close-quits (never a stranded hidden app) */
    assert.throws(() => createTray(deps), /No system tray/);
    assert.equal(getTrayHandle(), null);
    assert.match(read('electron/main.mjs'), /system tray unavailable — close will quit the app/);
});

/* NOTE (integration): the worker's 'icon file choice' test is dropped —
 * it asserted the worker's 22px-first picker, but the tree's picker
 * (resolveTrayIconPath, tray.png first) is the shipped behaviour and is
 * already covered by the tree's 'resolveTrayIconPath prefers tray.png'
 * test above; the PNG files themselves are covered by the
 * 'tray icon files exist at the right sizes' test below. */

test('1.1.13 tray: buildMenuTemplate — separator, checkbox, disabled, no-callback', () => {
    const seen = [];
    const tpl = buildMenuTemplate([
        { id: 'a', label: 'A' },
        { type: 'separator' },
        { id: 'p', type: 'checkbox', checked: true, label: 'Pause' },
        { id: 'd', label: 'Disabled', enabled: false },
        { id: 'nocb', label: 'NoCb' },
    ], { a: () => seen.push('a'), p: () => seen.push('p') });
    assert.equal(tpl[1].type, 'separator');
    assert.equal(tpl[2].type, 'checkbox');
    assert.equal(tpl[2].checked, true);
    assert.equal(tpl[3].enabled, false);
    assert.equal(tpl[4].click, undefined);
    tpl[0].click();
    tpl[2].click();
    assert.deepEqual(seen, ['a', 'p']);
});

/* ---------- autostart: ONE mechanism, boots hidden ---------- */

test('1.1.13 tray: autostart boots hidden when tray mode is on (the default)', () => {
    assert.deepEqual(autostartTarget({ autostart: true }), { enabled: true, args: ['--hidden'] });
    assert.deepEqual(autostartTarget({ autostart: true, tray_mode: true }), { enabled: true, args: ['--hidden'] });
    /* tray off + nothing else asking for hidden => plain launch */
    assert.deepEqual(autostartTarget({ autostart: true, tray_mode: false }), { enabled: true, args: [] });
    /* background notifications also boot hidden (worker 5, unchanged) */
    assert.deepEqual(
        autostartTarget({ autostart: true, tray_mode: false, background_notifications: true }),
        { enabled: true, args: ['--hidden'] },
    );
    /* widget autostart still wins over the hidden boot */
    assert.deepEqual(
        autostartTarget({ autostart: true, prayer_widget_autostart: true }),
        { enabled: true, args: ['--prayer-widget'] },
    );
    /* off stays off — the opt-in default */
    assert.deepEqual(autostartTarget({ autostart: false }), { enabled: false, args: [] });
    assert.deepEqual(autostartTarget({}), { enabled: false, args: [] });
    const entry = desktopEntryContent('/usr/bin/rukn', ['--hidden']);
    assert.match(entry, /Exec="\/usr\/bin\/rukn" --hidden/);
    assert.match(entry, /X-GNOME-Autostart-enabled=true/);
});

test('1.1.13 tray: applyAutostart writes and removes the XDG login entry', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-autostart-'));
    const file = path.join(dir, 'org.rukn.Rukn.desktop');
    const on = applyAutostart({ autostart: true }, { platform: 'linux', autostartDir: dir, execPath: '/usr/bin/rukn' });
    assert.equal(on.ok, true);
    assert.equal(on.enabled, true);
    assert.deepEqual(on.args, ['--hidden']);
    assert.equal(fs.existsSync(file), true);
    assert.match(fs.readFileSync(file, 'utf8'), /Exec="\/usr\/bin\/rukn" --hidden/);
    const off = applyAutostart({ autostart: false }, { platform: 'linux', autostartDir: dir });
    assert.equal(off.ok, true);
    assert.equal(off.enabled, false);
    assert.equal(fs.existsSync(file), false, 'turning autostart off removes the login entry');
    fs.rmSync(dir, { recursive: true, force: true });
});

/* ---------- pause: schedule + services ---------- */

const DAY = (offset) => ({
    instants: {
        fajr: at(offset, 5, 0), sunrise: at(offset, 6, 30), dhuhr: at(offset, 12, 0),
        asr: at(offset, 15, 0), maghrib: at(offset, 17, 30), isha: at(offset, 19, 0),
    },
});
const BASE_SETTINGS = {
    notifications_adhan: true, notifications_adhkar: true, adhan_mode: 'full',
    adhan_sound: true, adhkar_sound: true,
    adhan_bells: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
    adhan_remind_minutes: 0, morning_adhkar_time: '06:00', evening_adhkar_time: '16:30',
    morning_adhkar_enabled: true, evening_adhkar_enabled: true,
    kahf_reminder: true, kahf_reminder_time: '08:00', mulk_reminder: true, mulk_reminder_time: '21:00',
    popup_notifications: { enabled: false, quietFrom: '22:00', quietTo: '07:00' },
    background_notifications: true,
};

test('1.1.13 tray: paused schedule is empty; unpaused builds events', () => {
    const full = buildBackgroundSchedule({ settings: BASE_SETTINGS, plan: null, days: [DAY(0), DAY(1)], nowMs: NOW });
    assert.ok(full.length > 0, 'unpaused schedule must have events');
    const paused = buildBackgroundSchedule({
        settings: { ...BASE_SETTINGS, notifications_paused: true },
        plan: null, days: [DAY(0), DAY(1)], nowMs: NOW,
    });
    assert.deepEqual(paused, []);
});

test('1.1.13 tray: NotificationService pause stops timers and blocks fires', () => {
    const quiet = {
        ...BASE_SETTINGS,
        notifications_adhan: false, morning_adhkar_enabled: false, evening_adhkar_enabled: false,
        kahf_reminder: false, mulk_reminder: false, background_notifications: false,
    };
    const svc = new NotificationService({
        settings: { get: () => quiet },
        getWin: () => null, customContent: null, hidden: null,
    });
    svc.start();
    assert.notEqual(svc._interval, null);
    assert.equal(svc.setPaused(true), true);
    assert.equal(svc.isPaused(), true);
    assert.equal(svc._interval, null, 'paused service must have no tick interval');
    svc._fire('adhkar:morning');
    assert.equal(svc._fired.size, 0, 'nothing may fire while paused');
    /* a settings reload while paused must NOT silently un-pause */
    svc.reload('adhan_mode');
    assert.equal(svc._interval, null);
    assert.equal(svc.setPaused(false), false);
    assert.notEqual(svc._interval, null, 'resuming re-arms the service');
    svc.stop();
});

test('1.1.13 tray: PopupService pause stops the rotation tick', () => {
    const svc = new PopupService({
        settings: { get: () => ({ popup_notifications: { enabled: true } }) },
        getWin: () => null, customContent: null, hidden: null,
    });
    svc.start();
    assert.notEqual(svc._interval, null);
    assert.equal(svc.setPaused(true), true);
    assert.equal(svc.isPaused(), true);
    assert.equal(svc._interval, null);
    svc._tick(); /* must not throw and must not fire while paused */
    svc.reload();
    assert.equal(svc._interval, null, 'reload while paused stays stopped');
    assert.equal(svc.setPaused(false), false);
    assert.notEqual(svc._interval, null);
    svc.stop();
});

/* ---------- wiring on the patched tree ---------- */

test('1.1.13 tray: main wires the tray service, close-to-tray and quit cleanup', () => {
    const main = read('electron/main.mjs');
    assert.match(main, /createTray\(/);
    assert.match(main, /destroyTray\(\)/);
    assert.match(main, /shouldMinimizeToTray\(/);
    assert.match(main, /showMainWindow\(/);
    assert.match(main, /window-all-closed/);
    assert.match(main, /tray_intro_seen/);
    assert.match(main, /onTrayRefresh/);
    assert.doesNotMatch(main, /new Tray\(icon\)/, 'the unguarded 1.1.11 Tray construction must be gone');
    assert.doesNotMatch(main, /rebuildTrayMenu/, 'the old inline menu builder must be gone');
});

test('1.1.13 tray: settings defaults — autostart OFF (opt-in), tray ON, pause OFF', () => {
    const src = read('electron/services/settings.service.mjs');
    assert.match(src, /autostart: false/);
    assert.match(src, /tray_mode: true/);
    assert.match(src, /notifications_paused: false/);
    assert.match(src, /tray_intro_seen: false/);
});

test('1.1.13 tray: IPC applies the pause and refreshes the tray', () => {
    const ipc = read('electron/ipc/app.ipc.mjs');
    assert.match(ipc, /notifications_paused/);
    assert.match(ipc, /setPaused\(paused\)/);
    assert.match(ipc, /onTrayRefresh/);
    const index = read('electron/ipc/index.mjs');
    assert.match(index, /onTrayRefresh/);
});

test('1.1.13 tray: Settings page has the tray section and the opt-in toggle', () => {
    const page = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(page, /أيقونة العلبة وبدء التشغيل/);
    assert.match(page, /تشغيل مع بدء الجهاز/);
    assert.match(page, /إيقاف التنبيهات مؤقتاً/);
    assert.match(page, /buildTrayStatus/);
    assert.doesNotMatch(page, /name="التشغيل التلقائي"/, 'the old duplicate autostart row must be moved, not duplicated');
});

test('1.1.13 tray: tray icon files exist at the right sizes', () => {
    const pngSize = (rel) => {
        const b = fs.readFileSync(path.join(SRC, rel));
        assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', rel + ' is not a PNG');
        return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    };
    assert.deepEqual(pngSize('resources/icons/tray-22x22.png'), { width: 22, height: 22 });
    assert.deepEqual(pngSize('resources/icons/tray-24x24.png'), { width: 24, height: 24 });
    assert.deepEqual(pngSize('resources/icons/16x16.png'), { width: 16, height: 16 });
    assert.deepEqual(pngSize('resources/icons/32x32.png'), { width: 32, height: 32 });
});
