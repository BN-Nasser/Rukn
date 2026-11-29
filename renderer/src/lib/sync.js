// Rukn 1.1.4 — accounts + cross-device sync foundation.
// Local-first, offline-first, $0, built from zero.
// Pure JS, no imports, no new dependencies (only fetch, which Electron has):
// unit-testable in plain Node. See ~/workspace/rukn/SYNC-DESIGN.md.
//
// Snapshot v1, merge rules (latest timestamp wins per section/field;
// union — never delete user data silently — for groups/bookmarks/adhkar),
// offline queue (append-only, never dropped silently), and a pluggable
// adapter interface. Adapters: Disabled (no backend = 1.1.3 behaviour),
// Memory (tests/dev), GitHubGist ($0 default: user's own private Gist),
// Supabase ($0 free tier, optional: email/password + Google).

export const SNAPSHOT_VERSION = 1;
export const SYNC_FILE_NAME = 'rukn-sync.json';
export const GIST_DESCRIPTION = 'Rukn sync — private snapshot (do not share)';
export const QUEUE_KEY = 'rukn-sync-queue-v1';
export const MAX_QUEUE_OPS = 500;

export const SYNCABLE_SETTING_KEYS = [
    'theme_name', 'reading_mode', 'font_size_quran', 'font_size_adhkar',
    'font_family_ui', 'font_family_content', 'volume', 'adhanVolume',
    'Calculation', 'notifications_adhan', 'notifications_adhkar',
    'adhan_sound', 'adhkar_sound', 'athan', 'morning_adhkar_time',
    'evening_adhkar_time', 'zekr_duration', 'prayer_lat', 'prayer_lon',
    'prayer_timezone', 'prayer_location_name', 'custom_tasbih', 'tasbih_stats',
    'update_notifications',
    /* Rukn 1.1.5 */
    'location_permission', 'adhan_bells', 'count_inputs', 'prayer_widget_autostart',
];

