/* Mushaf marks — the user's own bookmarks, notes and highlights (Rukn 1.1.17).
 * Pure logic + localStorage persistence, shared by desktop and mobile.
 * Stores NO Quran text — only positions (surah / ayah / page) and notes
 * the user writes himself, plus highlight colours.
 *
 * Rukn 1.1.17 — tadabbur journal (دفتر التدبر): longer dated reflections
 * the user writes after reading, linked to an ayah. They live in THIS
 * same store (same key, same array family as notes) so the journal and
 * the ayah notes never diverge: one entry per reflection (several per
 * ayah over time are fine), each with its own id. Journal entries are
 * hidden, never deleted (NO-DELETE RULE) — hidden ones live in a
 * «مخفية» section and can be restored.
 *
 * NO-DELETE rule note: bookmarks / notes / highlights are the USER's own
 * marks, not app content — toggling one off or clearing a note is
 * un-saving, which is allowed. Nothing in the app's content is touched.
 *
 * Storage key 'rukn-mushaf-marks-v1', shape:
 *   { lastPage: { surah, page, ayah, at } | null,
 *     pages: [{ page, surah, at }],          // page bookmarks, newest first
 *     ayahs: [{ surah, ayah, at }],          // ayah bookmarks, newest first
 *     notes: [{ surah, ayah, text, at }],    // one note per ayah
 *     highlights: [{ surah, ayah, color, at }],  // one colour per ayah
 *     journal: [{ id, surah, ayah, text, at, updatedAt, hidden }] }
 * loadMarks() never throws: corrupt, foreign or out-of-range data is
 * sanitised (bad entries dropped, text clamped to 2000 chars).
 * Follows the safeStorage + JSON pattern of khatmah.js. */

export const STORAGE_KEY = 'rukn-mushaf-marks-v1';

export const MAX_NOTE_CHARS = 2000;
export const MAX_JOURNAL_CHARS = 5000;
export const MAX_JOURNAL_ENTRIES = 500;

/* Allowed highlight colours (id, Arabic label, translucent background). */
export const HIGHLIGHT_COLORS = [
    { id: 'gold', label: 'ذهبي', bg: 'rgba(232,201,106,.35)' },
    { id: 'rose', label: 'وردي', bg: 'rgba(244,114,182,.32)' },
    { id: 'teal', label: 'تركوازي', bg: 'rgba(45,212,191,.30)' },
    { id: 'green', label: 'أخضر', bg: 'rgba(74,222,128,.30)' },
    { id: 'blue', label: 'أزرق', bg: 'rgba(96,165,250,.32)' },
];

const COLOR_IDS = new Set(HIGHLIGHT_COLORS.map((c) => c.id));

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

/* --- validation helpers (clamp, never throw) --- */

function validInt(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    const i = Math.trunc(n);
    if (i < min || i > max) return null;
    return i;
}

function validSurah(v) { return validInt(v, 1, 114); }
function validPage(v) { return validInt(v, 1, 604); }
function validAyah(v) { return validInt(v, 1, 1000000); }

