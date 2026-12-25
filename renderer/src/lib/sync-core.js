/* Rukn free sync — pure payload/merge logic (no IO, fully unit-tested).
 *
 * Privacy contract (hybrid tier 1): ONLY the light sections below go to
 * the free backend: appearance/reading settings, prayer settings, khatma
 * progress, bookmarks, adhkar/tasbih counters + custom adhkar, daily
 * logs, reading position + goals. Heavier/private items (ayah notes,
 * backup file) live in tier 2 — the user's own Google Drive
 * appDataFolder, opt-in only (drive-core.js). Videos, downloads, course
 * folders, backup paths, PIN/profile,
 * search history and every machine-local key are excluded by allowlist —
 * anything not named here cannot sync, even if settings grow new keys.
 *
 * Conflict model: each section carries {updatedAt, deviceId, data}.
 * settings/prayer/khatma/reading resolve last-writer-wins per section;
 * bookmarks union with deletion tombstones; adhkar counters merge by
 * max/union so two devices counting offline never lose dhikr. */

import { findSecret } from './backup.js';
import { pruneLogs } from './sync-guard.js';
import {
    boundedProjection, mergeRecitation, syncProjection, normalizeStore as normalizeRecitationStore,
} from './recitation-playlists.js';

export const SYNC_FORMAT = 'rukn-sync';
export const SYNC_VERSION = 1;
export const SYNC_MAX_BYTES = 256 * 1024;

export const SYNC_SECTIONS = ['settings', 'prayer', 'khatma', 'bookmarks', 'adhkar', 'reading', 'logs', 'recitation'];

export const SYNC_SECTION_LABELS = {
    settings: 'الإعدادات والمظهر',
    prayer: 'إعدادات الصلاة والأذان',
    khatma: 'تقدّم الختمة',
    bookmarks: 'العلامات المرجعية',
    adhkar: 'عدّادات الأذكار والسبحة',
    reading: 'موضع القراءة والأهداف',
    logs: 'السجلات اليومية (صيام/صلاة/صدقة)',
    recitation: 'قوائم التلاوة (أسماء وترتيب فقط)',
};

/* Appearance / reading / sound preferences (portable across devices). */
export const SYNC_SETTINGS_KEYS = [
    'dark_mode', 'theme_name', 'theme_charcoal_v1', 'bg_wallpaper', 'home_hero_bg', 'nav_bottom_items',
    'reading_mode', 'mushaf_color', 'mushaf_design', 'mushaf_header', 'mushaf_view',
    'keep_awake_reading', 'font_size_quran', 'font_size_adhkar',
    'font_family_ui', 'font_family_content', 'language',
    'volume', 'adhanVolume', 'zekr_duration', 'home_layout',
    'courses_download_mode', 'courses_download_quality', 'courses_download_afmt',
    /* player preferences that travel; tray/background/media-keys are
     * machine-local and stay in SYNC_NEVER_KEYS */
    'player_seek_step', 'player_sleep_minutes', 'player_repeat',
    'player_shuffle', 'player_end_behavior', 'player_notify_track',
];

/* Prayer + adhan + adhkar reminders. Includes the user-entered location
 * (needed for correct times on the other device) — the UI says so and
 * the whole section can be switched off. */
export const SYNC_PRAYER_KEYS = [
    'Calculation', 'prayer_lat', 'prayer_lon', 'prayer_timezone', 'prayer_location_name',
    'notifications_adhan', 'notifications_adhkar', 'adhan_sound', 'adhkar_sound',
    'athan', 'athan_fajr', 'athan_dhuhr', 'athan_asr', 'athan_maghrib', 'athan_isha',
    'morning_adhkar_time', 'evening_adhkar_time', 'iqama_minutes', 'iqama',
    'qiyam_alarm', 'occasions', 'notifications_wird', 'wird_reminder_time',
    'mute_inapp_during_adhan',
];

/* Daily logs: tiny per-day maps, union-merged so no day is lost. */
export const SYNC_LOG_KEYS = ['fasting_log', 'prayer_log', 'sadaqah_log', 'good_deeds_log', 'daily_intention'];

