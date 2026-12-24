/* Rukn hybrid sync — tier 2 client: user's own Google Drive
 * appDataFolder. Opt-in, scope drive.appdata ONLY (hidden app folder;
 * the app cannot see the user's Drive files). Needs a Google OAuth
 * client ID (Desktop type) from the project owner — build-time
 * VITE_GOOGLE_DRIVE_CLIENT_ID or entered in Settings. No client
 * secret is used or stored (PKCE public client). */

import * as bridge from './bridge.js';
import { deviceInfo } from './sync-client.js';
import {
    DRIVE_FILE, DRIVE_BACKUP_FILE, DRIVE_SCOPE, DRIVE_SECTIONS,
    buildDrivePayload, mergeDrivePayloads, driveApplyPlan, fingerprintOf, collectDriveSections,
} from './drive-core.js';
import { collectBackupPayload } from './backup-auto.js';
import {
    classifySyncError, quotaDecision, recordFailure, recordSuccess,
    shouldAttempt, syncErrorTextAr,
} from './sync-guard.js';
import { restorePlan, applyLocal, parseBackup } from './backup.js';

const CONFIG_KEY = 'rukn-drive-config-v1';
const SESSION_KEY = 'rukn-drive-session-v1';
const PREFS_KEY = 'rukn-drive-prefs-v1';
const META_KEY = 'rukn-drive-meta-v1';
const STATUS_KEY = 'rukn-drive-status-v1';
const VERIFIER_KEY = 'rukn-drive-pkce-v1';
const NOTES_KEY = 'rukn-ayah-notes-v1';

const store = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
    set(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(value));
        } catch (_) { /* degrade quietly */ }
    },
};

/* ---- config ---- */
export function getDriveConfig() {
    try {
        const envId = import.meta.env?.VITE_GOOGLE_DRIVE_CLIENT_ID || '';
        if (envId) return { clientId: envId, source: 'build' };
    } catch (_) { /* node */ }
    const saved = store.get(CONFIG_KEY);
    return saved?.clientId ? { clientId: saved.clientId, source: 'user' } : null;
}
export function saveDriveConfig(clientId) {
    const id = String(clientId || '').trim();
    if (!/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(id)) {
        return { ok: false, error: 'Client ID شكله غلط — لازم ينتهي بـ apps.googleusercontent.com' };
    }
    store.set(CONFIG_KEY, { clientId: id });
    emitDriveStatus();
    return { ok: true };
}
export function clearDriveConfig() { store.set(CONFIG_KEY, null); emitDriveStatus(); }

/* ---- prefs / status ---- */
export function getDrivePrefs() {
    const p = store.get(PREFS_KEY) || {};
    const enabled = {};
    for (const s of [...DRIVE_SECTIONS, 'backup']) enabled[s] = p.enabled?.[s] !== false;
    return { auto: p.auto !== false, enabled };
}
export function setDrivePrefs(patch) {
    const next = { ...getDrivePrefs(), ...patch };
    store.set(PREFS_KEY, next);
    emitDriveStatus();
    return next;
}

let sessionCache;
async function loadSession() {
    if (sessionCache !== undefined) return sessionCache;
    try {
        sessionCache = bridge.sync?.available() ? await bridge.sync.vaultGet('drive') : store.get(SESSION_KEY);
    } catch (_) { sessionCache = store.get(SESSION_KEY); }
    return sessionCache || null;
}
async function saveSession(session) {
    sessionCache = session || null;
    try {
        if (bridge.sync?.available()) await bridge.sync.vaultSet('drive', session || null);
        else store.set(SESSION_KEY, session || null);
    } catch (_) { store.set(SESSION_KEY, session || null); }
    emitDriveStatus();
}

