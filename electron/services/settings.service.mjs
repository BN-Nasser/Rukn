/* Settings service: validated, atomic persistence of user preferences. */

import fs from 'fs-extra';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import { normalizeLocationPermission } from '../../renderer/src/lib/location.js';
import { normalizeCountInputs } from '../../renderer/src/lib/adhkar-counter.js';
import { normalizeAdhanBells, normalizeAdhanMode } from '../../renderer/src/lib/prayer-time.js';
import {
    normalizePopupSettings,
    normalizeAdhanRemindMinutes,
    isValidTimeHHMM,
} from '../../renderer/src/lib/popup.js';
/* Rukn 1.1.18: user-customizable keyboard shortcuts — stored as
 * OVERRIDES ONLY ({ actionId: 'ctrl+f' }); normalizeShortcutOverrides
 * drops unknown ids, invalid bindings and default-equal values, so a
 * saved default never blocks a future default change. */
import { normalizeShortcutOverrides } from '../../renderer/src/lib/keyboard-shortcuts.js';

/* Adhan sound is stored as the audio file name; resolved against the
 * bundled set or the user's custom imports (see athan.service.mjs). */
const DEFAULT_ADHAN = 'عبدالمجيد_السريحي.mp3';

const DEFAULTS = {
    home_layout: null,
    Calculation: 'UmmAlQura',
    notifications_adhan: true,
    notifications_adhkar: true,
    adhan_sound: true,
    adhkar_sound: true,
    /* Rukn 1.1.13: autostart is OPT-IN (default OFF). The user turns on
     * «تشغيل مع بدء الجهاز» in Settings; only then does Rukn start at
     * login — hidden to the tray, no window popping up (see
     * autostart.service.mjs). Existing installs keep their saved value:
     * load() only applies this default when no value was ever saved. */
    autostart: false,
    startHidden: false,
    minimizeToPanel: false,
    /* Rukn 1.1.13: close-to-tray — closing the main window hides the
     * app to the system tray instead of quitting, so it keeps running
     * in the background (adhan + wird reminders keep firing). Default
     * ON, per the user's request; quit only via the tray menu.
     * NOTE: NOT in BOOLEAN_KEYS below on purpose — Boolean(undefined)
     * would coerce the default to false. sanitize() handles it as
     * "anything but an explicit false means on". */
    minimize_to_tray: true,
    morning_adhkar_time: '06:00',
    evening_adhkar_time: '16:30',
    /* Rukn 1.1.6: per-area adhkar reminder switches (the legacy
     * notifications_adhkar master still gates both). */
    morning_adhkar_enabled: true,
    evening_adhkar_enabled: true,
    /* Rukn 1.1.6: "ذكّرني قبل الأذان بـ" — 0 | 5 | 10 | 15 minutes. */
    adhan_remind_minutes: 0,
    /* Rukn 1.1.6: surah reminders — Kahf on Fridays, Mulk every evening.
     * The toggles control both the Home card and the notification; the
     * time pickers set when the notification fires. */
    kahf_reminder: true,
    kahf_reminder_time: '08:00',
    mulk_reminder: true,
    mulk_reminder_time: '21:00',
    /* Rukn 1.1.17: آية اليوم وحديث اليوم — daily reminder, same
     * convention as the surah reminders (ON unless explicitly false). */
    daily_reminder: true,
    daily_reminder_time: '08:00',
    /* Rukn 1.1.6: periodic pop-up notifications — master switch OFF by
     * default; content toggles ON by default. */
    popup_notifications: {
        enabled: false,
        adhkar: true,
        duas: true,
        customAdhkar: true,
        customDuas: true,
        categories: ['morning', 'evening', 'sleeping', 'food', 'prayer', 'tasbih'],
        intervalMin: 30,
        quietFrom: '22:00',
        quietTo: '07:00',
    },
    athan: DEFAULT_ADHAN,
    zekr_duration: 20,
    dark_mode: true,
    /* theme_name: 'gold-dark' | 'dark' | 'light' | 'emerald' | 'midnight'
     *   | 'teal' | 'rose' | 'sand' (Rukn 1.1: 8 themes).
     * dark_mode is kept for compatibility (legacy toggle + preload splash). */
    theme_name: 'gold-dark',
    /* Quran reading (Rukn 1.1.1): 'scroll' | 'flip' — single page only.
     * The old 'reading_view' ('single' | 'double') was removed in 1.1.1:
     * load() only copies DEFAULTS keys, so a saved 'double' value is
     * dropped on load and the reader is single-page. */
    reading_mode: 'scroll',
    font_size_quran: 30,
    /* Rukn 1.1.17: fill mode (إكمال الصفحة) — dynamic pagination.
     * DEFAULT OFF: the classic 604-page Madinah mode stays the default.
     * mushaf_tafsir: 'mouaser' | 'jalalayn' (per-ayah datasets only).
     * mushaf_reciter: saved reciter id for tap-to-play, 0 = default
     * (مشاري العفاسي, id 131 — see lib/mushaf-fill.js). */
    mushaf_fill_page: false,
    mushaf_tafsir: 'mouaser',
    mushaf_reciter: 0,
    /* Rukn 1.1.17: mushaf color — 'dark' | 'light' | 'cream' | 'blue'
     * (the reader's page theme; default dark to match the app). */
    mushaf_color: 'dark',
    /* Rukn 1.1.25: authentic QCF page fonts — 'on' | 'off' (off keeps the
     * local Unicode Madinah reader). Colours: dark | sepia | white | olive. */
    mushaf_qcf: 'on',
    mushaf_header: 'madani',
    font_size_adhkar: 20,
    volume: 1,
    adhanVolume: 1,
    dataAutoUpdate: false,
    language: 'ar',
    /* update checker */
    update_notifications: true,
    update_dismissed_version: '',
    last_update_check: '',
    /* font pickers */
    font_family_ui: 'Vazirmatn',
    font_family_content: 'Quran Uthmani',
    /* audio downloads */
    audio_mode: 'online', // 'online' | 'local'
    /* prayer coordinates — user-entered, stored locally (no external services) */
    prayer_lat: '',
    prayer_lon: '',
    prayer_timezone: '',
    prayer_location_name: '',
    /* tasbih */
    custom_tasbih: [],
    tasbih_stats: { total: 0, daily: 0, monthly: 0, yearly: 0, date: '', month: '', year: '' },
    /* Rukn 1.1.5: location permission ('unset' | 'granted' | 'denied').
     * The device location is used only when the user allowed it in the
     * in-app dialog; it can be revoked any time from Settings. */
    location_permission: 'unset',
    /* Rukn 1.1.5: per-prayer adhan bells (sunrise has no adhan). */
    adhan_bells: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
    /* Rukn 1.1.11: adhan mode — 'full' | 'notify' | 'silent' (see
     * renderer/src/lib/prayer-time.js). */
    adhan_mode: 'full',
    /* Rukn 1.1.10/1.1.11: courses playback prefs — these MUST be in
     * DEFAULTS, otherwise load() drops them and the choice does not
     * survive a restart. */
    courses_quality: '720',
    courses_audio_only: false,
    /* Rukn 1.1.11: episode view mode — 'list' | 'grid'. */
    courses_view_mode: 'list',
    /* Rukn 1.1.11: background audio — when on and course audio is
     * playing, closing the window hides the app to the system tray
     * instead of quitting, so the audio keeps playing. */
    courses_background_audio: false,
    /* Rukn 1.1.13 — premium downloads (Tuneget port + Seal / Open
     * Video Downloader / yt-dlp harvest). Cookies are OFF by default
     * (opt-in only, privacy note in Settings); rate limit 0 =
     * unlimited; subs off by default; audio format mp3; extra args
     * are power-user free text (Seal's custom commands). */
    courses_youtube_cookies: 'off',
    courses_youtube_cookies_file: '',
    courses_download_ratelimit_kbps: 0,
    courses_download_subs: false,
    courses_audio_format: 'mp3',
    courses_ytdlp_extra_args: '',
    courses_ytdlp_auto_update: true,
    courses_ytdlp_last_update_check: 0,
    /* Rukn 1.1.5: which inputs count a dhikr in the reader
     * ({ mouse, space, enter } — all on by default). */
    count_inputs: { mouse: true, space: true, enter: true },
    /* Rukn 1.1.5: desktop prayer mini widget */
    prayer_widget_autostart: false,
    prayer_widget_bounds: null,
    /* Rukn 1.1.13: background notifications — adhan / adhkar / wird /
     * surah reminders that work EVEN WHEN THE APP IS CLOSED (tray-
     * resident mode + a lightweight helper; see
     * electron/services/background.service.mjs). Default OFF: the user
     * must opt in, because it keeps a helper running after login and
     * (on Linux) installs a systemd user service / autostart entry. */
    background_notifications: false,
    /* Rukn 1.1.13: premium tray icon (electron/services/tray.service.mjs).
     * tray_mode — show the gold icon in the system tray / top bar and
     * hide the window to the tray instead of quitting when it is closed.
     * Default ON: the icon is the app's presence while it runs; quitting
     * happens only from the tray menu. Turning it OFF restores the old
     * behaviour (closing the window quits, unless background audio /
     * background notifications keep the app alive).
     * notifications_paused — the tray menu's «إيقاف التنبيهات مؤقتاً»:
     * adhan / adhkar / wird / surah notifications (in-app AND the
     * closed-app helper schedule) stop until resumed. Default OFF.
     * tray_intro_seen — the one-time first-run explanation of what the
     * tray icon does has been shown (tray balloon + Settings text). */
    tray_mode: true,
    notifications_paused: false,
    tray_intro_seen: false,
    /* Rukn 1.1.18: user-customizable keyboard shortcuts — overrides
     * only ({} = all defaults); see renderer/src/lib/
     * keyboard-shortcuts.js. Must be in DEFAULTS, otherwise load()
     * drops the key and the user's shortcuts do not survive a restart. */
    keyboard_shortcuts: {},
};

