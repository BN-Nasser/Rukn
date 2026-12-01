/* Rukn 1.1.18 — nearby mosques location fix: (0, 0) is never a location,
 * GPS falls back to IP, and Overpass has mirror fallback.
 * Run: node --test test/mosques-location-1-1-18.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isRealLocation, isValidGeoResult, detectLocationByIp } from '../renderer/src/lib/location.js';
import { searchMosques, geocodeCity, OVERPASS_MIRRORS } from '../renderer/src/lib/mosques.js';

test('isRealLocation: (0, 0) is not a location', () => {
    assert.equal(isRealLocation(0, 0), false);
    assert.equal(isRealLocation('0', '0'), false);
    assert.equal(isRealLocation('0.000000', '0.000000'), false);
    assert.equal(isRealLocation(30.0444, 31.2357), true);
    assert.equal(isRealLocation('30.0444', '31.2357'), true);
    assert.equal(isRealLocation(null, 31), false);
    assert.equal(isRealLocation(30, null), false);
    assert.equal(isRealLocation(NaN, 31), false);
    assert.equal(isRealLocation(91, 31), false);
    assert.equal(isRealLocation(30, 181), false);
    assert.equal(isRealLocation('', ''), false);
});

test('isValidGeoResult rejects a (0, 0) IP answer', () => {
    assert.equal(isValidGeoResult({ lat: 0, lon: 0 }), false);
    assert.equal(isValidGeoResult({ lat: 30.0444, lon: 31.2357 }), true);
    assert.equal(isValidGeoResult(null), false);
    assert.equal(isValidGeoResult({ lat: 999, lon: 31 }), false);
});

test('detectLocationByIp skips a provider that answers (0, 0) and uses the next one', async () => {
    const calls = [];
    const fakeFetch = async (url) => {
        calls.push(url);
        if (url.includes('ip-api.com')) {
            return { ok: true, json: async () => ({ status: 'success', lat: 0, lon: 0, city: '', country: 'Nowhere' }) };
        }
        return { ok: true, json: async () => ({ latitude: 30.0444, longitude: 31.2357, city: 'Cairo', country_name: 'Egypt' }) };
    };
    const loc = await detectLocationByIp(fakeFetch);
    assert.equal(loc.lat, 30.0444);
    assert.equal(loc.lon, 31.2357);
    assert.equal(loc.provider, 'ipapi');
    assert.ok(calls.length >= 2);
});

test('detectLocationByIp returns null when every provider answers (0, 0)', async () => {
    const fakeFetch = async (url) => {
        if (url.includes('ip-api.com')) return { ok: true, json: async () => ({ status: 'success', lat: 0, lon: 0 }) };
        if (url.includes('ipapi.co')) return { ok: true, json: async () => ({ latitude: 0, longitude: 0 }) };
        return { ok: true, json: async () => ({ success: true, latitude: 0, longitude: 0 }) };
    };
    assert.equal(await detectLocationByIp(fakeFetch), null);
});

test('searchMosques never searches (0, 0) — no fetch at all', async () => {
    const r = await searchMosques({ lat: 0, lon: 0, fetchFn: () => { throw new Error('must not fetch'); } });
    assert.equal(r.error, 'no-location');
    const r2 = await searchMosques({ lat: '0.000000', lon: '0.000000', fetchFn: () => { throw new Error('must not fetch'); } });
    assert.equal(r2.error, 'no-location');
});

test('searchMosques tries the Overpass mirrors in order', async () => {
    assert.ok(OVERPASS_MIRRORS.length >= 3, 'at least 3 mirrors');
    assert.equal(OVERPASS_MIRRORS[0], 'https://overpass-api.de/api/interpreter');
    const okBody = { elements: [{ type: 'node', id: 1, lat: 30.045, lon: 31.236, tags: { name: 'B' } }] };
    const seen = [];
    const flaky = async (url) => {
        seen.push(url);
        if (seen.length === 1) throw new Error('first mirror down');
        return { ok: true, json: async () => okBody };
    };
    const r = await searchMosques({ lat: 30.0444, lon: 31.2357, fetchFn: flaky });
    assert.equal(r.error, undefined);
    assert.equal(r.mosques.length, 1);
    assert.equal(seen.length, 2);
    assert.equal(seen[0], OVERPASS_MIRRORS[0]);
    assert.equal(seen[1], OVERPASS_MIRRORS[1]);
});

test('searchMosques falls through a mirror that answers 500', async () => {
    const okBody = { elements: [{ type: 'node', id: 1, lat: 30.045, lon: 31.236, tags: { name: 'B' } }] };
    const seen = [];
    const flaky = async (url) => {
        seen.push(url);
        if (seen.length === 1) return { ok: false, status: 500, json: async () => ({}) };
        return { ok: true, json: async () => okBody };
    };
    const r = await searchMosques({ lat: 30.0444, lon: 31.2357, fetchFn: flaky });
    assert.equal(r.mosques.length, 1);
    assert.equal(seen.length, 2);
});

test('searchMosques reports network only when every mirror is unreachable, service when all answer badly', async () => {
    const down = await searchMosques({ lat: 30, lon: 31, fetchFn: async () => { throw new Error('down'); } });
    assert.equal(down.error, 'network');
    const bad = await searchMosques({ lat: 30, lon: 31, fetchFn: async () => ({ ok: false, status: 503, json: async () => ({}) }) });
    assert.equal(bad.error, 'service');
});

test('geocodeCity drops a (0, 0) place', async () => {
    const fakeFetch = async () => ({
        ok: true,
        json: async () => [
            { name: 'Cairo', display_name: 'Cairo, Egypt', lat: '30.0444', lon: '31.2357' },
            { name: 'Null Island', display_name: 'Null Island', lat: '0', lon: '0' },
        ],
    });
    const r = await geocodeCity('Cairo', { fetchFn: fakeFetch });
    assert.equal(r.places.length, 1);
    assert.equal(r.places[0].name, 'Cairo');
});
