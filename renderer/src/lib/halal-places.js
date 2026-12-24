/* Halal maps — pure logic (no fetch, no DOM) so it is unit-testable.
 *
 * Data source: OpenStreetMap, no API key.
 *  - Mosques:          amenity=place_of_worship + religion=muslim
 *  - Halal restaurants: amenity=restaurant + diet:halal=yes|only
 *    («only» = كل الأكل حلال، «yes» = فيه اختيارات حلال)
 * City names are geocoded with Nominatim (OSM). Results are shown as a
 * list only — no map tiles/CDN are loaded; directions open externally
 * (Google Maps or OpenStreetMap) at the user's choice.
 *
 * Honesty note surfaced in the UI: OSM coverage is community-edited, so
 * absence here does not mean absence on the ground — especially for
 * restaurants, where the diet:halal tag is often simply missing. */

export const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

export const PLACE_KINDS = ['mosque', 'restaurant'];
export const DEFAULT_RADIUS_KM = 5;
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 50;
export const MAX_RESULTS = 120;

const toRad = (deg) => (deg * Math.PI) / 180;

/* Arabic-Indic digits (٠١٢٣) + Arabic decimal separator (٫) -> ASCII,
 * so «٣٠٫٠٤٤٤، ٣١٫٢٣٥٧» parses like "30.0444, 31.2357". */
export function normalizeDigits(value) {
    return String(value ?? '')
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/٫/g, '.')
        .replace(/،/g, ',');
}

export function isValidCoords(lat, lon) {
    const la = Number(lat);
    const lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo)
        && la >= -90 && la <= 90 && lo >= -180 && lo <= 180
        && !(la === 0 && lo === 0); /* 0,0 = "no location", not the Gulf of Guinea */
}

/* Parse "lat, lon" / "lat lon" / "lat;lon" typed by the user.
 * Returns { lat, lon } or null when it is not coordinates at all
 * (so the caller can treat the text as a city name instead). */
export function parseCoordsInput(text) {
    const cleaned = normalizeDigits(text).trim();
    if (!cleaned) return null;
    const m = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    return isValidCoords(lat, lon) ? { lat, lon } : null;
}

/* True when the text *looks* like coordinates but is out of range —
 * lets the UI say «إحداثيات غلط» instead of geocoding it as a city. */
export function looksLikeCoords(text) {
    return /^-?[\d٠-٩]+(?:[.٫][\d٠-٩]+)?\s*[,;،\s]\s*-?[\d٠-٩]+(?:[.٫][\d٠-٩]+)?$/
        .test(normalizeDigits(text).trim().replace(/,/g, ','));
}

export function normalizeRadiusKm(value) {
    const n = Number(normalizeDigits(value));
    if (!Number.isFinite(n) || n <= 0) return DEFAULT_RADIUS_KM;
    return Math.min(MAX_RADIUS_KM, Math.max(MIN_RADIUS_KM, Math.round(n * 10) / 10));
}

export function normalizeKinds(kinds) {
    if (!Array.isArray(kinds)) return [...PLACE_KINDS];
    const out = PLACE_KINDS.filter((k) => kinds.includes(k));
    return out.length ? out : [...PLACE_KINDS];
}

/* Overpass QL. `nwr` = node/way/relation; `out center` gives ways and
 * relations a center point, so every result has coordinates. */
export function buildOverpassQuery({ lat, lon, radiusKm = DEFAULT_RADIUS_KM, kinds } = {}) {
    if (!isValidCoords(lat, lon)) throw new Error('invalid-coordinates');
    const radiusM = Math.round(normalizeRadiusKm(radiusKm) * 1000);
    const around = `(around:${radiusM},${Number(lat)},${Number(lon)})`;
    const wanted = normalizeKinds(kinds);
    const lines = [];
    if (wanted.includes('mosque')) {
        lines.push(`  nwr["amenity"="place_of_worship"]["religion"="muslim"]${around};`);
    }
    if (wanted.includes('restaurant')) {
        lines.push(`  nwr["amenity"="restaurant"]["diet:halal"~"^(yes|only)$"]${around};`);
    }
    return `[out:json][timeout:25];\n(\n${lines.join('\n')}\n);\nout center tags;`;
}

export function buildNominatimUrl(city) {
    const q = String(city ?? '').trim();
    if (!q) return null;
    const params = new URLSearchParams({
        format: 'jsonv2', limit: '1', 'accept-language': 'ar', q,
    });
    return `${NOMINATIM_ENDPOINT}?${params.toString()}`;
}

