import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    validateAnnouncement, validateBan, quotaState, syncHealth,
    formatBytesAr, auditLabel,
} from '../renderer/src/lib/owner-core.js';

const sql = readFileSync(
    new URL('../supabase/migrations/20261224020000_rukn_owner.sql', import.meta.url), 'utf8');
const panel = readFileSync(
    new URL('../renderer/src/components/OwnerPanel.jsx', import.meta.url), 'utf8');
const client = readFileSync(
    new URL('../renderer/src/lib/owner-client.js', import.meta.url), 'utf8');

test('announcement validation: title required, limits, expiry', () => {
    assert.equal(validateAnnouncement({ title: '' }).ok, false);
    assert.equal(validateAnnouncement({ title: 'x'.repeat(141) }).ok, false);
    assert.equal(validateAnnouncement({ title: 'أ', level: 'bad' }).ok, false);
    assert.equal(validateAnnouncement({ title: 'أ', days: 400 }).ok, false);
    const v = validateAnnouncement({ title: ' تحديث ', body: 'جديد', days: 7 });
    assert.equal(v.ok, true);
    assert.equal(v.value.title, 'تحديث');
    assert.ok(new Date(v.value.ends_at) > new Date());
    assert.equal(validateAnnouncement({ title: 'أ' }).value.ends_at, null);
});

test('ban validation: real UUID only, bounded days', () => {
    assert.equal(validateBan({ userId: 'not-a-uuid' }).ok, false);
    assert.equal(validateBan({
        userId: '123e4567-e89b-12d3-a456-426614174000', days: 0,
    }).ok, false);
    const v = validateBan({
        userId: '123e4567-e89b-12d3-a456-426614174000', reason: 'إساءة',
    });
    assert.equal(v.ok, true);
    assert.equal(v.value.days, null);
});

test('quota + health from aggregates', () => {
    assert.equal(quotaState(10, 100).level, 'ok');
    assert.equal(quotaState(75, 100).level, 'warning');
    assert.equal(quotaState(95, 100).level, 'critical');
    assert.equal(quotaState(500, 100).pct, 100);
    assert.equal(syncHealth({}).level, 'idle');
    assert.equal(syncHealth({ sync_users: 10, sync_active_7d: 8 }).level, 'ok');
    assert.equal(syncHealth({ sync_users: 10, sync_active_7d: 1 }).level, 'warning');
    assert.equal(syncHealth({
        sync_users: 1, sync_active_7d: 1, sync_bytes_max: 999999,
    }).level, 'critical');
    assert.match(formatBytesAr(1536), /ك\.ب/);
    assert.equal(auditLabel('ban'), 'حظر حساب');
});

test('server authority: owner row + RLS, unforgeable from the app', () => {
    assert.match(sql, /create table if not exists public\.rukn_owners/);
    assert.match(sql, /rukn_is_owner\(\)[\s\S]*security definer/);
    assert.match(sql, /auth\.uid\(\)/);
    /* No client write policy on owners/audit/bans/usage. */
    for (const t of ['rukn_owners', 'rukn_audit_log', 'rukn_bans', 'rukn_usage_daily']) {
        assert.doesNotMatch(sql, new RegExp(
            `create policy[^;]*on public\\.${t}[^;]*for (insert|update|delete|all)`));
    }
    assert.match(sql, /revoke all on public\.rukn_owners/);
    /* Owner RPCs all gate on require_owner. */
    for (const fn of ['rukn_owner_overview', 'rukn_owner_ban',
        'rukn_owner_unban', 'rukn_support_snapshot']) {
        const body = sql.slice(sql.indexOf(`function public.${fn}`));
        assert.match(body.slice(0, 1200), /rukn_require_owner\(\)/, fn);
    }
    /* Announcements/flags: public read, owner-only write. */
    assert.match(sql, /rukn_announcements_owner_write[\s\S]*rukn_is_owner\(\)/);
    assert.match(sql, /rukn_flags_owner_write[\s\S]*rukn_is_owner\(\)/);
});

test('privacy: overview/support never return private payloads', () => {
    const overview = sql.slice(sql.indexOf('function public.rukn_owner_overview'),
        sql.indexOf('function public.rukn_owner_ban'));
    assert.doesNotMatch(overview, /select payload|payload\s*[,)]\s*from|jsonb_build_object\([^)]*'payload'/);
    assert.match(overview, /count\(\*\)/);
    assert.match(overview, /pg_column_size\(payload\)/);
    const support = sql.slice(sql.indexOf('function public.rukn_support_snapshot'));
    assert.match(support, /no active support consent/);
    assert.match(support, /rukn_audit\('support\.access'/);
    assert.match(support, /section_names/);
    assert.doesNotMatch(support, /'payload',/);
    /* Panel shows aggregates + privacy note, no per-user content. */
    assert.match(panel, /أرقام مجمّعة بس/);
    assert.match(panel, /amOwner\(\)/);
    assert.match(panel, /if \(!isOwner\) return null/);
});

test('bans enforced server-side + audit on every owner action', () => {
    assert.match(sql, /rukn_ban_guard_sync/);
    assert.match(sql, /account suspended/);
    assert.match(sql, /cannot ban yourself/);
    assert.match(sql, /cannot ban an owner/);
    assert.match(sql, /rukn_announcements_audit/);
    assert.match(sql, /rukn_flags_audit/);
    assert.match(sql, /rukn_audit\('ban'/);
    assert.match(sql, /rukn_audit\('unban'/);
    /* Usage counting trigger feeds daily quota aggregates. */
    assert.match(sql, /rukn_usage_count_trg/);
    assert.match(client, /rukn_owner_overview/);
    assert.match(client, /grantSupportAccess/);
});
