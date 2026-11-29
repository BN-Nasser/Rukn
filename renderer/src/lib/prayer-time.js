/* Prayer-time helpers — pure functions, no imports, testable in node.
 * Rukn 1.1.5: shared by the Prayer tab, the Home countdown card and the
 * desktop mini widget so all three always agree on "next prayer". */

export const PRAYER_ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_NAMES_AR = {
    fajr: 'الفجر',
    sunrise: 'الشروق',
    dhuhr: 'الظهر',
    asr: 'العصر',
    maghrib: 'المغرب',
    isha: 'العشاء',
};

/* The five prayers that have an adhan (sunrise has none). */
export const ADHAN_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/** Pad a number to two ASCII digits. */
export function pad2(n) {
    return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
}

/** Total seconds → { h, m, s } as padded ASCII strings. */
export function formatHMS(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    return { h: pad2(s / 3600), m: pad2((s % 3600) / 60), s: pad2(s % 60) };
}

/** Total seconds → "HH:MM:SS" (ASCII digits, safe for any locale). */
export function formatHMSString(totalSeconds) {
    const { h, m, s } = formatHMS(totalSeconds);
    return `${h}:${m}:${s}`;
}

/**
 * Next prayer from absolute instants ({ fajr: ms|null, ... }, as returned
 * by the prayer service) at a given moment.
 * Returns { key, atMs, remainingSec } or null when nothing is upcoming
 * (e.g. after Isha — the caller should refetch for tomorrow's Fajr).
 */
export function getNextPrayer(instants, nowMs = Date.now()) {
    if (!instants || typeof instants !== 'object') return null;
    const now = Number(nowMs);
    if (!Number.isFinite(now)) return null;
    for (const key of PRAYER_ORDER) {
        const ms = Number(instants[key]);
        if (Number.isFinite(ms) && ms > now) {
            return { key, atMs: ms, remainingSec: Math.max(0, Math.floor((ms - now) / 1000)) };
        }
    }
    return null;
}

/** Remaining whole seconds until an absolute instant (never negative). */
export function remainingSecUntil(atMs, nowMs = Date.now()) {
    const at = Number(atMs);
    const now = Number(nowMs);
    if (!Number.isFinite(at) || !Number.isFinite(now)) return 0;
    return Math.max(0, Math.floor((at - now) / 1000));
}

/**
 * Normalize the per-prayer adhan bell map. Missing keys default to on;
 * unknown keys are dropped; non-boolean values are coerced.
 */
export function normalizeAdhanBells(value) {
    const out = {};
    const src = value && typeof value === 'object' ? value : {};
    for (const key of ADHAN_PRAYERS) out[key] = src[key] !== false;
    return out;
}

/** Is the adhan bell on for this prayer? Defaults to on. Sunrise has no
 * adhan, so its bell is always off. */
export function isBellOn(bells, key) {
    if (!ADHAN_PRAYERS.includes(key)) return false;
    return normalizeAdhanBells(bells)[key] !== false;
}

/* Rukn 1.1.11 — adhan mode: how the app announces a prayer time.
 *   'full'   (أذان كامل):  full adhan sound + in-app pop-up + OS notification
 *   'notify' (تنبيه فقط): in-app pop-up + OS notification, no adhan sound
 *   'silent' (صامت):     in-app pop-up only — no sound, no OS notification
 * The per-prayer bells, the master notifications_adhan switch and the
 * pre-adhan reminder are independent of the mode. */
export const ADHAN_MODES = [
    { key: 'full', label: 'أذان كامل', desc: 'صوت الأذان الكامل + نافذة منبثقة' },
    { key: 'notify', label: 'تنبيه فقط', desc: 'نافذة منبثقة وإشعار نظام بدون صوت الأذان' },
    { key: 'silent', label: 'صامت', desc: 'نافذة منبثقة داخل التطبيق فقط' },
];
export const ADHAN_MODE_KEYS = ADHAN_MODES.map((m) => m.key);

/** Normalize a stored adhan mode; anything unknown falls back to 'full'. */
export function normalizeAdhanMode(value) {
    const v = String(value || '').trim().toLowerCase();
    return ADHAN_MODE_KEYS.includes(v) ? v : 'full';
}

/**
 * Resolve what an adhan event does for a given mode + settings.
 * Returns { play, notifyOs } — pure, so the notification service and the
 * tests share one source of truth.
 * `adhanSound` is the existing adhan_sound setting (false mutes the sound
 * even in 'full' mode).
 */
export function resolveAdhanAction(mode, { adhanSound } = {}) {
    const m = normalizeAdhanMode(mode);
    if (m === 'notify') return { play: false, notifyOs: true };
    if (m === 'silent') return { play: false, notifyOs: false };
    return { play: adhanSound !== false, notifyOs: true };
}
