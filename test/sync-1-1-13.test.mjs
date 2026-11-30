// Rukn 1.1.13 — live sync tests: debounced auto-sync, periodic background
// sync, sync on start / focus / reconnect, visible sync status, conflict
// surfacing, queue persistence, and the app-wide syncNow() entry point.
// Pure logic in renderer/src/lib/sync.js + renderer/src/lib/account.js;
// no network, no Electron, no real timers (fake clock + fake events).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    SNAPSHOT_VERSION, emptySnapshot, createMemoryAdapter, SyncEngine,
    LiveSyncManager, detectConflicts, startLiveSync, getLiveSync,
    stopLiveSync, disposeLiveSync, notifyDataChanged, syncNow,
    DATA_CHANGED_EVENT, LIVE_SYNC_DEBOUNCE_MS, LIVE_SYNC_INTERVAL_MS,
    CONFLICT_SECTION_LABELS, buildSnapshot, isValidSnapshot,
    mergeSnapshots, diffSnapshots, enqueueOp, pendingOps, markOpAttempted,
    isQueueOverCap, createGitHubAdapter, normalizeHiddenScopes, normalizeWatched,
} from '../renderer/src/lib/sync.js';
import {
    loadLiveSyncPrefs, saveLiveSyncPrefs, loadSyncQueue, saveSyncQueue,
    loadLastConflict, saveLastConflict, queueSyncOp, pendingSyncCount,
    loadSyncStatus, saveSyncStatus, validateClientId,
} from '../renderer/src/lib/account.js';
import { saveState, loadState, loadKhatmahUpdatedAt } from '../renderer/src/lib/khatmah.js';
import {
    loadAdhkarDone, markAdhkarDone, applyAdhkarDone, ADHKAR_DONE_KEY,
} from '../renderer/src/lib/adhkar-done.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// Minimal localStorage for account.js (Node has none; account.js guards
// for its absence, so this shim only makes persistence testable).
const _store = new Map();
globalThis.localStorage = {
    getItem: (k) => (_store.has(k) ? _store.get(k) : null),
    setItem: (k, v) => _store.set(k, String(v)),
    removeItem: (k) => _store.delete(k),
};

const T0 = 1730000000000;
const tick = () => new Promise((r) => setImmediate(r));
const flush = async (n = 4) => { for (let i = 0; i < n; i++) await tick(); };

function snap(over = {}) {
    const s = emptySnapshot('dev-a');
    s.updatedAt = T0; s.khatmah.updatedAt = T0; s.settings.updatedAt = T0;
    s.bookmarks.updatedAt = T0; s.adhkar.updatedAt = T0; s.tasbih.updatedAt = T0;
    return { ...s, ...over };
}

// ---------- fake clock + fake window events ----------
function makeFakeTimers() {
    let now = 1_000_000;
    const timers = new Map();
    let id = 0;
    return {
        now: () => now,
        setTimeout: (fn, ms) => { const i = ++id; timers.set(i, { fn, at: now + ms, interval: false }); return i; },
        clearTimeout: (i) => timers.delete(i),
        setInterval: (fn, ms) => { const i = ++id; timers.set(i, { fn, at: now + ms, interval: true, ms }); return i; },
        clearInterval: (i) => timers.delete(i),
        timeouts: () => [...timers.values()].filter((t) => !t.interval).length,
        intervals: () => [...timers.values()].filter((t) => t.interval).length,
        pending: () => timers.size,
        advance: (ms) => {
            now += ms;
            let guard = 0;
            let fired = true;
            while (fired && guard++ < 10000) {
                fired = false;
                const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at);
                for (const [i, t] of due) {
                    if (!timers.has(i)) continue;
                    if (t.interval) t.at += t.ms; else timers.delete(i);
                    t.fn(); fired = true;
                }
            }
        },
    };
}
function makeFakeEvents() {
    const map = new Map();
    return {
        on: (ev, fn) => { if (!map.has(ev)) map.set(ev, new Set()); map.get(ev).add(fn); },
        off: (ev, fn) => { if (map.has(ev)) map.get(ev).delete(fn); },
        emit: (ev, arg) => { for (const fn of [...(map.get(ev) || [])]) fn(arg); },
        count: (ev) => (map.get(ev) || new Set()).size,
    };
}