/* Adhkar/tasbih counters living inside settings. */
export const SYNC_ADHKAR_KEYS = ['tasbih_stats', 'tasbih_state', 'free_dhikr', 'custom_tasbih', 'adhkar_done', 'custom_adhkar'];

/* Machine-local / heavy / private keys that must NEVER sync. Kept as an
 * explicit denylist too, so a future allowlist edit fails tests loudly. */
export const SYNC_NEVER_KEYS = [
    'backup_folder', 'backup_last_saved', 'backup_auto', 'courses_download_folder',
    'autostart', 'startHidden', 'minimizeToPanel', 'audio_mode',
    'update_notifications', 'update_dismissed_version', 'last_update_check',
    'widgets_restore_on_launch', 'dataAutoUpdate',
    'player_close_to_tray', 'player_background', 'player_media_keys',
];

export const SYNC_LOCAL_KEYS = {
    khatma: 'rukn-khatmah-v1',
    reading: 'rukn-reader-state-v1',
    goals: 'rukn-goals-v1',
    recitation: 'rukn.recitation-playlists.v1',
};

/* Exact tier-1 catalog shown in the UI: what syncs, typical size, quota.
 * A whole payload is capped at SYNC_MAX_BYTES; typical is a few KB, so
 * the free 500MB database holds tens of thousands of users. */
export const SYNC_TIER1_CATALOG = [
    { section: 'settings', label: 'الإعدادات والمظهر والخلفيات والخطوط', typical: '١–٣ KB' },
    { section: 'prayer', label: 'إعدادات الصلاة والأذان والموقع والإقامة', typical: 'أقل من ١ KB' },
    { section: 'khatma', label: 'خطة الختمة وتقدّمها وسجلها', typical: '١–٥ KB' },
    { section: 'bookmarks', label: 'العلامات المرجعية', typical: 'أقل من ١ KB' },
    { section: 'adhkar', label: 'عدّادات الأذكار والسبحة والأذكار المخصصة ومجموعاتها', typical: '١–٢٠ KB' },
    { section: 'reading', label: 'موضع القراءة وأهداف القرآن', typical: 'أقل من ١ KB' },
    { section: 'logs', label: 'سجلات الصيام والصلاة والصدقة والأعمال والنية', typical: '١–١٠ KB' },
    { section: 'recitation', label: 'قوائم التلاوة: الأسماء والترتيب ومعرفات القراء/السور فقط — بلا ملفات صوت ولا مسارات', typical: 'أقل من ٦٤ KB' },
];
export const SYNC_TIER1_QUOTA = 'خطة Supabase المجانية: 500MB قاعدة بيانات + 50 ألف مستخدم/شهر — حد أقصى 256KB للمستخدم، والواقعي كام KB بس';
export const payloadBytes = (payload) => new TextEncoder().encode(JSON.stringify(payload || {})).length;

