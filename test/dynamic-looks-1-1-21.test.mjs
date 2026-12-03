/* Rukn 1.1.21 — dynamic premium touches: the accent that follows the
 * current prayer (Muslim Pro style) + the time-of-day tint (Athan
 * style). Pure-logic tests; no DOM. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    PRAYER_ACCENTS,
    PRAYER_ACCENT_ORDER,
    currentPrayerKey,
    prayerAccentColor,
    daypartKey,
    daypartTint,
    normalizeOnOff,
    DEFAULT_ACCENT_FOLLOWS_PRAYER,
    DEFAULT_BG_TIME_OF_DAY,
} from '../renderer/src/lib/dynamic-looks.js';

const at = (h, m = 0) => new Date(2026, 11, 3, h, m).getTime();

test('prayer accents: all six prayers, both variants, valid hex', () => {
    assert.deepEqual(PRAYER_ACCENT_ORDER, ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']);
    for (const key of PRAYER_ACCENT_ORDER) {
        const p = PRAYER_ACCENTS[key];
        assert.ok(p.label, `${key} has an Arabic label`);
        assert.match(p.dark, /^#[0-9a-f]{6}$/i, `${key} dark hex`);
        assert.match(p.light, /^#[0-9a-f]{6}$/i, `${key} light hex`);
    }
});

test('currentPrayerKey: the latest started prayer wins', () => {
    const instants = {
        fajr: at(5, 1), sunrise: at(6, 24), dhuhr: at(11, 47),
        asr: at(14, 58), maghrib: at(17, 12), isha: at(18, 32),
    };
    assert.equal(currentPrayerKey(instants, at(4, 0)), 'isha', 'before fajr it is still isha');
    assert.equal(currentPrayerKey(instants, at(5, 1)), 'fajr');
    assert.equal(currentPrayerKey(instants, at(6, 30)), 'sunrise');
    assert.equal(currentPrayerKey(instants, at(12, 0)), 'dhuhr');
    assert.equal(currentPrayerKey(instants, at(15, 30)), 'asr');
    assert.equal(currentPrayerKey(instants, at(17, 12)), 'maghrib');
    assert.equal(currentPrayerKey(instants, at(23, 59)), 'isha');
    assert.equal(currentPrayerKey(null, at(12, 0)), 'isha', 'no instants → safe default');
    assert.equal(currentPrayerKey({ fajr: 'junk' }, at(12, 0)), 'isha', 'bad values ignored');
});

test('prayerAccentColor: variant picks the readable tone', () => {
    assert.equal(prayerAccentColor('fajr', 'dark'), PRAYER_ACCENTS.fajr.dark);
    assert.equal(prayerAccentColor('fajr', 'light'), PRAYER_ACCENTS.fajr.light);
    assert.equal(prayerAccentColor('nope', 'dark'), PRAYER_ACCENTS.dhuhr.dark, 'unknown → dhuhr fallback');
});

test('daypart: dawn/day/sunset/night bands with tints', () => {
    assert.equal(daypartKey(new Date(2026, 11, 3, 2, 0)), 'night');
    assert.equal(daypartKey(new Date(2026, 11, 3, 5, 0)), 'dawn');
    assert.equal(daypartKey(new Date(2026, 11, 3, 10, 0)), 'day');
    assert.equal(daypartKey(new Date(2026, 11, 3, 17, 0)), 'sunset');
    assert.equal(daypartKey(new Date(2026, 11, 3, 21, 0)), 'night');
    for (const key of ['dawn', 'day', 'sunset', 'night']) {
        assert.ok(daypartTint(key).startsWith('linear-gradient('), `${key} has a tint`);
    }
});

test('normalizeOnOff: defaults only when unset', () => {
    assert.equal(normalizeOnOff(undefined, true), true);
    assert.equal(normalizeOnOff(null, true), true);
    assert.equal(normalizeOnOff('', false), false);
    assert.equal(normalizeOnOff(false, true), false, 'an explicit off stays off');
    assert.equal(normalizeOnOff(true, false), true);
    assert.equal(typeof DEFAULT_ACCENT_FOLLOWS_PRAYER, 'boolean');
    assert.equal(typeof DEFAULT_BG_TIME_OF_DAY, 'boolean');
});