/* First Nominatim hit -> { lat, lon, label } or null (city not found). */
export function parseNominatimResult(json) {
    const hit = Array.isArray(json) ? json[0] : null;
    if (!hit || !isValidCoords(hit.lat, hit.lon)) return null;
    return {
        lat: Number(hit.lat),
        lon: Number(hit.lon),
        label: String(hit.display_name || '').split(/[,،]/).map((s) => s.trim()).filter(Boolean).slice(0, 3).join('، '),
    };
}

export function haversineKm(a, b) {
    if (!a || !b || !isValidCoords(a.lat, a.lon) || !isValidCoords(b.lat, b.lon)) return null;
    const dLat = toRad(Number(b.lat) - Number(a.lat));
    const dLon = toRad(Number(b.lon) - Number(a.lon));
    const h = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(Number(a.lat))) * Math.cos(toRad(Number(b.lat))) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');

function placeKind(tags) {
    if (tags.amenity === 'place_of_worship' && tags.religion === 'muslim') return 'mosque';
    if (tags.amenity === 'restaurant' && /^(yes|only)$/.test(tags['diet:halal'] || '')) return 'restaurant';
    return null;
}

function addressOf(tags) {
    const parts = [
        [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
        tags['addr:district'] || tags['addr:suburb'] || tags['addr:neighbourhood'],
        tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
    ].map(clean).filter(Boolean);
    return [...new Set(parts)].join('، ');
}

/* One Overpass element -> a display place, or null when it has no
 * usable coordinates or does not actually match mosque/halal tags
 * (defensive: never trust the server filter blindly). */
export function normalizePlace(element, origin) {
    if (!element || typeof element !== 'object') return null;
    const tags = element.tags && typeof element.tags === 'object' ? element.tags : {};
    const kind = placeKind(tags);
    if (!kind) return null;
    const lat = Number(element.lat ?? element.center?.lat);
    const lon = Number(element.lon ?? element.center?.lon);
    if (!isValidCoords(lat, lon)) return null;
    const type = ['node', 'way', 'relation'].includes(element.type) ? element.type : 'node';
    const name = clean(tags['name:ar']) || clean(tags.name) || clean(tags['name:en']);
    return {
        id: `${type}/${element.id}`,
        osmType: type,
        osmId: element.id,
        kind,
        name: name || (kind === 'mosque' ? 'مسجد (بدون اسم في الخريطة)' : 'مطعم حلال (بدون اسم في الخريطة)'),
        unnamed: !name,
        lat,
        lon,
        distanceKm: origin ? haversineKm(origin, { lat, lon }) : null,
        address: addressOf(tags),
        openingHours: clean(tags.opening_hours),
        phone: clean(tags.phone) || clean(tags['contact:phone']),
        website: clean(tags.website) || clean(tags['contact:website']),
        cuisine: clean(tags.cuisine).replace(/_/g, ' ').split(';').map((s) => s.trim()).filter(Boolean).join('، '),
        /* 'only' = كل القائمة حلال · 'yes' = فيه اختيارات حلال */
        halal: kind === 'restaurant' ? tags['diet:halal'] : null,
        denomination: clean(tags.denomination),
    };
}

/* Full Overpass JSON -> deduped places, nearest first. */
export function parseOverpassResponse(json, origin, { kinds, radiusKm, limit = MAX_RESULTS } = {}) {
    const elements = json && Array.isArray(json.elements) ? json.elements : [];
    const wanted = normalizeKinds(kinds);
    const maxKm = radiusKm == null ? null : normalizeRadiusKm(radiusKm) * 1.05; /* center points may sit just past the edge */
    const seen = new Set();
    const places = [];
    for (const el of elements) {
        const place = normalizePlace(el, origin);
        if (!place || seen.has(place.id) || !wanted.includes(place.kind)) continue;
        if (maxKm != null && place.distanceKm != null && place.distanceKm > maxKm) continue;
        seen.add(place.id);
        places.push(place);
    }
    places.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)
        || a.name.localeCompare(b.name, 'ar'));
    return places.slice(0, Math.max(1, limit));
}

export function summarizePlaces(places) {
    const list = Array.isArray(places) ? places : [];
    return {
        total: list.length,
        mosques: list.filter((p) => p.kind === 'mosque').length,
        restaurants: list.filter((p) => p.kind === 'restaurant').length,
        nearestKm: list.length ? list[0].distanceKm : null,
    };
}

