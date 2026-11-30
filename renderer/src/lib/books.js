/* Rukn 1.1.8 — «كتب»: pure helpers for the Books tab.
 * No imports, no I/O, testable in plain node.
 *
 * Built-in books come from resources/data/books.json (metadata only — the
 * PDF is downloaded on demand from the book's public source URL and stored
 * in local user data). User-added books live in the main-process
 * custom-content store (type 'book', see custom-content.js).
 *
 * A built-in book:
 *   { id, title, author, description, category, source, sourceUrl,
 *     files: [{ name, label?, url, sizeMB }] }
 * A downloaded-file record (from the main process):
 *   { [bookId]: { files: [{ name, bytes }], downloadedAt } }
 * Download state per book: 'not-downloaded' | 'partial' | 'downloaded'. */

export const DOWNLOAD_STATES = ['not-downloaded', 'partial', 'downloaded', 'metadata-only'];

export const MAX_BOOK_TITLE_LEN = 200;
export const MAX_BOOK_AUTHOR_LEN = 200;
export const MAX_BOOK_DESC_LEN = 2000;

const cleanStr = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function isHttpUrl(u) {
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(String(u || ''));
}

/* Validate a file-level TOC: [{ title, page }], same shape as the
 * optional manual TOC on user-added books. Invalid entries are dropped. */
export function validateFileToc(toc) {
    if (!Array.isArray(toc)) return [];
    const out = [];
    for (const e of toc.slice(0, 200)) {
        if (!e || typeof e !== 'object') continue;
        const title = cleanStr(e.title, 200);
        const page = Math.floor(Number(e.page) || 0);
        if (title && page >= 1) out.push({ title, page });
    }
    return out;
}

/* Validate one book entry. A book is downloadable when it has >= 1 file
 * (https archive.org URL, size > 0); a book with no files is metadata-only
 * and MUST have a buyUrl (Amazon search for "title author" — never a
 * guessed product page). Returns the normalized book or null. */
function validateBookEntry(b, seen, errors, ctx) {
    if (!b || typeof b !== 'object') { errors.push('entry-not-object'); return null; }
    const id = cleanStr(b.id, 100);
    const title = cleanStr(b.title, MAX_BOOK_TITLE_LEN);
    const author = cleanStr(b.author, MAX_BOOK_AUTHOR_LEN);
    const description = cleanStr(b.description, MAX_BOOK_DESC_LEN);
    if (!id) { errors.push('missing-id'); return null; }
    if (seen.has(id)) { errors.push('duplicate-id:' + id); return null; }
    seen.add(id);
    if (!title) { errors.push('missing-title:' + id); return null; }
    const files = (Array.isArray(b.files) ? b.files : []).map((f) => ({
        name: cleanStr(f && f.name, 300),
        label: cleanStr(f && f.label, 100),
        url: String((f && f.url) || ''),
        sizeMB: Number(f && f.sizeMB) || 0,
        pages: Number(f && f.pages) || 0,
        /* Optional TOC for this file, taken from the PDF's own
         * outline (verified, never invented) — e.g. Nawawi's 6
         * entries. Shown in the reader's TOC drawer. */
        toc: validateFileToc(f && f.toc),
    })).filter((f) => f.name && isHttpUrl(f.url));
    const buyUrl = isHttpUrl(b.buyUrl) ? String(b.buyUrl) : '';
    if (!files.length && !buyUrl) { errors.push('no-download-files-no-buy:' + id); return null; }
    return {
        id, title, author, description,
        category: cleanStr(b.category, 100),
        source: cleanStr(b.source, 100),
        sourceUrl: isHttpUrl(b.sourceUrl) ? String(b.sourceUrl) : '',
        buyUrl,
        files,
        folderId: ctx.folderId || '',
        folderTitle: ctx.folderTitle || '',
        subfolderId: ctx.subfolderId || '',
        subfolderTitle: ctx.subfolderTitle || '',
        authorId: ctx.authorId || '',
        authorName: ctx.authorName || '',
    };
}

