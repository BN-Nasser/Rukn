/* Qibla direction — pure functions, no imports, testable in node.
 * Kaaba coordinates: 21.4225° N, 39.8262° E (Makkah).
 * Bearing is the initial great-circle bearing from the given point to the
 * Kaaba, measured clockwise from true north (0° = north, 90° = east). */

const KAABA_LAT = 21.4225;
const KAABA_LON = 39.8262;
const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
    return (deg * Math.PI) / 180;
}

function toDeg(rad) {
    return (rad * 180) / Math.PI;
}

function isFiniteNumber(x) {
    return typeof x === 'number' && Number.isFinite(x);
}

/**
 * Great-circle initial bearing (degrees, 0–360) from (lat, lon) to the Kaaba.
 * Returns null for invalid coordinates.
 */
export function qiblaBearing(lat, lon) {
    const la1 = Number(lat);
    const lo1 = Number(lon);
    if (!isFiniteNumber(la1) || !isFiniteNumber(lo1) || la1 < -90 || la1 > 90 || lo1 < -180 || lo1 > 180) return null;
    const phi1 = toRad(la1);
    const phi2 = toRad(KAABA_LAT);
    const dLambda = toRad(KAABA_LON - lo1);
    const y = Math.sin(dLambda) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
    const bearing = (toDeg(Math.atan2(y, x)) + 360) % 360;
    return bearing;
}

/**
 * Haversine distance (km) from (lat, lon) to Makkah (the Kaaba).
 * Returns null for invalid coordinates.
 */
export function distanceKm(lat, lon) {
    const la1 = Number(lat);
    const lo1 = Number(lon);
    if (!isFiniteNumber(la1) || !isFiniteNumber(lo1) || la1 < -90 || la1 > 90 || lo1 < -180 || lo1 > 180) return null;
    const phi1 = toRad(la1);
    const phi2 = toRad(KAABA_LAT);
    const dPhi = toRad(KAABA_LAT - la1);
    const dLambda = toRad(KAABA_LON - lo1);
    const a = Math.sin(dPhi / 2) * Math.sin(dPhi / 2)
        + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_KM * c;
}

/* 8-point Arabic compass names, starting at north, each covering 45°. */
const COMPASS_POINTS = [
    'شمال',
    'شمال شرق',
    'شرق',
    'جنوب شرق',
    'جنوب',
    'جنوب غرب',
    'غرب',
    'شمال غرب',
];

/**
 * Arabic compass-point name for a bearing in degrees (8 points).
 * Returns null for invalid input.
 */
export function compassPoint(deg) {
    const d = Number(deg);
    if (!isFiniteNumber(d)) return null;
    const idx = Math.round((((d % 360) + 360) % 360) / 45) % 8;
    return COMPASS_POINTS[idx];
}

export const KAABA = { lat: KAABA_LAT, lon: KAABA_LON };
