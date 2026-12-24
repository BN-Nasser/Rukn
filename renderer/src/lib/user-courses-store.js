/* Rukn user courses/playlists — renderer store + backends (free hybrid).
 *
 * Layers, each honest about what it can do (mirrors books-store.js):
 *  1. Local store (always works, offline-first): localStorage metadata
 *     on desktop + mobile — private entries never leave the device
 *     except inside the user's own backup / Drive «Rukn/sync» file.
 *  2. Community catalog JSON (free hosting) the owner exports after
 *     approving, and/or the optional Supabase backend
 *     (supabase/migrations/*_rukn_user_courses.sql) where submissions
 *     land in the owner's approval queue with RLS-enforced moderation.
 *  3. YouTube playlist import: Innertube browse (no API key) with an
 *     RSS fallback; a video pasted from inside a playlist offers the
 *     whole playlist, selectable all / range / checkboxes.
 * With no backend configured, sharing still records `pending` locally
 * (queued offline) and the UI says publishing needs the one-time
 * setup in docs/COURSES.md — no fake server or approval. */

import * as bridge from './bridge.js';
import { getConfig, getStatus } from './sync-client.js';
import {
    entryToRow, rowToEntry, personToRow, rowToPerson,
} from './user-courses-core.js';

export {
    USER_COURSES_KEY, loadUserCourses, saveUserCourses,
    listCourseNotifications, saveCourseNotifications,
    seenEntryStatuses, saveSeenEntryStatuses,
} from './user-courses-import.js';
import {
    loadUserCourses as _load, saveUserCourses as _save,
} from './user-courses-import.js';
void _load; void _save;

export {
    fetchYouTubePlaylist, fetchYouTubeVideoTitle, verifyLessonLink,
} from './user-courses-import.js';

/* ---- optional Supabase backend (approval queue) ------------------- */
const localStore = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
};

async function supabaseSession() {
    try {
        if (bridge.sync?.available()) return await bridge.sync.sessionGet();
    } catch (_) { /* fall through */ }
    return localStore.get('rukn-sync-session-v1');
}

export function backendConfigured() { return Boolean(getConfig()); }
export function currentUser() { return getStatus().user; }

async function rest(path, { method = 'GET', body = null, fetchImpl = fetch, prefer = '' } = {}) {
    const config = getConfig();
    if (!config) { const e = new Error('unconfigured'); e.code = 'unconfigured'; throw e; }
    const session = await supabaseSession();
    const res = await fetchImpl(`${config.url}/rest/v1/${path}`, {
        method,
        headers: {
            apikey: config.key,
            Authorization: `Bearer ${session?.access_token || config.key}`,
            'Content-Type': 'application/json',
            ...(prefer ? { Prefer: prefer } : {}),
        },
        body: body == null ? undefined : JSON.stringify(body),
    });
    const text = await res.text().catch(() => '');
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) { /* plain */ }
    if (!res.ok) {
        const e = new Error(json?.message || json?.hint || `HTTP ${res.status}`);
        e.status = res.status;
        e.code = res.status === 401 || res.status === 403 ? 'auth' : 'http';
        throw e;
    }
    return json;
}

function requireUser(action) {
    const user = currentUser();
    if (!user?.id) { const e = new Error(`سجّل دخول الأول عشان ${action}`); e.code = 'signed-out'; throw e; }
    return user;
}

/* Submit to the owner's approval queue. RLS forces user rows to
 * pending/private — approval is moderator-only server-side. */
export async function submitEntryToBackend(entry, { fetchImpl = fetch } = {}) {
    const user = requireUser('تشارك دورة أو قائمة');
    const rows = await rest('rukn_user_courses', {
        method: 'POST', fetchImpl, prefer: 'return=representation,resolution=merge-duplicates',
        body: entryToRow(entry, user.id),
    });
    return rows?.[0] ? rowToEntry(rows[0]) : entry;
}

/* Owner publish (immediate): RLS only lets moderators insert
 * approved/owner rows, so a non-owner calling this is refused by the
 * server even if the local owner flag were flipped. */
export async function publishOwnerEntryToBackend(entry, { fetchImpl = fetch } = {}) {
    const user = requireUser('تنشر كمالك');
    const rows = await rest('rukn_user_courses', {
        method: 'POST', fetchImpl, prefer: 'return=representation,resolution=merge-duplicates',
        body: entryToRow(entry, user.id),
    });
    return rows?.[0] ? rowToEntry(rows[0]) : entry;
}

export async function upsertPersonToBackend(person, { fetchImpl = fetch } = {}) {
    const user = requireUser('تضيف شيخًا');
    const rows = await rest('rukn_course_people', {
        method: 'POST', fetchImpl, prefer: 'return=representation,resolution=merge-duplicates',
        body: personToRow(person, user.id),
    });
    return rows?.[0] ? rowToPerson(rows[0]) : person;
}

export async function fetchApprovedEntries({ fetchImpl = fetch } = {}) {
    const [entries, people] = await Promise.all([
        rest('rukn_user_courses?status=eq.approved&select=*&order=sort_order.asc,decided_at.desc&limit=500', { fetchImpl }),
        rest('rukn_course_people?select=*&order=sort_order.asc&limit=500', { fetchImpl }).catch(() => []),
    ]);
    return { entries: (entries || []).map(rowToEntry), people: (people || []).map(rowToPerson) };
}

export async function fetchMyEntries({ fetchImpl = fetch } = {}) {
    const user = currentUser();
    if (!user?.id) return [];
    const rows = await rest(
        `rukn_user_courses?owner_id=eq.${encodeURIComponent(user.id)}&select=*&order=created_at.desc`,
        { fetchImpl });
    return (rows || []).map(rowToEntry);
}

/* Moderation queue: rows only when RLS says this user is a moderator
 * (rukn_moderators, shared with books). Others get an empty queue. */
export async function fetchEntryQueue({ fetchImpl = fetch } = {}) {
    const user = currentUser();
    if (!user?.id) return { isModerator: false, pending: [] };
    const mods = await rest(`rukn_moderators?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`, { fetchImpl })
        .catch(() => []);
    if (!mods?.length) return { isModerator: false, pending: [] };
    const pending = await rest(
        'rukn_user_courses?status=eq.pending&select=*&order=submitted_at.asc&limit=200', { fetchImpl });
    return { isModerator: true, pending: (pending || []).map(rowToEntry) };
}

export async function moderateEntryBackend(entry, { fetchImpl = fetch } = {}) {
    const rows = await rest(`rukn_user_courses?id=eq.${encodeURIComponent(entry.id)}`, {
        method: 'PATCH', fetchImpl, prefer: 'return=representation',
        body: {
            status: entry.status, decision_note: entry.decisionNote || null,
            decided_at: entry.decidedAt || new Date().toISOString(),
            title: entry.title, category: entry.category,
            person_id: entry.personId || null, person_name: entry.personName || null,
            cover_color: entry.coverColor, lessons: entry.lessons,
            sort_order: entry.order || 0,
        },
    });
    return rows?.[0] ? rowToEntry(rows[0]) : null;
}

export async function deleteEntryBackend(id, { fetchImpl = fetch } = {}) {
    await rest(`rukn_user_courses?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', fetchImpl });
    return true;
}
