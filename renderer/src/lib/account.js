// Rukn 1.1.4 — local profile + sync-config store.
// Device-only: localStorage. Nothing here ever goes into the repo.
// Profile holds a revocable Supabase JWT (+ refresh token); the token
// is never logged and never written to any file.
//
// Rukn 1.1.16: the old sign-in options are GONE (MOHAMED's order)
// and so is email/password — Google sign-in only, via Supabase. The Supabase
// project URL + anon key ship BUNDLED in the app
// (renderer/src/lib/sync-config.js) — the user never types them, and
// there are no config fields anywhere in the UI. loadSyncConfig() only
// falls back to a previously stored Supabase URL/key (1.1.4–1.1.15
// devices) when the bundled values are still placeholders.
import {
    makeDeviceId, QUEUE_KEY, enqueueOp, pendingOps,
    LIVE_SYNC_DEBOUNCE_MS, LIVE_SYNC_INTERVAL_MS,
    LIVE_SYNC_MIN_DEBOUNCE_MS, LIVE_SYNC_MIN_INTERVAL_MS,
} from './sync.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured } from './sync-config.js';

export const PROFILE_KEY = 'rukn-account-v1';
export const CONFIG_KEY = 'rukn-sync-config-v1';
export const DEVICE_KEY = 'rukn-device-id-v1';
export const SETTINGS_TS_KEY = 'rukn-settings-ts-v1';
export const LIVE_SYNC_PREFS_KEY = 'rukn-live-sync-prefs-v1';
export const CONFLICT_KEY = 'rukn-sync-conflict-v1';
/* Rukn 1.1.13: last known sync status, so the Settings page pill tells
 * the truth (synced / error / offline / never) instead of guessing
 * "signed in = synced". Device-only, like everything else here. */
export const SYNC_STATUS_KEY = 'rukn-sync-status-v1';

