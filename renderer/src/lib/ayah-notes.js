// Ayah notes (ملاحظات على الآيات) — one personal note per ayah, stored in
// localStorage. Pure logic, no React/DOM: storage is injectable for tests.
//
// Storage key: 'rukn-ayah-notes-v1'
// Stored shape: { "surah:ayah": { surah, ayah, text, updatedAt }, ... }
//   updatedAt is an ISO-8601 string.
//
// Every function takes an optional storage object ({ getItem, setItem }) as
// its LAST argument; without one it uses globalThis.localStorage when
// available. Nothing here throws: corrupt JSON reads as "no notes", and a
// missing/failing storage makes writes report failure via their return value.

export const AYAH_NOTES_KEY = 'rukn-ayah-notes-v1';

function resolveStorage(storage) {
    if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
        return storage;
    }
    try {
        const local = globalThis.localStorage;
        if (local && typeof local.getItem === 'function' && typeof local.setItem === 'function') return local;
    } catch {
        // Accessing localStorage itself can throw (blocked cookies etc.).
    }
    return null;
}

function validAyahRef(surah, ayah) {
    const s = Number(surah);
    const a = Number(ayah);
    if (!Number.isInteger(s) || s < 1 || s > 114) return null;
    if (!Number.isInteger(a) || a < 1) return null;
    return { surah: s, ayah: a };
}

/** Storage key for one ayah's note, e.g. noteKey(2, 255) === '2:255'. */
export function noteKey(surah, ayah) {
    return `${Number(surah)}:${Number(ayah)}`;
}

function cleanNote(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const ref = validAyahRef(raw.surah, raw.ayah);
    if (!ref || typeof raw.text !== 'string' || raw.text.trim() === '') return null;
    return {
        surah: ref.surah,
        ayah: ref.ayah,
        text: raw.text,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    };
}

// Read the whole notes map. Corrupt JSON, a non-object payload, or a
// throwing storage all read as an empty map; malformed entries are dropped.
function readNotes(storage) {
    const store = resolveStorage(storage);
    if (!store) return {};
    let parsed;
    try {
        const raw = store.getItem(AYAH_NOTES_KEY);
        if (!raw) return {};
        parsed = JSON.parse(raw);
    } catch {
        return {};
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const notes = {};
    for (const value of Object.values(parsed)) {
        const note = cleanNote(value);
        if (note) notes[noteKey(note.surah, note.ayah)] = note;
    }
    return notes;
}

function writeNotes(notes, storage) {
    const store = resolveStorage(storage);
    if (!store) return false;
    try {
        store.setItem(AYAH_NOTES_KEY, JSON.stringify(notes));
        return true;
    } catch {
        return false;
    }
}

/** All notes as an array of { surah, ayah, text, updatedAt }, sorted by surah then ayah. */
export function listNotes(storage) {
    return Object.values(readNotes(storage)).sort(
        (x, y) => x.surah - y.surah || x.ayah - y.ayah,
    );
}

/** The note for one ayah, or null when there is none / the ref is invalid. */
export function getNote(surah, ayah, storage) {
    const ref = validAyahRef(surah, ayah);
    if (!ref) return null;
    return readNotes(storage)[noteKey(ref.surah, ref.ayah)] ?? null;
}

/**
 * Create or replace the note for one ayah (one note per ayah: setting again
 * overwrites). Empty/whitespace/non-string text deletes the note instead.
 * Returns the saved note, or null when the note was deleted, the ref is
 * invalid, or the write could not be persisted.
 */
export function setNote(surah, ayah, text, storage) {
    const ref = validAyahRef(surah, ayah);
    if (!ref) return null;
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (cleanText === '') {
        deleteNote(ref.surah, ref.ayah, storage);
        return null;
    }
    const notes = readNotes(storage);
    const note = {
        surah: ref.surah,
        ayah: ref.ayah,
        text: cleanText,
        updatedAt: new Date().toISOString(),
    };
    notes[noteKey(ref.surah, ref.ayah)] = note;
    return writeNotes(notes, storage) ? { ...note } : null;
}

/** Delete the note for one ayah. Returns true when a note was removed. */
export function deleteNote(surah, ayah, storage) {
    const ref = validAyahRef(surah, ayah);
    if (!ref) return false;
    const notes = readNotes(storage);
    const key = noteKey(ref.surah, ref.ayah);
    if (!(key in notes)) return false;
    delete notes[key];
    return writeNotes(notes, storage);
}