/** Validate the bundled catalog. Accepts both shapes:
 *  - v1 (flat): { books: [...] } — legacy, folder fields stay empty.
 *  - v2 (hierarchical, 1.1.9): { folders: [{ id, title, description?,
 *    authors: [{ id, name, books: [...] }], subfolders: [{ id, title,
 *    description?, authors: [...] }] }] }.
 * Returns { ok, books, folders, errors }. `books` is the flat list (every
 * book carries its folder/author fields); `folders` is the normalized
 * navigation structure. */
export function validateBooksCatalog(data) {
    const errors = [];
    const raw = data && typeof data === 'object' ? data : {};
    const books = [];
    const seen = new Set();
    const folders = [];
    if (Array.isArray(raw.folders)) {
        const seenFolder = new Set();
        for (const f of raw.folders) {
            if (!f || typeof f !== 'object') { errors.push('folder-not-object'); continue; }
            const fid = cleanStr(f.id, 100);
            const ftitle = cleanStr(f.title, 200);
            if (!fid || seenFolder.has(fid)) { errors.push('bad-folder-id:' + (fid || '?')); continue; }
            seenFolder.add(fid);
            if (!ftitle) { errors.push('missing-folder-title:' + fid); continue; }
            const norm = {
                id: fid, title: ftitle, description: cleanStr(f.description, 500),
                authors: [], subfolders: [], bookCount: 0,
            };
            const walkAuthors = (authors, subId, subTitle) => {
                const out = [];
                for (const a of Array.isArray(authors) ? authors : []) {
                    if (!a || typeof a !== 'object') { errors.push('author-not-object'); continue; }
                    const aid = cleanStr(a.id, 100);
                    const aname = cleanStr(a.name, 200);
                    if (!aid || !aname) { errors.push('bad-author:' + (aid || '?')); continue; }
                    const ctx = { folderId: fid, folderTitle: ftitle, subfolderId: subId, subfolderTitle: subTitle, authorId: aid, authorName: aname };
                    const abooks = [];
                    for (const b of Array.isArray(a.books) ? a.books : []) {
                        const nb = validateBookEntry(b, seen, errors, ctx);
                        if (nb) { books.push(nb); abooks.push(nb.id); }
                    }
                    out.push({ id: aid, name: aname, bookCount: abooks.length, bookIds: abooks });
                }
                return out;
            };
            norm.authors = walkAuthors(f.authors, '', '');
            for (const s of Array.isArray(f.subfolders) ? f.subfolders : []) {
                if (!s || typeof s !== 'object') { errors.push('subfolder-not-object'); continue; }
                const sid = cleanStr(s.id, 100);
                const stitle = cleanStr(s.title, 200);
                if (!sid || seenFolder.has(sid)) { errors.push('bad-subfolder-id:' + (sid || '?')); continue; }
                seenFolder.add(sid);
                if (!stitle) { errors.push('missing-subfolder-title:' + sid); continue; }
                const sauthors = walkAuthors(s.authors, sid, stitle);
                const scount = sauthors.reduce((n, a) => n + a.bookCount, 0);
                norm.subfolders.push({ id: sid, title: stitle, description: cleanStr(s.description, 500), authors: sauthors, bookCount: scount });
            }
            norm.bookCount = norm.authors.reduce((n, a) => n + a.bookCount, 0)
                + norm.subfolders.reduce((n, s) => n + s.bookCount, 0);
            folders.push(norm);
        }
    } else {
        const list = Array.isArray(raw.books) ? raw.books : [];
        for (const b of list) {
            const nb = validateBookEntry(b, seen, errors, {});
            if (nb) books.push(nb);
        }
    }
    return { ok: errors.length === 0, books, folders, errors };
}

/** Find a folder or subfolder by id in the normalized folders list. */
export function folderById(folders, id) {
    for (const f of Array.isArray(folders) ? folders : []) {
        if (f.id === id) return { folder: f, subfolder: null };
        for (const s of f.subfolders || []) {
            if (s.id === id) return { folder: f, subfolder: s };
        }
    }
    return { folder: null, subfolder: null };
}