export function getDriveStatus() {
    const saved = store.get(STATUS_KEY) || {};
    const config = getDriveConfig();
    const session = sessionCache || null;
    return {
        configured: Boolean(config),
        configSource: config?.source || null,
        connected: Boolean(session?.refresh_token || session?.access_token),
        email: session?.email || '',
        state: !config ? 'unconfigured' : !session ? 'disconnected' : (saved.state || 'idle'),
        lastSyncAt: saved.lastSyncAt || null,
        lastBackupAt: saved.lastBackupAt || null,
        lastError: saved.lastError || '',
        pending: Boolean(saved.pending),
        quota: saved.quota || null, /* {usage, limit} bytes from about.get */
        fileSize: saved.fileSize || null,
        prefs: getDrivePrefs(),
        guard: saved.guard || null,
        fallbackAt: saved.fallbackAt || null,
    };
}
function setDriveStatus(patch) {
    store.set(STATUS_KEY, { ...(store.get(STATUS_KEY) || {}), ...patch });
    emitDriveStatus();
}
export function emitDriveStatus() {
    try { window.dispatchEvent(new CustomEvent('rukn:drive-status', { detail: getDriveStatus() })); } catch (_) { /* node */ }
}
export async function initDriveStatus() { await loadSession(); emitDriveStatus(); return getDriveStatus(); }

/* ---- OAuth PKCE (Google, drive.appdata only) ---- */
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function connectDrive() {
    const config = getDriveConfig();
    if (!config) { const e = new Error('unconfigured'); e.code = 'unconfigured'; throw e; }
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    store.set(VERIFIER_KEY, { verifier, at: Date.now() });
    const authorize = (redirectUri) => 'https://accounts.google.com/o/oauth2/v2/auth'
        + `?client_id=${encodeURIComponent(config.clientId)}`
        + `&redirect_uri=${encodeURIComponent(redirectUri)}`
        + '&response_type=code'
        + `&scope=${encodeURIComponent(`${DRIVE_SCOPE} openid email`)}`
        + `&code_challenge=${challenge}&code_challenge_method=S256`
        + '&access_type=offline&prompt=consent';

    let code = null;
    let redirectUri = null;
    if (bridge.sync?.available()) {
        const out = await bridge.sync.oauth(authorize('__RUKN_REDIRECT_URI__'));
        code = out?.code || null;
        /* main returns the exact loopback redirectUri for exchange */
        redirectUri = out?.redirectUri || null;
        if (out?.error) { const e = new Error(out.error); e.code = 'oauth'; throw e; }
    } else if (window.__RUKN_MOBILE__) {
        redirectUri = 'rukn://auth/callback';
        code = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { cleanup(); reject(Object.assign(new Error('timeout'), { code: 'timeout' })); }, 180_000);
            const onCb = (ev) => {
                try { const u = new URL(ev.detail?.url || ''); cleanup(); resolve(u.searchParams.get('code')); }
                catch (_) { /* not ours */ }
            };
            const cleanup = () => { clearTimeout(timer); window.removeEventListener('rukn:auth-callback', onCb); };
            window.addEventListener('rukn:auth-callback', onCb);
            bridge.openExternal(authorize(redirectUri)).catch((e) => { cleanup(); reject(e); });
        });
    } else {
        window.location.href = authorize(`${window.location.origin}${window.location.pathname}`);
        return { redirecting: true };
    }
    if (!code) { const e = new Error('no code returned'); e.code = 'oauth'; throw e; }
    return exchangeDriveCode(code, redirectUri);
}

async function tokenRequest(body) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body).toString(),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
        const e = new Error(json?.error_description || json?.error || `HTTP ${res.status}`);
        e.status = res.status;
        e.code = res.status === 400 || res.status === 401 ? 'auth' : 'http';
        throw e;
    }
    return json;
}

async function exchangeDriveCode(code, redirectUri) {
    const config = getDriveConfig();
    const saved = store.get(VERIFIER_KEY);
    if (!config || !saved?.verifier) { const e = new Error('missing PKCE verifier'); e.code = 'oauth'; throw e; }
    const tok = await tokenRequest({
        client_id: config.clientId, code, code_verifier: saved.verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri || `${window.location.origin}${window.location.pathname}`,
    });
    store.set(VERIFIER_KEY, null);
    const session = {
        access_token: tok.access_token,
        refresh_token: tok.refresh_token || '',
        expires_at: Math.floor(Date.now() / 1000) + (Number(tok.expires_in) || 3600),
        email: '',
    };
    await saveSession(session);
    /* whoami (openid email scope) — best effort */
    try {
        const me = await driveApi('/drive/v3/about?fields=user(emailAddress),storageQuota(usage,limit)');
        session.email = me?.user?.emailAddress || '';
        await saveSession(session);
        setDriveStatus({ quota: quotaOf(me), state: 'idle', lastError: '' });
    } catch (_) { setDriveStatus({ state: 'idle', lastError: '' }); }
    return getDriveStatus();
}

