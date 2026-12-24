/* Rukn user books — pure logic (no IO, fully unit-tested).
 *
 * Free hybrid model, honest by construction:
 *  - Private books live on the device and (opt-in) in the user's OWN
 *    Google Drive «Rukn/books» folder. Nobody else can read them.
 *  - Sharing a book puts it in `pending`: it only becomes visible to
 *    everyone after the owner (Mohamed) approves it in the moderation
 *    queue. Approval publishes it to the community catalog / backend.
 *  - The community catalog is plain JSON (rukn-community-books v1) the
 *    owner can host free (GitHub Pages, Drive public link, Supabase).
 *    With no backend configured the app says so — it never fakes a
 *    server, an upload, or an approval.
 *
 * Status machine:
 *   private --submit--> pending --approve--> approved
 *      ^                   |                     |
 *      +---- withdraw -----+---- withdraw -------+
 *   pending --reject--> rejected --resubmit--> pending
 *   approved --report--> approved (report recorded for moderation)
 *   approved --remove (moderation)--> rejected
 */

export const BOOK_FORMATS = ['pdf', 'epub', 'txt'];
export const BOOK_MIME = {
    pdf: 'application/pdf',
    epub: 'application/epub+zip',
    txt: 'text/plain',
};
export const BOOK_CATEGORIES = [
    'قرآن وتفسير', 'حديث', 'فقه', 'عقيدة', 'سيرة وتاريخ', 'أذكار وأدعية',
    'تزكية وأخلاق', 'لغة عربية', 'أسرة وتربية', 'أطفال', 'أخرى',
];
/* Cover palette: [id, label, gradient-from, gradient-to, ink] */
export const COVER_COLORS = [
    ['emerald', 'زمردي', '#0b3d2e', '#051a13', '#f5dd9a'],
    ['midnight', 'ليلي', '#14243d', '#070d24', '#e7c46a'],
    ['burgundy', 'عنابي', '#5b1a24', '#2a0a10', '#f3d9a4'],
    ['sand', 'رملي', '#8a6a2f', '#4a3612', '#fff3d6'],
    ['teal', 'فيروزي', '#0f4c4c', '#062626', '#bfe8dd'],
    ['plum', 'برقوقي', '#3d1d4e', '#1c0d26', '#e8d5f5'],
    ['slate', 'رمادي', '#334155', '#111827', '#e2e8f0'],
    ['olive', 'زيتوني', '#3f4a1e', '#1d240c', '#e9f0c8'],
];
export const coverOf = (id) => COVER_COLORS.find((c) => c[0] === id) || COVER_COLORS[0];

export const BOOK_STATUSES = ['private', 'pending', 'approved', 'rejected'];
export const STATUS_LABELS = {
    private: 'خاص بيّا',
    pending: 'قيد المراجعة',
    approved: 'منشور للمجتمع',
    rejected: 'مرفوض',
};
export const REPORT_REASONS = [
    ['copyright', 'حقوق نشر'],
    ['inappropriate', 'محتوى غير مناسب'],
    ['wrong-metadata', 'بيانات الكتاب غلط'],
    ['broken-file', 'الملف تالف أو ما بيفتحش'],
    ['other', 'سبب تاني'],
];

/* Free-tier honest limits: a private book is the user's own disk/Drive,
 * so it can be big. A community book is hosted free (Supabase free
 * storage is 1GB total, GitHub Pages files should stay modest), so the
 * share limit is smaller and stated in the UI. */
export const PRIVATE_MAX_BYTES = 500 * 1024 * 1024;
export const COMMUNITY_MAX_BYTES = 50 * 1024 * 1024;

export function formatOfFileName(name) {
    const ext = String(name || '').split('.').pop().toLowerCase();
    return BOOK_FORMATS.includes(ext) ? ext : null;
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v, max) => String(v ?? '').trim().slice(0, max);

