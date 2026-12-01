// Rukn 1.1.4 — sync merge/conflict + offline queue + engine tests.
// Pure logic in renderer/src/lib/sync.js; no network, no Electron.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    SNAPSHOT_VERSION, emptySnapshot, buildSnapshot, isValidSnapshot,
    mergeSnapshots, diffSnapshots, enqueueOp, pendingOps, markOpAttempted,
    clearDoneOps, SyncEngine, DisabledAdapter, createMemoryAdapter,
    createSupabaseAdapter,
} from '../renderer/src/lib/sync.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const T0 = 1730000000000;
function snap(over = {}) {
    const s = emptySnapshot('dev-a');
    s.updatedAt = T0; s.khatmah.updatedAt = T0; s.settings.updatedAt = T0;
    s.bookmarks.updatedAt = T0; s.adhkar.updatedAt = T0; s.tasbih.updatedAt = T0;
    return { ...s, ...over };
}
function withPlan(s, plan) {
    return { ...s, khatmah: { ...s.khatmah, plan: { ...plan } } };
}

// ---------- merge: khatmah ----------
test('1.1.4 merge: latest khatmah plan wins; a missing plan never deletes one', () => {
    const local = withPlan(snap(), { id: 'k1', currentPage: 100, streak: 3 });
    local.khatmah.updatedAt = T0 + 1000;
    const remote = withPlan(snap(), { id: 'k1', currentPage: 150, streak: 5 });
    remote.khatmah.updatedAt = T0 + 2000;
    assert.equal(mergeSnapshots(local, remote, 'dev-a').khatmah.plan.currentPage, 150);
    assert.equal(mergeSnapshots(remote, local, 'dev-a').khatmah.plan.currentPage, 150);
    // Remote has no plan at all (fresh device) — local plan survives.
    const emptyRemote = snap(); emptyRemote.khatmah.updatedAt = T0 + 9000;
    assert.equal(mergeSnapshots(local, emptyRemote, 'dev-a').khatmah.plan.currentPage, 100);
    assert.equal(mergeSnapshots(emptyRemote, local, 'dev-a').khatmah.plan.currentPage, 100);
});

test('1.1.4 merge: group khatmah unions done juz + members, never subtracts', () => {
    const g = (done, members) => ({ id: 'g1', name: 'ختمة', members, doneJuz: done });
    const local = snap(); local.khatmah.groups = [g([1, 2], [{ name: 'أحمد', juz: 3 }])];
    const remote = snap(); remote.khatmah.groups = [g([2, 3], [{ name: 'سارة', juz: 4 }, { name: 'x', juz: 3 }])];
    const m = mergeSnapshots(local, remote, 'dev-a');
    assert.deepEqual(m.khatmah.groups[0].doneJuz, [1, 2, 3]);
    // juz 3 keeps the FIRST assignment (أحمد), sara's juz 4 is added.
    assert.equal(m.khatmah.groups[0].members.length, 2);
    assert.equal(m.khatmah.groups[0].members.find((x) => x.juz === 3).name, 'أحمد');
});

// ---------- merge: settings / bookmarks / adhkar / tasbih ----------
test('1.1.4 merge: settings win per-key, not per-section', () => {
    const local = snap();
    local.settings.values = { theme_name: 'rose', prayer_lat: '30.0' };
    local.settings.updatedAtByKey = { theme_name: T0 + 100, prayer_lat: T0 + 100 };
    const remote = snap();
    remote.settings.values = { theme_name: 'gold-dark', prayer_lat: '31.0' };
    remote.settings.updatedAtByKey = { theme_name: T0 + 200, prayer_lat: T0 + 50 };
    const m = mergeSnapshots(local, remote, 'dev-a');
    assert.equal(m.settings.values.theme_name, 'gold-dark'); // remote newer for theme
    assert.equal(m.settings.values.prayer_lat, '30.0');      // local newer for lat
});

test('1.1.4 merge: bookmarks union — a removal on one device does not propagate (v1, documented)', () => {
    const local = snap(); local.bookmarks.ids = ['a', 'b'];
    const remote = snap(); remote.bookmarks.ids = ['b', 'c'];
    assert.deepEqual(mergeSnapshots(local, remote, 'dev-a').bookmarks.ids.sort(), ['a', 'b', 'c']);
});

