/* Stress / failure-injection tests for hybrid sync.
 * Contract under test: sync failure, quota exceeded, offline,
 * conflicts and corrupt payloads NEVER crash the app, never lose
 * local data, and users without any account are unaffected. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    classifySyncError, backoffDelayMs, recordFailure, recordSuccess,
    shouldAttempt, quotaDecision, fallbackPlan, pruneDayMap, pruneLogs,
    CIRCUIT_FAILURES, CIRCUIT_COOLDOWN_MS, BACKOFF_CAP_MS,
} from '../renderer/src/lib/sync-guard.js';
import {
    buildSyncPayload, mergeSyncPayloads, validateSyncPayload, applyPlan,
} from '../renderer/src/lib/sync-core.js';
import {
    buildDrivePayload, mergeDrivePayloads, validateDrivePayload, driveApplyPlan,
} from '../renderer/src/lib/drive-core.js';

/* deterministic RNG for fuzz-ish cases */
const rng = (seed) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
};

test('classify: quota/offline/auth/rate/server/corrupt/junk never throws', () => {
    assert.equal(classifySyncError({ code: 'quota' }), 'quota');
    assert.equal(classifySyncError({ status: 402 }), 'quota');
    assert.equal(classifySyncError(new Error('storageQuotaExceeded')), 'quota');
    assert.equal(classifySyncError(new TypeError('fetch failed')), 'offline');
    assert.equal(classifySyncError({ status: 401 }), 'auth');
    assert.equal(classifySyncError({ status: 429 }), 'rate');
    assert.equal(classifySyncError({ status: 503 }), 'server');
    assert.equal(classifySyncError({ code: 'invalid', message: 'not a rukn-sync v1 payload' }), 'corrupt');
    assert.equal(classifySyncError({ code: 'too-large' }), 'too-large');
    for (const junk of [null, undefined, '', 'boom', 42, {}, { message: null }, Symbol.iterator ? { code: {} } : {}]) {
        assert.equal(typeof classifySyncError(junk), 'string');
    }
});

test('backoff: bounded, growing, jitter-safe', () => {
    for (let attempt = 1; attempt <= 30; attempt += 1) {
        const d = backoffDelayMs(attempt, () => 1);
        assert.ok(d > 0 && d <= BACKOFF_CAP_MS, `attempt ${attempt}: ${d}`);
    }
    assert.ok(backoffDelayMs(5, () => 1) > backoffDelayMs(1, () => 1));
    assert.ok(backoffDelayMs(3, () => NaN) > 0);
    assert.ok(backoffDelayMs(-5, null) > 0);
});

test('circuit breaker: opens after repeated failures, manual always allowed', () => {
    let state = recordSuccess();
    const now = 1_000_000;
    for (let i = 0; i < CIRCUIT_FAILURES; i += 1) state = recordFailure(state, now);
    assert.equal(state.failures, CIRCUIT_FAILURES);
    assert.equal(shouldAttempt(state, { now: now + 1000 }).ok, false);
    assert.equal(shouldAttempt(state, { now: now + 1000, manual: true }).ok, true);
    assert.equal(shouldAttempt(state, { now: now + CIRCUIT_COOLDOWN_MS + 1 }).ok, true);
    assert.equal(shouldAttempt(recordSuccess(), { now }).ok, true);
    assert.equal(shouldAttempt(null, { now }).ok, true);
    assert.equal(shouldAttempt(undefined, {}).ok, true);
});

test('quota protection: pre-write decisions at every boundary', () => {
    const GB = 1024 ** 3;
    assert.equal(quotaDecision({ usage: 1 * GB, limit: 15 * GB, payloadBytes: 50_000 }).action, 'allow');
    assert.equal(quotaDecision({ usage: 13.6 * GB, limit: 15 * GB, payloadBytes: 50_000 }).action, 'warn');
    assert.equal(quotaDecision({ usage: 13.6 * GB, limit: 15 * GB, payloadBytes: 50_000, kind: 'backup' }).action, 'block');
    assert.equal(quotaDecision({ usage: 14.9 * GB, limit: 15 * GB, payloadBytes: 50_000 }).action, 'block');
    assert.equal(quotaDecision({ usage: 14.99 * GB, limit: 15 * GB, payloadBytes: 50 * 1024 * 1024 }).action, 'block');
    assert.equal(quotaDecision({ usage: 15 * GB, limit: 15 * GB, payloadBytes: 1 }).action, 'block');
    /* unknown quota never blocks; junk never throws */
    assert.equal(quotaDecision({}).action, 'allow');
    assert.equal(quotaDecision({ usage: 'x', limit: null, payloadBytes: NaN }).action, 'allow');
    assert.equal(quotaDecision().action, 'allow');
});

