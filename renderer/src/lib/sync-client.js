/* Rukn free sync client — Supabase Auth (Google/GitHub, PKCE) + one
 * RLS-protected row per user, spoken over plain REST (no SDK weight).
 * The publishable/anon key is public by design; Row Level Security is
 * what keeps each user's row private. A service_role key is refused.
 *
 * Honest states: with no backend configured the app is fully local and
 * the UI explains the one-time free setup. Nothing here ever sends
 * notes, downloads, videos or machine-local paths (see sync-core). */

import * as bridge from './bridge.js';
import {
    SYNC_SECTIONS, SYNC_LOCAL_KEYS, buildSyncPayload, mergeSyncPayloads,
    applyPlan, sectionHash, collectSections,
} from './sync-core.js';
import {
    classifySyncError, fallbackPlan, recordFailure, recordSuccess,
    shouldAttempt, syncErrorTextAr,
} from './sync-guard.js';
import { mergeRecitation, normalizeStore as normalizeRecitationStore } from './recitation-playlists.js';

const CONFIG_KEY = 'rukn-sync-config-v1';
const SESSION_KEY = 'rukn-sync-session-v1';
const PREFS_KEY = 'rukn-sync-prefs-v1';
const META_KEY = 'rukn-sync-meta-v1';
const QUEUE_KEY = 'rukn-sync-queue-v1';
const STATUS_KEY = 'rukn-sync-status-v1';
const VERIFIER_KEY = 'rukn-sync-pkce-v1';
const DEVICE_KEY = 'rukn-sync-device-v1';

const store = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
    set(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(value));
        } catch (_) { /* quota/private mode: sync degrades, app does not */ }
    },
};

