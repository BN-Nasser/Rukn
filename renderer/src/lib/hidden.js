/* Rukn 1.1.10 — hide/unhide helpers (NO-DELETE RULE).
 * Keys must match electron/services/hidden.service.mjs exactly. */

export function bookKey(book) {
    if (!book) return null;
    if (book._custom) return 'custom:' + book._customId;
    return 'book:' + book.id;
}

export function bookFolderKey(folder) {
    if (!folder || !folder.id) return null;
    return String(folder.id);
}

export function personKey(personId) { return 'person:' + personId; }
export function courseKey(personId, courseId) { return 'course:' + personId + ':' + courseId; }
export function episodeKey(personId, courseId, videoId) { return 'episode:' + personId + ':' + courseId + ':' + videoId; }

/* Rukn 1.1.11: user adhkar/du'as and user biographies — hidden by
 * custom-content id ('custom:<id>'), same shape as custom books. */
export function adhkarKey(item) {
    const id = item && (item._customId || item.id);
    return id ? 'custom:' + String(id) : null;
}
export function seerKey(item) {
    const id = item && (item._customId || item.id);
    return id ? 'custom:' + String(id) : null;
}

export function isBookHidden(hidden, book) {
    const k = bookKey(book);
    return !!k && Array.isArray(hidden?.books) && hidden.books.includes(k);
}

export function isFolderHidden(hidden, folder) {
    const k = bookFolderKey(folder);
    return !!k && Array.isArray(hidden?.bookFolders) && hidden.bookFolders.includes(k);
}

export function isPersonHidden(hidden, personId) {
    return Array.isArray(hidden?.courses) && hidden.courses.includes(personKey(personId));
}

export function isCourseHidden(hidden, personId, courseId) {
    return Array.isArray(hidden?.courses) && hidden.courses.includes(courseKey(personId, courseId));
}

export function isEpisodeHidden(hidden, personId, courseId, videoId) {
    return Array.isArray(hidden?.courses) && hidden.courses.includes(episodeKey(personId, courseId, videoId));
}

export function isAdhkarHidden(hidden, item) {
    const k = adhkarKey(item);
    return !!k && Array.isArray(hidden?.adhkar) && hidden.adhkar.includes(k);
}

export function isSeerHidden(hidden, item) {
    const k = seerKey(item);
    return !!k && Array.isArray(hidden?.seer) && hidden.seer.includes(k);
}

export function visibleCustomItems(hidden, scope, items) {
    const arr = hidden && Array.isArray(hidden[scope]) ? hidden[scope] : null;
    if (!arr) return items || [];
    const keyFn = scope === 'seer' ? seerKey : adhkarKey;
    return (items || []).filter((it) => !arr.includes(keyFn(it)));
}

export function hiddenCustomItems(hidden, scope, items) {
    const arr = hidden && Array.isArray(hidden[scope]) ? hidden[scope] : null;
    if (!arr) return [];
    const keyFn = scope === 'seer' ? seerKey : adhkarKey;
    return (items || []).filter((it) => arr.includes(keyFn(it)));
}

export function hiddenBooks(hidden, books) {
    if (!Array.isArray(hidden?.books)) return [];
    return (books || []).filter((b) => hidden.books.includes(bookKey(b)));
}

export function visibleBooks(hidden, books) {
    if (!Array.isArray(hidden?.books)) return books || [];
    return (books || []).filter((b) => !hidden.books.includes(bookKey(b)));
}