test('1.1.4 merge: adhkar same day unions, different day latest date wins', () => {
    const local = snap(); local.adhkar = { updatedAt: T0, date: '2026-11-28', completedIds: ['m1', 'm2'] };
    const remote = snap(); remote.adhkar = { updatedAt: T0, date: '2026-11-28', completedIds: ['m2', 'm3'] };
    assert.deepEqual(mergeSnapshots(local, remote, 'dev-a').adhkar.completedIds.sort(), ['m1', 'm2', 'm3']);
    const old = snap(); old.adhkar = { updatedAt: T0, date: '2026-11-27', completedIds: ['old1'] };
    assert.deepEqual(mergeSnapshots(local, old, 'dev-a').adhkar.completedIds, ['m1', 'm2']);
});

test('1.1.4 merge: tasbih takes max per counter on the same day', () => {
    const local = snap(); local.tasbih.stats = { total: 100, daily: 30, monthly: 100, yearly: 100, date: '2026-11-28' };
    const remote = snap(); remote.tasbih.stats = { total: 90, daily: 45, monthly: 90, yearly: 90, date: '2026-11-28' };
    const m = mergeSnapshots(local, remote, 'dev-a').tasbih.stats;
    assert.equal(m.total, 100); assert.equal(m.daily, 45);
});

test('1.1.4 merge: invalid snapshots never crash the merge (treated as empty)', () => {
    const m = mergeSnapshots(null, { version: 99 }, 'dev-a');
    assert.equal(m.version, SNAPSHOT_VERSION);
    assert.equal(m.khatmah.plan, null);
    assert.deepEqual(m.bookmarks.ids, []);
});

test('1.1.4 snapshot: buildSnapshot only includes syncable settings keys', () => {
    const s = buildSnapshot({
        khatmah: { plan: { id: 'k1' }, groups: [], activeGroupId: null },
        settings: { theme_name: 'rose', startHidden: true, audio_mode: 'local', prayer_lat: '30' },
        settingsUpdatedAt: {}, bookmarkIds: ['x', 'x', 'y'],
        adhkar: { date: '2026-11-28', completedIds: [] }, tasbih: { stats: null, custom: [] },
    }, 'dev-a', T0);
    assert.equal(s.version, SNAPSHOT_VERSION);
    assert.equal(s.settings.values.theme_name, 'rose');
    assert.equal(s.settings.values.startHidden, undefined); // device-only, not synced
    assert.equal(s.settings.values.audio_mode, undefined);
    assert.deepEqual(s.bookmarks.ids, ['x', 'y']); // deduped
    assert.ok(isValidSnapshot(s));
});

test('1.1.4 diff: reports which sections changed', () => {
    const a = snap(); const b = snap();
    b.settings.values = { theme_name: 'rose' };
    const d = diffSnapshots(a, b);
    assert.equal(d.settings, true); assert.equal(d.khatmah, false); assert.equal(d.bookmarks, false);
});

// ---------- offline queue ----------
test('1.1.4 queue: ops append, pending counts, failed ops stay queued (never dropped)', () => {
    let q = [];
    q = enqueueOp(q, 'khatmah', T0);
    q = enqueueOp(q, 'settings', T0 + 1);
    assert.equal(pendingOps(q).length, 2);
    q = markOpAttempted(q, q[0].id, false); // network failed
    assert.equal(pendingOps(q).length, 2);
    assert.equal(pendingOps(q)[0].attempts, 1);
    q = markOpAttempted(q, q[0].id, true); // succeeded on retry
    assert.equal(pendingOps(q).length, 1);
    assert.equal(clearDoneOps(q).length, 1);
});

// ---------- engine (memory adapter = no network) ----------
test('1.1.4 engine: syncNow merges remote into local and pushes merged back', async () => {
    const remoteSnap = snap();
    remoteSnap.khatmah = { ...remoteSnap.khatmah, plan: { id: 'k1', currentPage: 200 }, updatedAt: T0 + 5000 };
    remoteSnap.bookmarks.ids = ['remote-only'];
    const adapter = createMemoryAdapter(remoteSnap);
    await adapter.signIn();
    let applied = null;
    const localSnap = snap();
    localSnap.khatmah = { ...localSnap.khatmah, plan: { id: 'k1', currentPage: 100 }, updatedAt: T0 + 1000 };
    localSnap.bookmarks.ids = ['local-only'];
    const engine = new SyncEngine({
        adapter, deviceId: 'dev-a',
        getLocalSnapshot: () => localSnap,
        applySnapshot: (m) => { applied = m; },
        isOnline: () => true, loadQueue: () => [], saveQueue: () => {},
    });
    const merged = await engine.syncNow();
    assert.equal(engine.getStatus().status, 'synced');
    assert.equal(merged.khatmah.plan.currentPage, 200); // remote newer wins
    assert.deepEqual(applied.bookmarks.ids.sort(), ['local-only', 'remote-only']);
    const stored = await adapter.fetchSnapshot();
    assert.equal(stored.khatmah.plan.currentPage, 200);
});