export function validateBookMeta(meta = {}, { share = false } = {}) {
    const errors = [];
    const title = clean(meta.title, 160);
    if (!title) errors.push('عنوان الكتاب مطلوب');
    const format = BOOK_FORMATS.includes(meta.format) ? meta.format : formatOfFileName(meta.fileName);
    if (!format) errors.push('صيغة الملف لازم تكون PDF أو EPUB أو TXT');
    const size = Number(meta.sizeBytes) || 0;
    if (size <= 0) errors.push('اختر ملف الكتاب الأول');
    const limit = share ? COMMUNITY_MAX_BYTES : PRIVATE_MAX_BYTES;
    if (size > limit) {
        errors.push(share
            ? `كتاب المجتمع أقصى حجم له ${Math.round(limit / 1024 / 1024)}MB عشان الاستضافة المجانية — خليه خاص أو صغّر الملف`
            : `الملف أكبر من ${Math.round(limit / 1024 / 1024)}MB`);
    }
    if (share && meta.rightsConfirmed !== true) {
        errors.push('لازم تأكد إن عندك حق نشر الكتاب قبل مشاركته');
    }
    return { ok: errors.length === 0, errors, title, format };
}

let seq = 0;
export function newBookId(now = Date.now()) {
    seq = (seq + 1) % 46656;
    return `bk-${now.toString(36)}-${seq.toString(36).padStart(3, '0')}-${Math.random().toString(36).slice(2, 8)}`;
}

/* A normalized book record. Local-only fields (localFile, drive) never
 * enter the community catalog — see publicBook(). */
export function createBook(meta = {}, { now = new Date(), id = null } = {}) {
    const share = meta.visibility === 'community';
    const v = validateBookMeta(meta, { share });
    if (!v.ok) {
        const e = new Error(v.errors[0]);
        e.code = 'invalid';
        e.errors = v.errors;
        throw e;
    }
    const ts = now.toISOString();
    return {
        id: id || newBookId(now.getTime()),
        title: v.title,
        author: clean(meta.author, 120),
        category: clean(meta.category, 60) || 'أخرى',
        description: cleanLong(meta.description, 2000),
        coverColor: coverOf(meta.coverColor)[0],
        format: v.format,
        fileName: clean(meta.fileName, 200) || `${v.title}.${v.format}`,
        sizeBytes: Number(meta.sizeBytes) || 0,
        sha256: /^[a-f0-9]{64}$/i.test(meta.sha256 || '') ? String(meta.sha256).toLowerCase() : '',
        visibility: share ? 'community' : 'private',
        status: share ? 'pending' : 'private',
        ownerId: clean(meta.ownerId, 120),
        ownerName: clean(meta.ownerName, 80),
        source: ['local', 'community', 'drive'].includes(meta.source) ? meta.source : 'local',
        localFile: clean(meta.localFile, 200), /* basename inside user-books/files */
        drive: meta.drive && typeof meta.drive === 'object'
            ? { fileId: clean(meta.drive.fileId, 200), folderId: clean(meta.drive.folderId, 200), uploadedAt: clean(meta.drive.uploadedAt, 40) }
            : null,
        downloadUrl: httpsUrl(meta.downloadUrl),
        submittedAt: share ? ts : '',
        decidedAt: '',
        decisionNote: '',
        downloads: Math.max(0, Number(meta.downloads) || 0),
        folderId: clean(meta.folderId, 120),
        folderName: clean(meta.folderName, 60),
        communityFolderId: clean(meta.communityFolderId, 120),
        communityFolderName: clean(meta.communityFolderName, 60),
        reports: [],
        createdAt: ts,
        updatedAt: ts,
    };
}

export function httpsUrl(v) {
    try {
        const u = new URL(String(v || ''));
        return u.protocol === 'https:' ? u.toString() : '';
    } catch (_) { return ''; }
}

const touch = (book, now) => ({ ...book, updatedAt: now.toISOString() });

function transition(book, from, patch, now = new Date()) {
    if (!book || !from.includes(book.status)) {
        const e = new Error(`لا يمكن تنفيذ الإجراء والكتاب حالته «${STATUS_LABELS[book?.status] || book?.status || '؟'}»`);
        e.code = 'bad-transition';
        throw e;
    }
    return touch({ ...book, ...patch }, now);
}

