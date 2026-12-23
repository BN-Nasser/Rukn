/* Settings: validated, persisted in localStorage (same keys as the desktop app). */
const KEY = 'rukn.settings.v1';
const DEFAULT_ADHAN = '';
export const DEFAULTS = {
    Calculation: 'UmmAlQura',
    notifications_adhan: true,
    notifications_adhkar: true,
    adhan_sound: true,
    adhkar_sound: true,
    autostart: true,
    startHidden: false,
    minimizeToPanel: false,
    morning_adhkar_time: '',
    evening_adhkar_time: '',
    athan: DEFAULT_ADHAN,
    zekr_duration: 20,
    dark_mode: true,
    theme_name: 'gold-dark',
    /* premium redesign (Stage 1): wallpaper + bottom-bar destinations.
     * Kept in step between desktop and mobile defaults. */
    bg_wallpaper: 'midnight-geometric',
    nav_bottom_items: ['/', '/quran', '/adhkar', '/prayer', '/library'],
    /* Stage 2 mushaf defaults, kept in step with desktop. */
    reading_mode: 'flip',
    mushaf_color: 'dark',
    mushaf_header: 'gold',
    mushaf_view: 'auto',
    font_size_quran: 30,
    font_size_adhkar: 20,
    volume: 1,
    adhanVolume: 1,
    dataAutoUpdate: false,
    language: 'ar',
    update_notifications: true,
    update_dismissed_version: '',
    last_update_check: '',
    font_family_ui: 'Vazirmatn',
    font_family_content: 'Quran Uthmani',
    audio_mode: 'online',
    courses_download_folder: '',
    courses_download_mode: 'video',
    courses_download_quality: '720',
    courses_download_afmt: 'mp3',
    prayer_lat: '',
    prayer_lon: '',
    prayer_timezone: '',
    prayer_location_name: '',
    custom_tasbih: [],
    tasbih_stats: { total: 0, daily: 0, monthly: 0, yearly: 0, date: '', month: '', year: '' },
    /* mobile-only */
    keep_awake_reading: false,
};
const BOOLEAN_KEYS = ['notifications_adhan', 'notifications_adhkar', 'dark_mode', 'dataAutoUpdate', 'update_notifications', 'keep_awake_reading'];
const THEMES = ['gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'];

function sanitize(raw) {
    const out = { ...raw };
    for (const k of BOOLEAN_KEYS) out[k] = Boolean(raw[k]);
    for (const k of ['volume', 'adhanVolume']) { const v = Number(raw[k]); out[k] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; }
    for (const k of ['font_size_quran', 'font_size_adhkar', 'zekr_duration']) { const v = Number(raw[k]); out[k] = Number.isFinite(v) && v > 0 && v < 200 ? Math.round(v) : DEFAULTS[k]; }
    if (!['online', 'local'].includes(out.audio_mode)) out.audio_mode = 'online';
    if (!THEMES.includes(out.theme_name)) out.theme_name = 'gold-dark';
    if (!['scroll', 'flip'].includes(out.reading_mode)) out.reading_mode = 'flip';
    out.mushaf_color = { light: 'white', cream: 'sepia', blue: 'olive' }[out.mushaf_color] || out.mushaf_color;
    if (!['dark', 'sepia', 'white', 'olive'].includes(out.mushaf_color)) out.mushaf_color = 'dark';
    if (!['madani', 'gold', 'minimal'].includes(out.mushaf_header)) out.mushaf_header = 'madani';
    if (!['auto', 'single', 'spread'].includes(out.mushaf_view)) out.mushaf_view = 'auto';
    if (!['midnight-geometric', 'emerald-mihrab', 'golden-arch', 'desert-dawn', 'ivory-manuscript', 'royal-indigo', 'none'].includes(out.bg_wallpaper)) out.bg_wallpaper = 'midnight-geometric';
    if (!Array.isArray(out.nav_bottom_items)) out.nav_bottom_items = [...DEFAULTS.nav_bottom_items];
    delete out.reading_view;
    return out;
}

let cache = null;
export function get() {
    if (cache) return cache;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { /* defaults */ }
    const d = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) if (saved[k] !== undefined) d[k] = saved[k];
    cache = sanitize(d);
    return cache;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (_) { /* quota */ } }
export function set(key, value) { const d = get(); d[key] = value; cache = sanitize(d); save(); return cache; }
export function reset() { cache = sanitize({ ...DEFAULTS }); save(); return cache; }
