/* Rukn 1.1.17 — Ramadan mode: imsak/iftar, next Ramadan, fasting log.
 * Run: node --test test/ramadan-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    imsakMs, iftarMs, ramadanInfo, nextRamadan, ramadanDays,
    markFast, fastingStats, emptyRamadan,
} from '../renderer/src/lib/ramadan.js';
import { gregorianFromHijri, hijriParts } from '../renderer/src/lib/hijri-calendar.js';

test('imsak is 10 minutes before Fajr, iftar is Maghrib', () => {
    const fajr = Date.UTC(2026, 11, 1, 3, 0, 0);
    assert.equal(imsakMs(fajr), fajr - 10 * 60000);
    assert.equal(imsakMs(null), null);
    assert.equal(iftarMs(Date.UTC(2026, 11, 1, 15, 30, 0)), Date.UTC(2026, 11, 1, 15, 30, 0));
    assert.equal(iftarMs(undefined), null);
});

test('ramadanInfo detects Ramadan and reports its day', () => {
    const first = gregorianFromHijri(1448, 9, 1);
    assert.ok(first, '1 Ramadan 1448 must resolve');
    const info = ramadanInfo(first);
    assert.equal(info.inRamadan, true);
    assert.equal(info.hijriYear, 1448);
    assert.equal(info.hijriDay, 1);
    // 2026-12-01 is not Ramadan (Jumada al-Akhirah 1448)
    const dec = ramadanInfo(new Date(Date.UTC(2026, 11, 1)));
    assert.equal(dec.inRamadan, false);
    assert.equal(dec.hijriYear, 1448);
    assert.equal(dec.hijriDay, null);
});

test('nextRamadan from December 2026 points at Ramadan 1448', () => {
    const next = nextRamadan(new Date(Date.UTC(2026, 11, 1)));
    assert.equal(next.hijriYear, 1448);
    assert.ok(next.startGregorian instanceof Date);
    assert.equal(hijriParts(next.startGregorian).month, 9);
    assert.ok(next.daysLeft > 30 && next.daysLeft < 120, `daysLeft ${next.daysLeft} should be ~2 months`);
    // inside Ramadan → the current one, 0 days left
    const first = gregorianFromHijri(1448, 9, 1);
    const cur = nextRamadan(first);
    assert.equal(cur.hijriYear, 1448);
    assert.equal(cur.daysLeft, 0);
    // after Ramadan 1448 → Ramadan 1449
    const after = gregorianFromHijri(1448, 10, 5);
    assert.equal(nextRamadan(after).hijriYear, 1449);
});

test('ramadanDays lists 29 or 30 days starting on the 1st', () => {
    const days = ramadanDays(1448);
    assert.ok(days.length === 29 || days.length === 30, `length ${days.length}`);
    assert.equal(days[0].hijriDay, 1);
    assert.equal(days[days.length - 1].hijriDay, days.length);
    assert.match(days[0].dateStr, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(hijriParts(new Date(days[0].dateStr + 'T12:00:00Z')).day, 1);
});

test('fasting log: mark days and compute stats', () => {
    const days = ramadanDays(1448);
    let s = emptyRamadan();
    s = markFast(s, 1448, days[0].dateStr, 'fasted');
    s = markFast(s, 1448, days[1].dateStr, 'missed');
    s = markFast(s, 1448, days[2].dateStr, 'exempt');
    s = markFast(s, 1448, days[3].dateStr, 'bogus');
    const stats = fastingStats(s, 1448);
    assert.equal(stats.total, days.length);
    assert.equal(stats.fasted, 1);
    assert.equal(stats.missed, 1);
    assert.equal(stats.exempt, 1);
    assert.equal(stats.unmarked, days.length - 3);
    assert.equal(stats.percent, Math.round((1 / days.length) * 100));
    // clearing a mark removes it
    s = markFast(s, 1448, days[0].dateStr, null);
    assert.equal(fastingStats(s, 1448).fasted, 0);
    // invalid year/date are no-ops
    assert.deepEqual(markFast(s, 'xx', days[0].dateStr, 'fasted'), s);
});