function makeEngine({ adapter, localSnap, onApply, queue } = {}) {
    let q = queue || [];
    const engine = new SyncEngine({
        adapter: adapter || createMemoryAdapter(),
        deviceId: 'dev-a',
        getLocalSnapshot: () => localSnap || emptySnapshot('dev-a'),
        applySnapshot: (m) => { if (onApply) onApply(m); },
        isOnline: () => true,
        loadQueue: () => q,
        saveQueue: (next) => { q = next; },
    });
    return { engine, getQueue: () => q };
}
function makeManager(engine, opts = {}) {
    const timers = makeFakeTimers();
    const events = makeFakeEvents();
    const manager = new LiveSyncManager({
        engine, timers, events, now: () => timers.now(),
        debounceMs: 5000, intervalMs: 60 * 60 * 1000, focusAwayMs: 5 * 60 * 1000,
        ...opts,
    });
    return { manager, timers, events };
}
// Counting wrapper so tests can see exactly how many syncs ran.
function countingAdapter(inner) {
    let fetches = 0; let pushes = 0;
    return {
        adapter: {
            ...inner,
            async fetchSnapshot(...a) { fetches++; return inner.fetchSnapshot(...a); },
            async pushSnapshot(...a) { pushes++; return inner.pushSnapshot(...a); },
        },
        get fetches() { return fetches; },
        get pushes() { return pushes; },
    };
}

// ---------- conflict detection (pure) ----------
test('1.1.13 conflicts: both sides changed the same section since last sync', () => {
    const remote = snap();
    remote.updatedByDevice = 'dev-b';
    remote.khatmah.updatedAt = T0 + 5000;
    const c = detectConflicts({ khatmah: T0 + 3000 }, remote, T0, 'dev-a');
    assert.deepEqual(c.sections, ['khatmah']);
    assert.equal(typeof c.at, 'number');
});

test('1.1.13 conflicts: only one side changed -> no conflict', () => {
    const remote = snap(); remote.updatedByDevice = 'dev-b';
    remote.khatmah.updatedAt = T0 + 5000;
    assert.equal(detectConflicts({}, remote, T0, 'dev-a'), null); // only remote changed
    const stale = snap(); stale.updatedByDevice = 'dev-b'; stale.khatmah.updatedAt = T0;
    assert.equal(detectConflicts({ khatmah: T0 + 3000 }, stale, T0, 'dev-a'), null); // only local changed
});

test('1.1.13 conflicts: remote is our own last push, or first sync -> no conflict', () => {
    const remote = snap(); remote.updatedByDevice = 'dev-a'; // we pushed last
    remote.khatmah.updatedAt = T0 + 5000;
    assert.equal(detectConflicts({ khatmah: T0 + 3000 }, remote, T0, 'dev-a'), null);
    const other = snap(); other.updatedByDevice = 'dev-b'; other.khatmah.updatedAt = T0 + 5000;
    assert.equal(detectConflicts({ khatmah: T0 + 3000 }, other, 0, 'dev-a'), null); // never synced before
    assert.equal(detectConflicts({ khatmah: T0 + 3000 }, null, T0, 'dev-a'), null); // no remote
});

test('1.1.13 conflicts: several sections at once, labels exist in Arabic', () => {
    const remote = snap(); remote.updatedByDevice = 'dev-b';
    remote.khatmah.updatedAt = T0 + 5000; remote.settings.updatedAt = T0 + 6000;
    const c = detectConflicts({ khatmah: T0 + 1, settings: T0 + 2 }, remote, T0, 'dev-a');
    assert.deepEqual(c.sections, ['khatmah', 'settings']);
    assert.equal(CONFLICT_SECTION_LABELS.khatmah, 'الختمة');
    assert.equal(CONFLICT_SECTION_LABELS.settings, 'الإعدادات');
    assert.equal(CONFLICT_SECTION_LABELS.bookmarks, 'العلامات المرجعية');
});

// ---------- engine: conflict surfacing + change stamps ----------
test('1.1.13 engine: syncNow surfaces a both-sides conflict and still merges last-write-wins', async () => {
    const remoteSnap = snap();
    remoteSnap.updatedByDevice = 'dev-b';
    remoteSnap.khatmah = { ...remoteSnap.khatmah, plan: { id: 'k1', currentPage: 200 }, updatedAt: T0 + 5000 };
    const adapter = createMemoryAdapter(remoteSnap);
    const localSnap = snap();
    localSnap.khatmah = { ...localSnap.khatmah, plan: { id: 'k1', currentPage: 100 }, updatedAt: T0 + 1000 };
    const { engine } = makeEngine({ adapter, localSnap });
    engine.lastSyncAt = T0;
    engine.recordChange('khatmah', T0 + 3000);
    const merged = await engine.syncNow();
    assert.equal(merged.khatmah.plan.currentPage, 200); // remote newer still wins
    assert.deepEqual(engine.getStatus().lastConflict.sections, ['khatmah']);
    assert.deepEqual(engine.localChangedAt, {}); // stamps cleared after a good sync
    assert.ok(engine.getStatus().lastSyncAt > T0);
});

