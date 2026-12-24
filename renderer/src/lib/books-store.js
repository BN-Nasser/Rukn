/* User books — renderer store + backends (free hybrid).
 *
 * Three layers, each honest about what it can do:
 *  1. Local store (always works): desktop file store via bridge, or
 *     localStorage metadata (+ inline TXT) on mobile/web.
 *  2. User's own Google Drive «Rukn/books» (rukn-drive.js): private
 *     books upload automatically once connected.
 *  3. Community: a catalog JSON URL (free hosting: GitHub Pages /
 *     Drive public file) and/or the optional Supabase backend
 *     (supabase/migrations/*_rukn_books.sql) where submissions land in
 *     the owner's approval queue with RLS-enforced moderation.
 * With neither community source configured, sharing still records the
 * pending submission locally and the UI says publishing needs the
 * one-time backend setup (docs/BOOKS.md) — no fake server. */

import * as bridge from './bridge.js';
import { getConfig, getStatus } from './sync-client.js';
import { parseCatalog, httpsUrl, BOOK_FORMATS, bookToRow, rowToBook } from './books-core.js';

const LOCAL_KEY = 'rukn-user-books-v1';
const TXT_KEY = 'rukn-user-books-txt-v1';
const CATALOG_CACHE_KEY = 'rukn-books-catalog-cache-v1';
const FOLDERS_KEY = 'rukn-user-book-folders-v1';
const COMMUNITY_FOLDERS_KEY = 'rukn-community-book-folders-v1';
const NOTIFICATIONS_KEY = 'rukn-books-notifications-v1';
const SEEN_STATUS_KEY = 'rukn-books-seen-status-v1';

const store = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
    set(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(value));
        } catch (_) { /* quota */ }
    },
};

export const desktopStore = () => bridge.books?.available();

export async function listLocalBooks() {
    if (desktopStore()) return bridge.books.list();
    const books = store.get(LOCAL_KEY, []);
    const texts = store.get(TXT_KEY, {});
    return (Array.isArray(books) ? books : []).map((b) => ({
        ...b, downloaded: Boolean(b.localFile || texts[b.id]),
    }));
}

export async function saveLocalBook(book) {
    if (desktopStore()) return bridge.books.upsert(book);
    const books = store.get(LOCAL_KEY, []);
    const at = books.findIndex((b) => b.id === book.id);
    if (at >= 0) books[at] = book; else books.unshift(book);
    store.set(LOCAL_KEY, books);
    return book;
}

export async function removeLocalBook(id) {
    if (desktopStore()) return bridge.books.remove(id);
    store.set(LOCAL_KEY, store.get(LOCAL_KEY, []).filter((b) => b.id !== id));
    const texts = store.get(TXT_KEY, {});
    delete texts[id];
    store.set(TXT_KEY, texts);
    return true;
}

export async function readBookText(book) {
    if (desktopStore()) return bridge.books.text(book.id);
    const texts = store.get(TXT_KEY, {});
    if (texts[book.id]) return texts[book.id];
    throw new Error('نص الكتاب مش متخزن على الجهاز ده — نزّله الأول');
}

export async function readBookBytes(book) {
    if (desktopStore()) {
        const bytes = await bridge.books.bytes(book.id);
        return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    }
    const texts = store.get(TXT_KEY, {});
    if (texts[book.id]) return new TextEncoder().encode(texts[book.id]);
    throw new Error('ملف الكتاب مش متخزن على الجهاز ده — نزّله الأول');
}

/* Save downloaded/restored bytes into the local store. */
export async function writeBookBytes(book, bytes) {
    if (desktopStore()) {
        const out = await bridge.books.write({ id: book.id, format: book.format, bytes: Array.from(bytes) });
        return { ...book, localFile: out.localFile, sizeBytes: out.sizeBytes, sha256: out.sha256 || book.sha256 };
    }
    if (book.format === 'txt' && bytes.length <= 2 * 1024 * 1024) {
        const texts = store.get(TXT_KEY, {});
        texts[book.id] = new TextDecoder().decode(bytes);
        store.set(TXT_KEY, texts);
        return { ...book, localFile: `${book.id}.txt`, sizeBytes: bytes.length };
    }
    const e = new Error('على الموبايل/المتصفح التخزين المحلي للنصوص بس دلوقتي — الكتاب ده يتنزّل على الكمبيوتر');
    e.code = 'no-file-store';
    throw e;
}