/** Books inside one folder (optionally one of its subfolders). */
export function booksInFolder(books, folderId, subfolderId) {
    return (Array.isArray(books) ? books : []).filter((b) =>
        b.folderId === folderId && (!subfolderId || b.subfolderId === subfolderId));
}

/** Books by one author (author ids are unique across the catalog). */
export function booksByAuthor(books, authorId) {
    return (Array.isArray(books) ? books : []).filter((b) => b.authorId === authorId);
}

/** True when the book has no downloadable files (metadata + buy link only). */
export function isMetadataOnly(book) {
    return !book || !Array.isArray(book.files) || book.files.length === 0;
}

/** Downloadable books only (skips metadata-only entries). */
export function downloadableBooks(books) {
    return (Array.isArray(books) ? books : []).filter((b) => !isMetadataOnly(b));
}

/** Downloadable books in a folder scope — what a folder download button
 * would fetch. Empty when the folder has nothing downloadable. */
export function folderDownloadList(books, folderId, subfolderId) {
    return downloadableBooks(booksInFolder(books, folderId, subfolderId));
}

export function bookById(books, id) {
    return (Array.isArray(books) ? books : []).find((b) => b && b.id === String(id)) || null;
}

export function totalSizeMB(book) {
    if (!book || !Array.isArray(book.files)) return 0;
    return book.files.reduce((s, f) => s + (Number(f.sizeMB) || 0), 0);
}

export function formatSizeMB(mb) {
    const n = Number(mb) || 0;
    if (n >= 1024) return (n / 1024).toFixed(1).replace(/\.0$/, '') + ' غيغابايت';
    if (n >= 1) return (Math.round(n * 10) / 10) + ' ميغابايت';
    return Math.max(1, Math.round(n * 1024)) + ' كيلوبايت';
}

/**
 * Download state of one built-in book, given the local-download map
 * { [bookId]: { files: [{ name, bytes }] } } from the main process.
 * A file counts as present only when its name matches and bytes > 0.
 * Metadata-only books (no downloadable files) report 'metadata-only' —
 * UNLESS a driveMap entry exists (Rukn 1.1.16: the owner uploaded the
 * book to his public Drive, so it IS downloadable from Drive).
 */
export function bookDownloadState(book, localMap, driveMap) {
    const driveEntry = driveMap && typeof driveMap === 'object' && book ? driveMap[book.id] : null;
    if (isMetadataOnly(book)) {
        if (!driveEntry) return 'metadata-only';
        const rec = localMap && typeof localMap === 'object' ? localMap[book.id] : null;
        const have = new Set(((rec && Array.isArray(rec.files)) ? rec.files : [])
            .filter((f) => f && f.name && Number(f.bytes) > 0)
            .map((f) => f.name));
        return have.has(driveEntry.fileName) ? 'downloaded' : 'not-downloaded';
    }
    if (!book || !Array.isArray(book.files) || !book.files.length) return 'not-downloaded';
    const rec = localMap && typeof localMap === 'object' ? localMap[book.id] : null;
    const have = new Set(((rec && Array.isArray(rec.files)) ? rec.files : [])
        .filter((f) => f && f.name && Number(f.bytes) > 0)
        .map((f) => f.name));
    const present = book.files.filter((f) => have.has(f.name)).length;
    if (present === 0) return 'not-downloaded';
    if (present < book.files.length) return 'partial';
    return 'downloaded';
}

export function downloadedFileCount(book, localMap, driveMap) {
    if (!book || !Array.isArray(book.files)) return 0;
    const rec = localMap && typeof localMap === 'object' ? localMap[book.id] : null;
    const have = new Set(((rec && Array.isArray(rec.files)) ? rec.files : [])
        .filter((f) => f && f.name && Number(f.bytes) > 0)
        .map((f) => f.name));
    let count = book.files.filter((f) => have.has(f.name)).length;
    /* Rukn 1.1.16: a Drive-backed metadata-only book has no catalog
     * files — count its Drive file when it is local. */
    if (isMetadataOnly(book) && driveMap && typeof driveMap === 'object' && driveMap[book.id]) {
        count = have.has(driveMap[book.id].fileName) ? 1 : 0;
    }
    return count;
}