test('1.1.13 engine: concurrent syncNow calls share one in-flight sync', async () => {
    const inner = createMemoryAdapter();
    const counted = countingAdapter(inner);
    const { engine } = makeEngine({ adapter: counted.adapter });
    const p1 = engine.syncNow();
    const p2 = engine.syncNow();
    assert.equal(p1, p2, 'second caller must get the same promise');
    await p1; await p2;
    assert.equal(counted.fetches, 1);
    assert.equal(counted.pushes, 1);
});

test('1.1.13 engine: failed sync keeps the error + queue, retry succeeds', async () => {
    const inner = createMemoryAdapter();
    let fail = true;
    const flaky = {
        ...inner,
        async fetchSnapshot(...a) { if (fail) throw new Error('انقطع الاتصال'); return inner.fetchSnapshot(...a); },
    };
    let applied = null;
    const { engine, getQueue } = makeEngine({ adapter: flaky, onApply: (m) => { applied = m; } });
    engine.recordChange('settings');
    assert.equal(getQueue().length, 1);
    assert.equal(await engine.syncNow(), null);
    assert.equal(engine.getStatus().status, 'error');
    assert.match(engine.getStatus().lastError, /انقطع/);
    assert.equal(getQueue().length, 1, 'failed sync must not drop the queued change');
    fail = false;
    const merged = await engine.syncNow();
    assert.ok(merged);
    assert.equal(engine.getStatus().status, 'synced');
    assert.ok(applied);
    assert.equal(getQueue().length, 0, 'successful sync clears the queue');
});

// ---------- manager: debounced auto-sync ----------
test('1.1.13 live: notifyChange debounces — no sync before the delay, one sync after', async () => {
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const { manager, timers } = makeManager(engine);
    manager.start();
    await flush();
    assert.equal(counted.fetches, 1, 'sync on start');
    assert.equal(manager.notifyChange('khatmah'), true);
    assert.equal(timers.timeouts(), 1, 'one debounce timer scheduled');
    timers.advance(4999); await flush();
    assert.equal(counted.fetches, 1, 'no sync before the debounce delay');
    assert.equal(manager.getStatus().autoSyncPending, true);
    timers.advance(1); await flush();
    assert.equal(counted.fetches, 2, 'exactly one sync after the delay');
    assert.equal(manager.getStatus().autoSyncPending, false);
    assert.equal(manager.getStatus().pendingCount, 0);
});

test('1.1.13 live: rapid changes coalesce into a single sync', async () => {
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const { manager, timers } = makeManager(engine);
    manager.start(); await flush();
    manager.notifyChange('settings');
    timers.advance(2000);
    manager.notifyChange('khatmah'); // resets the debounce clock
    timers.advance(2000);
    manager.notifyChange('adhkar'); // resets again
    timers.advance(4999); await flush();
    assert.equal(counted.fetches, 1, 'still waiting — the last change was <5s ago');
    timers.advance(1); await flush();
    assert.equal(counted.fetches, 2, 'one sync for all three rapid changes');
    assert.equal(engine.getStatus().pendingCount, 0);
});

test('1.1.13 live: no backend configured -> change is queued, no sync scheduled', async () => {
    const { engine } = makeEngine({ adapter: { id: 'disabled', isConfigured: () => false } });
    const { manager, timers } = makeManager(engine);
    manager.start(); await flush();
    assert.equal(manager.getStatus().status, 'not-configured');
    assert.equal(manager.notifyChange('khatmah'), false);
    assert.equal(timers.timeouts(), 0, 'no debounce timer without a backend');
    assert.equal(engine.getStatus().pendingCount, 1, 'but the change is still queued locally');
});

// ---------- manager: periodic / start / focus / online / events ----------
test('1.1.13 live: periodic sync every interval while running; stop clears it', async () => {
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const { manager, timers, events } = makeManager(engine, { intervalMs: 60 * 1000 });
    manager.start(); await flush();
    assert.equal(counted.fetches, 1);
    assert.ok(manager.getStatus().nextSyncAt > timers.now(), 'next periodic sync is scheduled');
    timers.advance(59 * 1000); await flush();
    assert.equal(counted.fetches, 1);
    timers.advance(1000); await flush();
    assert.equal(counted.fetches, 2, 'one periodic sync at the interval');
    timers.advance(60 * 1000); await flush();
    assert.equal(counted.fetches, 3);
    manager.stop();
    assert.equal(timers.pending(), 0, 'stop clears all timers');
    assert.equal(events.count('focus'), 0, 'stop detaches listeners');
    assert.equal(manager.notifyChange('khatmah'), false, 'no auto-sync after stop');
});