export async function listLocalFolders() {
    if (desktopStore()) return bridge.books.foldersList();
    const folders = store.get(FOLDERS_KEY, []);
    return Array.isArray(folders) ? folders : [];
}

export async function saveLocalFolder(folder) {
    if (desktopStore()) return bridge.books.folderUpsert(folder);
    const folders = store.get(FOLDERS_KEY, []);
    const at = folders.findIndex((f) => f.id === folder.id);
    if (at >= 0) folders[at] = folder; else folders.push(folder);
    store.set(FOLDERS_KEY, folders);
    return folder;
}

export async function removeLocalFolder(id) {
    if (desktopStore()) return bridge.books.folderRemove(id);
    store.set(FOLDERS_KEY, store.get(FOLDERS_KEY, []).filter((f) => f.id !== id));
    const books = store.get(LOCAL_KEY, []).map((b) => (b.folderId === id ? { ...b, folderId: '', folderName: '' } : b));
    store.set(LOCAL_KEY, books);
    return true;
}

/* Owner-managed community shelves. Seeded from READY_FOLDERS on first
 * use; the owner can rename/recolor/reorder/add/remove them and the
 * result is published inside the catalog JSON. */
export function listCommunityFolders(seed = []) {
    const saved = store.get(COMMUNITY_FOLDERS_KEY);
    if (Array.isArray(saved) && saved.length) return saved;
    return seed;
}
export function saveCommunityFolders(folders) {
    store.set(COMMUNITY_FOLDERS_KEY, folders);
    return folders;
}

export function listBookNotifications() {
    const list = store.get(NOTIFICATIONS_KEY, []);
    return Array.isArray(list) ? list : [];
}
export function saveBookNotifications(list) {
    store.set(NOTIFICATIONS_KEY, (list || []).slice(0, 50));
}
export function seenBookStatuses() { return store.get(SEEN_STATUS_KEY, {}) || {}; }
export function saveSeenBookStatuses(seen) { store.set(SEEN_STATUS_KEY, seen); }

/* ---- community catalog JSON ---- */

export function catalogUrl(settings) {
    let env = '';
    try { env = import.meta.env?.VITE_RUKN_BOOKS_CATALOG_URL || ''; } catch (_) { /* node */ }
    return httpsUrl(env) || httpsUrl(settings?.books_catalog_url);
}

export async function fetchCatalog(url, { fetchImpl = fetch } = {}) {
    const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`الكتالوج رجّع HTTP ${res.status}`);
    const parsed = parseCatalog(await res.json());
    store.set(CATALOG_CACHE_KEY, { url, at: new Date().toISOString(), ...parsed });
    return parsed;
}

export function cachedCatalog(url) {
    const cached = store.get(CATALOG_CACHE_KEY);
    return cached && cached.url === url ? cached : null;
}

/* Download an approved community book file (https only, size-capped
 * by the caller against the catalog metadata). */
