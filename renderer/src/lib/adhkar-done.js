// Rukn 1.1.13 — persisted "adhkar completed today" store.
// 1.1.4 defined an `adhkar: {date, completedIds}` snapshot section and a
// merge rule for it, but NOTHING ever filled it: the Adhkar page kept
// "done" counts in memory only (`counts` in AdhkarPage.jsx), and the
// Account page hardcoded `completedIds: []`. So adhkar progress never
// synced — on any device. This store fixes the local half: every dhikr
// whose repetitions are completed is recorded here (per day), and the
// Account page reads it when building the snapshot and writes back the
// merged list when a sync returns. Pure JS + localStorage, device-only,
// no imports — unit-testable in plain Node by passing a fake storage.
//
// Shape: { date: 'YYYY-MM-DD', ids: [adhkarId, ...], updatedAt: ms }.
// A new day starts empty (yesterday's list never overwrites today's —
// the merge rule in sync.js already handles that across devices).
import { todayStr } from './sync.js';

export const ADHKAR_DONE_KEY = 'rukn-adhkar-done-v1';

function safeStorage(storage) {
    try {
        if (storage) return storage;
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) { return null; }
}

export function emptyAdhkarDone(date = todayStr()) {
    return { date, ids: [], updatedAt: 0 };
}

export function loadAdhkarDone(storage) {
    const s = safeStorage(storage);
    if (!s) return emptyAdhkarDone();
    let raw = null;
    try { raw = s.getItem(ADHKAR_DONE_KEY); } catch (_) { return emptyAdhkarDone(); }
    if (!raw) return emptyAdhkarDone();
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyAdhkarDone(); }
    if (!parsed || typeof parsed !== 'object') return emptyAdhkarDone();
    const today = todayStr();
    // A new day starts empty — yesterday's completions stay in the cloud
    // snapshot history only via the merge rule, never as "done today".
    if (parsed.date !== today) return emptyAdhkarDone(today);
    return {
        date: today,
        ids: [...new Set((Array.isArray(parsed.ids) ? parsed.ids : []).filter((id) => id !== '' && id !== null && id !== undefined))],
        updatedAt: Number(parsed.updatedAt) || 0,
    };
}

function saveAdhkarDone(state, storage) {
    const s = safeStorage(storage);
    if (!s) return false;
    try { s.setItem(ADHKAR_DONE_KEY, JSON.stringify(state)); return true; } catch (_) { return false; }
}

/* Mark one dhikr completed today. Idempotent — marking twice changes nothing. */
export function markAdhkarDone(id, storage, ts = Date.now()) {
    if (id === '' || id === null || id === undefined) return loadAdhkarDone(storage);
    const cur = loadAdhkarDone(storage);
    if (cur.ids.includes(id)) return cur;
    const next = { date: cur.date, ids: [...cur.ids, id], updatedAt: ts };
    saveAdhkarDone(next, storage);
    return next;
}

/* Apply a merged adhkar section from a sync (union for today, latest
 * date wins otherwise — same rule as sync.js mergeSnapshots). Only ever
 * ADDS ids for today; never removes local completions. */
export function applyAdhkarDone(merged, storage) {
    if (!merged || typeof merged !== 'object') return loadAdhkarDone(storage);
    const cur = loadAdhkarDone(storage);
    const today = todayStr();
    if (merged.date && merged.date !== today) return cur;
    const ids = [...new Set([...cur.ids, ...((Array.isArray(merged.completedIds) ? merged.completedIds : []))])];
    if (ids.length === cur.ids.length) return cur;
    const next = { date: today, ids, updatedAt: Number(merged.updatedAt) || Date.now() };
    saveAdhkarDone(next, storage);
    return next;
}
