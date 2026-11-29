// Rukn 1.1.4 — local profile + sync-config store.
// Device-only: localStorage. Nothing here ever goes into the repo.
// Profile holds a revocable token (GitHub OAuth/PAT or Supabase JWT);
// the token is never logged and never written to any file.
import { makeDeviceId } from './sync.js';

export const PROFILE_KEY = 'rukn-account-v1';
export const CONFIG_KEY = 'rukn-sync-config-v1';
export const DEVICE_KEY = 'rukn-device-id-v1';
export const SETTINGS_TS_KEY = 'rukn-settings-ts-v1';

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

// --- profile: { provider, user:{id,email,name,login,avatarUrl}, token, createdAt, lastSyncAt } ---
export function emptyProfile() { return { provider: '', user: null, token: '', createdAt: 0, lastSyncAt: 0 }; }
export function loadProfile() {
    const p = readJson(PROFILE_KEY, null);
    if (!p || typeof p !== 'object' || !p.user) return emptyProfile();
    return { provider: String(p.provider || ''), user: p.user, token: String(p.token || ''), createdAt: Number(p.createdAt) || 0, lastSyncAt: Number(p.lastSyncAt) || 0 };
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

// --- backend config (device-only): { githubClientId, supabaseUrl, supabaseAnonKey, provider } ---
// provider: 'github' (default, $0) | 'supabase' (optional, $0 free tier)
export function loadSyncConfig() {
    const c = readJson(CONFIG_KEY, null);
    return {
        provider: (c && (c.provider === 'supabase' ? 'supabase' : 'github')) || 'github',
        githubClientId: String((c && c.githubClientId) || ''),
        supabaseUrl: String((c && c.supabaseUrl) || ''),
        supabaseAnonKey: String((c && c.supabaseAnonKey) || ''),
    };
}
export function saveSyncConfig(config) {
    return writeJson(CONFIG_KEY, {
        provider: config.provider === 'supabase' ? 'supabase' : 'github',
        githubClientId: String(config.githubClientId || ''),
        supabaseUrl: String(config.supabaseUrl || '').replace(/\/$/, ''),
        supabaseAnonKey: String(config.supabaseAnonKey || ''),
    });
}
export function isBackendConfigured(config = loadSyncConfig()) {
    if (config.provider === 'supabase') return Boolean(config.supabaseUrl && config.supabaseAnonKey);
    // GitHub works with a Client ID (Device Flow) or a pasted token at sign-in time.
    return Boolean(config.githubClientId);
}

// --- per-setting timestamps (for per-key merge): {key: ms} ---
export function loadSettingsTimestamps() { return readJson(SETTINGS_TS_KEY, {}) || {}; }
export function stampSetting(key, ts = Date.now()) {
    const m = loadSettingsTimestamps(); m[String(key)] = ts; writeJson(SETTINGS_TS_KEY, m); return m;
}
export function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}
export function validatePassword(password) {
    return typeof password === 'string' && password.length >= 8;
}
