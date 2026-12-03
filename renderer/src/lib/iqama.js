/* Mosque iqama times — Rukn 1.1.22.
 * Manual per-mosque entry so the feature works fully offline: the user
 * types the iqama offsets (minutes after the adhan) for a mosque once,
 * and the app shows that mosque's iqama next to every prayer. Storage
 * mirrors the other rukn-* libs. */

export const IQAMA_STORAGE_KEY = 'rukn-mosque-iqama-v1';
export const IQAMA_UPDATED_KEY = 'rukn-mosque-iqama-updated-v1';

export const IQAMA_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const DEFAULT_OFFSETS = Object.freeze({
    fajr: 20,
    dhuhr: 15,
    asr: 15,
    maghrib: 10,
    isha: 15,
});

function emptyState() {
    return { mosques: [], selectedId: null, updatedAt: 0 };
}

function cleanOffset(v, fallback) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 0 || n > 180) return fallback;
    return n;
}

function cleanMosque(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || '').trim().slice(0, 80);
    if (!name) return null;
    const offsets = {};
    const src = raw.offsets && typeof raw.offsets === 'object' ? raw.offsets : {};
    for (const p of IQAMA_PRAYERS) offsets[p] = cleanOffset(src[p], DEFAULT_OFFSETS[p]);
    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : null,
        name,
        offsets,
    };
}

function sanitize(raw) {
    const out = emptyState();
    if (!raw || typeof raw !== 'object') return out;
    const list = Array.isArray(raw.mosques) ? raw.mosques : [];
    const seen = new Set();
    for (const item of list) {
        const m = cleanMosque(item);
        if (!m || !m.id || seen.has(m.id)) continue;
        seen.add(m.id);
        out.mosques.push(m);
        if (out.mosques.length >= 20) break;
    }
    out.selectedId = out.mosques.some((m) => m.id === raw.selectedId) ? raw.selectedId : (out.mosques[0] ? out.mosques[0].id : null);
    out.updatedAt = Number(raw.updatedAt) || 0;
    return out;
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

export function loadIqama() {
    const store = safeStorage();
    if (!store) return emptyState();
    let raw;
    try { raw = store.getItem(IQAMA_STORAGE_KEY); } catch (_) { return emptyState(); }
    if (!raw) return emptyState();
    try { return sanitize(JSON.parse(raw)); } catch (_) { return emptyState(); }
}

export function saveIqama(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const next = sanitize(state);
        next.updatedAt = Date.now();
        store.setItem(IQAMA_STORAGE_KEY, JSON.stringify(next));
        try { store.setItem(IQAMA_UPDATED_KEY, String(next.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

export function newMosqueId(nowMs = Date.now()) {
    return 'mq-' + Math.abs(Math.floor(Number(nowMs))).toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
}

/** Add a mosque. Pure — returns { state, id }. */
export function addMosque(state, { name, offsets } = {}, idGen = newMosqueId) {
    const base = sanitize(state);
    const m = cleanMosque({ name, offsets });
    if (!m) return { state: base, id: null };
    m.id = idGen();
    return { state: { ...base, mosques: [...base.mosques, m], selectedId: m.id }, id: m.id };
}

/** Update one mosque's name/offsets. Pure — returns a new state. */
export function updateMosque(state, id, patch = {}) {
    const base = sanitize(state);
    const mosques = base.mosques.map((m) => {
        if (m.id !== id) return m;
        const merged = cleanMosque({ id: m.id, name: patch.name != null ? patch.name : m.name, offsets: { ...m.offsets, ...(patch.offsets || {}) } });
        return merged ? { ...merged, id: m.id } : m;
    });
    return { ...base, mosques };
}

/** Remove one mosque. Pure — returns a new state. */
export function removeMosque(state, id) {
    const base = sanitize(state);
    const mosques = base.mosques.filter((m) => m.id !== id);
    const selectedId = base.selectedId === id ? (mosques[0] ? mosques[0].id : null) : base.selectedId;
    return { ...base, mosques, selectedId };
}

export function selectMosque(state, id) {
    const base = sanitize(state);
    const selectedId = base.mosques.some((m) => m.id === id) ? id : null;
    return { ...base, selectedId };
}

export function selectedMosque(state) {
    const base = sanitize(state);
    return base.mosques.find((m) => m.id === base.selectedId) || null;
}

/**
 * Iqama instants for one day from adhan instants:
 * { fajr:ms, dhuhr:ms, asr:ms, maghrib:ms, isha:ms } (null per prayer when
 * the adhan instant is missing).
 */
export function iqamaTimes(mosque, instants) {
    const out = {};
    const offsets = (mosque && mosque.offsets) || DEFAULT_OFFSETS;
    for (const p of IQAMA_PRAYERS) {
        const raw = instants ? instants[p] : null;
        const adhan = raw == null ? NaN : Number(raw);
        out[p] = Number.isFinite(adhan) ? adhan + cleanOffset(offsets[p], DEFAULT_OFFSETS[p]) * 60000 : null;
    }
    return out;
}
