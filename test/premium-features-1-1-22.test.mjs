/* Rukn 1.1.22 — premium features batch: tahajjud last-third, voluntary
 * fasting tracker, mosque iqama offsets, imsakiya month model, and the
 * rawatib/duha/tahajjud background reminders. Pure-logic tests, no DOM. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    nightBounds,
    nightThirds,
    tahajjudStartMs,
    islamicMidnightMs,
    upcomingTahajjud,
} from '../renderer/src/lib/tahajjud.js';
import {
    fastingSuggestion,
    markFastingDay,
    isFasted,
    fastingSummary,
    nextFastingDay,
    loadFasting,
    FAST_MARK,
} from '../renderer/src/lib/voluntary-fasting.js';
import {
    DEFAULT_OFFSETS,
    addMosque,
    updateMosque,
    removeMosque,
    selectMosque,
    selectedMosque,
    iqamaTimes,
    loadIqama,
} from '../renderer/src/lib/iqama.js';
import { imsakiyaMonth, imsakiyaRow, imsakiyaText, formatHM, IMSAKIYA_COLUMNS } from '../renderer/src/lib/imsakiya.js';
import { hijriParts } from '../renderer/src/lib/hijri-calendar.js';
import {
    buildBackgroundSchedule,
    RAWATIB_TEXT_AR,
    DUHA_AFTER_SUNRISE_MIN,
    normalizeRawatibAfterMinutes,
} from '../renderer/src/lib/background-schedule.js';

const H = 3600000;
const MIN = 60000;

/* ---------- tahajjud ---------- */

test('night thirds: last third starts two thirds into the night', () => {
    const maghrib = Date.UTC(2026, 0, 1, 17, 0);
    const fajr = maghrib + 12 * H;
    assert.equal(tahajjudStartMs({ maghribMs: maghrib, nextFajrMs: fajr }), maghrib + 8 * H);
    assert.equal(islamicMidnightMs({ maghribMs: maghrib, nextFajrMs: fajr }), maghrib + 6 * H);
    const thirds = nightThirds({ maghribMs: maghrib, nextFajrMs: fajr });
    assert.equal(thirds.third.endMs, fajr);
    assert.equal(thirds.first.endMs, maghrib + 4 * H);
});

test('night bounds reject bad input', () => {
    assert.equal(nightBounds({ maghribMs: 100, nextFajrMs: 100 }), null);
    assert.equal(nightBounds({ maghribMs: NaN, nextFajrMs: 5 }), null);
    assert.equal(nightBounds({ maghribMs: 0, nextFajrMs: 30 * H }), null);
});

test('upcomingTahajjud only when still ahead', () => {
    const maghrib = Date.UTC(2026, 0, 1, 17, 0);
    const fajr = maghrib + 12 * H;
    const start = maghrib + 8 * H;
    assert.deepEqual(upcomingTahajjud({ maghribMs: maghrib, nextFajrMs: fajr, nowMs: maghrib + 2 * H }), { startMs: start, endMs: fajr });
    assert.equal(upcomingTahajjud({ maghribMs: maghrib, nextFajrMs: fajr, nowMs: start + 1 }), null);
});

/* ---------- voluntary fasting ---------- */

test('fasting suggestion: Mondays and Thursdays', () => {
    const monday = new Date(2026, 10, 2, 12, 0); /* 2026-11-02 is a Monday */
    assert.equal(monday.getDay(), 1);
    const s = fastingSuggestion(monday);
    assert.ok(s.fast);
    assert.ok(s.reasons.includes('سنة الاثنين'));
    const sunday = new Date(2026, 10, 1, 12, 0);
    assert.equal(sunday.getDay(), 0);
    const s2 = fastingSuggestion(sunday);
    assert.ok(!s2.reasons.includes('سنة الاثنين'));
});

