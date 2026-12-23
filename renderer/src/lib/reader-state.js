// Reader state (آخر موضع قراءة) — where the mushaf reader left off, stored in
// localStorage so reopening the app returns to the same page. Pure logic,
// no React/DOM: storage is injectable for tests.
//
// Storage key: 'rukn-reader-state-v1'
// State shape: { page: 1..604, surah: 1..114, ayah: >=1 }
//
// Every function takes an optional storage object ({ getItem, setItem }) as
// its LAST argument; without one it uses globalThis.localStorage when
// available. Nothing here throws: corrupt/missing data reads as the defaults
// { page: 1, surah: 1, ayah: 1 }, and out-of-range values are clamped.

import { clampPage } from './mushaf-qcf.js';

export const READER_STATE_KEY = 'rukn-reader-state-v1';
export const DEFAULT_READER_STATE = Object.freeze({ page: 1, surah: 1, ayah: 1 });

function resolveStorage(storage) {
    if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
        return storage;
    }
    try {
        const local = globalThis.localStorage;
        if (local && typeof local.getItem === 'function' && typeof local.setItem === 'function') return local;
    } catch {
        // Accessing localStorage itself can throw (blocked cookies etc.).
    }
    return null;
}

function clampInt(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

// Normalise any partial/garbage state object into a valid reader state.
// Missing or non-numeric fields fall back to the defaults, field by field.
function normalizeReaderState(state) {
    const s = state && typeof state === 'object' ? state : {};
    return {
        page: s.page === undefined || s.page === null ? DEFAULT_READER_STATE.page : clampPage(s.page),
        surah: clampInt(s.surah, 1, 114, DEFAULT_READER_STATE.surah),
        ayah: clampInt(s.ayah, 1, Number.MAX_SAFE_INTEGER, DEFAULT_READER_STATE.ayah),
    };
}

/** Load the saved reader state, or the defaults when absent/corrupt. */
export function loadReaderState(storage) {
    const store = resolveStorage(storage);
    if (!store) return { ...DEFAULT_READER_STATE };
    try {
        const raw = store.getItem(READER_STATE_KEY);
        if (!raw) return { ...DEFAULT_READER_STATE };
        return normalizeReaderState(JSON.parse(raw));
    } catch {
        return { ...DEFAULT_READER_STATE };
    }
}

/**
 * Persist a reader state (clamped/normalised first). Returns the normalised
 * state that was saved — persistence itself is best-effort and never throws.
 */
export function saveReaderState(state, storage) {
    const normalized = normalizeReaderState(state);
    const store = resolveStorage(storage);
    if (store) {
        try {
            store.setItem(READER_STATE_KEY, JSON.stringify(normalized));
        } catch {
            // Best effort: a full/blocked storage must not break reading.
        }
    }
    return normalized;
}

/**
 * Remember the reader's current position and return the saved state.
 * Accepts either rememberPage(page, surah?, ayah?, storage?) or
 * rememberPage({ page, surah, ayah }, storage?).
 *
 * Omitted surah/ayah keep their previously saved values, except that giving
 * a surah without an ayah resets the ayah to 1 (start of that surah).
 */
export function rememberPage(page, surah, ayah, storage) {
    let next;
    if (page && typeof page === 'object') {
        // Object form: the second argument, if any, is the storage.
        storage = surah;
        next = { page: page.page, surah: page.surah, ayah: page.ayah };
    } else {
        next = { page, surah, ayah };
    }

    const previous = loadReaderState(storage);
    const merged = {
        page: next.page === undefined || next.page === null ? previous.page : next.page,
        surah: next.surah === undefined || next.surah === null ? previous.surah : next.surah,
        ayah:
            next.ayah !== undefined && next.ayah !== null
                ? next.ayah
                : next.surah !== undefined && next.surah !== null
                  ? 1
                  : previous.ayah,
    };
    return saveReaderState(merged, storage);
}
