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
/* Rukn 1.1.13: hidden-item scopes (must match electron/services/hidden.service.mjs). */
export const HIDDEN_SCOPES = ['books', 'bookFolders', 'courses', 'adhkar', 'seer'];
export const MAX_HIDDEN_KEYS = 5000;
export const MAX_COURSES_WATCHED = 5000;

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
        /* Rukn 1.1.13 — optional sections (old v1 snapshots simply lack
         * them and are treated as empty, so v1 stays backward compatible):
         * hidden items (NO-DELETE RULE: hidden, never deleted) and watched
         * course episodes. Both merge by union — never subtract. */
        hidden: { updatedAt: t, scopes: { books: [], bookFolders: [], courses: [], adhkar: [], seer: [] } },
        courses: { updatedAt: t, watched: {} },
    };
}

export function emptyHiddenScopes() {
    return { books: [], bookFolders: [], courses: [], adhkar: [], seer: [] };
}

/* Normalize a hidden-scopes object from any source (bridge, snapshot,
 * localStorage): only known scopes, only string keys, capped. */
export function normalizeHiddenScopes(raw) {
    const out = emptyHiddenScopes();
    for (const scope of HIDDEN_SCOPES) {
        const arr = raw && Array.isArray(raw[scope]) ? raw[scope] : [];
        out[scope] = arr.filter((k) => typeof k === 'string' && k).slice(0, MAX_HIDDEN_KEYS);
    }
    return out;
}

/* Normalize watched-episode map { "person:course:video": ms-epoch }. */
export function normalizeWatched(raw) {
    const out = {};
    const src = raw && typeof raw === 'object' ? raw : {};
    for (const [k, v] of Object.entries(src)) {
        if (typeof k === 'string' && k && Number.isFinite(Number(v))) out[k] = Number(v);
    }
    return Object.fromEntries(Object.entries(out).slice(0, MAX_COURSES_WATCHED));
}

// Build a snapshot from local readers. Readers are injected so tests can
// pass plain objects and the UI can pass the real stores:
// { khatmah: {plan,groups,activeGroupId,updatedAt}, settings: {...},
//   settingsUpdatedAt: {key:ts},
//   bookmarkIds: [...], bookmarkIdsUpdatedAt: ms,
//   adhkar: {date, completedIds, updatedAt}, tasbih: {stats, custom, updatedAt},
//   hidden: {books, bookFolders, courses, adhkar, seer} (+hiddenUpdatedAt),
//   courses: {watched: {key: ms}} (+coursesUpdatedAt) }
//
// Rukn 1.1.13 fix (was a real bug): 1.1.4 stamped EVERY section with
// "now" at build time, so the local side always looked newest and a
// genuinely newer remote khatmah plan / bookmark list could be clobbered
// by stale local data. Now a section keeps the timestamp its store
// recorded when it last changed; "now" is only the fallback when the
// store has no timestamp at all.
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
    const byKey = { ...(local && local.settingsUpdatedAt) || {} };
    s.settings = {
        updatedAt: Math.max(0, ...Object.values(byKey).map((v) => Number(v) || 0)) || ts,
        values,
        updatedAtByKey: byKey,
    };
    s.bookmarks = {
        updatedAt: Number(local && local.bookmarkIdsUpdatedAt) || ts,
        ids: [...new Set((local && local.bookmarkIds) || [])].slice(0, 1000),
    };
    const a = (local && local.adhkar) || {};
    s.adhkar = {
        updatedAt: Number(a.updatedAt) || ts,
        date: typeof a.date === 'string' ? a.date : '',
        completedIds: [...new Set(a.completedIds || [])],
    };
    const tb = (local && local.tasbih) || {};
    s.tasbih = {
        updatedAt: Number(tb.updatedAt) || ts,
        stats: tb.stats && typeof tb.stats === 'object' ? { ...tb.stats } : null,
        custom: Array.isArray(tb.custom) ? tb.custom.map((c) => ({ ...c })) : [],
    };
    s.hidden = {
        updatedAt: Number(local && local.hiddenUpdatedAt) || ts,
        scopes: normalizeHiddenScopes((local && local.hidden) || {}),
    };
    const c = (local && local.courses) || {};
    s.courses = {
        updatedAt: Number(c.updatedAt) || ts,
        watched: normalizeWatched(c.watched || {}),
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

    // Hidden items (1.1.13): union per scope, never subtract. Hiding a book
    // on one device hides it everywhere; unhiding does NOT propagate in v1
    // (no tombstones — same documented limit as bookmarks). The item itself
    // is never deleted anywhere: it stays on disk and in the «مخفية» view.
    const lh = (L.hidden && L.hidden.scopes) || {};
    const rh = (R.hidden && R.hidden.scopes) || {};
    const scopes = {};
    for (const scope of HIDDEN_SCOPES) {
        scopes[scope] = unionIds(lh[scope], rh[scope]);
    }
    out.hidden = {
        updatedAt: Math.max((L.hidden && L.hidden.updatedAt) || 0, (R.hidden && R.hidden.updatedAt) || 0),
        scopes,
    };

    // Watched course episodes (1.1.13): per-episode latest timestamp wins.
    // Watching on either device marks it watched everywhere. Unwatching
    // does NOT propagate in v1 (no tombstones — same limit as bookmarks).
    const lw = (L.courses && L.courses.watched) || {};
    const rw = (R.courses && R.courses.watched) || {};
    const watched = {};
    for (const key of new Set([...Object.keys(lw), ...Object.keys(rw)])) {
        watched[key] = Math.max(Number(lw[key]) || 0, Number(rw[key]) || 0);
    }
    out.courses = {
        updatedAt: Math.max((L.courses && L.courses.updatedAt) || 0, (R.courses && R.courses.updatedAt) || 0),
        watched: normalizeWatched(watched),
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
        hidden: JSON.stringify((A.hidden && A.hidden.scopes) || {}) !== JSON.stringify((B.hidden && B.hidden.scopes) || {}),
        courses: JSON.stringify((A.courses && A.courses.watched) || {}) !== JSON.stringify((B.courses && B.courses.watched) || {}),
    };
}

