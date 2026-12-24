import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    SYNC_SECTIONS, SYNC_NEVER_KEYS, SYNC_SETTINGS_KEYS, SYNC_PRAYER_KEYS, SYNC_ADHKAR_KEYS,
    collectSections, buildSyncPayload, validateSyncPayload, mergeSyncPayloads, applyPlan,
} from '../renderer/src/lib/sync-core.js';

const settingsFixture = {
    theme_name: 'emerald', dark_mode: true, font_size_quran: 34,
    Calculation: 'Egyptian', prayer_lat: '30.04', prayer_lon: '31.24',
    prayer_location_name: 'القاهرة', athan: 'x.mp3', iqama_minutes: 15,
    tasbih_stats: { total: 500, daily: 33, monthly: 200, yearly: 500, date: '2026-12-24', month: '2026-12', year: '2026' },
    tasbih_state: { counts: [33, 10, 0], date: '2026-12-24' },
    free_dhikr: { count: 7, total: 70, date: '2026-12-24' },
    custom_tasbih: ['أستغفر الله'],
    adhkar_done: { '2026-12-24': { morning: true } },
    /* must never sync */
    backup_folder: '/home/mo/backup', courses_download_folder: '/home/mo/courses',
    autostart: true, audio_mode: 'local', update_dismissed_version: '9.9.9',
    some_future_private_key: 'nope',
};
const localFixture = {
    khatma: JSON.stringify({ plan: { startPage: 1 }, read: [1, 2, 3] }),
    reading: JSON.stringify({ surah: 2, page: 42 }),
    goals: JSON.stringify([{ id: 'g1', target: 5 }]),
};

test('allowlist: only light sections, never notes/downloads/machine keys', () => {
    const sections = collectSections({ settings: settingsFixture, local: localFixture, bookmarks: ['2:255'] });
    assert.deepEqual(Object.keys(sections).sort(), [...SYNC_SECTIONS].sort());
    const text = JSON.stringify(sections);
    for (const banned of ['backup_folder', 'courses_download_folder', 'autostart', 'audio_mode',
        'some_future_private_key', '/home/mo', 'notes']) {
        assert.ok(!text.includes(banned), `leaked: ${banned}`);
    }
    for (const k of SYNC_NEVER_KEYS) {
        assert.ok(!SYNC_SETTINGS_KEYS.includes(k) && !SYNC_PRAYER_KEYS.includes(k) && !SYNC_ADHKAR_KEYS.includes(k), k);
    }
    assert.equal(sections.prayer.Calculation, 'Egyptian');
    assert.equal(sections.khatma.read.length, 3);
    assert.equal(sections.reading.position.page, 42);
});

test('build + validate + apply round-trip', () => {
    const { payload, meta } = buildSyncPayload({
        settings: settingsFixture, local: localFixture, bookmarks: ['2:255', '36:1'],
        deviceId: 'dev-a', deviceName: 'كمبيوتر', now: new Date('2026-12-24T10:00:00Z'),
    });
    assert.equal(payload.format, 'rukn-sync');
    assert.ok(meta.settings.updatedAt);
    const plan = applyPlan(payload);
    assert.equal(plan.settings.theme_name, 'emerald');
    assert.equal(plan.settings.Calculation, 'Egyptian');
    assert.equal(plan.settings.tasbih_stats.total, 500);
    assert.equal(JSON.parse(plan.local['rukn-reader-state-v1']).page, 42);
    assert.deepEqual(plan.bookmarks.sort(), ['2:255', '36:1']);
});

test('disabled sections are omitted entirely', () => {
    const { payload } = buildSyncPayload({
        settings: settingsFixture, local: localFixture, bookmarks: [],
        enabled: { prayer: false, bookmarks: false },
    });
    assert.ok(!payload.sections.prayer);
    assert.ok(!payload.sections.bookmarks);
    assert.ok(payload.sections.settings);
});

test('section timestamps only move when data changes', () => {
    const first = buildSyncPayload({ settings: settingsFixture, local: localFixture, bookmarks: [], now: new Date('2026-12-24T10:00:00Z') });
    const second = buildSyncPayload({
        settings: settingsFixture, local: localFixture, bookmarks: [],
        meta: first.meta, now: new Date('2026-12-24T12:00:00Z'),
    });
    assert.equal(second.payload.sections.settings.updatedAt, '2026-12-24T10:00:00.000Z');
    const changed = buildSyncPayload({
        settings: { ...settingsFixture, theme_name: 'rose' }, local: localFixture, bookmarks: [],
        meta: first.meta, now: new Date('2026-12-24T12:00:00Z'),
    });
    assert.equal(changed.payload.sections.settings.updatedAt, '2026-12-24T12:00:00.000Z');
    assert.equal(changed.payload.sections.prayer.updatedAt, '2026-12-24T10:00:00.000Z');
});

const payloadAt = (iso, deviceId, mutate) => {
    const { payload } = buildSyncPayload({
        settings: structuredClone(settingsFixture), local: localFixture,
        bookmarks: ['2:255'], deviceId, now: new Date(iso),
    });
    if (mutate) mutate(payload);
    return payload;
};

