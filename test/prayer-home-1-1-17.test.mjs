/* Rukn 1.1.17 — renderer prayer-time calculator + prayer-home helpers.
 * Run: node --test test/prayer-home-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayTimes, monthTimes } from '../renderer/src/lib/prayer-times-calc.js';
import {
    normalizeIqamaMinutes, iqamaAtMs, DEFAULT_IQAMA_MINUTES,
} from '../renderer/src/lib/widgets.js';

test('dayTimes: Cairo 2026-12-01, Egyptian method — sane order and values', () => {
    const t = dayTimes({ lat: 30.0444, lon: 31.2357, method: 'Egyptian', date: '2026-12-01' });
    assert.ok(t, 'times must compute');
    for (const k of ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']) {
        assert.ok(Number.isFinite(t[k]), `${k} is a finite instant`);
    }
    assert.ok(t.fajr < t.sunrise && t.sunrise < t.dhuhr && t.dhuhr < t.asr && t.asr < t.maghrib && t.maghrib < t.isha);
    // Fajr in Cairo in December is around 05:02 local (03:02 UTC)
    const fajrUtc = new Date(t.fajr).getUTCHours();
    assert.ok(fajrUtc === 3, `fajr UTC hour ${fajrUtc}`);
    // Maghrib around 16:55 local (14:55 UTC)
    assert.ok(new Date(t.maghrib).getUTCHours() === 14, `maghrib UTC hour ${new Date(t.maghrib).getUTCHours()}`);
    assert.equal(dayTimes({ lat: 999, lon: 31, date: '2026-12-01' }), null);
    assert.equal(dayTimes({ lat: 30, lon: 31, date: 'not-a-date' }), null);
});

test('dayTimes: UmmAlQura default when the method is unknown', () => {
    const t = dayTimes({ lat: 30.0444, lon: 31.2357, method: 'Nope', date: '2026-12-01' });
    assert.ok(t && t.fajr < t.isha);
});

test('monthTimes: December 2026 has 31 days, all computed', () => {
    const days = monthTimes({ lat: 30.0444, lon: 31.2357, method: 'Egyptian', year: 2026, month: 12 });
    assert.equal(days.length, 31);
    assert.equal(days[0].dateStr, '2026-12-01');
    assert.equal(days[30].dateStr, '2026-12-31');
    assert.ok(days.every((d) => d.times && d.times.fajr < d.times.isha));
    assert.deepEqual(monthTimes({ lat: 30, lon: 31, year: 2026, month: 13 }), []);
});

test('iqama (shared widgets.js source): defaults, offsets, clamping', () => {
    assert.deepEqual(DEFAULT_IQAMA_MINUTES, { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 });
    assert.equal(iqamaAtMs(1_000_000, 15), 1_000_000 + 15 * 60000);
    assert.equal(iqamaAtMs(null, 15), null);
    assert.equal(normalizeIqamaMinutes({ fajr: 99, dhuhr: -5 }).fajr, 60);
    assert.equal(normalizeIqamaMinutes({ fajr: 99, dhuhr: -5 }).dhuhr, 0);
    assert.equal(normalizeIqamaMinutes(null).maghrib, 10);
    assert.equal(normalizeIqamaMinutes({ maghrib: 'abc' }).maghrib, 10);
});
