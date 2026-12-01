import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_GOAL, LEVELS, emptyHabits, normalizeHabits, addReading,
    recordReading, setGoal, dayTotal, totals, lastNDaysTotals, lastNDays,
    goalProgress, goalMet, currentStreak, longestStreak, levelFor,
    mergeHabits, todayStr,
} from '../renderer/src/lib/habits.js';

function fakeStorage(initial = {}) {
    const m = new Map(Object.entries(initial));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
        _map: m,
    };
}
function withStorage(store, fn) {
    const prev = globalThis.localStorage;
    globalThis.localStorage = store;
    try { return fn(); } finally {
        if (prev === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prev;
    }
}

test('empty habits: default goal is 10 pages (one hizb) a day', () => {
    const s = emptyHabits();
    assert.deepEqual(s.goal, { type: 'pages', amount: 10 });
    assert.deepEqual(s.goal, DEFAULT_GOAL);
    assert.deepEqual(s.log, {});
});

test('recordReading accumulates pages/ayahs/minutes per day', () => {
    withStorage(fakeStorage(), () => {
        recordReading({ date: '2026-12-01', pages: 10, ayahs: 150, minutes: 20 });
        recordReading({ date: '2026-12-01', pages: 5 });
        recordReading({ date: '2026-12-02', ayahs: 30 });
        const s = JSON.parse(globalThis.localStorage.getItem('rukn-habits-v1'));
        assert.deepEqual(s.log['2026-12-01'], { pages: 15, ayahs: 150, minutes: 20 });
        assert.deepEqual(s.log['2026-12-02'], { pages: 0, ayahs: 30, minutes: 0 });
    });
});

test('recordReading ignores empty input; invalid date falls back to today', () => {
    withStorage(fakeStorage(), () => {
        assert.equal(recordReading({ date: '2026-12-01' }), null); // nothing to record
        const s = recordReading({ date: 'not-a-date', pages: 5 });
        assert.ok(s);
        assert.equal(s.log[todayStr()].pages, 5);
    });
});

test('addReading is pure: does not mutate the input state', () => {
    const s = emptyHabits();
    const next = addReading(s, { date: '2026-12-01', pages: 10 });
    assert.deepEqual(s.log, {});
    assert.equal(next.log['2026-12-01'].pages, 10);
});

test('goalProgress: met when today reaches the goal, pct capped at 100', () => {
    let s = emptyHabits();
    s = addReading(s, { date: '2026-12-01', pages: 6 });
    assert.deepEqual(goalProgress(s, '2026-12-01'), { type: 'pages', target: 10, done: 6, pct: 60, met: false });
    assert.equal(goalMet(s, '2026-12-01'), false);
    s = addReading(s, { date: '2026-12-01', pages: 4 });
    assert.equal(goalMet(s, '2026-12-01'), true);
    s = addReading(s, { date: '2026-12-01', pages: 100 });
    assert.equal(goalProgress(s, '2026-12-01').pct, 100);
});

test('setGoal validates type and amount', () => {
    let s = setGoal(emptyHabits(), 'ayahs', 50);
    assert.deepEqual(s.goal, { type: 'ayahs', amount: 50 });
    s = setGoal(s, 'minutes', 0); // below 1 -> default amount for the type
    assert.equal(s.goal.type, 'minutes');
    assert.ok(s.goal.amount >= 1);
    s = setGoal(s, 'nope', 5); // unknown type -> default goal
    assert.deepEqual(s.goal, DEFAULT_GOAL);
});

test('currentStreak counts consecutive days, tolerates today not logged yet', () => {
    const log = {
        '2026-11-29': { pages: 5, ayahs: 0, minutes: 0 },
        '2026-11-30': { pages: 5, ayahs: 0, minutes: 0 },
        '2026-12-01': { pages: 5, ayahs: 0, minutes: 0 },
    };
    assert.equal(currentStreak(log, '2026-12-01'), 3);
    assert.equal(currentStreak(log, '2026-12-02'), 3); // today not logged yet: streak survives
    assert.equal(currentStreak(log, '2026-12-03'), 0); // a full missed day breaks it
    assert.equal(currentStreak({ '2026-12-01': { pages: 1, ayahs: 0, minutes: 0 } }, '2026-12-01'), 1);
    assert.equal(currentStreak({}, '2026-12-01'), 0);
});

test('longestStreak finds the best run, ignoring gaps', () => {
    const log = {
        '2026-11-01': { pages: 1, ayahs: 0, minutes: 0 },
        '2026-11-02': { pages: 1, ayahs: 0, minutes: 0 },
        '2026-11-04': { pages: 1, ayahs: 0, minutes: 0 },
        '2026-11-05': { pages: 1, ayahs: 0, minutes: 0 },
        '2026-11-06': { pages: 1, ayahs: 0, minutes: 0 },
        '2026-11-07': { pages: 1, ayahs: 0, minutes: 0 },
    };
    assert.equal(longestStreak(log), 4);
    assert.equal(longestStreak({}), 0);
});

test('totals and lastNDaysTotals sum correctly', () => {
    let s = emptyHabits();
    s = addReading(s, { date: '2026-12-01', pages: 10, ayahs: 100, minutes: 15 });
    s = addReading(s, { date: '2026-11-30', pages: 5, ayahs: 50, minutes: 10 });
    s = addReading(s, { date: '2026-11-20', pages: 2, ayahs: 20, minutes: 5 });
    assert.deepEqual(totals(s.log), { pages: 17, ayahs: 170, minutes: 30, days: 3 });
    const week = lastNDaysTotals(s.log, 7, '2026-12-01');
    assert.deepEqual(week, { pages: 15, ayahs: 150, minutes: 25, days: 2 });
    const series = lastNDays(s.log, 3, '2026-12-01');
    assert.equal(series.length, 3);
    assert.equal(series[2].date, '2026-12-01');
    assert.equal(series[2].pages, 10);
    assert.equal(series[0].pages, 0); // 2026-11-29: nothing logged
});

test('dayTotal returns zeros for missing or invalid dates', () => {
    assert.deepEqual(dayTotal({}, '2026-12-01'), { pages: 0, ayahs: 0, minutes: 0 });
    assert.deepEqual(dayTotal({}, 'bogus'), { pages: 0, ayahs: 0, minutes: 0 });
});

test('levelFor: thresholds at 0/100/500/1500/3000/6236/12472/31180 ayahs', () => {
    assert.equal(levelFor(0).name, 'مبتدئ');
    assert.equal(levelFor(0).level, 1);
    assert.equal(levelFor(99).name, 'مبتدئ');
    assert.equal(levelFor(100).name, 'مواظب');
    assert.equal(levelFor(500).name, 'قارئ');
    assert.equal(levelFor(6236).name, 'متقدم');
    assert.equal(levelFor(6236).nextMin, 12472);
    assert.equal(levelFor(31180).name, 'قدوة');
    assert.equal(levelFor(31180).nextMin, null);
    assert.equal(levelFor(31180).progress, 1);
    const mid = levelFor(300); // between 100 and 500
    assert.ok(mid.progress > 0 && mid.progress < 1);
    assert.equal(LEVELS.length, 8);
});

test('normalizeHabits sanitises corrupt data and caps the log', () => {
    const raw = {
        goal: { type: 'pages', amount: -5 },
        log: {
            '2026-12-01': { pages: 'ten', ayahs: 5, minutes: -3 },
            'bogus': { pages: 5, ayahs: 0, minutes: 0 },
            '2026-12-02': { pages: 0, ayahs: 0, minutes: 0 },
        },
        updatedAt: 'x',
    };
    const s = normalizeHabits(raw);
    assert.deepEqual(s.goal, { type: 'pages', amount: 1 }); // amount -5 clamps to the 1 minimum
    assert.deepEqual(s.log['2026-12-01'], { pages: 0, ayahs: 5, minutes: 0 });
    assert.equal(s.log['bogus'], undefined);
    assert.equal(s.log['2026-12-02'], undefined); // empty day dropped
    assert.deepEqual(normalizeHabits(null), emptyHabits());
    assert.deepEqual(normalizeHabits('junk'), emptyHabits());
});

test('mergeHabits: goal latest-wins, log max-per-counter, never subtracts', () => {
    const L = { goal: { type: 'pages', amount: 10 }, log: { '2026-12-01': { pages: 10, ayahs: 100, minutes: 0 } }, updatedAt: 100 };
    const R = { goal: { type: 'ayahs', amount: 50 }, log: { '2026-12-01': { pages: 5, ayahs: 150, minutes: 10 }, '2026-12-02': { pages: 3, ayahs: 0, minutes: 0 } }, updatedAt: 200 };
    const m = mergeHabits(L, R);
    assert.deepEqual(m.goal, { type: 'ayahs', amount: 50 }); // remote newer wins
    assert.deepEqual(m.log['2026-12-01'], { pages: 10, ayahs: 150, minutes: 10 }); // max per counter
    assert.deepEqual(m.log['2026-12-02'], { pages: 3, ayahs: 0, minutes: 0 });
    assert.equal(m.updatedAt, 200);
    // Local newer goal wins instead.
    const m2 = mergeHabits({ ...L, updatedAt: 300 }, R);
    assert.deepEqual(m2.goal, { type: 'pages', amount: 10 });
    // Empty remote keeps everything.
    assert.deepEqual(mergeHabits(L, emptyHabits()).log, L.log);
});
