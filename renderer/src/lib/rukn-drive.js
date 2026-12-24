/* Rukn folder in the user's OWN Google Drive (visible, theirs).
 *
 * Mohamed's layout — one folder the app creates automatically:
 *   My Drive/Rukn/
 *     books/   the user's private books (PDF/EPUB/TXT) + books-index.json
 *     sync/    rukn-sync.json (settings, khatma, adhkar counters, …)
 *
 * Scope drive.file (non-sensitive): Rukn only sees files IT created,
 * never the rest of the Drive. The connect flow also asks drive.appdata
 * so the hidden tier-2 sync (drive-client.js) shares this one Google
 * connection and session vault — one prompt, both work.
 *
 * OAuth: PKCE public client, no secret anywhere. Needs the one-time
 * free setup in docs/BOOKS.md: a Google OAuth client ID (Desktop)
 * from the project owner, build-time VITE_GOOGLE_DRIVE_CLIENT_ID or
 * pasted in Settings. Without it the UI explains the setup instead of
 * faking a connection. Uploads count against the user's own Drive
 * quota (15GB free, shared with Gmail/Photos). */

import * as bridge from './bridge.js';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_ROOT_FOLDER = 'Rukn';
export const DRIVE_BOOKS_FOLDER = 'books';
export const DRIVE_SYNC_FOLDER = 'sync';
export const DRIVE_BOOKS_INDEX = 'books-index.json';
export const DRIVE_SYNC_FILE = 'rukn-sync.json';

const CONFIG_KEY = 'rukn-drive-config-v1'; /* shared with drive-client.js */
const SESSION_KEY = 'rukn-drive-session-v1'; /* shared vault fallback */
const FOLDERS_KEY = 'rukn-drive-folders-v1';
const VERIFIER_KEY = 'rukn-drive-books-pkce-v1';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const store = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
    set(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(value));
        } catch (_) { /* degrade quietly */ }
    },
};

export function getDriveClientConfig() {
    try {
        const envId = import.meta.env?.VITE_GOOGLE_DRIVE_CLIENT_ID || '';
        if (envId) return { clientId: envId, source: 'build' };
    } catch (_) { /* node */ }
    const saved = store.get(CONFIG_KEY);
    return saved?.clientId ? { clientId: saved.clientId, source: 'user' } : null;
}

export function saveDriveClientConfig(clientId) {
    const id = String(clientId || '').trim();
    if (!/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(id)) {
        return { ok: false, error: 'Client ID شكله غلط — لازم ينتهي بـ apps.googleusercontent.com' };
    }
    store.set(CONFIG_KEY, { clientId: id });
    return { ok: true };
}

let sessionCache;
async function loadSession() {
    if (sessionCache !== undefined) return sessionCache;
    try {
        sessionCache = bridge.sync?.vaultGet ? await bridge.sync.vaultGet('drive') : store.get(SESSION_KEY);
    } catch (_) { sessionCache = store.get(SESSION_KEY); }
    return sessionCache || null;
}
async function saveSession(session) {
    sessionCache = session || null;
    try {
        if (bridge.sync?.vaultSet) await bridge.sync.vaultSet('drive', session || null);
        else store.set(SESSION_KEY, session || null);
    } catch (_) { store.set(SESSION_KEY, session || null); }
    emit();
}

export function ruknDriveStatus() {
    const config = getDriveClientConfig();
    const session = sessionCache || null;
    const scope = String(session?.scope || '');
    return {
        configured: Boolean(config),
        connected: Boolean(session?.refresh_token || session?.access_token),
        /* books need drive.file; an appdata-only connection (tier-2
         * card) must reconnect once to add it */
        booksReady: Boolean(session) && (scope.includes('drive.file') || !scope),
        email: session?.email || '',
        folders: store.get(FOLDERS_KEY),
    };
}
function emit() {
    try { window.dispatchEvent(new CustomEvent('rukn:drive-books-status', { detail: ruknDriveStatus() })); } catch (_) { /* node */ }
}
export async function initRuknDrive() { await loadSession(); emit(); return ruknDriveStatus(); }
export function forgetDriveFolders() { store.set(FOLDERS_KEY, null); emit(); }

/* ---- OAuth PKCE (Google, drive.file + drive.appdata) ---- */
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokenRequest(body) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body).toString(),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
        const e = new Error(json?.error_description || json?.error || `HTTP ${res.status}`);
        e.status = res.status;
        e.code = 'auth';
        throw e;
    }
    return json;
}