/* Owner asks to share: private/rejected -> pending (owner approval queue). */
export function submitForReview(book, { now = new Date(), rightsConfirmed = false } = {}) {
    if (rightsConfirmed !== true) {
        const e = new Error('لازم تأكد إن عندك حق نشر الكتاب قبل مشاركته');
        e.code = 'rights';
        throw e;
    }
    if ((Number(book.sizeBytes) || 0) > COMMUNITY_MAX_BYTES) {
        const e = new Error(`كتاب المجتمع أقصى حجم له ${Math.round(COMMUNITY_MAX_BYTES / 1024 / 1024)}MB عشان الاستضافة المجانية`);
        e.code = 'too-large';
        throw e;
    }
    return transition(book, ['private', 'rejected'], {
        visibility: 'community', status: 'pending',
        submittedAt: now.toISOString(), decidedAt: '', decisionNote: '',
    }, now);
}

/* Moderator (owner) decisions. `by` is recorded for the audit trail. */
export function approveBook(book, { now = new Date(), by = '', downloadUrl = '' } = {}) {
    return transition(book, ['pending'], {
        status: 'approved', decidedAt: now.toISOString(),
        decisionNote: by ? `اعتمده ${clean(by, 80)}` : '',
        downloadUrl: httpsUrl(downloadUrl) || book.downloadUrl || '',
    }, now);
}

export function rejectBook(book, { now = new Date(), by = '', note = '' } = {}) {
    return transition(book, ['pending', 'approved'], {
        status: 'rejected', decidedAt: now.toISOString(),
        decisionNote: cleanLong(note, 500) || (by ? `رفضه ${clean(by, 80)}` : 'مرفوض من المراجعة'),
    }, now);
}

/* Owner pulls a book back to private (from queue or community). */
export function withdrawBook(book, { now = new Date() } = {}) {
    return transition(book, ['pending', 'approved', 'rejected'], {
        visibility: 'private', status: 'private', decidedAt: '', decisionNote: '',
    }, now);
}

/* Anyone can report an approved community book; one open report per
 * reporter per book, so the queue cannot be flooded by one account. */