function validAt(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function cleanText(v) {
    if (typeof v !== 'string') return null;
    return v.slice(0, MAX_NOTE_CHARS);
}

function newestFirst(list) {
    return [...list].sort((a, b) => (b.at || 0) - (a.at || 0));
}

/* --- state --- */

export function emptyMarks() {
    return { lastPage: null, pages: [], ayahs: [], notes: [], highlights: [], journal: [] };
}

function makeJournalId() {
    return `j-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function sanitize(raw) {
    const m = emptyMarks();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return m;

    if (raw.lastPage && typeof raw.lastPage === 'object') {
        const surah = validSurah(raw.lastPage.surah);
        const page = validPage(raw.lastPage.page);
        const ayah = raw.lastPage.ayah == null ? null : validAyah(raw.lastPage.ayah);
        if (surah !== null && page !== null && ayah !== null) {
            m.lastPage = { surah, page, ayah, at: validAt(raw.lastPage.at) };
        }
    }

    if (Array.isArray(raw.pages)) {
        const seen = new Set();
        for (const e of raw.pages) {
            if (!e || typeof e !== 'object') continue;
            const page = validPage(e.page);
            const surah = validSurah(e.surah);
            if (page === null || surah === null || seen.has(page)) continue;
            seen.add(page);
            m.pages.push({ page, surah, at: validAt(e.at) });
        }
    }

    if (Array.isArray(raw.ayahs)) {
        const seen = new Set();
        for (const e of raw.ayahs) {
            if (!e || typeof e !== 'object') continue;
            const surah = validSurah(e.surah);
            const ayah = validAyah(e.ayah);
            if (surah === null || ayah === null) continue;
            const key = `${surah}:${ayah}`;
            if (seen.has(key)) continue;
            seen.add(key);
            m.ayahs.push({ surah, ayah, at: validAt(e.at) });
        }
    }

    if (Array.isArray(raw.notes)) {
        const seen = new Set();
        for (const e of raw.notes) {
            if (!e || typeof e !== 'object') continue;
            const surah = validSurah(e.surah);
            const ayah = validAyah(e.ayah);
            const text = cleanText(e.text);
            if (surah === null || ayah === null || text === null || text.trim() === '') continue;
            const key = `${surah}:${ayah}`;
            if (seen.has(key)) continue;
            seen.add(key);
            m.notes.push({ surah, ayah, text, at: validAt(e.at) });
        }
    }

    if (Array.isArray(raw.highlights)) {
        const seen = new Set();
        for (const e of raw.highlights) {
            if (!e || typeof e !== 'object') continue;
            const surah = validSurah(e.surah);
            const ayah = validAyah(e.ayah);
            if (surah === null || ayah === null || !COLOR_IDS.has(e.color)) continue;
            const key = `${surah}:${ayah}`;
            if (seen.has(key)) continue;
            seen.add(key);
            m.highlights.push({ surah, ayah, color: e.color, at: validAt(e.at) });
        }
    }

    /* Tadabbur journal (1.1.17): dated reflections linked to an ayah.
     * Several entries per ayah are fine — each has its own id. Entries
     * are hidden, never deleted (NO-DELETE RULE). */
    if (Array.isArray(raw.journal)) {
        const seen = new Set();
        for (const e of raw.journal) {
            if (!e || typeof e !== 'object') continue;
            const surah = validSurah(e.surah);
            const ayah = validAyah(e.ayah);
            if (surah === null || ayah === null) continue;
            const text = typeof e.text === 'string' ? e.text.slice(0, MAX_JOURNAL_CHARS) : '';
            if (text.trim() === '') continue;
            const id = typeof e.id === 'string' && e.id ? e.id : makeJournalId();
            if (seen.has(id)) continue;
            seen.add(id);
            m.journal.push({
                id,
                surah,
                ayah,
                text,
                at: validAt(e.at),
                updatedAt: validAt(e.updatedAt) || validAt(e.at),
                hidden: Boolean(e.hidden),
            });
            if (m.journal.length >= MAX_JOURNAL_ENTRIES) break;
        }
    }

    m.pages = newestFirst(m.pages);
    m.ayahs = newestFirst(m.ayahs);
    m.notes = newestFirst(m.notes);
    m.highlights = newestFirst(m.highlights);
    m.journal = newestFirst(m.journal);
    return m;
}

export function loadMarks() {
    const store = safeStorage();
    if (!store) return emptyMarks();
    let raw;
    try {
        raw = store.getItem(STORAGE_KEY);
    } catch (_) {
        return emptyMarks();
    }
    if (!raw) return emptyMarks();
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (_) {
        return emptyMarks();
    }
    try {
        return sanitize(parsed);
    } catch (_) {
        return emptyMarks();
    }
}

export function saveMarks(marks) {
    const store = safeStorage();
    if (!store) return false;
    try {
        store.setItem(STORAGE_KEY, JSON.stringify(sanitize(marks)));
        return true;
    } catch (_) {
        return false;
    }
}

/* --- last page (auto-saved reading position) --- */

export function recordLastPage({ surah, page, ayah } = {}) {
    const s = validSurah(surah);
    const p = validPage(page);
    const a = ayah == null ? null : validAyah(ayah);
    if (s === null || p === null || a === null) return null;
    const marks = loadMarks();
    marks.lastPage = { surah: s, page: p, ayah: a, at: Date.now() };
    if (!saveMarks(marks)) return null;
    return { ...marks.lastPage };
}

export function getLastPage() {
    const last = loadMarks().lastPage;
    return last ? { ...last } : null;
}

/* --- page bookmarks --- */

export function togglePageBookmark(page, surah) {
    const p = validPage(page);
    const s = validSurah(surah);
    if (p === null || s === null) return false;
    const marks = loadMarks();
    const i = marks.pages.findIndex((e) => e.page === p);
    let bookmarked;
    if (i >= 0) {
        marks.pages.splice(i, 1);
        bookmarked = false;
    } else {
        marks.pages.unshift({ page: p, surah: s, at: Date.now() });
        bookmarked = true;
    }
    if (!saveMarks(marks)) return false;
    return bookmarked;
}

export function isPageBookmarked(page) {
    const p = validPage(page);
    if (p === null) return false;
    return loadMarks().pages.some((e) => e.page === p);
}

export function listPageBookmarks() {
    return newestFirst(loadMarks().pages).map((e) => ({ ...e }));
}

/* --- ayah bookmarks --- */

export function toggleAyahBookmark(surah, ayah) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null) return false;
    const marks = loadMarks();
    const i = marks.ayahs.findIndex((e) => e.surah === s && e.ayah === a);
    let bookmarked;
    if (i >= 0) {
        marks.ayahs.splice(i, 1);
        bookmarked = false;
    } else {
        marks.ayahs.unshift({ surah: s, ayah: a, at: Date.now() });
        bookmarked = true;
    }
    if (!saveMarks(marks)) return false;
    return bookmarked;
}

export function isAyahBookmarked(surah, ayah) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null) return false;
    return loadMarks().ayahs.some((e) => e.surah === s && e.ayah === a);
}

export function listAyahBookmarks() {
    return newestFirst(loadMarks().ayahs).map((e) => ({ ...e }));
}

/* --- notes on ayahs (one note per ayah; blank text removes it) --- */

export function setNote(surah, ayah, text) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null || typeof text !== 'string') return false;
    const marks = loadMarks();
    const i = marks.notes.findIndex((e) => e.surah === s && e.ayah === a);
    if (text.trim() === '') {
        if (i >= 0) marks.notes.splice(i, 1);
        if (!saveMarks(marks)) return false;
        return false;
    }
    const clean = cleanText(text);
    if (i >= 0) {
        marks.notes[i] = { surah: s, ayah: a, text: clean, at: Date.now() };
    } else {
        marks.notes.unshift({ surah: s, ayah: a, text: clean, at: Date.now() });
    }
    if (!saveMarks(marks)) return false;
    return true;
}

export function getNote(surah, ayah) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null) return '';
    const found = loadMarks().notes.find((e) => e.surah === s && e.ayah === a);
    return found ? found.text : '';
}

export function listNotes() {
    return newestFirst(loadMarks().notes).map((e) => ({ ...e }));
}

export function hasNote(surah, ayah) {
    return getNote(surah, ayah) !== '';
}

/* --- highlights on ayahs (one colour per ayah; null clears it) --- */

export function setHighlight(surah, ayah, colorId) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null) return false;
    if (colorId !== null && !COLOR_IDS.has(colorId)) return false;
    const marks = loadMarks();
    const i = marks.highlights.findIndex((e) => e.surah === s && e.ayah === a);
    if (colorId === null) {
        if (i >= 0) marks.highlights.splice(i, 1);
        if (!saveMarks(marks)) return false;
        return false;
    }
    if (i >= 0) {
        marks.highlights[i] = { surah: s, ayah: a, color: colorId, at: Date.now() };
    } else {
        marks.highlights.unshift({ surah: s, ayah: a, color: colorId, at: Date.now() });
    }
    if (!saveMarks(marks)) return false;
    return true;
}

export function getHighlight(surah, ayah) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null) return null;
    const found = loadMarks().highlights.find((e) => e.surah === s && e.ayah === a);
    return found ? found.color : null;
}

export function listHighlights() {
    return newestFirst(loadMarks().highlights).map((e) => ({ ...e }));
}

/* --- tadabbur journal (Rukn 1.1.17) ---
 * Dated reflections linked to an ayah, stored in this same marks store
 * (same key as the ayah notes, so the journal and the notes share one
 * storage and never diverge). Several entries per ayah are fine.
 * Entries are hidden, never deleted (NO-DELETE RULE). */

/* Add a reflection for an ayah. Returns the new entry, or null when the
 * surah/ayah is invalid or the text is blank. */
export function addJournalEntry(surah, ayah, text) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null || typeof text !== 'string' || text.trim() === '') return null;
    const marks = loadMarks();
    const now = Date.now();
    const entry = {
        id: makeJournalId(),
        surah: s,
        ayah: a,
        text: text.slice(0, MAX_JOURNAL_CHARS),
        at: now,
        updatedAt: now,
        hidden: false,
    };
    marks.journal.unshift(entry);
    if (marks.journal.length > MAX_JOURNAL_ENTRIES) marks.journal.length = MAX_JOURNAL_ENTRIES;
    if (!saveMarks(marks)) return null;
    return { ...entry };
}

/* Edit an entry's text (blank text leaves the entry untouched — hiding
 * is the way to remove one from view). Returns true on success. */
export function updateJournalEntry(id, text) {
    if (typeof id !== 'string' || !id || typeof text !== 'string' || text.trim() === '') return false;
    const marks = loadMarks();
    const entry = marks.journal.find((e) => e.id === id);
    if (!entry) return false;
    entry.text = text.slice(0, MAX_JOURNAL_CHARS);
    entry.updatedAt = Date.now();
    if (!saveMarks(marks)) return false;
    return true;
}

/* Hide / unhide an entry (NO-DELETE RULE). Returns true on success. */
export function setJournalHidden(id, hidden) {
    if (typeof id !== 'string' || !id) return false;
    const marks = loadMarks();
    const entry = marks.journal.find((e) => e.id === id);
    if (!entry) return false;
    entry.hidden = Boolean(hidden);
    entry.updatedAt = Date.now();
    if (!saveMarks(marks)) return false;
    return true;
}

/* All visible entries, newest first. */
export function listJournal() {
    return newestFirst(loadMarks().journal.filter((e) => !e.hidden)).map((e) => ({ ...e }));
}

/* Hidden entries (the «مخفية» section), newest first. */
export function listHiddenJournal() {
    return newestFirst(loadMarks().journal.filter((e) => e.hidden)).map((e) => ({ ...e }));
}

/* Entries for one ayah (visible only), newest first. */
export function getJournalForAyah(surah, ayah) {
    const s = validSurah(surah);
    const a = validAyah(ayah);
    if (s === null || a === null) return [];
    return newestFirst(
        loadMarks().journal.filter((e) => !e.hidden && e.surah === s && e.ayah === a),
    ).map((e) => ({ ...e }));
}

export function journalCount() {
    return loadMarks().journal.filter((e) => !e.hidden).length;
}