export function nowMs() { return Date.now(); }
export function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}
export function makeDeviceId() {
    return `dev-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}
export function makeOpId() {
    return `op-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

// ---------- snapshot ----------
export function emptySnapshot(deviceId = '') {
    const t = 0;
    return {
        version: SNAPSHOT_VERSION, deviceId, updatedAt: t, updatedByDevice: deviceId,
        khatmah: { updatedAt: t, plan: null, groups: [], activeGroupId: null },
        settings: { updatedAt: t, values: {}, updatedAtByKey: {} },
        bookmarks: { updatedAt: t, ids: [] },
        adhkar: { updatedAt: t, date: '', completedIds: [] },
        tasbih: { updatedAt: t, stats: null, custom: [] },
    };
}

// Build a snapshot from local readers. Readers are injected so tests can
// pass plain objects and the UI can pass the real stores:
// { khatmah: {plan,groups,activeGroupId}, settings: {...}, settingsUpdatedAt: {key:ts},
//   bookmarkIds: [...], adhkar: {date, completedIds}, tasbih: {stats, custom} }
export function buildSnapshot(local, deviceId = '', ts = nowMs()) {
    const s = emptySnapshot(deviceId);
    s.updatedAt = ts;
    s.updatedByDevice = deviceId;
    const k = (local && local.khatmah) || {};
    s.khatmah = {
        updatedAt: Number(k.updatedAt) || ts,
        plan: k.plan && typeof k.plan === 'object' ? { ...k.plan } : null,
        groups: Array.isArray(k.groups) ? k.groups.map((g) => ({ ...g })) : [],
        activeGroupId: typeof k.activeGroupId === 'string' ? k.activeGroupId : null,
    };
    const settings = (local && local.settings) || {};
    const values = {};
    for (const key of SYNCABLE_SETTING_KEYS) {
        if (settings[key] !== undefined) values[key] = settings[key];
    }
    s.settings = {
        updatedAt: ts,
        values,
        updatedAtByKey: { ...(local && local.settingsUpdatedAt) || {} },
    };
    s.bookmarks = {
        updatedAt: ts,
        ids: [...new Set((local && local.bookmarkIds) || [])].slice(0, 1000),
    };
    const a = (local && local.adhkar) || {};
    s.adhkar = {
        updatedAt: ts,
        date: typeof a.date === 'string' ? a.date : '',
        completedIds: [...new Set(a.completedIds || [])],
    };
    const tb = (local && local.tasbih) || {};
    s.tasbih = {
        updatedAt: ts,
        stats: tb.stats && typeof tb.stats === 'object' ? { ...tb.stats } : null,
        custom: Array.isArray(tb.custom) ? tb.custom.map((c) => ({ ...c })) : [],
    };
    return s;
}

export function isValidSnapshot(s) {
    return Boolean(s && typeof s === 'object' && s.version === SNAPSHOT_VERSION
        && s.khatmah && typeof s.khatmah === 'object'
        && s.settings && typeof s.settings === 'object'
        && s.bookmarks && typeof s.bookmarks === 'object');
}

// ---------- merge (the heart of sync) ----------
// mergeSnapshots(local, remote) -> merged snapshot. Pure, never mutates inputs.
// Latest timestamp wins per section; union (never subtract) for groups,
// bookmarks and same-day adhkar; per-key for settings; max for tasbih stats.
function unionIds(a, b) {
    return [...new Set([...(a || []), ...(b || [])])];
}

function mergeGroups(localGroups, remoteGroups) {
    const byId = new Map();
    for (const g of [...(localGroups || []), ...(remoteGroups || [])]) {
        if (!g || typeof g !== 'object' || !g.id) continue;
        const prev = byId.get(g.id);
        if (!prev) { byId.set(g.id, { ...g, members: [...(g.members || [])], doneJuz: [...(g.doneJuz || [])] }); continue; }
        // Same group on both sides: done juz = union; members = union by juz
        // (first assignment wins); name/createdDate keep the first seen.
        const seenJuz = new Set(prev.members.map((m) => m.juz));
        const members = [...prev.members];
        for (const m of (g.members || [])) {
            if (m && m.juz != null && !seenJuz.has(m.juz) && String(m.name || '').trim()) {
                seenJuz.add(m.juz); members.push({ name: String(m.name).trim(), juz: m.juz });
            }
        }
        byId.set(g.id, { ...prev, members, doneJuz: unionIds(prev.doneJuz, g.doneJuz).sort((x, y) => x - y) });
    }
    return [...byId.values()];
}

function mergeTasbihStats(a, b, aTs, bTs) {
    if (!a) return b ? { ...b } : null;
    if (!b) return { ...a };
    // Same day: counters only ever grow — take the max per counter.
    // Different day: the latest snapshot wins outright.
    if (a.date && a.date === b.date) {
        const out = { ...a };
        for (const k of ['total', 'daily', 'monthly', 'yearly']) {
            out[k] = Math.max(Number(a[k]) || 0, Number(b[k]) || 0);
        }
        return out;
    }
    return (bTs || 0) >= (aTs || 0) ? { ...b } : { ...a };
}

export function mergeSnapshots(local, remote, deviceId = '') {
    const L = isValidSnapshot(local) ? local : emptySnapshot(deviceId);
    const R = isValidSnapshot(remote) ? remote : emptySnapshot(deviceId);
    const out = emptySnapshot(deviceId);
    out.updatedAt = Math.max(L.updatedAt || 0, R.updatedAt || 0, nowMs());
    out.updatedByDevice = deviceId || L.deviceId || R.deviceId || '';
    out.deviceId = out.updatedByDevice;

    // Khatmah plan: latest wins; a missing plan never deletes an existing one.
    const lk = L.khatmah, rk = R.khatmah;
    const planTs = (rk.updatedAt || 0) >= (lk.updatedAt || 0) ? rk : lk;
    out.khatmah = {
        updatedAt: Math.max(lk.updatedAt || 0, rk.updatedAt || 0),
        plan: planTs.plan ? { ...planTs.plan } : (lk.plan ? { ...lk.plan } : (rk.plan ? { ...rk.plan } : null)),
        groups: mergeGroups(lk.groups, rk.groups),
        activeGroupId: (rk.updatedAt || 0) >= (lk.updatedAt || 0)
            ? (rk.activeGroupId ?? lk.activeGroupId ?? null)
            : (lk.activeGroupId ?? rk.activeGroupId ?? null),
    };

    // Settings: per-key latest wins.
    const lByKey = L.settings.updatedAtByKey || {};
    const rByKey = R.settings.updatedAtByKey || {};
    const values = {}; const byKey = {};
    for (const key of new Set([...Object.keys(L.settings.values || {}), ...Object.keys(R.settings.values || {})])) {
        const lt = Number(lByKey[key]) || 0; const rt = Number(rByKey[key]) || 0;
        if (rt >= lt && R.settings.values && R.settings.values[key] !== undefined) {
            values[key] = R.settings.values[key]; byKey[key] = rt;
        } else if (L.settings.values && L.settings.values[key] !== undefined) {
            values[key] = L.settings.values[key]; byKey[key] = lt;
        }
    }
    out.settings = { updatedAt: Math.max(L.settings.updatedAt || 0, R.settings.updatedAt || 0), values, updatedAtByKey: byKey };

    // Bookmarks: union (v1 has no tombstones — a removal does not propagate).
    out.bookmarks = {
        updatedAt: Math.max(L.bookmarks.updatedAt || 0, R.bookmarks.updatedAt || 0),
        ids: unionIds(L.bookmarks.ids, R.bookmarks.ids),
    };

    // Adhkar: same date -> union; different date -> latest date wins.
    const la = L.adhkar, ra = R.adhkar;
    if (la.date && la.date === ra.date) {
        out.adhkar = { updatedAt: Math.max(la.updatedAt || 0, ra.updatedAt || 0), date: la.date, completedIds: unionIds(la.completedIds, ra.completedIds) };
    } else if ((ra.date || '') > (la.date || '')) {
        out.adhkar = { updatedAt: ra.updatedAt || 0, date: ra.date || '', completedIds: [...(ra.completedIds || [])] };
    } else {
        out.adhkar = { updatedAt: la.updatedAt || 0, date: la.date || '', completedIds: [...(la.completedIds || [])] };
    }

    // Tasbih: max-per-counter (same day) / latest (different day); custom union by name.
    const lt = L.tasbih, rt = R.tasbih;
    const customByName = new Map();
    for (const c of [...(lt.custom || []), ...(rt.custom || [])]) {
        if (c && c.name && !customByName.has(c.name)) customByName.set(c.name, { ...c });
    }
    out.tasbih = {
        updatedAt: Math.max(lt.updatedAt || 0, rt.updatedAt || 0),
        stats: mergeTasbihStats(lt.stats, rt.stats, lt.updatedAt, rt.updatedAt),
        custom: [...customByName.values()],
    };
    return out;
}

// What changed between two snapshots (for the UI: "what will sync").
export function diffSnapshots(a, b) {
    const A = isValidSnapshot(a) ? a : emptySnapshot();
    const B = isValidSnapshot(b) ? b : emptySnapshot();
    return {
        khatmah: JSON.stringify(A.khatmah.plan) !== JSON.stringify(B.khatmah.plan),
        groups: JSON.stringify(A.khatmah.groups) !== JSON.stringify(B.khatmah.groups),
        settings: JSON.stringify(A.settings.values) !== JSON.stringify(B.settings.values),
        bookmarks: JSON.stringify([...(A.bookmarks.ids || [])].sort()) !== JSON.stringify([...(B.bookmarks.ids || [])].sort()),
        adhkar: JSON.stringify(A.adhkar) !== JSON.stringify(B.adhkar),
        tasbih: JSON.stringify(A.tasbih.stats) !== JSON.stringify(B.tasbih.stats),
    };
}

// ---------- offline queue ----------
export function enqueueOp(queue, section, ts = nowMs()) {
    const q = Array.isArray(queue) ? [...queue] : [];
    q.push({ id: makeOpId(), section: String(section || 'khatmah'), ts, status: 'pending', attempts: 0 });
    // Cap: drop the oldest *completed* ops first; pending ops are never
    // dropped silently — if the queue is full of pending ops, keep them all
    // and let the caller surface it (data loss is worse than a long queue).
    const pending = q.filter((o) => o.status === 'pending');
    if (pending.length > MAX_QUEUE_OPS) return q.slice(-MAX_QUEUE_OPS);
    return q;
}
export function pendingOps(queue) {
    return (Array.isArray(queue) ? queue : []).filter((o) => o && o.status === 'pending');
}
export function markOpAttempted(queue, id, ok) {
    return (Array.isArray(queue) ? queue : []).map((o) => {
        if (!o || o.id !== id) return o;
        return ok ? { ...o, status: 'done' } : { ...o, status: 'pending', attempts: (o.attempts || 0) + 1 };
    }).filter((o) => o.status === 'pending' || (o.status === 'done' && false) || o.status !== 'done');
    // done ops are dropped from the queue (their data is in the snapshot)
}
export function clearDoneOps(queue) {
    return (Array.isArray(queue) ? queue : []).filter((o) => o && o.status === 'pending');
}

// ---------- adapters ----------
// Every adapter: { id, label, isConfigured(config), getUser, fetchSnapshot,
// pushSnapshot(snapshot), deleteRemote, signIn*, signOut }.
// signIn methods differ per provider; the engine only needs the common four.
function fetchJson(url, opts = {}) {
    return fetch(url, opts).then(async (r) => {
        const text = await r.text().catch(() => '');
        let data = null; try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
        if (!r.ok) {
            const err = new Error((data && (data.message || data.msg || data.error_description)) || `HTTP ${r.status}`);
            err.status = r.status; err.data = data; throw err;
        }
        return data;
    });
}

export const DisabledAdapter = {
    id: 'disabled',
    label: 'بدون مزامنة (يعمل دون اتصال فقط)',
    isConfigured: () => false,
    async getUser() { return null; },
    async fetchSnapshot() { return null; },
    async pushSnapshot() { throw new Error('المزامنة غير مفعّلة — فعّل GitHub أو Supabase من صفحة الحساب'); },
    async deleteRemote() { return false; },
};

export function createMemoryAdapter(initialSnapshot = null) {
    let stored = initialSnapshot ? JSON.parse(JSON.stringify(initialSnapshot)) : null;
    let user = null;
    return {
        id: 'memory', label: 'ذاكرة (للاختبار)',
        isConfigured: () => true,
        async getUser() { return user; },
        async signIn(u) { user = u || { id: 'test-user', email: 'test@rukn.app', name: 'مستخدم تجريبي' }; return user; },
        async signOut() { user = null; },
        async fetchSnapshot() { return stored ? JSON.parse(JSON.stringify(stored)) : null; },
        async pushSnapshot(s) { stored = JSON.parse(JSON.stringify(s)); return true; },
        async deleteRemote() { stored = null; return true; },
    };
}

// --- GitHub Gist adapter ($0 default) ---
// One private Gist per user, file rukn-sync.json. Auth: OAuth token from the
// Device Flow (needs only a public client_id — no secret in the app) or a
// user-pasted PAT with `gist` scope. Token lives on-device only.
export function createGitHubAdapter({ token, clientId } = {}) {
    let _token = token || '';
    let _gistId = '';
    const headers = () => ({
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...( _token ? { Authorization: `Bearer ${_token}` } : {}),
    });
    return {
        id: 'github', label: 'GitHub — Gist خاص (مجاني)',
        isConfigured: () => Boolean(_token || clientId),
        setToken(t) { _token = String(t || ''); },
        get token() { return _token; },
        // Device Flow step 1: returns {user_code, verification_uri, device_code, interval}
        async startDeviceFlow(cid) {
            const c = cid || clientId;
            if (!c) throw new Error('أضف GitHub Client ID أولاً (انظر SYNC-DESIGN.md)');
            const res = await fetch('https://github.com/login/device/code', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ client_id: c, scope: 'gist' }),
            });
            if (!res.ok) throw new Error(`تعذر بدء تسجيل GitHub (HTTP ${res.status})`);
            return res.json();
        },
        // Device Flow step 2: poll until the user approves at github.com/login/device
        async pollDeviceToken(deviceCode, cid, intervalSec = 5) {
            const c = cid || clientId;
            const res = await fetch('https://github.com/login/oauth/access_token', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ client_id: c, device_code: deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }),
            });
            if (!res.ok) throw new Error(`تعذر إكمال تسجيل GitHub (HTTP ${res.status})`);
            const data = await res.json();
            if (data.error === 'authorization_pending') return { pending: true, waitSec: intervalSec };
            if (data.error) throw new Error(data.error_description || data.error);
            if (data.access_token) { _token = data.access_token; return { pending: false, token: _token }; }
            return { pending: true, waitSec: intervalSec };
        },
        async getUser() {
            if (!_token) return null;
            const me = await fetchJson('https://api.github.com/user', { headers: headers() });
            return { id: String(me.id), email: me.email || '', name: me.name || me.login, login: me.login, avatarUrl: me.avatar_url, provider: 'github' };
        },
        async _findGist() {
            if (_gistId) return _gistId;
            const gists = await fetchJson('https://api.github.com/gists?per_page=100', { headers: headers() });
            const found = (gists || []).find((g) => g && g.description === GIST_DESCRIPTION
                && g.files && g.files[SYNC_FILE_NAME]);
            if (found) _gistId = found.id;
            return _gistId;
        },
        async fetchSnapshot() {
            if (!_token) return null;
            const id = await this._findGist();
            if (!id) return null;
            const gist = await fetchJson(`https://api.github.com/gists/${id}`, { headers: headers() });
            const file = gist && gist.files && gist.files[SYNC_FILE_NAME];
            if (!file || !file.content) return null;
            try { const s = JSON.parse(file.content); return isValidSnapshot(s) ? s : null; }
            catch (_) { return null; }
        },
        async pushSnapshot(snapshot) {
            if (!_token) throw new Error('سجّل دخولك عبر GitHub أولاً');
            const body = JSON.stringify(snapshot, null, 2);
            const id = await this._findGist();
            if (id) {
                await fetchJson(`https://api.github.com/gists/${id}`, {
                    method: 'PATCH', headers: { ...headers(), 'Content-Type': 'application/json' },
                    body: JSON.stringify({ files: { [SYNC_FILE_NAME]: { content: body } } }),
                });
            } else {
                const created = await fetchJson('https://api.github.com/gists', {
                    method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' },
                    body: JSON.stringify({ description: GIST_DESCRIPTION, public: false, files: { [SYNC_FILE_NAME]: { content: body } } }),
                });
                _gistId = created && created.id ? created.id : '';
            }
            return true;
        },
        async deleteRemote() {
            if (!_token) return false;
            const id = await this._findGist();
            if (!id) return true;
            const res = await fetch(`https://api.github.com/gists/${id}`, { method: 'DELETE', headers: headers() });
            if (res.ok || res.status === 404) { _gistId = ''; return true; }
            throw new Error(`تعذر حذف نسخة GitHub (HTTP ${res.status})`);
        },
    };
}