/* Prompt flow: «وصّل Google Drive» → system browser consent → the app
 * creates My Drive/Rukn/{books,sync} immediately, so the user sees the
 * folder in their Drive and books upload there automatically after. */
export async function connectRuknDrive() {
    const config = getDriveClientConfig();
    if (!config) {
        const e = new Error('unconfigured');
        e.code = 'unconfigured';
        throw e;
    }
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    store.set(VERIFIER_KEY, { verifier, at: Date.now() });
    const authorize = (redirectUri) => 'https://accounts.google.com/o/oauth2/v2/auth'
        + `?client_id=${encodeURIComponent(config.clientId)}`
        + `&redirect_uri=${encodeURIComponent(redirectUri)}`
        + '&response_type=code'
        + `&scope=${encodeURIComponent(`${DRIVE_FILE_SCOPE} ${DRIVE_APPDATA_SCOPE} openid email`)}`
        + `&code_challenge=${challenge}&code_challenge_method=S256`
        + '&access_type=offline&prompt=consent';

    let code = null;
    let redirectUri = null;
    if (bridge.sync?.available()) {
        const out = await bridge.sync.oauth(authorize('__RUKN_REDIRECT_URI__'));
        code = out?.code || null;
        redirectUri = out?.redirectUri || null;
        if (out?.error) { const e = new Error(out.error); e.code = 'oauth'; throw e; }
    } else if (typeof window !== 'undefined' && window.__RUKN_MOBILE__) {
        redirectUri = 'rukn://auth/callback';
        code = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { cleanup(); reject(Object.assign(new Error('timeout'), { code: 'timeout' })); }, 180_000);
            const onCb = (ev) => {
                try { const u = new URL(ev.detail?.url || ''); cleanup(); resolve(u.searchParams.get('code')); }
                catch (_) { /* not ours */ }
            };
            const cleanup = () => { clearTimeout(timer); window.removeEventListener('rukn:auth-callback', onCb); };
            window.addEventListener('rukn:auth-callback', onCb);
            bridge.openExternal(authorize(redirectUri)).catch((e) => { cleanup(); reject(e); });
        });
    } else {
        window.location.href = authorize(`${window.location.origin}${window.location.pathname}`);
        return { redirecting: true };
    }
    if (!code) { const e = new Error('no code returned'); e.code = 'oauth'; throw e; }
    const tok = await tokenRequest({
        client_id: config.clientId, code, code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri || `${window.location.origin}${window.location.pathname}`,
    });
    store.set(VERIFIER_KEY, null);
    const session = {
        access_token: tok.access_token,
        refresh_token: tok.refresh_token || '',
        scope: tok.scope || `${DRIVE_FILE_SCOPE} ${DRIVE_APPDATA_SCOPE}`,
        expires_at: Math.floor(Date.now() / 1000) + (Number(tok.expires_in) || 3600),
        email: '',
    };
    await saveSession(session);
    try {
        const me = await driveApi('/about?fields=user(emailAddress)');
        session.email = me?.user?.emailAddress || '';
        await saveSession(session);
    } catch (_) { /* email is cosmetic */ }
    const folders = await ensureFolderTree();
    emit();
    return { ...ruknDriveStatus(), folders };
}

export async function freshDriveToken() {
    const config = getDriveClientConfig();
    const session = await loadSession();
    if (!config || !session) return null;
    if (session.access_token && Number(session.expires_at || 0) * 1000 > Date.now() + 60_000) {
        return session.access_token;
    }
    if (!session.refresh_token) return null;
    const tok = await tokenRequest({
        client_id: config.clientId, refresh_token: session.refresh_token, grant_type: 'refresh_token',
    });
    await saveSession({
        ...session,
        access_token: tok.access_token,
        scope: tok.scope || session.scope || '',
        expires_at: Math.floor(Date.now() / 1000) + (Number(tok.expires_in) || 3600),
    });
    return tok.access_token;
}

/* ---- Drive REST (fetch + token injectable for tests) ---- */