export function reportBook(book, { now = new Date(), reporterId = '', reason = 'other', note = '' } = {}) {
    if (!book || book.status !== 'approved') {
        const e = new Error('البلاغ بيكون على كتاب منشور في مكتبة المجتمع بس');
        e.code = 'bad-transition';
        throw e;
    }
    const rid = clean(reporterId, 120) || 'anonymous';
    const reports = Array.isArray(book.reports) ? book.reports : [];
    if (reports.some((r) => r.reporterId === rid && r.state === 'open')) {
        const e = new Error('انت بلّغت عن الكتاب ده قبل كده ولسه البلاغ قيد المراجعة');
        e.code = 'duplicate-report';
        throw e;
    }
    const report = {
        id: `rp-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        reporterId: rid,
        reason: REPORT_REASONS.some(([id]) => id === reason) ? reason : 'other',
        note: cleanLong(note, 500),
        state: 'open',
        at: now.toISOString(),
    };
    return touch({ ...book, reports: [...reports, report] }, now);
}

export function resolveReports(book, { now = new Date(), action = 'dismiss' } = {}) {
    const reports = (Array.isArray(book.reports) ? book.reports : [])
        .map((r) => (r.state === 'open' ? { ...r, state: action === 'remove' ? 'actioned' : 'dismissed' } : r));
    if (action === 'remove') {
        return rejectBook({ ...book, reports }, { now, note: 'اتشال من مكتبة المجتمع بعد بلاغات' });
    }
    return touch({ ...book, reports }, now);
}

export const openReports = (book) => (Array.isArray(book?.reports) ? book.reports.filter((r) => r.state === 'open') : []);

/* ---- community catalog JSON (the free publishing format) ---- */

export const CATALOG_FORMAT = 'rukn-community-books';
export const CATALOG_VERSION = 1;

/* Only public fields leave the device. Local paths, Drive ids and the
 * owner's account id are stripped here — tested. */
export function publicBook(book) {
    return {
        id: book.id,
        title: book.title,
        author: book.author || '',
        category: book.category || 'أخرى',
        description: book.description || '',
        coverColor: coverOf(book.coverColor)[0],
        format: book.format,
        fileName: book.fileName || '',
        sizeBytes: Number(book.sizeBytes) || 0,
        sha256: book.sha256 || '',
        ownerName: book.ownerName || '',
        downloadUrl: httpsUrl(book.downloadUrl),
        downloads: Math.max(0, Number(book.downloads) || 0),
        communityFolderId: book.communityFolderId || '',
        communityFolderName: book.communityFolderName || '',
        approvedAt: book.decidedAt || book.updatedAt || '',
    };
}

export function buildCatalog(books, { now = new Date(), folders = null } = {}) {
    const approved = (Array.isArray(books) ? books : []).filter((b) => b && b.status === 'approved');
    const shelves = (Array.isArray(folders) && folders.length ? folders : READY_FOLDERS)
        .map((f) => ({
            id: f.id, name: f.name, color: coverOf(f.color)[0],
            icon: FOLDER_ICONS.includes(f.icon) ? f.icon : 'folder',
            sortOrder: Number(f.sortOrder) || 999, ready: f.ready === true,
        }));
    return {
        format: CATALOG_FORMAT,
        version: CATALOG_VERSION,
        generatedAt: now.toISOString(),
        count: approved.length,
        folders: sortFolders(shelves),
        books: approved.map(publicBook),
    };
}

export function parseCatalog(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    if (!data || data.format !== CATALOG_FORMAT || data.version !== CATALOG_VERSION || !Array.isArray(data.books)) {
        const e = new Error('ده مش كتالوج كتب مجتمع رُكن (rukn-community-books v1)');
        e.code = 'invalid-catalog';
        throw e;
    }
    const books = [];
    for (const raw of data.books.slice(0, 5000)) {
        if (!raw || !clean(raw.title, 160) || !BOOK_FORMATS.includes(raw.format)) continue;
        books.push({
            id: clean(raw.id, 120) || newBookId(),
            title: clean(raw.title, 160),
            author: clean(raw.author, 120),
            category: clean(raw.category, 60) || 'أخرى',
            description: cleanLong(raw.description, 2000),
            coverColor: coverOf(raw.coverColor)[0],
            format: raw.format,
            fileName: clean(raw.fileName, 200),
            sizeBytes: Math.max(0, Number(raw.sizeBytes) || 0),
            sha256: /^[a-f0-9]{64}$/i.test(raw.sha256 || '') ? String(raw.sha256).toLowerCase() : '',
            visibility: 'community',
            status: 'approved',
            ownerId: '',
            ownerName: clean(raw.ownerName, 80),
            source: 'community',
            localFile: '',
            drive: null,
            downloadUrl: httpsUrl(raw.downloadUrl),
            submittedAt: '', decidedAt: clean(raw.approvedAt, 40), decisionNote: '',
            downloads: Math.max(0, Number(raw.downloads) || 0),
            folderId: '', folderName: '',
            communityFolderId: clean(raw.communityFolderId, 120),
            communityFolderName: clean(raw.communityFolderName, 60),
            reports: [],
            createdAt: clean(raw.approvedAt, 40), updatedAt: clean(raw.approvedAt, 40),
        });
    }
    const folders = (Array.isArray(data.folders) ? data.folders : READY_FOLDERS)
        .filter((f) => f && clean(f.name, 60))
        .slice(0, 200)
        .map((f) => ({
            id: clean(f.id, 120) || `fd-${Math.random().toString(36).slice(2, 8)}`,
            name: clean(f.name, 60), color: coverOf(f.color)[0],
            icon: FOLDER_ICONS.includes(f.icon) ? f.icon : 'folder',
            sortOrder: Number(f.sortOrder) || 999, ready: f.ready === true,
            createdAt: '', updatedAt: '',
        }));
    return { generatedAt: clean(data.generatedAt, 40), books, folders: sortFolders(folders) };
}

/* Merge a fetched catalog with local state: locally downloaded copies
 * keep their local file + Drive ref; catalog metadata wins otherwise. */
export function mergeCatalog(localBooks, catalogBooks) {
    const localById = new Map((localBooks || []).map((b) => [b.id, b]));
    return (catalogBooks || []).map((cb) => {
        const local = localById.get(cb.id);
        if (!local) return { ...cb, downloaded: false };
        return {
            ...cb,
            localFile: local.localFile || '',
            drive: local.drive || null,
            downloaded: Boolean(local.localFile),
            reports: local.reports || [],
        };
    });
}

export function filterBooks(books, { q = '', category = '' } = {}) {
    const needle = clean(q, 100).toLowerCase();
    return (books || []).filter((b) => {
        if (category && b.category !== category) return false;
        if (!needle) return true;
        return [b.title, b.author, b.category, b.description]
            .some((s) => String(s || '').toLowerCase().includes(needle));
    });
}

export function bookStats(books) {
    const list = Array.isArray(books) ? books : [];
    return {
        total: list.length,
        private: list.filter((b) => b.status === 'private').length,
        pending: list.filter((b) => b.status === 'pending').length,
        approved: list.filter((b) => b.status === 'approved').length,
        rejected: list.filter((b) => b.status === 'rejected').length,
        openReports: list.reduce((n, b) => n + openReports(b).length, 0),
        bytes: list.reduce((n, b) => n + (Number(b.sizeBytes) || 0), 0),
    };
}

export function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/* ---- folders (user folders + ready community folders) ----
 * A user organizes their own books into folders (create / rename /
 * color / icon / order / move books). When the owner approves a
 * shared book he chooses its community home: keep it in the
 * submitter's folder name, or move it into an existing ready
 * (official) folder. Ready folders ship with the app and travel in
 * the catalog JSON, so every device shows the same shelves. */

export const FOLDER_ICONS = [
    'folder', 'book', 'moon', 'star', 'heart', 'landmark',
    'scroll', 'graduation', 'baby', 'scale', 'sparkles', 'library',
];
export const READY_FOLDERS = [
    { id: 'ready-quran', name: 'قرآن وتفسير', color: 'emerald', icon: 'book', sortOrder: 1, ready: true },
    { id: 'ready-hadith', name: 'حديث وسيرة', color: 'midnight', icon: 'scroll', sortOrder: 2, ready: true },
    { id: 'ready-fiqh', name: 'فقه وفتاوى', color: 'teal', icon: 'scale', sortOrder: 3, ready: true },
    { id: 'ready-adhkar', name: 'أذكار وأدعية', color: 'sand', icon: 'moon', sortOrder: 4, ready: true },
    { id: 'ready-tazkiya', name: 'تزكية وأخلاق', color: 'plum', icon: 'heart', sortOrder: 5, ready: true },
    { id: 'ready-family', name: 'أسرة وأطفال', color: 'burgundy', icon: 'baby', sortOrder: 6, ready: true },
    { id: 'ready-history', name: 'تاريخ وتراجم', color: 'olive', icon: 'landmark', sortOrder: 7, ready: true },
    { id: 'ready-general', name: 'مكتبة عامة', color: 'slate', icon: 'library', sortOrder: 8, ready: true },
];

export function createFolder(meta = {}, { now = new Date(), id = null } = {}) {
    const name = clean(meta.name, 60);
    if (!name) {
        const e = new Error('اسم المجلد مطلوب');
        e.code = 'invalid';
        throw e;
    }
    const ts = now.toISOString();
    return {
        id: id || `fd-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        color: coverOf(meta.color)[0],
        icon: FOLDER_ICONS.includes(meta.icon) ? meta.icon : 'folder',
        sortOrder: Number.isFinite(Number(meta.sortOrder)) ? Number(meta.sortOrder) : 999,
        ready: meta.ready === true,
        createdAt: ts,
        updatedAt: ts,
    };
}

