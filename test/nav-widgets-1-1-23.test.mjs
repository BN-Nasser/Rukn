/* 1.1.23: nav bottom-bar sanitize + home-screen widget payload. REAL. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    sanitizeBottomItems, DEFAULT_BOTTOM_ITEMS, BOTTOM_BAR_CANDIDATES, MAX_BOTTOM_ITEMS,
} from '../renderer/src/lib/nav-items.js';
import { widgetPayload, ALERT_PRAYERS } from '../renderer/src/lib/prayer-tools.js';

const CAIRO = { prayer_lat: 30.0444, prayer_lon: 31.2357, Calculation: 'UmmAlQura' };

test('sanitizeBottomItems falls back to defaults on garbage', () => {
    assert.deepEqual(sanitizeBottomItems(null), DEFAULT_BOTTOM_ITEMS);
    assert.deepEqual(sanitizeBottomItems('nope'), DEFAULT_BOTTOM_ITEMS);
    assert.deepEqual(sanitizeBottomItems([]), DEFAULT_BOTTOM_ITEMS);
    assert.deepEqual(sanitizeBottomItems(['/nope', 42, {}]), DEFAULT_BOTTOM_ITEMS);
});

test('sanitizeBottomItems keeps valid order, dedupes, caps at MAX', () => {
    assert.deepEqual(sanitizeBottomItems(['/quran', '/prayer', '/quran']), ['/quran', '/prayer']);
    const seven = ['/', '/prayer', '/quran', '/adhkar', '/qibla', '/radio', '/search'];
    const out = sanitizeBottomItems(seven);
    assert.equal(out.length, MAX_BOTTOM_ITEMS);
    assert.deepEqual(out, seven.slice(0, MAX_BOTTOM_ITEMS));
});

test('every default and candidate route is a real candidate', () => {
    const routes = new Set(BOTTOM_BAR_CANDIDATES.map((c) => c.to));
    for (const r of DEFAULT_BOTTOM_ITEMS) assert.ok(routes.has(r), `default ${r} missing from candidates`);
    assert.ok(DEFAULT_BOTTOM_ITEMS.length <= MAX_BOTTOM_ITEMS);
});

test('widgetPayload returns six finite times + next prayer + hijri', () => {
    const nowMs = Date.now();
    const p = widgetPayload(CAIRO, nowMs);
    assert.ok(p, 'payload expected with a location');
    for (const key of ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']) {
        assert.ok(Number.isFinite(p.times[key]), `times.${key} finite`);
    }
    assert.ok(ALERT_PRAYERS.includes(p.nextPrayer), `nextPrayer ${p.nextPrayer} is a real prayer`);
    assert.ok(p.nextPrayerAt > nowMs - 60_000, 'next prayer is in the future (or just now)');
    assert.ok(p.nextPrayerAt < nowMs + 36 * 3600_000, 'next prayer within 36h');
    assert.ok(typeof p.hijri === 'string' && p.hijri.length > 3, `hijri label: ${p.hijri}`);
    assert.ok(Number.isFinite(p.iqamaMinutes), 'iqamaMinutes numeric');
});

test('widgetPayload without a location is null', () => {
    assert.equal(widgetPayload({}, Date.now()), null);
    assert.equal(widgetPayload(null, Date.now()), null);
});