test('fasting suggestion: white days and ashura via hijri parts', () => {
    /* find real dates through the same hijri conversion the app uses */
    const probe = new Date(2026, 0, 1, 12, 0);
    let white = null;
    let ashura = null;
    for (let i = 0; i < 370 && (!white || !ashura); i += 1) {
        const d = new Date(probe.getTime() + i * 86400000);
        const h = hijriParts(d);
        if (!h) break;
        if (!white && h.day === 13) white = d;
        if (!ashura && h.month === 1 && h.day === 10) ashura = d;
    }
    assert.ok(white, 'found a 13th');
    assert.ok(fastingSuggestion(white).reasons.includes('الأيام البيض'));
    assert.ok(ashura, 'found ashura');
    assert.ok(fastingSuggestion(ashura).reasons.includes('يوم عاشوراء'));
});

test('fasting suggestion: eid days are prohibited', () => {
    const probe = new Date(2026, 0, 1, 12, 0);
    let eid = null;
    for (let i = 0; i < 370 && !eid; i += 1) {
        const d = new Date(probe.getTime() + i * 86400000);
        const h = hijriParts(d);
        if (h && h.month === 10 && h.day === 1) eid = d;
    }
    assert.ok(eid, 'found eid al-fitr');
    const s = fastingSuggestion(eid);
    assert.equal(s.prohibited, true);
    assert.equal(s.fast, false);
});

test('fasting tracker: mark, unmark, summary', () => {
    let st = { days: {}, updatedAt: 0 };
    st = markFastingDay(st, '2026-11-02', true);
    st = markFastingDay(st, '2026-11-05', true);
    assert.equal(isFasted(st, '2026-11-02'), true);
    st = markFastingDay(st, '2026-11-02', false);
    assert.equal(isFasted(st, '2026-11-02'), false);
    st = markFastingDay(st, 'garbage', true);
    assert.equal(Object.keys(st.days).length, 1);
    const sum = fastingSummary(st, ['2026-11-05', '2026-11-06']);
    assert.equal(sum.fastedTotal, 1);
    assert.ok(sum.suggested >= 1); /* Thursday the 5th is suggested */
    assert.equal(sum.fastedSuggested, 1);
    assert.ok(nextFastingDay(new Date(2026, 10, 1, 12, 0)));
});

/* ---------- mosque iqama ---------- */

test('iqama: add/select/update/remove mosque', () => {
    let st = { mosques: [], selectedId: null, updatedAt: 0 };
    let id = 0;
    const gen = () => 'mq-test-' + (++id);
    let r = addMosque(st, { name: 'مسجد النور', offsets: { fajr: 25 } }, gen);
    st = r.state;
    assert.equal(r.id, 'mq-test-1');
    assert.equal(st.selectedId, 'mq-test-1');
    const m = selectedMosque(st);
    assert.equal(m.name, 'مسجد النور');
    assert.equal(m.offsets.fajr, 25);
    assert.equal(m.offsets.isha, DEFAULT_OFFSETS.isha);
    st = updateMosque(st, r.id, { offsets: { maghrib: 5 } });
    assert.equal(selectedMosque(st).offsets.maghrib, 5);
    const r2 = addMosque(st, { name: 'مسجد الفتح' }, gen);
    st = r2.state;
    st = selectMosque(st, 'mq-test-1');
    assert.equal(selectedMosque(st).name, 'مسجد النور');
    st = removeMosque(st, 'mq-test-1');
    assert.equal(selectedMosque(st).name, 'مسجد الفتح');
    assert.equal(addMosque(st, { name: '  ' }, gen).id, null);
});

test('iqama: times from adhan instants + sanitization survives reload', () => {
    let st = { mosques: [], selectedId: null, updatedAt: 0 };
    const r = addMosque(st, { name: 'مسجد النور', offsets: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 } });
    st = r.state;
    const base = Date.UTC(2026, 0, 1, 10, 0);
    const t = iqamaTimes(selectedMosque(st), { fajr: base, dhuhr: base + H, asr: null, maghrib: base + 3 * H, isha: base + 4 * H });
    assert.equal(t.fajr, base + 20 * MIN);
    assert.equal(t.maghrib, base + 3 * H + 10 * MIN);
    assert.equal(t.asr, null);
    /* offsets out of range fall back to defaults */
    st = updateMosque(st, r.id, { offsets: { fajr: 999 } });
    assert.equal(selectedMosque(st).offsets.fajr, DEFAULT_OFFSETS.fajr);
});

