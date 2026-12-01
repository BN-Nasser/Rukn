/* Nearby mosques (المساجد القريبة) — Rukn 1.1.17, mirrors + (0,0) guard 1.1.18.
 * Free, no-key data: OpenStreetMap via the Overpass API
 * (amenity=place_of_worship + religion=muslim) and Nominatim for
 * manual city search. Pure fetch wrappers — the fetch function is
 * injectable so the module is testable in node without network.
 *
 * Privacy: the coordinates are sent only to the OSM services the user
 * asked to query (Overpass/Nominatim), never with a name or account.
 * When the network or the service fails, the functions return a
 * { error } result — the UI says so honestly instead of inventing
 * mosques. Desktop: manual city search (same Nominatim). Mobile:
 * device location when granted, else the saved prayer location, else
 * manual search.
 */

import { isRealLocation } from './location.js';

export const OVERPASS_MIRRORS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
];
/* Rukn 1.1.18: the single overpass-api.de endpoint used to be the only
 * one — when it is slow or unreachable the whole page died. The mirrors
 * are tried in order until one answers. */
export const OVERPASS_URL = OVERPASS_MIRRORS[0];
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const DEFAULT_RADIUS_M = 5000;
export const MAX_RADIUS_M = 50000;

/** Haversine distance in km between two points. */
export function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const r = 6371;
    const dLat = toRad(Number(lat2) - Number(lat1));
    const dLon = toRad(Number(lon2) - Number(lon1));
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2)))
        * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * r * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}

function validLatLon(lat, lon) {
    if (lat == null || lon == null) return false;
    const la = Number(lat);
    const lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

/** Overpass QL: mosques around a point (nodes + ways with a center). */
export function buildOverpassQuery(lat, lon, radiusM = DEFAULT_RADIUS_M) {
    const la = Number(lat);
    const lo = Number(lon);
    const r = Math.max(100, Math.min(MAX_RADIUS_M, Math.round(Number(radiusM) || DEFAULT_RADIUS_M)));
    return `[out:json][timeout:25];(node["amenity"="place_of_worship"]["religion"="muslim"](around:${r},${la},${lo});way["amenity"="place_of_worship"]["religion"="muslim"](around:${r},${la},${lo}););out center 200;`;
}

function mosqueName(tags) {
    if (!tags || typeof tags !== 'object') return 'مسجد';
    const name = String(tags['name:ar'] || tags.name || '').trim();
    return name || 'مسجد';
}

function mosqueAddress(tags) {
    if (!tags || typeof tags !== 'object') return '';
    const parts = [];
    if (tags['addr:street']) parts.push(String(tags['addr:street']));
    if (tags['addr:suburb']) parts.push(String(tags['addr:suburb']));
    if (tags['addr:city']) parts.push(String(tags['addr:city']));
    return parts.join('، ');
}

/** Parse an Overpass response into [{ id, name, lat, lon, distanceKm, address }], nearest first. */
export function parseMosques(json, lat, lon) {
    if (!json || !Array.isArray(json.elements)) return [];
    const out = [];
    for (const el of json.elements) {
        const mLat = el.type === 'way' && el.center ? el.center.lat : el.lat;
        const mLon = el.type === 'way' && el.center ? el.center.lon : el.lon;
        if (!validLatLon(mLat, mLon)) continue;
        out.push({
            id: `${el.type || 'node'}/${el.id}`,
            name: mosqueName(el.tags),
            lat: Number(mLat),
            lon: Number(mLon),
            distanceKm: Math.round(haversineKm(lat, lon, mLat, mLon) * 10) / 10,
            address: mosqueAddress(el.tags),
        });
    }
    out.sort((a, b) => a.distanceKm - b.distanceKm);
    return out;
}

async function fetchWithTimeout(fetchFn, url, opts = {}, timeoutMs = 20000) {
    const fn = fetchFn || fetch;
    if (typeof AbortController === 'undefined') return fn(url, opts);
    const ctrl = new AbortController();
    const t = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeoutMs);
    try {
        return await fn(url, { ...opts, signal: ctrl.signal });
    } finally {
        clearTimeout(t);
    }
}

/**
 * Search mosques near a point.
 * Returns { mosques: [...] } or { error: 'network'|'no-location'|'service'|'empty' }.
 * 'empty' means the service answered but found no mosque in the radius.
 * The Overpass mirrors are tried in order (20s each); only when every
 * mirror fails do we report an error, so one slow/blocked endpoint no
 * longer kills the page. (0, 0) is not a location — it is rejected
 * before any request is made.
 */
export async function searchMosques({ lat, lon, radiusM = DEFAULT_RADIUS_M, fetchFn } = {}) {
    if (!isRealLocation(lat, lon)) return { error: 'no-location' };
    const query = buildOverpassQuery(lat, lon, radiusM);
    let sawServiceError = false;
    for (const base of OVERPASS_MIRRORS) {
        let res;
        try {
            res = await fetchWithTimeout(fetchFn, base, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: 'data=' + encodeURIComponent(query),
            });
        } catch (_) {
            continue; // mirror unreachable — try the next one
        }
        if (!res || !res.ok) { sawServiceError = true; continue; }
        let json;
        try { json = await res.json(); } catch (_) { sawServiceError = true; continue; }
        const mosques = parseMosques(json, lat, lon);
        if (!mosques.length) return { error: 'empty', mosques: [] };
        return { mosques };
    }
    return { error: sawServiceError ? 'service' : 'network' };
}

/**
 * Geocode a city name (manual search, desktop + mobile fallback).
 * Returns { places: [{ name, displayName, lat, lon }] } or { error }.
 */
export async function geocodeCity(query, { fetchFn, limit = 5 } = {}) {
    const q = String(query || '').trim();
    if (!q) return { error: 'no-location' };
    const url = `${NOMINATIM_URL}?format=jsonv2&limit=${Math.max(1, Math.min(10, limit))}&accept-language=ar&q=${encodeURIComponent(q)}`;
    let res;
    try {
        res = await fetchWithTimeout(fetchFn, url, { headers: { 'User-Agent': 'Rukn/1.1.17 (prayer-app)' } });
    } catch (_) {
        return { error: 'network' };
    }
    if (!res || !res.ok) return { error: 'service' };
    let json;
    try { json = await res.json(); } catch (_) { return { error: 'service' }; }
    if (!Array.isArray(json) || !json.length) return { error: 'empty', places: [] };
    const places = json
        .filter((p) => isRealLocation(p.lat, p.lon))
        .map((p) => ({
            name: String(p.name || p.display_name || '').split(',')[0].trim() || 'مكان',
            displayName: String(p.display_name || ''),
            lat: Number(p.lat),
            lon: Number(p.lon),
        }));
    return { places };
}
