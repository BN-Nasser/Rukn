/* Backup folder format (Stage 5 §5.1): one JSON file, `rukn-backup`
 * v1 — settings, khatma plan+history, bookmarks, notes, tasbih stats,
 * reading state, widget settings. The backup must NEVER contain
 * credentials: anything matching a secret pattern (token/key/password
 * shaped keys or values) refuses the whole write. Pure format logic;
 * file IO lives in electron/services/backup.service.mjs (desktop) and
 * the mobile bridge. */

export const BACKUP_FORMAT = 'rukn-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_FILE = 'rukn-backup.json';
export const BACKUP_PREV_FILE = 'rukn-backup.prev.json';

/* localStorage keys carried in the backup (reading/khatma/notes/goals). */
export const BACKUP_LOCAL_KEYS = {
    khatma: 'rukn-khatmah-v1',
    /* user courses/playlists metadata + lesson lists (no media files) */
    userCourses: 'rukn-user-courses-v1',
    notes: 'rukn-ayah-notes-v1',
    reading: 'rukn-reader-state-v1',
    goals: 'rukn-goals-v1',
};

const SECRET_KEY_RE = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|auth[_-]?key|session[_-]?id|pin[_-]?hash)/i;
const SECRET_VALUE_RES = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\bghp_[A-Za-z0-9]{20,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    /\bsk-[A-Za-z0-9]{20,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    /\bBearer\s+[A-Za-z0-9._-]{16,}/,
];

/* Deep-scan a value; returns the first offending path or null. */
export function findSecret(value, path = '$') {
    if (typeof value === 'string') {
        return SECRET_VALUE_RES.some((re) => re.test(value)) ? path : null;
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
            const hit = findSecret(value[i], `${path}[${i}]`);
            if (hit) return hit;
        }
        return null;
    }
    if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
            if (SECRET_KEY_RE.test(k) && v !== '' && v != null && v !== false) return `${path}.${k}`;
            const hit = findSecret(v, `${path}.${k}`);
            if (hit) return hit;
        }
    }
    return null;
}

const parseMaybe = (v) => {
    if (typeof v !== 'string') return v ?? null;
    try { return JSON.parse(v); } catch (_) { return null; }
};

/* Build the v1 payload from the app's stores. Throws {code:'secret'}
 * when a secret pattern is present — the caller must not write. */
export function buildBackup({ settings, local = {}, bookmarks = [], widgets = [], now = new Date() } = {}) {
    const cleanSettings = { ...(settings || {}) };
    /* the backup folder path itself is machine-local, not portable */
    delete cleanSettings.backup_folder;
    delete cleanSettings.backup_last_saved;
    const payload = {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        savedAt: now.toISOString(),
        app: 'rukn',
        data: {
            settings: cleanSettings,
            khatma: parseMaybe(local.khatma),
            bookmarks: Array.isArray(bookmarks) ? bookmarks : [],
            notes: parseMaybe(local.notes),
            tasbih: {
                stats: (settings && settings.tasbih_stats) || null,
                state: (settings && settings.tasbih_state) || null,
                free: (settings && settings.free_dhikr) || null,
                custom: (settings && settings.custom_tasbih) || [],
            },
            reading: parseMaybe(local.reading),
            goals: parseMaybe(local.goals),
            userCourses: parseMaybe(local.userCourses),
            widgets: Array.isArray(widgets) ? widgets : [],
        },
    };
    const hit = findSecret(payload);
    if (hit) {
        const err = new Error(`secret pattern in backup at ${hit} — refusing to write`);
        err.code = 'secret';
        err.path = hit;
        throw err;
    }
    return payload;
}

export function parseBackup(text) {
    let obj;
    try { obj = typeof text === 'string' ? JSON.parse(text) : text; }
    catch (_) { const e = new Error('backup is not valid JSON'); e.code = 'invalid'; throw e; }
    if (!obj || obj.format !== BACKUP_FORMAT || obj.version !== BACKUP_VERSION || !obj.data || typeof obj.data !== 'object') {
        const e = new Error('not a rukn-backup v1 file');
        e.code = 'invalid';
        throw e;
    }
    const hit = findSecret(obj);
    if (hit) { const e = new Error(`secret pattern in backup at ${hit}`); e.code = 'secret'; throw e; }
    return obj;
}

/* What restore applies: settings entries + localStorage entries.
 * Bookmarks/widgets are returned for the caller to apply via bridges. */
export function restorePlan(payload) {
    const p = parseBackup(payload);
    const d = p.data;
    const local = {};
    if (d.khatma != null) local[BACKUP_LOCAL_KEYS.khatma] = JSON.stringify(d.khatma);
    if (d.notes != null) local[BACKUP_LOCAL_KEYS.notes] = JSON.stringify(d.notes);
    if (d.reading != null) local[BACKUP_LOCAL_KEYS.reading] = JSON.stringify(d.reading);
    if (d.goals != null) local[BACKUP_LOCAL_KEYS.goals] = JSON.stringify(d.goals);
    if (d.userCourses != null) local[BACKUP_LOCAL_KEYS.userCourses] = JSON.stringify(d.userCourses);
    return {
        settings: d.settings && typeof d.settings === 'object' ? { ...d.settings } : {},
        local,
        bookmarks: Array.isArray(d.bookmarks) ? d.bookmarks : [],
        widgets: Array.isArray(d.widgets) ? d.widgets : [],
        savedAt: p.savedAt || null,
    };
}

/* Collect the localStorage side (injectable storage for tests). */
export function collectLocal(storage) {
    const st = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    const out = {};
    if (!st) return out;
    for (const [name, key] of Object.entries(BACKUP_LOCAL_KEYS)) {
        try { out[name] = st.getItem(key); } catch (_) { out[name] = null; }
    }
    return out;
}

export function applyLocal(plan, storage) {
    const st = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    if (!st || !plan) return 0;
    let n = 0;
    for (const [k, v] of Object.entries(plan.local || {})) {
        try { st.setItem(k, v); n += 1; } catch (_) { /* quota */ }
    }
    return n;
}
