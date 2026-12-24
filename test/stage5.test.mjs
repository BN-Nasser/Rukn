/* Stage 5 (§5 desktop equivalents): backup round-trip + secret refusal,
 * imsakiya month, tahajjud maths, fasting log, iqama one-int shape,
 * Hijri occasions, per-prayer adhan resolution, reading goals dwell,
 * home layout reducer, PDF structure, parity with electron mirrors. */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { buildBackup, parseBackup, restorePlan, findSecret } from '../renderer/src/lib/backup.js';
import { writeBackup, readBackup, backupStatus } from '../electron/services/backup.service.mjs';
import { buildImsakiya, arabicTime, shiftMonth } from '../renderer/src/lib/imsakiya.js';
import { jpegToPdf, A4_LANDSCAPE } from '../renderer/src/lib/pdf-export.js';
import { lastThirdStart, nightParts, qiyamTonight } from '../renderer/src/lib/tahajjud.js';
import { toggleFastDay, fastingMonth, fastingStats } from '../renderer/src/lib/voluntary-fasting.js';
import { iqamaMinutesFor, iqamaLabel, normalizeIqama } from '../renderer/src/lib/iqama.js';
import { iqamaValue, buildWidgetPayload } from '../renderer/src/lib/widgets.js';
import {
    OCCASIONS, occasionDatesForYear, occasionAlerts, gregorianOfHijri, upcomingOccasions,
} from '../renderer/src/lib/hijri-occasions.js';
import { resolveAdhanFile } from '../renderer/src/lib/adhan-sounds.js';
import {
    emptyGoals, createDwellTracker, goalsStats, loadGoals, saveGoals, DWELL_MS,
} from '../renderer/src/lib/quran-goals.js';
import { normalizeHomeLayout, homeLayoutReducer, visibleHomeCards } from '../renderer/src/lib/home-layout.js';
import * as core from '../electron/services/stage5-core.mjs';
import { monthTimes } from '../electron/services/prayer.service.mjs';

const CAIRO = {
    prayer_lat: '30.0444', prayer_lon: '31.2357',
    prayer_timezone: 'Africa/Cairo', Calculation: 'Egyptian',
};

/* ---------- 5.1 backup ---------- */
test('backup: round-trip write -> mutate -> restore -> compare', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-backup-'));
    const settings = { theme_name: 'emerald', iqama_minutes: 20, fasting_log: { '2026-12-23': true }, backup_folder: dir };
    const payload = buildBackup({
        settings,
        local: {
            khatma: JSON.stringify({ plan: { name: 'ختمتي', pagesReadToday: 4 }, history: [1] }),
            notes: JSON.stringify({ '2:255': 'note' }),
            reading: JSON.stringify({ page: 42, surah: 2, ayah: 255 }),
            goals: JSON.stringify({ goalPages: 5, log: {} }),
        },
        bookmarks: [{ id: 7 }],
        widgets: [{ widgetId: 'next', preset: 'midnight-gold' }],
        now: new Date('2026-12-23T10:00:00Z'),
    });
    assert.equal(payload.format, 'rukn-backup');
    assert.equal(payload.version, 1);
    assert.equal(payload.data.settings.backup_folder, undefined, 'folder path is machine-local');
    writeBackup(dir, payload);
    /* mutate live settings, then restore from disk */
    settings.theme_name = 'rose';
    const restored = readBackup(dir);
    const plan = restorePlan(restored);
    assert.equal(plan.settings.theme_name, 'emerald');
    assert.equal(JSON.parse(plan.local['rukn-khatmah-v1']).plan.pagesReadToday, 4);
    assert.equal(JSON.parse(plan.local['rukn-reader-state-v1']).page, 42);
    assert.deepEqual(plan.bookmarks, [{ id: 7 }]);
    assert.equal(plan.widgets[0].widgetId, 'next');
    /* second write keeps the previous file as undo snapshot */
    writeBackup(dir, buildBackup({ settings: { theme_name: 'rose' }, now: new Date() }));
    const status = backupStatus(dir);
    assert.equal(status.exists, true);
    assert.equal(status.prevExists, true);
    const prev = parseBackup(fs.readFileSync(path.join(dir, 'rukn-backup.prev.json'), 'utf8'));
    assert.equal(prev.data.settings.theme_name, 'emerald');
    fs.rmSync(dir, { recursive: true, force: true });
});

test('backup: secret patterns refuse the write', () => {
    assert.throws(
        () => buildBackup({ settings: { api_token: 'abc123' } }),
        (e) => e.code === 'secret',
    );
    assert.throws(
        () => buildBackup({ settings: { note: 'ghp_1234567890abcdefghij1234' } }),
        (e) => e.code === 'secret',
    );
    assert.equal(findSecret({ theme_name: 'emerald', fasting_log: {} }), null);
    assert.throws(() => parseBackup('{"format":"other","version":1,"data":{}}'), (e) => e.code === 'invalid');
});