test('1.1.13 live: focus after being away syncs; a quick refocus does not', async () => {
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const { manager, timers, events } = makeManager(engine);
    manager.start(); await flush();
    assert.equal(counted.fetches, 1);
    timers.advance(10 * 60 * 1000); // user works, then leaves
    events.emit('blur');
    timers.advance(4 * 60 * 1000); await flush();
    events.emit('focus');
    assert.equal(counted.fetches, 1, 'away < 5 min: no sync');
    events.emit('blur');
    timers.advance(6 * 60 * 1000);
    events.emit('focus'); await flush();
    assert.equal(counted.fetches, 2, 'away >= 5 min: sync on refocus');
});

test('1.1.13 live: online event syncs; rukn:data-changed event debounces', async () => {
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const { manager, timers, events } = makeManager(engine);
    manager.start(); await flush();
    events.emit('online'); await flush();
    assert.equal(counted.fetches, 2, 'reconnect triggers a sync');
    events.emit(DATA_CHANGED_EVENT, { detail: { section: 'settings' } });
    assert.equal(timers.timeouts(), 1, 'data-changed event schedules the debounce');
    events.emit(DATA_CHANGED_EVENT, {}); // no section -> ignored
    assert.equal(timers.timeouts(), 1, 'malformed event does not schedule a second timer');
    timers.advance(5000); await flush();
    assert.equal(counted.fetches, 3);
});

test('1.1.13 live: setEnabled(false) stops auto-sync but manual syncNow still works', async () => {
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const { manager, timers } = makeManager(engine);
    manager.start(); await flush();
    assert.equal(counted.fetches, 1);
    manager.setEnabled(false);
    assert.equal(timers.pending(), 0, 'disabling clears the interval + debounce');
    assert.equal(manager.notifyChange('khatmah'), false);
    await manager.syncNow(); await flush();
    assert.equal(counted.fetches, 2, 'explicit sync still works while auto-sync is off');
    manager.setEnabled(true); await flush();
    assert.equal(counted.fetches, 3, 're-enabling syncs immediately and restarts the interval');
    assert.equal(timers.intervals(), 1);
});

test('1.1.13 live: status carries everything the UI shows', async () => {
    const { engine } = makeEngine({ adapter: createMemoryAdapter() });
    const { manager } = makeManager(engine);
    const s = manager.getStatus();
    for (const key of ['status', 'lastSyncAt', 'lastError', 'pendingCount', 'lastConflict', 'liveEnabled', 'liveStarted', 'nextSyncAt', 'autoSyncPending', 'debounceMs', 'intervalMs']) {
        assert.ok(key in s, `status must carry ${key}`);
    }
    assert.equal(s.debounceMs, 5000);
    assert.equal(s.liveEnabled, true);
    assert.equal(s.liveStarted, false);
});

// ---------- singleton + background entry point ----------
test('1.1.13 singleton: start/get/notify/syncNow/dispose', async () => {
    disposeLiveSync();
    assert.equal(getLiveSync(), null);
    assert.equal(await syncNow(), null, 'no manager yet -> null, no crash');
    assert.equal(notifyDataChanged('khatmah'), false, 'no manager yet -> not scheduled');
    const counted = countingAdapter(createMemoryAdapter());
    const { engine } = makeEngine({ adapter: counted.adapter });
    const timers = makeFakeTimers(); const events = makeFakeEvents();
    const first = startLiveSync({ engine, timers, events, now: () => timers.now(), debounceMs: 5000, intervalMs: 60 * 60 * 1000 });
    assert.equal(getLiveSync(), first);
    assert.equal(startLiveSync({ engine }), first, 'second start reuses the same manager');
    await flush();
    assert.equal(counted.fetches, 1, 'sync on start');
    assert.equal(notifyDataChanged('khatmah'), true);
    timers.advance(5000); await flush();
    assert.equal(counted.fetches, 2, 'debounced auto-sync via the singleton');
    await syncNow(); await flush();
    assert.equal(counted.fetches, 3, 'module syncNow() is the background/tray entry point');
    stopLiveSync();
    assert.equal(notifyDataChanged('khatmah'), false, 'stopped manager does not auto-sync');
    disposeLiveSync();
    assert.equal(getLiveSync(), null);
    assert.equal(notifyDataChanged('khatmah'), false);
});

// ---------- account.js: prefs / queue / conflict persistence ----------
test('1.1.13 account: live-sync prefs default, round-trip, and clamp', () => {
    _store.clear();
    assert.deepEqual(loadLiveSyncPrefs(), { enabled: true, debounceMs: LIVE_SYNC_DEBOUNCE_MS, intervalMs: LIVE_SYNC_INTERVAL_MS });
    const saved = saveLiveSyncPrefs({ enabled: false, debounceMs: 30000, intervalMs: 30 * 60 * 1000 });
    assert.deepEqual(saved, { enabled: false, debounceMs: 30000, intervalMs: 1800000 });
    assert.deepEqual(loadLiveSyncPrefs(), saved);
    const clamped = saveLiveSyncPrefs({ enabled: true, debounceMs: 100, intervalMs: 1000 });
    assert.equal(clamped.debounceMs, 5000, 'debounce below 5s is clamped up');
    assert.equal(clamped.intervalMs, 60000, 'interval below 60s is clamped up');
});