test('1.1.4 engine: offline does not sync and does not lose the queue', async () => {
    const engine = new SyncEngine({
        adapter: createMemoryAdapter(), deviceId: 'dev-a',
        getLocalSnapshot: () => snap(), applySnapshot: () => {},
        isOnline: () => false,
        loadQueue: () => [{ id: 'op-1', section: 'khatmah', status: 'pending', attempts: 0 }],
        saveQueue: () => {},
    });
    assert.equal(await engine.syncNow(), null);
    assert.equal(engine.getStatus().status, 'offline');
    assert.equal(engine.getStatus().pendingCount, 1);
});

test('1.1.4 engine: no backend configured -> not-configured, app keeps working offline', async () => {
    const engine = new SyncEngine({
        adapter: DisabledAdapter, deviceId: 'dev-a',
        getLocalSnapshot: () => snap(), applySnapshot: () => {},
        isOnline: () => true, loadQueue: () => [], saveQueue: () => {},
    });
    assert.equal(await engine.syncNow(), null);
    assert.equal(engine.getStatus().status, 'not-configured');
});

test('1.1.4 engine: recordChange queues the change locally first', () => {
    let stored = [];
    const engine = new SyncEngine({
        adapter: DisabledAdapter, deviceId: 'dev-a',
        getLocalSnapshot: () => snap(), applySnapshot: () => {},
        loadQueue: () => stored, saveQueue: (q) => { stored = q; },
    });
    engine.recordChange('khatmah');
    assert.equal(engine.getStatus().pendingCount, 1);
});

// ---------- adapters: configuration only (no network calls) ----------
// Rukn 1.1.16: Supabase (Google sign-in) is the ONLY backend — the old
// GitHub adapter is gone. isConfigured needs a real URL + anon key;
// placeholders do not count (see auth-google-1-1-16.test.mjs).
test('1.1.4 adapters: Supabase needs URL+key', () => {
    assert.equal(createSupabaseAdapter({}).isConfigured(), false);
    assert.equal(createSupabaseAdapter({ url: 'https://x.supabase.co', anonKey: 'eyJ' }).isConfigured(), true);
});

// ---------- wiring: version, route, config, gitignore ----------
test('1.1.7 wiring: version bumped, #/account route + sidebar + config example exist', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.version, '1.1.18'); /* Rukn 1.1.16: the tree is already 1.1.16 */
    assert.ok(read('renderer/src/App.jsx').includes("path === '/account'"), 'App.jsx must route #/account');
    assert.ok(read('renderer/src/App.jsx').includes('AccountPage'), 'App.jsx must import AccountPage');
    assert.ok(read('renderer/src/components/Sidebar.jsx').includes("'/account'"), 'Sidebar must link to #/account');
    assert.ok(read('renderer/src/pages/SettingsPage.jsx').includes('SyncStatus'), 'Settings must show sync status');
    assert.ok(read('renderer/src/pages/AccountPage.jsx').includes('تسجيل الدخول مع Google'), 'Account page must offer the one big Google button');
    /* Rukn 1.1.18 (MOHAMED 2026-12-01): the Account page must NOT state
     * any price — the old "مجاني $0" wording was removed on his order. */
    assert.ok(!read('renderer/src/pages/AccountPage.jsx').includes('مجاني $0'), 'Account page must not state a price');
    assert.ok(!read('renderer/src/pages/AccountPage.jsx').includes('مجاني'), 'Account page must not say "مجاني"');
    const example = JSON.parse(read('sync.config.example.json'));
    assert.equal(example.provider, 'supabase');
    assert.ok(!JSON.stringify(example).includes('ghp_') && !JSON.stringify(example).includes('gho_'), 'example must contain no real credential');
    assert.ok(read('.gitignore').includes('sync.config.json'), 'real sync.config.json must be gitignored');
    assert.ok(read('renderer/src/styles/theme.css').includes('.account-hero'), 'account CSS must exist');
    assert.ok(!read('sync.config.example.json').includes('supabase.co') || read('sync.config.example.json').includes('YOUR_PROJECT'), 'example URL must be a placeholder');
});