/* ---------- 5.2 imsakiya ---------- */
test('imsakiya: known month complete, monotonic, today marked', () => {
    const res = monthTimes(CAIRO, 2026, 1); /* February 2026 */
    assert.equal(res.rows.length, 28);
    const ims = buildImsakiya(res.rows, 2026, 1, new Date(2026, 1, 18));
    assert.equal(ims.daysInMonth, 28);
    assert.equal(ims.complete, true);
    assert.equal(ims.rows.filter((r) => r.today).length, 1);
    assert.equal(ims.rows[17].today, true);
    for (const r of ims.rows) {
        assert.ok(r.suhoorMs < r.iftarMs, `day ${r.day} suhoor before iftar`);
    }
    /* fajr drifts earlier through February in Cairo; maghrib later */
    assert.ok(ims.rows[27].suhoorMs - 27 * 86400000 < ims.rows[0].suhoorMs);
    assert.ok(ims.rows[27].iftarMs - 27 * 86400000 > ims.rows[0].iftarMs);
    assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
    assert.equal(arabicTime('5:12 AM'), '٥:١٢ ص');
    assert.equal(arabicTime('5:32 PM'), '٥:٣٢ م');
});

test('pdf export: one A4 landscape page, embedded JPEG, valid xref offsets', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
    const pdf = jpegToPdf(jpeg, 1754, 1240);
    const text = Buffer.from(pdf).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.ok(text.includes(`/MediaBox [0 0 ${A4_LANDSCAPE.widthPt} ${A4_LANDSCAPE.heightPt}]`));
    assert.ok(text.includes('/Filter /DCTDecode'));
    assert.ok(text.includes('/Count 1'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
    const xrefAt = Number(text.match(/startxref\n(\d+)/)[1]);
    assert.equal(text.slice(xrefAt, xrefAt + 4), 'xref');
    for (let i = 1; i <= 5; i += 1) {
        const off = Number(text.slice(xrefAt).match(new RegExp(`\\n(\\d{10}) 00000 n`, 'g'))[i - 1].trim().split(' ')[0]);
        assert.ok(text.slice(off).startsWith(`${i} 0 obj`), `object ${i} offset`);
    }
});

/* ---------- 5.5 tahajjud ---------- */
test('tahajjud: short and long nights, always between maghrib and fajr', () => {
    const H = 3600000;
    const maghrib = new Date(2026, 5, 21, 19, 0).getTime(); /* summer */
    const shortFajr = maghrib + 8 * H;
    const short = nightParts(maghrib, shortFajr);
    assert.ok(short.lastThird > maghrib && short.lastThird < shortFajr);
    assert.equal(short.lastThird, maghrib + Math.round((2 / 3) * 8 * H));
    const winterMaghrib = new Date(2026, 11, 21, 17, 0).getTime();
    const longFajr = winterMaghrib + 14 * H;
    const long = nightParts(winterMaghrib, longFajr);
    assert.ok(long.lastThird > winterMaghrib && long.lastThird < longFajr);
    assert.equal(lastThirdStart(longFajr, winterMaghrib), null);
    const q = qiyamTonight({
        instants: { maghrib, fajr: maghrib - 16 * H },
        tomorrowFajrMs: shortFajr, yesterdayMaghribMs: maghrib - 24 * H,
        now: maghrib + H,
    });
    assert.equal(q.phase, 'night');
    assert.equal(q.lastThird, short.lastThird);
});

/* ---------- 5.6 fasting ---------- */
test('fasting: add, remove, month rollover, future refused', () => {
    let log = {};
    log = toggleFastDay(log, '2026-12-23', '2026-12-23');
    assert.equal(log['2026-12-23'], true);
    log = toggleFastDay(log, '2026-12-24', '2026-12-23'); /* future */
    assert.equal(log['2026-12-24'], undefined);
    log = toggleFastDay(log, '2026-12-23', '2026-12-23');
    assert.equal(log['2026-12-23'], undefined);
    log = { '2026-11-30': true, '2026-12-01': true, '2026-12-23': true };
    const dec = fastingMonth(log, 2026, 11, new Date(2026, 11, 23));
    assert.equal(dec.daysInMonth, 31);
    assert.equal(dec.count, 2);
    assert.equal(dec.weeks.flat().filter((c) => c && c.today).length, 1);
    const stats = fastingStats(log, new Date(2026, 11, 23));
    assert.equal(stats.thisMonth, 2);
    assert.equal(stats.today, true);
});

/* ---------- 5.7 iqama ---------- */
test('iqama: minutes/absolute per prayer, one int shape, missing = dash', () => {
    const adhan = new Date(2026, 11, 23, 5, 10).getTime();
    const settings = {
        iqama: { fajr: { mode: 'minutes', value: 25 }, dhuhr: { mode: 'time', value: '12:30' }, asr: null },
        iqama_minutes: 15,
    };
    assert.equal(iqamaMinutesFor(settings, 'fajr', adhan), 25);
    const dhuhrAdhan = new Date(2026, 11, 23, 11, 55).getTime();
    assert.equal(iqamaMinutesFor(settings, 'dhuhr', dhuhrAdhan), 35);
    assert.equal(iqamaMinutesFor(settings, 'asr', adhan), 15, 'legacy fallback');
    assert.equal(iqamaMinutesFor({ iqama: {} }, 'fajr', adhan), null);
    assert.equal(iqamaLabel({ iqama: {} }, 'fajr', adhan), 'الإقامة: —');
    /* widget payload: integer or dash, never an object */
    assert.equal(iqamaValue(settings, 'fajr', adhan), 25);
    assert.equal(iqamaValue({}, 'fajr', adhan), '—');
    const payload = buildWidgetPayload({
        prayer: { nextPrayer: 'fajr', nextPrayerAt: adhan, fajr: '5:10 AM' },
        settings,
    });
    assert.equal(payload.iqamaMinutes, 25);
    assert.ok(Number.isInteger(payload.iqamaMinutes));
    assert.deepEqual(normalizeIqama({ fajr: { mode: 'minutes', value: 999 } }).fajr, null);
});

/* ---------- 5.9 occasions ---------- */
test('occasions: 13 dates for a known Hijri year, alerts off by default', () => {
    assert.equal(OCCASIONS.length, 13);
    const dates = occasionDatesForYear(1447);
    assert.equal(dates.length, 13);
    const byId = Object.fromEntries(dates.map((d) => [d.id, d.date]));
    const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    assert.equal(key(byId['new-year']), '2025-6-26');
    assert.equal(key(byId.ramadan), '2026-2-18');
    assert.equal(key(byId['eid-fitr']), '2026-3-20');
    assert.equal(key(gregorianOfHijri(1447, 12, 9)), key(byId.arafah));
    assert.deepEqual(occasionAlerts({}, new Date(2026, 0, 1)), [], 'off by default');
    const alerts = occasionAlerts(
        { occasions: { ramadan: { day: true, eve: true } } },
        new Date(2026, 0, 1),
    );
    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].kind, 'eve');
    assert.equal(new Date(alerts[0].at).getDate(), 17);
    assert.equal(new Date(alerts[1].at).getHours(), 8);
    const up = upcomingOccasions(new Date(2026, 1, 17), 3);
    assert.equal(up[0].id, 'ramadan');
    assert.equal(up[0].daysUntil, 1);
});

