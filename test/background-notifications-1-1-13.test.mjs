/* Rukn 1.1.13 — background notifications that work while the app is
 * closed: schedule builder, helper, notifier, installer, wiring.
 * Pure logic + injectable IO; nothing here touches a real desktop. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ADHAN_TOLERANCE_MS,
    REMINDER_TOLERANCE_MS,
    applyQuietHours,
    buildBackgroundSchedule,
    dateStrLocal,
    dueEvents,
    eventId,
    isFired,
    isQuietAt,
    markFired,
    nextDueEvent,
    pruneFiredMarks,
    quietWindowEndMs,
    serializeSchedule,
    validateSchedule,
    wirdEventForPlan,
} from '../renderer/src/lib/background-schedule.js';
import {
    applyBackground,
    backgroundStatus,
    helperDesktopEntryContent,
    helperPathFor,
    loadFiredMarks,
    markEventFired,
    readKhatmahMirror,
    readScheduleFile,
    sanitizeKhatmahMirror,
    systemdUnitContent,
    wasEventFired,
    windowsTaskCreateArgs,
    windowsTaskDeleteArgs,
    windowsWrapperContent,
    writeKhatmahMirror,
    writeScheduleFile,
} from '../electron/services/background.service.mjs';
import {
    notify,
    notifySendArgs,
    osascriptArgs,
    playAdhanSound,
    resolveAdhanFile,
    windowsToastScript,
} from '../electron/background/notifier.mjs';
import { processDueEvents } from '../electron/background/rukn-notify.mjs';
import { autostartTarget } from '../electron/services/autostart.service.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

/* Fixed "now": Monday 2026-11-30 10:00 local time. All instants below
 * are built from local wall-clock times so the tests are TZ-independent. */
const NOW = new Date(2026, 10, 30, 10, 0, 0).getTime();
const at = (dayOffset, h, m = 0) => {
    const d = new Date(2026, 10, 30 + dayOffset, h, m, 0, 0);
    return d.getTime();
};
const DAY = (offset) => ({
    instants: {
        fajr: at(offset, 5, 0),
        sunrise: at(offset, 6, 30),
        dhuhr: at(offset, 12, 0),
        asr: at(offset, 15, 0),
        maghrib: at(offset, 17, 30),
        isha: at(offset, 19, 0),
    },
});
const BASE_SETTINGS = {
    notifications_adhan: true,
    notifications_adhkar: true,
    adhan_mode: 'full',
    adhan_sound: true,
    adhkar_sound: true,
    adhan_bells: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
    adhan_remind_minutes: 0,
    morning_adhkar_time: '06:00',
    evening_adhkar_time: '16:30',
    morning_adhkar_enabled: true,
    evening_adhkar_enabled: true,
    kahf_reminder: true,
    kahf_reminder_time: '08:00',
    mulk_reminder: true,
    mulk_reminder_time: '21:00',
    popup_notifications: { enabled: false, quietFrom: '22:00', quietTo: '07:00' },
    background_notifications: true,
};
const PLAN = {
    id: 'k-test', currentPage: 100, durationDays: 30, dailyPages: 21,
    startPage: 1, startDate: '2026-11-30', pagesReadToday: 0, lastReadDate: '',
    reminderTime: '09:00', reminderEnabled: true, completed: false,
};

