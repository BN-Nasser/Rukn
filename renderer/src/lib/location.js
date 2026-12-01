/* Location permission — pure helpers, no imports, testable in node.
 * Rukn 1.1.5: Rukn never grabs the device location silently. The user is
 * asked once in a premium in-app dialog; the choice is stored in settings
 * as `location_permission` ('unset' | 'granted' | 'denied') and can be
 * changed any time from Settings. Location is used only when granted. */

export const LOCATION_PERMISSION = {
    UNSET: 'unset',
    GRANTED: 'granted',
    DENIED: 'denied',
};

/** Coerce any stored value to a valid permission state (default 'unset'). */
export function normalizeLocationPermission(value) {
    return ['granted', 'denied', 'unset'].includes(value) ? value : 'unset';
}

/* Rukn 1.1.12 — IP-based geolocation fallback.
 * Electron's navigator.geolocation does not work reliably on Linux
 * (no OS location service), so when GPS fails the app falls back to
 * IP geolocation: only the device's public IP is sent to the provider
 * (no name, no account, no other data), and the returned coordinates
 * are used exactly like a GPS fix. Providers are tried in order; each
 * answer is validated (finite lat/lon inside range) before use. */
export const IP_GEO_PROVIDERS = [
    {
        name: 'ip-api',
        url: 'https://ip-api.com/json/?fields=status,country,countryCode,city,lat,lon,timezone',
        parse: (j) => {
            if (!j || j.status !== 'success') return null;
            return { lat: Number(j.lat), lon: Number(j.lon), city: j.city || '', country: j.country || '', countryCode: j.countryCode || '', timezone: j.timezone || '' };
        },
    },
    {
        name: 'ipapi',
        url: 'https://ipapi.co/json/',
        parse: (j) => {
            if (!j || j.error || j.latitude == null) return null;
            return { lat: Number(j.latitude), lon: Number(j.longitude), city: j.city || '', country: j.country_name || '', countryCode: j.country_code || '', timezone: j.timezone || '' };
        },
    },
    {
        name: 'ipwho',
        url: 'https://ipwho.is/',
        parse: (j) => {
            if (!j || j.success !== true || j.latitude == null) return null;
            return { lat: Number(j.latitude), lon: Number(j.longitude), city: j.city || '', country: j.country || '', countryCode: j.country_code || '', timezone: (j.timezone && j.timezone.id) || '' };
        },
    },
];

/** (0, 0) is the Gulf of Guinea, not a real user location: IP providers
 * and GPS stacks sometimes answer (0, 0) when they cannot locate the
 * device. It must be treated as "no location" everywhere — never saved,
 * never searched, never shown as a saved location. (Rukn 1.1.18: a saved
 * (0, 0) made the mosques page search the middle of the ocean.) */
export function isRealLocation(lat, lon) {
    // Number(null) and Number('') are both 0 — reject missing values
    // before converting, or they would look like the equator.
    if (lat == null || lon == null || lat === '' || lon === '') return false;
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
    if (la < -90 || la > 90 || lo < -180 || lo > 180) return false;
    if (la === 0 && lo === 0) return false;
    return true;
}

/** Validate a candidate IP-geolocation result (finite coords in range). */
export function isValidGeoResult(r) {
    return Boolean(r) && isRealLocation(r.lat, r.lon);
}

/**
 * Detect the location from the public IP, trying each free provider in
 * order until one answers with valid coordinates. `fetchFn` defaults to
 * the global fetch (injectable for tests). Returns the location object
 * { lat, lon, city, country, countryCode, timezone, provider } or null
 * when every provider fails. Never throws.
 */
export async function detectLocationByIp(fetchFn = fetch) {
    for (const p of IP_GEO_PROVIDERS) {
        try {
            const res = await fetchFn(p.url, { headers: { Accept: 'application/json' } });
            if (!res || !res.ok) continue;
            const loc = p.parse(await res.json());
            if (isValidGeoResult(loc)) return { ...loc, provider: p.name };
        } catch (_) { /* try the next provider */ }
    }
    return null;
}

/** May the app use the device location right now? Only when granted. */
export function isLocationAllowed(settings) {
    return normalizeLocationPermission(settings && settings.location_permission) === 'granted';
}

/**
 * Full status for the Settings row: { permission, allowed, label } where
 * label is the Arabic status word shown in the UI.
 */
export function locationStatus(settings) {
    const permission = normalizeLocationPermission(settings && settings.location_permission);
    return {
        permission,
        allowed: permission === 'granted',
        label: permission === 'granted' ? 'مفعّل' : permission === 'denied' ? 'متوقف' : 'لم يُحدد بعد',
    };
}