// ---------- offline queue ----------
export function enqueueOp(queue, section, ts = nowMs()) {
    const q = Array.isArray(queue) ? [...queue] : [];
    q.push({ id: makeOpId(), section: String(section || 'khatmah'), ts, status: 'pending', attempts: 0 });
    // Rukn 1.1.13 fix (was a real bug): 1.1.4 claimed "pending ops are
    // never dropped silently" and then did `q.slice(-MAX_QUEUE_OPS)` when
    // the queue held more than 500 pending ops — silently dropping the
    // OLDEST pending changes. A long queue is now kept whole (each op is
    // tiny; the snapshot push subsumes them all) and the UI warns instead
    // via isQueueOverCap(). Data loss is worse than a long queue.
    return q;
}
/* True when the pending queue passed the soft cap — the UI should warn
 * ("many changes waiting — sync now") instead of dropping anything. */
export function isQueueOverCap(queue) {
    return pendingOps(queue).length > MAX_QUEUE_OPS;
}
export function pendingOps(queue) {
    return (Array.isArray(queue) ? queue : []).filter((o) => o && o.status === 'pending');
}
export function markOpAttempted(queue, id, ok) {
    // Failed ops stay pending (attempts + 1) for the next retry; done ops
    // are dropped — their data is already in the pushed snapshot.
    // Rukn 1.1.13: simplified — 1.1.4's filter expression was convoluted
    // (`status === 'done' && false`) but equivalent; same behaviour, readable.
    return (Array.isArray(queue) ? queue : []).map((o) => {
        if (!o || o.id !== id) return o;
        return ok ? { ...o, status: 'done' } : { ...o, status: 'pending', attempts: (o.attempts || 0) + 1 };
    }).filter((o) => o && o.status === 'pending');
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
            // Rukn 1.1.13 fix (was a real bug): GitHub answers `slow_down`
            // when the app polls too fast — 1.1.4 threw it as a failure and
            // killed the sign-in. It only means "wait longer, then poll again".
            if (data.error === 'slow_down') return { pending: true, waitSec: (intervalSec || 5) + 5 };
            if (data.error === 'expired_token') throw new Error('انتهت مهلة رمز GitHub — أعد المحاولة برمز جديد');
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
            // Rukn 1.1.13 fix (was a real bug): _gistId was cached forever.
            // If the user deleted the Gist on github.com, every later sync
            // failed with 404 and never recovered. A 404 now forgets the
            // cached id and reports "no remote snapshot" — the next push
            // creates a fresh private Gist instead of failing forever.
            const id = await this._findGist();
            if (!id) return null;
            let gist;
            try {
                gist = await fetchJson(`https://api.github.com/gists/${id}`, { headers: headers() });
            } catch (e) {
                if (e && e.status === 404) { _gistId = ''; return null; }
                throw e;
            }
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
                try {
                    await fetchJson(`https://api.github.com/gists/${id}`, {
                        method: 'PATCH', headers: { ...headers(), 'Content-Type': 'application/json' },
                        body: JSON.stringify({ files: { [SYNC_FILE_NAME]: { content: body } } }),
                    });
                } catch (e) {
                    if (e && e.status === 404) {
                        // Gist was deleted remotely — forget it and create a fresh one.
                        _gistId = '';
                        const created = await fetchJson('https://api.github.com/gists', {
                            method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' },
                            body: JSON.stringify({ description: GIST_DESCRIPTION, public: false, files: { [SYNC_FILE_NAME]: { content: body } } }),
                        });
                        _gistId = created && created.id ? created.id : '';
                    } else { throw e; }
                }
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
    constructor({ adapter, adapterFactory, deviceId, getLocalSnapshot, applySnapshot, isOnline, loadQueue, saveQueue } = {}) {
        this.adapter = adapter || DisabledAdapter;
        // Optional () => adapter: re-resolved before every sync so a fresh
        // token / provider switch (Account page) is picked up without
        // rebuilding the engine. The manager passes one; direct users need not.
        this.adapterFactory = typeof adapterFactory === 'function' ? adapterFactory : null;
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
        // Rukn 1.1.13 — live sync: per-section local-change timestamps since
        // the last successful sync (for conflict detection) and the last
        // detected conflict (surfaced, never a silent overwrite).
        this.localChangedAt = {};
        this.lastConflict = null;
        this._syncPromise = null;
        /* Rukn 1.1.13: true when the last sync failed with 401 (token
         * expired/revoked). The UI shows "سجّل دخولك مرة أخرى" — the app
         * NEVER signs the user out silently and NEVER touches local data. */
        this.needsReauth = false;
        this.listeners = new Set();
    }
    onChange(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
    _emit() { for (const cb of this.listeners) { try { cb(this.getStatus()); } catch (_) {} } }
    getStatus() {
        return { status: this.status, lastSyncAt: this.lastSyncAt, lastError: this.lastError, pendingCount: this.pendingCount, adapterId: this.adapter && this.adapter.id, lastConflict: this.lastConflict, needsReauth: this.needsReauth };
    }
    setStatus(status, error = '') {
        this.status = status; if (error) this.lastError = error;
        this.pendingCount = pendingOps(this.loadQueue()).length; this._emit();
    }
    // Record a local change: queue it, stamp the section, and try to sync (debounced by caller).
    recordChange(section, ts = nowMs()) {
        const q = enqueueOp(this.loadQueue(), section);
        this.saveQueue(q);
        if (section) this.localChangedAt[String(section)] = ts;
        this.pendingCount = pendingOps(q).length;
        this._emit();
        return q;
    }
    // Full sync: fetch remote, merge, apply locally, push merged. Returns merged or null.
    // Concurrent callers share the single in-flight sync (no double push):
    // syncNow() returns the very same promise while one is running.
    syncNow() {
        if (this._syncPromise) return this._syncPromise;
        if (this.adapterFactory) {
            try { const a = this.adapterFactory(); if (a) this.adapter = a; } catch (_) {}
        }
        if (!this.adapter || !this.adapter.isConfigured || !this.adapter.isConfigured()) {
            this.setStatus('not-configured', 'المزامنة غير مفعّلة — فعّل GitHub أو Supabase من صفحة الحساب');
            return null;
        }
        if (!this.isOnline()) { this.setStatus('offline', 'لا يوجد اتصال بالإنترنت — ستتم المزامنة عند الاتصال'); return null; }
        // Rukn 1.1.13 fix (was a real bug): a successful sync used to call
        // clearDoneOps(), which only drops ops already marked 'done' — so
        // pending ops stayed pending FOREVER and the "pending" badge never
        // cleared. A full-snapshot push subsumes every queued op, so on
        // success we drop exactly the ops that existed when the sync
        // started; ops recorded DURING the sync (a change made mid-sync)
        // stay queued for the next sync. Local data is never at risk: the
        // queue is only a "what changed" list — the snapshot holds the data.
        const queueAtStart = this.loadQueue();
        const idsAtStart = new Set((Array.isArray(queueAtStart) ? queueAtStart : []).map((o) => o && o.id).filter(Boolean));
        this.setStatus('syncing');
        this._syncPromise = this._runSync();
        this._syncPromise.then(
            () => { this._syncPromise = null; },
            () => { this._syncPromise = null; },
        );
        return this._syncPromise;
    }
    async _runSync() {
        // Ops queued while this sync is in flight stay queued for the next
        // sync — only the ops that existed when it started are drained.
        const queueBefore = this.loadQueue();
        const idsBefore = new Set((Array.isArray(queueBefore) ? queueBefore : [])
            .map((o) => o && o.id).filter(Boolean));
        try {
            const local = await this.getLocalSnapshot();
            const remote = await this.adapter.fetchSnapshot();
            // Conflict notice BEFORE the merge: the merge itself still uses
            // the 1.1.4 last-write-wins / union rules — nothing is silently
            // overwritten, and the user is told which sections both sides edited.
            this.lastConflict = detectConflicts(this.localChangedAt, remote, this.lastSyncAt, this.deviceId);
            const merged = remote ? mergeSnapshots(local, remote, this.deviceId) : local;
            await this.applySnapshot(merged);
            await this.adapter.pushSnapshot(merged);
            // The merged snapshot now contains every queued change, so the
            // ops from before this sync are done (1.1.4 never marked them
            // done, so the pending count could never return to 0).
            this.saveQueue(this.loadQueue().filter((o) => !o || !idsBefore.has(o.id)));
            this.localChangedAt = {};
            this.lastSyncAt = nowMs(); this.lastError = ''; this.needsReauth = false;
            this.setStatus('synced');
            return merged;
        } catch (e) {
            const msg = e && e.message ? e.message : 'تعذرت المزامنة';
            // 401 = token expired or revoked: ask for a fresh sign-in.
            // Never sign out silently, never drop the queue, never touch
            // local data — the user's khatmah stays exactly where it is.
            if (e && e.status === 401) {
                this.needsReauth = true;
                this.setStatus('error', 'انتهت الجلسة — سجّل دخولك مرة أخرى (بياناتك المحلية باقية)');
            } else {
                this.setStatus('error', msg);
            }
            return null;
        }
    }
}

// ---------- live sync (Rukn 1.1.13) ----------
// Auto-sync after local changes (debounced), periodic background sync,
// sync on start / on window focus after being away / on reconnect, and a
// visible status (last sync, pending changes, error + retry, conflicts).
// The merge rules stay exactly the 1.1.4 ones (last-write-wins per
// section/field, union — never delete silently). A conflict is NOT a
// block: it is surfaced so the user knows both sides edited the same
// section since the last sync; the merge still applies last-write-wins.
export const LIVE_SYNC_DEBOUNCE_MS = 20000; // 20s after the last change
export const LIVE_SYNC_INTERVAL_MS = 15 * 60 * 1000; // every 15 min
export const LIVE_SYNC_FOCUS_AWAY_MS = 5 * 60 * 1000; // refocus after 5 min away
export const LIVE_SYNC_MIN_DEBOUNCE_MS = 5000;
export const LIVE_SYNC_MIN_INTERVAL_MS = 60 * 1000;
export const DATA_CHANGED_EVENT = 'rukn:data-changed';
export const CONFLICT_SECTIONS = ['khatmah', 'settings', 'bookmarks', 'adhkar', 'tasbih'];
export const CONFLICT_SECTION_LABELS = {
    khatmah: 'الختمة', settings: 'الإعدادات', bookmarks: 'العلامات المرجعية',
    adhkar: 'الأذكار', tasbih: 'التسبيح',
};

// Sections edited on BOTH sides since the last successful sync.
// localChangedAt: {section: ms} from the engine (recordChange stamps it).
// Returns { sections: [...], at } or null. Pure; never mutates inputs.
export function detectConflicts(localChangedAt, remote, lastSyncAt, deviceId = '') {
    if (!isValidSnapshot(remote)) return null;
    if (!lastSyncAt) return null; // first sync: nothing to conflict with yet
    const sections = [];
    for (const section of CONFLICT_SECTIONS) {
        const localTs = Number((localChangedAt && localChangedAt[section]) || 0);
        if (localTs <= lastSyncAt) continue; // this side did not change it
        const remoteSection = remote[section];
        const remoteTs = Number((remoteSection && remoteSection.updatedAt) || 0);
        if (remoteTs <= lastSyncAt) continue; // the other side did not change it
        // The remote copy is our own last push — not a conflict.
        if (remote.updatedByDevice && deviceId && remote.updatedByDevice === deviceId) continue;
        sections.push(section);
    }
    if (!sections.length) return null;
    return { sections, at: nowMs() };
}

// Broadcast a local data change without importing the manager:
// any page / data-write path can call dispatchDataChanged('khatmah') and a
// started LiveSyncManager picks it up (debounced). The direct call is
// notifyDataChanged(section) — same effect when a manager already exists.
export function dispatchDataChanged(section) {
    try {
        if (typeof window !== 'undefined' && window && typeof window.dispatchEvent === 'function'
            && typeof CustomEvent !== 'undefined') {
            window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: { section: String(section || 'khatmah') } }));
            return true;
        }
    } catch (_) {}
    return false;
}