/* ---------- ids / dates ---------- */
test('1.1.13 schedule: event ids use the local date of the event', () => {
    assert.equal(eventId('prayer:fajr', at(0, 5, 0)), 'prayer:fajr:2026-11-30');
    assert.equal(eventId('wird', at(1, 9, 0)), 'wird:2026-12-01');
    assert.equal(dateStrLocal(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

/* ---------- quiet hours ---------- */
test('1.1.13 quiet: overnight window 22:00-07:00', () => {
    assert.equal(isQuietAt('22:00', '07:00', new Date(2026, 10, 30, 23, 0)), true);
    assert.equal(isQuietAt('22:00', '07:00', new Date(2026, 10, 30, 6, 59)), true);
    assert.equal(isQuietAt('22:00', '07:00', new Date(2026, 10, 30, 7, 0)), false);
    assert.equal(isQuietAt('22:00', '07:00', new Date(2026, 10, 30, 12, 0)), false);
    assert.equal(isQuietAt('22:00', '07:00', new Date(2026, 10, 30, 22, 0)), true);
});

test('1.1.13 quiet: daytime window and equal from/to means never quiet', () => {
    assert.equal(isQuietAt('13:00', '15:00', new Date(2026, 10, 30, 14, 0)), true);
    assert.equal(isQuietAt('13:00', '15:00', new Date(2026, 10, 30, 16, 0)), false);
    assert.equal(isQuietAt('22:00', '22:00', new Date(2026, 10, 30, 23, 0)), false);
    assert.equal(isQuietAt('bad', '07:00', new Date(2026, 10, 30, 23, 0)), false);
});

test('1.1.13 quiet: window end is 07:00 the next morning for a 23:30 event', () => {
    assert.equal(quietWindowEndMs('22:00', '07:00', at(0, 23, 30)), at(1, 7, 0));
    assert.equal(quietWindowEndMs('22:00', '07:00', at(0, 6, 0)), at(0, 7, 0));
    assert.equal(quietWindowEndMs('22:00', '07:00', at(0, 12, 0)), null);
});

test('1.1.13 quiet: adhkar defers to 07:00, adhan never defers', () => {
    const adhkar = { kind: 'adhkar', atMs: at(0, 6, 0), quiet: true };
    const deferred = applyQuietHours(adhkar, '22:00', '07:00');
    assert.equal(deferred.atMs, at(0, 7, 0));
    assert.equal(deferred.deferredFrom, at(0, 6, 0));
    const prayer = { kind: 'prayer', atMs: at(0, 5, 0), quiet: false };
    assert.equal(applyQuietHours(prayer, '22:00', '07:00').atMs, at(0, 5, 0));
    const midday = { kind: 'adhkar', atMs: at(0, 12, 0), quiet: true };
    assert.equal(applyQuietHours(midday, '22:00', '07:00').atMs, at(0, 12, 0));
});

/* ---------- wird ---------- */
test('1.1.13 wird: event carries today\'s page range and juz', () => {
    const e = wirdEventForPlan(PLAN, NOW);
    assert.ok(e, 'a wird event is expected');
    assert.equal(e.kind, 'wird');
    assert.equal(e.key, 'wird');
    assert.equal(e.route, '/wird');
    assert.equal(e.atMs, at(1, 9, 0), '09:00 already passed today, so tomorrow');
    assert.equal(e.id, 'wird:2026-12-01');
    assert.ok(e.body.includes('100'), 'body must name the start page');
    assert.ok(e.body.includes('120'), 'body must name the end page (100 + 21 - 1)');
    assert.equal(e.quiet, true);
    assert.equal(e.toleranceMs, REMINDER_TOLERANCE_MS);
});

test('1.1.13 wird: no event when off, done, completed, or already read', () => {
    assert.equal(wirdEventForPlan(null, NOW), null);
    assert.equal(wirdEventForPlan({ ...PLAN, reminderEnabled: false }, NOW), null);
    assert.equal(wirdEventForPlan({ ...PLAN, reminderTime: '' }, NOW), null);
    assert.equal(wirdEventForPlan({ ...PLAN, reminderTime: '9am' }, NOW), null);
    assert.equal(wirdEventForPlan({ ...PLAN, completed: true }, NOW), null);
    assert.equal(wirdEventForPlan({ ...PLAN, lastReadDate: '2026-11-30', pagesReadToday: 5 }, NOW), null);
    /* read yesterday does not suppress today */
    assert.ok(wirdEventForPlan({ ...PLAN, lastReadDate: '2026-11-29', pagesReadToday: 5 }, NOW));
});

/* ---------- schedule builder ---------- */
test('1.1.13 schedule: full mode builds 9 prayer events (past Fajr excluded)', () => {
    const events = buildBackgroundSchedule({ settings: BASE_SETTINGS, plan: null, days: [DAY(0), DAY(1)], nowMs: NOW });
    const prayers = events.filter((e) => e.kind === 'prayer');
    assert.deepEqual(prayers.map((e) => e.key), [
        'prayer:dhuhr', 'prayer:asr', 'prayer:maghrib', 'prayer:isha',
        'prayer:fajr', 'prayer:dhuhr', 'prayer:asr', 'prayer:maghrib', 'prayer:isha',
    ]);
    for (const p of prayers) {
        assert.equal(p.play, true, 'full mode plays the adhan');
        assert.equal(p.notifyOs, true);
        assert.equal(p.quiet, false, 'adhan is never quiet-deferred');
        assert.equal(p.toleranceMs, ADHAN_TOLERANCE_MS);
    }
    assert.ok(events.every((e, i) => i === 0 || events[i - 1].atMs <= e.atMs), 'events must be sorted');
});

test('1.1.13 schedule: silent mode schedules no prayer events (in-app only)', () => {
    const events = buildBackgroundSchedule({
        settings: { ...BASE_SETTINGS, adhan_mode: 'silent' },
        plan: null, days: [DAY(0), DAY(1)], nowMs: NOW,
    });
    assert.equal(events.filter((e) => e.kind === 'prayer').length, 0);
    assert.equal(events.filter((e) => e.kind === 'prayer-pre').length, 0);
});

test('1.1.13 schedule: notify mode has no sound; bells off drops a prayer', () => {
    const events = buildBackgroundSchedule({
        settings: { ...BASE_SETTINGS, adhan_mode: 'notify', adhan_bells: { ...BASE_SETTINGS.adhan_bells, asr: false } },
        plan: null, days: [DAY(0), DAY(1)], nowMs: NOW,
    });
    const prayers = events.filter((e) => e.kind === 'prayer');
    assert.equal(prayers.length, 7, 'asr today + asr tomorrow dropped');
    assert.ok(prayers.every((p) => p.play === false));
    assert.ok(prayers.every((p) => p.notifyOs === true));
});

test('1.1.13 schedule: master switch off kills prayer events; pre-adhan arming', () => {
    const off = buildBackgroundSchedule({
        settings: { ...BASE_SETTINGS, notifications_adhan: false },
        plan: null, days: [DAY(0), DAY(1)], nowMs: NOW,
    });
    assert.equal(off.filter((e) => e.kind === 'prayer' || e.kind === 'prayer-pre').length, 0);
    const pre = buildBackgroundSchedule({
        settings: { ...BASE_SETTINGS, adhan_remind_minutes: 10 },
        plan: null, days: [DAY(0)], nowMs: NOW,
    });
    const pres = pre.filter((e) => e.kind === 'prayer-pre');
    assert.equal(pres.length, 4, 'one pre-reminder per upcoming prayer today');
    assert.equal(pres[0].atMs, at(0, 11, 50));
    assert.equal(pres[0].play, false);
});

test('1.1.13 schedule: morning adhkar at 06:00 defers to 07:00 (quiet hours)', () => {
    const events = buildBackgroundSchedule({ settings: BASE_SETTINGS, plan: null, days: [DAY(0), DAY(1)], nowMs: NOW });
    const morning = events.find((e) => e.key === 'adhkar:morning');
    assert.ok(morning, 'morning adhkar must be scheduled');
    assert.equal(morning.atMs, at(1, 7, 0), '06:00 tomorrow is inside quiet hours, deferred to 07:00');
    assert.equal(morning.deferredFrom, at(1, 6, 0));
    const evening = events.find((e) => e.key === 'adhkar:evening');
    assert.equal(evening.atMs, at(0, 16, 30), 'evening is outside quiet hours');
    assert.equal(evening.deferredFrom, undefined);
});

test('1.1.13 schedule: wird + surah events, 48h horizon', () => {
    const events = buildBackgroundSchedule({ settings: BASE_SETTINGS, plan: PLAN, days: [DAY(0), DAY(1)], nowMs: NOW });
    const wird = events.find((e) => e.kind === 'wird');
    assert.ok(wird);
    assert.equal(wird.atMs, at(1, 9, 0));
    const kahf = events.find((e) => e.key === 'surah:kahf');
    const mulk = events.find((e) => e.key === 'surah:mulk');
    assert.equal(mulk.atMs, at(0, 21, 0));
    /* nothing beyond the 48 h window: Friday Kahf is 4 days out, so it
     * is dropped from this schedule and appears once it is closer. */
    assert.ok(events.every((e) => e.atMs <= NOW + 48 * 60 * 60 * 1000), 'horizon must hold');
    assert.equal(kahf, undefined, 'Friday Kahf is beyond 48 h, so it is dropped until closer');
});

test('1.1.13 schedule: Kahf appears once Friday is within 48 hours', () => {
    const thu = new Date(2026, 11, 3, 10, 0, 0).getTime(); /* Thursday */
    const events = buildBackgroundSchedule({ settings: BASE_SETTINGS, plan: null, days: [], nowMs: thu });
    const kahf = events.find((e) => e.key === 'surah:kahf');
    assert.ok(kahf, 'Friday 08:00 is ~22 h away, inside the window');
    assert.equal(kahf.atMs, new Date(2026, 11, 4, 8, 0, 0).getTime());
    assert.equal(kahf.route, '/quran/18');
});

/* ---------- due / next ---------- */
test('1.1.13 due: fire within tolerance, skip when too late, pending when future', () => {
    const events = [
        { id: 'prayer:fajr:2026-11-30', atMs: NOW - 60_000, toleranceMs: ADHAN_TOLERANCE_MS },
        { id: 'prayer:dhuhr:2026-11-30', atMs: NOW - 10 * 60_000, toleranceMs: ADHAN_TOLERANCE_MS },
        { id: 'adhkar:morning:2026-11-30', atMs: NOW - 9 * 60_000, toleranceMs: REMINDER_TOLERANCE_MS },
        { id: 'wird:2026-11-30', atMs: NOW + 60_000, toleranceMs: REMINDER_TOLERANCE_MS },
    ];
    const { fire, skip, pending } = dueEvents(events, NOW);
    assert.deepEqual(fire.map((e) => e.id), ['prayer:fajr:2026-11-30', 'adhkar:morning:2026-11-30']);
    assert.deepEqual(skip.map((e) => e.id), ['prayer:dhuhr:2026-11-30']);
    assert.deepEqual(pending.map((e) => e.id), ['wird:2026-11-30']);
});

test('1.1.13 due: nextDueEvent picks the earliest upcoming event', () => {
    const events = [
        { id: 'b', atMs: NOW + 5000 },
        { id: 'a', atMs: NOW + 1000 },
    ];
    assert.equal(nextDueEvent(events, NOW).id, 'a');
    assert.equal(nextDueEvent(events, NOW + 2000).id, 'b');
    assert.equal(nextDueEvent([], NOW), null);
});

/* ---------- fired marks ---------- */
test('1.1.13 dedup: markFired/isFired are pure and prune drops old days', () => {
    const m0 = {};
    const m1 = markFired(m0, 'prayer:fajr:2026-11-30', 'app', NOW);
    assert.equal(m0['prayer:fajr:2026-11-30'], undefined, 'must not mutate the input');
    assert.equal(isFired(m1, 'prayer:fajr:2026-11-30'), true);
    assert.equal(m1['prayer:fajr:2026-11-30'].by, 'app');
    assert.equal(isFired(m1, 'prayer:isha:2026-11-30'), false);
    const m2 = markFired(m1, 'wird:2026-11-26', 'helper', NOW);
    const pruned = pruneFiredMarks(m2, NOW);
    assert.equal(pruned['wird:2026-11-26'], undefined, '4 days old must be pruned');
    assert.ok(pruned['prayer:fajr:2026-11-30'], 'today must survive');
});

/* ---------- schedule file round-trip ---------- */
test('1.1.13 schedule file: validate/serialize round-trip, bad files rejected', () => {
    const events = buildBackgroundSchedule({ settings: BASE_SETTINGS, plan: PLAN, days: [DAY(0), DAY(1)], nowMs: NOW });
    const obj = serializeSchedule(events, NOW);
    assert.equal(obj.version, 1);
    const back = validateSchedule(obj);
    assert.equal(back.ok, true);
    assert.equal(back.events.length, events.length);
    assert.deepEqual(validateSchedule(null), { ok: false, events: [], error: 'not_an_object' });
    assert.deepEqual(validateSchedule({ version: 99, events: [] }).error, 'bad_version');
    assert.deepEqual(validateSchedule({ version: 1, events: [{ id: 'x' }] }).error, 'empty');
});

/* ---------- background service: file contract ---------- */
function tmpDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-bg-'));
}

test('1.1.13 service: write/read schedule + fired marks round-trip on disk', () => {
    const dir = tmpDir();
    const w = writeScheduleFile({ settings: BASE_SETTINGS, plan: PLAN, days: [DAY(0), DAY(1)], nowMs: NOW, userDataDir: dir });
    assert.equal(w.ok, true);
    assert.ok(w.events > 0);
    const back = readScheduleFile(dir);
    assert.equal(back.ok, true);
    assert.equal(back.events.length, w.events);
    assert.equal(wasEventFired(dir, 'prayer:dhuhr:2026-11-30'), false);
    markEventFired(dir, 'prayer:dhuhr:2026-11-30', 'helper', NOW);
    assert.equal(wasEventFired(dir, 'prayer:dhuhr:2026-11-30'), true);
    assert.equal(loadFiredMarks(dir)['prayer:dhuhr:2026-11-30'].by, 'helper');
    fs.rmSync(dir, { recursive: true, force: true });
});

test('1.1.13 service: khatmah mirror keeps only the fields the helper needs', () => {
    const dir = tmpDir();
    const plan = { ...PLAN, name: 'ختمتي', groups: [{ id: 'g1' }], secret: 'must-not-persist' };
    const w = writeKhatmahMirror(dir, plan);
    assert.equal(w.ok, true);
    assert.equal(w.plan.secret, undefined);
    assert.equal(w.plan.groups, undefined);
    assert.equal(w.plan.reminderTime, '09:00');
    const back = readKhatmahMirror(dir);
    assert.equal(back.reminderEnabled, true);
    assert.equal(sanitizeKhatmahMirror(null), null);
    assert.equal(sanitizeKhatmahMirror({ reminderTime: '08:00' }).reminderEnabled, false);
    fs.rmSync(dir, { recursive: true, force: true });
});

/* ---------- background service: install artefacts ---------- */
test('1.1.13 service: systemd unit runs the helper via ELECTRON_RUN_AS_NODE', () => {
    const unit = systemdUnitContent({ execPath: '/opt/Rukn/rukn', helperPath: '/opt/Rukn/resources/app.asar.unpacked/electron/background/rukn-notify.mjs', userDataDir: '/home/u/.config/altaqwaa/data' });
    assert.ok(unit.includes('[Unit]') && unit.includes('[Service]') && unit.includes('[Install]'));
    assert.ok(unit.includes('ELECTRON_RUN_AS_NODE=1'));
    assert.ok(unit.includes('rukn-notify.mjs'));
    assert.ok(unit.includes('Restart=on-failure'));
    assert.ok(unit.includes('RUKN_USER_DATA=/home/u/.config/altaqwaa/data'));
});

test('1.1.13 service: helper autostart entry + Windows wrapper/task', () => {
    const desktop = helperDesktopEntryContent({ execPath: '/opt/Rukn/rukn', helperPath: '/opt/x/rukn-notify.mjs' });
    assert.ok(desktop.startsWith('[Desktop Entry]'));
    assert.ok(desktop.includes('ELECTRON_RUN_AS_NODE=1'));
    assert.ok(desktop.includes('Name=Rukn background notifications'));
    const wrapper = windowsWrapperContent({ execPath: 'C:\\Program Files\\Rukn\\Rukn.exe', helperPath: 'C:\\Program Files\\Rukn\\resources\\app.asar.unpacked\\electron\\background\\rukn-notify.mjs' });
    assert.ok(wrapper.includes('set ELECTRON_RUN_AS_NODE=1'));
    assert.ok(wrapper.includes('rukn-notify.mjs'));
    assert.deepEqual(windowsTaskCreateArgs({ wrapperPath: 'C:\\x\\rukn-notify.cmd' }).slice(0, 4), ['/create', '/tn', 'RuknNotify', '/tr']);
    assert.deepEqual(windowsTaskDeleteArgs(), ['/delete', '/tn', 'RuknNotify', '/f']);
    assert.equal(helperPathFor({ packaged: true, resourcesPath: '/opt/Rukn/resources' }), '/opt/Rukn/resources/app.asar.unpacked/electron/background/rukn-notify.mjs');
});

test('1.1.13 service: applyBackground installs systemd, falls back to autostart, removes on disable', () => {
    const home = tmpDir();
    const userData = path.join(home, '.config', 'altaqwaa', 'data');
    const deps = {
        platform: 'linux', homedir: home, userDataDir: userData,
        execPath: '/opt/Rukn/rukn', helperPath: '/opt/Rukn/rukn-notify.mjs',
        execFn: (cmd, args) => ({ ok: cmd === 'systemctl', code: 0 }),
    };
    const on = applyBackground({ background_notifications: true }, deps);
    assert.equal(on.ok, true);
    assert.equal(on.method, 'systemd');
    assert.ok(fs.existsSync(path.join(home, '.config', 'systemd', 'user', 'rukn-notify.service')));
    const off = applyBackground({ background_notifications: false }, deps);
    assert.equal(off.enabled, false);
    assert.ok(!fs.existsSync(path.join(home, '.config', 'systemd', 'user', 'rukn-notify.service')));
    /* no systemd at all -> XDG autostart entry */
    const deps2 = { ...deps, execFn: () => ({ ok: false, code: 1, error: 'no systemctl' }) };
    const fb = applyBackground({ background_notifications: true }, deps2);
    assert.equal(fb.method, 'autostart');
    assert.ok(fs.existsSync(path.join(home, '.config', 'autostart', 'org.rukn.Rukn-notify.desktop')));
    const status = backgroundStatus({ background_notifications: true }, { ...deps2, platform: 'linux' });
    assert.equal(status.method, 'autostart');
    assert.equal(status.enabled, true);
    fs.rmSync(home, { recursive: true, force: true });
});

test('1.1.13 service: applyBackground on Windows creates the scheduled task', () => {
    const home = tmpDir();
    const userData = path.join(home, 'data');
    const seen = [];
    const deps = {
        platform: 'win32', homedir: home, userDataDir: userData,
        execPath: 'C:\\Program Files\\Rukn\\Rukn.exe', helperPath: 'C:\\x\\rukn-notify.mjs',
        execFn: (cmd, args) => { seen.push([cmd, ...args]); return { ok: true, code: 0 }; },
    };
    const on = applyBackground({ background_notifications: true }, deps);
    assert.equal(on.method, 'scheduled-task');
    assert.ok(fs.existsSync(path.join(userData, 'rukn-notify.cmd')));
    assert.ok(seen.some((c) => c[0] === 'schtasks.exe' && c.includes('/create')));
    fs.rmSync(home, { recursive: true, force: true });
});

/* ---------- notifier ---------- */
test('1.1.13 notifier: notify-send argv and Windows toast escaping', () => {
    assert.deepEqual(notifySendArgs({ title: 'تذكير', body: 'رُكن' }), [
        '--app-name=Rukn', '--icon=org.rukn.Rukn', '--urgency=normal', 'تذكير', 'رُكن',
    ]);
    const script = windowsToastScript({ title: "it's", body: 'a\'b' });
    assert.ok(script.includes("it''s"), 'single quotes must be doubled for PowerShell');
    assert.ok(script.includes('org.rukn.Rukn'));
    assert.deepEqual(osascriptArgs({ title: 't', body: 'b' })[0], '-e');
});

test('1.1.13 notifier: notify() dispatches per platform via the injected exec', () => {
    const calls = [];
    const execFn = (cmd, args) => { calls.push([cmd, ...args]); return { ok: true, code: 0 }; };
    assert.deepEqual(notify({ title: 't', body: 'b' }, { platform: 'linux', execFn }), { ok: true, method: 'notify-send' });
    assert.equal(calls[0][0], 'notify-send');
    calls.length = 0;
    assert.deepEqual(notify({ title: 't', body: 'b' }, { platform: 'win32', execFn }), { ok: true, method: 'windows-toast' });
    assert.equal(calls[0][0], 'powershell.exe');
    assert.deepEqual(notify({ title: 't', body: 'b' }, { platform: 'haiku', execFn }).ok, false);
    const failing = () => ({ ok: false, code: 1, error: 'no notify-send' });
    const r = notify({ title: 't', body: 'b' }, { platform: 'linux', execFn: failing });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'no notify-send');
});

test('1.1.13 notifier: adhan sound resolves bundled/custom files, plays best-effort', () => {
    const dir = tmpDir();
    const resDir = path.join(dir, 'resources');
    const adhanDir = path.join(resDir, 'audio', 'الأذان');
    fs.mkdirSync(adhanDir, { recursive: true });
    fs.writeFileSync(path.join(adhanDir, 'test.mp3'), 'fake');
    assert.equal(resolveAdhanFile('test.mp3', { resourcesDir: resDir, userDataDir: dir }), path.join(adhanDir, 'test.mp3'));
    assert.equal(resolveAdhanFile('missing.mp3', { resourcesDir: resDir, userDataDir: dir }), null);
    assert.equal(resolveAdhanFile('', { resourcesDir: resDir }), null);
    /* no player installed -> clean failure, never throws */
    const noPlayer = (cmd) => ({ ok: false, code: 1 });
    assert.deepEqual(playAdhanSound(path.join(adhanDir, 'test.mp3'), { platform: 'linux', execFn: noPlayer }).ok, false);
    assert.deepEqual(playAdhanSound(path.join(adhanDir, 'test.mp3'), { platform: 'win32' }).ok, false);
    assert.deepEqual(playAdhanSound('/nope.mp3', { platform: 'linux' }).ok, false);
    fs.rmSync(dir, { recursive: true, force: true });
});

/* ---------- helper pass ---------- */
test('1.1.13 helper: processDueEvents fires, dedups, skips missed + silent', () => {
    const events = [
        { id: 'prayer:fajr:2026-11-30', kind: 'prayer', atMs: NOW - 60_000, toleranceMs: ADHAN_TOLERANCE_MS, title: 'الفجر', body: '', notifyOs: true, play: true },
        { id: 'prayer:dhuhr:2026-11-30', kind: 'prayer', atMs: NOW - 60 * 60_000, toleranceMs: ADHAN_TOLERANCE_MS, title: 'الظهر', body: '', notifyOs: true },
        { id: 'wird:2026-11-30', kind: 'wird', atMs: NOW - 60_000, toleranceMs: REMINDER_TOLERANCE_MS, title: 'وردك', body: '', notifyOs: false },
    ];
    const sent = [];
    const res = processDueEvents({
        events, marks: {}, nowMs: NOW, settings: { athan: 'x.mp3' },
        notifyFn: ({ title }) => { sent.push(title); return { ok: true, method: 'notify-send' }; },
        playFn: () => ({ ok: true, method: 'paplay' }),
        platform: 'linux',
    });
    assert.deepEqual(res.fired, ['prayer:fajr:2026-11-30']);
    assert.deepEqual(sent, ['الفجر']);
    assert.deepEqual(res.skipped, ['prayer:dhuhr:2026-11-30', 'wird:2026-11-30']);
    assert.equal(isFired(res.marks, 'prayer:fajr:2026-11-30'), true);
    assert.equal(res.marks['prayer:dhuhr:2026-11-30'].skipped, true);
    /* second pass: nothing fires again */
    const res2 = processDueEvents({ events, marks: res.marks, nowMs: NOW, notifyFn: () => ({ ok: true, method: 'x' }), platform: 'linux' });
    assert.deepEqual(res2.fired, []);
    assert.deepEqual(res2.skipped, []);
});

test('1.1.13 helper: a failed OS notification is recorded, not retried silently', () => {
    const events = [{ id: 'prayer:fajr:2026-11-30', kind: 'prayer', atMs: NOW - 1000, toleranceMs: ADHAN_TOLERANCE_MS, title: 'الفجر', body: '', notifyOs: true }];
    const res = processDueEvents({
        events, marks: {}, nowMs: NOW,
        notifyFn: () => ({ ok: false, method: 'notify-send', error: 'no daemon' }),
        platform: 'linux',
    });
    assert.deepEqual(res.fired, []);
    assert.equal(res.failed.length, 1);
    assert.equal(res.failed[0].error, 'no daemon');
    assert.equal(res.marks['prayer:fajr:2026-11-30'].failed, true);
});

/* ---------- autostart: background mode boots hidden ---------- */
test('1.1.13 autostart: background_notifications boots the app hidden to the tray', () => {
    assert.deepEqual(autostartTarget({ autostart: true, background_notifications: true }), { enabled: true, args: ['--hidden'] });
    /* Rukn 1.1.13 (tray): an opted-in autostart now boots hidden to the
     * tray whenever tray mode is on (the default) — no window pops up
     * at login; the tray icon is how the app is opened. Turning the
     * tray off restores the plain launch. */
    assert.deepEqual(autostartTarget({ autostart: true }), { enabled: true, args: ['--hidden'] });
    assert.deepEqual(autostartTarget({ autostart: true, tray_mode: false }), { enabled: true, args: [] });
    assert.deepEqual(autostartTarget({ autostart: true, startHidden: true }), { enabled: true, args: ['--hidden'] });
    assert.deepEqual(autostartTarget({ prayer_widget_autostart: true, background_notifications: true }), { enabled: true, args: ['--prayer-widget'] });
    assert.deepEqual(autostartTarget({ autostart: false, background_notifications: true }), { enabled: false, args: [] });
});

/* ---------- wiring assertions (patched source tree) ---------- */
test('1.1.13 wiring: background_notifications setting defaults OFF', () => {
    const svc = read('electron/services/settings.service.mjs');
    assert.ok(svc.includes('background_notifications: false'), 'must default OFF (opt-in)');
    assert.ok(svc.includes("out.background_notifications = out.background_notifications === true"), 'must sanitize to boolean');
});

test('1.1.13 wiring: main keeps the app in the tray + writes the schedule', () => {
    const main = read('electron/main.mjs');
    assert.ok(main.includes('background_notifications'), 'main must check the background setting');
    assert.ok(main.includes('writeScheduleFile'), 'main must write the background schedule');
    assert.ok(main.includes('--notify-event'), 'main must handle the helper fallback flag');
    assert.ok(main.includes('fireScheduledEvent'), 'main must fire a scheduled event on demand');
});

test('1.1.13 wiring: notifications service dedups against the helper', () => {
    const svc = read('electron/services/notifications.service.mjs');
    assert.ok(svc.includes('wasEventFired') || svc.includes('loadFiredMarks'), 'service must consult the shared fired marks');
    assert.ok(svc.includes('markEventFired'), 'service must record its fires');
    assert.ok(svc.includes('fireScheduledEvent'), 'service must expose scheduled-event firing');
    assert.ok(svc.includes("_fireWird"), 'service must fire the wird event');
});

test('1.1.13 wiring: IPC applies background install + mirrors the khatmah plan', () => {
    const ipc = read('electron/ipc/app.ipc.mjs');
    assert.ok(ipc.includes("'background_notifications'"), 'IPC must treat the toggle as autostart + notify key');
    assert.ok(ipc.includes('background:status'), 'IPC must expose background status');
    assert.ok(ipc.includes('background:test'), 'IPC must expose a background test');
    assert.ok(ipc.includes('khatmah:mirror'), 'IPC must mirror the khatmah plan to disk');
    assert.ok(ipc.includes('applyBackground'), 'IPC must install/remove the helper on toggle');
});

test('1.1.13 wiring: Settings offers the toggle + explains the limits', () => {
    const page = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(page.includes('background_notifications'), 'Settings must offer the toggle');
    assert.ok(page.includes('التطبيق مغلق'), 'Settings must explain it works while closed');
    assert.ok(page.includes('backgroundStatus') || page.includes('background:status') || page.includes('background.status'), 'Settings must show the helper status');
    const bridge = read('renderer/src/lib/bridge.js');
    assert.ok(bridge.includes('khatmah'), 'bridge must expose the khatmah mirror');
    assert.ok(bridge.includes('background'), 'bridge must expose background status/test');
    const preload = read('electron/preload.cjs');
    assert.ok(preload.includes('khatmah'), 'preload must expose the khatmah mirror');
    assert.ok(preload.includes('background'), 'preload must expose background status/test');
});

test('1.1.13 wiring: Khatmah page mirrors the plan whenever it saves', () => {
    const page = read('renderer/src/pages/KhatmahPage.jsx');
    assert.ok(page.includes('khatmah.mirror') || page.includes('khatmahMirror'), 'KhatmahPage must mirror the plan to disk');
});

test('1.1.13 wiring: packaging ships the helper unpacked + a helper script', () => {
    const pkg = JSON.parse(read('package.json'));
    const files = (pkg.build && pkg.build.files) || [];
    assert.ok(files.some((f) => String(f).includes('electron/background') || String(f) === 'electron/**/*'), 'electron-builder must ship the helper (electron/**)');
    const unpack = (pkg.build && pkg.build.asarUnpack) || [];
    assert.ok(unpack.some((f) => String(f).includes('background-schedule')), 'helper libs must be unpacked from the asar');
    assert.ok(pkg.scripts && pkg.scripts['notify-helper'], 'package.json must add a notify-helper script');
});