test('fallback plan: quota/server -> Drive only when opted in; auth/corrupt never silent', () => {
    assert.equal(fallbackPlan({ errorKind: 'quota', driveConnected: true }).route, 'drive-fallback');
    assert.equal(fallbackPlan({ errorKind: 'server', driveConnected: true }).route, 'drive-fallback');
    assert.equal(fallbackPlan({ errorKind: 'quota', driveConnected: false }).route, 'queue-only');
    assert.equal(fallbackPlan({ errorKind: 'offline', driveConnected: true }).route, 'queue-only');
    assert.equal(fallbackPlan({ errorKind: 'corrupt', driveConnected: true }).route, 'hold-for-manual');
    assert.equal(fallbackPlan({ errorKind: 'auth', driveConnected: true }).route, 'stop');
    assert.equal(fallbackPlan({}).queue, true);
});

test('prune: years of logs cannot blow the payload cap', () => {
    const map = {};
    for (let y = 2020; y <= 2026; y += 1) {
        for (let m = 1; m <= 12; m += 1) {
            for (let d = 1; d <= 28; d += 1) {
                map[`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`] = true;
            }
        }
    }
    const pruned = pruneDayMap(map, 400);
    assert.equal(Object.keys(pruned).length, 400);
    assert.ok(pruned['2026-12-28']);
    assert.ok(!pruned['2020-01-01']);
    assert.deepEqual(pruneDayMap(null), {});
    assert.deepEqual(pruneDayMap('junk'), {});
    const logs = pruneLogs({ fasting_log: map, daily_intention: { date: '2026-12-24', text: 'x' } });
    assert.equal(Object.keys(logs.fasting_log).length, 400);
    assert.equal(logs.daily_intention.text, 'x');
});

const baseSettings = {
    theme_name: 'emerald', Calculation: 'Egyptian',
    tasbih_stats: { total: 100, daily: 10, monthly: 50, yearly: 100, date: '2026-12-24', month: '2026-12', year: '2026' },
    tasbih_state: { counts: [10, 0, 0], date: '2026-12-24' },
    free_dhikr: { count: 1, total: 10, date: '2026-12-24' },
    custom_tasbih: [], adhkar_done: {}, custom_adhkar: { version: 1, groups: [], items: [] },
    fasting_log: {}, prayer_log: {}, sadaqah_log: {}, good_deeds_log: {},
    daily_intention: { date: '', text: '' },
};

test('conflict storm: 200 randomized merges stay valid, idempotent, lossless for counters', () => {
    const rand = rng(42);
    for (let round = 0; round < 200; round += 1) {
        const mk = (device) => {
            const settings = structuredClone(baseSettings);
            settings.tasbih_stats.total = Math.floor(rand() * 10000);
            settings.theme_name = rand() > 0.5 ? 'rose' : 'emerald';
            settings.fasting_log = { [`2026-12-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`]: true };
            const bookmarks = Array.from({ length: Math.floor(rand() * 20) },
                () => `${1 + Math.floor(rand() * 114)}:${1 + Math.floor(rand() * 50)}`);
            return buildSyncPayload({
                settings, local: {}, bookmarks, deviceId: device,
                now: new Date(1_700_000_000_000 + Math.floor(rand() * 1e9)),
            }).payload;
        };
        const a = mk('dev-a');
        const b = mk('dev-b');
        const merged = mergeSyncPayloads(a, b);
        validateSyncPayload(structuredClone(merged));
        assert.equal(merged.sections.adhkar.data.tasbih_stats.total,
            Math.max(a.sections.adhkar.data.tasbih_stats.total, b.sections.adhkar.data.tasbih_stats.total));
        const again = mergeSyncPayloads(merged, structuredClone(merged));
        assert.deepEqual(again.sections.bookmarks.data.items, merged.sections.bookmarks.data.items);
        assert.equal(again.sections.adhkar.data.tasbih_stats.total, merged.sections.adhkar.data.tasbih_stats.total);
        applyPlan(merged); /* must not throw */
    }
});