export async function handleDriveRedirectCallback() {
    try {
        const url = new URL(window.location.href);
        const code = url.searchParams.get('code');
        if (!code || !store.get(VERIFIER_KEY)) return false;
        url.searchParams.delete('code');
        window.history.replaceState({}, '', url.toString());
        await exchangeDriveCode(code, `${window.location.origin}${window.location.pathname}`);
        return true;
    } catch (_) { return false; }
}

async function freshToken() {
    const config = getDriveConfig();
    let session = await loadSession();
    if (!config || !session) return null;
    if (session.access_token && Number(session.expires_at || 0) * 1000 > Date.now() + 60_000) {
        return session.access_token;
    }
    if (!session.refresh_token) return null;
    const tok = await tokenRequest({
        client_id: config.clientId, refresh_token: session.refresh_token, grant_type: 'refresh_token',
    });
    session = {
        ...session, access_token: tok.access_token,
        expires_at: Math.floor(Date.now() / 1000) + (Number(tok.expires_in) || 3600),
    };
    await saveSession(session);
    return session.access_token;
}

export async function disconnectDrive({ deleteData = false } = {}) {
    try {
        if (deleteData) {
            for (const name of [DRIVE_FILE, DRIVE_BACKUP_FILE]) {
                const file = await findFile(name).catch(() => null);
                if (file) await driveApi(`/drive/v3/files/${file.id}`, { method: 'DELETE' }).catch(() => {});
            }
        }
        const session = await loadSession();
        const token = session?.refresh_token || session?.access_token;
        if (token) {
            await fetch('https://oauth2.googleapis.com/revoke', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ token }).toString(),
            }).catch(() => {});
        }
    } finally {
        await saveSession(null);
        setDriveStatus({ state: 'disconnected', pending: false, lastError: '', quota: null, fileSize: null });
    }
    return getDriveStatus();
}

/* ---- Drive REST (appDataFolder only) ---- */
async function driveApi(path, { method = 'GET', body = null, headers = {}, raw = false } = {}) {
    const token = await freshToken();
    if (!token) { const e = new Error('not connected'); e.code = 'auth'; throw e; }
    const res = await fetch(`https://www.googleapis.com${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...headers },
        body,
    });
    if (res.status === 204) return null;
    const text = await res.text().catch(() => '');
    if (!res.ok) {
        let json = null;
        try { json = JSON.parse(text); } catch (_) { /* plain */ }
        const e = new Error(json?.error?.message || `HTTP ${res.status}`);
        e.status = res.status;
        e.code = res.status === 401 || res.status === 403 ? 'auth' : 'http';
        if (/storageQuotaExceeded/i.test(text)) e.code = 'quota';
        throw e;
    }
    if (raw) return text;
    try { return text ? JSON.parse(text) : null; } catch (_) { return text; }
}

const quotaOf = (about) => {
    const q = about?.storageQuota;
    if (!q) return null;
    return { usage: Number(q.usage) || 0, limit: Number(q.limit) || 0 };
};

async function findFile(name) {
    const q = encodeURIComponent(`name='${name}' and 'appDataFolder' in parents and trashed=false`);
    const out = await driveApi(`/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,size,modifiedTime)`);
    return out?.files?.[0] || null;
}

async function downloadJson(name) {
    const file = await findFile(name);
    if (!file) return { file: null, data: null };
    const text = await driveApi(`/drive/v3/files/${file.id}?alt=media`, { raw: true });
    let data = null;
    let corrupt = false;
    try { data = JSON.parse(text); } catch (_) { corrupt = true; }
    if (data != null && (typeof data !== 'object' || Array.isArray(data))) corrupt = true;
    return { file, data: corrupt ? null : data, corrupt };
}

async function uploadJson(name, data, kind = 'sync') {
    const text = JSON.stringify(data);
    /* Quota protection: refuse locally before a doomed write. Uses the
     * last known quota (refreshed after every sync/connect); unknown
     * quota never blocks. Backup uploads defer earlier than sync. */
    const known = getDriveStatus().quota;
    if (known?.limit) {
        const decision = quotaDecision({
            usage: known.usage, limit: known.limit,
            payloadBytes: new TextEncoder().encode(text).length, kind,
        });
        if (decision.action === 'block') {
            const e = new Error(`drive quota protection: ${decision.reason}`);
            e.code = 'quota';
            e.decision = decision;
            throw e;
        }
    }
    const existing = await findFile(name);
    if (existing) {
        await driveApi(`/upload/drive/v3/files/${existing.id}?uploadType=media`, {
            method: 'PATCH', body: text, headers: { 'Content-Type': 'application/json' },
        });
        return { id: existing.id, size: text.length };
    }
    const boundary = `rukn-${Date.now().toString(36)}`;
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`
        + `${JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' })}\r\n`
        + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
    const out = await driveApi('/upload/drive/v3/files?uploadType=multipart&fields=id,size', {
        method: 'POST', body, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    });
    return { id: out?.id, size: text.length };
}