/* ---------- imsakiya ---------- */

test('imsakiya: row model has all columns, imsak = fajr - 10min', () => {
    const fajr = new Date(2026, 2, 5, 5, 30).getTime();
    const row = imsakiyaRow({ dateStr: '2026-03-05', times: { fajr, sunrise: fajr + H, dhuhr: fajr + 7 * H, asr: fajr + 10 * H, maghrib: fajr + 12 * H, isha: fajr + 14 * H } }, '2026-03-05');
    assert.equal(row.cells.imsak, '05:20');
    assert.equal(row.cells.fajr, '05:30');
    assert.equal(row.isToday, true);
    assert.equal(row.weekday.length > 0, true);
    assert.equal(IMSAKIYA_COLUMNS.length, 7);
    assert.equal(formatHM(null), '');
});

test('imsakiya: month model has one row per day (Cairo, UmmAlQura)', () => {
    const model = imsakiyaMonth({ lat: 30.0444, lon: 31.2357, method: 'Egyptian', year: 2026, month: 2, todayDateStr: '2026-02-10' });
    assert.equal(model.rows.length, 28);
    assert.ok(model.rows.every((r) => r.cells.fajr && r.cells.maghrib && r.cells.imsak));
    const today = model.rows.find((r) => r.isToday);
    assert.equal(today.dateStr, '2026-02-10');
    const text = imsakiyaText(model, { locationName: 'القاهرة' });
    assert.ok(text.includes('إمساكية 2/2026'));
    assert.ok(text.includes('القاهرة'));
});

/* ---------- background reminders ---------- */

const NOW = new Date(2026, 11, 3, 12, 0, 0).getTime();
function mkDays() {
    const day1 = new Date(2026, 11, 3, 0, 0, 0).getTime();
    const day2 = day1 + 86400000;
    const mk = (base) => ({
        instants: {
            fajr: base + 5 * H,
            sunrise: base + 6.5 * H,
            dhuhr: base + 12 * H,
            asr: base + 15 * H,
            maghrib: base + 17 * H,
            isha: base + 18.5 * H,
        },
    });
    return [mk(day1), mk(day2), mk(day2 + 86400000)];
}

test('rawatib reminders: opt-in, five per day, after adhan', () => {
    const days = mkDays();
    const off = buildBackgroundSchedule({ settings: { notifications_paused: false }, plan: null, days, nowMs: NOW });
    assert.equal(off.filter((e) => e.kind === 'rawatib').length, 0);
    const on = buildBackgroundSchedule({ settings: { rawatib_reminder: true }, plan: null, days, nowMs: NOW });
    const rawatib = on.filter((e) => e.kind === 'rawatib');
    /* today: dhuhr/asr/maghrib/isha (4, fajr already past) + tomorrow: 5
     * + the day after: fajr only (dhuhr+5min lands past the 48 h window) */
    assert.equal(rawatib.length, 10);
    assert.ok(rawatib.every((e) => RAWATIB_TEXT_AR[e.key.split(':')[1]]));
    const dhuhrR = rawatib.find((e) => e.key === 'rawatib:dhuhr');
    assert.equal(dhuhrR.atMs, new Date(2026, 11, 3, 12, 0).getTime() + 5 * MIN);
    assert.equal(normalizeRawatibAfterMinutes(0), 5);
    assert.equal(normalizeRawatibAfterMinutes(12), 12);
});

test('duha reminder: 20 min after sunrise by default', () => {
    const days = mkDays();
    const on = buildBackgroundSchedule({ settings: { duha_reminder: true }, plan: null, days, nowMs: NOW });
    const duha = on.filter((e) => e.kind === 'duha');
    assert.ok(duha.length >= 1);
    const day2 = new Date(2026, 11, 4, 0, 0, 0).getTime();
    /* 06:50 falls inside the default quiet window (22:00-07:00), so the
     * reminder is deferred to its end — never dropped. */
    assert.equal(day2 + 6.5 * H + DUHA_AFTER_SUNRISE_MIN * MIN < day2 + 7 * H, true);
    assert.equal(duha[0].atMs, day2 + 7 * H);
    assert.equal(duha[0].deferredFrom != null, true);
    const off = buildBackgroundSchedule({ settings: {}, plan: null, days, nowMs: NOW });
    assert.equal(off.filter((e) => e.kind === 'duha').length, 0);
});

