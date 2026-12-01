/* Rukn 1.1.17 — Hijri calendar + disliked times (pure lib).
 * Run: node --test test/hijri-calendar-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    hijriParts, gregorianFromHijri, hijriMonthLength, hijriMonthGrid,
    occasionOn, occasionsInMonth, shiftHijriMonth, hijriMonthName,
    dislikedTimes, HIJRI_MONTHS,
} from '../renderer/src/lib/hijri-calendar.js';

test('hijriParts: 2026-12-01 is in Jumada al-Akhirah 1448', () => {
    const h = hijriParts(new Date(Date.UTC(2026, 11, 1)));
    assert.ok(h, 'Intl islamic calendar must be available');
    assert.equal(h.year, 1448);
    assert.equal(h.month, 6);
    assert.equal(HIJRI_MONTHS[h.month - 1], 'جمادى الآخرة');
});

test('gregorianFromHijri round-trips through hijriParts', () => {
    for (const [y, m, d] of [[1448, 6, 21], [1447, 9, 1], [1448, 12, 10], [1448, 1, 1]]) {
        const g = gregorianFromHijri(y, m, d);
        assert.ok(g, `${y}/${m}/${d} must resolve`);
        assert.deepEqual(hijriParts(g), { year: y, month: m, day: d });
    }
    assert.equal(gregorianFromHijri(1448, 13, 1), null);
    assert.equal(gregorianFromHijri(1448, 1, 31), null);
});

test('hijriMonthLength is 29 or 30 and the grid covers every day once', () => {
    for (const [y, m] of [[1448, 9], [1448, 1], [1447, 12]]) {
        const len = hijriMonthLength(y, m);
        assert.ok(len === 29 || len === 30, `month length ${len}`);
        const grid = hijriMonthGrid(y, m, new Date(Date.UTC(2026, 11, 1)));
        const cells = grid.weeks.flat().filter(Boolean);
        assert.equal(cells.length, len);
        assert.equal(cells[0].hijriDay, 1);
        assert.equal(cells[len - 1].hijriDay, len);
        assert.ok(grid.weeks.every((w) => w.length === 7));
    }
});

test('hijriMonthGrid marks today', () => {
    const grid = hijriMonthGrid(1448, 6, new Date(Date.UTC(2026, 11, 1)));
    const today = grid.weeks.flat().filter((c) => c && c.isToday);
    assert.equal(today.length, 1);
    assert.equal(today[0].hijriDay, 21);
});

test('occasions: fixed Hijri dates', () => {
    assert.equal(occasionOn(9, 1).name, 'أول رمضان');
    assert.equal(occasionOn(12, 9).name, 'يوم عرفة');
    assert.equal(occasionOn(12, 10).name, 'عيد الأضحى المبارك');
    assert.equal(occasionOn(10, 1).name, 'عيد الفطر المبارك');
    assert.equal(occasionOn(1, 10).name, 'يوم عاشوراء');
    assert.equal(occasionOn(5, 5), null);
    const ram = occasionsInMonth(1448, 9);
    assert.ok(ram.some((o) => o.day === 1 && o.gregorian instanceof Date));
    assert.equal(hijriMonthName(9), 'رمضان');
});

test('shiftHijriMonth wraps years', () => {
    assert.deepEqual(shiftHijriMonth(1448, 12, 1), { year: 1449, month: 1 });
    assert.deepEqual(shiftHijriMonth(1448, 1, -1), { year: 1447, month: 12 });
    assert.deepEqual(shiftHijriMonth(1448, 6, 0), { year: 1448, month: 6 });
});

test('dislikedTimes: three windows from the day instants', () => {
    const base = Date.UTC(2026, 11, 1);
    const instants = {
        fajr: base + 5 * 3600000,
        sunrise: base + 6.5 * 3600000,
        dhuhr: base + 12 * 3600000,
        asr: base + 15 * 3600000,
        maghrib: base + 17.5 * 3600000,
    };
    const w = dislikedTimes(instants);
    assert.equal(w.length, 3);
    assert.equal(w[0].key, 'after-fajr');
    assert.equal(w[0].fromMs, instants.fajr);
    assert.equal(w[0].toMs, instants.sunrise + 15 * 60000);
    assert.equal(w[1].key, 'zawal');
    assert.equal(w[1].toMs, instants.dhuhr);
    assert.equal(w[2].key, 'after-asr');
    assert.equal(w[2].toMs, instants.maghrib);
    assert.deepEqual(dislikedTimes(null), []);
    assert.deepEqual(dislikedTimes({}), []);
});