/* ---- collect / apply ---- */
function collectLocalDrive(meta) {
    return bridge.settings.get().catch(() => ({})).then((settings) => {
        let notes = null;
        try { notes = localStorage.getItem(NOTES_KEY); } catch (_) { /* none */ }
        const noteMap = (() => { try { return notes ? JSON.parse(notes) : {}; } catch (_) { return {}; } })();
        const removed = { ...(meta.notesRemoved || {}) };
        const nowIso = new Date().toISOString();
        for (const id of meta.lastNoteIds || []) if (!noteMap[id]) removed[id] = removed[id] || nowIso;
        for (const id of Object.keys(noteMap)) {
            if (removed[id] && String(noteMap[id]?.updatedAt || '') > String(removed[id])) delete removed[id];
        }
        return { settings: settings || {}, notes, notesRemoved: removed };
    });
}

async function applyDriveMerged(payload) {
    const plan = driveApplyPlan(payload);
    const current = await bridge.settings.get().catch(() => ({}));
    for (const [key, value] of Object.entries(plan.settings)) {
        if (JSON.stringify(current?.[key]) !== JSON.stringify(value)) {
            await bridge.settings.set(key, value).catch(() => {});
        }
    }
    const meta = store.get(META_KEY) || {};
    if (plan.notes) {
        try { localStorage.setItem(NOTES_KEY, JSON.stringify(plan.notes)); } catch (_) { /* quota */ }
        meta.lastNoteIds = Object.keys(plan.notes);
        meta.notesRemoved = plan.notesRemoved || {};
    }
    for (const [name, section] of Object.entries(payload.sections || {})) {
        meta[name] = { fingerprint: fingerprintOf(section.data), updatedAt: section.updatedAt };
    }
    store.set(META_KEY, meta);
}

/* ---- sync round-trip + backup ---- */
let driveSyncing = null;
export function syncDriveNow(reason = 'manual') {
    if (driveSyncing) return driveSyncing;
    const manual = reason === 'manual' || reason === 'connect';
    if (!manual) {
        const gate = shouldAttempt(getDriveStatus().guard, { manual: false });
        if (!gate.ok) return Promise.resolve(getDriveStatus());
    }
    driveSyncing = (async () => {
        if (!getDriveConfig()) { setDriveStatus({ state: 'unconfigured' }); return getDriveStatus(); }
        const session = await loadSession();
        if (!session) { setDriveStatus({ state: 'disconnected' }); return getDriveStatus(); }
        setDriveStatus({ state: 'syncing', lastError: '' });
        try {
            const meta = store.get(META_KEY) || {};
            const { settings, notes, notesRemoved } = await collectLocalDrive(meta);
            const device = deviceInfo();
            const { payload: localPayload, meta: nextMeta } = buildDrivePayload({
                settings, notes, notesRemoved, meta,
                enabled: getDrivePrefs().enabled,
                deviceId: device.id, deviceName: device.name,
            });
            store.set(META_KEY, { ...meta, ...nextMeta });
            const { data: remotePayload, corrupt } = await downloadJson(DRIVE_FILE);
            if (corrupt && !manual) {
                const e = new Error('corrupt drive payload — held for manual recovery');
                e.code = 'invalid';
                throw e;
            }
            const merged = mergeDrivePayloads(localPayload, corrupt ? null : remotePayload);
            await applyDriveMerged(merged);
            const up = await uploadJson(DRIVE_FILE, merged);
            const about = await driveApi('/drive/v3/about?fields=storageQuota(usage,limit)').catch(() => null);
            setDriveStatus({
                state: 'synced', lastSyncAt: new Date().toISOString(), pending: false,
                lastError: '', fileSize: up.size, quota: quotaOf(about) || getDriveStatus().quota,
                guard: recordSuccess(),
            });
        } catch (e) {
            const kind = classifySyncError(e);
            setDriveStatus({
                state: kind === 'auth' ? 'disconnected' : kind === 'quota' ? 'quota' : 'offline',
                pending: kind !== 'auth' && kind !== 'secret',
                lastError: syncErrorTextAr(kind, 'drive'),
                guard: recordFailure(getDriveStatus().guard),
            });
            if (kind === 'auth') await saveSession(null);
        }
        return getDriveStatus();
    })().finally(() => { driveSyncing = null; });
    return driveSyncing;
}