function defaultTimers() {
    return {
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (id) => clearTimeout(id),
        setInterval: (fn, ms) => setInterval(fn, ms),
        clearInterval: (id) => clearInterval(id),
    };
}
function defaultEvents() {
    const hasWindow = typeof window !== 'undefined' && window && window.addEventListener;
    const hasDocument = typeof document !== 'undefined' && document && document.addEventListener;
    return {
        on: (ev, fn) => {
            try {
                if (ev === 'visibilitychange' && hasDocument) document.addEventListener(ev, fn);
                else if (hasWindow) window.addEventListener(ev, fn);
            } catch (_) {}
        },
        off: (ev, fn) => {
            try {
                if (ev === 'visibilitychange' && hasDocument) document.removeEventListener(ev, fn);
                else if (hasWindow) window.removeEventListener(ev, fn);
            } catch (_) {}
        },
    };
}

// LiveSyncManager: owns a SyncEngine and adds the "live" behaviour around it.
// Pure-JS core (timers / window events / clock are injectable) so it is
// unit-testable in plain Node. The app creates ONE manager (see the
// module singleton below); the tray/background agent calls syncNow().
export class LiveSyncManager {
    constructor({ engine, debounceMs, intervalMs, focusAwayMs, enabled, timers, events, now, isHidden } = {}) {
        if (!engine) throw new Error('LiveSyncManager يحتاج محرك مزامنة (SyncEngine)');
        this.engine = engine;
        this.debounceMs = Math.max(LIVE_SYNC_MIN_DEBOUNCE_MS, Number(debounceMs) || LIVE_SYNC_DEBOUNCE_MS);
        this.intervalMs = Math.max(LIVE_SYNC_MIN_INTERVAL_MS, Number(intervalMs) || LIVE_SYNC_INTERVAL_MS);
        this.focusAwayMs = Math.max(60 * 1000, Number(focusAwayMs) || LIVE_SYNC_FOCUS_AWAY_MS);
        this.enabled = enabled !== false;
        this._now = typeof now === 'function' ? now : nowMs;
        this._timers = timers || defaultTimers();
        this._events = events || defaultEvents();
        this._isHidden = typeof isHidden === 'function'
            ? isHidden
            : () => (typeof document !== 'undefined' && document.hidden === true);
        this._started = false;
        this._debounceTimer = null;
        this._intervalTimer = null;
        this._nextSyncAt = 0;
        this._lastAwayAt = this._now();
        this._listeners = new Set();
        this._unsubscribeEngine = this.engine.onChange(() => this._emit());
        this._onFocus = () => this._handleFocus();
        this._onBlur = () => { this._lastAwayAt = this._now(); };
        this._onOnline = () => { if (this._started && this.enabled) void this.syncNow(); };
        this._onVisibility = () => { if (this._isHidden()) this._onBlur(); else this._onFocus(); };
        this._onDataChanged = (e) => {
            const section = e && e.detail && typeof e.detail.section === 'string' ? e.detail.section : '';
            if (section) this.notifyChange(section);
        };
    }
    onChange(cb) { this._listeners.add(cb); return () => this._listeners.delete(cb); }
    _emit() { const s = this.getStatus(); for (const cb of this._listeners) { try { cb(s); } catch (_) {} } }
    getStatus() {
        const s = this.engine.getStatus();
        return {
            ...s,
            liveEnabled: this.enabled, liveStarted: this._started,
            debounceMs: this.debounceMs, intervalMs: this.intervalMs,
            nextSyncAt: this._nextSyncAt || 0,
            autoSyncPending: this._debounceTimer !== null,
        };
    }
    // The central change hook: call after ANY local user-data change
    // (settings, khatmah, adhkar, books/courses progress, reader position).
    // Always records the change locally first (offline-safe); schedules a
    // debounced sync only when live sync is on and a backend is configured.
    // Returns true when a sync was scheduled.
    notifyChange(section) {
        this.engine.recordChange(section);
        if (!this.enabled || !this._started) return false;
        if (!this.engine.adapter || !this.engine.adapter.isConfigured || !this.engine.adapter.isConfigured()) return false;
        this._scheduleDebounced();
        this._emit();
        return true;
    }
    // Explicit sync — the entry point for the UI ("زامن الآن"), the retry
    // button, and the tray/background mode (window closed). Works even
    // when automatic sync is toggled off: an explicit call is explicit.
    syncNow() { return this.engine.syncNow(); }
    start() {
        if (this._started) return this;
        this._started = true;
        this._lastAwayAt = this._now();
        this._events.on('focus', this._onFocus);
        this._events.on('blur', this._onBlur);
        this._events.on('visibilitychange', this._onVisibility);
        this._events.on('online', this._onOnline);
        this._events.on(DATA_CHANGED_EVENT, this._onDataChanged);
        if (this.enabled) {
            this._startPeriodic();
            void this.syncNow(); // sync on app start
        }
        this._emit();
        return this;
    }
    stop() {
        this._started = false;
        this._clearDebounce();
        this._stopPeriodic();
        this._events.off('focus', this._onFocus);
        this._events.off('blur', this._onBlur);
        this._events.off('visibilitychange', this._onVisibility);
        this._events.off('online', this._onOnline);
        this._events.off(DATA_CHANGED_EVENT, this._onDataChanged);
        this._emit();
        return this;
    }
    setEnabled(enabled) {
        const next = Boolean(enabled);
        if (next === this.enabled) return this;
        this.enabled = next;
        if (!next) { this._clearDebounce(); this._stopPeriodic(); }
        else if (this._started) { this._startPeriodic(); void this.syncNow(); }
        this._emit();
        return this;
    }
    dispose() {
        this.stop();
        if (this._unsubscribeEngine) {
            try { this._unsubscribeEngine(); } catch (_) {}
            this._unsubscribeEngine = null;
        }
        return this;
    }
    _handleFocus() {
        if (!this._started || !this.enabled) return;
        const now = this._now();
        const awayFor = now - this._lastAwayAt;
        this._lastAwayAt = now;
        if (awayFor >= this.focusAwayMs) void this.syncNow();
    }
    _scheduleDebounced() {
        this._clearDebounce();
        this._debounceTimer = this._timers.setTimeout(() => {
            this._debounceTimer = null;
            this._emit();
            void this.syncNow();
        }, this.debounceMs);
    }
    _clearDebounce() {
        if (this._debounceTimer !== null) {
            try { this._timers.clearTimeout(this._debounceTimer); } catch (_) {}
            this._debounceTimer = null;
        }
    }
    _startPeriodic() {
        this._stopPeriodic();
        this._intervalTimer = this._timers.setInterval(() => {
            this._nextSyncAt = this._now() + this.intervalMs;
            void this.syncNow();
        }, this.intervalMs);
        this._nextSyncAt = this._now() + this.intervalMs;
    }
    _stopPeriodic() {
        if (this._intervalTimer !== null) {
            try { this._timers.clearInterval(this._intervalTimer); } catch (_) {}
            this._intervalTimer = null;
        }
        this._nextSyncAt = 0;
    }
}

