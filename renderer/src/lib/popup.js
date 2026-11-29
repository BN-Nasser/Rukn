/* Rukn 1.1.6 — periodic pop-up notifications: pure settings/pool logic.
 * No imports from Electron or the DOM, testable in node.
 *
 * Pool kinds (each with its own content toggle in Settings):
 *   - أذكار: bundled azkar items from the selected categories
 *   - أدعية: bundled Hisn al-Muslim duas (hisnmuslim.json)
 *   - أذكارك المضافة: the user's own adhkar (per category)
 *   - أدعيتك: the user's own du'as
 */
import {
    ADHKAR_CATEGORY_KEYS,
    customAdhkarItems,
    customDuaItems,
    mergeCustomAdhkar,
} from './custom-content.js';

export const POPUP_INTERVALS = [15, 30, 60, 120];
export const ADHAN_REMIND_MINUTES = [0, 5, 10, 15];

export const POPUP_DEFAULTS = {
    enabled: false,
    adhkar: true,
    duas: true,
    customAdhkar: true,
    customDuas: true,
    categories: [...ADHKAR_CATEGORY_KEYS],
    intervalMin: 30,
    quietFrom: '22:00',
    quietTo: '07:00',
};

export function isValidTimeHHMM(s) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
}

export function minutesOf(hhmm) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return (Number(m[1]) % 24) * 60 + Number(m[2]);
}

/**
 * Normalize the stored popup_notifications object. Missing keys default
 * to ON for content (the user opts out explicitly); the master switch
 * defaults to OFF — pop-ups never start on their own.
 */
export function normalizePopupSettings(value) {
    const src = value && typeof value === 'object' ? value : {};
    const cats = Array.isArray(src.categories)
        ? src.categories.filter((k) => ADHKAR_CATEGORY_KEYS.includes(k))
        : [...ADHKAR_CATEGORY_KEYS];
    const interval = Number(src.intervalMin);
    return {
        enabled: src.enabled === true,
        adhkar: src.adhkar !== false,
        duas: src.duas !== false,
        customAdhkar: src.customAdhkar !== false,
        customDuas: src.customDuas !== false,
        categories: cats,
        intervalMin: POPUP_INTERVALS.includes(interval) ? interval : 30,
        quietFrom: isValidTimeHHMM(src.quietFrom) ? src.quietFrom : '22:00',
        quietTo: isValidTimeHHMM(src.quietTo) ? src.quietTo : '07:00',
    };
}

/** "ذكّرني قبل الأذان بـ" — only 0 / 5 / 10 / 15 are valid. */
export function normalizeAdhanRemindMinutes(v) {
    const n = Number(v);
    return ADHAN_REMIND_MINUTES.includes(n) ? n : 0;
}

/** Instant (ms) of a pre-adhan reminder N minutes before the prayer. */
export function preReminderMs(prayerMs, minutes) {
    return Number(prayerMs) - normalizeAdhanRemindMinutes(minutes) * 60_000;
}

/** Is the morning/evening adhkar reminder on? The legacy master
 * `notifications_adhkar` still gates both; each area has its own switch. */
export function adhkarReminderEnabled(settings, which) {
    if (!settings || typeof settings !== 'object') return true;
    if (settings.notifications_adhkar === false) return false;
    return settings[which + '_adhkar_enabled'] !== false;
}

/**
 * Quiet hours — handles the overnight wrap (22:00–07:00). Equal from/to
 * means "never quiet". `now` is injectable for tests.
 */
export function isQuietNow(popup, now = new Date()) {
    const s = normalizePopupSettings(popup);
    const from = minutesOf(s.quietFrom);
    const to = minutesOf(s.quietTo);
    if (from == null || to == null || from === to) return false;
    const t = now.getHours() * 60 + now.getMinutes();
    return from < to ? (t >= from && t < to) : (t >= from || t < to);
}

/**
 * Parse the Hisn al-Muslim dataset into flat duas. The `array` field is
 * normally a real array of {id, text}; a JSON-encoded string form (and a
 * Python-repr form) are tolerated too. A format change degrades to an
 * empty list instead of crashing.
 */