const BOOLEAN_KEYS = ['notifications_adhan', 'notifications_adhkar', 'autostart', 'startHidden', 'minimizeToPanel', 'dark_mode', 'dataAutoUpdate', 'update_notifications'];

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
        if (!['gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'].includes(out.theme_name)) out.theme_name = 'gold-dark';
        if (!['scroll', 'flip'].includes(out.reading_mode)) out.reading_mode = 'scroll';
        /* Rukn 1.1.17: mushaf fill mode + tafsir + tap-to-play reciter —
         * normalize, never crash on old or hand-edited settings files. */
        out.mushaf_fill_page = out.mushaf_fill_page === true;
        out.mushaf_tafsir = ['mouaser', 'jalalayn'].includes(String(out.mushaf_tafsir)) ? String(out.mushaf_tafsir) : 'mouaser';
        out.mushaf_reciter = Number.isFinite(Number(out.mushaf_reciter)) ? Math.max(0, Math.floor(Number(out.mushaf_reciter))) : 0;
        /* Rukn 1.1.17: mushaf color — unknown values fall back to 'dark'. */
        out.mushaf_color = ({ light: 'white', cream: 'sepia', blue: 'olive' })[String(out.mushaf_color)] || (['dark', 'sepia', 'white', 'olive'].includes(String(out.mushaf_color)) ? String(out.mushaf_color) : 'dark');
        out.mushaf_qcf = out.mushaf_qcf === 'off' ? 'off' : 'on';
        out.mushaf_header = ['madani', 'gold', 'minimal'].includes(out.mushaf_header) ? out.mushaf_header : 'madani';
        /* Rukn 1.1.5: new preference groups — normalize, never crash on
         * old or hand-edited settings files. */
        out.location_permission = normalizeLocationPermission(out.location_permission);
        out.adhan_bells = normalizeAdhanBells(out.adhan_bells);
        /* Rukn 1.1.11: adhan mode — unknown values fall back to 'full'. */
        out.adhan_mode = normalizeAdhanMode(out.adhan_mode);
        /* Rukn 1.1.11: courses prefs — normalize, never crash on old or
         * hand-edited settings files. */
        out.courses_quality = ['360', '480', '720', '1080'].includes(String(out.courses_quality)) ? String(out.courses_quality) : '720';
        out.courses_audio_only = out.courses_audio_only === true;
        out.courses_view_mode = String(out.courses_view_mode) === 'grid' ? 'grid' : 'list';
        out.courses_background_audio = out.courses_background_audio === true;
        /* Rukn 1.1.13: premium download prefs — normalize, never crash
         * on old or hand-edited settings files. */
        out.courses_youtube_cookies = ['off', 'chrome', 'firefox', 'edge', 'brave', 'file'].includes(String(out.courses_youtube_cookies)) ? String(out.courses_youtube_cookies) : 'off';
        out.courses_youtube_cookies_file = typeof out.courses_youtube_cookies_file === 'string' ? out.courses_youtube_cookies_file.slice(0, 500) : '';
        if (out.courses_youtube_cookies === 'file' && !out.courses_youtube_cookies_file.trim()) out.courses_youtube_cookies = 'off';
        out.courses_download_ratelimit_kbps = Number.isFinite(Number(out.courses_download_ratelimit_kbps)) ? Math.min(100000, Math.max(0, Math.round(Number(out.courses_download_ratelimit_kbps)))) : 0;
        out.courses_download_subs = out.courses_download_subs === true;
        out.courses_audio_format = ['mp3', 'm4a', 'opus'].includes(String(out.courses_audio_format)) ? String(out.courses_audio_format) : 'mp3';
        out.courses_ytdlp_extra_args = typeof out.courses_ytdlp_extra_args === 'string' ? out.courses_ytdlp_extra_args.slice(0, 500) : '';
        out.courses_ytdlp_auto_update = out.courses_ytdlp_auto_update !== false;
        out.courses_ytdlp_last_update_check = Number.isFinite(Number(out.courses_ytdlp_last_update_check)) ? Math.max(0, Math.floor(Number(out.courses_ytdlp_last_update_check))) : 0;
        out.count_inputs = normalizeCountInputs(out.count_inputs);
        /* Rukn 1.1.6: notification preferences — normalize, never crash
         * on old or hand-edited settings files. */
        out.popup_notifications = normalizePopupSettings(out.popup_notifications);
        out.adhan_remind_minutes = normalizeAdhanRemindMinutes(out.adhan_remind_minutes);
        out.morning_adhkar_enabled = out.morning_adhkar_enabled !== false;
        out.evening_adhkar_enabled = out.evening_adhkar_enabled !== false;
        if (!isValidTimeHHMM(out.morning_adhkar_time)) out.morning_adhkar_time = '06:00';
        if (!isValidTimeHHMM(out.evening_adhkar_time)) out.evening_adhkar_time = '16:30';
        out.kahf_reminder = out.kahf_reminder !== false;
        out.mulk_reminder = out.mulk_reminder !== false;
        if (!isValidTimeHHMM(out.kahf_reminder_time)) out.kahf_reminder_time = '08:00';
        if (!isValidTimeHHMM(out.mulk_reminder_time)) out.mulk_reminder_time = '21:00';
        out.daily_reminder = out.daily_reminder !== false;
        if (!isValidTimeHHMM(out.daily_reminder_time)) out.daily_reminder_time = '08:00';
        out.prayer_widget_autostart = Boolean(out.prayer_widget_autostart);
        /* Rukn 1.1.13: minimize-to-tray defaults to ON (the user asked
         * for background running). Only an explicit false turns it
         * off — including for old settings files that never had the
         * key (undefined → true). Legacy minimizeToPanel=true also
         * keeps tray behaviour (see tray.service shouldMinimizeToTray). */
        out.minimize_to_tray = out.minimize_to_tray !== false;
        /* Rukn 1.1.13: background notifications — strictly opt-in. */
        out.background_notifications = out.background_notifications === true;
        /* Rukn 1.1.13: tray mode + pause — strictly boolean, never crash
         * on old or hand-edited settings files. tray_mode defaults to
         * ON when the key is absent (fresh install); an explicit false
         * is respected. */
        out.tray_mode = out.tray_mode !== false;
        out.notifications_paused = out.notifications_paused === true;
        out.tray_intro_seen = out.tray_intro_seen === true;
        /* Rukn 1.1.18: keyboard shortcuts — normalize, never crash on
         * old or hand-edited settings files. */
        out.keyboard_shortcuts = normalizeShortcutOverrides(out.keyboard_shortcuts);
        if (out.prayer_widget_bounds != null && typeof out.prayer_widget_bounds !== 'object') out.prayer_widget_bounds = null;
        /* Rukn 1.1.1: 'reading_view' no longer exists — a saved 'double'
         * value migrates to single-page by simply being dropped here. */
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