test('1.1.13 account: queue and conflict survive a restart (localStorage)', () => {
    _store.clear();
    assert.deepEqual(loadSyncQueue(), []);
    assert.equal(loadLastConflict(), null);
    saveSyncQueue([{ id: 'op-1', section: 'khatmah', status: 'pending', attempts: 0 }]);
    assert.equal(loadSyncQueue().length, 1);
    assert.equal(loadSyncQueue()[0].section, 'khatmah');
    saveSyncQueue([]);
    assert.deepEqual(loadSyncQueue(), []);
    saveLastConflict({ sections: ['khatmah', 'settings'], at: T0 });
    assert.deepEqual(loadLastConflict(), { sections: ['khatmah', 'settings'], at: T0 });
    saveLastConflict(null);
    assert.equal(loadLastConflict(), null);
    saveLastConflict({ sections: [] });
    assert.equal(loadLastConflict(), null, 'an empty conflict is not stored');
});

// ---------- wiring ----------
test('1.1.13 wiring: version stays 1.1.14; Account page uses the shared manager + shows live status', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.version, '1.1.14');
    const page = read('renderer/src/pages/AccountPage.jsx');
    assert.ok(page.includes('startLiveSync'), 'Account page must start the shared LiveSyncManager');
    assert.ok(page.includes('getLiveSync'), 'Account page manual sync must go through the shared manager');
    assert.ok(page.includes('SyncEngine'), 'Account page must import SyncEngine (1.1.4 used it without importing)');
    assert.ok(page.includes("from '../lib/sync'"), 'sync imports must come from lib/sync');
    assert.ok(!page.includes('setTimeout(() => syncNow()'), 'post-sign-in sync is the manager start-sync, not a setTimeout');
    assert.ok(!page.includes('loadQueue: () => []'), 'the queue must persist now, not be a no-op');
    assert.ok(page.includes('المزامنة التلقائية'), 'Account page must show the live-sync section');
    assert.ok(page.includes('تغيير بانتظار المزامنة'), 'Account page must show the pending count');
    assert.ok(page.includes('إعادة المحاولة'), 'Account page must offer retry on error');
    assert.ok(page.includes('تعارض في المزامنة'), 'Account page must surface conflicts');
    assert.ok(page.includes('آخر مزامنة ناجحة'), 'Account page must show the last sync time');
    assert.ok(page.includes('loadLiveSyncPrefs'), 'Account page must load live-sync prefs');
    const pill = read('renderer/src/components/SyncStatus.jsx');
    assert.ok(pill.includes('pendingCount'), 'SyncStatus must accept a pending count');
    assert.ok(pill.includes('onRetry'), 'SyncStatus must accept a retry handler');
    assert.ok(pill.includes('conflict'), 'SyncStatus must accept a conflict notice');
    assert.ok(pill.includes('بانتظار المزامنة'), 'SyncStatus must render the pending count');
    assert.ok(pill.includes('إعادة المحاولة'), 'SyncStatus must render the retry button');
    const lib = read('renderer/src/lib/sync.js');
    for (const name of ['LiveSyncManager', 'detectConflicts', 'notifyDataChanged', 'dispatchDataChanged', 'DATA_CHANGED_EVENT']) {
        assert.ok(lib.includes(name), `sync.js must export ${name}`);
    }
    const dataService = read('electron/services/data.service.mjs');
    assert.ok(!dataService.includes('LiveSync') && !dataService.includes('rukn:data-changed'),
        'data.service.mjs is static datasets only — no change-hook belongs there');
    assert.equal(SNAPSHOT_VERSION, 1, 'snapshot format unchanged by live sync');
});

// ---------- 1.1.13 sync-worker fixes (merged in): hidden/watched snapshot
// sections, real per-section timestamps, queue safety, slow_down / 401 /
// stale-Gist recovery, persisted adhkar completion, Client ID validation.
function snapW(over = {}) {
    const s = emptySnapshot('dev-a');
    s.updatedAt = T0; s.khatmah.updatedAt = T0; s.settings.updatedAt = T0;
    s.bookmarks.updatedAt = T0; s.adhkar.updatedAt = T0; s.tasbih.updatedAt = T0;
    s.hidden.updatedAt = T0; s.courses.updatedAt = T0;
    return { ...s, ...over };
}