/* Client-side filter over already-fetched results (kind chip + text). */
export function filterPlaces(places, { kind = 'all', query = '' } = {}) {
    const q = String(query ?? '').trim().toLowerCase();
    return (Array.isArray(places) ? places : []).filter((p) => {
        if (kind !== 'all' && p.kind !== kind) return false;
        if (!q) return true;
        return `${p.name} ${p.address} ${p.cuisine}`.toLowerCase().includes(q);
    });
}

const numFmt = (digits) => new Intl.NumberFormat('ar-EG', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
});

export function formatDistance(km) {
    if (km == null || !Number.isFinite(Number(km))) return '';
    const value = Number(km);
    if (value < 1) return `${numFmt(0).format(Math.round(value * 1000 / 10) * 10)} م`;
    if (value < 10) return `${numFmt(1).format(value)} كم`;
    return `${numFmt(0).format(Math.round(value))} كم`;
}

const coordPair = (p) => `${Number(p.lat)},${Number(p.lon)}`;

export function googleDirectionsUrl(place, origin) {
    if (!place || !isValidCoords(place.lat, place.lon)) return null;
    const params = new URLSearchParams({ api: '1', destination: coordPair(place), travelmode: 'walking' });
    if (origin && isValidCoords(origin.lat, origin.lon)) params.set('origin', coordPair(origin));
    return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function osmDirectionsUrl(place, origin) {
    if (!place || !isValidCoords(place.lat, place.lon)) return null;
    if (origin && isValidCoords(origin.lat, origin.lon)) {
        const route = `${coordPair(origin)};${coordPair(place)}`;
        return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${encodeURIComponent(route)}`;
    }
    return `https://www.openstreetmap.org/?mlat=${Number(place.lat)}&mlon=${Number(place.lon)}#map=17/${Number(place.lat)}/${Number(place.lon)}`;
}

export function osmPlaceUrl(place) {
    if (!place || !place.osmType || place.osmId == null) return null;
    return `https://www.openstreetmap.org/${place.osmType}/${place.osmId}`;
}

/* Honest Arabic error copy for every failure the page can hit.
 * `status` = HTTP status when there is one; `online === false` wins. */
export function describeSearchError({ online = true, status = null, name = '', code = '' } = {}) {
    if (online === false || code === 'offline') {
        return {
            code: 'offline',
            message: 'مفيش اتصال بالإنترنت دلوقتي، والبحث عن الأماكن محتاج نت لأنه بيجيب البيانات لحظتها من OpenStreetMap. أول ما النت يرجع جرّب تاني.',
        };
    }
    if (code === 'city-not-found') {
        return { code, message: 'ملقيناش المدينة دي في OpenStreetMap. جرّب تكتب اسمها بشكل تاني، أو اكتب الإحداثيات مباشرة زي: 30.0444, 31.2357' };
    }
    if (code === 'invalid-coordinates') {
        return { code, message: 'الإحداثيات دي مش صح: خط العرض بين ‎-90‎ و‎90‎، وخط الطول بين ‎-180‎ و‎180‎. مثال: 30.0444, 31.2357' };
    }
    if (code === 'no-location') {
        return { code, message: 'حدّد مكان الأول: اكتب مدينة أو إحداثيات، أو دوس «موقعي الحالي»، أو احفظ موقعك من صفحة الصلاة.' };
    }
    if (code === 'geolocation-denied') {
        return { code, message: 'مقدرناش نوصل لموقعك (الإذن مرفوض أو الجهاز مش بيحدد موقع). اكتب المدينة أو الإحداثيات يدوياً وهنكمّل عادي.' };
    }
    if (code === 'geolocation-unsupported') {
        return { code, message: 'الجهاز/المتصفح ده مش بيدعم تحديد الموقع. اكتب المدينة أو الإحداثيات يدوياً.' };
    }
    if (name === 'AbortError' || code === 'timeout') {
        return { code: 'timeout', message: 'الخادم أخد وقت طويل ومردّش. جرّب تاني، أو قلّل نطاق البحث.' };
    }
    if (status === 429) {
        return { code: 'rate-limited', message: 'OpenStreetMap طلبت نهدّى شوية (طلبات كتير في وقت قصير). استنى دقيقة وجرّب تاني.' };
    }
    if (status === 504 || status === 502 || status === 503) {
        return { code: 'server-busy', message: 'خادم OpenStreetMap مضغوط دلوقتي. جرّب تاني بعد شوية، أو قلّل نطاق البحث.' };
    }
    if (status) {
        return { code: 'http', message: `الخادم رد بخطأ (${status}). جرّب تاني بعد شوية.` };
    }
    return { code: 'network', message: 'حصلت مشكلة في الاتصال بخادم OpenStreetMap. اتأكد من النت وجرّب تاني.' };
}
