/* Settings service: validated, atomic persistence of user preferences. */

import fs from 'fs-extra';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import { normalizeCustomAdhkar } from '../../renderer/src/lib/custom-adhkar.js';

/* Adhan sound is stored as the audio file name; resolved against the
 * bundled set or the user's custom imports (see athan.service.mjs). */
const DEFAULT_ADHAN = 'عبدالمجيد_السريحي.mp3';

const DEFAULTS = {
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
    /* theme_name: premium family (charcoal-amber = default for fresh
     * installs, navy-champagne, ivory-mushaf, burgundy-rose, royal-indigo,
     * desert-terracotta) + original eight (gold-dark, dark, light, emerald,
     * midnight, teal, rose, sand). Only the old gold-dark default
     * migrates once (theme_charcoal_v1); other saved choices stay.
     * dark_mode is kept for compatibility (legacy toggle + preload splash). */
    theme_name: 'charcoal-amber',
    /* one-time: installs still on the OLD gold-dark (green) default
     * move to charcoal-amber; re-picking any theme afterwards sticks. */
    theme_charcoal_v1: false,
    /* premium redesign (Stage 1): wallpaper + bottom-bar destinations.
     * Kept in step between desktop and mobile defaults. */
    bg_wallpaper: 'calm-time',
    /* one-time migration: the old night-skyline default moves to the
     * calm time-aware background; re-picking it afterwards sticks. */
    bg_wallpaper_v2: false,
    /* home hero card background (independent of the app wallpaper) */
    home_hero_bg: 'mihrab-lantern',
    nav_bottom_items: ['/', '/quran', '/khatmah', '/adhkar', '/prayer'],
    /* Quran reading (Rukn 1.1.1): 'scroll' | 'flip' — single page only.
     * The old 'reading_view' ('single' | 'double') was removed in 1.1.1:
     * load() only copies DEFAULTS keys, so a saved 'double' value is
     * dropped on load and the reader is single-page. */
    /* Stage 2 mushaf: flip through the printed 604-page Madinah mushaf
     * by default; scroll remains an option. mushaf_color: dark|white|sepia (cream-gold)|
     * blue (pale-blue)|olive. mushaf_header: madani|gold|minimal. */
    reading_mode: 'flip',
    mushaf_color: 'dark',
    /* mushaf display design: madani-print|charcoal-night (default,
     * matches the charcoal-amber app theme)|golden-mihrab|glass-focus */
    mushaf_design: 'charcoal-night',
    mushaf_header: 'gold',
    mushaf_view: 'auto', // auto|single|spread
    keep_awake_reading: false,
    font_size_quran: 30,
    font_size_adhkar: 20,
    volume: 1,
    adhanVolume: 1,
    dataAutoUpdate: false,
    language: 'ar',
    /* update checker */
    update_notifications: true,
    update_dismissed_version: '',
    last_update_check: '',
    /* in-app updates: automatic check cadence (hours: 6 / 24 / 168),
     * "remind me later" deadline and the last version we already sent an
     * outside-the-app notification for (never notify twice per version) */
    update_check_interval_hours: 24,
    update_remind_after: '',
    update_last_notified_version: '',
    /* font pickers */
    font_family_ui: 'Vazirmatn',
    font_family_content: 'Quran Uthmani',
    /* audio downloads */
    audio_mode: 'online', // 'online' | 'local'
    /* mushaf ayah audio (per-ayah recitation) */
    mushaf_reciter_id: 'alafasy',
    mushaf_audio_bitrate: 0,
    mushaf_audio_speed: 1,
    mushaf_repeat_each: 1,
    mushaf_repeat_range: 1,
    mushaf_audio_delay: 0,
    mushaf_audio_follow: true,
    mushaf_audio_continue: false,
    mushaf_audio_stop_at: 'range',
    mushaf_pack_id: '',
    /* course downloads (Tuneget engine): chosen folder + last choices */
    courses_download_folder: '',
    courses_download_mode: 'video', // 'video' | 'audio'
    courses_download_quality: '720',
    courses_download_afmt: 'mp3',
    /* user books: community catalog + Drive auto-upload + owner mode */
    books_catalog_url: '',
    books_drive_auto_upload: true,
    books_owner_mode: false,
    books_drive_backup_auto: true,
    /* prayer coordinates — user-entered, stored locally (no external services) */
    prayer_lat: '',
    prayer_lon: '',
    prayer_timezone: '',
    prayer_location_name: '',
    /* tasbih */
    custom_tasbih: [],
    tasbih_stats: { total: 0, daily: 0, monthly: 0, yearly: 0, date: '', month: '', year: '' },
    /* Stage 4 widgets + daily logs (shared app/widget/backup state) */
    widgets_restore_on_launch: true,
    iqama_minutes: null,
    tasbih_state: { counts: [0, 0, 0], date: '' },
    free_dhikr: { count: 0, total: 0, date: '' },
    adhkar_done: {},
    custom_adhkar: { version: 1, groups: [], items: [] },
    fasting_log: {},
    daily_intention: { date: '', text: '' },
    sadaqah_log: {},
    good_deeds_log: {},
    prayer_log: {},
    prayer_excuse_days: {},
    fasting_qada: { owed: 0, done: 0 },
    ramadan_checklist: {},
    reading_auto_scroll: false,
    reading_auto_scroll_speed: 3,
    accessibility_large_print: false,
    accessibility_high_contrast: false,
    /* Stage 5 (§5): backup, iqama per prayer, qiyam, occasions,
     * per-prayer adhan, home layout, wird reminder. Off-by-default
     * where the brief says so (qiyam alarm, occasions). */
    backup_folder: '',
    backup_last_saved: '',
    backup_auto: true,
    iqama: { fajr: null, dhuhr: null, asr: null, maghrib: null, isha: null },
    qiyam_alarm: false,
    occasions: {},
    athan_fajr: '',
    athan_dhuhr: '',
    athan_asr: '',
    athan_maghrib: '',
    athan_isha: '',
    home_layout: null,
    notifications_wird: false,
    wird_reminder_time: '',
    mute_inapp_during_adhan: false,
    /* recitation playlists + premium player + background/tray.
     * close_to_tray defaults ON (Mohamed: closing the window keeps
     * playback alive in the tray); quitting from the tray is the
     * real exit and stops audio. All of it is switchable in
     * Settings > الصوت > الخلفية وعلبة النظام. */
    player_close_to_tray: true,
    player_background: true,
    player_notify_track: false,
    player_media_keys: true,
    player_seek_step: 10,
    player_sleep_minutes: 0,
    player_repeat: 'off', // off | all | one
    player_shuffle: false,
    player_end_behavior: 'next', // next | stop
};