function fakeStorage(initial = {}) {
    const m = new Map(Object.entries(initial));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
        _map: m,
    };
}
function withStorage(store, fn) {
    const prev = globalThis.localStorage;
    globalThis.localStorage = store;
    try { return fn(); } finally {
        if (prev === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prev;
    }
}



// ---------- 1.1.13: hidden items sync ----------
test('1.1.13 merge: hidden items union per scope — hiding propagates, unhiding does not', () => {
    const local = snapW();
    local.hidden.scopes = { books: ['book:1'], bookFolders: [], courses: ['course:p:c1'], adhkar: [], seer: [] };
    const remote = snapW();
    remote.hidden.scopes = { books: ['book:2'], bookFolders: ['f1'], courses: [], adhkar: ['custom:9'], seer: [] };
    const m = mergeSnapshots(local, remote, 'dev-a');
    assert.deepEqual(m.hidden.scopes.books.sort(), ['book:1', 'book:2']);
    assert.deepEqual(m.hidden.scopes.courses, ['course:p:c1']);
    assert.deepEqual(m.hidden.scopes.adhkar, ['custom:9']);
    // A key hidden on one side only can never be un-hidden by a merge.
    assert.ok(m.hidden.scopes.books.includes('book:1'));
});

test('1.1.13 merge: old v1 snapshots without hidden/courses still merge (backward compatible)', () => {
    const local = snapW(); delete local.hidden; delete local.courses;
    const remote = snapW();
    remote.hidden.scopes.books = ['book:7'];
    const m = mergeSnapshots(local, remote, 'dev-a');
    assert.equal(m.version, SNAPSHOT_VERSION);
    assert.deepEqual(m.hidden.scopes.books, ['book:7']);
    assert.ok(isValidSnapshot(m));
});

// ---------- 1.1.13: watched course episodes sync ----------
test('1.1.13 merge: watched episodes — latest timestamp per episode wins; unwatch does not propagate', () => {
    const local = snapW();
    local.courses.watched = { 'p:c:v1': T0 + 100, 'p:c:v2': T0 + 100 };
    const remote = snapW();
    remote.courses.watched = { 'p:c:v1': T0 + 200, 'p:c:v3': T0 + 50 };
    const m = mergeSnapshots(local, remote, 'dev-a');
    assert.equal(m.courses.watched['p:c:v1'], T0 + 200);
    assert.equal(m.courses.watched['p:c:v2'], T0 + 100); // local-only stays
    assert.equal(m.courses.watched['p:c:v3'], T0 + 50);
});

// ---------- 1.1.13: buildSnapshot keeps real section timestamps ----------
test('1.1.13 snapshot: buildSnapshot keeps the store timestamps instead of stamping everything "now"', () => {
    const s = buildSnapshot({
        khatmah: { plan: { id: 'k1' }, groups: [], activeGroupId: null, updatedAt: T0 + 111 },
        settings: { theme_name: 'rose' },
        settingsUpdatedAt: { theme_name: T0 + 222 },
        bookmarkIds: ['x'], bookmarkIdsUpdatedAt: T0 + 333,
        adhkar: { date: '2026-11-29', completedIds: ['m1'], updatedAt: T0 + 444 },
        tasbih: { stats: null, custom: [] },
        hidden: { books: ['book:1'], courses: ['course:p:c1'] },
        courses: { watched: { 'p:c:v1': T0 + 555 } },
    }, 'dev-a', T0 + 999);
    assert.equal(s.khatmah.updatedAt, T0 + 111); // NOT T0+999
    assert.equal(s.settings.updatedAt, T0 + 222); // max per-key ts, NOT now
    assert.equal(s.bookmarks.updatedAt, T0 + 333);
    assert.equal(s.adhkar.updatedAt, T0 + 444);
    assert.deepEqual(s.hidden.scopes.books, ['book:1']);
    assert.equal(s.courses.watched['p:c:v1'], T0 + 555);
    assert.ok(isValidSnapshot(s));
});

test('1.1.13 diff: reports hidden + courses changes', () => {
    const a = snapW(); const b = snapW();
    b.hidden.scopes.books = ['book:1'];
    b.courses.watched = { 'p:c:v1': T0 };
    const d = diffSnapshots(a, b);
    assert.equal(d.hidden, true); assert.equal(d.courses, true); assert.equal(d.khatmah, false);
});

test('1.1.13 normalize: hidden scopes drop unknown scopes / non-strings; watched drops bad values', () => {
    assert.deepEqual(normalizeHiddenScopes({ books: ['book:1', 42, null, ''], nope: ['x'] }).books, ['book:1']);
    assert.deepEqual(normalizeWatched({ 'p:c:v1': '123', bad: 'x', 'p:c:v2': NaN }), { 'p:c:v1': 123 });
});

// ---------- 1.1.13: offline queue never drops pending ops ----------
test('1.1.13 queue: 600 pending ops are ALL kept (1.1.4 silently dropped the oldest 100)', () => {
    let q = [];
    for (let i = 0; i < 600; i++) q = enqueueOp(q, 'khatmah', T0 + i);
    assert.equal(pendingOps(q).length, 600);
    assert.equal(isQueueOverCap(q), true);
    assert.equal(isQueueOverCap(enqueueOp([], 'khatmah')), false);
});

test('1.1.13 queue: failed op stays pending with attempts+1; done op is dropped', () => {
    let q = enqueueOp([], 'settings', T0);
    q = markOpAttempted(q, q[0].id, false);
    assert.equal(pendingOps(q).length, 1);
    assert.equal(pendingOps(q)[0].attempts, 1);
    q = markOpAttempted(q, q[0].id, true);
    assert.equal(pendingOps(q).length, 0);
});

// ---------- 1.1.13: engine flushes the queue on success ----------
test('1.1.13 engine: successful sync flushes ops present at start, keeps ops added mid-sync', async () => {
    let stored = [
        { id: 'op-old-1', section: 'khatmah', status: 'pending', attempts: 0 },
        { id: 'op-old-2', section: 'settings', status: 'pending', attempts: 0 },
    ];
    const adapter = createMemoryAdapter();
    await adapter.signIn();
    // Simulate a change made DURING the sync (fetch is async): it must survive.
    const origFetch = adapter.fetchSnapshot.bind(adapter);
    adapter.fetchSnapshot = async () => {
        stored = [...stored, { id: 'op-during', section: 'adhkar', status: 'pending', attempts: 0 }];
        return origFetch();
    };
    const engine = new SyncEngine({
        adapter, deviceId: 'dev-a',
        getLocalSnapshot: () => snapW(), applySnapshot: () => {},
        isOnline: () => true, loadQueue: () => stored, saveQueue: (q) => { stored = q; },
    });
    const merged = await engine.syncNow();
    assert.ok(merged);
    assert.equal(engine.getStatus().status, 'synced');
    assert.deepEqual(stored.map((o) => o.id), ['op-during']);
    assert.equal(engine.getStatus().pendingCount, 1);
});

test('1.1.13 engine: 401 sets needsReauth, keeps the queue, never touches local data', async () => {
    let applied = false;
    const err = new Error('Bad credentials'); err.status = 401;
    const adapter = createMemoryAdapter();
    adapter.fetchSnapshot = async () => { throw err; };
    const engine = new SyncEngine({
        adapter, deviceId: 'dev-a',
        getLocalSnapshot: () => snapW(), applySnapshot: () => { applied = true; },
        isOnline: () => true,
        loadQueue: () => [{ id: 'op-1', section: 'khatmah', status: 'pending', attempts: 0 }],
        saveQueue: () => {},
    });
    assert.equal(await engine.syncNow(), null);
    const st = engine.getStatus();
    assert.equal(st.status, 'error');
    assert.equal(st.needsReauth, true);
    assert.match(st.lastError, /سجّل دخولك مرة أخرى/);
    assert.equal(st.pendingCount, 1); // queue preserved
    assert.equal(applied, false); // local data untouched
});

// ---------- 1.1.13: GitHub Device Flow + stale-Gist recovery (mocked fetch) ----------
function mockFetch(handler) {
    const prev = globalThis.fetch;
    globalThis.fetch = handler;
    return () => {
        if (prev === undefined) delete globalThis.fetch;
        else globalThis.fetch = prev;
    };
}
function jsonResponse(data, status = 200) {
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(data), json: async () => data };
}