export async function uploadDriveBackup() {
    const payload = await collectBackupPayload(); /* secret-scanned inside */
    const up = await uploadJson(DRIVE_BACKUP_FILE, payload, 'backup');
    setDriveStatus({ lastBackupAt: new Date().toISOString(), lastError: '' });
    return { size: up.size, savedAt: payload.savedAt };
}

export async function restoreDriveBackup() {
    const { data } = await downloadJson(DRIVE_BACKUP_FILE);
    if (!data) { const e = new Error('no backup in Drive'); e.code = 'missing'; throw e; }
    const plan = restorePlan(parseBackup(data));
    for (const [k, v] of Object.entries(plan.settings)) {
        if (k !== 'backup_folder') await bridge.settings.set(k, v).catch(() => {});
    }
    applyLocal(plan);
    const current = await bridge.bookmarks.list().catch(() => []);
    const have = new Set((Array.isArray(current) ? current : current?.items || [])
        .map((b) => String(b && b.id != null ? b.id : b)));
    for (const b of plan.bookmarks) {
        const id = b && b.id != null ? b.id : b;
        if (id != null && !have.has(String(id))) await bridge.bookmarks.toggle(id).catch(() => {});
    }
    setDriveStatus({ lastError: '' });
    return { savedAt: plan.savedAt };
}

export async function driveFingerprint() {
    const meta = store.get(META_KEY) || {};
    const { settings, notes, notesRemoved } = await collectLocalDrive(meta);
    const sections = collectDriveSections({ settings, notes, notesRemoved });
    return DRIVE_SECTIONS.map((s) => fingerprintOf(sections[s])).join('|');
}

/* ---- tier-1 fallback: light payload parked in Drive when the free
 * backend is quota-blocked/down. Only used when Drive is connected
 * (opt-in); quota-protected like every Drive write. ---- */
export const DRIVE_FALLBACK_FILE = 'rukn-tier1-fallback.json';

export async function pushTier1Fallback(payload) {
    const session = await loadSession();
    if (!getDriveConfig() || !session) return { ok: false, reason: 'drive-not-connected' };
    try {
        const up = await uploadJson(DRIVE_FALLBACK_FILE, payload, 'sync');
        setDriveStatus({ fallbackAt: new Date().toISOString(), lastError: '' });
        return { ok: true, size: up.size };
    } catch (e) {
        return { ok: false, reason: classifySyncError(e) };
    }
}

export async function pullTier1Fallback() {
    const session = await loadSession();
    if (!getDriveConfig() || !session) return null;
    try {
        const { data, corrupt } = await downloadJson(DRIVE_FALLBACK_FILE);
        return corrupt ? null : data;
    } catch (_) {
        return null;
    }
}

export async function driveFallbackAvailable() {
    try {
        const session = await loadSession();
        return Boolean(getDriveConfig() && session && getDrivePrefs().auto !== false);
    } catch (_) {
        return false;
    }
}