const BOOLEAN_KEYS = ['books_drive_auto_upload', 'books_owner_mode', 'books_drive_backup_auto', 'notifications_adhan', 'notifications_adhkar', 'autostart', 'startHidden', 'minimizeToPanel', 'dark_mode', 'dataAutoUpdate', 'update_notifications', 'keep_awake_reading', 'widgets_restore_on_launch', 'backup_auto', 'qiyam_alarm', 'notifications_wird', 'mute_inapp_during_adhan', 'player_close_to_tray', 'player_background', 'player_notify_track', 'player_media_keys', 'player_shuffle', 'mushaf_audio_follow', 'mushaf_audio_continue', 'bg_wallpaper_v2', 'theme_charcoal_v1', 'reading_auto_scroll', 'accessibility_large_print', 'accessibility_high_contrast'];

class SettingsService {
    constructor(file = path.join(USER_DATA_DIR, 'settings.json')) {
        this.file = file;
        this.data = null;
    }

    load() {
        let saved = {};
        try { saved = fs.readJsonSync(this.file); } catch (_) { /* defaults */ }
        this.data = { ...DEFAULTS };
        for (const key of Object.keys(DEFAULTS)) {
            if (saved[key] !== undefined) this.data[key] = saved[key];
        }
        this.data = this.sanitize(this.data);
        if (!fs.existsSync(this.file)) this.save();
        return this.data;
    }