export function parseHisnDuas(hisn) {
    const out = [];
    const re = /'text':\s*'((?:[^'\\]|\\.)*)'/g;
    for (const entry of Array.isArray(hisn) ? hisn : []) {
        const raw = entry ? entry.array : null;
        let items = null;
        if (Array.isArray(raw)) {
            items = raw;
        } else if (typeof raw === 'string' && raw) {
            try {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) items = parsed;
            } catch (_) { /* not JSON — try the repr fallback below */ }
        }
        if (items) {
            for (const it of items) {
                const text = String((it && it.text) || '').trim();
                if (!text) continue;
                out.push({
                    id: String(entry.id) + ':' + String(it.id != null ? it.id : out.length + 1),
                    categoryId: entry.id,
                    category: entry.category || 'حصن المسلم',
                    text,
                });
            }
            continue;
        }
        if (typeof raw !== 'string' || !raw) continue;
        let m;
        let n = 0;
        while ((m = re.exec(raw)) !== null) {
            const text = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\').trim();
            if (!text) continue;
            out.push({
                id: String(entry.id) + ':' + (++n),
                categoryId: entry.id,
                category: entry.category || 'حصن المسلم',
                text,
            });
        }
    }
    return out;
}

/**
 * Build the rotation pool from the enabled content toggles.
 * Each entry: { id, kind: 'adhkar' | 'dua', text, title, source,
 *   categoryKey, categoryLabel, custom, route } — `route` is where the
 * app navigates when the user clicks the pop-up.
 */
export function buildPopupPool({ bundled, hisn, customItems, popup }) {
    const s = normalizePopupSettings(popup);
    const pool = [];
    if (s.adhkar || s.customAdhkar) {
        const merged = mergeCustomAdhkar(bundled, customItems);
        for (const cat of merged) {
            if (!s.categories.includes(cat.key)) continue;
            (cat.array || []).forEach((z, idx) => {
                const isCustom = Boolean(z._custom);
                if (isCustom && !s.customAdhkar) return;
                if (!isCustom && !s.adhkar) return;
                pool.push({
                    id: (isCustom ? 'custom:' : 'bundled:') + cat.key + ':' + z.id,
                    kind: 'adhkar',
                    text: z.adhkar,
                    title: z.title || '',
                    source: z.source || '',
                    categoryKey: cat.key,
                    categoryLabel: cat.category,
                    custom: isCustom,
                    route: '/adhkar?cat=' + cat.key + '&at=' + idx,
                });
            });
        }
    }
    if (s.duas) {
        for (const d of parseHisnDuas(hisn)) {
            pool.push({
                id: 'hisn:' + d.id,
                kind: 'dua',
                text: d.text,
                title: '',
                source: 'حصن المسلم — ' + d.category,
                categoryKey: '',
                categoryLabel: 'دعاء',
                custom: false,
                route: '/hisn/' + d.categoryId,
            });
        }
    }
    if (s.customDuas) {
        for (const d of customDuaItems(customItems)) {
            pool.push({
                id: 'dua:' + d.id,
                kind: 'dua',
                text: d.text,
                title: '',
                source: d.source || '',
                categoryKey: '',
                categoryLabel: 'دعاء',
                custom: true,
                route: '/my-adhkar',
            });
        }
    }
    return pool;
}

/**
 * Pick the next pop-up, never repeating the previous item (when the pool
 * has more than one entry). `randomFn` is injectable for tests.
 */
export function pickNextPopup(pool, lastId, randomFn = Math.random) {
    const list = Array.isArray(pool) ? pool : [];
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    let pick = list[Math.floor(randomFn() * list.length)];
    let guard = 0;
    while (pick.id === lastId && guard++ < 10) {
        pick = list[Math.floor(randomFn() * list.length)];
    }
    if (pick.id === lastId) pick = list.find((x) => x.id !== lastId) || list[0];
    return pick;
}
