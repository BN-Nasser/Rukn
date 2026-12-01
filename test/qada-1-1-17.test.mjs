/* Rukn 1.1.17 — qada tracking (pure lib).
 * Run: node --test test/qada-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    emptyQada, addMissedPrayer, makeUpPrayer, addMissedDay, makeUpDay,
    addMissedFast, makeUpFast, totalMissedPrayers, totalMissedFasts,
    missedPrayerDays, qadaSummary, loadQada, saveQada,
} from '../renderer/src/lib/qada.js';

test('adding and making up prayers, counts never go below zero', () => {
    let s = emptyQada();
    let r = addMissedPrayer(s, 'fajr', 3);
    assert.equal(r.state.prayers.fajr, 3);
    assert.equal(r.applied, 3);
    r = makeUpPrayer(r.state, 'fajr', 1);
    assert.equal(r.state.prayers.fajr, 2);
    assert.equal(r.applied, 1);
    // making up more than owed stops at zero
    r = makeUpPrayer(r.state, 'fajr', 10);
    assert.equal(r.state.prayers.fajr, 0);
    assert.equal(r.applied, 2);
    // unknown prayer is a no-op
    r = addMissedPrayer(r.state, 'sunrise', 5);
    assert.equal(r.applied, 0);
    assert.equal(totalMissedPrayers(r.state), 0);
});

test('whole days add/make up five prayers at once', () => {
    let s = emptyQada();
    let r = addMissedDay(s, 2);
    assert.equal(r.applied, 10);
    assert.equal(totalMissedPrayers(r.state), 10);
    assert.equal(missedPrayerDays(r.state), 2);
    r = makeUpDay(r.state, 1);
    assert.equal(r.applied, 5);
    assert.equal(totalMissedPrayers(r.state), 5);
    // making up a day when only fajr is owed applies only that one
    let s2 = addMissedPrayer(emptyQada(), 'fajr', 1).state;
    const r2 = makeUpDay(s2, 1);
    assert.equal(r2.applied, 1);
    assert.equal(totalMissedPrayers(r2.state), 0);
});

test('fasts: add and make up, totals', () => {
    let s = emptyQada();
    let r = addMissedFast(s, 4);
    assert.equal(r.state.fasts, 4);
    r = makeUpFast(r.state, 2);
    assert.equal(r.state.fasts, 2);
    assert.equal(totalMissedFasts(r.state), 2);
    r = makeUpFast(r.state, 9);
    assert.equal(r.state.fasts, 0);
    assert.equal(r.applied, 2);
});

test('summary and log', () => {
    let s = emptyQada();
    s = addMissedPrayer(s, 'isha', 1).state;
    s = addMissedFast(s, 2).state;
    const sum = qadaSummary(s);
    assert.equal(sum.totalPrayers, 1);
    assert.equal(sum.fasts, 2);
    assert.equal(sum.prayerDays, 1);
    assert.equal(sum.perPrayer.isha, 1);
    assert.equal(sum.logCount, 2);
    assert.equal(s.log[0].kind, 'fast');
    assert.equal(s.log[0].change, 1);
});

test('load/save round-trip, corrupt data is sanitized', () => {
    const store = new Map();
    globalThis.localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
    };
    try {
        let s = addMissedPrayer(emptyQada(), 'dhuhr', 2).state;
        assert.equal(saveQada(s), true);
        assert.equal(loadQada().prayers.dhuhr, 2);
        store.set('rukn-qada-v1', JSON.stringify({ prayers: { fajr: -5, dhuhr: 'x', asr: 3 }, fasts: 999999999, log: 'nope' }));
        const back = loadQada();
        assert.equal(back.prayers.fajr, 0);
        assert.equal(back.prayers.dhuhr, 0);
        assert.equal(back.prayers.asr, 3);
        assert.equal(back.fasts, 100000);
        assert.deepEqual(back.log, []);
    } finally {
        delete globalThis.localStorage;
    }
});