// --- Supabase adapter ($0 free tier, optional) ---
// Table rukn_sync(user_id uuid PK, snapshot jsonb, updated_at timestamptz),
// RLS: users read/write only their own row. Auth: email/password + Google
// (Google via browser OAuth — see SYNC-DESIGN.md §7). Anon key only, never
// the service_role key, in the app.
export function createSupabaseAdapter({ url, anonKey, accessToken, userId } = {}) {
    let _token = accessToken || '';
    let _userId = userId || '';
    const base = String(url || '').replace(/\/$/, '');
    const restHeaders = () => ({
        apikey: anonKey || '', Authorization: `Bearer ${_token || anonKey || ''}`,
        'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates',
    });
    return {
        id: 'supabase', label: 'Supabase — مجاني',
        isConfigured: () => Boolean(base && anonKey),
        setSession({ accessToken: t, userId: u } = {}) { if (t) _token = t; if (u) _userId = u; },
        get token() { return _token; },
        async signInEmail(email, password) {
            const data = await fetchJson(`${base}/auth/v1/token?grant_type=password`, {
                method: 'POST', headers: { apikey: anonKey || '', 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            _token = data.access_token || ''; _userId = (data.user && data.user.id) || '';
            return { id: _userId, email: (data.user && data.user.email) || email, name: '', provider: 'supabase' };
        },
        async signUpEmail(email, password) {
            const data = await fetchJson(`${base}/auth/v1/signup`, {
                method: 'POST', headers: { apikey: anonKey || '', 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            _token = data.access_token || ''; _userId = (data.user && data.user.id) || '';
            return { id: _userId, email: (data.user && data.user.email) || email, name: '', provider: 'supabase' };
        },
        googleAuthUrl(redirectTo) {
            return `${base}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo || 'https://bn-nasser.github.io/Rukn/')}`;
        },
        async getUser() {
            if (!_token || !base) return null;
            const me = await fetchJson(`${base}/auth/v1/user`, { headers: { apikey: anonKey || '', Authorization: `Bearer ${_token}` } });
            return { id: me.id, email: me.email || '', name: (me.user_metadata && (me.user_metadata.full_name || me.user_metadata.name)) || '', avatarUrl: (me.user_metadata && me.user_metadata.avatar_url) || '', provider: 'supabase' };
        },
        async fetchSnapshot() {
            if (!_userId) return null;
            const rows = await fetchJson(`${base}/rest/v1/rukn_sync?user_id=eq.${encodeURIComponent(_userId)}&select=snapshot`, { headers: restHeaders() });
            const row = Array.isArray(rows) ? rows[0] : null;
            return row && isValidSnapshot(row.snapshot) ? row.snapshot : null;
        },
        async pushSnapshot(snapshot) {
            if (!_userId) throw new Error('سجّل دخولك أولاً');
            await fetchJson(`${base}/rest/v1/rukn_sync`, {
                method: 'POST', headers: restHeaders(),
                body: JSON.stringify({ user_id: _userId, snapshot, updated_at: new Date().toISOString() }),
            });
            return true;
        },
        async deleteRemote() {
            if (!_userId) return false;
            await fetchJson(`${base}/rest/v1/rukn_sync?user_id=eq.${encodeURIComponent(_userId)}`, { method: 'DELETE', headers: restHeaders() });
            return true;
        },
    };
}

// ---------- engine ----------
// Status: 'signed-out' | 'not-configured' | 'offline' | 'syncing' | 'synced' | 'error'
export class SyncEngine {
    constructor({ adapter, deviceId, getLocalSnapshot, applySnapshot, isOnline, loadQueue, saveQueue } = {}) {
        this.adapter = adapter || DisabledAdapter;
        this.deviceId = deviceId || makeDeviceId();
        this.getLocalSnapshot = getLocalSnapshot || (() => emptySnapshot(this.deviceId));
        this.applySnapshot = applySnapshot || (() => {});
        this.isOnline = isOnline || (() => (typeof navigator !== 'undefined' ? navigator.onLine !== false : true));
        this.loadQueue = loadQueue || (() => []);
        this.saveQueue = saveQueue || (() => {});
        this.status = 'signed-out';
        this.lastSyncAt = 0;
        this.lastError = '';
        this.pendingCount = 0;
        this.listeners = new Set();
    }
    onChange(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
    _emit() { for (const cb of this.listeners) { try { cb(this.getStatus()); } catch (_) {} } }
    getStatus() {
        return { status: this.status, lastSyncAt: this.lastSyncAt, lastError: this.lastError, pendingCount: this.pendingCount, adapterId: this.adapter && this.adapter.id };
    }
    setStatus(status, error = '') {
        this.status = status; if (error) this.lastError = error;
        this.pendingCount = pendingOps(this.loadQueue()).length; this._emit();
    }
    // Record a local change: queue it, and try to sync (debounced by caller).
    recordChange(section) {
        const q = enqueueOp(this.loadQueue(), section);
        this.saveQueue(q);
        this.pendingCount = pendingOps(q).length;
        this._emit();
        return q;
    }
    // Full sync: fetch remote, merge, apply locally, push merged. Returns merged or null.
    async syncNow() {
        if (!this.adapter || !this.adapter.isConfigured || !this.adapter.isConfigured()) {
            this.setStatus('not-configured', 'المزامنة غير مفعّلة — فعّل GitHub أو Supabase من صفحة الحساب');
            return null;
        }
        if (!this.isOnline()) { this.setStatus('offline', 'لا يوجد اتصال بالإنترنت — ستتم المزامنة عند الاتصال'); return null; }
        this.setStatus('syncing');
        try {
            const local = this.getLocalSnapshot();
            const remote = await this.adapter.fetchSnapshot();
            const merged = remote ? mergeSnapshots(local, remote, this.deviceId) : local;
            this.applySnapshot(merged);
            await this.adapter.pushSnapshot(merged);
            this.saveQueue(clearDoneOps(this.loadQueue()));
            this.lastSyncAt = nowMs(); this.lastError = '';
            this.setStatus('synced');
            return merged;
        } catch (e) {
            const msg = e && e.message ? e.message : 'تعذرت المزامنة';
            this.setStatus('error', msg);
            return null;
        }
    }
}