export function updateFolder(folder, patch = {}, { now = new Date() } = {}) {
    const next = { ...folder, updatedAt: now.toISOString() };
    if (patch.name !== undefined) {
        const name = clean(patch.name, 60);
        if (!name) { const e = new Error('اسم المجلد مطلوب'); e.code = 'invalid'; throw e; }
        next.name = name;
    }
    if (patch.color !== undefined) next.color = coverOf(patch.color)[0];
    if (patch.icon !== undefined) next.icon = FOLDER_ICONS.includes(patch.icon) ? patch.icon : 'folder';
    if (patch.sortOrder !== undefined && Number.isFinite(Number(patch.sortOrder))) {
        next.sortOrder = Number(patch.sortOrder);
    }
    return next;
}

export const sortFolders = (folders) => [...(folders || [])]
    .sort((a, b) => (Number(a.sortOrder) || 999) - (Number(b.sortOrder) || 999)
        || String(a.name).localeCompare(String(b.name), 'ar'));

/* Move a folder one step up/down; returns the full re-ordered list
 * with dense sortOrder values (10, 20, 30…) ready to persist. */
export function reorderFolder(folders, id, direction) {
    const list = sortFolders(folders);
    const at = list.findIndex((f) => f.id === id);
    const to = at + (direction === 'up' ? -1 : 1);
    if (at < 0 || to < 0 || to >= list.length) return list;
    [list[at], list[to]] = [list[to], list[at]];
    return list.map((f, i) => ({ ...f, sortOrder: (i + 1) * 10 }));
}