async function driveFetch(fetchImpl, token, url, opts = {}) {
    const res = await fetchImpl(url, {
        ...opts,
        headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
    });
    if (res.status === 401 || res.status === 403) {
        const e = new Error('صلاحية Drive انتهت أو ناقصة — وصّل Google Drive تاني وعلّم على صلاحية الملفات');
        e.code = 'drive-auth';
        e.status = res.status;
        throw e;
    }
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        const e = new Error(`Drive HTTP ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
        e.code = 'drive-http';
        e.status = res.status;
        throw e;
    }
    return res;
}

async function driveApi(path) {
    const token = await freshDriveToken();
    if (!token) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const res = await driveFetch(fetch, token, `${API}${path}`);
    return res.json();
}

const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export async function findChild({ token, fetchImpl = fetch, parentId = 'root', name, folder = false }) {
    const mime = folder ? " and mimeType='application/vnd.google-apps.folder'" : '';
    const query = `name='${q(name)}' and '${q(parentId)}' in parents and trashed=false${mime}`;
    const url = `${API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType,size,modifiedTime)&pageSize=10`;
    const res = await driveFetch(fetchImpl, token, url);
    const data = await res.json();
    return (data.files && data.files[0]) || null;
}

export async function createFolder({ token, fetchImpl = fetch, parentId = 'root', name }) {
    const res = await driveFetch(fetchImpl, token, `${API}/files?fields=id,name`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] }),
    });
    return res.json();
}

async function ensureFolder(args, parentId, name) {
    const found = await findChild({ ...args, parentId, name, folder: true });
    if (found) return found.id;
    const created = await createFolder({ ...args, parentId, name });
    return created.id;
}

/* Rukn/ + Rukn/books + Rukn/sync — created once, then cached. */
export async function ensureFolderTree({ token = null, fetchImpl = fetch, useCache = true } = {}) {
    if (useCache) {
        const cached = store.get(FOLDERS_KEY);
        if (cached?.rootId && cached?.booksId && cached?.syncId) return cached;
    }
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const args = { token: tk, fetchImpl };
    const rootId = await ensureFolder(args, 'root', DRIVE_ROOT_FOLDER);
    const booksId = await ensureFolder(args, rootId, DRIVE_BOOKS_FOLDER);
    const syncId = await ensureFolder(args, rootId, DRIVE_SYNC_FOLDER);
    const folders = { rootId, booksId, syncId, at: new Date().toISOString() };
    store.set(FOLDERS_KEY, folders);
    emit();
    return folders;
}

/* Resumable upload session (works for big PDFs). */
export async function uploadFile({ token, fetchImpl = fetch, folderId, name, mimeType, bytes, existingId = '' }) {
    const metadata = existingId ? { name } : { name, parents: [folderId] };
    const initUrl = existingId
        ? `${UPLOAD_API}/files/${encodeURIComponent(existingId)}?uploadType=resumable&fields=id,name,size`
        : `${UPLOAD_API}/files?uploadType=resumable&fields=id,name,size`;
    const init = await driveFetch(fetchImpl, token, initUrl, {
        method: existingId ? 'PATCH' : 'POST',
        headers: {
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': mimeType || 'application/octet-stream',
            'X-Upload-Content-Length': String(bytes.byteLength ?? bytes.length ?? 0),
        },
        body: JSON.stringify(metadata),
    });
    const sessionUrl = init.headers.get('location') || init.headers.get('Location');
    if (!sessionUrl) {
        const e = new Error('Drive ما بدأش جلسة الرفع');
        e.code = 'drive-upload';
        throw e;
    }
    const put = await driveFetch(fetchImpl, token, sessionUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType || 'application/octet-stream' },
        body: bytes,
    });
    return put.json();
}

export async function downloadFile({ token, fetchImpl = fetch, fileId }) {
    const res = await driveFetch(fetchImpl, token, `${API}/files/${encodeURIComponent(fileId)}?alt=media`);
    return new Uint8Array(await res.arrayBuffer());
}

export async function listFolder({ token, fetchImpl = fetch, folderId }) {
    const query = `'${q(folderId)}' in parents and trashed=false`;
    const url = `${API}/files?q=${encodeURIComponent(query)}`
        + '&fields=files(id,name,mimeType,size,modifiedTime,md5Checksum)&pageSize=1000&orderBy=name';
    const res = await driveFetch(fetchImpl, token, url);
    const data = await res.json();
    return data.files || [];
}

export async function deleteDriveFile({ token, fetchImpl = fetch, fileId }) {
    await driveFetch(fetchImpl, token, `${API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    return true;
}

export async function uploadJson({ token, fetchImpl = fetch, folderId, name, data }) {
    const existing = await findChild({ token, fetchImpl, parentId: folderId, name });
    const bytes = new TextEncoder().encode(JSON.stringify(data, null, 2));
    return uploadFile({
        token, fetchImpl, folderId, name,
        mimeType: 'application/json', bytes, existingId: existing?.id || '',
    });
}

export async function downloadJson({ token, fetchImpl = fetch, folderId, name }) {
    const existing = await findChild({ token, fetchImpl, parentId: folderId, name });
    if (!existing) return null;
    const bytes = await downloadFile({ token, fetchImpl, fileId: existing.id });
    return JSON.parse(new TextDecoder().decode(bytes));
}

/* Upload one private book into Rukn/books; returns the Drive ref to
 * store on the book record. Token defaults to the connected session. */
export async function uploadBookToDrive({ book, bytes, token = null, fetchImpl = fetch }) {
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const folders = await ensureFolderTree({ token: tk, fetchImpl });
    const name = `${book.id}-${book.fileName || `${book.title}.${book.format}`}`.slice(0, 220);
    const uploaded = await uploadFile({
        token: tk, fetchImpl, folderId: folders.booksId, name,
        mimeType: book.format === 'pdf' ? 'application/pdf'
            : book.format === 'epub' ? 'application/epub+zip' : 'text/plain',
        bytes, existingId: book.drive?.fileId || '',
    });
    return { fileId: uploaded.id, folderId: folders.booksId, uploadedAt: new Date().toISOString() };
}

export async function downloadBookFromDrive({ book, token = null, fetchImpl = fetch }) {
    const tk = token || await freshDriveToken();
    if (!tk || !book?.drive?.fileId) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    return downloadFile({ token: tk, fetchImpl, fileId: book.drive.fileId });
}

export async function uploadBooksIndex({ books, token = null, fetchImpl = fetch }) {
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const folders = await ensureFolderTree({ token: tk, fetchImpl });
    const index = {
        format: 'rukn-books-index', version: 1, updatedAt: new Date().toISOString(),
        books: (books || []).map((b) => ({
            id: b.id, title: b.title, author: b.author, category: b.category,
            description: b.description, coverColor: b.coverColor, format: b.format,
            fileName: b.fileName, sizeBytes: b.sizeBytes, sha256: b.sha256,
            status: b.status, driveFileId: b.drive?.fileId || '',
        })),
    };
    return uploadJson({ token: tk, fetchImpl, folderId: folders.booksId, name: DRIVE_BOOKS_INDEX, data: index });
}

/* Sync items (settings/khatma/…) into Rukn/sync/rukn-sync.json — the
 * same Rukn folder as the books. The payload is built by sync-core's
 * allowlist; this only moves the bytes. */
export async function uploadSyncPayload({ payload, token = null, fetchImpl = fetch }) {
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const folders = await ensureFolderTree({ token: tk, fetchImpl });
    return uploadJson({ token: tk, fetchImpl, folderId: folders.syncId, name: DRIVE_SYNC_FILE, data: payload });
}

export const DRIVE_BACKUP_FILE = 'rukn-backup.json';

/* Auto-backup: the full rukn-backup payload into Rukn/sync, beside
 * the sync file and one level above the books. Same folder, user's
 * own Drive, counts against their quota (kilobytes). */
export async function uploadBackupToDrive({ payload, token = null, fetchImpl = fetch }) {
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const folders = await ensureFolderTree({ token: tk, fetchImpl });
    return uploadJson({ token: tk, fetchImpl, folderId: folders.syncId, name: DRIVE_BACKUP_FILE, data: payload });
}

export async function downloadBackupFromDrive({ token = null, fetchImpl = fetch } = {}) {
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const folders = await ensureFolderTree({ token: tk, fetchImpl });
    return downloadJson({ token: tk, fetchImpl, folderId: folders.syncId, name: DRIVE_BACKUP_FILE });
}

export async function downloadSyncPayload({ token = null, fetchImpl = fetch }) {
    const tk = token || await freshDriveToken();
    if (!tk) { const e = new Error('not connected'); e.code = 'drive-auth'; throw e; }
    const folders = await ensureFolderTree({ token: tk, fetchImpl });
    return downloadJson({ token: tk, fetchImpl, folderId: folders.syncId, name: DRIVE_SYNC_FILE });
}
