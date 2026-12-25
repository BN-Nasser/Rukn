import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rendererIntl from '../renderer/src/lib/intl-date.js';
import * as electronIntl from '../electron/services/intl-date.mjs';
import { monthTimes } from '../electron/services/prayer.service.mjs';
import { computeInstants } from '../renderer/src/mobile/prayer.js';

test('no moment packages remain in dependencies', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    for (const name of Object.keys(pkg.dependencies)) {
        assert.ok(!name.startsWith('moment'), `${name} should be removed`);
    }
});

test('renderer and electron Intl helpers agree (parity)', () => {
    const dates = [new Date(2026, 1, 18, 12), new Date(2025, 5, 26, 12), new Date(2030, 0, 5, 12)];
    for (const date of dates) {
        assert.deepEqual(rendererIntl.hijriParts(date), electronIntl.hijriParts(date));
    }
    for (const [y, m, d] of [[1447, 9, 1], [1448, 12, 9], [1450, 10, 1]]) {
        assert.equal(
            rendererIntl.gregorianOfHijri(y, m, d).getTime(),
            electronIntl.gregorianOfHijri(y, m, d).getTime(),
        );
    }
});

test('Hijri conversion matches known Umm al-Qura dates', () => {
    /* 1 Ramadan 1447 = 18 Feb 2026; 1 Muharram 1447 = 26 Jun 2025. */
    assert.deepEqual(rendererIntl.hijriParts(new Date(2026, 1, 18, 12)), { year: 1447, month: 9, day: 1 });
    assert.deepEqual(rendererIntl.hijriParts(new Date(2025, 5, 26, 12)), { year: 1447, month: 1, day: 1 });
    const ramadan = rendererIntl.gregorianOfHijri(1447, 9, 1);
    assert.equal(`${ramadan.getFullYear()}-${ramadan.getMonth() + 1}-${ramadan.getDate()}`, '2026-2-18');
    const eid = rendererIntl.gregorianOfHijri(1447, 10, 1);
    assert.equal(`${eid.getFullYear()}-${eid.getMonth() + 1}-${eid.getDate()}`, '2026-3-20');
});

test('nonexistent Hijri dates return null', () => {
    assert.equal(rendererIntl.gregorianOfHijri(1447, 2, 30), null);
    assert.equal(rendererIntl.gregorianOfHijri(1447, 13, 1), null);
    assert.equal(rendererIntl.gregorianOfHijri(1447, 1, 0), null);
    assert.equal(rendererIntl.gregorianOfHijri(1447.5, 1, 1), null);
});

test('Hijri round-trip holds across years and months', () => {
    for (let year = 1445; year <= 1452; year += 1) {
        for (let month = 1; month <= 12; month += 1) {
            for (const day of [1, 15, 29]) {
                const gregorian = rendererIntl.gregorianOfHijri(year, month, day);
                assert.ok(gregorian, `${year}-${month}-${day} should exist`);
                const back = rendererIntl.hijriParts(
                    new Date(gregorian.getFullYear(), gregorian.getMonth(), gregorian.getDate(), 12),
                );
                assert.deepEqual(back, { year, month, day });
            }
        }
    }
});

test('civil parts and clock format respect the location timezone', () => {
    const instant = new Date('2026-01-15T12:00:00Z');
    assert.deepEqual(rendererIntl.civilPartsInTimeZone(instant, 'Pacific/Auckland'),
        { year: 2026, month: 1, day: 16 });
    assert.deepEqual(rendererIntl.civilPartsInTimeZone(instant, 'Pacific/Honolulu'),
        { year: 2026, month: 1, day: 15 });
    assert.equal(rendererIntl.formatTimeInTimeZone(Date.UTC(2026, 0, 15, 3, 16), 'Africa/Cairo'), '5:16 AM');
    assert.equal(rendererIntl.formatTimeInTimeZone(Date.UTC(2026, 0, 15, 22, 5), 'Africa/Cairo'), '12:05 AM');
    assert.equal(rendererIntl.formatTimeInTimeZone(Date.UTC(2026, 0, 15, 10, 0), 'Africa/Cairo'), '12:00 PM');
});

test('prayer instants match the pre-Intl (moment) output for known cities', () => {
    const makkah = {
        prayer_lat: '21.4225', prayer_lon: '39.8262',
        prayer_timezone: 'Asia/Riyadh', Calculation: 'UmmAlQura',
    };
    const r = computeInstants(makkah, new Date('2026-02-18T12:00:00Z'));
    assert.equal(r.instants.fajr, 1771381980000);
    assert.equal(r.instants.maghrib, 1771428000000);
    assert.equal(r.instants.isha, 1771433400000);

    const cairo = {
        prayer_lat: '30.0444', prayer_lon: '31.2357',
        prayer_timezone: 'Africa/Cairo', Calculation: 'Egyptian',
    };
    const feb = monthTimes(cairo, 2026, 1);
    const day15 = feb.rows[14];
    assert.equal(day15.fajr, '5:08 AM');
    assert.equal(day15.maghrib, '5:44 PM');
    assert.equal(day15.fajrMs, 1771124880000);
});
