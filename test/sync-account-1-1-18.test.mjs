// Rukn 1.1.18 — Account page fixes: friendly sync errors, no prices,
// no device id in the UI, and the Supabase GRANT the sync needs.
// Pure logic in renderer/src/lib/sync.js + file-content guards; no
// network, no Electron.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { friendlySyncError, SyncEngine, createSupabaseAdapter } from '../renderer/src/lib/sync.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// The exact error MOHAMED saw on the Account page (2026-12-01): the raw
// PostgREST/Postgres text must never reach the user again.
test('friendlySyncError: permission denied / 42501 becomes friendly Arabic', () => {
    const out = friendlySyncError('permission denied for table rukn_sync');
    assert.ok(!/permission denied|rukn_sync|42501/i.test(out), 'no raw technical text may survive');
    assert.match(out, /تعذرت المزامنة/);
    assert.strictEqual(friendlySyncError('{"code":"42501","message":"permission denied for table rukn_sync"}'), out);
});

test('friendlySyncError: network and server errors become friendly Arabic', () => {
    assert.match(friendlySyncError('Failed to fetch'), /لا يوجد اتصال/);
    assert.match(friendlySyncError('HTTP 503'), /غير متاحة/);
    assert.match(friendlySyncError('HTTP 403'), /أعد تسجيل الدخول/);
    assert.match(friendlySyncError('something broke'), /تعذرت المزامنة/);
});

test('friendlySyncError: our own Arabic messages pass through unchanged', () => {
    const msg = 'انتهت الجلسة — سجّل دخولك مرة أخرى';
    assert.strictEqual(friendlySyncError(msg), msg);
});

test('engine stores a friendly error, never the raw PostgREST text', async () => {
    const adapter = createSupabaseAdapter({ url: 'https://example.supabase.co', anonKey: 'anon', accessToken: 'tok', userId: 'u1' });
    adapter.fetchSnapshot = async () => { const e = new Error('permission denied for table rukn_sync'); e.status = 403; throw e; };
    const engine = new SyncEngine({ adapter, getLocalSnapshot: () => null, applySnapshot: () => {} });
    const merged = await engine.syncNow();
    assert.strictEqual(merged, null);
    assert.strictEqual(engine.getStatus().status, 'error');
    assert.match(engine.getStatus().lastError, /تعذرت المزامنة/);
    assert.ok(!/permission denied|rukn_sync/i.test(engine.getStatus().lastError));
});

test('supabase-schema.sql grants the authenticated role table access', () => {
    const sql = read('supabase-schema.sql');
    assert.match(sql, /grant\s+select,\s*insert,\s*update,\s*delete\s+on\s+public\.rukn_sync\s+to\s+authenticated/i);
    // RLS still limits every user to their own row.
    assert.match(sql, /create policy "own row only" on public\.rukn_sync/);
});

test('Account page shows no price, no device id, no raw error', () => {
    const src = read('renderer/src/pages/AccountPage.jsx');
    assert.ok(!src.includes('مجاني'), 'no "مجاني" anywhere on the Account page');
    assert.ok(!src.includes('$0'), 'no "$0" anywhere on the Account page');
    assert.ok(!src.includes('هذا الجهاز:'), 'no device id line on the Account page');
    assert.ok(!src.includes('deviceId.slice'), 'the device id is never rendered');
    assert.ok(src.includes('friendlySyncError(lastError)'), 'stored errors are mapped before display');
    // The device id still exists internally (snapshot + engine need it).
    assert.ok(src.includes('getDeviceId()'));
});

test('SyncStatus pill shows a friendly error, never the raw text', () => {
    const src = read('renderer/src/components/SyncStatus.jsx');
    assert.ok(src.includes('friendlySyncError(lastError)'));
    assert.ok(!src.includes('title={lastError}'));
});
