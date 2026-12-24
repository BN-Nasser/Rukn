/* Rukn hybrid sync — tier 2 pure logic: the user's OWN Google Drive
 * appDataFolder (hidden, app-only, counts against the user's Drive
 * quota — 15GB free shared with Gmail/Photos). Opt-in only.
 *
 * What lives here (heavier or more private than tier 1):
 *  - ayah notes (per-ayah merge, deletion tombstones)
 *  - custom adhkar + custom tasbih (full copy; also light-synced)
 *  - background/wallpaper choices (art itself re-downloads from the
 *    public Pages library / bundled previews — no image bytes sync)
 *  - the full rukn-backup file (separate Drive file, restore on demand)
 * Videos/downloads/PIN/search history never sync anywhere. */

import { findSecret } from './backup.js';
import { mergeCustomAdhkar, stableStringify } from './sync-core.js';

export const DRIVE_FORMAT = 'rukn-drive';
export const DRIVE_VERSION = 1;
export const DRIVE_FILE = 'rukn-drive-v1.json';
export const DRIVE_BACKUP_FILE = 'rukn-backup.json';
export const DRIVE_MAX_BYTES = 10 * 1024 * 1024; /* notes text, generous */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

export const DRIVE_SECTIONS = ['notes', 'customAdhkar', 'backgrounds'];
export const DRIVE_SECTION_LABELS = {
    notes: 'ملاحظات الآيات',
    customAdhkar: 'الأذكار المخصصة ومجموعاتها',
    backgrounds: 'اختيارات الخلفيات والمظهر',
    backup: 'النسخة الاحتياطية الكاملة',
};

export const DRIVE_CATALOG = [
    { section: 'notes', label: 'ملاحظات الآيات (نصوصك الخاصة)', typical: 'حسب ملاحظاتك — غالباً أقل من 100KB' },
    { section: 'customAdhkar', label: 'الأذكار المخصصة ومجموعاتها وترتيبها وخلفياتها', typical: '١–٥٠ KB' },
    { section: 'backgrounds', label: 'اختيار خلفية التطبيق والثيم (الصور نفسها بتنزل من المكتبة العامة)', typical: 'أقل من ١ KB' },
    { section: 'backup', label: 'ملف النسخة الاحتياطية الكاملة rukn-backup.json (استرجاع يدوي)', typical: '١٠–٥٠٠ KB' },
];
export const DRIVE_QUOTA = 'مساحتك انت: Drive المجاني 15GB مشتركة مع Gmail والصور — ملفات رُكن هنا كيلوبايتات، ومخفية في appDataFolder لا تظهر في واجهة Drive ولا يراها غير رُكن';

const parseMaybe = (v) => {
    if (v == null) return null;
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch (_) { return null; }
};

export function collectDriveSections({ settings = {}, notes = null, notesRemoved = {} } = {}) {
    const noteMap = parseMaybe(notes) || {};
    return {
        notes: {
            items: (noteMap && typeof noteMap === 'object' && !Array.isArray(noteMap)) ? noteMap : {},
            removed: (notesRemoved && typeof notesRemoved === 'object') ? { ...notesRemoved } : {},
        },
        customAdhkar: {
            custom_adhkar: settings.custom_adhkar || { version: 1, groups: [], items: [] },
            custom_tasbih: Array.isArray(settings.custom_tasbih) ? settings.custom_tasbih : [],
        },
        backgrounds: {
            bg_wallpaper: settings.bg_wallpaper || '',
            home_hero_bg: settings.home_hero_bg || '',
            theme_name: settings.theme_name || '',
            dark_mode: settings.dark_mode !== false,
        },
    };
}

export function buildDrivePayload({ settings, notes, notesRemoved, meta = {}, enabled = {}, deviceId = '', deviceName = '', now = new Date() } = {}) {
    const raw = collectDriveSections({ settings, notes, notesRemoved });
    const sections = {};
    const nextMeta = { ...meta };
    for (const name of DRIVE_SECTIONS) {
        if (enabled[name] === false) continue;
        const prev = meta[name] || {};
        const fingerprint = fingerprintOf(raw[name]);
        const updatedAt = prev.fingerprint === fingerprint && prev.updatedAt ? prev.updatedAt : now.toISOString();
        nextMeta[name] = { fingerprint, updatedAt };
        sections[name] = { updatedAt, deviceId, data: raw[name] };
    }
    const payload = {
        format: DRIVE_FORMAT, version: DRIVE_VERSION,
        updatedAt: now.toISOString(), deviceId, deviceName, sections,
    };
    validateDrivePayload(payload);
    return { payload, meta: nextMeta };
}

export function fingerprintOf(data) {
    const text = stableStringify(data ?? null);
    let h = 5381;
    for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return `${text.length}:${(h >>> 0).toString(36)}`;
}

