import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    buildOverpassQuery, buildNominatimUrl, parseNominatimResult,
    parseCoordsInput, looksLikeCoords, isValidCoords, normalizeRadiusKm,
    haversineKm, normalizePlace, parseOverpassResponse, summarizePlaces,
    filterPlaces, formatDistance, googleDirectionsUrl, osmDirectionsUrl,
    osmPlaceUrl, describeSearchError,
} from '../renderer/src/lib/halal-places.js';
import { HUBS, LEGACY_ROUTE_HUB, hubForRoute, sectionForRoute } from '../renderer/src/lib/nav-items.js';

const CAIRO = { lat: 30.0444, lon: 31.2357 };

test('overpass query: mosques + halal restaurants around the point, no key', () => {
    const q = buildOverpassQuery({ ...CAIRO, radiusKm: 5 });
    assert.match(q, /\[out:json\]\[timeout:25\]/);
    assert.match(q, /nwr\["amenity"="place_of_worship"\]\["religion"="muslim"\]\(around:5000,30\.0444,31\.2357\)/);
    assert.match(q, /nwr\["amenity"="restaurant"\]\["diet:halal"~"\^\(yes\|only\)\$"\]\(around:5000,30\.0444,31\.2357\)/);
    assert.match(q, /out center tags;/);
    // kind restriction + radius clamping
    const mosquesOnly = buildOverpassQuery({ ...CAIRO, radiusKm: 999, kinds: ['mosque'] });
    assert.ok(!mosquesOnly.includes('restaurant'));
    assert.ok(mosquesOnly.includes('around:50000'));
    assert.throws(() => buildOverpassQuery({ lat: 999, lon: 0 }), /invalid-coordinates/);
});

test('coords input: ascii, arabic-indic digits, ranges, city fallback', () => {
    assert.deepEqual(parseCoordsInput('30.0444, 31.2357'), CAIRO);
    assert.deepEqual(parseCoordsInput('٣٠٫٠٤٤٤، ٣١٫٢٣٥٧'), CAIRO);
    assert.deepEqual(parseCoordsInput('-33.86 151.21'), { lat: -33.86, lon: 151.21 });
    assert.equal(parseCoordsInput('القاهرة'), null);
    assert.equal(parseCoordsInput('London'), null);
    assert.equal(parseCoordsInput(''), null);
    assert.equal(parseCoordsInput('999, 31'), null);
    assert.equal(looksLikeCoords('999, 31'), true); /* -> «إحداثيات غلط», not a city search */
    assert.equal(looksLikeCoords('القاهرة'), false);
    assert.equal(isValidCoords(0, 0), false);
    assert.equal(normalizeRadiusKm('x'), 5);
    assert.equal(normalizeRadiusKm(0), 5);
    assert.equal(normalizeRadiusKm(100), 50);
});

test('nominatim url + parse (city anywhere, honest not-found)', () => {
    const url = buildNominatimUrl('إسطنبول');
    assert.ok(url.startsWith('https://nominatim.openstreetmap.org/search?'));
    assert.ok(url.includes(encodeURIComponent('إسطنبول').replace(/%20/g, '+')) || url.includes('q='));
    assert.equal(buildNominatimUrl('  '), null);
    assert.deepEqual(
        parseNominatimResult([{ lat: '41.0082', lon: '28.9784', display_name: 'إسطنبول، تركيا، آسيا، أوروبا' }]),
        { lat: 41.0082, lon: 28.9784, label: 'إسطنبول، تركيا، آسيا' },
    );
    assert.equal(parseNominatimResult([]), null);
    assert.equal(parseNominatimResult(null), null);
    assert.equal(parseNominatimResult([{ lat: 'x', lon: 'y' }]), null);
});

const SAMPLE = {
    elements: [
        { type: 'node', id: 1, lat: 30.05, lon: 31.24, tags: { amenity: 'place_of_worship', religion: 'muslim', 'name:ar': 'مسجد قريب', name: 'Near Mosque', 'addr:street': 'شارع التحرير', 'addr:city': 'القاهرة' } },
        { type: 'way', id: 2, center: { lat: 30.09, lon: 31.30 }, tags: { amenity: 'restaurant', 'diet:halal': 'only', name: 'مطعم بعيد', cuisine: 'kebab;turkish', opening_hours: 'Mo-Su 10:00-23:00', phone: '+20 100 000 0000' } },
        { type: 'node', id: 3, lat: 30.045, lon: 31.236, tags: { amenity: 'restaurant', 'diet:halal': 'yes', name: 'مطعم أقرب' } },
        { type: 'node', id: 3, lat: 30.045, lon: 31.236, tags: { amenity: 'restaurant', 'diet:halal': 'yes', name: 'مكرر' } },
        { type: 'node', id: 4, lat: 30.046, lon: 31.237, tags: { amenity: 'restaurant', name: 'مش حلال مسجل' } },
        { type: 'node', id: 5, lat: 30.046, lon: 31.237, tags: { amenity: 'place_of_worship', religion: 'christian', name: 'كنيسة' } },
        { type: 'node', id: 6, tags: { amenity: 'place_of_worship', religion: 'muslim', name: 'بدون إحداثيات' } },
        { type: 'relation', id: 7, center: { lat: 30.047, lon: 31.238 }, tags: { amenity: 'place_of_worship', religion: 'muslim' } },
    ],
};

