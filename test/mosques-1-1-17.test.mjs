/* Rukn 1.1.17 — nearby mosques: Overpass + Nominatim (pure lib, fake fetch).
 * Run: node --test test/mosques-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    haversineKm, buildOverpassQuery, parseMosques, searchMosques, geocodeCity,
} from '../renderer/src/lib/mosques.js';

test('haversineKm: Cairo → Makkah is ~1,300 km', () => {
    const d = haversineKm(30.0444, 31.2357, 21.4225, 39.8262);
    assert.ok(d > 1200 && d < 1400, `distance ${d}`);
    assert.equal(haversineKm(30, 31, 30, 31), 0);
});

test('buildOverpassQuery targets mosques around the point', () => {
    const q = buildOverpassQuery(30.0444, 31.2357, 5000);
    assert.match(q, /place_of_worship/);
    assert.match(q, /religion.*muslim/);
    assert.match(q, /around:5000,30\.0444,31\.2357/);
    // radius is clamped
    assert.match(buildOverpassQuery(30, 31, 999999), /around:50000/);
});

test('parseMosques prefers the Arabic name, sorts by distance', () => {
    const json = {
        elements: [
            { type: 'node', id: 1, lat: 30.05, lon: 31.24, tags: { name: 'Far Mosque', 'addr:city': 'Cairo' } },
            { type: 'node', id: 2, lat: 30.045, lon: 31.236, tags: { 'name:ar': 'مسجد قريب', name: 'Near' } },
            { type: 'way', id: 3, center: { lat: 30.0445, lon: 31.2358 }, tags: {} },
            { type: 'node', id: 4, lat: 999, lon: 31, tags: { name: 'Bad' } },
        ],
    };
    const out = parseMosques(json, 30.0444, 31.2357);
    assert.equal(out.length, 3);
    assert.equal(out[0].name, 'مسجد');
    assert.equal(out[1].name, 'مسجد قريب');
    assert.equal(out[2].name, 'Far Mosque');
    assert.equal(out[2].address, 'Cairo');
    assert.ok(out[0].distanceKm <= out[1].distanceKm);
    assert.equal(parseMosques({}, 30, 31).length, 0);
});

test('searchMosques with a fake fetch returns nearest-first', async () => {
    const fakeFetch = async () => ({
        ok: true,
        json: async () => ({
            elements: [
                { type: 'node', id: 1, lat: 30.05, lon: 31.24, tags: { name: 'A' } },
                { type: 'node', id: 2, lat: 30.045, lon: 31.236, tags: { name: 'B' } },
            ],
        }),
    });
    const r = await searchMosques({ lat: 30.0444, lon: 31.2357, fetchFn: fakeFetch });
    assert.equal(r.error, undefined);
    assert.equal(r.mosques.length, 2);
    assert.equal(r.mosques[0].name, 'B');
    // no location → error, no fetch
    const bad = await searchMosques({ lat: null, lon: 31, fetchFn: () => { throw new Error('must not fetch'); } });
    assert.equal(bad.error, 'no-location');
    // network failure → 'network'
    const net = await searchMosques({ lat: 30, lon: 31, fetchFn: async () => { throw new Error('down'); } });
    assert.equal(net.error, 'network');
    // empty result → 'empty'
    const empty = await searchMosques({ lat: 30, lon: 31, fetchFn: async () => ({ ok: true, json: async () => ({ elements: [] }) }) });
    assert.equal(empty.error, 'empty');
});

test('geocodeCity with a fake fetch', async () => {
    const fakeFetch = async (url) => {
        assert.match(url, /nominatim/);
        assert.match(url, /q=Cairo/);
        return {
            ok: true,
            json: async () => [
                { name: 'Cairo', display_name: 'Cairo, Egypt', lat: '30.0444', lon: '31.2357' },
                { name: 'Nowhere', display_name: 'x', lat: '999', lon: '0' },
            ],
        };
    };
    const r = await geocodeCity('Cairo', { fetchFn: fakeFetch });
    assert.equal(r.places.length, 1);
    assert.equal(r.places[0].name, 'Cairo');
    assert.equal(r.places[0].lat, 30.0444);
    assert.equal((await geocodeCity('', { fetchFn: fakeFetch })).error, 'no-location');
});