/* ---------- 5.10 per-prayer adhan ---------- */
test('adhan: resolution per-prayer -> default -> bundled', () => {
    const available = ['default.mp3', 'fajr-special.mp3', 'عبدالمجيد_السريحي.mp3'];
    const settings = { athan: 'default.mp3', athan_fajr: 'fajr-special.mp3' };
    assert.deepEqual(resolveAdhanFile(settings, 'fajr', available), { file: 'fajr-special.mp3', source: 'per-prayer' });
    assert.deepEqual(resolveAdhanFile(settings, 'dhuhr', available), { file: 'default.mp3', source: 'default' });
    assert.deepEqual(resolveAdhanFile({ athan: 'gone.mp3', athan_fajr: 'gone2.mp3' }, 'fajr', available),
        { file: 'عبدالمجيد_السريحي.mp3', source: 'bundled' });
});

/* ---------- 5.11 goals ---------- */
test('goals: dwell threshold, counted once, streak breaks, 120-day prune', () => {
    const state = emptyGoals();
    state.goalPages = 2;
    const tracker = createDwellTracker(state);
    const t0 = new Date(2026, 11, 23, 10, 0).getTime();
    tracker.see([10], t0);
    assert.deepEqual(tracker.see([11], t0 + DWELL_MS - 1000), [], 'swipe past does not count');
    tracker.see([11, 12], t0 + DWELL_MS);
    assert.deepEqual(tracker.tick(t0 + DWELL_MS * 2).sort(), [11, 12]);
    assert.deepEqual(tracker.tick(t0 + DWELL_MS * 3), [], 'counts once per day');
    const stats = goalsStats(state, new Date(2026, 11, 23));
    assert.equal(stats.today, 2);
    assert.equal(stats.todayPct, 100);
    assert.equal(stats.distinct, 2);
    /* streak: yesterday met, day before missed -> streak 2 (today+yesterday) */
    state.log['2026-12-22'] = [1, 2];
    assert.equal(goalsStats(state, new Date(2026, 11, 23)).streak, 2);
    state.log['2026-12-22'] = [1]; /* below goal */
    assert.equal(goalsStats(state, new Date(2026, 11, 23)).streak, 1);
    /* storage round-trip + prune */
    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    state.log['2020-01-01'] = [5];
    saveGoals(state, storage);
    const loaded = loadGoals(storage);
    assert.equal(loaded.log['2020-01-01'], undefined, 'older than 120 days pruned');
    assert.equal(loaded.goalPages, 2);
});

