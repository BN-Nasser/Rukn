/* Rukn 1.1.16 — Google Drive-backed books (owner uploads).
 * Pure helpers, no I/O, testable in plain node. The main process
 * (electron/services/drive.service.mjs) does the OAuth + Drive API
 * calls; this module only builds URLs, validates the public manifest
 * and decides what the UI may show.
 *
 * Design (MOHAMED's order): HE uploads the books himself. The app has
 * an owner-only Settings section (visible only on his main account)
 * where he connects the Drive account he chooses. Uploaded files are
 * set PUBLIC on his Drive, and a small public manifest file
 * (rukn-drive-books.json) on the same Drive lists every uploaded book
 * (bookId -> Drive file id). Any user of the app downloads the book
 * from his Drive through that public link. The manifest file id ships
 * in the bundled renderer/src/lib/drive-books.json after the first
 * upload (he sends the id to Rafiq once); until then only his own
 * device knows it (stored in local settings).
 */

export const DRIVE_MANIFEST_NAME = 'rukn-drive-books.json';
export const DRIVE_BOOK_EXTS = ['.pdf', '.epub'];

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
export const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
/* Least-privilege scope: only files this app creates. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

/* Public download URL for a Drive file (works for files shared as
 * "anyone with the link"). The usercontent host serves the file
 * directly; the classic drive.google.com/uc endpoint is the fallback. */
export function driveFileDownloadUrl(fileId) {
    return 'https://drive.usercontent.google.com/download?id=' + encodeURIComponent(String(fileId || '')) + '&export=download&confirm=t';
}

export function driveFileDownloadUrlFallback(fileId) {
    return 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(String(fileId || ''));
}

export function driveFileViewUrl(fileId) {
    return 'https://drive.google.com/file/d/' + encodeURIComponent(String(fileId || '')) + '/view';
}

/* The public manifest is itself a Drive file: same download URL. */
export function manifestDownloadUrl(manifestFileId) {
    return driveFileDownloadUrl(manifestFileId);
}

const cleanStr = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/* Validate the public manifest. Shape:
 *   { ownerEmail, updatedAt, books: [{ bookId, title, driveFileId,
 *     fileName, sizeMB, uploadedAt }] }
 * Returns { ok, manifest, errors }. Bad entries are dropped, never
 * trusted blindly — the manifest is a public file anyone can read. */
export function validateManifest(data) {
    const errors = [];
    const raw = data && typeof data === 'object' ? data : {};
    const ownerEmail = cleanStr(raw.ownerEmail, 200).toLowerCase();
    const books = [];
    const seen = new Set();
    for (const b of Array.isArray(raw.books) ? raw.books : []) {
        if (!b || typeof b !== 'object') { errors.push('entry-not-object'); continue; }
        const bookId = cleanStr(b.bookId, 100);
        const driveFileId = cleanStr(b.driveFileId, 200);
        const fileName = cleanStr(b.fileName, 300);
        if (!bookId || !driveFileId || !fileName) { errors.push('bad-entry:' + (bookId || '?')); continue; }
        if (seen.has(bookId)) { errors.push('duplicate-book:' + bookId); continue; }
        seen.add(bookId);
        books.push({
            bookId,
            title: cleanStr(b.title, 200),
            driveFileId,
            fileName,
            sizeMB: Number(b.sizeMB) || 0,
            uploadedAt: Number(b.uploadedAt) || 0,
        });
    }
    return {
        ok: errors.length === 0,
        manifest: { ownerEmail, updatedAt: Number(raw.updatedAt) || 0, books },
        errors,
    };
}

/* Manifest -> { bookId: { driveFileId, fileName, sizeMB, title } } */
export function driveMapFromManifest(manifest) {
    const out = {};
    const list = manifest && Array.isArray(manifest.books) ? manifest.books : [];
    for (const b of list) {
        if (b && b.bookId && b.driveFileId) {
            out[b.bookId] = { driveFileId: b.driveFileId, fileName: b.fileName || '', sizeMB: Number(b.sizeMB) || 0, title: b.title || '' };
        }
    }
    return out;
}

/* Attach the Drive file (if any) to each catalog book. Returns new
 * objects; the catalog itself is never mutated. */
export function applyDriveMap(books, driveMap) {
    const map = driveMap && typeof driveMap === 'object' ? driveMap : {};
    return (Array.isArray(books) ? books : []).map((b) => {
        if (!b || !map[b.id]) return b;
        return { ...b, driveFile: map[b.id] };
    });
}

/* Signed-in account email from the account profile
 * ({ provider, user: { id, email, name, ... } }). Defensive: the
 * account rework may shape the user object differently. */
export function getAccountEmail(profile) {
    if (!profile || typeof profile !== 'object') return '';
    const u = profile.user || profile;
    const email = (u && (u.email || u.emailAddress)) || '';
    return String(email).trim().toLowerCase();
}

/* Owner gating: the owner-only Settings section (and the upload icon)
 * show only when the signed-in account IS the owner account recorded
 * in the manifest / settings. Empty on either side means "not the
 * owner" — never show owner controls to a guest. */
export function isOwnerAccount(signedInEmail, ownerEmail) {
    const a = String(signedInEmail || '').trim().toLowerCase();
    const b = String(ownerEmail || '').trim().toLowerCase();
    return Boolean(a && b && a === b);
}

/* Safe file name for the uploaded copy on Drive: no path separators,
 * no control characters, max 200 chars, keeps the extension. */
export function normalizeDriveFileName(name) {
    const base = String(name || '').split(/[\\/]/).pop().trim().slice(0, 200);
    return base.replace(/[<>:"|?*\x00-\x1f]/g, '_');
}

export function isAllowedBookFile(name) {
    const lower = String(name || '').toLowerCase();
    return DRIVE_BOOK_EXTS.some((ext) => lower.endsWith(ext));
}

/* Build the manifest entry for one uploaded book. */
export function manifestEntryForUpload({ bookId, title, driveFileId, fileName, sizeMB }) {
    return {
        bookId: String(bookId || ''),
        title: String(title || ''),
        driveFileId: String(driveFileId || ''),
        fileName: normalizeDriveFileName(fileName),
        sizeMB: Number(sizeMB) || 0,
        uploadedAt: Date.now(),
    };
}