// ---------- app-wide singleton ----------
// One manager for the whole app session. The Account page starts it when
// the user is signed in; App.jsx can start it on launch (one line — see
// SYNC-DESIGN.md §6) so live sync runs without visiting the Account page.
// The tray/background agent (window closed) calls the exported syncNow().
let _liveSync = null;
export function createLiveSyncManager(options) { return new LiveSyncManager(options); }
export function startLiveSync(options = {}) {
    if (_liveSync && options.replace) { _liveSync.dispose(); _liveSync = null; }
    if (!_liveSync) _liveSync = new LiveSyncManager(options);
    _liveSync.start();
    return _liveSync;
}
export function getLiveSync() { return _liveSync; }
export function stopLiveSync() { if (_liveSync) _liveSync.stop(); return _liveSync; }
export function disposeLiveSync() {
    if (_liveSync) { _liveSync.dispose(); _liveSync = null; }
    return null;
}
// Central change hook for data-write paths (see LiveSyncManager.notifyChange).
// Returns true when a debounced sync was scheduled.
export function notifyDataChanged(section) {
    if (_liveSync) return _liveSync.notifyChange(section);
    return dispatchDataChanged(section); // no manager yet — broadcast for listeners
}
// Background/tray entry point: sync now even when the window is closed.
// Returns the merged snapshot, or null when not configured / offline / failed.
export async function syncNow() {
    return _liveSync ? _liveSync.syncNow() : null;
}
