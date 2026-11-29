/* Rukn 1.1.6 — user-added adhkar & du'as ("أذكاري وأدعيتي").
 * Rukn 1.1.7 — also stores user-added biographies ("السير", type 'seer').
 * Rukn 1.1.8 — also stores user-added books ("كتب", type 'book') and the
 * share/review status of user items (shareStatus: 'private' | 'pending' |
 * 'published' | 'rejected'). A user book:
 *   { id, type: 'book', name (title), author, description,
 *     fileName, fileSize, localFile (path under USER_DATA_DIR/books),
 *     coverFile (path under USER_DATA_DIR/books, optional),
 *     toc: [{ title, page }] (optional manual table of contents),
 *     shareStatus, shareIssueUrl, shareIssueNumber, shareNote }
 * localFile/coverFile are set by the main-process books service (it copies
 * the picked files into user data); the renderer never writes them.
 * Pure helpers, no imports, testable in node.
 *
 * Custom items live in the main process at USER_DATA_DIR/custom-content.json
 * (never in the bundled azkar.json), so they survive app updates and a
 * factory reset of settings. A custom item:
 *   { id, type: 'adhkar' | 'dua' | 'seer', text, category, repetition, fadl, source,
 *     createdAt, updatedAt }
 * category is one of the six azkar.json keys and only applies to adhkar.
 * For type 'seer': name (the person), title, dates are the fields that
 * matter; text is the full biography. */

export const MAX_SEER_NAME_LEN = 200;
export const MAX_SEER_TITLE_LEN = 300;
export const MAX_SEER_DATES_LEN = 100;
export const MAX_SEER_TEXT_LEN = 50000;

/* Rukn 1.1.8: user-added books. */
export const MAX_BOOK_NAME_LEN = 200;
export const MAX_BOOK_AUTHOR_LEN = 200;
export const MAX_BOOK_DESC_LEN = 2000;
export const MAX_BOOK_FILE_SIZE = 500 * 1024 * 1024; /* 500 MB */
export const MAX_TOC_ENTRIES = 200;
export const MAX_TOC_TITLE_LEN = 200;
export const SHARE_STATUSES = ['private', 'pending', 'published', 'rejected'];

/** Validate optional manual TOC entries: [{ title, page }]. */
export function validateTocEntries(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const out = [];
    for (const e of list.slice(0, MAX_TOC_ENTRIES)) {
        if (!e || typeof e !== 'object') continue;
        const title = String(e.title == null ? '' : e.title).trim().slice(0, MAX_TOC_TITLE_LEN);
        const page = Math.floor(Number(e.page));
        if (!title || !Number.isFinite(page) || page < 1) continue;
        out.push({ title, page });
    }
    return out;
}

export const CUSTOM_ADHKAR_CATEGORIES = [
    { key: 'morning', label: 'أذكار الصباح', icon: 'Sun' },
    { key: 'evening', label: 'أذكار المساء', icon: 'Moon' },
    { key: 'sleeping', label: 'أذكار النوم', icon: 'Bed' },
    { key: 'food', label: 'أذكار الطعام', icon: 'UtensilsCrossed' },
    { key: 'prayer', label: 'أذكار بعد الصلاة', icon: 'Landmark' },
    { key: 'tasbih', label: 'تسابيح', icon: 'CircleDot' },
];

export const ADHKAR_CATEGORY_KEYS = CUSTOM_ADHKAR_CATEGORIES.map((c) => c.key);

export const ADHKAR_CATEGORY_LABELS = Object.fromEntries(
    CUSTOM_ADHKAR_CATEGORIES.map((c) => [c.key, c.label]),
);

export const MAX_TEXT_LEN = 5000;
export const MAX_FADL_LEN = 1000;
export const MAX_SOURCE_LEN = 500;
export const MAX_REPETITION = 1000;

export function newCustomItemId() {
    try {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) return 'c-' + crypto.randomUUID();
    } catch (_) { /* fall through */ }
    return 'c-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36);
}

function cleanStr(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
}

/**
 * Validate raw input into a stored item. Returns
 * { ok, item, errors } — errors is a list of field names that failed.
 * Never throws on bad input; callers that need a throw use createCustomItem.
 */