export function validateDrivePayload(payload) {
    if (!payload || payload.format !== DRIVE_FORMAT || payload.version !== DRIVE_VERSION
        || !payload.sections || typeof payload.sections !== 'object' || Array.isArray(payload.sections)) {
        const e = new Error('not a rukn-drive v1 payload'); e.code = 'invalid'; throw e;
    }
    for (const name of Object.keys(payload.sections)) {
        if (!DRIVE_SECTIONS.includes(name)) {
            const e = new Error(`unknown drive section: ${name}`); e.code = 'invalid'; throw e;
        }
        const sec = payload.sections[name];
        if (!sec || typeof sec !== 'object' || !sec.data || typeof sec.data !== 'object' || Array.isArray(sec.data)) {
            const e = new Error(`bad drive section: ${name}`); e.code = 'invalid'; throw e;
        }
    }
    const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    if (bytes > DRIVE_MAX_BYTES) {
        const e = new Error(`drive payload too large: ${bytes} bytes`); e.code = 'too-large'; throw e;
    }
    const hit = findSecret(payload);
    if (hit) {
        const e = new Error(`secret pattern in drive payload at ${hit} — refusing`);
        e.code = 'secret'; e.path = hit; throw e;
    }
    return payload;
}

const newer = (a, b) => {
    const ta = Date.parse(a?.updatedAt || '') || 0;
    const tb = Date.parse(b?.updatedAt || '') || 0;
    if (ta !== tb) return ta > tb ? a : b;
    return String(a?.deviceId || '') >= String(b?.deviceId || '') ? a : b;
};

/* Notes merge per ayah: newer updatedAt wins; a tombstone newer than
 * the note deletes it; editing after deletion resurrects it. */
export function mergeNotes(a = {}, b = {}) {
    const removed = {};
    for (const src of [a.removed, b.removed]) {
        if (!src || typeof src !== 'object') continue;
        for (const [id, ts] of Object.entries(src)) {
            if (!removed[id] || String(ts) > String(removed[id])) removed[id] = ts;
        }
    }
    const items = {};
    for (const src of [a.items, b.items]) {
        if (!src || typeof src !== 'object') continue;
        for (const [id, note] of Object.entries(src)) {
            if (!note || typeof note.text !== 'string') continue;
            const prev = items[id];
            if (!prev || String(note.updatedAt || '') >= String(prev.updatedAt || '')) items[id] = note;
        }
    }
    for (const [id, ts] of Object.entries(removed)) {
        if (items[id] && String(items[id].updatedAt || '') <= String(ts)) delete items[id];
        else if (items[id]) delete removed[id]; /* edited after deletion */
    }
    return { items, removed };
}

export function mergeDrivePayloads(local, remote) {
    if (!local) return remote ? validateDrivePayload(structuredClone(remote)) : null;
    if (!remote) return validateDrivePayload(structuredClone(local));
    validateDrivePayload(structuredClone(local));
    validateDrivePayload(structuredClone(remote));
    const sections = {};
    for (const name of DRIVE_SECTIONS) {
        const a = local.sections?.[name];
        const b = remote.sections?.[name];
        if (!a && !b) continue;
        if (!a || !b) { sections[name] = structuredClone(a || b); continue; }
        const win = newer(a, b);
        let data;
        if (name === 'notes') data = mergeNotes(a.data, b.data);
        else if (name === 'customAdhkar') {
            const tasbih = new Map();
            for (const list of [a.data?.custom_tasbih, b.data?.custom_tasbih]) {
                for (const item of Array.isArray(list) ? list : []) {
                    const key = typeof item === 'string' ? item : stableStringify(item);
                    if (!tasbih.has(key)) tasbih.set(key, item);
                }
            }
            data = {
                custom_adhkar: mergeCustomAdhkar(a.data?.custom_adhkar, b.data?.custom_adhkar),
                custom_tasbih: [...tasbih.values()],
            };
        } else data = structuredClone(win.data);
        sections[name] = { updatedAt: win.updatedAt, deviceId: win.deviceId, data };
    }
    const win = newer(local, remote);
    return validateDrivePayload({
        format: DRIVE_FORMAT, version: DRIVE_VERSION,
        updatedAt: win.updatedAt, deviceId: win.deviceId, deviceName: win.deviceName || '',
        sections,
    });
}

/* Local application plan: settings entries + notes map to write. */
export function driveApplyPlan(payload) {
    const p = validateDrivePayload(structuredClone(payload));
    const settings = {};
    let notes = null;
    let notesRemoved = null;
    const s = p.sections;
    if (s.notes) {
        notes = s.notes.data?.items || {};
        notesRemoved = s.notes.data?.removed || {};
    }
    if (s.customAdhkar) {
        if (s.customAdhkar.data?.custom_adhkar) settings.custom_adhkar = s.customAdhkar.data.custom_adhkar;
        if (Array.isArray(s.customAdhkar.data?.custom_tasbih)) settings.custom_tasbih = s.customAdhkar.data.custom_tasbih;
    }
    if (s.backgrounds) {
        for (const k of ['bg_wallpaper', 'home_hero_bg', 'theme_name', 'dark_mode']) {
            if (s.backgrounds.data?.[k] !== undefined && s.backgrounds.data[k] !== '') settings[k] = s.backgrounds.data[k];
        }
    }
    return { settings, notes, notesRemoved };
}
