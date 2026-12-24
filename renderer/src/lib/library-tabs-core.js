/* Custom tabs + favorites — one shared model for books and courses.
 *
 * A custom tab is a named shelf inside an area ('books' | 'courses'):
 *   - owner-created: 'private' (owner only) or 'program' (every user)
 *   - user-created:  'private' (themselves only) or 'pending' — asking
 *     for it to join the program; the moment the owner approves it
 *     becomes 'program' automatically, no extra publishing step.
 * Authority is server-side (Supabase RLS + guard trigger in
 * supabase/migrations/*_rukn_custom_tabs.sql): a non-moderator can
 * never write scope 'program' or origin 'owner', even by calling the
 * REST API directly. This module only shapes the data honestly; the
 * local copy is a device-local fallback and says so in the UI.
 *
 * Favorites are personal: { kind: 'book'|'course', id, title, meta,
 * personId?, courseId? } snapshots so «المفضلة» renders the same in
 * the library and in courses even before catalogs load. */

export const TAB_AREAS = ['courses', 'books'];
export const TAB_SCOPES = ['private', 'pending', 'program', 'rejected'];
export const TAB_SCOPE_LABELS = {
    private: 'خاص — ليك انت بس',
    pending: 'قيد مراجعة المالك',
    program: 'في البرنامج — لكل المستخدمين',
    rejected: 'مرفوض من المالك',
};

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
export const newTabId = () => `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

export function normalizeTabItems(items) {
    const seen = new Set();
    const out = [];
    for (const it of Array.isArray(items) ? items : []) {
        const id = clean(it?.id, 300);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({ id, title: clean(it.title, 300) || id, meta: clean(it.meta, 300) });
        if (out.length >= 500) break;
    }
    return out;
}

export function normalizeCustomTab(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const area = TAB_AREAS.includes(raw.area) ? raw.area : null;
    const label = clean(raw.label, 60);
    if (!area || !label) return null;
    return {
        id: clean(raw.id, 120) || newTabId(),
        area,
        label,
        description: clean(raw.description, 500),
        scope: TAB_SCOPES.includes(raw.scope) ? raw.scope : 'private',
        origin: raw.origin === 'owner' ? 'owner' : 'user',
        ownerId: clean(raw.ownerId ?? raw.owner_id, 120),
        ownerName: clean(raw.ownerName ?? raw.owner_name, 120),
        items: normalizeTabItems(raw.items),
        order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 0,
        decisionNote: clean(raw.decisionNote ?? raw.decision_note, 500),
        decidedAt: raw.decidedAt || raw.decided_at || null,
        createdAt: raw.createdAt || raw.created_at || null,
        updatedAt: raw.updatedAt || raw.updated_at || null,
        queuedOffline: Boolean(raw.queuedOffline),
    };
}

/* Create a tab. `owner` here only mirrors the UI affordance — the
 * server re-checks moderator status and refuses forged program tabs.
 * A user asking for 'program' gets 'pending': approval flips it to
 * program-wide automatically (approveCustomTab). */
export function createCustomTab(input, { owner = false, ownerId = '', ownerName = '' } = {}) {
    const label = clean(input?.label, 60);
    if (!label) throw new Error('اسم التبويب مطلوب');
    if (!TAB_AREAS.includes(input?.area)) throw new Error('التبويب لازم يكون للكتب أو للدورات');
    const wanted = input.scope === 'program' ? 'program' : input.scope === 'pending' ? 'pending' : 'private';
    const scope = owner ? (wanted === 'pending' ? 'program' : wanted)
        : (wanted === 'private' ? 'private' : 'pending');
    const now = new Date().toISOString();
    return normalizeCustomTab({
        id: input.id || newTabId(),
        area: input.area,
        label,
        description: input.description || '',
        scope,
        origin: owner ? 'owner' : 'user',
        ownerId, ownerName,
        items: input.items || [],
        order: input.order || 0,
        createdAt: now, updatedAt: now,
    });
}

export function editCustomTab(tab, patch, { owner = false } = {}) {
    const next = createCustomTab(
        { ...tab, ...patch, id: tab.id, area: tab.area },
        { owner, ownerId: tab.ownerId, ownerName: tab.ownerName },
    );
    /* Editing never silently un-publishes or re-approves: a program
     * tab stays program for its creator/owner unless explicitly
     * withdrawn; origin is preserved. */
    if (tab.scope === 'program' && patch.scope == null) next.scope = 'program';
    next.origin = tab.origin;
    next.createdAt = tab.createdAt;
    next.decisionNote = tab.decisionNote;
    next.decidedAt = tab.decidedAt;
    return next;
}

/* Owner approval: pending -> program-wide automatically. */
export function approveCustomTab(tab, { note = '' } = {}) {
    if (!tab || tab.scope !== 'pending') throw new Error('التبويب ده مش قيد المراجعة');
    return {
        ...tab, scope: 'program', decisionNote: clean(note, 500),
        decidedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        queuedOffline: false,
    };
}

export function rejectCustomTab(tab, { note = '' } = {}) {
    if (!tab || tab.scope !== 'pending') throw new Error('التبويب ده مش قيد المراجعة');
    return {
        ...tab, scope: 'rejected', decisionNote: clean(note, 500),
        decidedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        queuedOffline: false,
    };
}

/* Creator (or owner) pulls a tab back to private-only. */
export function withdrawCustomTab(tab) {
    return {
        ...tab, scope: 'private', decisionNote: '', decidedAt: null,
        updatedAt: new Date().toISOString(),
    };
}

/* Who sees a tab in the bar:
 *   program -> everyone; private/pending/rejected -> its creator
 *   (local tabs with no ownerId are this device's own) and the owner
 *   (moderator), who must see pending tabs to approve them. */
export function visibleCustomTabs(tabs, { area, viewerId = '', isOwner = false } = {}) {
    return (Array.isArray(tabs) ? tabs : [])
        .map(normalizeCustomTab).filter(Boolean)
        .filter((t) => !area || t.area === area)
        .filter((t) => t.scope === 'program' || isOwner || !t.ownerId || (viewerId && t.ownerId === viewerId))
        .sort((a, b) => (a.order - b.order) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

export function mergeCustomTabs(local, remote) {
    const byId = new Map();
    for (const t of [...(remote || []), ...(local || [])]) {
        const n = normalizeCustomTab(t);
        if (!n) continue;
        const prev = byId.get(n.id);
        /* Local copy wins for own edits, but a server decision
         * (program/rejected) always overrides a stale local pending. */
        if (prev && prev.scope !== 'pending' && n.scope === 'pending') continue;
        byId.set(n.id, n);
    }
    return [...byId.values()];
}

/* ---- Supabase row mapping (rukn_custom_tabs) --------------------- */
export function tabToRow(tab, ownerId) {
    return {
        id: tab.id,
        owner_id: ownerId,
        area: tab.area,
        label: tab.label,
        description: tab.description || '',
        scope: tab.scope,
        origin: tab.origin,
        owner_name: tab.ownerName || null,
        items: tab.items || [],
        sort_order: tab.order || 0,
        decision_note: tab.decisionNote || null,
        decided_at: tab.decidedAt || null,
    };
}
export function rowToTab(row) {
    return normalizeCustomTab({
        ...row,
        ownerId: row.owner_id, ownerName: row.owner_name,
        order: row.sort_order, decisionNote: row.decision_note,
        decidedAt: row.decided_at, createdAt: row.created_at, updatedAt: row.updated_at,
    });
}

/* ---- favorites ---------------------------------------------------- */
export function normalizeFavorites(raw) {
    const seen = new Set();
    const out = [];
    for (const f of Array.isArray(raw) ? raw : []) {
        if (!f || !['book', 'course'].includes(f.kind)) continue;
        const id = clean(f.id, 300);
        const key = `${f.kind}:${id}`;
        if (!id || seen.has(key)) continue;
        seen.add(key);
        out.push({
            kind: f.kind, id,
            title: clean(f.title, 300) || id,
            meta: clean(f.meta, 300),
            personId: clean(f.personId, 200),
            courseId: clean(f.courseId, 200),
            addedAt: f.addedAt || null,
        });
    }
    return out;
}
export const isFavorite = (favorites, kind, id) =>
    normalizeFavorites(favorites).some((f) => f.kind === kind && f.id === String(id));
export function toggleFavorite(favorites, entry) {
    const list = normalizeFavorites(favorites);
    const at = list.findIndex((f) => f.kind === entry.kind && f.id === String(entry.id));
    if (at >= 0) return list.filter((_, i) => i !== at);
    return [{ ...entry, id: String(entry.id), addedAt: new Date().toISOString() }, ...list];
}