/** Local file URL (served by the altaqwaa://books protocol host). */
export function bookLocalUrl(bookId, fileName) {
    /* Downloads live in USER_DATA_DIR/books/downloads/<id>/ (see
     * BooksService.DOWNLOADS_DIR) — the 'downloads/' segment is required. */
    return 'altaqwaa://books/downloads/' + encodeURIComponent(String(bookId)) + '/' + encodeURIComponent(String(fileName));
}

/** Cover URL for a user book (coverFile is a path under USER_DATA_DIR/books). */
export function userBookCoverUrl(coverFile) {
    if (!coverFile) return '';
    const rel = String(coverFile).replace(/^books\//, '');
    return 'altaqwaa://books/' + rel.split('/').map(encodeURIComponent).join('/');
}

/** Merge user-added books (custom-content type 'book') into the catalog.
 * A user book keeps its folder: 'my-books' by default, or a user-created
 * folder id stored on the custom item (see custom-content.js). */
export function mergeUserBooks(bundled, customItems) {
    const base = (Array.isArray(bundled) ? bundled : []).map((b) => ({ ...b, _custom: false }));
    const mine = (Array.isArray(customItems) ? customItems : [])
        .filter((x) => x && x.type === 'book')
        .map((x) => ({
            id: 'custom:' + x.id,
            _custom: true,
            _customId: x.id,
            title: x.name || '',
            author: x.author || '',
            description: x.description || '',
            category: 'كتبي',
            folderId: String(x.folderId || 'my-books'),
            folderTitle: 'كتبي',
            subfolderId: '',
            subfolderTitle: '',
            authorId: '',
            authorName: x.author || '',
            source: x.source || '',
            sourceUrl: '',
            files: x.localFile ? [{ name: x.localFile.split('/').pop(), url: '', sizeMB: (Number(x.fileSize) || 0) / 1048576 }] : [],
            fileSize: Number(x.fileSize) || 0,
            localFile: x.localFile || '',
            coverFile: x.coverFile || '',
            shareStatus: x.shareStatus || 'private',
            shareIssueUrl: x.shareIssueUrl || '',
            shareIssueNumber: x.shareIssueNumber || 0,
            shareNote: x.shareNote || '',
        }));
    return [...base, ...mine];
}

export function searchBooks(books, q) {
    const needle = String(q || '').trim();
    if (!needle) return Array.isArray(books) ? books : [];
    return (Array.isArray(books) ? books : []).filter((b) =>
        (b.title + ' ' + (b.author || '') + ' ' + (b.category || '') + ' ' + (b.folderTitle || '') + ' ' + (b.authorName || '')).includes(needle));
}

/* ---------- share / review statuses (shared with seer items) ---------- */

export const SHARE_STATUSES = ['private', 'pending', 'published', 'rejected'];

export const SHARE_STATUS_LABELS = {
    private: 'خاص بك',
    pending: 'قيد المراجعة',
    published: 'منشور للجميع',
    rejected: 'لم تُقبل',
};

/* Allowed transitions — a user item starts private; sharing moves it to
 * pending; only the reviewer (MOHAMED) moves it to published/rejected,
 * and a rejected item may be re-submitted. */
const SHARE_TRANSITIONS = {
    private: ['pending'],
    pending: ['published', 'rejected'],
    published: [],
    rejected: ['pending'],
};

export function canTransitionShareStatus(from, to) {
    const allowed = SHARE_TRANSITIONS[from] || [];
    return allowed.includes(to);
}

export function transitionShareStatus(item, to) {
    const from = (item && item.shareStatus) || 'private';
    if (!SHARE_STATUSES.includes(to)) throw new Error('invalid share status: ' + to);
    if (from === to) return { ...item, shareStatus: to };
    if (!canTransitionShareStatus(from, to)) {
        throw new Error('invalid share transition: ' + from + ' -> ' + to);
    }
    return { ...item, shareStatus: to };
}