export function validateCustomItem(input) {
    const errors = [];
    const src = input && typeof input === 'object' ? input : {};
    const type = src.type === 'dua' ? 'dua' : (src.type === 'adhkar' ? 'adhkar' : (src.type === 'seer' ? 'seer' : (src.type === 'book' ? 'book' : (src.type === 'book-folder' ? 'book-folder' : ''))));
    if (!type) errors.push('type');
    const textMax = type === 'seer' ? MAX_SEER_TEXT_LEN : MAX_TEXT_LEN;
    const text = cleanStr(src.text, textMax);
    /* Books carry their content in the PDF file (name + localFile), not
     * in `text` — so the text requirement does not apply to them.
     * Book folders carry only a name. */
    if (type !== 'book' && type !== 'book-folder' && !text) errors.push('text');
    if (String(src.text || '').trim().length > textMax) errors.push('text-too-long');
    let category = '';
    if (type === 'adhkar') {
        category = String(src.category || '');
        if (!ADHKAR_CATEGORY_KEYS.includes(category)) errors.push('category');
    }
    let repetition = 3;
    if (type === 'adhkar') {
        const r = Math.floor(Number(src.repetition));
        repetition = Number.isFinite(r) && r >= 1 ? Math.min(r, MAX_REPETITION) : 3;
    } else {
        repetition = 1;
    }
    const fadl = cleanStr(src.fadl, MAX_FADL_LEN);
    const source = cleanStr(src.source, MAX_SOURCE_LEN);
    /* Rukn 1.1.7: a biography needs the person's name; title/dates optional. */
    const name = cleanStr(src.name, MAX_SEER_NAME_LEN);
    const bioTitle = cleanStr(src.title, MAX_SEER_TITLE_LEN);
    const dates = cleanStr(src.dates, MAX_SEER_DATES_LEN);
    if (type === 'seer' && !name) errors.push('name');
    /* Rukn 1.1.8: a user book needs a title and an attached PDF file
     * (localFile is set by the main-process books service). */
    const bookName = cleanStr(src.name, MAX_BOOK_NAME_LEN);
    const bookAuthor = cleanStr(src.author, MAX_BOOK_AUTHOR_LEN);
    const bookDesc = cleanStr(src.description, MAX_BOOK_DESC_LEN);
    const fileName = cleanStr(src.fileName, 300);
    const fileSize = Math.floor(Number(src.fileSize));
    const localFile = cleanStr(src.localFile, 500);
    const coverFile = cleanStr(src.coverFile, 500);
    const toc = validateTocEntries(src.toc);
    if (type === 'book' && !bookName) errors.push('name');
    if (type === 'book' && !localFile) errors.push('file');
    if (type === 'book' && !(Number.isFinite(fileSize) && fileSize > 0 && fileSize <= MAX_BOOK_FILE_SIZE)) errors.push('file-size');
    /* Rukn 1.1.9: a user folder is just a name; a user book may name the
     * folder it lives in (folderId: 'my-books' or a user-folder id). */
    if (type === 'book-folder' && !bookName) errors.push('name');
    const folderId = cleanStr(src.folderId, 100);
    /* Share/review status — carried through for every type, defaults private. */
    const shareStatus = SHARE_STATUSES.includes(src.shareStatus) ? src.shareStatus : 'private';
    const shareIssueUrl = cleanStr(src.shareIssueUrl, 500);
    const shareIssueNumber = Math.floor(Number(src.shareIssueNumber)) || 0;
    const shareNote = cleanStr(src.shareNote, 1000);
    if (errors.length) return { ok: false, item: null, errors };
    return {
        ok: true,
        errors: [],
        item: {
            id: typeof src.id === 'string' && src.id ? src.id : newCustomItemId(),
            type,
            text,
            category,
            repetition,
            fadl,
            source,
            name: type === 'book' ? bookName : name,
            title: bioTitle,
            dates,
            author: bookAuthor,
            description: bookDesc,
            fileName,
            fileSize: Number.isFinite(fileSize) ? fileSize : 0,
            localFile,
            coverFile,
            toc,
            folderId: type === 'book' ? folderId : '',
            shareStatus,
            shareIssueUrl,
            shareIssueNumber,
            shareNote,
            createdAt: Number(src.createdAt) || Date.now(),
            updatedAt: Date.now(),
        },
    };
}

/** Validate and build an item, or throw an Error naming the bad fields. */
export function createCustomItem(input) {
    const v = validateCustomItem(input);
    if (!v.ok) throw new Error('invalid custom item: ' + v.errors.join(', '));
    return v.item;
}

/** Pure list ops — inputs are never mutated. */
export function addCustomItem(list, input) {
    const item = createCustomItem(input);
    return [...(Array.isArray(list) ? list : []), item];
}

export function updateCustomItem(list, id, patch) {
    const arr = Array.isArray(list) ? list : [];
    const idx = arr.findIndex((x) => x && x.id === id);
    if (idx < 0) return arr;
    const v = validateCustomItem({ ...arr[idx], ...patch, id });
    if (!v.ok) throw new Error('invalid custom item: ' + v.errors.join(', '));
    const next = [...arr];
    next[idx] = { ...v.item, createdAt: arr[idx].createdAt || v.item.createdAt };
    return next;
}

export function removeCustomItem(list, id) {
    return (Array.isArray(list) ? list : []).filter((x) => x && x.id !== id);
}

export function customAdhkarItems(list) {
    return (Array.isArray(list) ? list : []).filter((x) => x && x.type === 'adhkar');
}

export function customDuaItems(list) {
    return (Array.isArray(list) ? list : []).filter((x) => x && x.type === 'dua');
}

/* Rukn 1.1.7: user-added biographies ("السير"). */
export function seerItems(list) {
    return (Array.isArray(list) ? list : []).filter((x) => x && x.type === 'seer');
}

/* Rukn 1.1.8: user-added books ("كتب"). */
export function bookItems(list) {
    return (Array.isArray(list) ? list : []).filter((x) => x && x.type === 'book');
}

/* Rukn 1.1.9: user-created folders inside "كتبي" (type 'book-folder'). */
export function bookFolders(list) {
    return (Array.isArray(list) ? list : []).filter((x) => x && x.type === 'book-folder');
}

export function countCustomByCategory(list) {
    const out = {};
    for (const it of customAdhkarItems(list)) {
        out[it.category] = (out[it.category] || 0) + 1;
    }
    return out;
}

/**
 * Merge custom adhkar into the bundled categories (new array, inputs
 * untouched). Custom items are appended at the end of their category in
 * the bundled item shape, with `_custom: true` and an id prefixed
 * 'custom:' so the reader/counter can tell them apart and show the
 * "من إضافاتك" badge.
 */
export function mergeCustomAdhkar(bundled, customItems) {
    const cats = (Array.isArray(bundled) ? bundled : []).map((c) => ({
        ...c,
        array: [...(c.array || [])],
    }));
    for (const item of customAdhkarItems(customItems)) {
        const cat = cats.find((c) => c.key === item.category);
        if (!cat) continue;
        cat.array.push({
            id: 'custom:' + item.id,
            title: '',
            adhkar: item.text,
            description: item.fadl || '',
            source: item.source || '',
            repetition: item.repetition || 3,
            _custom: true,
            _customId: item.id,
        });
    }
    return cats;
}