/* ---------- 5.12 home layout ---------- */
test('home layout: unknown dropped, missing appended, reset, hide', () => {
    /* widgets live in Settings now; a stored 'widgets' card drops out.
     * A pre-v2 layout migrates: browse + shortcuts start hidden. */
    const norm = normalizeHomeLayout({ order: ['browse', 'widgets', 'nope', 'wird'], hidden: ['day', 'nope'] });
    assert.deepEqual(norm.order, ['browse', 'wird', 'today', 'day']);
    assert.deepEqual(norm.hidden, ['day', 'browse']);
    assert.deepEqual(visibleHomeCards(norm), ['wird', 'today']);
    const moved = homeLayoutReducer(norm, { type: 'move', id: 'day', toIndex: 0 });
    assert.equal(moved.order[0], 'day');
    const reset = homeLayoutReducer(moved, { type: 'reset' });
    assert.deepEqual(reset, { v: 2, order: ['wird', 'today', 'day', 'browse'], hidden: ['browse'] });
    const allHidden = normalizeHomeLayout({ v: 2, order: [], hidden: ['wird', 'today', 'day', 'browse'] });
    assert.deepEqual(allHidden.hidden, ['browse'], 'never hide every purposeful section');
});

/* ---------- parity: electron mirror ---------- */
test('stage5 core parity with renderer libs', () => {
    assert.equal(core.lastThirdStart(1000, 1000 + 9 * 3600000), lastThirdStart(1000, 1000 + 9 * 3600000));
    assert.deepEqual(core.OCCASIONS, OCCASIONS);
    const settings = { occasions: { ramadan: { day: true, eve: true } } };
    assert.deepEqual(
        core.occasionAlerts(settings, new Date(2026, 0, 1)).map((a) => [a.id, a.kind, a.at]),
        occasionAlerts(settings, new Date(2026, 0, 1)).map((a) => [a.id, a.kind, a.at]),
    );
    const adhanSettings = { athan: 'd.mp3', athan_fajr: 'f.mp3' };
    assert.deepEqual(core.resolveAdhanFile(adhanSettings, 'fajr', ['d.mp3', 'f.mp3']),
        resolveAdhanFile(adhanSettings, 'fajr', ['d.mp3', 'f.mp3']));
    const iqSettings = { iqama: { fajr: { mode: 'time', value: '05:35' } } };
    const adhan = new Date(2026, 11, 23, 5, 10).getTime();
    assert.equal(core.iqamaMinutesFor(iqSettings, 'fajr', adhan), iqamaMinutesFor(iqSettings, 'fajr', adhan));
});

/* ---------- settings defaults parity + nav ---------- */
test('stage5 settings keys exist in desktop + mobile defaults, nav stays 7', () => {
    const desktop = fs.readFileSync(new URL('../electron/services/settings.service.mjs', import.meta.url), 'utf8');
    const mobile = fs.readFileSync(new URL('../renderer/src/mobile/settings.js', import.meta.url), 'utf8');
    for (const key of ['backup_folder', 'backup_auto', 'iqama', 'qiyam_alarm', 'occasions',
        'athan_fajr', 'athan_isha', 'home_layout', 'notifications_wird', 'mute_inapp_during_adhan']) {
        assert.ok(desktop.includes(`${key}:`), `desktop ${key}`);
        assert.ok(mobile.includes(`${key}:`), `mobile ${key}`);
    }
    const nav = fs.readFileSync(new URL('../renderer/src/lib/nav-items.js', import.meta.url), 'utf8');
    assert.equal((nav.match(/label: '(الرئيسية|المصحف|الختمة|الأذكار|الصلاة|المكتبة|الإعدادات)', icon:/g) || []).length, 7);
    for (const route of ['/imsakiya', '/fasting', '/goals']) assert.ok(nav.includes(route), route);
});
