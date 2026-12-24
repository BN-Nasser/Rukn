/* Custom tabs + favorites — local store + optional Supabase backend.
 * Mirrors books/courses stores: local always works offline; program
 * tabs and owner approval only truly reach other users through the
 * Supabase backend (rukn_custom_tabs, RLS-enforced moderator checks).
 * Without it the UI says plainly the tab lives on this device only —
 * the client never claims a server approval it did not get. */

import { getConfig, getStatus, supabaseRest } from './sync-client.js';
import {
    normalizeCustomTab, normalizeFavorites, tabToRow, rowToTab,
} from './library-tabs-core.js';

export const CUSTOM_TABS_KEY = 'rukn-custom-tabs-v1';
export const FAVORITES_KEY = 'rukn-favorites-v1';

const store = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* quota */ }
    },
};

export function loadCustomTabs() {
    return (store.get(CUSTOM_TABS_KEY, []) || []).map(normalizeCustomTab).filter(Boolean);
}
export function saveCustomTabs(tabs) {
    const clean = (tabs || []).map(normalizeCustomTab).filter(Boolean);
    store.set(CUSTOM_TABS_KEY, clean);
    return clean;
}
export function loadFavorites() { return normalizeFavorites(store.get(FAVORITES_KEY, [])); }
export function saveFavorites(favorites) {
    const clean = normalizeFavorites(favorites);
    store.set(FAVORITES_KEY, clean);
    return clean;
}

export function tabsBackendConfigured() { return Boolean(getConfig()); }
export function tabsCurrentUser() { return getStatus().user; }

function requireUser(action) {
    const user = tabsCurrentUser();
    if (!user?.id) { const e = new Error(`سجّل دخول الأول عشان ${action}`); e.code = 'signed-out'; throw e; }
    return user;
}

/* Program tabs for everyone + (signed in) my own + pending queue when
 * RLS says this user is a moderator. Non-moderators simply get no
 * pending rows back — owner controls stay hidden for them. */
export async function fetchRemoteTabs() {
    if (!tabsBackendConfigured()) return { tabs: [], isModerator: false };
    const user = tabsCurrentUser();
    const [program, mine, mods] = await Promise.all([
        supabaseRest('/rest/v1/rukn_custom_tabs?scope=eq.program&select=*&order=sort_order.asc,created_at.asc&limit=300')
            .catch(() => []),
        user?.id
            ? supabaseRest(`/rest/v1/rukn_custom_tabs?owner_id=eq.${encodeURIComponent(user.id)}&select=*&order=created_at.asc&limit=300`)
                .catch(() => [])
            : Promise.resolve([]),
        user?.id
            ? supabaseRest(`/rest/v1/rukn_moderators?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`)
                .catch(() => [])
            : Promise.resolve([]),
    ]);
    const isModerator = Boolean(mods?.length);
    let pending = [];
    if (isModerator) {
        pending = await supabaseRest(
            '/rest/v1/rukn_custom_tabs?scope=eq.pending&select=*&order=created_at.asc&limit=300',
        ).catch(() => []);
    }
    const byId = new Map();
    for (const row of [...(program || []), ...(mine || []), ...(pending || [])]) {
        const tab = rowToTab(row);
        if (tab) byId.set(tab.id, tab);
    }
    return { tabs: [...byId.values()], isModerator };
}

/* Submit/create on the server. RLS + guard trigger refuse scope
 * 'program' / origin 'owner' from non-moderators — a flipped local
 * owner flag gains nothing there. */
export async function submitTabToBackend(tab) {
    const user = requireUser('تنشئ تبويبًا مشتركًا');
    const rows = await supabaseRest('/rest/v1/rukn_custom_tabs', {
        method: 'POST', prefer: 'return=representation,resolution=merge-duplicates',
        body: tabToRow(tab, user.id),
    });
    return rows?.[0] ? rowToTab(rows[0]) : tab;
}

export async function moderateTabBackend(tab) {
    requireUser('تراجع التبويبات');
    const rows = await supabaseRest(`/rest/v1/rukn_custom_tabs?id=eq.${encodeURIComponent(tab.id)}`, {
        method: 'PATCH', prefer: 'return=representation',
        body: {
            scope: tab.scope, label: tab.label, description: tab.description || '',
            items: tab.items || [], sort_order: tab.order || 0,
            decision_note: tab.decisionNote || null,
            decided_at: tab.decidedAt || new Date().toISOString(),
        },
    });
    return rows?.[0] ? rowToTab(rows[0]) : tab;
}

export async function deleteTabBackend(id) {
    requireUser('تحذف تبويبًا');
    await supabaseRest(`/rest/v1/rukn_custom_tabs?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
}