const pick = (obj, keys) => {
    const out = {};
    for (const k of keys) if (obj && obj[k] !== undefined) out[k] = obj[k];
    return out;
};
const parseMaybe = (v) => {
    if (v == null) return null;
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch (_) { return null; }
};
export const stableStringify = (v) => {
    if (v == null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
};
export const sectionHash = (data) => {
    const text = stableStringify(data ?? null);
    let h = 5381;
    for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return `${text.length}:${(h >>> 0).toString(36)}`;
};

/* Collect the six sections' raw data from the app stores. `local` holds
 * raw localStorage strings (or parsed objects in tests). Bookmarks may be
 * a plain id array or {items, removed} with tombstones. */
export function collectSections({ settings = {}, local = {}, bookmarks = [] } = {}) {
    const bm = Array.isArray(bookmarks) ? { items: bookmarks, removed: {} } : (bookmarks || {});
    return {
        settings: pick(settings, SYNC_SETTINGS_KEYS),
        prayer: pick(settings, SYNC_PRAYER_KEYS),
        khatma: parseMaybe(local.khatma),
        bookmarks: {
            items: [...new Set((bm.items || []).map(String))].sort(),
            removed: (bm.removed && typeof bm.removed === 'object') ? { ...bm.removed } : {},
        },
        adhkar: pick(settings, SYNC_ADHKAR_KEYS),
        reading: { position: parseMaybe(local.reading), goals: parseMaybe(local.goals) },
        logs: pruneLogs(pick(settings, SYNC_LOG_KEYS)),
        /* Metadata only: boundedProjection strips local paths and
         * source URLs; external items become title-only markers. */
        recitation: boundedProjection(normalizeRecitationStore(parseMaybe(local.recitation))),
    };
}

/* Build the wire payload. `meta` = {section: {updatedAt, hash}} tracked
 * locally; sections whose hash changed get stamped `now`. Disabled
 * sections are omitted entirely. Throws {code:'secret'|'too-large'}. */
export function buildSyncPayload({ settings, local, bookmarks, meta = {}, enabled = {}, deviceId = '', deviceName = '', now = new Date() } = {}) {
    const raw = collectSections({ settings, local, bookmarks });
    const sections = {};
    const nextMeta = { ...meta };
    for (const name of SYNC_SECTIONS) {
        if (enabled[name] === false) continue;
        const hash = sectionHash(raw[name]);
        const prev = meta[name] || {};
        const updatedAt = prev.hash === hash && prev.updatedAt ? prev.updatedAt : now.toISOString();
        nextMeta[name] = { hash, updatedAt };
        sections[name] = { updatedAt, deviceId, data: raw[name] };
    }
    const payload = {
        format: SYNC_FORMAT, version: SYNC_VERSION,
        updatedAt: now.toISOString(), deviceId, deviceName, sections,
    };
    validateSyncPayload(payload);
    return { payload, meta: nextMeta };
}

export function validateSyncPayload(payload) {
    if (!payload || payload.format !== SYNC_FORMAT || payload.version !== SYNC_VERSION
        || !payload.sections || typeof payload.sections !== 'object' || Array.isArray(payload.sections)) {
        const e = new Error('not a rukn-sync v1 payload'); e.code = 'invalid'; throw e;
    }
    for (const name of Object.keys(payload.sections)) {
        if (!SYNC_SECTIONS.includes(name)) {
            const e = new Error(`unknown sync section: ${name}`); e.code = 'invalid'; throw e;
        }
        const s = payload.sections[name];
        if (!s || typeof s !== 'object' || !('data' in s) || (s.data != null && (typeof s.data !== 'object' || Array.isArray(s.data)))) {
            const e = new Error(`bad sync section: ${name}`); e.code = 'invalid'; throw e;
        }
        /* Re-allowlist on the way in too: a hostile/old payload cannot
         * smuggle machine-local or private keys into settings. */
        if (name === 'settings') s.data = pick(s.data, SYNC_SETTINGS_KEYS);
        if (name === 'prayer') s.data = pick(s.data, SYNC_PRAYER_KEYS);
        if (name === 'adhkar') s.data = pick(s.data, SYNC_ADHKAR_KEYS);
        if (name === 'logs') s.data = pick(s.data, SYNC_LOG_KEYS);
        if (name === 'recitation') {
            /* Re-project on the way in too: a hostile/old payload
             * cannot smuggle local paths or URLs into the store. */
            s.data = boundedProjection(normalizeRecitationStore(s.data));
        }
    }
    const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    if (bytes > SYNC_MAX_BYTES) {
        const e = new Error(`sync payload too large: ${bytes} bytes`); e.code = 'too-large'; throw e;
    }
    const hit = findSecret(payload);
    if (hit) {
        const e = new Error(`secret pattern in sync payload at ${hit} — refusing`);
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
const maxNum = (a, b) => Math.max(Number(a) || 0, Number(b) || 0);

function mergeAdhkar(a = {}, b = {}) {
    const out = {};
    const stats = (x) => (x && typeof x === 'object' ? x : {});
    const sa = stats(a.tasbih_stats); const sb = stats(b.tasbih_stats);
    out.tasbih_stats = {
        total: maxNum(sa.total, sb.total), daily: maxNum(sa.daily, sb.daily),
        monthly: maxNum(sa.monthly, sb.monthly), yearly: maxNum(sa.yearly, sb.yearly),
        date: String(sa.date || '') >= String(sb.date || '') ? (sa.date || '') : (sb.date || ''),
        month: String(sa.month || '') >= String(sb.month || '') ? (sa.month || '') : (sb.month || ''),
        year: String(sa.year || '') >= String(sb.year || '') ? (sa.year || '') : (sb.year || ''),
    };
    const state = (x) => (x && typeof x === 'object' ? x : { counts: [0, 0, 0], date: '' });
    const ta = state(a.tasbih_state); const tb = state(b.tasbih_state);
    if (ta.date === tb.date) {
        out.tasbih_state = {
            date: ta.date || '',
            counts: [0, 1, 2].map((i) => maxNum((ta.counts || [])[i], (tb.counts || [])[i])),
        };
    } else out.tasbih_state = String(ta.date || '') > String(tb.date || '') ? ta : tb;
    const fa = stats(a.free_dhikr); const fb = stats(b.free_dhikr);
    out.free_dhikr = {
        total: maxNum(fa.total, fb.total),
        count: String(fa.date || '') === String(fb.date || '') ? maxNum(fa.count, fb.count)
            : (String(fa.date || '') > String(fb.date || '') ? Number(fa.count) || 0 : Number(fb.count) || 0),
        date: String(fa.date || '') >= String(fb.date || '') ? (fa.date || '') : (fb.date || ''),
    };
    const custom = new Map();
    for (const list of [a.custom_tasbih, b.custom_tasbih]) {
        for (const item of Array.isArray(list) ? list : []) {
            const key = typeof item === 'string' ? item : stableStringify(item);
            if (!custom.has(key)) custom.set(key, item);
        }
    }
    out.custom_tasbih = [...custom.values()];
    const done = {};
    for (const src of [a.adhkar_done, b.adhkar_done]) {
        if (!src || typeof src !== 'object') continue;
        for (const [day, periods] of Object.entries(src)) {
            done[day] = { ...(done[day] || {}) };
            if (periods && typeof periods === 'object') {
                for (const [p, v] of Object.entries(periods)) if (v) done[day][p] = true;
            }
        }
    }
    out.adhkar_done = done;
    out.custom_adhkar = mergeCustomAdhkar(a.custom_adhkar, b.custom_adhkar);
    return out;
}

/* Custom adhkar groups/items union by id; newer updatedAt wins per id. */
export function mergeCustomAdhkar(a, b) {
    const norm = (x) => (x && typeof x === 'object' ? x : { version: 1, groups: [], items: [] });
    const mergeList = (la, lb) => {
        const byId = new Map();
        for (const item of [...(Array.isArray(la) ? la : []), ...(Array.isArray(lb) ? lb : [])]) {
            if (!item || !item.id) continue;
            const prev = byId.get(item.id);
            if (!prev || (Number(item.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) byId.set(item.id, item);
        }
        return [...byId.values()];
    };
    const na = norm(a); const nb = norm(b);
    return { version: 1, groups: mergeList(na.groups, nb.groups), items: mergeList(na.items, nb.items) };
}

function mergeLogs(a = {}, b = {}) {
    const out = {};
    for (const key of ['fasting_log', 'prayer_log', 'sadaqah_log', 'good_deeds_log']) {
        const merged = {};
        for (const src of [a[key], b[key]]) {
            if (!src || typeof src !== 'object') continue;
            for (const [day, value] of Object.entries(src)) {
                merged[day] = (value && typeof value === 'object' && merged[day] && typeof merged[day] === 'object')
                    ? { ...merged[day], ...value } : value;
            }
        }
        out[key] = merged;
    }
    const ia = a.daily_intention || {}; const ib = b.daily_intention || {};
    out.daily_intention = String(ia.date || '') >= String(ib.date || '') ? ia : ib;
    return out;
}

function mergeBookmarks(a = {}, b = {}) {
    const removed = {};
    for (const src of [a.removed, b.removed]) {
        if (!src || typeof src !== 'object') continue;
        for (const [id, ts] of Object.entries(src)) {
            if (!removed[id] || String(ts) > String(removed[id])) removed[id] = ts;
        }
    }
    const items = new Set([...(a.items || []), ...(b.items || [])].map(String));
    /* A tombstone only wins over an item the other side has not re-added
     * after the deletion; without per-item timestamps we keep it simple
     * and safe: tombstoned ids stay deleted until re-added locally,
     * which clears the tombstone at collect time (see sync-client). */
    for (const id of Object.keys(removed)) items.delete(id);
    return { items: [...items].sort(), removed };
}

/* Merge two payloads section-by-section. Either side may be null. */
export function mergeSyncPayloads(local, remote) {
    if (!local) return remote ? validateSyncPayload(structuredClone(remote)) : null;
    if (!remote) return validateSyncPayload(structuredClone(local));
    validateSyncPayload(structuredClone(local));
    validateSyncPayload(structuredClone(remote));
    const sections = {};
    for (const name of SYNC_SECTIONS) {
        const a = local.sections?.[name];
        const b = remote.sections?.[name];
        if (!a && !b) continue;
        if (!a || !b) { sections[name] = structuredClone(a || b); continue; }
        if (name === 'adhkar') {
            const win = newer(a, b);
            sections[name] = { updatedAt: win.updatedAt, deviceId: win.deviceId, data: mergeAdhkar(a.data, b.data) };
        } else if (name === 'logs') {
            const win = newer(a, b);
            sections[name] = { updatedAt: win.updatedAt, deviceId: win.deviceId, data: mergeLogs(a.data, b.data) };
        } else if (name === 'recitation') {
            const win = newer(a, b);
            sections[name] = {
                updatedAt: win.updatedAt, deviceId: win.deviceId,
                data: syncProjection(mergeRecitation(a.data, b.data)),
            };
        } else if (name === 'bookmarks') {
            const win = newer(a, b);
            sections[name] = { updatedAt: win.updatedAt, deviceId: win.deviceId, data: mergeBookmarks(a.data, b.data) };
        } else {
            sections[name] = structuredClone(newer(a, b));
        }
    }
    const win = newer(local, remote);
    return validateSyncPayload({
        format: SYNC_FORMAT, version: SYNC_VERSION,
        updatedAt: win.updatedAt, deviceId: win.deviceId, deviceName: win.deviceName || '',
        sections,
    });
}

/* What applying a (merged) payload means locally: settings entries to
 * set, localStorage entries to write, bookmark ids to end up with.
 * Only sections present in the payload are touched. */
export function applyPlan(payload) {
    const p = validateSyncPayload(structuredClone(payload));
    const settings = {};
    const local = {};
    let bookmarks = null;
    const s = p.sections;
    if (s.settings) Object.assign(settings, s.settings.data || {});
    if (s.prayer) Object.assign(settings, s.prayer.data || {});
    if (s.adhkar) Object.assign(settings, s.adhkar.data || {});
    if (s.logs) Object.assign(settings, s.logs.data || {});
    if (s.khatma && s.khatma.data != null) local[SYNC_LOCAL_KEYS.khatma] = JSON.stringify(s.khatma.data);
    if (s.reading && s.reading.data) {
        if (s.reading.data.position != null) local[SYNC_LOCAL_KEYS.reading] = JSON.stringify(s.reading.data.position);
        if (s.reading.data.goals != null) local[SYNC_LOCAL_KEYS.goals] = JSON.stringify(s.reading.data.goals);
    }
    if (s.bookmarks) bookmarks = [...(s.bookmarks.data?.items || [])].map(String);
    if (s.recitation && s.recitation.data != null) {
        local[SYNC_LOCAL_KEYS.recitation] = JSON.stringify(s.recitation.data);
    }
    return { settings, local, bookmarks };
}