test('1.1.13 github: slow_down is a longer wait, not a failure; expired_token is a clear error', async () => {
    const adapter = createGitHubAdapter({ clientId: 'Ov23testclientid12' });
    let calls = 0;
    const restore = mockFetch(async (url, opts) => {
        calls++;
        const body = JSON.parse(opts.body);
        assert.equal(body.client_id, 'Ov23testclientid12');
        if (calls === 1) return jsonResponse({ error: 'slow_down', error_description: 'Slow down' });
        if (calls === 2) return jsonResponse({ error: 'authorization_pending' });
        if (calls === 3) return jsonResponse({ error: 'expired_token', error_description: 'Expired' });
        return jsonResponse({ access_token: 'gho_test' });
    });
    try {
        const slow = await adapter.pollDeviceToken('dev-code');
        assert.equal(slow.pending, true);
        assert.equal(slow.waitSec, 10); // interval 5 + 5
        const pend = await adapter.pollDeviceToken('dev-code');
        assert.equal(pend.pending, true);
        await assert.rejects(() => adapter.pollDeviceToken('dev-code'), /انتهت مهلة رمز GitHub/);
        const ok = await adapter.pollDeviceToken('dev-code');
        assert.equal(ok.pending, false);
        assert.equal(ok.token, 'gho_test');
    } finally { restore(); }
});