test('corrupt payloads: coded refusal, local payload untouched', () => {
    const { payload: local } = buildSyncPayload({ settings: baseSettings, local: {}, bookmarks: ['2:255'] });
    const before = structuredClone(local);
    const corrupts = [
        null, undefined, 42, 'text', [], {},
        { format: 'rukn-sync', version: 99, sections: {} },
        { format: 'rukn-sync', version: 1, sections: { notes: { data: {} } } },
        { format: 'rukn-sync', version: 1, sections: { settings: null } },
        { format: 'rukn-sync', version: 1, sections: { settings: { data: 'x' } } },
    ];
    for (const bad of corrupts) {
        if (bad == null) {
            assert.equal(mergeSyncPayloads(local, bad).sections.bookmarks.data.items[0], '2:255');
            continue;
        }
        assert.throws(() => mergeSyncPayloads(structuredClone(local), structuredClone(bad)),
            (e) => ['invalid', 'secret', 'too-large'].includes(e.code) || e instanceof TypeError);
    }
    assert.deepEqual(local, before, 'local data never mutated by corrupt remote');

    const { payload: driveLocal } = buildDrivePayload({ settings: baseSettings, notes: '{}' });
    for (const bad of [{}, { format: 'rukn-drive', version: 1, sections: { videos: { data: {} } } }, 'x', 7]) {
        assert.throws(() => mergeDrivePayloads(structuredClone(driveLocal), structuredClone(bad)));
    }
    assert.throws(() => validateDrivePayload({ format: 'rukn-drive', version: 1, sections: [] }));
});

test('huge data: 5000 notes + 2000 bookmarks merge within bounds', () => {
    const notes = {};
    for (let i = 0; i < 5000; i += 1) {
        notes[`${(i % 114) + 1}:${i}`] = {
            surah: (i % 114) + 1, ayah: i, text: `ملاحظة ${i} `.repeat(5),
            updatedAt: '2026-12-24T10:00:00Z',
        };
    }
    const a = buildDrivePayload({ settings: baseSettings, notes: JSON.stringify(notes) }).payload;
    const b = buildDrivePayload({ settings: baseSettings, notes: '{}' }).payload;
    const started = Date.now();
    const merged = mergeDrivePayloads(a, b);
    assert.ok(Date.now() - started < 5000, 'merge stays fast');
    assert.equal(Object.keys(driveApplyPlan(merged).notes).length, 5000);

    const bookmarks = Array.from({ length: 2000 }, (_, i) => `${(i % 114) + 1}:${i}`);
    const p1 = buildSyncPayload({ settings: baseSettings, local: {}, bookmarks }).payload;
    const p2 = buildSyncPayload({ settings: baseSettings, local: {}, bookmarks: bookmarks.slice(1000) }).payload;
    assert.equal(mergeSyncPayloads(p1, p2).sections.bookmarks.data.items.length, 2000);
});

test('existing users without account: clients resolve quietly, never throw', async () => {
    const sync = await import('../renderer/src/lib/sync-client.js');
    const drive = await import('../renderer/src/lib/drive-client.js');
    const s1 = await sync.syncNow('auto');
    assert.equal(s1.configured, false);
    assert.equal(s1.signedIn, false);
    const s2 = await sync.syncNow('manual');
    assert.equal(s2.state, 'unconfigured');
    const d1 = await drive.syncDriveNow('auto');
    assert.equal(d1.configured, false);
    assert.equal(d1.connected, false);
    assert.equal(await drive.driveFallbackAvailable(), false);
    assert.deepEqual(await drive.pushTier1Fallback({ any: 'thing' }),
        { ok: false, reason: 'drive-not-connected' });
    assert.equal(await drive.pullTier1Fallback(), null);
    assert.equal(sync.getStatus().state, 'unconfigured');
    assert.equal(drive.getDriveStatus().state, 'unconfigured');
});

test('guard contract: clients wire quota/circuit/corrupt/fallback', async () => {
    const fs = await import('node:fs');
    const syncClient = fs.readFileSync(new URL('../renderer/src/lib/sync-client.js', import.meta.url), 'utf8');
    assert.match(syncClient, /classifySyncError/);
    assert.match(syncClient, /fallbackPlan/);
    assert.match(syncClient, /pushTier1Fallback/);
    assert.match(syncClient, /shouldAttempt/);
    assert.match(syncClient, /res\.status === 402/);
    const driveClient = fs.readFileSync(new URL('../renderer/src/lib/drive-client.js', import.meta.url), 'utf8');
    assert.match(driveClient, /quotaDecision/);
    assert.match(driveClient, /corrupt && !manual/);
    assert.match(driveClient, /recordFailure/);
});