test('parse overpass: filters non-halal/non-muslim, dedupes, sorts nearest first', () => {
    const places = parseOverpassResponse(SAMPLE, CAIRO, { radiusKm: 20 });
    assert.deepEqual(places.map((p) => p.id), ['node/3', 'relation/7', 'node/1', 'way/2']);
    const [near, unnamed, mosque, far] = places;
    assert.equal(near.kind, 'restaurant');
    assert.equal(near.halal, 'yes');
    assert.ok(near.distanceKm < mosque.distanceKm && mosque.distanceKm < far.distanceKm);
    assert.equal(unnamed.unnamed, true);
    assert.match(unnamed.name, /بدون اسم/);
    assert.equal(mosque.name, 'مسجد قريب'); /* name:ar wins */
    assert.equal(mosque.address, 'شارع التحرير، القاهرة');
    assert.equal(far.halal, 'only');
    assert.equal(far.cuisine, 'kebab، turkish');
    assert.deepEqual(summarizePlaces(places), {
        total: 4, mosques: 2, restaurants: 2, nearestKm: near.distanceKm,
    });
    // radius + kind filters
    assert.ok(parseOverpassResponse(SAMPLE, CAIRO, { radiusKm: 1 }).every((p) => p.distanceKm <= 1.05));
    assert.ok(parseOverpassResponse(SAMPLE, CAIRO, { kinds: ['mosque'] }).every((p) => p.kind === 'mosque'));
    assert.deepEqual(parseOverpassResponse(null, CAIRO), []);
    assert.deepEqual(parseOverpassResponse({}, CAIRO), []);
    assert.equal(normalizePlace(null, CAIRO), null);
});

test('distance, formatting, client filter', () => {
    assert.equal(haversineKm(CAIRO, CAIRO), 0);
    const cairoAlex = haversineKm(CAIRO, { lat: 31.2001, lon: 29.9187 });
    assert.ok(cairoAlex > 170 && cairoAlex < 190, String(cairoAlex));
    assert.equal(haversineKm(CAIRO, null), null);
    assert.match(formatDistance(0.35), /م$/);
    assert.match(formatDistance(2.34), /كم$/);
    assert.equal(formatDistance(null), '');
    const places = parseOverpassResponse(SAMPLE, CAIRO, { radiusKm: 20 });
    assert.equal(filterPlaces(places, { kind: 'mosque' }).length, 2);
    assert.deepEqual(filterPlaces(places, { query: 'أقرب' }).map((p) => p.id), ['node/3']);
    assert.equal(filterPlaces(places, {}).length, 4);
});

test('directions + source links (external only, no tiles)', () => {
    const place = { lat: 30.05, lon: 31.24, osmType: 'node', osmId: 1 };
    const g = googleDirectionsUrl(place, CAIRO);
    assert.ok(g.startsWith('https://www.google.com/maps/dir/?'));
    assert.ok(decodeURIComponent(g).includes('destination=30.05,31.24'));
    assert.ok(decodeURIComponent(g).includes('origin=30.0444,31.2357'));
    const o = osmDirectionsUrl(place, CAIRO);
    assert.ok(o.startsWith('https://www.openstreetmap.org/directions?'));
    assert.ok(decodeURIComponent(o).includes('30.0444,31.2357;30.05,31.24'));
    assert.ok(osmDirectionsUrl(place).includes('mlat=30.05'));
    assert.equal(osmPlaceUrl(place), 'https://www.openstreetmap.org/node/1');
    assert.equal(googleDirectionsUrl(null), null);
});

test('honest error copy: offline, timeout, rate limit, bad input', () => {
    assert.equal(describeSearchError({ online: false }).code, 'offline');
    assert.match(describeSearchError({ online: false }).message, /إنترنت/);
    assert.equal(describeSearchError({ name: 'AbortError' }).code, 'timeout');
    assert.equal(describeSearchError({ status: 429 }).code, 'rate-limited');
    assert.equal(describeSearchError({ status: 504 }).code, 'server-busy');
    assert.equal(describeSearchError({ code: 'city-not-found' }).code, 'city-not-found');
    assert.equal(describeSearchError({ code: 'geolocation-denied' }).code, 'geolocation-denied');
    assert.equal(describeSearchError({}).code, 'network');
});

test('nav + route wiring: /maps lives under الصلاة', () => {
    const prayer = HUBS.find((h) => h.to === '/prayer');
    assert.ok(prayer.sections.some((s) => s.to === '/maps' && s.label === 'خرائط الحلال'));
    assert.equal(LEGACY_ROUTE_HUB['/maps'], '/prayer');
    assert.equal(hubForRoute('/maps').to, '/prayer');
    assert.equal(sectionForRoute('/maps').label, 'خرائط الحلال');
    const app = readFileSync(new URL('../renderer/src/App.jsx', import.meta.url), 'utf8');
    assert.match(app, /import MapsPage from '\.\/pages\/MapsPage'/);
    assert.match(app, /path === '\/maps'\) return <MapsPage \/>/);
    const page = readFileSync(new URL('../renderer/src/pages/MapsPage.jsx', import.meta.url), 'utf8');
    assert.ok(!/tile|leaflet|mapbox|googleapis.*key/i.test(page), 'no map tiles/CDN/API key');
    assert.match(page, /navigator\.geolocation/);
    assert.match(page, /OpenStreetMap/);
});