test('1.1.13 github: a remotely deleted Gist no longer breaks sync forever (404 -> forget + recreate)', async () => {
    const adapter = createGitHubAdapter({ token: 'gho_test' });
    const calls = [];
    const restore = mockFetch(async (url, opts = {}) => {
        calls.push(`${opts.method || 'GET'} ${url}`);
        if (url.includes('/gists?per_page=100')) {
            // First _findGist: the Gist exists in the list; later: it is gone.
            return calls.filter((c) => c.includes('per_page')).length === 1
                ? jsonResponse([{ id: 'gist-old', description: 'Rukn sync — private snapshot (do not share)', files: { 'rukn-sync.json': {} } }])
                : jsonResponse([]);
        }
        if (url.endsWith('/gists/gist-old')) {
            if ((opts.method || 'GET') === 'GET') return jsonResponse({ message: 'Not Found' }, 404);
            return jsonResponse({ message: 'Not Found' }, 404);
        }
        if (url.endsWith('/gists') && opts.method === 'POST') return jsonResponse({ id: 'gist-new' }, 201);
        return jsonResponse({ message: 'Not Found' }, 404);
    });
    try {
        assert.equal(await adapter.fetchSnapshot(), null); // 404 -> no remote snapshot, no throw
        assert.equal(await adapter.pushSnapshot(snapW()), true); // recreates a fresh Gist
        assert.ok(calls.some((c) => c.startsWith('POST https://api.github.com/gists')), 'push must create a new Gist');
    } finally { restore(); }
});

// ---------- 1.1.13: adhkar-done store ----------
test('1.1.13 adhkar-done: marking is idempotent; a new day starts empty', () => {
    const store = fakeStorage();
    withStorage(store, () => {
        const a = markAdhkarDone(5);
        assert.deepEqual(a.ids, [5]);
        assert.deepEqual(markAdhkarDone(5).ids, [5]); // idempotent
        markAdhkarDone(7);
        assert.deepEqual(loadAdhkarDone().ids, [5, 7]);
        // Yesterday's record must not leak into today.
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        store.setItem(ADHKAR_DONE_KEY, JSON.stringify({ date: yesterday, ids: [99], updatedAt: T0 }));
        assert.deepEqual(loadAdhkarDone().ids, []);
    });
});

test('1.1.13 adhkar-done: applyAdhkarDone only ever adds ids for today', () => {
    const store = fakeStorage();
    withStorage(store, () => {
        markAdhkarDone('m1');
        const next = applyAdhkarDone({ date: loadAdhkarDone().date, completedIds: ['m1', 'm2'], updatedAt: T0 }, undefined);
        assert.deepEqual(next.ids.sort(), ['m1', 'm2']);
        // A stale (yesterday) merged section changes nothing.
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        assert.deepEqual(applyAdhkarDone({ date: yesterday, completedIds: ['old'], updatedAt: T0 }).ids.sort(), ['m1', 'm2']);
    });
});

// ---------- 1.1.13: khatmah timestamp + account queue/status ----------
test('1.1.13 khatmah: saveState stamps the change time for sync', () => {
    const store = fakeStorage();
    withStorage(store, () => {
        assert.equal(loadKhatmahUpdatedAt(), 0);
        assert.equal(saveState({ plan: { id: 'k1' }, groups: [], activeGroupId: null }), true);
        assert.ok(loadKhatmahUpdatedAt() > 0);
        assert.equal(loadState().plan.id, 'k1');
    });
});

test('1.1.13 account: queueSyncOp coalesces by section; status round-trips; Client ID validated', () => {
    const store = fakeStorage();
    withStorage(store, () => {
        assert.deepEqual(loadSyncQueue(), []);
        queueSyncOp('khatmah');
        queueSyncOp('khatmah'); // coalesced — one op, not two
        queueSyncOp('settings');
        assert.equal(pendingSyncCount(), 2);
        assert.equal(loadSyncQueue().length, 2);
        saveSyncQueue([]);
        assert.equal(pendingSyncCount(), 0);

        saveSyncStatus({ status: 'error', lastSyncAt: T0, lastError: 'تعذرت المزامنة', needsReauth: true, pendingCount: 2 });
        const st = loadSyncStatus();
        assert.equal(st.status, 'error');
        assert.equal(st.needsReauth, true);
        assert.equal(st.pendingCount, 2);

        assert.equal(validateClientId('Ov23abcdefghij123456').ok, true);
        assert.equal(validateClientId('ghp_abc123').ok, false); // a token, not a Client ID
        assert.match(validateClientId('ghp_abc123').error, /رمز/);
        assert.equal(validateClientId('hello').ok, false);
        assert.equal(validateClientId('').ok, false);
    });
});