export function deviceInfo() {
    let d = store.get(DEVICE_KEY);
    if (!d || !d.id) {
        const id = (globalThis.crypto?.randomUUID && crypto.randomUUID())
            || `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        const mobile = Boolean(globalThis.window?.__RUKN_MOBILE__);
        d = { id, name: mobile ? 'هاتف أندرويد' : 'كمبيوتر' };
        store.set(DEVICE_KEY, d);
    }
    return d;
}
export function setDeviceName(name) {
    const d = deviceInfo();
    d.name = String(name || '').trim().slice(0, 40) || d.name;
    store.set(DEVICE_KEY, d);
    emitStatus();
    return d;
}

/* ---- backend configuration (build-time env wins, else user-entered) ---- */
function envConfig() {
    try {
        const env = import.meta.env || {};
        const url = env.VITE_SUPABASE_URL || '';
        const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '';
        return url && key ? { url, key, source: 'build' } : null;
    } catch (_) { return null; }
}
export function getConfig() {
    const env = envConfig();
    if (env) return { ...env, url: env.url.replace(/\/+$/, '') };
    const saved = store.get(CONFIG_KEY);
    if (saved && saved.url && saved.key) return { ...saved, url: String(saved.url).replace(/\/+$/, ''), source: 'user' };
    return null;
}
export function validateConfig(url, key) {
    let u;
    try { u = new URL(String(url || '').trim()); } catch (_) { return { ok: false, error: 'رابط المشروع غير صحيح' }; }
    if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
        return { ok: false, error: 'لازم الرابط يكون https' };
    }
    const k = String(key || '').trim();
    if (k.length < 20) return { ok: false, error: 'المفتاح قصير جداً — انسخ Publishable key كاملاً' };
    if (/service[_-]?role/i.test(k)) return { ok: false, error: 'ده مفتاح service_role السري — ممنوع. استخدم Publishable/anon key بس' };
    /* Legacy anon keys are JWTs; refuse one whose role claim is not anon. */
    if (k.split('.').length === 3) {
        try {
            const claims = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
            if (claims.role && claims.role !== 'anon') {
                return { ok: false, error: 'المفتاح ده مش anon — استخدم Publishable/anon key بس' };
            }
        } catch (_) { /* not a JWT we can read; server will judge */ }
    }
    return { ok: true, url: u.origin, key: k };
}
export function saveConfig(url, key) {
    const v = validateConfig(url, key);
    if (!v.ok) return v;
    store.set(CONFIG_KEY, { url: v.url, key: v.key });
    emitStatus();
    return { ok: true };
}
export function clearConfig() { store.set(CONFIG_KEY, null); emitStatus(); }

/* ---- preferences + status ---- */
export function getPrefs() {
    const p = store.get(PREFS_KEY) || {};
    const enabled = {};
    for (const s of SYNC_SECTIONS) enabled[s] = p.enabled?.[s] !== false;
    return { auto: p.auto !== false, enabled };
}
export function setPrefs(patch) {
    const next = { ...getPrefs(), ...patch };
    store.set(PREFS_KEY, next);
    emitStatus();
    return next;
}

let sessionCache; /* undefined = not loaded yet */
async function loadSession() {
    if (sessionCache !== undefined) return sessionCache;
    try {
        if (bridge.sync?.available()) sessionCache = await bridge.sync.sessionGet();
        else sessionCache = store.get(SESSION_KEY);
    } catch (_) { sessionCache = store.get(SESSION_KEY); }
    return sessionCache || null;
}
async function saveSession(session) {
    sessionCache = session || null;
    try {
        if (bridge.sync?.available()) await bridge.sync.sessionSet(session || null);
        else store.set(SESSION_KEY, session || null);
    } catch (_) { store.set(SESSION_KEY, session || null); }
    emitStatus();
}

export function getStatus() {
    const saved = store.get(STATUS_KEY) || {};
    const config = getConfig();
    const session = sessionCache || null;
    const queue = store.get(QUEUE_KEY);
    return {
        configured: Boolean(config),
        configSource: config?.source || null,
        signedIn: Boolean(session?.user),
        user: session?.user ? {
            id: session.user.id,
            email: session.user.email || '',
            name: session.user.user_metadata?.full_name || session.user.user_metadata?.name
                || session.user.user_metadata?.user_name || '',
            avatar: session.user.user_metadata?.avatar_url || '',
            provider: session.user.app_metadata?.provider || '',
        } : null,
        state: !config ? 'unconfigured'
            : !session?.user ? 'signed-out'
                : (saved.state && saved.state !== 'unconfigured' && saved.state !== 'signed-out' ? saved.state : 'idle'),
        lastSyncAt: saved.lastSyncAt || null,
        lastError: saved.lastError || '',
        pending: Boolean(queue),
        device: deviceInfo(),
        prefs: getPrefs(),
        guard: saved.guard || null,
        fallback: saved.fallback || null,
    };
}
function setStatus(patch) {
    const saved = store.get(STATUS_KEY) || {};
    store.set(STATUS_KEY, { ...saved, ...patch });
    emitStatus();
}
export function emitStatus() {
    try { window.dispatchEvent(new CustomEvent('rukn:sync-status', { detail: getStatus() })); } catch (_) { /* node */ }
}
export async function initSyncStatus() { await loadSession(); emitStatus(); return getStatus(); }

/* ---- Supabase REST helpers ---- */
function headers(config, session, extra = {}) {
    return {
        apikey: config.key,
        Authorization: `Bearer ${session?.access_token || config.key}`,
        'Content-Type': 'application/json',
        ...extra,
    };
}
async function api(config, path, { method = 'GET', session = null, body = null, extraHeaders = {} } = {}) {
    const res = await fetch(`${config.url}${path}`, {
        method,
        headers: headers(config, session, extraHeaders),
        body: body == null ? undefined : JSON.stringify(body),
    });
    const text = await res.text().catch(() => '');
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) { /* plain text error */ }
    if (!res.ok) {
        const err = new Error(json?.msg || json?.message || json?.error_description || json?.hint || `HTTP ${res.status}`);
        err.status = res.status;
        err.code = res.status === 402 ? 'quota'
            : res.status === 429 ? 'rate'
                : res.status === 401 || res.status === 403 ? 'auth' : 'http';
        throw err;
    }
    return json;
}

async function freshSession(config) {
    let session = await loadSession();
    if (!session?.refresh_token) return null;
    const expiresAt = Number(session.expires_at || 0) * 1000;
    if (session.access_token && expiresAt > Date.now() + 60_000) return session;
    const next = await api(config, '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: session.refresh_token },
    });
    session = { ...next, user: next.user || session.user };
    await saveSession(session);
    return session;
}

/* ---- OAuth (Google / GitHub) with PKCE ---- */
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function pkcePair() {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return { verifier, challenge: b64url(digest) };
}

export async function signIn(provider) {
    const config = getConfig();
    if (!config) { const e = new Error('unconfigured'); e.code = 'unconfigured'; throw e; }
    if (!['google', 'github'].includes(provider)) throw new Error('unknown provider');
    const { verifier, challenge } = await pkcePair();
    store.set(VERIFIER_KEY, { verifier, provider, at: Date.now() });
    const authorize = (redirectTo) => `${config.url}/auth/v1/authorize?provider=${provider}`
        + `&redirect_to=${encodeURIComponent(redirectTo)}`
        + `&code_challenge=${challenge}&code_challenge_method=s256`;

    let code = null;
    if (bridge.sync?.available()) {
        /* Desktop: main process loopback listener + system browser. */
        const out = await bridge.sync.oauth(authorize('__RUKN_REDIRECT_URI__'));
        code = out?.code || null;
        if (out?.error) { const e = new Error(out.error); e.code = 'oauth'; throw e; }
    } else if (window.__RUKN_MOBILE__) {
        /* Android: deep link rukn://auth/callback (see AndroidManifest). */
        code = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { cleanup(); reject(Object.assign(new Error('timeout'), { code: 'timeout' })); }, 180_000);
            const onCb = (ev) => {
                const url = ev.detail?.url || '';
                try {
                    const u = new URL(url);
                    cleanup();
                    resolve(u.searchParams.get('code'));
                } catch (_) { /* not ours */ }
            };
            const cleanup = () => { clearTimeout(timer); window.removeEventListener('rukn:auth-callback', onCb); };
            window.addEventListener('rukn:auth-callback', onCb);
            bridge.openExternal(authorize('rukn://auth/callback')).catch((e) => { cleanup(); reject(e); });
        });
    } else {
        /* Plain browser dev: full-page redirect, completed on return. */
        window.location.href = authorize(`${window.location.origin}${window.location.pathname}`);
        return { redirecting: true };
    }
    if (!code) { const e = new Error('no code returned'); e.code = 'oauth'; throw e; }
    return exchangeCode(code);
}

async function exchangeCode(code) {
    const config = getConfig();
    const saved = store.get(VERIFIER_KEY);
    if (!config || !saved?.verifier) { const e = new Error('missing PKCE verifier'); e.code = 'oauth'; throw e; }
    const session = await api(config, '/auth/v1/token?grant_type=pkce', {
        method: 'POST', body: { auth_code: code, code_verifier: saved.verifier },
    });
    store.set(VERIFIER_KEY, null);
    await saveSession(session);
    setStatus({ state: 'idle', lastError: '' });
    return getStatus();
}

/* Browser-dev return leg: ?code=… in the URL after OAuth redirect. */
export async function handleRedirectCallback() {
    try {
        const url = new URL(window.location.href);
        const code = url.searchParams.get('code');
        if (!code || !store.get(VERIFIER_KEY)) return false;
        url.searchParams.delete('code');
        window.history.replaceState({}, '', url.toString());
        await exchangeCode(code);
        return true;
    } catch (_) { return false; }
}

export async function signOut() {
    const config = getConfig();
    const session = await loadSession();
    if (config && session?.access_token) {
        await api(config, '/auth/v1/logout', { method: 'POST', session }).catch(() => {});
    }
    await saveSession(null);
    store.set(QUEUE_KEY, null);
    setStatus({ state: 'idle', lastError: '' });
    return getStatus();
}

/* ---- collect / apply local stores ---- */
async function collectLocal() {
    const [settings, bookmarksRaw] = await Promise.all([
        bridge.settings.get().catch(() => ({})),
        bridge.bookmarks.list().catch(() => []),
    ]);
    const items = (Array.isArray(bookmarksRaw) ? bookmarksRaw : bookmarksRaw?.items || []).map(String);
    const meta = store.get(META_KEY) || {};
    /* Tombstones: ids present at last sync but gone now stay deleted
     * across devices; re-adding an id clears its tombstone. */
    const removed = { ...(meta.bookmarkRemoved || {}) };
    const nowIso = new Date().toISOString();
    for (const id of meta.lastBookmarks || []) if (!items.includes(id)) removed[id] = removed[id] || nowIso;
    for (const id of items) delete removed[id];
    const local = {};
    for (const [name, key] of Object.entries(SYNC_LOCAL_KEYS)) {
        try { local[name] = localStorage.getItem(key); } catch (_) { local[name] = null; }
    }
    return { settings: settings || {}, local, bookmarks: { items, removed }, meta };
}

async function applyMerged(payload) {
    const plan = applyPlan(payload);
    const current = await bridge.settings.get().catch(() => ({}));
    for (const [key, value] of Object.entries(plan.settings)) {
        if (JSON.stringify(current?.[key]) !== JSON.stringify(value)) {
            await bridge.settings.set(key, value).catch(() => {});
        }
    }
    for (const [key, value] of Object.entries(plan.local)) {
        try {
            let nextValue = value;
            if (key === SYNC_LOCAL_KEYS.recitation) {
                /* The synced projection has no file paths by design;
                 * merge it into this device's store so local/download
                 * items keep their on-device references. */
                const current = normalizeRecitationStore(
                    JSON.parse(localStorage.getItem(key) || 'null'));
                const incoming = normalizeRecitationStore(JSON.parse(value || 'null'));
                nextValue = JSON.stringify(mergeRecitation(current, incoming));
            }
            if (localStorage.getItem(key) !== nextValue) localStorage.setItem(key, nextValue);
        } catch (_) { /* quota */ }
    }
    if (plan.bookmarks) {
        const raw = await bridge.bookmarks.list().catch(() => []);
        const have = new Set((Array.isArray(raw) ? raw : raw?.items || []).map(String));
        const want = new Set(plan.bookmarks);
        for (const id of want) if (!have.has(id)) await bridge.bookmarks.toggle(id).catch(() => {});
        for (const id of have) if (!want.has(id)) await bridge.bookmarks.toggle(id).catch(() => {});
    }
    /* Stamp meta from the merged payload so the auto-watcher does not
     * immediately re-push what we just applied. */
    const meta = store.get(META_KEY) || {};
    for (const [name, section] of Object.entries(payload.sections || {})) {
        meta[name] = { hash: sectionHash(section.data), updatedAt: section.updatedAt };
    }
    if (payload.sections?.bookmarks) {
        meta.lastBookmarks = payload.sections.bookmarks.data?.items || [];
        meta.bookmarkRemoved = payload.sections.bookmarks.data?.removed || {};
    }
    store.set(META_KEY, meta);
}

/* ---- the sync round-trip: pull → merge → apply → push ---- */
let syncing = null;
export function syncNow(reason = 'manual') {
    if (syncing) return syncing;
    const manual = reason === 'manual' || reason === 'sign-in';
    if (!manual) {
        const gate = shouldAttempt(getStatus().guard, { manual: false });
        if (!gate.ok) return Promise.resolve(getStatus());
    }
    syncing = (async () => {
        const config = getConfig();
        if (!config) { setStatus({ state: 'unconfigured' }); return getStatus(); }
        let session;
        try { session = await freshSession(config); }
        catch (e) {
            if (e.code === 'auth') { await saveSession(null); setStatus({ state: 'signed-out', lastError: 'انتهت الجلسة — سجّل دخولك تاني' }); }
            else setStatus({ state: 'offline', lastError: 'مفيش اتصال — التغييرات محفوظة وهتتزامن لما النت يرجع' });
            return getStatus();
        }
        if (!session?.user) { setStatus({ state: 'signed-out' }); return getStatus(); }

        setStatus({ state: 'syncing', lastError: '' });
        try {
            const device = deviceInfo();
            const { settings, local, bookmarks, meta } = await collectLocal();
            const { payload: localPayload, meta: nextMeta } = buildSyncPayload({
                settings, local, bookmarks, meta,
                enabled: getPrefs().enabled,
                deviceId: device.id, deviceName: device.name,
            });
            store.set(META_KEY, { ...meta, ...nextMeta });

            const rows = await api(config,
                `/rest/v1/rukn_sync?select=payload&user_id=eq.${encodeURIComponent(session.user.id)}`,
                { session });
            const remotePayload = Array.isArray(rows) && rows[0] ? rows[0].payload : null;
            let merged;
            try {
                merged = mergeSyncPayloads(localPayload, remotePayload);
            } catch (e) {
                /* Corrupt remote: auto sync holds (never overwrites),
                 * manual sync recovers by pushing this device's copy. */
                if (!manual || classifySyncError(e) !== 'corrupt') throw e;
                merged = localPayload;
            }
            await applyMerged(merged);
            await api(config, '/rest/v1/rukn_sync?on_conflict=user_id', {
                method: 'POST', session,
                extraHeaders: { Prefer: 'resolution=merge-duplicates,return=minimal' },
                body: {
                    user_id: session.user.id, payload: merged,
                    device_id: device.id, device_name: device.name,
                    updated_at: new Date().toISOString(),
                },
            });
            store.set(QUEUE_KEY, null);
            setStatus({ state: 'synced', lastSyncAt: new Date().toISOString(), lastError: '', guard: recordSuccess(), fallback: null });
        } catch (e) {
            const kind = classifySyncError(e);
            /* Offline queue: keep the newest local snapshot; the watcher
             * retries with backoff. Local data is never blocked. */
            let queuedPayload = null;
            try {
                const { settings, local, bookmarks, meta } = await collectLocal();
                const { payload } = buildSyncPayload({
                    settings, local, bookmarks, meta, enabled: getPrefs().enabled,
                    deviceId: deviceInfo().id, deviceName: deviceInfo().name,
                });
                queuedPayload = payload;
                if (kind !== 'secret') {
                    store.set(QUEUE_KEY, { payload, queuedAt: new Date().toISOString(), reason });
                }
            } catch (_) { /* secret/too-large at build: refuse to queue */ }
            /* Quota/server fallback: park light data in the user's own
             * Drive appDataFolder when they already opted into Drive. */
            let fallback = null;
            try {
                const drive = await import('./drive-client');
                const plan = fallbackPlan({
                    errorKind: kind,
                    driveConnected: await drive.driveFallbackAvailable(),
                });
                if (plan.route === 'drive-fallback' && queuedPayload) {
                    const out = await drive.pushTier1Fallback(queuedPayload);
                    if (out.ok) fallback = { at: new Date().toISOString(), reason: kind };
                }
            } catch (_) { /* fallback is best-effort, never a crash */ }
            setStatus({
                state: kind === 'auth' ? 'signed-out' : kind === 'quota' ? 'quota' : 'offline',
                lastError: fallback
                    ? 'الخادم المجاني مش متاح دلوقتي — بياناتك الخفيفة اتحفظت في Drive بتاعك مؤقتاً'
                    : syncErrorTextAr(kind, 'tier1'),
                guard: recordFailure(getStatus().guard),
                fallback,
            });
            if (kind === 'auth') await saveSession(null);
        }
        return getStatus();
    })().finally(() => { syncing = null; });
    return syncing;
}

/* Delete the cloud row (account itself stays; sign out after if wanted). */
export async function deleteCloudData() {
    const config = getConfig();
    const session = config ? await freshSession(config).catch(() => null) : null;
    if (!config || !session?.user) { const e = new Error('not signed in'); e.code = 'auth'; throw e; }
    await api(config, `/rest/v1/rukn_sync?user_id=eq.${encodeURIComponent(session.user.id)}`,
        { method: 'DELETE', session });
    store.set(QUEUE_KEY, null);
    setStatus({ state: 'idle', lastSyncAt: null, lastError: '' });
    return getStatus();
}

/* Authenticated Supabase REST for sibling features (owner panel,
 * announcements, flags). The server (RLS/RPC) decides authority —
 * this helper grants nothing by itself. */
export async function supabaseRest(path, { method = 'GET', body = null, prefer = null } = {}) {
    const config = getConfig();
    if (!config) { const e = new Error('unconfigured'); e.code = 'unconfigured'; throw e; }
    const session = await freshSession(config).catch(() => null);
    return api(config, path, {
        method, session, body,
        extraHeaders: prefer ? { Prefer: prefer } : {},
    });
}
export async function currentUserId() {
    const session = await loadSession();
    return session?.user?.id || null;
}

/* Cheap change fingerprint for the auto-watcher (no network). */
export async function localFingerprint() {
    const { settings, local, bookmarks } = await collectLocal();
    const sections = collectSections({ settings, local, bookmarks });
    return SYNC_SECTIONS.map((s) => sectionHash(sections[s])).join('|');
}