test('tahajjud alarm: start of last third, opt-in, never quiet-deferred', () => {
    const days = mkDays();
    const on = buildBackgroundSchedule({
        settings: { tahajjud_alarm: true, popup_notifications: { quietFrom: '22:00', quietTo: '07:00' } },
        plan: null,
        days,
        nowMs: NOW,
    });
    const taj = on.filter((e) => e.kind === 'tahajjud');
    assert.ok(taj.length >= 1);
    const day1 = new Date(2026, 11, 3, 0, 0, 0).getTime();
    const expected = day1 + 17 * H + (2 * ((day1 + 86400000 + 5 * H) - (day1 + 17 * H))) / 3;
    assert.equal(taj[0].atMs, expected);
    assert.equal(taj[0].quiet, false); /* inside quiet hours but must not defer */
    const off = buildBackgroundSchedule({ settings: {}, plan: null, days, nowMs: NOW });
    assert.equal(off.filter((e) => e.kind === 'tahajjud').length, 0);
});

test('paused notifications suppress the new reminders too', () => {
    const days = mkDays();
    const out = buildBackgroundSchedule({
        settings: { notifications_paused: true, rawatib_reminder: true, duha_reminder: true, tahajjud_alarm: true },
        plan: null,
        days,
        nowMs: NOW,
    });
    assert.equal(out.length, 0);
});

/* storage loaders tolerate a missing localStorage (node) */
test('storage loaders degrade without localStorage', () => {
    assert.deepEqual(loadFasting(), { days: {}, updatedAt: 0 });
    assert.deepEqual(loadIqama(), { mosques: [], selectedId: null, updatedAt: 0 });
    assert.equal(FAST_MARK, 'fasted');
});

/* ---------- prayer tools payloads (persistent alert + auto-silent) ---------- */
import {
    prayerAlertPayload,
    autoSilentPayload,
    ALERT_PRAYERS,
} from '../renderer/src/lib/prayer-tools.js';

const CAIRO = { prayer_lat: '30.0444', prayer_lon: '31.2357', Calculation: 'Egyptian' };

test('prayer alert payload: disabled or no location -> empty', () => {
    assert.deepEqual(prayerAlertPayload({}), { enabled: false, prayers: [] });
    assert.deepEqual(prayerAlertPayload({ nextprayer_alert: true }), { enabled: false, prayers: [] });
});

test('prayer alert payload: next prayers with Arabic names, future only', () => {
    const nowMs = new Date(2026, 11, 3, 12, 0, 0).getTime();
    const p = prayerAlertPayload({ ...CAIRO, nextprayer_alert: true }, nowMs);
    assert.equal(p.enabled, true);
    assert.ok(p.prayers.length >= 3 && p.prayers.length <= 10);
    assert.deepEqual(ALERT_PRAYERS, ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    assert.ok(p.prayers.every((x) => x.atMs > nowMs - 60000 && typeof x.name === 'string' && x.name.length > 0));
    /* ascending order */
    for (let i = 1; i < p.prayers.length; i += 1) assert.ok(p.prayers[i].atMs >= p.prayers[i - 1].atMs);
});

test('auto-silent payload: events future only, restore minutes clamped', () => {
    const nowMs = new Date(2026, 11, 3, 12, 0, 0).getTime();
    const off = autoSilentPayload({}, nowMs);
    assert.equal(off.enabled, false);
    const p = autoSilentPayload({ ...CAIRO, auto_silent: true, auto_silent_restore_minutes: 9999 }, nowMs);
    assert.equal(p.enabled, true);
    assert.equal(p.restoreMinutes, 30); /* out-of-range falls back */
    assert.ok(p.events.length >= 3);
    assert.ok(p.events.every((e) => e > nowMs));
    const p2 = autoSilentPayload({ ...CAIRO, auto_silent: true, auto_silent_restore_minutes: 45 }, nowMs);
    assert.equal(p2.restoreMinutes, 45);
});