export async function downloadCommunityBook(book, { fetchImpl = fetch } = {}) {
    const url = httpsUrl(book.downloadUrl);
    if (!url) {
        const e = new Error('الكتاب ده معتمد بس ملفه لسه ما اترفعش على رابط تنزيل — صاحب المكتبة لسه بيجهّزه');
        e.code = 'no-download-url';
        throw e;
    }
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`تنزيل الكتاب رجّع HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!BOOK_FORMATS.includes(book.format) || bytes.length === 0) throw new Error('ملف الكتاب فاضي أو صيغته غلط');
    const saved = await writeBookBytes({ ...book, source: 'community' }, bytes);
    const record = { ...saved, downloaded: true, downloads: (Number(book.downloads) || 0) + 1 };
    await saveLocalBook(record);
    return record;
}

/* ---- optional Supabase backend (approval queue + reports) ---- */

async function supabaseSession() {
    try {
        if (bridge.sync?.available()) return await bridge.sync.sessionGet();
    } catch (_) { /* fall through */ }
    return store.get('rukn-sync-session-v1');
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

export { bookToRow, rowToBook } from './books-core.js';

/* Submit to the owner's approval queue. Requires sign-in; RLS forces
 * status pending/private — approval is moderator-only server-side. */
export async function submitToBackend(book, { fetchImpl = fetch } = {}) {
    const user = currentUser();
    if (!user?.id) { const e = new Error('سجّل دخول الأول عشان تشارك كتاب'); e.code = 'signed-out'; throw e; }
    const rows = await rest('rukn_books', {
        method: 'POST', fetchImpl, prefer: 'return=representation,resolution=merge-duplicates',
        body: bookToRow(book, user.id),
    });
    return rows?.[0] ? rowToBook(rows[0]) : book;
}

export async function fetchApprovedFromBackend({ fetchImpl = fetch } = {}) {
    const rows = await rest('rukn_books?status=eq.approved&select=*&order=decided_at.desc&limit=500', { fetchImpl });
    return (rows || []).map(rowToBook);
}

export async function fetchMyBackendBooks({ fetchImpl = fetch } = {}) {
    const user = currentUser();
    if (!user?.id) return [];
    const rows = await rest(`rukn_books?owner_id=eq.${encodeURIComponent(user.id)}&select=*&order=created_at.desc`, { fetchImpl });
    return (rows || []).map(rowToBook);
}

/* Moderation queue: only returns rows when RLS says this user is a
 * moderator (rukn_moderators). Everyone else gets an empty queue. */
export async function fetchModerationQueue({ fetchImpl = fetch } = {}) {
    const user = currentUser();
    if (!user?.id) return { isModerator: false, pending: [], reports: [] };
    const mods = await rest(`rukn_moderators?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`, { fetchImpl })
        .catch(() => []);
    if (!mods?.length) return { isModerator: false, pending: [], reports: [] };
    const [pending, reports] = await Promise.all([
        rest('rukn_books?status=eq.pending&select=*&order=submitted_at.asc&limit=200', { fetchImpl }),
        rest('rukn_book_reports?state=eq.open&select=*&order=created_at.asc&limit=200', { fetchImpl }).catch(() => []),
    ]);
    return { isModerator: true, pending: (pending || []).map(rowToBook), reports: reports || [] };
}

export async function moderateBackendBook(id, status, { note = '', downloadUrl = '', destination = null, fetchImpl = fetch } = {}) {
    const rows = await rest(`rukn_books?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH', fetchImpl, prefer: 'return=representation',
        body: {
            status, decision_note: note || null,
            decided_at: new Date().toISOString(),
            ...(downloadUrl ? { download_url: httpsUrl(downloadUrl) || null } : {}),
            ...(destination ? {
                community_folder_id: destination.folderId || null,
                community_folder_name: destination.folderName || null,
            } : {}),
        },
    });
    return rows?.[0] ? rowToBook(rows[0]) : null;
}

export async function resolveBackendReport(id, state, { fetchImpl = fetch } = {}) {
    await rest(`rukn_book_reports?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH', fetchImpl, body: { state },
    });
    return true;
}

export async function reportToBackend(book, { reason, note, fetchImpl = fetch } = {}) {
    const user = currentUser();
    if (!user?.id) { const e = new Error('سجّل دخول الأول عشان تبلّغ'); e.code = 'signed-out'; throw e; }
    await rest('rukn_book_reports', {
        method: 'POST', fetchImpl,
        body: { book_id: book.id, reporter_id: user.id, reason, note: note || null },
    });
    return true;
}