function safeStorage() {
    try { return typeof localStorage === 'undefined' ? null : localStorage; } catch (_) { return null; }
}
function readJson(key, fallback) {
    const s = safeStorage(); if (!s) return fallback;
    try { const raw = s.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (_) { return fallback; }
}
function writeJson(key, value) {
    const s = safeStorage(); if (!s) return false;
    try { s.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
}
function removeKey(key) { const s = safeStorage(); if (!s) return; try { s.removeItem(key); } catch (_) {} }

export function getDeviceId() {
    const s = safeStorage();
    let id = '';
    try { id = s ? s.getItem(DEVICE_KEY) || '' : ''; } catch (_) {}
    if (!id) { id = makeDeviceId(); try { s && s.setItem(DEVICE_KEY, id); } catch (_) {} }
    return id;
}

// --- profile: { provider: 'supabase', user:{id,email,name,login,avatarUrl}, token, refreshToken, createdAt, lastSyncAt } ---
export function emptyProfile() { return { provider: '', user: null, token: '', refreshToken: '', createdAt: 0, lastSyncAt: 0 }; }
export function loadProfile() {
    const p = readJson(PROFILE_KEY, null);
    if (!p || typeof p !== 'object' || !p.user) return emptyProfile();
    // Rukn 1.1.16 migration: the old sign-in was removed — a stored
    // profile from it (and its token) is useless now, so it signs out
    // once and the stale token is wiped from the device. A Supabase profile
    // (Google or the old email sign-in) keeps working as-is.
    if (p.provider === 'github') { removeKey(PROFILE_KEY); return emptyProfile(); }
    return { provider: 'supabase', user: p.user, token: String(p.token || ''), refreshToken: String(p.refreshToken || ''), createdAt: Number(p.createdAt) || 0, lastSyncAt: Number(p.lastSyncAt) || 0 };
}
export function saveProfile(profile) {
    if (!profile || !profile.user) return false;
    return writeJson(PROFILE_KEY, { ...profile, createdAt: profile.createdAt || Date.now() });
}
export function clearProfile() { removeKey(PROFILE_KEY); }
export function isSignedIn() { return Boolean(loadProfile().user); }
export function touchLastSync(ts = Date.now()) {
    const p = loadProfile(); if (!p.user) return p;
    const next = { ...p, lastSyncAt: ts }; saveProfile(next); return next;
}

// --- backend config: bundled, never user-entered (Rukn 1.1.16) ---
// { provider: 'supabase', supabaseUrl, supabaseAnonKey }. The bundled
// values (renderer/src/lib/sync-config.js) win whenever they are real;
// a device that configured Supabase in 1.1.4–1.1.15 keeps its stored
// values only until the bundled ones land. Nothing is ever written
// here by the UI any more — there are no config fields.
export function loadSyncConfig() {
    if (isSupabaseConfigured(SUPABASE_URL, SUPABASE_ANON_KEY)) {
        return { provider: 'supabase', supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY };
    }
    const c = readJson(CONFIG_KEY, null) || {};
    const storedUrl = String(c.supabaseUrl || '');
    const storedKey = String(c.supabaseAnonKey || '');
    if (isSupabaseConfigured(storedUrl, storedKey)) {
        return { provider: 'supabase', supabaseUrl: storedUrl, supabaseAnonKey: storedKey };
    }
    return { provider: 'supabase', supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY };
}
export function isBackendConfigured(config = loadSyncConfig()) {
    return isSupabaseConfigured(config.supabaseUrl, config.supabaseAnonKey);
}

// --- per-setting timestamps (for per-key merge): {key: ms} ---
export function loadSettingsTimestamps() { return readJson(SETTINGS_TS_KEY, {}) || {}; }
export function stampSetting(key, ts = Date.now()) {
    const m = loadSettingsTimestamps(); m[String(key)] = ts; writeJson(SETTINGS_TS_KEY, m); return m;
}
// --- live sync prefs (Rukn 1.1.13, device-only) ---
// { enabled, debounceMs, intervalMs } — auto-sync on/off + timing.
// Defaults: on, 20s after the last change, every 15 min. Values are
// clamped so a bad stored value can never spin the network.
export function loadLiveSyncPrefs() {
    const p = readJson(LIVE_SYNC_PREFS_KEY, null) || {};
    return {
        enabled: p.enabled !== false,
        debounceMs: Math.max(LIVE_SYNC_MIN_DEBOUNCE_MS, Number(p.debounceMs) || LIVE_SYNC_DEBOUNCE_MS),
        intervalMs: Math.max(LIVE_SYNC_MIN_INTERVAL_MS, Number(p.intervalMs) || LIVE_SYNC_INTERVAL_MS),
    };
}
export function saveLiveSyncPrefs(prefs = {}) {
    const next = {
        enabled: prefs.enabled !== false,
        debounceMs: Math.max(LIVE_SYNC_MIN_DEBOUNCE_MS, Number(prefs.debounceMs) || LIVE_SYNC_DEBOUNCE_MS),
        intervalMs: Math.max(LIVE_SYNC_MIN_INTERVAL_MS, Number(prefs.intervalMs) || LIVE_SYNC_INTERVAL_MS),
    };
    writeJson(LIVE_SYNC_PREFS_KEY, next);
    return next;
}

// --- offline queue (persisted, device-only) ---
// Rukn 1.1.13: 1.1.4 built the queue but nothing ever saved it — the
// Account page passed `loadQueue: () => []`, so every pending change was
// forgotten on reload. The queue now lives in localStorage and survives
// restarts; a successful sync flushes it (see SyncEngine.syncNow).
export function loadSyncQueue() {
    const q = readJson(QUEUE_KEY, null);
    return Array.isArray(q) ? q.filter((o) => o && o.status === 'pending') : [];
}
export function saveSyncQueue(queue) {
    return writeJson(QUEUE_KEY, Array.isArray(queue) ? queue : []);
}

// --- last conflict notice (Rukn 1.1.13, device-only) ---
// { sections: ['khatmah', ...], at } — kept so the Account page can still
// show the notice after a restart, until the user dismisses it.
export function loadLastConflict() {
    const c = readJson(CONFLICT_KEY, null);
    return c && typeof c === 'object' && Array.isArray(c.sections) && c.sections.length ? c : null;
}
export function saveLastConflict(conflict) {
    if (!conflict || !Array.isArray(conflict.sections) || !conflict.sections.length) {
        removeKey(CONFLICT_KEY);
        return null;
    }
    const next = { sections: [...conflict.sections], at: Number(conflict.at) || Date.now() };
    writeJson(CONFLICT_KEY, next);
    return next;
}
/* Record a local change for the next sync. Coalesced by section: one
 * pending op per section is enough, because a sync pushes the whole
 * snapshot — ten khatmah edits before the next sync are one upload. */
export function queueSyncOp(section) {
    const q = loadSyncQueue();
    const name = String(section || 'khatmah');
    if (q.some((o) => o && o.section === name)) return q;
    const next = enqueueOp(q, name);
    saveSyncQueue(next);
    return next;
}
export function pendingSyncCount() {
    return pendingOps(loadSyncQueue()).length;
}

// --- last known sync status (persisted, device-only) ---
// { status, lastSyncAt, lastError, needsReauth, pendingCount, updatedAt }
export function loadSyncStatus() {
    const s = readJson(SYNC_STATUS_KEY, null);
    if (!s || typeof s !== 'object') {
        return { status: loadProfile().user ? 'not-configured' : 'signed-out', lastSyncAt: loadProfile().lastSyncAt || 0, lastError: '', needsReauth: false, pendingCount: pendingSyncCount(), updatedAt: 0 };
    }
    return {
        status: typeof s.status === 'string' ? s.status : 'signed-out',
        lastSyncAt: Number(s.lastSyncAt) || 0,
        lastError: String(s.lastError || ''),
        needsReauth: Boolean(s.needsReauth),
        pendingCount: Number(s.pendingCount) || 0,
        updatedAt: Number(s.updatedAt) || 0,
    };
}
export function saveSyncStatus(status) {
    if (!status || typeof status !== 'object') return false;
    return writeJson(SYNC_STATUS_KEY, {
        status: String(status.status || 'signed-out'),
        lastSyncAt: Number(status.lastSyncAt) || 0,
        lastError: String(status.lastError || ''),
        needsReauth: Boolean(status.needsReauth),
        pendingCount: Number(status.pendingCount) || 0,
        updatedAt: Date.now(),
    });
}