    sanitize(raw) {
        const out = { ...raw };
        for (const key of BOOLEAN_KEYS) out[key] = Boolean(raw[key]);
        for (const key of ['volume', 'adhanVolume']) {
            const v = Number(raw[key]);
            out[key] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
        }
        for (const key of ['font_size_quran', 'font_size_adhkar', 'zekr_duration']) {
            const v = Number(raw[key]);
            out[key] = Number.isFinite(v) && v > 0 && v < 200 ? Math.round(v) : DEFAULTS[key];
        }
        if (!['online', 'local'].includes(out.audio_mode)) out.audio_mode = 'online';
        if (![6, 24, 168].includes(Number(out.update_check_interval_hours))) out.update_check_interval_hours = 24;
        else out.update_check_interval_hours = Number(out.update_check_interval_hours);
        for (const k of ['update_dismissed_version', 'last_update_check', 'update_remind_after', 'update_last_notified_version']) {
            if (typeof out[k] !== 'string') out[k] = '';
        }
        if (![0.5, 0.75, 1, 1.25, 1.5, 2].includes(Number(out.mushaf_audio_speed))) out.mushaf_audio_speed = 1;
        else out.mushaf_audio_speed = Number(out.mushaf_audio_speed);
        if (!['range', 'page', 'surah'].includes(out.mushaf_audio_stop_at)) out.mushaf_audio_stop_at = 'range';
        if (![5, 10, 15, 30].includes(Number(out.player_seek_step))) out.player_seek_step = 10;
        else out.player_seek_step = Number(out.player_seek_step);
        if (![0, 5, 10, 15, 30, 45, 60, 90].includes(Number(out.player_sleep_minutes))) out.player_sleep_minutes = 0;
        else out.player_sleep_minutes = Number(out.player_sleep_minutes);
        if (!['off', 'all', 'one'].includes(out.player_repeat)) out.player_repeat = 'off';
        if (!['next', 'stop'].includes(out.player_end_behavior)) out.player_end_behavior = 'next';
        if (typeof out.mushaf_reciter_id !== 'string' || !out.mushaf_reciter_id) out.mushaf_reciter_id = 'alafasy';
        if (typeof out.courses_download_folder !== 'string') out.courses_download_folder = '';
        if (!['video', 'audio'].includes(out.courses_download_mode)) out.courses_download_mode = 'video';
        if (!['best', '2160', '1440', '1080', '720', '480', '360', '240'].includes(String(out.courses_download_quality))) out.courses_download_quality = '720';
        if (!['mp3', 'm4a', 'opus', 'best'].includes(out.courses_download_afmt)) out.courses_download_afmt = 'mp3';
        if (!['charcoal-amber', 'navy-champagne', 'ivory-mushaf', 'burgundy-rose', 'royal-indigo', 'desert-terracotta', 'gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'].includes(out.theme_name)) out.theme_name = 'charcoal-amber';
        if (!out.theme_charcoal_v1) {
            if (out.theme_name === 'gold-dark') out.theme_name = 'charcoal-amber';
            out.theme_charcoal_v1 = true;
        }
        if (!['scroll', 'flip'].includes(out.reading_mode)) out.reading_mode = 'flip';
        out.mushaf_color = { light: 'white', cream: 'sepia' }[out.mushaf_color] || out.mushaf_color;
        if (!['dark', 'white', 'sepia', 'blue', 'olive'].includes(out.mushaf_color)) out.mushaf_color = 'dark';
        out.mushaf_design = { print: 'madani-print', madani: 'madani-print', night: 'charcoal-night', charcoal: 'charcoal-night', mihrab: 'golden-mihrab', golden: 'golden-mihrab', glass: 'glass-focus', focus: 'glass-focus' }[out.mushaf_design] || out.mushaf_design;
        if (!['madani-print', 'charcoal-night', 'golden-mihrab', 'glass-focus'].includes(out.mushaf_design)) out.mushaf_design = 'charcoal-night';
        if (!['madani', 'gold', 'minimal'].includes(out.mushaf_header)) out.mushaf_header = 'madani';
        if (!['auto', 'single', 'spread'].includes(out.mushaf_view)) out.mushaf_view = 'auto';
        if (!['calm-time', 'calm-emerald-mist', 'calm-midnight-arc', 'calm-sand-horizon', 'calm-stone-arches', 'calm-slate-dome', 'calm-olive-garden', 'midnight-geometric', 'emerald-mihrab', 'golden-arch', 'desert-dawn', 'ivory-manuscript', 'royal-indigo', 'garden-courtyard', 'mountain-dawn', 'starry-dome', 'classic-midnight-geometric', 'classic-emerald-mihrab', 'classic-golden-arch', 'classic-desert-dawn', 'classic-ivory-manuscript', 'classic-royal-indigo', 'none'].includes(out.bg_wallpaper)) out.bg_wallpaper = 'calm-time';
        if (!['mihrab-lantern', 'medallion', 'dunes-crescent', 'manuscript', 'arcade', 'olive-garden', 'plain-calm'].includes(out.home_hero_bg)) out.home_hero_bg = 'mihrab-lantern';
        if (!out.bg_wallpaper_v2) {
            if (out.bg_wallpaper === 'midnight-geometric') out.bg_wallpaper = 'calm-time';
            out.bg_wallpaper_v2 = true;
        }
        if (!Array.isArray(out.nav_bottom_items)) out.nav_bottom_items = [...DEFAULTS.nav_bottom_items];
        /* Rukn 1.1.1: 'reading_view' no longer exists — a saved 'double'
         * value migrates to single-page by simply being dropped here. */
        /* iqama: integer minutes or null (unset -> honest dash in UI) */
        if (out.iqama_minutes == null || out.iqama_minutes === '') out.iqama_minutes = null;
        else {
            const iq = Number(out.iqama_minutes);
            out.iqama_minutes = Number.isFinite(iq) && iq >= 0 && iq <= 180 ? Math.round(iq) : null;
        }
        for (const k of ['adhkar_done', 'fasting_log', 'sadaqah_log', 'good_deeds_log', 'prayer_log']) {
            if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
        }
        if (!out.daily_intention || typeof out.daily_intention !== 'object') out.daily_intention = { date: '', text: '' };
        if (!out.tasbih_state || typeof out.tasbih_state !== 'object') out.tasbih_state = { counts: [0, 0, 0], date: '' };
        if (!out.free_dhikr || typeof out.free_dhikr !== 'object') out.free_dhikr = { count: 0, total: 0, date: '' };

        /* Stage 5 sanitize */
        for (const k of ['backup_folder', 'backup_last_saved', 'wird_reminder_time',
            'athan_fajr', 'athan_dhuhr', 'athan_asr', 'athan_maghrib', 'athan_isha']) {
            if (typeof out[k] !== 'string') out[k] = '';
        }
        if (!out.iqama || typeof out.iqama !== 'object' || Array.isArray(out.iqama)) out.iqama = {};
        for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
            const e = out.iqama[k];
            if (!e || typeof e !== 'object') { out.iqama[k] = null; continue; }
            if (e.mode === 'minutes') {
                const v = Number(e.value);
                out.iqama[k] = Number.isFinite(v) && v >= 0 && v <= 180 ? { mode: 'minutes', value: Math.round(v) } : null;
            } else if (e.mode === 'time' && /^(\d{1,2}):(\d{2})$/.test(String(e.value || ''))) {
                const [h, min] = String(e.value).split(':').map(Number);
                out.iqama[k] = h <= 23 && min <= 59
                    ? { mode: 'time', value: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` } : null;
            } else out.iqama[k] = null;
        }
        if (!out.occasions || typeof out.occasions !== 'object' || Array.isArray(out.occasions)) out.occasions = {};
        for (const k of Object.keys(out.occasions)) {
            const v = out.occasions[k];
            out.occasions[k] = { day: Boolean(v && v.day), eve: Boolean(v && v.eve) };
        }
        if (out.home_layout != null && (typeof out.home_layout !== 'object' || Array.isArray(out.home_layout))) out.home_layout = null;
        if (out.home_layout) {
            out.home_layout = {
                v: out.home_layout.v === 2 ? 2 : undefined,
                order: Array.isArray(out.home_layout.order) ? out.home_layout.order.filter((x) => typeof x === 'string') : [],
                hidden: Array.isArray(out.home_layout.hidden) ? out.home_layout.hidden.filter((x) => typeof x === 'string') : [],
            };
        }
        out.custom_adhkar = normalizeCustomAdhkar(out.custom_adhkar);
        delete out.reading_view;
        return out;
    }

    get() { return this.data || this.load(); }

    set(key, value) {
        const data = this.get();
        data[key] = value;
        this.save();
        return data;
    }

    /* Factory reset: restore every preference to its bundled default. */
    reset() {
        this.data = { ...DEFAULTS };
        this.data = this.sanitize(this.data);
        this.save();
        return this.data;
    }

    save() {
        try {
            fs.ensureDirSync(path.dirname(this.file));
            fs.writeJsonSync(this.file, this.data, { spaces: '\t' });
        } catch (e) {
            logger.error('Failed to save settings', { error: String(e) });
        }
    }
}

export default SettingsService;
