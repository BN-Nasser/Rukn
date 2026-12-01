/* Rukn 1.1.17 — prayer tracking + streaks + stats (pure lib).
 * Run: node --test test/prayer-tracker-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    markPrayer, markDayDone, daySummary, currentStreak, bestStreak,
    weekStats, monthStats, totalPrayed, totalMissed, emptyTracker, PRAYERS,
    loadTracker, saveTracker,
} from '../renderer/src/lib/prayer-tracker.js';

function fakeStorage() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
    };
}

test('markPrayer records statuses, unknown values are dropped', () => {
    let s = emptyTracker();
    s = markPrayer(s, '2026-12-01', 'fajr', 'done');
    s = markPrayer(s, '2026-12-01', 'dhuhr', 'late');
    s = markPrayer(s, '2026-12-01', 'isha', 'missed');
    s = markPrayer(s, '2026-12-01', 'asr', 'bogus');
    s = markPrayer(s, '2026-12-01', 'bogus-prayer', 'done');
    assert.equal(s.days['2026-12-01'].fajr, 'done');
    assert.equal(s.days['2026-12-01'].dhuhr, 'late');
    assert.equal(s.days['2026-12-01'].isha, 'missed');
    assert.equal(s.days['2026-12-01'].asr, undefined);
    assert.equal(s.days['2026-12-01']['bogus-prayer'], undefined);
    // clearing a mark removes the key
    s = markPrayer(s, '2026-12-01', 'isha', null);
    assert.equal(s.days['2026-12-01'].isha, undefined);
});

test('daySummary: complete only when all five are prayed', () => {
    assert.deepEqual(daySummary({}), { prayed: 0, missed: 0, marked: 0, complete: false });
    assert.equal(daySummary({ fajr: 'done', dhuhr: 'done', asr: 'done', maghrib: 'done', isha: 'late' }).complete, true);
    assert.equal(daySummary({ fajr: 'done', dhuhr: 'done', asr: 'done', maghrib: 'done', isha: 'missed' }).complete, false);
    assert.equal(daySummary({ fajr: 'done', dhuhr: 'done', asr: 'done', maghrib: 'done', isha: 'missed' }).prayed, 4);
});

test('markDayDone marks all five done', () => {
    const s = markDayDone(emptyTracker(), '2026-12-01');
    assert.equal(daySummary(s.days['2026-12-01']).complete, true);
    assert.equal(PRAYERS.length, 5);
});

test('currentStreak counts back from today, skips an unfinished today', () => {
    let s = emptyTracker();
    s = markDayDone(s, '2026-11-29');
    s = markDayDone(s, '2026-11-30');
    s = markDayDone(s, '2026-12-01');
    assert.equal(currentStreak(s, '2026-12-01'), 3);
    // today unfinished → streak is the run ending yesterday
    let s2 = emptyTracker();
    s2 = markDayDone(s2, '2026-11-29');
    s2 = markDayDone(s2, '2026-11-30');
    s2 = markPrayer(s2, '2026-12-01', 'fajr', 'done');
    assert.equal(currentStreak(s2, '2026-12-01'), 2);
    // a gap breaks the streak
    let s3 = emptyTracker();
    s3 = markDayDone(s3, '2026-11-28');
    s3 = markDayDone(s3, '2026-11-30');
    s3 = markDayDone(s3, '2026-12-01');
    assert.equal(currentStreak(s3, '2026-12-01'), 2);
});

test('bestStreak finds the longest run anywhere', () => {
    let s = emptyTracker();
    for (const d of ['2026-11-20', '2026-11-21', '2026-11-22']) s = markDayDone(s, d);
    s = markDayDone(s, '2026-11-25');
    s = markDayDone(s, '2026-11-26');
    assert.equal(bestStreak(s), 3);
    assert.equal(bestStreak(emptyTracker()), 0);
});

test('weekStats and monthStats count prayed prayers', () => {
    let s = emptyTracker();
    s = markDayDone(s, '2026-12-01');
    s = markPrayer(s, '2026-11-30', 'fajr', 'done');
    s = markPrayer(s, '2026-11-30', 'dhuhr', 'done');
    const w = weekStats(s, '2026-12-01');
    assert.equal(w.prayed, 7);
    assert.equal(w.total, 35);
    assert.equal(w.daysComplete, 1);
    assert.equal(w.percent, 20);
    const m = monthStats(s, '2026-12-01');
    assert.equal(m.daysSoFar, 1);
    assert.equal(m.prayed, 5);
    assert.equal(m.total, 5);
    assert.equal(m.percent, 100);
});

test('totals count prayed and missed across days', () => {
    let s = emptyTracker();
    s = markDayDone(s, '2026-12-01');
    s = markPrayer(s, '2026-11-30', 'fajr', 'missed');
    assert.equal(totalPrayed(s), 5);
    assert.equal(totalMissed(s), 1);
});

test('load/save round-trip with a fake storage', () => {
    const store = fakeStorage();
    globalThis.localStorage = store;
    try {
        let s = emptyTracker();
        s = markDayDone(s, '2026-12-01');
        assert.equal(saveTracker(s), true);
        const back = loadTracker();
        assert.equal(back.days['2026-12-01'].fajr, 'done');
        assert.equal(currentStreak(back, '2026-12-01'), 1);
        // corrupt JSON → empty state, never throws
        store.setItem('rukn-prayer-tracker-v1', '{oops');
        assert.deepEqual(loadTracker().days, {});
    } finally {
        delete globalThis.localStorage;
    }
});