/* Deleting a folder never deletes books: they return to «بدون مجلد». */
export function deleteFolderPlan(folders, books, id) {
    return {
        folders: (folders || []).filter((f) => f.id !== id),
        books: (books || []).map((b) => (b.folderId === id ? { ...b, folderId: '' } : b)),
    };
}

export function moveBookToFolder(book, folderId, { now = new Date() } = {}) {
    return touch({ ...book, folderId: clean(folderId, 120) }, now);
}

export const booksInFolder = (books, folderId) => (books || [])
    .filter((b) => (folderId === '' ? !b.folderId : b.folderId === folderId));

/* Owner approval with a destination shelf:
 *  - { keepUserFolder: true }  -> stays under the submitter's folder name
 *  - { folderId, folderName }  -> moved into that ready/existing folder
 * The chosen shelf is stamped on the book and published in the catalog. */
export function approveBookToFolder(book, {
    now = new Date(), by = '', downloadUrl = '', destination = null,
} = {}) {
    const approved = approveBook(book, { now, by, downloadUrl });
    if (!destination) return approved;
    if (destination.keepUserFolder) {
        return {
            ...approved,
            communityFolderId: book.folderId ? `user:${book.folderId}` : '',
            communityFolderName: clean(destination.folderName || book.folderName || '', 60),
        };
    }
    return {
        ...approved,
        communityFolderId: clean(destination.folderId, 120),
        communityFolderName: clean(destination.folderName, 60),
    };
}

/* Owner (Mohamed) full flexibility: edit any book's metadata and move
 * approved community books between shelves. UI hides these controls
 * from other users; the backend enforces them with RLS (moderator
 * table) — a local owner flag only unlocks local catalog management
 * on the owner's own device and grants nothing server-side. */
export function updateBookMeta(book, patch = {}, { now = new Date() } = {}) {
    const next = { ...book };
    if (patch.title !== undefined) {
        const title = clean(patch.title, 160);
        if (!title) { const e = new Error('عنوان الكتاب مطلوب'); e.code = 'invalid'; throw e; }
        next.title = title;
    }
    if (patch.author !== undefined) next.author = clean(patch.author, 120);
    if (patch.category !== undefined) next.category = clean(patch.category, 60) || 'أخرى';
    if (patch.description !== undefined) next.description = cleanLong(patch.description, 2000);
    if (patch.coverColor !== undefined) next.coverColor = coverOf(patch.coverColor)[0];
    if (patch.downloadUrl !== undefined) next.downloadUrl = httpsUrl(patch.downloadUrl);
    return touch(next, now);
}