test('conflict: newest section wins, independently per section', () => {
    const a = payloadAt('2026-12-24T10:00:00Z', 'dev-a', (p) => { p.sections.settings.data.theme_name = 'rose'; });
    const b = payloadAt('2026-12-24T11:00:00Z', 'dev-b', (p) => {
        p.sections.settings.updatedAt = '2026-12-24T09:00:00.000Z'; /* older settings */
        p.sections.khatma.data = { plan: { startPage: 100 }, read: [100] }; /* newer khatma */
    });
    const merged = mergeSyncPayloads(a, b);
    assert.equal(merged.sections.settings.data.theme_name, 'rose');
    assert.equal(merged.sections.khatma.data.plan.startPage, 100);
});

test('conflict: adhkar counters merge by max/union, nothing is lost', () => {
    const a = payloadAt('2026-12-24T10:00:00Z', 'dev-a');
    const b = payloadAt('2026-12-24T11:00:00Z', 'dev-b', (p) => {
        p.sections.adhkar.data.tasbih_stats.total = 450;
        p.sections.adhkar.data.tasbih_state.counts = [20, 33, 5];
        p.sections.adhkar.data.free_dhikr = { count: 3, total: 120, date: '2026-12-24' };
        p.sections.adhkar.data.adhkar_done = { '2026-12-24': { evening: true } };
        p.sections.adhkar.data.custom_tasbih = ['سبحان الله'];
    });
    const d = mergeSyncPayloads(a, b).sections.adhkar.data;
    assert.equal(d.tasbih_stats.total, 500);
    assert.deepEqual(d.tasbih_state.counts, [33, 33, 5]);
    assert.equal(d.free_dhikr.total, 120);
    assert.equal(d.free_dhikr.count, 7);
    assert.deepEqual(d.adhkar_done['2026-12-24'], { morning: true, evening: true });
    assert.deepEqual(d.custom_tasbih.sort(), ['أستغفر الله', 'سبحان الله'].sort());
});

test('conflict: bookmarks union, tombstoned deletions stick', () => {
    const a = payloadAt('2026-12-24T10:00:00Z', 'dev-a', (p) => {
        p.sections.bookmarks.data = { items: ['2:255', '36:1'], removed: {} };
    });
    const b = payloadAt('2026-12-24T11:00:00Z', 'dev-b', (p) => {
        p.sections.bookmarks.data = { items: ['18:10'], removed: { '36:1': '2026-12-24T11:00:00.000Z' } };
    });
    assert.deepEqual(mergeSyncPayloads(a, b).sections.bookmarks.data.items, ['18:10', '2:255']);
});

test('hostile payloads: unknown sections, smuggled keys, secrets, oversize refused', () => {
    const good = payloadAt('2026-12-24T10:00:00Z', 'dev-a');
    const unknown = structuredClone(good);
    unknown.sections.notes = { updatedAt: good.updatedAt, deviceId: 'x', data: { a: 'b' } };
    assert.throws(() => validateSyncPayload(unknown), /unknown sync section/);

    const smuggled = structuredClone(good);
    smuggled.sections.settings.data.backup_folder = '/etc';
    smuggled.sections.settings.data.autostart = true;
    const cleaned = validateSyncPayload(smuggled);
    assert.ok(!('backup_folder' in cleaned.sections.settings.data));
    assert.ok(!('autostart' in cleaned.sections.settings.data));

    const secret = structuredClone(good);
    secret.sections.khatma.data = { note: 'ghp_' + 'x'.repeat(30) };
    assert.throws(() => validateSyncPayload(secret), (e) => e.code === 'secret');

    const big = structuredClone(good);
    big.sections.khatma.data = { blob: 'x'.repeat(300 * 1024) };
    assert.throws(() => validateSyncPayload(big), (e) => e.code === 'too-large');
});

test('merge with null sides', () => {
    const a = payloadAt('2026-12-24T10:00:00Z', 'dev-a');
    assert.equal(mergeSyncPayloads(a, null).deviceId, 'dev-a');
    assert.equal(mergeSyncPayloads(null, a).deviceId, 'dev-a');
    assert.equal(mergeSyncPayloads(null, null), null);
});

test('backend contract: SQL has RLS own-row policies and size backstop', () => {
    const sql = fs.readFileSync(new URL('../supabase/migrations/20261224000000_rukn_sync.sql', import.meta.url), 'utf8');
    assert.match(sql, /enable row level security/);
    for (const op of ['select', 'insert', 'update', 'delete']) {
        assert.match(sql, new RegExp(`for ${op}[\\s\\S]*?auth\\.uid\\(\\) = user_id`));
    }
    assert.match(sql, /revoke all on public\.rukn_sync from anon/);
    assert.match(sql, /pg_column_size\(payload\) <= 262144/);
});

test('UI contract: account tab first, honest unconfigured state, both providers', () => {
    const settings = fs.readFileSync(new URL('../renderer/src/pages/SettingsPage.jsx', import.meta.url), 'utf8');
    assert.match(settings, /\['account', 'الحساب والمزامنة'\], \['appearance'/);
    const ui = fs.readFileSync(new URL('../renderer/src/components/SyncSettings.jsx', import.meta.url), 'utf8');
    assert.match(ui, /تسجيل الدخول بـ Gmail/);
    assert.match(ui, /تسجيل الدخول بـ GitHub/);
    assert.match(ui, /لسه مش مهيّأة/);
    assert.match(ui, /ملاحظات الآيات/);
    const client = fs.readFileSync(new URL('../renderer/src/lib/sync-client.js', import.meta.url), 'utf8');
    assert.match(client, /code_challenge_method=s256/);
    assert.match(client, /service\[_-]\?role/);
    assert.ok(!/service_role['"]?\s*[:=]\s*['"][A-Za-z0-9]/.test(client), 'no embedded secret');
});
