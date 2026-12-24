/* Owner panel client — thin REST over server-enforced RPCs/RLS.
 * If the signed-in account is not an owner on the SERVER, every
 * call here fails or returns empty; the UI then hides the panel.
 * Nothing in the app can promote itself. */

import { supabaseRest, currentUserId } from './sync-client';
import { validateAnnouncement, validateBan } from './owner-core';

const rpc = (name, body = {}) =>
    supabaseRest(`/rest/v1/rpc/${name}`, { method: 'POST', body });

export async function amOwner() {
    try { return (await rpc('rukn_am_owner')) === true; }
    catch (_) { return false; }
}

export async function ownerOverview() {
    return rpc('rukn_owner_overview');
}

export async function listAnnouncements() {
    return supabaseRest(
        '/rest/v1/rukn_announcements?select=id,title,body,level,active,starts_at,ends_at,created_at&order=created_at.desc&limit=50');
}
export async function publishAnnouncement(input) {
    const v = validateAnnouncement(input);
    if (!v.ok) { const e = new Error(v.error); e.code = 'invalid'; throw e; }
    const me = await currentUserId();
    return supabaseRest('/rest/v1/rukn_announcements', {
        method: 'POST', body: { ...v.value, created_by: me },
        prefer: 'return=representation',
    });
}
export async function setAnnouncementActive(id, active) {
    return supabaseRest(`/rest/v1/rukn_announcements?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { active: Boolean(active), updated_at: new Date().toISOString() },
        prefer: 'return=representation',
    });
}

export async function listFlags() {
    return supabaseRest(
        '/rest/v1/rukn_feature_flags?select=key,label,enabled,updated_at&order=key.asc');
}
export async function setFlag(key, enabled) {
    const me = await currentUserId();
    return supabaseRest(`/rest/v1/rukn_feature_flags?key=eq.${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: { enabled: Boolean(enabled), updated_by: me, updated_at: new Date().toISOString() },
        prefer: 'return=representation',
    });
}
/* Public read for the app itself (feature gating without update). */
export async function fetchFlags() {
    try {
        const rows = await listFlags();
        return Object.fromEntries((rows || []).map((r) => [r.key, r.enabled !== false]));
    } catch (_) { return {}; }
}
export async function fetchActiveAnnouncements() {
    try {
        return await supabaseRest(
            '/rest/v1/rukn_announcements?select=id,title,body,level,ends_at&active=eq.true&order=created_at.desc&limit=5') || [];
    } catch (_) { return []; }
}

export async function listBans() {
    return supabaseRest(
        '/rest/v1/rukn_bans?select=user_id,reason,expires_at,created_at&order=created_at.desc&limit=100');
}
export async function banUser(input) {
    const v = validateBan(input);
    if (!v.ok) { const e = new Error(v.error); e.code = 'invalid'; throw e; }
    return rpc('rukn_owner_ban', {
        p_user: v.value.userId, p_reason: v.value.reason, p_days: v.value.days,
    });
}
export async function unbanUser(userId) {
    return rpc('rukn_owner_unban', { p_user: userId });
}

export async function listAudit(limit = 50) {
    return supabaseRest(
        `/rest/v1/rukn_audit_log?select=id,action,target_type,target_id,details,created_at&order=created_at.desc&limit=${Math.min(200, limit)}`);
}

/* Support: user side — grant/revoke own consent. */
export async function grantSupportAccess(reason = '', hours = 24) {
    const me = await currentUserId();
    if (!me) { const e = new Error('not signed in'); e.code = 'auth'; throw e; }
    const h = Math.max(1, Math.min(168, Number(hours) || 24));
    return supabaseRest('/rest/v1/rukn_support_grants', {
        method: 'POST',
        body: {
            user_id: me, scope: 'sync-metadata',
            reason: String(reason || '').slice(0, 500),
            expires_at: new Date(Date.now() + h * 3600000).toISOString(),
        },
        prefer: 'return=representation',
    });
}
export async function revokeSupportAccess() {
    const me = await currentUserId();
    if (!me) return null;
    return supabaseRest(
        `/rest/v1/rukn_support_grants?user_id=eq.${encodeURIComponent(me)}&revoked_at=is.null`, {
            method: 'PATCH', body: { revoked_at: new Date().toISOString() },
            prefer: 'return=representation',
        });
}
/* Owner side — metadata only, server checks consent + logs access. */
export async function supportSnapshot(userId) {
    return rpc('rukn_support_snapshot', { p_user: userId });
}