export function moveCommunityBook(book, folder, { now = new Date() } = {}) {
    if (!book || book.status !== 'approved') {
        const e = new Error('نقل كتب المجتمع بيكون للكتب المعتمدة بس');
        e.code = 'bad-transition';
        throw e;
    }
    return touch({
        ...book,
        communityFolderId: folder ? clean(folder.id, 120) : '',
        communityFolderName: folder ? clean(folder.name, 60) : '',
    }, now);
}

/* Approval notifications: compare last-seen statuses with current
 * ones (local + backend). Only meaningful transitions notify:
 * pending -> approved/rejected for the submitter. First sight of a
 * book is a baseline, never a notification. */
export function diffBookStatuses(seen = {}, books = [], { now = new Date() } = {}) {
    const notifications = [];
    const nextSeen = { ...seen };
    for (const book of books || []) {
        if (!book?.id) continue;
        const prev = seen[book.id];
        nextSeen[book.id] = book.status;
        if (!prev || prev === book.status) continue;
        if (prev === 'pending' && book.status === 'approved') {
            notifications.push({
                id: `nt-${book.id}-approved-${now.getTime().toString(36)}`,
                kind: 'approved', bookId: book.id, title: book.title,
                message: `اتعتمد كتابك «${book.title}» وبقى ظاهر في مكتبة المجتمع`,
                at: now.toISOString(), read: false,
            });
        } else if (prev === 'pending' && book.status === 'rejected') {
            notifications.push({
                id: `nt-${book.id}-rejected-${now.getTime().toString(36)}`,
                kind: 'rejected', bookId: book.id, title: book.title,
                message: `كتابك «${book.title}» ما اتعتمدش${book.decisionNote ? `: ${book.decisionNote}` : ''}`,
                at: now.toISOString(), read: false,
            });
        }
    }
    return { notifications, seen: nextSeen };
}

/* Unified search across my books + community shelves (the library's
 * own Arabic engine covers fatwas/khutbahs/etc. separately). */
export function searchBooksUnified(myBooks = [], communityBooks = [], q = '') {
    const mine = filterBooks(myBooks, { q });
    const mineIds = new Set(mine.map((b) => b.id));
    const community = filterBooks(communityBooks, { q }).filter((b) => !mineIds.has(b.id));
    return { mine, community, total: mine.length + community.length };
}

/* Supabase row mapping (pure; status can never self-approve). */
export const bookToRow = (book, ownerId) => ({
    id: book.id,
    owner_id: ownerId,
    title: book.title, author: book.author || '', category: book.category || 'أخرى',
    description: book.description || '', cover_color: book.coverColor,
    format: book.format, file_name: book.fileName || '',
    size_bytes: Number(book.sizeBytes) || 0, sha256: book.sha256 || '',
    status: book.status === 'approved' ? 'pending' : book.status, /* never self-approve */
    download_url: httpsUrl(book.downloadUrl) || null,
    owner_name: book.ownerName || '',
    folder_name: book.folderName || '',
    community_folder_id: book.communityFolderId || null,
    community_folder_name: book.communityFolderName || null,
});

export const rowToBook = (row) => ({
    id: row.id, title: row.title, author: row.author || '',
    category: row.category || 'أخرى', description: row.description || '',
    coverColor: row.cover_color || 'emerald', format: row.format,
    fileName: row.file_name || '', sizeBytes: Number(row.size_bytes) || 0,
    sha256: row.sha256 || '', visibility: row.status === 'private' ? 'private' : 'community',
    status: row.status, ownerId: row.owner_id || '', ownerName: row.owner_name || '',
    source: 'community', localFile: '', drive: null,
    downloadUrl: httpsUrl(row.download_url),
    submittedAt: row.submitted_at || '', decidedAt: row.decided_at || '',
    decisionNote: row.decision_note || '',
    downloads: Number(row.downloads) || 0,
    folderId: '', folderName: row.folder_name || '',
    communityFolderId: row.community_folder_id || '',
    communityFolderName: row.community_folder_name || '',
    reports: [],
    createdAt: row.created_at || '', updatedAt: row.updated_at || '',
});

