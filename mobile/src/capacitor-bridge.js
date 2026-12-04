/* ============================================================================
 * Rukn — mobile bridge (Capacitor) — v1.1.19
 * ----------------------------------------------------------------------------
 * Implements the SAME `window.rukn` API the desktop Electron preload
 * exposes (see renderer/src/lib/bridge.js), so the desktop renderer runs
 * unchanged inside the Capacitor WebView. Anything that cannot exist on a
 * phone is implemented honestly: a real implementation where possible
 * (prayer via the adhan UMD bundle, library from gzipped JSONs, downloads
 * via the Filesystem plugin, Google sign-in via PKCE + deep link,
 * background adhan notifications via LocalNotifications), and a safe
 * Arabic "not available on mobile" stub where it cannot (yt-dlp, tray,
 * window controls, GitHub — GitHub sign-in was REMOVED in 1.1.16 and is
 * never re-added here).
 *
 * No renderer code is touched: every mobile adaptation lives in mobile/.
 * ========================================================================== */
(function () {
    'use strict';

    if (typeof window === 'undefined') return;
    if (window.rukn) return; // desktop preload already installed

    var APP_VERSION = '1.1.27';
    var BRIDGE_VERSION = '1.1.27-mobile';
    var AUTH_REDIRECT = 'org.rukn.Rukn://auth/callback';
    var MIRROR_LATEST = 'https://api.github.com/repos/BN-Nasser/Rukn-releases/releases/tags/android-latest';
    /* Optional downloadable packs (library + extra adhan audio) are release
     * assets of the dedicated android tag — the desktop updater keeps using
     * releases/latest, which this app never touches. */
    var PACK_BASE = 'https://github.com/BN-Nasser/Rukn-releases/releases/download/android-latest/';
    var WEBSITE_URL = 'https://rukn-monasser.vercel.app/';
    var DRIVE_MANIFEST_BASE = 'https://drive.usercontent.google.com/download?id=';

    try { document.documentElement.dataset.mobile = 'true'; } catch (_) {}
    window.__ruknMobile = true;

    /* ------------------------------------------------------------------ */
    /* small utilities                                                     */
    /* ------------------------------------------------------------------ */

    function pad2(n) { return String(n).padStart(2, '0'); }
    function latinDigits(s) {
        return String(s == null ? '' : s).replace(/[٠-٩]/g, function (d) {
            return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d));
        });
    }
    function notYet(what) {
        return Promise.reject(new Error(
            (what || 'هذه الميزة') + ' غير متاحة على الهاتف حاليًا'));
    }
    function noopUnsub() { return function () {}; }
    function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
    function unrefTimer(t) {
        // Node only: keep long timers from holding a test process open.
        // In browsers setTimeout/setInterval return numbers — no unref.
        try { if (t && typeof t.unref === 'function') t.unref(); } catch (_) {}
    }

    function lsGet(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw == null ? fallback : JSON.parse(raw);
        } catch (_) { return fallback; }
    }
    function lsSet(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
        try { backupAfterWrite(key); } catch (_) {}
    }
    function lsRemove(key) {
        try { localStorage.removeItem(key); } catch (_) {}
    }

    /* base64url + SHA-256 (PKCE) — same semantics as renderer sync.js */
    function base64url(bytes) {
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function randomHex(n) {
        var out = '';
        var chars = '0123456789abcdef';
        var buf = new Uint8Array(n);
        if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
            crypto.getRandomValues(buf);
            for (var i = 0; i < n; i++) out += chars[buf[i] % 16];
        } else {
            for (var j = 0; j < n; j++) out += chars[Math.floor(Math.random() * 16)];
        }
        return out;
    }
    async function sha256Base64url(text) {
        if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
            var digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
            return base64url(new Uint8Array(digest));
        }
        // Fallback (should not happen on https://localhost): plain verifier.
        return text;
    }
    async function createPkcePair() {
        var verifier = base64url(new Uint8Array(32).map(function () {
            return Math.floor(Math.random() * 256);
        }));
        // Use crypto randomness when available.
        if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
            var buf = new Uint8Array(32);
            crypto.getRandomValues(buf);
            verifier = base64url(buf);
        }
        var challenge = await sha256Base64url(verifier);
        return { verifier: verifier, challenge: challenge };
    }

    /* ------------------------------------------------------------------ */
    /* Capacitor plugins (lazy — window.Capacitor is injected by native)   */
    /* ------------------------------------------------------------------ */

    function capPlugin(name) {
        try {
            var cap = window.Capacitor;
            if (!cap || !cap.Plugins) return null;
            return cap.Plugins[name] || null;
        } catch (_) { return null; }
    }
    function capConvertFileSrc(path) {
        try {
            if (window.Capacitor && typeof window.Capacitor.convertFileSrc === 'function') {
                return window.Capacitor.convertFileSrc(path);
            }
        } catch (_) {}
        return path;
    }
    function whenCapacitorReady(fn) {
        if (window.Capacitor && window.Capacitor.Plugins) { try { fn(); } catch (_) {} return; }
        var tries = 0;
        var timer = setInterval(function () {
            tries += 1;
            if ((window.Capacitor && window.Capacitor.Plugins) || tries > 20) {
                clearInterval(timer);
                if (window.Capacitor && window.Capacitor.Plugins) { try { fn(); } catch (_) {} }
            }
        }, 250);
    }

    /* Filesystem data-directory base URI (cached once, for sync URL mapping).
     * Files under FilesystemDirectory.Data live at
     *   file:///data/user/0/org.rukn.Rukn/files/<path>
     * The shim resolves rukn://books/… and rukn://courses-dl/…
     * against this base, synchronously once it is known. */
    var dataDirBase = null; // e.g. 'file:///data/user/0/org.rukn.Rukn/files'
    var dataDirReady = false;
    function resolveDataDir() {
        var fs = capPlugin('Filesystem');
        if (!fs || typeof fs.getUri !== 'function') return Promise.resolve(null);
        return fs.getUri({ path: '', directory: 'DATA' }).then(function (res) {
            var uri = (res && res.uri) || '';
            if (uri) {
                dataDirBase = uri.replace(/\/$/, '');
                dataDirReady = true;
                try { window.dispatchEvent(new CustomEvent('rukn:mobile-ready')); } catch (_) {}
            }
            return dataDirBase;
        }).catch(function () { return null; });
    }
    whenCapacitorReady(resolveDataDir);

    function dataFileUrl(relPath) {
        // relPath like 'books/downloads/<id>/<file>' → served file:// URL.
        if (!dataDirBase) return null;
        return capConvertFileSrc(dataDirBase + '/' + relPath);
    }

    /* ------------------------------------------------------------------ */
    /* settings — full mirror of electron/services/settings.service.mjs    */
    /* ------------------------------------------------------------------ */

    var SETTINGS_KEY = 'settings';
    var DEFAULTS = {
        Calculation: 'UmmAlQura',
        notifications_adhan: true,
        notifications_adhkar: true,
        adhan_sound: true,
        adhkar_sound: true,
        autostart: false,
        startHidden: false,
        minimizeToPanel: false,
        minimize_to_tray: true,
        morning_adhkar_time: '06:00',
        evening_adhkar_time: '16:30',
        morning_adhkar_enabled: true,
        evening_adhkar_enabled: true,
        adhan_remind_minutes: 0,
        kahf_reminder: true,
        kahf_reminder_time: '08:00',
        mulk_reminder: true,
        mulk_reminder_time: '21:00',
        /* Rukn 1.1.17: آية اليوم وحديث اليوم — same defaults as desktop. */
        daily_reminder: true,
        daily_reminder_time: '08:00',
        home_layout: null,
        hijri_occasion_alerts: false,
        hijri_occasion_time: '08:00',
        hijri_occasion_eve: false,
        hijri_occasion_eve_time: '20:00',
        popup_notifications: {
            enabled: false, adhkar: true, duas: true, customAdhkar: true,
            customDuas: true,
            categories: ['morning', 'evening', 'sleeping', 'food', 'prayer', 'tasbih'],
            intervalMin: 30, quietFrom: '22:00', quietTo: '07:00',
        },
        athan: 'عبدالمجيد_السريحي.mp3',
        athan_fajr: '', athan_dhuhr: '', athan_asr: '', athan_maghrib: '', athan_isha: '',
        zekr_duration: 20,
        dark_mode: true,
        theme_name: 'gold-dark',
        reading_mode: 'scroll',
        font_size_quran: 30,
        /* Rukn 1.1.17: mushaf prefs — parity with the desktop settings
         * (electron/services/settings.service.mjs). mushaf_color is the
         * reader's page theme; fill mode defaults OFF (classic
         * 604-page mode stays the default). */
        mushaf_color: 'dark',
        mushaf_qcf: 'on',
    mushaf_header: 'madani',
        mushaf_fill_page: false,
        mushaf_tafsir: 'mouaser',
        mushaf_reciter: 0,
        font_size_adhkar: 20,
        volume: 1,
        adhanVolume: 1,
        dataAutoUpdate: false,
        language: 'ar',
        update_notifications: true,
        update_dismissed_version: '',
        font_family_ui: 'Vazirmatn',
        font_family_content: 'Quran Uthmani',
        audio_mode: 'online',
        prayer_lat: '',
        prayer_lon: '',
        prayer_timezone: '',
        prayer_location_name: '',
        custom_tasbih: [],
        tasbih_stats: {
            total: 0, today: 0, todayDate: '', month: 0, monthKey: '', year: 0, yearKey: '',
        },
        location_permission: 'unset',
        adhan_bells: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
        adhan_mode: 'full',
        courses_quality: '720',
        courses_audio_only: false,
        courses_view_mode: 'list',
        courses_background_audio: false,
        courses_youtube_cookies: 'off',
        courses_download_ratelimit_kbps: 0,
        courses_download_subs: false,
        courses_audio_format: 'mp3',
        courses_ytdlp_extra_args: '',
        courses_ytdlp_auto_update: true,
        count_inputs: { mouse: true, space: true, enter: true },
        prayer_widget_autostart: false,
        background_notifications: false,
        tray_mode: true,
        notifications_paused: false,
        tray_intro_seen: false,
        courses_downloads: [],
    };

    var settingsCache = null;
    function loadSettings() {
        if (settingsCache) return settingsCache;
        var stored = lsGet(SETTINGS_KEY, null);
        var merged = Object.assign({}, DEFAULTS, stored || {});
        // Deep-merge the nested objects the desktop keeps as objects.
        merged.popup_notifications = Object.assign(
            {}, DEFAULTS.popup_notifications, (stored && stored.popup_notifications) || {});
        merged.adhan_bells = Object.assign(
            {}, DEFAULTS.adhan_bells, (stored && stored.adhan_bells) || {});
        merged.count_inputs = Object.assign(
            {}, DEFAULTS.count_inputs, (stored && stored.count_inputs) || {});
        merged.tasbih_stats = Object.assign(
            {}, DEFAULTS.tasbih_stats, (stored && stored.tasbih_stats) || {});
        /* Rukn 1.1.17: mushaf prefs — normalize like the desktop
         * sanitize(), never crash on old or hand-edited settings. */
        merged.mushaf_color = ({ light: 'white', cream: 'sepia', blue: 'olive' })[String(merged.mushaf_color)] || (['dark', 'sepia', 'white', 'olive'].includes(String(merged.mushaf_color)) ? String(merged.mushaf_color) : 'dark');
        merged.mushaf_qcf = merged.mushaf_qcf === 'off' ? 'off' : 'on';
        merged.mushaf_header = ['madani', 'gold', 'minimal'].includes(merged.mushaf_header) ? merged.mushaf_header : 'madani';
        merged.mushaf_fill_page = merged.mushaf_fill_page === true;
        merged.mushaf_tafsir = ['mouaser', 'jalalayn'].includes(String(merged.mushaf_tafsir)) ? String(merged.mushaf_tafsir) : 'mouaser';
        merged.mushaf_reciter = Number.isFinite(Number(merged.mushaf_reciter)) ? Math.max(0, Math.floor(Number(merged.mushaf_reciter))) : 0;
        settingsCache = merged;
        return merged;
    }
    function saveSettings(next) {
        settingsCache = next;
        lsSet(SETTINGS_KEY, next);
        applyTheme(next);
        scheduleBackground();
    }
    function applyTheme(s) {
        try {
            var dark = s.dark_mode !== false;
            document.documentElement.dataset.theme = dark ? 'dark' : 'light';
            document.documentElement.dataset.themeName = s.theme_name || 'gold-dark';
            document.documentElement.style.setProperty('--font-size-quran', (s.font_size_quran || 30) + 'px');
            document.documentElement.style.setProperty('--font-size-adhkar', (s.font_size_adhkar || 20) + 'px');
        } catch (_) {}
    }

    var settingsListeners = new Set();
    var settingsApi = {
        get: function () { return Promise.resolve(clone(loadSettings())); },
        getSync: function () { return clone(loadSettings()); },
        set: function (keyOrPatch, value) {
            // Renderer calls set(key, value) — also accept a patch object.
            var patch = (typeof keyOrPatch === 'string')
                ? (function () { var p = {}; p[keyOrPatch] = value; return p; })()
                : (keyOrPatch || {});
            var next = Object.assign({}, loadSettings(), patch);
            saveSettings(next);
            settingsListeners.forEach(function (fn) { try { fn(clone(next)); } catch (_) {} });
            return Promise.resolve(clone(next));
        },
        reset: function () {
            saveSettings(clone(DEFAULTS));
            return Promise.resolve(clone(DEFAULTS));
        },
        onChange: function (cb) {
            settingsListeners.add(cb);
            return function () { settingsListeners.delete(cb); };
        },
    };

    /* ------------------------------------------------------------------ */
    /* static datasets (resources/data/*.json, bundled in www/data/)       */
    /* ------------------------------------------------------------------ */

    var DATA_FILES = {
        quran: 'quran.json', tafseerMouaser: 'tafseerMouaser.json', seer: 'seer.json',
        books: 'books.json', courses: 'courses.json', radio: 'radio.json',
        azkar: 'azkar.json', hisnmuslim: 'hisnmuslim.json', mp3quran: 'mp3quran.json',
        'daily-hadith': 'daily-hadith.json',
        hadith: 'hadith.json',
        geo: 'geo.json', albitaqat_quran: 'albitaqat_quran/quran_cards.json',
        /* Rukn 1.1.17 (tadabbur): singles under data/tadabbur/; the
         * per-surah files (tadabbur/words|tajweed|irab/NNN) resolve
         * through the fallback below (name + '.json'). */
        'tadabbur-asbab': 'tadabbur/tadabbur-asbab.json',
        'tadabbur-surah-info': 'tadabbur/tadabbur-surah-info.json',
        'tadabbur-topics': 'tadabbur/tadabbur-topics.json',
        'tadabbur-roots': 'tadabbur/tadabbur-roots.json',
        'tadabbur-translation-ur': 'tadabbur/tadabbur-translation-ur.json',
        'tadabbur-warsh': 'tadabbur/tadabbur-warsh.json',
    };
    var dataCache = {};
    async function getDataset(name) {
        if (dataCache[name]) return dataCache[name];
        var file = DATA_FILES[name] || (name + '.json');
        var json = null;
        // Datasets ship gzipped in www/data/ (see mobile/scripts/sync-web.mjs);
        // plain JSON is the fallback for older builds and the test harness.
        try {
            json = await gunzipJson('./data/' + file + '.gz');
        } catch (_) {
            var res = await fetch('./data/' + file, { cache: 'force-cache' });
            if (!res.ok) throw new Error('dataset missing: ' + name);
            json = await res.json();
        }
        dataCache[name] = json;
        return json;
    }

    /* ------------------------------------------------------------------ */
    /* calendar — Hijri (Intl islamic-umalqura) + Gregorian                */
    /* ------------------------------------------------------------------ */

    function hijriParts(date, timeZone) {
        try {
            var fmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
                timeZone: timeZone || undefined, day: 'numeric', month: 'long', year: 'numeric',
            });
            var parts = {};
            fmt.formatToParts(date).forEach(function (p) { parts[p.type] = p.value; });
            return {
                day: parseInt(latinDigits(parts.day || '1'), 10) || 1,
                monthName: parts.month || '',
                year: parseInt(latinDigits(parts.year || '0'), 10) || 0,
            };
        } catch (_) { return { day: 1, monthName: '', year: 0 }; }
    }
    function gregParts(date, timeZone) {
        try {
            var fmt = new Intl.DateTimeFormat('ar-EG', {
                timeZone: timeZone || undefined, day: 'numeric', month: 'long', year: 'numeric',
            });
            var parts = {};
            fmt.formatToParts(date).forEach(function (p) { parts[p.type] = p.value; });
            return {
                day: parseInt(latinDigits(parts.day || '1'), 10) || 1,
                monthName: parts.month || '',
                year: parseInt(latinDigits(parts.year || '0'), 10) || 0,
            };
        } catch (_) { return { day: date.getDate(), monthName: '', year: date.getFullYear() }; }
    }
    var WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    function calendarApi(dateInput) {
        var date = dateInput ? new Date(dateInput) : new Date();
        if (Number.isNaN(date.getTime())) date = new Date();
        var s = loadSettings();
        var tz = s.prayer_timezone || undefined;
        var h = hijriParts(date, tz);
        var g = gregParts(date, tz);
        var hijriAr = h.day + ' ' + h.monthName + ' ' + h.year + ' هـ';
        var gregorianAr = g.day + ' ' + g.monthName + ' ' + g.year + ' م';
        /* Rukn 1.1.24 CRASH FIX: hijri/gregorian must be STRINGS like the
         * desktop calendar service (electron/services/calendar.service.mjs).
         * 1.1.20-1.1.23 returned objects {day, month, year, formatted} here
         * and the renderer renders {cal.hijri} directly — React error #31
         * unmounted the whole app at startup (the black screen). */
        var yyyy = g.year;
        var mm = ('0' + date.getMonth() + 1).slice(-2);
        var dd = ('0' + date.getDate()).slice(-2);
        return {
            date: date.toISOString(),
            hijri: h.day + ' ' + h.monthName + ' ' + h.year,
            gregorian: yyyy + '/' + mm + '/' + dd,
            weekday: WEEKDAYS_AR[date.getDay()] || '',
            hijriAr: hijriAr, gregorianAr: gregorianAr,
            hijriDay: h.day, hijriMonth: h.monthName, hijriYear: h.year,
            gregorianDay: g.day, gregorianMonth: g.monthName, gregorianYear: g.year,
        };
    }

    /* ------------------------------------------------------------------ */
    /* prayer — adhan UMD bundle (window.adhan), same math as desktop     */
    /* ------------------------------------------------------------------ */

    var PRAYER_METHODS = [
        'UmmAlQura', 'MuslimWorldLeague', 'Egyptian', 'Karachi', 'Dubai',
        'Qatar', 'Kuwait', 'Singapore', 'Turkey', 'Tehran', 'France',
    ];
    var PRAYER_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

    function adhanLib() {
        return (typeof window !== 'undefined' && window.adhan) || null;
    }
    function prayerParams(method) {
        var adhan = adhanLib();
        if (!adhan) return null;
        var key = PRAYER_METHODS.indexOf(method) >= 0 ? method : 'UmmAlQura';
        if (key === 'Tehran') {
            // Desktop: Tehran uses NorthAmerica params.
            return adhan.CalculationMethod.NorthAmerica();
        }
        if (key === 'France') {
            var p = new adhan.CalculationParameters(12, 12);
            return p;
        }
        var fn = adhan.CalculationMethod[key];
        if (typeof fn !== 'function') return adhan.CalculationMethod.UmmAlQura();
        return fn();
    }
    function civilDateInZone(date, timeZone) {
        var fmt = new Intl.DateTimeFormat('en-US', {
            timeZone: timeZone || 'UTC', year: 'numeric', month: 'numeric', day: 'numeric',
        });
        var parts = {};
        fmt.formatToParts(date).forEach(function (p) { parts[p.type] = p.value; });
        return {
            year: parseInt(parts.year, 10),
            month: parseInt(parts.month, 10),
            day: parseInt(parts.day, 10),
        };
    }
    function formatTimeHHMM(date, timeZone) {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: timeZone || undefined, hour: 'numeric', minute: '2-digit', hour12: true,
        }).format(date);
    }
    function computePrayerInstants(settings, atDate) {
        var adhan = adhanLib();
        var lat = parseFloat(settings.prayer_lat);
        var lon = parseFloat(settings.prayer_lon);
        if (!adhan || Number.isNaN(lat) || Number.isNaN(lon)) {
            return { error: adhan ? 'no_location' : 'calculation_failed' };
        }
        var tz = settings.prayer_timezone || undefined;
        var civil = civilDateInZone(atDate, tz);
        var params = prayerParams(settings.Calculation || 'UmmAlQura');
        if (!params) return { error: 'calculation_failed' };
        try {
            var times = new adhan.PrayerTimes(
                new adhan.Coordinates(lat, lon),
                new Date(civil.year, civil.month - 1, civil.day),
                params);
            var instants = {};
            PRAYER_KEYS.forEach(function (k) { instants[k] = times[k].getTime(); });
            return { instants: instants, tz: tz };
        } catch (_) {
            return { error: 'calculation_failed' };
        }
    }
    function prayerTimes(settings) {
        var now = Date.now();
        var today = computePrayerInstants(settings, new Date(now));
        if (today.error) return { error: today.error };
        var instants = today.instants;
        var tz = today.tz;
        var nextKey = null;
        var nextAt = null;
        for (var i = 0; i < PRAYER_KEYS.length; i++) {
            var k = PRAYER_KEYS[i];
            if (k === 'sunrise') continue;
            if (instants[k] > now) { nextKey = k; nextAt = instants[k]; break; }
        }
        if (!nextKey) {
            // After Isha: tomorrow's Fajr.
            var tomorrow = computePrayerInstants(settings, new Date(now + 24 * 60 * 60 * 1000));
            if (tomorrow.error) return { error: tomorrow.error };
            nextKey = 'fajr';
            nextAt = tomorrow.instants.fajr;
        }
        var currentKey = null;
        var currentAt = null;
        var order = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
        for (var j = order.length - 1; j >= 0; j--) {
            if (instants[order[j]] <= now) { currentKey = order[j]; currentAt = instants[order[j]]; break; }
        }
        var remainingMs = Math.max(0, nextAt - now);
        var remSec = Math.floor(remainingMs / 1000);
        var remainingNext = pad2(Math.floor(remSec / 3600)) + ':' +
            pad2(Math.floor((remSec % 3600) / 60)) + ':' + pad2(remSec % 60);
        var out = { nextPrayer: nextKey, nextPrayerAt: nextAt, remainingNext: remainingNext,
            currentPrayer: currentKey, currentPrayerAt: currentAt, instants: instants };
        PRAYER_KEYS.forEach(function (k) { out[k] = formatTimeHHMM(new Date(instants[k]), tz); });
        return out;
    }

    /* Qibla bearing — pure math, same formula as renderer qibla.js */
    function qiblaBearing(settings) {
        var lat = parseFloat(settings.prayer_lat);
        var lon = parseFloat(settings.prayer_lon);
        if (Number.isNaN(lat) || Number.isNaN(lon)) return { error: 'no_location' };
        var kaabaLat = 21.4225 * Math.PI / 180;
        var kaabaLon = 39.8262 * Math.PI / 180;
        var latRad = lat * Math.PI / 180;
        var lonRad = lon * Math.PI / 180;
        var dLon = kaabaLon - lonRad;
        var y = Math.sin(dLon);
        var x = Math.cos(latRad) * Math.tan(kaabaLat) - Math.sin(latRad) * Math.cos(dLon);
        var bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
        return { bearing: Math.round(bearing * 10) / 10 };
    }

    /* ------------------------------------------------------------------ */
    /* library — gzipped JSONs bundled in www/library/                     */
    /* ------------------------------------------------------------------ */

    var LIB_TYPES = ['fatwa', 'khutbahs', 'history', 'quiz'];
    var LIB_INDEX = {
        fatwa: 'list_index_fatwa.json', khutbahs: 'list_index_khutbahs.json',
        history: 'list_index_history.json', quiz: 'list_index_quiz.json',
    };
    var LIB_ITEMS = {
        fatwa: 'items_fatwa.json', khutbahs: 'items_khutbahs.json',
        history: 'items_history.json', quiz: 'items_quiz.json',
    };
    var libCache = { meta: null, index: {}, items: {} };

    function isGzipBytes(buf) {
        return buf && buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
    }
    async function gunzipJson(url) {
        var res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) throw new Error('library file missing: ' + url);
        var buf = new Uint8Array(await res.arrayBuffer());
        if (isGzipBytes(buf) && typeof DecompressionStream !== 'undefined') {
            var stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
            var text = await new Response(stream).text();
            return JSON.parse(text);
        }
        // Plain JSON (fallback — also used by the node test harness).
        return JSON.parse(new TextDecoder().decode(buf));
    }
    async function loadLibraryMeta() {
        if (libCache.meta) return libCache.meta;
        var res = await fetch('./library/meta.json', { cache: 'force-cache' });
        if (!res.ok) throw new Error('library meta missing');
        libCache.meta = await res.json();
        return libCache.meta;
    }
    /* The library (fatwa / khutbahs / history / quiz) is not inside the APK:
     * it is fetched once from the release assets, stored in app data, and read
     * locally from then on. */
    var libDownloadBusy = {};
    function libToast(text, done) {
        try {
            var el = document.getElementById('rukn-lib-toast');
            if (!el) {
                el = document.createElement('div');
                el.id = 'rukn-lib-toast';
                el.style.cssText = 'position:fixed;left:50%;bottom:calc(88px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:99999;background:rgba(20,28,24,.94);color:#f3ead2;border:1px solid rgba(212,175,55,.45);border-radius:14px;padding:10px 16px;font:600 13px/1.5 inherit;direction:rtl;box-shadow:0 8px 28px rgba(0,0,0,.4);max-width:86vw;text-align:center';
                document.body.appendChild(el);
            }
            el.textContent = text;
            el.style.display = text ? 'block' : 'none';
            if (done) setTimeout(function () { el.style.display = 'none'; }, 1200);
        } catch (_) {}
    }
    async function libraryPackJson(name) {
        // 1) bundled (older/larger builds), 2) already downloaded, 3) download.
        try { return await gunzipJson('./library/' + name + '.gz'); } catch (_) {}
        var rel = 'library/' + name + '.gz';
        if (!(await fileExists(rel))) {
            if (!dataDirBase) await resolveDataDir();
            if (!libDownloadBusy[name]) {
                libDownloadBusy[name] = (async function () {
                    libToast('جارٍ تنزيل مكتبة المحتوى… ٠٪');
                    try {
                        await downloadToFile(PACK_BASE + 'lib-' + name + '.gz', rel + '.part', function (p) {
                            if (p.total) libToast('جارٍ تنزيل مكتبة المحتوى… ' + Math.round(p.written * 100 / p.total).toLocaleString('ar-EG') + '٪');
                        });
                        var fs = capPlugin('Filesystem');
                        await fs.rename({ from: rel + '.part', to: rel, directory: 'DATA', toDirectory: 'DATA' });
                        libToast('اكتمل التنزيل', true);
                    } catch (e) {
                        libToast('');
                        try { await capPlugin('Filesystem').deleteFile({ path: rel + '.part', directory: 'DATA' }); } catch (_) {}
                        throw e;
                    } finally { delete libDownloadBusy[name]; }
                })();
            }
            await libDownloadBusy[name];
        }
        if (!dataDirBase) await resolveDataDir();
        return await gunzipJson(dataFileUrl(rel));
    }
    async function loadLibraryIndex(type) {
        if (libCache.index[type]) return libCache.index[type];
        var idx = await libraryPackJson(LIB_INDEX[type]);
        libCache.index[type] = idx;
        // Attach the original position once, so "popular" sorting (which is
        // an array of positions into summaries) stays correct after filters.
        summariesOf(idx).forEach(function (s, pos) { s._index = pos; });
        return idx;
    }
    async function loadLibraryItems(type) {
        if (libCache.items[type]) return libCache.items[type];
        var items = await libraryPackJson(LIB_ITEMS[type]);
        libCache.items[type] = items;
        return items;
    }
    function summariesOf(index) {
        return (index && index.summaries) || [];
    }
    function itemByIdFromItems(items, id) {
        if (Array.isArray(items)) {
            for (var i = 0; i < items.length; i++) {
                if (String(items[i].id) === String(id)) return items[i];
            }
            return null;
        }
        return items ? items[id] || items[String(id)] || null : null;
    }
    async function libraryList(type, opts) {
        opts = opts || {};
        var index = await loadLibraryIndex(type);
        var summaries = summariesOf(index).slice();
        var q = (opts.query || '').trim().toLowerCase();
        if (q) {
            summaries = summaries.filter(function (s) {
                return ((s.title || '') + ' ' + (s.summary || '')).toLowerCase().indexOf(q) >= 0;
            });
        }
        if (opts.category) {
            summaries = summaries.filter(function (s) {
                var cats = s.categories || (s.category ? [s.category] : []);
                return cats.indexOf(opts.category) >= 0;
            });
        }
        if (opts.author) {
            summaries = summaries.filter(function (s) { return s.author === opts.author; });
        }
        if (opts.sort === 'popular' && Array.isArray(index.popular)) {
            var order = {};
            index.popular.forEach(function (pos, rank) { order[pos] = rank; });
            summaries.sort(function (a, b) {
                var ra = order[a._index];
                var rb = order[b._index];
                return (ra == null ? 999999 : ra) - (rb == null ? 999999 : rb);
            });
        }
        var total = summaries.length;
        var offset = opts.offset || 0;
        var limit = opts.limit || 20;
        var page = summaries.slice(offset, offset + limit);
        return { items: page, total: total, offset: offset, limit: limit };
    }
    async function libraryItem(type, id) {
        var index = await loadLibraryIndex(type);
        var summaries = summariesOf(index);
        var summary = null;
        for (var i = 0; i < summaries.length; i++) {
            if (String(summaries[i].id) === String(id)) { summary = summaries[i]; break; }
        }
        var items = await loadLibraryItems(type);
        var full = itemByIdFromItems(items, id);
        if (!full && !summary) return null;
        return Object.assign({}, summary || {}, full || {});
    }
    async function libraryCategories(type) {
        var index = await loadLibraryIndex(type);
        var counts = {};
        summariesOf(index).forEach(function (s) {
            var cats = s.categories || (s.category ? [s.category] : ['أخرى']);
            cats.forEach(function (name) {
                counts[name] = (counts[name] || 0) + 1;
            });
        });
        return Object.keys(counts).map(function (name) {
            return { name: name, count: counts[name] };
        }).sort(function (a, b) { return b.count - a.count; });
    }
    async function libraryAuthors(type) {
        var index = await loadLibraryIndex(type);
        var counts = {};
        summariesOf(index).forEach(function (s) {
            var name = s.author || 'غير معروف';
            counts[name] = (counts[name] || 0) + 1;
        });
        return Object.keys(counts).map(function (name) {
            return { name: name, count: counts[name] };
        }).sort(function (a, b) { return b.count - a.count; });
    }
    async function libraryRelated(type, id) {
        var item = await libraryItem(type, id);
        if (!item) return [];
        var relIds = item.relatedIds || [];
        var out = [];
        var index = await loadLibraryIndex(type);
        var summaries = summariesOf(index);
        for (var i = 0; i < relIds.length; i++) {
            for (var j = 0; j < summaries.length; j++) {
                if (String(summaries[j].id) === String(relIds[i])) { out.push(summaries[j]); break; }
            }
        }
        return out;
    }
    async function libraryAll(type) {
        // Desktop: all() is quiz/history only.
        var items = await loadLibraryItems(type);
        return Array.isArray(items) ? items : Object.keys(items || {}).map(function (k) { return items[k]; });
    }
    async function librarySearch(query, types) {
        var q = (query || '').trim().toLowerCase();
        if (!q) return { results: [], total: 0 };
        var wanted = (types && types.length ? types : LIB_TYPES).filter(function (t) {
            return LIB_TYPES.indexOf(t) >= 0;
        });
        var results = [];
        for (var i = 0; i < wanted.length; i++) {
            var type = wanted[i];
            var index = await loadLibraryIndex(type);
            summariesOf(index).forEach(function (s) {
                if (((s.title || '') + ' ' + (s.summary || '')).toLowerCase().indexOf(q) >= 0) {
                    results.push(Object.assign({ type: type }, s));
                }
            });
        }
        return { results: results.slice(0, 100), total: results.length };
    }

    /* ------------------------------------------------------------------ */
    /* file downloads — fetch + Filesystem appendFile (chunked, resumable) */
    /* ------------------------------------------------------------------ */

    function base64FromBytes(bytes) {
        var bin = '';
        for (var i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(bin);
    }
    async function downloadToFile(url, relPath, onProgress) {
        var fs = capPlugin('Filesystem');
        if (!fs) throw new Error('التخزين غير متاح على هذا الجهاز');
        var res = await fetch(url);
        if (!res.ok) throw new Error('تعذّر تنزيل الملف (' + res.status + ')');
        var total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
        var reader = res.body && res.body.getReader ? res.body.getReader() : null;
        var written = 0;
        var first = true;
        async function writeChunk(bytes) {
            await fs.writeFile({
                path: relPath, data: base64FromBytes(bytes), directory: 'DATA',
                recursive: true, append: !first,
            });
            first = false;
            written += bytes.length;
            if (typeof onProgress === 'function') {
                try { onProgress({ written: written, total: total }); } catch (_) {}
            }
        }
        if (reader) {
            for (;;) {
                var step = await reader.read();
                if (step.done) break;
                await writeChunk(step.value);
            }
        } else {
            var buf = new Uint8Array(await res.arrayBuffer());
            await writeChunk(buf);
        }
        var uriRes = await fs.getUri({ path: relPath, directory: 'DATA' });
        return { path: relPath, uri: uriRes.uri, bytes: written };
    }
    function fileExists(relPath) {
        var fs = capPlugin('Filesystem');
        if (!fs) return Promise.resolve(false);
        return fs.stat({ path: relPath, directory: 'DATA' })
            .then(function () { return true; })
            .catch(function () { return false; });
    }

    /* ------------------------------------------------------------------ */
    /* books                                                               */
    /* ------------------------------------------------------------------ */

    var BOOKS_DL_KEY = 'rukn:mobile:books:downloads';
    function booksDownloadsMap() { return lsGet(BOOKS_DL_KEY, {}); }
    function booksDownloadsSave(map) { lsSet(BOOKS_DL_KEY, map); }

    async function seedBooks() {
        var map = booksDownloadsMap();
        var seedList = [
            { id: 'arbaeen-nawawi', files: [] },
            { id: 'kitab-al-tawhid', files: [] },
        ];
        // The seed files ship in www/books-seed/<id>/…; copy them into the
        // app data dir the first time, then record them in the downloads map.
        var fs = capPlugin('Filesystem');
        if (!fs) return { seeded: false, downloads: map, totalBytes: 0 };
        for (var i = 0; i < seedList.length; i++) {
            var entry = seedList[i];
            if (map[entry.id] && map[entry.id].files && map[entry.id].files.length) continue;
            try {
                var listRes = await fetch('./books-seed/' + entry.id + '/index.json');
                var files = listRes.ok ? await listRes.json() : [];
                var copied = [];
                for (var j = 0; j < files.length; j++) {
                    var name = files[j].name;
                    var bytes = files[j].bytes || 0;
                    var res = await fetch('./books-seed/' + entry.id + '/' + encodeURIComponent(name));
                    if (!res.ok) continue;
                    var data = new Uint8Array(await res.arrayBuffer());
                    await fs.writeFile({
                        path: 'books/downloads/' + entry.id + '/' + name,
                        data: base64FromBytes(data), directory: 'DATA', recursive: true,
                    });
                    copied.push({ name: name, bytes: bytes || data.length });
                }
                if (copied.length) map[entry.id] = { files: copied };
            } catch (_) { /* seed is best-effort; download stays available */ }
        }
        booksDownloadsSave(map);
        return booksState();
    }
    function booksState() {
        var map = booksDownloadsMap();
        var total = 0;
        Object.keys(map).forEach(function (id) {
            (map[id].files || []).forEach(function (f) { total += f.bytes || 0; });
        });
        return { seeded: Object.keys(map).length > 0, downloads: map, totalBytes: total };
    }

    var booksApi = {
        seed: seedBooks,
        state: function () { return Promise.resolve(booksState()); },
        download: async function (book) {
            var id = String(book.id || book.bookId || '');
            var url = book.url || book.downloadUrl || '';
            var fileName = book.fileName || (id + '.pdf');
            if (!id || !url) throw new Error('بيانات الكتاب ناقصة');
            var rel = 'books/downloads/' + id + '/' + fileName;
            var done = await downloadToFile(url, rel);
            var map = booksDownloadsMap();
            var files = (map[id] && map[id].files) || [];
            var existing = files.findIndex(function (f) { return f.name === fileName; });
            var rec = { name: fileName, bytes: done.bytes };
            if (existing >= 0) files[existing] = rec; else files.push(rec);
            map[id] = { files: files };
            booksDownloadsSave(map);
            return { ok: true, path: rel, bytes: done.bytes };
        },
        remove: async function (bookId) {
            var fs = capPlugin('Filesystem');
            var map = booksDownloadsMap();
            delete map[String(bookId)];
            booksDownloadsSave(map);
            if (fs) {
                try { await fs.rmdir({ path: 'books/downloads/' + bookId, directory: 'DATA', recursive: true }); } catch (_) {}
            }
            return { ok: true };
        },
        openFile: async function (path) {
            // Returns a URL the WebView can fetch: bundled www path or a
            // Filesystem file served through convertFileSrc.
            if (!path) return { url: '' };
            if (typeof path === 'string' && path.indexOf('rukn://') === 0) {
                var resolved = resolveRuknUrl(path);
                return { url: resolved || path };
            }
            if (typeof path === 'string' && (path.indexOf('http') === 0 || path.indexOf('blob:') === 0)) {
                return { url: path };
            }
            return { url: './' + String(path).replace(/^\.\//, '') };
        },
        exportShare: async function (book) {
            var share = capPlugin('Share');
            var rel = 'books/downloads/' + book.id + '/' + (book.fileName || (book.id + '.pdf'));
            var url = dataFileUrl(rel);
            if (!share || !url) return notYet('مشاركة الكتاب');
            var uriRes = null;
            var fs = capPlugin('Filesystem');
            if (fs) {
                try { uriRes = await fs.getUri({ path: rel, directory: 'DATA' }); } catch (_) {}
            }
            await share.share({ url: (uriRes && uriRes.uri) || url, dialogTitle: 'مشاركة الكتاب' });
            return { ok: true };
        },
    };

    /* ------------------------------------------------------------------ */
    /* audio — mp3quran streaming + Filesystem downloads                   */
    /* ------------------------------------------------------------------ */

    function mp3quranUrl(reciter, surahNumber) {
        // Same construction as the desktop audio service — the dataset
        // uses capital `Server` (mp3quran.json); lowercase `server` /
        // `url` are accepted too so a normalized reciter still works.
        var server = (reciter && (reciter.Server || reciter.server || reciter.url)) || '';
        var num = String(surahNumber).padStart(3, '0');
        if (server) {
            var base = server.replace(/\/$/, '');
            return base + '/' + num + '.mp3';
        }
        return '';
    }
    /* Audio download bookkeeping — 'rukn:mobile:audio:local' maps a
     * reciter id to its downloaded file names (['001.mp3', …]). The map
     * is the source of truth for localList(); resolve() still verifies
     * the file on disk before trusting it, so a file deleted outside
     * the app never plays as "local". */
    var AUDIO_LOCAL_KEY = 'rukn:mobile:audio:local';
    function audioLocalMap() { return lsGet(AUDIO_LOCAL_KEY, {}) || {}; }
    function audioLocalSave(map) { lsSet(AUDIO_LOCAL_KEY, map); }
    function audioLocalRecord(reciterId, fileName) {
        var map = audioLocalMap();
        var list = map[String(reciterId)] || [];
        if (list.indexOf(fileName) < 0) list.push(fileName);
        list.sort();
        map[String(reciterId)] = list;
        audioLocalSave(map);
    }
    function audioLocalForget(reciterId, fileName) {
        var map = audioLocalMap();
        if (fileName) {
            var list = (map[String(reciterId)] || []).filter(function (f) { return f !== fileName; });
            if (list.length) map[String(reciterId)] = list;
            else delete map[String(reciterId)];
        } else {
            delete map[String(reciterId)];
        }
        audioLocalSave(map);
    }
    function audioFileName(n) { return String(n).padStart(3, '0') + '.mp3'; }
    function audioRelPath(reciterId, n) { return 'audio/' + reciterId + '/' + audioFileName(n); }

    var audioApi = {
        /* Local-first (desktop parity — see electron/services/
         * audio.service.mjs resolve()): a downloaded surah always plays
         * from disk, fully offline; only then the reciter CDN. Returns
         * { url, source: 'local'|'remote', local: boolean }. */
        resolve: async function (opts) {
            opts = opts || {};
            var reciterId = (opts.reciter && opts.reciter.id) || opts.reciterId;
            var n = Math.max(1, Math.min(114, Number(opts.surah) || 1));
            if (reciterId) {
                var rel = audioRelPath(reciterId, n);
                if (await fileExists(rel)) {
                    if (!dataDirBase) await resolveDataDir();
                    var localUrl = dataFileUrl(rel);
                    if (localUrl) return { url: localUrl, source: 'local', local: true };
                }
            }
            var url = mp3quranUrl(opts.reciter, opts.surah);
            if (!url) return Promise.reject(new Error('لا يوجد رابط صوتي'));
            return { url: url, source: 'remote', local: false };
        },
        /* Accepts the renderer's object shape { reciterId, surah } and
         * the old positional (reciterId, surahNumber) — the bridge must
         * never throw synchronously (see the file header). */
        local: function (reciterIdOrOpts, surahNumber) {
            var reciterId = reciterIdOrOpts;
            var n = surahNumber;
            if (reciterIdOrOpts && typeof reciterIdOrOpts === 'object') {
                reciterId = reciterIdOrOpts.reciterId || reciterIdOrOpts.id;
                n = reciterIdOrOpts.surah != null ? reciterIdOrOpts.surah
                    : reciterIdOrOpts.surahNumber;
            }
            var rel = 'audio/' + reciterId + '/' + String(n).padStart(3, '0') + '.mp3';
            return fileExists(rel).then(function (exists) {
                if (!exists) return { exists: false };
                return { exists: true, url: dataFileUrl(rel) };
            });
        },
        /* Download one surah { reciter, surah } (old singular shape)
         * or a set { reciter, surahs: [...] } (desktop downloadMany
         * parity — the Downloads page + RecitersPage use this). Loops
         * sequentially, skips already-local surahs (counted as done,
         * like the desktop), records EVERY successful file in the
         * local map, and reports progress twice: via opts.onProgress
         * AND the global audio:progress listeners (the shape the
         * renderer subscribes to). Returns { done, total, failed }
         * with failed as the list of surah numbers, like the desktop. */
        download: async function (opts) {
            opts = opts || {};
            var reciter = opts.reciter || null;
            var reciterId = opts.reciterId || (reciter && reciter.id);
            if (!reciter && reciterId) reciter = { id: reciterId };
            var surahs = Array.isArray(opts.surahs) ? opts.surahs.slice()
                : (opts.surah != null ? [opts.surah] : []);
            surahs = surahs.map(function (x) { return Number(x); })
                .filter(function (x) { return x >= 1 && x <= 114; });
            if (!reciterId || !surahs.length) throw new Error('لا يوجد رابط صوتي');
            var total = surahs.length;
            var done = 0;
            var failed = [];
            for (var i = 0; i < surahs.length; i++) {
                var n = surahs[i];
                var fileName = audioFileName(n);
                var rel = audioRelPath(reciterId, n);
                if (await fileExists(rel)) {
                    // Already local — record it (the map may predate it)
                    // and count it as done, like the desktop downloadMany.
                    audioLocalRecord(reciterId, fileName);
                    done++;
                } else {
                    try {
                        var url = mp3quranUrl(reciter, n);
                        if (!url) throw new Error('لا يوجد رابط صوتي');
                        await downloadToFile(url, rel);
                        audioLocalRecord(reciterId, fileName);
                        done++;
                    } catch (e) {
                        failed.push(n);
                    }
                }
                var progress = { reciterId: reciterId, done: done, total: total, failed: failed.length };
                emitAudioProgress(progress);
                if (typeof opts.onProgress === 'function') {
                    try { opts.onProgress(progress); } catch (_) {}
                }
            }
            return { done: done, total: total, failed: failed };
        },
        /* Renderer calls remove({ reciterId }) (whole reciter) or
         * remove({ reciterId, surah }) (one surah); the old mobile
         * signature was remove(reciterId, surahNumber) — accept all.
         * Deletes the downloaded files AND their map entries. This
         * removes the user's own downloads only, never app content. */
        remove: async function (optsOrId, surahNumber) {
            var opts = (optsOrId && typeof optsOrId === 'object') ? optsOrId : {};
            var reciterId = opts.reciterId || opts.id || (typeof optsOrId !== 'object' ? optsOrId : null);
            var surah = opts.surah != null ? opts.surah
                : (opts.surahNumber != null ? opts.surahNumber : surahNumber);
            if (!reciterId) throw new Error('لا يوجد قارئ');
            var fs = capPlugin('Filesystem');
            if (surah != null) {
                var n = Number(surah);
                if (fs) {
                    try { await fs.deleteFile({ path: audioRelPath(reciterId, n), directory: 'DATA' }); } catch (_) {}
                }
                audioLocalForget(reciterId, audioFileName(n));
            } else {
                var files = (audioLocalMap()[String(reciterId)] || []).slice();
                if (fs) {
                    for (var i = 0; i < files.length; i++) {
                        try { await fs.deleteFile({ path: 'audio/' + reciterId + '/' + files[i], directory: 'DATA' }); } catch (_) {}
                    }
                    try {
                        if (typeof fs.rmdir === 'function') {
                            await fs.rmdir({ path: 'audio/' + reciterId, directory: 'DATA', recursive: true });
                        }
                    } catch (_) {}
                }
                audioLocalForget(reciterId);
            }
            return { ok: true };
        },
        /* { reciterId } -> { files: [...] } (desktop shape). The files
         * are verified on disk when the Filesystem plugin is present
         * (cheap in practice: only reciters with recorded files are
         * checked, and stale entries are pruned from the map); without
         * the plugin the map contents are returned as-is. Called with
         * no reciterId, the whole map is returned (backward-compat
         * with the old raw-map shape). */
        localList: async function (opts) {
            var map = audioLocalMap();
            if (opts && (opts.reciterId != null || opts.id != null)) {
                var id = String(opts.reciterId != null ? opts.reciterId : opts.id);
                var files = (map[id] || []).slice();
                if (files.length && capPlugin('Filesystem')) {
                    var kept = [];
                    for (var i = 0; i < files.length; i++) {
                        if (await fileExists('audio/' + id + '/' + files[i])) kept.push(files[i]);
                    }
                    if (kept.length !== files.length) {
                        if (kept.length) { map[id] = kept; audioLocalSave(map); }
                        else { delete map[id]; audioLocalSave(map); }
                    }
                    files = kept;
                }
                return { files: files };
            }
            if (typeof opts === 'number' || typeof opts === 'string') {
                return { files: ((map[String(opts)] || []).slice()) };
            }
            return clone(map);
        },
        /* Global progress listener (desktop preload parity): the
         * renderer subscribes once (RecitersPage / DownloadsPage) and
         * receives every { reciterId, done, total, failed }. Returns
         * an unsubscribe function. */
        onProgress: function (cb) {
            if (typeof cb !== 'function') return noopUnsub();
            audioProgressListeners.add(cb);
            return function () { audioProgressListeners.delete(cb); };
        },
    };

    /* ------------------------------------------------------------------ */
    /* courses downloads — real state machine (localStorage-backed)        */
    /* YouTube episodes cannot be downloaded on mobile (no yt-dlp): the   */
    /* job is queued, then fails fast with a clear Arabic reason that the  */
    /* downloads view shows. Streaming (embed) works.                     */
    /* ------------------------------------------------------------------ */

    var DL_JOBS_KEY = 'rukn:mobile:dl:jobs';
    var dlListeners = new Set();
    function dlJobsLoad() { return lsGet(DL_JOBS_KEY, []); }
    function dlJobsSave(jobs) { lsSet(DL_JOBS_KEY, jobs); }
    function dlEmit() {
        var snap = dlSnapshot();
        dlListeners.forEach(function (fn) { try { fn(clone(snap)); } catch (_) {} });
    }
    function dlJobView(job) {
        var view = clone(job);
        if (job.error) {
            view.errorTitle = job.errorKind === 'youtube_not_supported'
                ? 'التنزيل غير متاح على الهاتف'
                : 'تعذّر التنزيل';
            view.errorHint = job.errorKind === 'youtube_not_supported'
                ? 'تنزيل حلقات يوتيوب متاح على نسخة الحاسوب فقط — شاهد الحلقة بالبث على الهاتف.'
                : (job.error || '');
        } else {
            view.errorTitle = '';
            view.errorHint = '';
        }
        return view;
    }
    function dlSnapshot() {
        var jobs = dlJobsLoad();
        var counts = { queued: 0, scheduled: 0, downloading: 0, processing: 0, paused: 0, done: 0, error: 0, cancelled: 0 };
        jobs.forEach(function (j) { counts[j.state] = (counts[j.state] || 0) + 1; });
        return {
            jobs: jobs.map(dlJobView),
            counts: counts,
            active: (counts.downloading || 0) + (counts.processing || 0) + (counts.queued || 0) + (counts.scheduled || 0),
        };
    }
    function armYoutubeFail(jobId) {
        // Mobile has no yt-dlp: remote-source jobs fail fast with the reason.
        unrefTimer(setTimeout(function () {
            var current = dlJobsLoad();
            var found = current.find(function (j) { return j.id === jobId; });
            if (!found || found.state !== 'queued') return;
            found.state = 'error';
            found.errorKind = 'youtube_not_supported';
            found.error = 'تنزيل حلقات يوتيوب غير متاح على الهاتف — شاهدها بالبث.';
            found.updatedAt = Date.now();
            dlJobsSave(current);
            dlEmit();
        }, 400));
    }
    function dlEnqueue(jobInput) {
        var jobs = dlJobsLoad();
        var now = Date.now();
        var job = {
            id: 'dl_' + now + '_' + randomHex(6),
            personId: jobInput.personId || '', courseId: jobInput.courseId || '',
            videoId: jobInput.videoId || '', title: jobInput.title || '',
            source: jobInput.source || 'youtube', quality: jobInput.quality || '720',
            audioOnly: !!jobInput.audioOnly, group: jobInput.group || '',
            state: 'queued', pct: 0, speed: 0, eta: 0, size: 0,
            error: '', errorKind: '', file: '', attempts: 0,
            runAt: null, createdAt: now, updatedAt: now,
        };
        jobs.push(job);
        dlJobsSave(jobs);
        dlEmit();
        armYoutubeFail(job.id);
        return job;
    }
    var coursesDownloadsApi = {
        snapshot: function () { return Promise.resolve(dlSnapshot()); },
        enqueue: function (job) { var j = dlEnqueue(job || {}); return Promise.resolve(dlJobView(j)); },
        pause: function (id) {
            var jobs = dlJobsLoad();
            var j = jobs.find(function (x) { return x.id === id; });
            if (j && (j.state === 'queued' || j.state === 'downloading')) { j.state = 'paused'; j.updatedAt = Date.now(); }
            dlJobsSave(jobs); dlEmit();
            return Promise.resolve({ ok: true });
        },
        resume: function (id) {
            var jobs = dlJobsLoad();
            var j = jobs.find(function (x) { return x.id === id; });
            if (j && j.state === 'paused') { j.state = 'queued'; j.updatedAt = Date.now(); }
            dlJobsSave(jobs); dlEmit();
            return Promise.resolve({ ok: true });
        },
        cancel: function (id) {
            var jobs = dlJobsLoad();
            var j = jobs.find(function (x) { return x.id === id; });
            if (j) { j.state = 'cancelled'; j.updatedAt = Date.now(); }
            dlJobsSave(jobs); dlEmit();
            return Promise.resolve({ ok: true });
        },
        retry: function (id) {
            var jobs = dlJobsLoad();
            var j = jobs.find(function (x) { return x.id === id; });
            if (j && j.state === 'error') { j.state = 'queued'; j.error = ''; j.errorKind = ''; j.updatedAt = Date.now(); }
            dlJobsSave(jobs); dlEmit();
            if (j && j.state === 'queued') armYoutubeFail(j.id);
            return Promise.resolve({ ok: true });
        },
        clearFinished: function () {
            var jobs = dlJobsLoad().filter(function (j) {
                return j.state !== 'done' && j.state !== 'error' && j.state !== 'cancelled';
            });
            dlJobsSave(jobs); dlEmit();
            return Promise.resolve({ ok: true });
        },
        onUpdate: function (cb) {
            dlListeners.add(cb);
            return function () { dlListeners.delete(cb); };
        },
    };

    /* ------------------------------------------------------------------ */
    /* auth — Google sign-in via Supabase PKCE + deep link                 */
    /* Redirect: org.rukn.Rukn://auth/callback (must be allowlisted in    */
    /* the Supabase dashboard: Authentication → URL Configuration).        */
    /* ------------------------------------------------------------------ */

    var AUTH_PENDING_KEY = 'rukn:mobile:auth:pending';
    var AUTH_SESSION_KEY = 'rukn:mobile:auth:session';
    var authListeners = new Set();
    var authWaiters = [];

    function authNotify(session) {
        authListeners.forEach(function (fn) { try { fn(clone(session)); } catch (_) {} });
    }
    function buildGoogleAuthUrl(base, anonKey, challenge, state) {
        var params = new URLSearchParams({
            provider: 'google',
            code_challenge: challenge,
            code_challenge_method: 'S256',
            redirect_to: AUTH_REDIRECT,
            apikey: anonKey,
            state: state,
        });
        return base.replace(/\/$/, '') + '/auth/v1/authorize?' + params.toString();
    }
    async function exchangePkceCode(base, anonKey, code, verifier) {
        var res = await fetch(base.replace(/\/$/, '') + '/auth/v1/token?grant_type=pkce', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: anonKey },
            body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
        });
        if (!res.ok) throw new Error('تعذّر إكمال تسجيل الدخول — حاول مجدداً');
        var data = await res.json();
        return {
            accessToken: data.access_token,
            refreshToken: data.refresh_token || '',
            user: data.user || null,
        };
    }
    function handleAuthCallback(url) {
        var pending = lsGet(AUTH_PENDING_KEY, null);
        if (!pending) return;
        var u;
        try { u = new URL(url); } catch (_) { return; }
        var code = u.searchParams.get('code');
        var state = u.searchParams.get('state');
        var error = u.searchParams.get('error');
        var waiters = authWaiters.splice(0);
        lsRemove(AUTH_PENDING_KEY);
        if (error || !code || state !== pending.state) {
            var msg = error === 'access_denied'
                ? 'تم إلغاء تسجيل الدخول'
                : 'تعذّر إكمال تسجيل الدخول — حاول مجدداً';
            waiters.forEach(function (w) { w.reject(new Error(msg)); });
            return;
        }
        exchangePkceCode(pending.supabaseUrl, pending.anonKey, code, pending.verifier)
            .then(function (session) {
                lsSet(AUTH_SESSION_KEY, session);
                authNotify(session);
                waiters.forEach(function (w) { w.resolve(session); });
            })
            .catch(function (e) {
                waiters.forEach(function (w) { w.reject(e); });
            });
    }
    whenCapacitorReady(function () {
        var app = capPlugin('App');
        if (app && typeof app.addListener === 'function') {
            app.addListener('appUrlOpen', function (data) {
                if (data && data.url) handleAuthCallback(data.url);
            });
        }
    });

    var authApi = {
        signInWithGoogle: async function (config) {
            config = config || {};
            var supabaseUrl = config.supabaseUrl || '';
            var anonKey = config.anonKey || '';
            if (!supabaseUrl || !anonKey) {
                throw new Error('إعدادات تسجيل الدخول غير جاهزة');
            }
            var browser = capPlugin('Browser');
            if (!browser) throw new Error('المتصفح غير متاح على هذا الجهاز');
            var pair = await createPkcePair();
            var state = randomHex(16);
            lsSet(AUTH_PENDING_KEY, {
                verifier: pair.verifier, state: state,
                supabaseUrl: supabaseUrl, anonKey: anonKey,
            });
            var authUrl = buildGoogleAuthUrl(supabaseUrl, anonKey, pair.challenge, state);
            var result = await new Promise(function (resolve, reject) {
                authWaiters.push({ resolve: resolve, reject: reject });
                browser.open({ url: authUrl }).catch(function (e) { reject(e); });
                unrefTimer(setTimeout(function () {
                    var idx = authWaiters.findIndex(function (w) { return w.resolve === resolve; });
                    if (idx >= 0) {
                        authWaiters.splice(idx, 1);
                        lsRemove(AUTH_PENDING_KEY);
                        reject(new Error('انتهت مهلة تسجيل الدخول — حاول مجدداً'));
                    }
                }, 5 * 60 * 1000));
            });
            return result;
        },
        getUser: function () {
            var session = lsGet(AUTH_SESSION_KEY, null);
            return Promise.resolve(session ? (session.user || null) : null);
        },
        signOut: function () {
            lsRemove(AUTH_SESSION_KEY);
            authNotify(null);
            return Promise.resolve({ ok: true });
        },
        onAuthStateChange: function (cb) {
            authListeners.add(cb);
            return function () { authListeners.delete(cb); };
        },
    };

    /* ------------------------------------------------------------------ */
    /* drive — public manifest (owner uploads from his Google Drive)       */
    /* ------------------------------------------------------------------ */

    var driveApi = {
        status: function () {
            var manifestId = lsGet('rukn:mobile:drive:manifestId', '');
            return Promise.resolve({ connected: false, manifestFileId: manifestId || '' });
        },
        connect: function () { return notYet('ربط Google Drive'); },
        disconnect: function () { return Promise.resolve({ ok: true }); },
        manifest: async function (bundledFileId) {
            var id = bundledFileId || lsGet('rukn:mobile:drive:manifestId', '');
            if (!id) return { ok: false, books: [] };
            try {
                var res = await fetch(DRIVE_MANIFEST_BASE + encodeURIComponent(id));
                if (!res.ok) return { ok: false, books: [] };
                var json = await res.json();
                return { ok: true, books: json.books || [] };
            } catch (_) {
                return { ok: false, books: [] };
            }
        },
        pickFile: function () { return notYet('اختيار ملف من Drive'); },
        uploadBook: function () { return notYet('رفع كتاب إلى Drive'); },
        downloadBook: async function (input) {
            input = input || {};
            var url = input.url || input.downloadUrl || '';
            var id = String(input.id || input.bookId || 'drive-book');
            var fileName = input.fileName || (id + '.pdf');
            if (!url) throw new Error('لا يوجد رابط للكتاب');
            var rel = 'books/downloads/' + id + '/' + fileName;
            var done = await downloadToFile(url, rel);
            var map = booksDownloadsMap();
            var files = (map[id] && map[id].files) || [];
            files.push({ name: fileName, bytes: done.bytes });
            map[id] = { files: files };
            booksDownloadsSave(map);
            return { ok: true, path: rel, bytes: done.bytes };
        },
        openDownloaded: async function (input) {
            var path = typeof input === 'string' ? input : (input && (input.path || input.url)) || '';
            var share = capPlugin('Share');
            var url = path;
            if (path && path.indexOf('rukn://') === 0) url = resolveRuknUrl(path) || path;
            if (share && url) {
                try { await share.share({ url: url, dialogTitle: 'فتح الكتاب' }); } catch (_) {}
            }
            return { ok: true, url: url || '' };
        },
    };

    /* ------------------------------------------------------------------ */
    /* background notifications — adhan + wird + adhkar (OS + in-app)     */
    /* ------------------------------------------------------------------ */

    var PRAYER_NAMES_AR = {
        fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء',
    };
    var NOTIF_IDS_KEY = 'rukn:mobile:notif:ids';
    var inAppTimers = [];
    var notifyListeners = new Set();

    function fireNotifyEvent(ev) {
        notifyListeners.forEach(function (fn) { try { fn(clone(ev)); } catch (_) {} });
    }
    function hashNotifId(kind, isoMinute) {
        var s = kind + '|' + isoMinute;
        var h = 0;
        for (var i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
        return Math.abs(h) % 2000000000 + 1;
    }
    function parseHHMM(hhmm) {
        var parts = String(hhmm || '').split(':');
        return { h: parseInt(parts[0] || '0', 10) || 0, m: parseInt(parts[1] || '0', 10) || 0 };
    }
    function atDate(base, hhmm) {
        var t = parseHHMM(hhmm);
        var d = new Date(base);
        d.setHours(t.h, t.m, 0, 0);
        return d;
    }
    function isQuietHour(date) {
        var mins = date.getHours() * 60 + date.getMinutes();
        // Quiet 22:00–07:00.
        return mins >= 22 * 60 || mins < 7 * 60;
    }
    function deferOutOfQuiet(date) {
        if (!isQuietHour(date)) return date;
        var d = new Date(date);
        if (d.getHours() >= 22) d.setDate(d.getDate() + 1);
        d.setHours(7, 0, 0, 0);
        return d;
    }
    /* Rukn 1.1.25: Hijri occasion alerts. The table mirrors
     * renderer/src/lib/hijri-occasions.js (a test keeps the keys in sync). */
    var OCCASION_ITEMS = [
        { key: 'ramadan', month: 9, day: 1, name: 'أول رمضان', body: 'غدًا أول أيام شهر الصيام — تقبّل الله طاعتكم', eveBody: 'رمضان يبدأ غدًا بإذن الله — جدّد النية' },
        { key: 'qadr', month: 9, day: 27, name: 'ليلة القدر (تحرٍّ)', body: 'تُتحرّى ليلة القدر الليلة — أحيِها بالقيام والدعاء', eveBody: 'الليلة ليلة 27 من رمضان — أرجى ما تُتحرّى فيه ليلة القدر' },
        { key: 'eid-fitr', month: 10, day: 1, name: 'عيد الفطر المبارك', body: 'عيد فطر مبارك — تقبّل الله منا ومنكم', eveBody: 'غدًا عيد الفطر بإذن الله — لا تنسَ زكاة الفطر والتكبير' },
        { key: 'shawwal-six', month: 10, day: 2, name: 'الست من شوال', body: 'بدأت أيام صيام الست من شوال — من صام رمضان ثم أتبعه ستاً من شوال فكأنما صام الدهر كله', eveBody: '' },
        { key: 'arafah', month: 12, day: 9, name: 'يوم عرفة', body: 'صيام يوم عرفة يكفّر السنة الماضية والقادمة — أفضل الدعاء دعاء يوم عرفة', eveBody: 'غدًا يوم عرفة — استعد للصيام والدعاء' },
        { key: 'eid-adha', month: 12, day: 10, name: 'عيد الأضحى المبارك', body: 'عيد أضحى مبارك — تقبّل الله منا ومنكم', eveBody: 'غدًا عيد الأضحى بإذن الله — أحيِ سُنّة الأضحية والتكبير' },
        { key: 'tashreeq', month: 12, day: 11, name: 'أيام التشريق', body: 'أيام التشريق الثلاثة — أيام أكل وشرب وذكر لله', eveBody: '' },
        { key: 'hijri-new-year', month: 1, day: 1, name: 'رأس السنة الهجرية', body: 'عام هجري جديد — تقبّل الله منا ومنكم', eveBody: 'غدًا أول أيام العام الهجري الجديد' },
        { key: 'ashura', month: 1, day: 10, name: 'يوم عاشوراء', body: 'صيام عاشوراء يكفّر سنة ماضية — يُستحب صيام التاسع معه', eveBody: 'غدًا يوم عاشوراء — استعد للصيام' },
        { key: 'mawlid', month: 3, day: 12, name: 'المولد النبوي الشريف', body: 'ذكرى مولد النبي ﷺ — أكثر من الصلاة عليه', eveBody: '' },
        { key: 'isra', month: 7, day: 27, name: 'الإسراء والمعراج', body: 'ذكرى الإسراء والمعراج — أُسري بالنبي ﷺ إلى المسجد الأقصى', eveBody: '' },
        { key: 'mid-shaban', month: 8, day: 15, name: 'ليلة النصف من شعبان', body: 'ليلة مباركة يُستحب فيها القيام والدعاء', eveBody: 'الليلة ليلة النصف من شعبان — أحيِها بالقيام والدعاء' },
        { key: 'white-days', month: 0, day: 13, name: 'الأيام البيض', body: 'اليوم من الأيام البيض (13-14-15) — يُستحب صيامها', eveBody: 'غدًا أول الأيام البيض — يُستحب صيامها', dayRange: [13, 15] },
    ];
    function hijriMonthDay(date) {
        try {
            var fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' });
            var parts = {};
            fmt.formatToParts(date).forEach(function (p) { parts[p.type] = p.value; });
            return { month: parseInt(parts.month, 10) || 0, day: parseInt(parts.day, 10) || 0 };
        } catch (_) { return { month: 0, day: 0 }; }
    }
    function occasionsOn(date, enabled) {
        var h = hijriMonthDay(date);
        return OCCASION_ITEMS.filter(function (o) {
            if (enabled && enabled.indexOf(o.key) < 0) return false;
            if (o.key === 'white-days') return h.day >= 13 && h.day <= 15;
            return o.month === h.month && o.day === h.day;
        });
    }
    function buildScheduleEvents(settings, nowMs) {
        var now = new Date(nowMs);
        var events = [];
        var adhanOn = settings.notifications_adhan !== false;
        var adhkarOn = settings.notifications_adhkar !== false;
        var bells = settings.adhan_bells || {};
        var mode = settings.adhan_mode || 'full';
        var remindMin = parseInt(settings.adhan_remind_minutes || '0', 10) || 0;
        var dayOffsets = [0, 1];
        for (var d = 0; d < dayOffsets.length; d++) {
            var day = new Date(nowMs + dayOffsets[d] * 24 * 60 * 60 * 1000);
            var computed = computePrayerInstants(settings, day);
            if (!computed.error) {
                ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (key) {
                    var at = computed.instants[key];
                    if (adhanOn && bells[key] !== false && mode !== 'off') {
                        events.push({
                            kind: 'adhan', prayer: key, at: at,
                            title: 'حان الآن وقت صلاة ' + PRAYER_NAMES_AR[key],
                            text: 'صلاة ' + PRAYER_NAMES_AR[key],
                            play: settings.adhan_sound !== false,
                        });
                    }
                    if (adhanOn && remindMin > 0) {
                        events.push({
                            kind: 'adhan', prayer: key, at: at - remindMin * 60 * 1000,
                            title: 'تذكير بصلاة ' + PRAYER_NAMES_AR[key],
                            text: 'تبقى ' + remindMin + ' دقيقة على صلاة ' + PRAYER_NAMES_AR[key],
                            play: false, remind: true,
                        });
                    }
                });
            }
            // Adhkar (morning / evening).
            if (adhkarOn) {
                if (settings.morning_adhkar_enabled !== false && settings.morning_adhkar_time) {
                    events.push({
                        kind: 'adhkar', at: deferOutOfQuiet(atDate(day, settings.morning_adhkar_time)).getTime(),
                        title: 'أذكار الصباح', text: 'حان وقت أذكار الصباح', play: settings.adhkar_sound !== false,
                    });
                }
                if (settings.evening_adhkar_enabled !== false && settings.evening_adhkar_time) {
                    events.push({
                        kind: 'adhkar', at: deferOutOfQuiet(atDate(day, settings.evening_adhkar_time)).getTime(),
                        title: 'أذكار المساء', text: 'حان وقت أذكار المساء', play: settings.adhkar_sound !== false,
                    });
                }
            }
            // Kahf (Friday) + Mulk (daily).
            if (settings.kahf_reminder !== false && settings.kahf_reminder_time && day.getDay() === 5) {
                events.push({
                    kind: 'adhkar', at: deferOutOfQuiet(atDate(day, settings.kahf_reminder_time)).getTime(),
                    title: 'سورة الكهف', text: 'اليوم الجمعة — لا تنسَ قراءة سورة الكهف', play: false,
                });
            }
            if (settings.mulk_reminder !== false && settings.mulk_reminder_time) {
                events.push({
                    kind: 'adhkar', at: deferOutOfQuiet(atDate(day, settings.mulk_reminder_time)).getTime(),
                    title: 'سورة الملك', text: 'حان وقت قراءة سورة الملك', play: false,
                });
            }
            // Rukn 1.1.17: آية اليوم وحديث اليوم — one daily reminder.
            if (settings.daily_reminder !== false && settings.daily_reminder_time) {
                events.push({
                    kind: 'adhkar', at: deferOutOfQuiet(atDate(day, settings.daily_reminder_time)).getTime(),
                    title: 'آية اليوم وحديث اليوم', text: 'آية وحديث جديدان بانتظارك', play: false,
                });
            }
            // Rukn 1.1.25: Hijri occasions (opt-in, off by default).
            if (settings.hijri_occasion_alerts === true) {
                var occKeys = Array.isArray(settings.hijri_occasion_list) ? settings.hijri_occasion_list : null;
                var occTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(settings.hijri_occasion_time || '') ? settings.hijri_occasion_time : '08:00';
                var eveTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(settings.hijri_occasion_eve_time || '') ? settings.hijri_occasion_eve_time : '20:00';
                occasionsOn(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12), occKeys).forEach(function (o) {
                    events.push({
                        kind: 'adhkar', at: deferOutOfQuiet(atDate(day, occTime)).getTime(),
                        title: o.name, text: o.body, play: false,
                    });
                });
                if (settings.hijri_occasion_eve === true) {
                    var nextDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 12);
                    occasionsOn(nextDay, occKeys).forEach(function (o) {
                        if (!o.eveBody) return;
                        events.push({
                            kind: 'adhkar', at: deferOutOfQuiet(atDate(day, eveTime)).getTime(),
                            title: o.name, text: o.eveBody, play: false,
                        });
                    });
                }
            }
        }
        // Wird reminder (mirrored plan + reported reminder state).
        var plan = lsGet('rukn:mobile:khatmah:plan', null);
        var rep = lsGet('rukn:mobile:wird:reminder', null);
        if (plan && plan.reminderEnabled && plan.reminderTime) {
            var todayStr = now.toISOString().slice(0, 10);
            var doneToday = rep && rep.date === todayStr && rep.doneToday;
            if (!doneToday) {
                events.push({
                    kind: 'adhkar', at: deferOutOfQuiet(atDate(now, plan.reminderTime)).getTime(),
                    title: 'وردك اليومي', text: 'لم تكمل وردك اليوم بعد', play: settings.adhkar_sound !== false,
                });
            }
            var tomorrow = new Date(nowMs + 24 * 60 * 60 * 1000);
            events.push({
                kind: 'adhkar', at: deferOutOfQuiet(atDate(tomorrow, plan.reminderTime)).getTime(),
                title: 'وردك اليومي', text: 'حان وقت وردك اليومي', play: settings.adhkar_sound !== false,
            });
        }
        // Tolerances: skip adhan >3 min past, others >10 min past; cap 48h.
        var horizon = nowMs + 48 * 60 * 60 * 1000;
        return events.filter(function (ev) {
            var tol = ev.kind === 'adhan' ? 3 * 60 * 1000 : 10 * 60 * 1000;
            return ev.at >= nowMs - tol && ev.at <= horizon;
        }).sort(function (a, b) { return a.at - b.at; });
    }
    function scheduleLocalNotifications(events) {
        var ln = capPlugin('LocalNotifications');
        if (!ln) return Promise.resolve(0);
        var prevIds = lsGet(NOTIF_IDS_KEY, []);
        var cancelP = prevIds.length && ln.cancel
            ? ln.cancel({ notifications: prevIds.map(function (id) { return { id: id }; }) }).catch(function () {})
            : Promise.resolve();
        return cancelP.then(function () {
            var notifications = events.map(function (ev) {
                var isoMinute = new Date(ev.at).toISOString().slice(0, 16);
                var id = hashNotifId(ev.kind + ':' + (ev.prayer || ev.title), isoMinute);
                return {
                    id: id, title: ev.title, body: ev.text || '',
                    schedule: { at: new Date(ev.at), allowWhileIdle: true },
                    sound: ev.kind === 'adhan' && ev.play ? 'athan_default' : undefined,
                    extra: { kind: ev.kind, prayer: ev.prayer || '' },
                };
            });
            lsSet(NOTIF_IDS_KEY, notifications.map(function (n) { return n.id; }));
            if (!notifications.length) return 0;
            return ln.schedule({ notifications: notifications })
                .then(function () { return notifications.length; })
                .catch(function () { return 0; });
        });
    }
    function armInAppTimers(events, settings) {
        inAppTimers.forEach(function (t) { clearTimeout(t); });
        inAppTimers = [];
        var now = Date.now();
        events.forEach(function (ev) {
            var delay = ev.at - now;
            if (delay < 0 || delay > 2 * 60 * 60 * 1000) return;
            var timer = setTimeout(function () {
                var s = loadSettings();
                fireNotifyEvent({
                    id: hashNotifId(ev.kind + ':' + (ev.prayer || ev.title), new Date(ev.at).toISOString().slice(0, 16)),
                    kind: ev.kind, title: ev.title, text: ev.text || '',
                    source: ev.prayer ? 'adhan' : 'adhkar',
                    play: !!ev.play,
                    url: ev.kind === 'adhan' && ev.play
                        ? athanUrl(encodeURIComponent(athanFileFor(s, ev.prayer)))
                        : '',
                    volume: s.adhanVolume != null ? s.adhanVolume : 1,
                    displayMs: 15000, duration: 15000,
                });
            }, delay);
            unrefTimer(timer);
            inAppTimers.push(timer);
        });
    }
    /* Rukn 1.1.25: per-prayer adhan voice. `athan_<prayer>` (fajr, dhuhr,
     * asr, maghrib, isha) overrides the general `athan`; empty keeps it. */
    function athanFileFor(settings, prayer) {
        var own = prayer && settings && settings['athan_' + prayer];
        return own || (settings && settings.athan) || 'عبدالمجيد_السريحي.mp3';
    }
    var backgroundScheduledCount = 0;
    var backgroundTimer = null;
    function scheduleBackground() {
        try {
            var s = loadSettings();
            var events = buildScheduleEvents(s, Date.now());
            backgroundScheduledCount = events.length;
            armInAppTimers(events, s);
            if (s.background_notifications) {
                scheduleLocalNotifications(events);
            }
        } catch (_) {}
    }
    var backgroundApi = {
        status: async function () {
            var s = loadSettings();
            var permission = 'prompt';
            var ln = capPlugin('LocalNotifications');
            if (ln && ln.checkPermissions) {
                try {
                    var res = await ln.checkPermissions();
                    permission = (res && res.display) || 'prompt';
                } catch (_) {}
            }
            return {
                enabled: !!s.background_notifications,
                scheduled: backgroundScheduledCount,
                permission: permission,
            };
        },
        test: function () {
            fireNotifyEvent({
                id: Date.now(), kind: 'adhkar', title: 'تنبيه تجريبي',
                text: 'هكذا ستصلك تنبيهات الأذان والأذكار', source: 'test',
                play: false, url: '', volume: 1, displayMs: 8000, duration: 8000,
            });
            return Promise.resolve({ ok: true });
        },
    };

    /* ------------------------------------------------------------------ */
    /* updates — check the public Rukn-releases mirror (no token)          */
    /* Mobile installs are direct APK downloads from the website.          */
    /* ------------------------------------------------------------------ */

    function compareVersions(a, b) {
        var pa = String(a || '0').split('.').map(function (x) { return parseInt(x, 10) || 0; });
        var pb = String(b || '0').split('.').map(function (x) { return parseInt(x, 10) || 0; });
        for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
            var d = (pa[i] || 0) - (pb[i] || 0);
            if (d !== 0) return d;
        }
        return 0;
    }
    var updateAvailableListeners = new Set();
    var updateProgressListeners = new Set();
    var updatesApi = {
        check: async function (opts) {
            var info = await updatesApi._check();
            var out = Object.assign({}, info, { manual: !(opts && opts.background) });
            if (out.manual) {
                updateAvailableListeners.forEach(function (fn) { try { fn(clone(out)); } catch (_) {} });
            }
            return out;
        },
        _check: async function () {
            var latest = APP_VERSION;
            var failed = false;
            var notes = '';
            var downloadUrl = WEBSITE_URL;
            try {
                var res = await fetch(MIRROR_LATEST, { headers: { Accept: 'application/vnd.github+json' } });
                if (res.ok) {
                    var rel = await res.json();
                    var vm = String(rel.name || '').match(/\d+\.\d+\.\d+/) || String(rel.tag_name || '').match(/\d+\.\d+\.\d+/);
                    latest = vm ? vm[0] : APP_VERSION;
                    notes = rel.body || '';
                    if (rel.assets && rel.assets.length) {
                        var apk = rel.assets.find(function (a) { return /\.apk$/i.test(a.name || ''); });
                        if (apk) downloadUrl = apk.browser_download_url || downloadUrl;
                    }
                } else { failed = true; }
            } catch (_) { failed = true; /* offline — no update info */ }
            var hasUpdate = compareVersions(latest, APP_VERSION) > 0;
            return {
                currentVersion: APP_VERSION, latestVersion: latest, hasUpdate: hasUpdate,
                updateAvailable: hasUpdate, error: failed ? 'offline' : undefined,
                url: WEBSITE_URL, notes: notes,
                download: { name: 'Rukn-' + latest + '-android.apk', url: downloadUrl, kind: 'apk', size: 0 },
                viaStore: false, storeGuidance: null, installMethod: 'android-direct',
            };
        },
        dismiss: function (version) {
            var s = loadSettings();
            saveSettings(Object.assign({}, s, { update_dismissed_version: String(version || '') }));
            return Promise.resolve({ ok: true });
        },
        dismissLater: function (version) {
            var s = loadSettings();
            saveSettings(Object.assign({}, s, {
                update_dismissed_version: String(version || '') + '@' + new Date().toISOString(),
            }));
            return Promise.resolve({ ok: true });
        },
        shouldShow: function (version) {
            var s = loadSettings();
            var dismissed = s.update_dismissed_version || '';
            if (!dismissed) return Promise.resolve(true);
            if (dismissed === String(version)) return Promise.resolve(false);
            var at = dismissed.indexOf('@');
            if (at > 0) {
                var v = dismissed.slice(0, at);
                var ts = Date.parse(dismissed.slice(at + 1));
                if (v === String(version) && !Number.isNaN(ts) && Date.now() - ts < 24 * 60 * 60 * 1000) {
                    return Promise.resolve(false);
                }
            }
            return Promise.resolve(true);
        },
        /* Rukn 1.1.25: in-app update. visiblePlan says "no terminal" so the
         * update window offers the in-app download (progress bar) and then
         * "install now": download() fetches the release APK with the native
         * updater, openDownloaded() opens the system installer, which updates
         * Rukn in place and keeps its data. Without the native updater it
         * falls back to opening the website. */
        updateNow: function () {
            var browser = capPlugin('Browser');
            if (browser) return browser.open({ url: WEBSITE_URL }).then(function () { return { ok: true }; });
            return Promise.resolve({ ok: false });
        },
        download: async function (opts) {
            opts = opts || {};
            var up = capPlugin('RuknUpdater');
            if (!up) {
                var browser = capPlugin('Browser');
                if (browser) await browser.open({ url: opts.url || WEBSITE_URL });
                return { path: '' };
            }
            var handle = null;
            try {
                handle = await up.addListener('progress', function (p) {
                    var pct = p && p.total > 0 ? Math.round((p.loaded / p.total) * 100) : 0;
                    updateProgressListeners.forEach(function (fn) { try { fn({ percent: pct, received: p.loaded, total: p.total }); } catch (_) {} });
                });
                var r = await up.download({ url: opts.url });
                return { path: (r && r.path) || '' };
            } finally {
                try { if (handle && handle.remove) await handle.remove(); } catch (_) {}
            }
        },
        openDownloaded: async function () {
            var up = capPlugin('RuknUpdater');
            if (!up) return { ok: false };
            try {
                await up.install();
                return { ok: true };
            } catch (e) {
                var m = String((e && e.message) || e || '');
                if (/permission/.test(m)) throw new Error('permission');
                throw e;
            }
        },
        visiblePlan: function () { return Promise.resolve({ terminal: false, steps: [] }); },
        runVisible: function () { return notYet('التحديث التفاعلي'); },
        onAvailable: function (cb) {
            updateAvailableListeners.add(cb);
            return function () { updateAvailableListeners.delete(cb); };
        },
        onDownloadProgress: function (cb) {
            updateProgressListeners.add(cb);
            return function () { updateProgressListeners.delete(cb); };
        },
    };

    /* ------------------------------------------------------------------ */
    /* misc namespaces                                                     */
    /* ------------------------------------------------------------------ */

    function pickFileFromDevice(accept) {
        return new Promise(function (resolve, reject) {
            try {
                var input = document.createElement('input');
                input.type = 'file';
                input.accept = accept || '*/*';
                input.style.display = 'none';
                document.body.appendChild(input);
                input.onchange = function () {
                    var file = input.files && input.files[0];
                    if (input.parentNode) input.parentNode.removeChild(input);
                    if (!file) reject(new Error('لم يتم اختيار ملف'));
                    else resolve(file);
                };
                input.click();
                setTimeout(function () {
                    if (input.parentNode) { input.parentNode.removeChild(input); reject(new Error('تم إلغاء الاختيار')); }
                }, 120000);
            } catch (e) { reject(e); }
        });
    }
    async function savePickedFile(file, dir) {
        var fs = capPlugin('Filesystem');
        if (!fs) throw new Error('التخزين غير متاح على هذا الجهاز');
        var data = new Uint8Array(await file.arrayBuffer());
        var rel = dir + '/' + file.name;
        await fs.writeFile({ path: rel, data: base64FromBytes(data), directory: 'DATA', recursive: true });
        return { ok: true, path: rel, name: file.name, size: data.length, url: dataFileUrl(rel) };
    }

    var bookProgressListeners = new Set();
    function emitBookProgress(ev) {
        bookProgressListeners.forEach(function (fn) { try { fn(clone(ev)); } catch (_) {} });
    }
    var audioProgressListeners = new Set();
    function emitAudioProgress(ev) {
        audioProgressListeners.forEach(function (fn) { try { fn(clone(ev)); } catch (_) {} });
    }

    var ATHAN_BUNDLED = [
        'إسلام_صبحي.mp3', 'سيد_النقشبندي.mp3', 'عبد_الباسط.mp3',
        'عبدالمجيد_السريحي.mp3', 'ماهر_المعيقلي.mp3', 'ناصر_القطامي.mp3',
        'نصر_الدين_طوبار.mp3', 'ياسر_الدوسري.mp3',
    ];

    function genericSearchDatasets(q, maxPer) {
        var found = [];
        var names = ['quran', 'tafseerMouaser', 'tafseerJalalayn', 'seer', 'books', 'courses', 'radio'];
        var typeMap = { quran: 'quran', tafseerMouaser: 'tafseer', tafseerJalalayn: 'tafseer', seer: 'seer', books: 'book', courses: 'course', radio: 'radio' };
        var jobs = names.map(function (name) {
            return getDataset(name).then(function (data) {
                var hits = [];
                var seen = new Set();
                function walk(node, depth) {
                    if (hits.length >= maxPer || depth > 4) return;
                    if (Array.isArray(node)) {
                        for (var i = 0; i < node.length && hits.length < maxPer; i++) walk(node[i], depth + 1);
                        return;
                    }
                    if (node && typeof node === 'object') {
                        var title = node.title || node.name || '';
                        var summary = node.summary || node.description || node.author || '';
                        if (title && String(title).toLowerCase().indexOf(q) >= 0 && !seen.has(String(node.id || title))) {
                            seen.add(String(node.id || title));
                            hits.push({
                                id: node.id || (typeMap[name] + ':' + title),
                                type: typeMap[name],
                                title: String(title),
                                summary: String(summary || '').slice(0, 200),
                                author: node.author || '',
                            });
                        }
                        if (depth < 4) {
                            Object.keys(node).forEach(function (k) {
                                if (k === 'episodes' || k === 'items') return;
                                walk(node[k], depth + 1);
                            });
                        }
                    }
                }
                walk(data, 0);
                return hits;
            }).catch(function () { return []; });
        });
        return Promise.all(jobs).then(function (groups) {
            groups.forEach(function (g) { found.push.apply(found, g); });
            return found;
        });
    }

    /* ------------------------------------------------------------------ */
    /* rukn:// URL resolver (used by the shim + books/drive)           */
    /* ------------------------------------------------------------------ */

    var BUNDLED_ATHAN = ['عبدالمجيد_السريحي.mp3', 'ناصر_القطامي.mp3', 'ياسر_الدوسري.mp3'];
    var ATHAN_ASCII = {
        'إسلام_صبحي.mp3': 'eslam-sobhi', 'سيد_النقشبندي.mp3': 'naqshabandi', 'عبد_الباسط.mp3': 'abdulbasit',
        'ماهر_المعيقلي.mp3': 'maher-muaiqly', 'نصر_الدين_طوبار.mp3': 'tobar',
    };
    function athanUrl(file) {
        var f = decodeURIComponent(file);
        if (BUNDLED_ATHAN.indexOf(f) >= 0) return './audio/athan/' + file;
        return PACK_BASE + 'athan-' + (ATHAN_ASCII[f] || 'x') + '.mp3';
    }
    function resolveRuknUrl(url) {
        if (typeof url !== 'string' || url.indexOf('rukn://') !== 0) return url;
        var rest = url.slice('rukn://'.length);
        var slash = rest.indexOf('/');
        var host = slash >= 0 ? rest.slice(0, slash) : rest;
        var tail = slash >= 0 ? rest.slice(slash + 1) : '';
        if (host === 'books') {
            if (tail.indexOf('downloads/') === 0) return dataFileUrl(tail);
            return dataFileUrl('books/' + tail);
        }
        if (host === 'courses-covers') return './courses-covers/' + tail;
        if (host === 'courses') return './courses-avatars/' + tail;
        if (host === 'courses-dl') return dataFileUrl('courses-dl/' + tail);
        if (host === 'assets') {
            if (tail.indexOf('الأذان/') === 0) return athanUrl(tail.slice('الأذان/'.length));
            if (tail.indexOf('audio/') === 0) return './audio/' + tail.slice(6);
            return './' + tail;
        }
        if (host === 'athan') return dataFileUrl('athan/' + tail);
        if (host === 'audio') return './audio/' + tail;
        if (host === 'mushaf-headers') return './images/surah-headers/' + tail;
        return './' + rest;
    }
    window.__ruknMobileResolve = resolveRuknUrl;
    window.__ruknMobileWhenDataDir = resolveDataDir;

    /* ------------------------------------------------------------------ */
    /* backup folder — save everything to a user-picked folder, restore    */
    /* after a reinstall. Format "rukn-backup" v1 (shared with desktop):   */
    /*   { format, version, appVersion, platform, savedAt,                 */
    /*     sections: { <logical name>: <parsed value> },                   */
    /*     local:    { <raw phone-only key>: <raw string> } }              */
    /* Never stored: the Google session, tokens, passwords, download jobs. */
    /* ------------------------------------------------------------------ */

    var BACKUP_FORMAT = 'rukn-backup';
    var BACKUP_VERSION = 1;
    var BACKUP_FILE = 'rukn-backup.json';
    var BACKUP_PREF = 'rukn:mobile:backup:prefs';
    var BACKUP_UNDO = 'rukn:mobile:backup:undo';
    var BACKUP_FILE_DIRS = ['books', 'audio', 'athan', 'courses-dl'];
    var BACKUP_SECTIONS = {
        settings: 'settings',
        khatmah: 'rukn:mobile:khatmah:plan',
        bookmarks: 'rukn:mobile:bookmarks',
        readerState: 'rukn:mobile:readerState',
        searchHistory: 'rukn:mobile:search:history',
        quizScores: 'rukn:mobile:quiz:scores',
        coursesUser: 'rukn:mobile:courses:user',
        coursesProgress: 'rukn:mobile:courses:progress',
        coursesAudioState: 'rukn:mobile:courses:audioState',
        customContent: 'rukn:mobile:customContent',
        hidden: 'rukn:mobile:hidden',
        wirdReminder: 'rukn:mobile:wird:reminder',
        athanCustom: 'rukn:mobile:athan:custom',
        booksCustom: 'rukn:mobile:books:custom',
        booksDownloads: 'rukn:mobile:books:downloads',
        audioLocal: 'rukn:mobile:audio:local',
    };
    var BACKUP_SECRET_RE = /token|secret|session|password|passwd|supabase|api[_-]?key|^sb-/i;
    var backupReady = false;
    var backupSuspended = false;
    var backupTimer = null;

    function backupSectionKeys() {
        return Object.keys(BACKUP_SECTIONS).map(function (n) { return BACKUP_SECTIONS[n]; });
    }
    function backupKeyAllowed(k) {
        if (!k || typeof k !== 'string') return false;
        if (k.indexOf('rukn:mobile:backup:') === 0) return false;
        if (/^rukn:mobile:(auth:|notif:ids|dl:jobs)/.test(k)) return false;
        if (BACKUP_SECRET_RE.test(k)) return false;
        return k === 'settings' || k.indexOf('rukn:mobile:') === 0 || k.indexOf('rukn-') === 0;
    }
    function stripSecrets(v) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
        var out = {};
        Object.keys(v).forEach(function (k) { if (!BACKUP_SECRET_RE.test(k)) out[k] = v[k]; });
        return out;
    }
    function backupSnapshot() {
        var sections = {};
        var sectionKeys = backupSectionKeys();
        Object.keys(BACKUP_SECTIONS).forEach(function (name) {
            var raw = null;
            try { raw = localStorage.getItem(BACKUP_SECTIONS[name]); } catch (_) {}
            if (raw == null) return;
            var v;
            try { v = JSON.parse(raw); } catch (_) { return; }
            sections[name] = name === 'settings' ? stripSecrets(v) : v;
        });
        var local = {};
        try {
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (!backupKeyAllowed(k) || sectionKeys.indexOf(k) >= 0) continue;
                local[k] = localStorage.getItem(k);
            }
        } catch (_) {}
        return {
            format: BACKUP_FORMAT, version: BACKUP_VERSION, appVersion: APP_VERSION, platform: 'android',
            savedAt: new Date().toISOString(), sections: sections, local: local, fileDirs: BACKUP_FILE_DIRS.slice(),
        };
    }
    function backupError(code, message) {
        var e = new Error(message || code);
        e.code = code;
        return e;
    }
    function backupParse(text) {
        var snap;
        try { snap = JSON.parse(text); } catch (_) { throw backupError('invalid', 'ملف النسخة الاحتياطية تالف'); }
        if (!snap || snap.format !== BACKUP_FORMAT || typeof snap.version !== 'number'
            || !snap.sections || typeof snap.sections !== 'object') {
            throw backupError('invalid', 'هذا الملف ليس نسخة احتياطية من رُكن');
        }
        if (snap.version > BACKUP_VERSION) {
            throw backupError('newer', 'النسخة الاحتياطية من إصدار أحدث من التطبيق، حدّث التطبيق أولاً');
        }
        return snap;
    }
    function backupDescribe(snap) {
        var names = Object.keys(snap.sections || {}).filter(function (n) { return BACKUP_SECTIONS[n]; });
        return {
            version: snap.version, appVersion: snap.appVersion || '', platform: snap.platform || '',
            savedAt: snap.savedAt || '', sections: names,
            sameDevice: snap.platform === 'android',
        };
    }
    function backupApply(snap) {
        // Keep the data being replaced so a bad restore can be undone by hand.
        try {
            var prev = JSON.stringify(backupSnapshot());
            if (prev.length < 2000000) localStorage.setItem(BACKUP_UNDO, prev);
        } catch (_) {}
        backupSuspended = true;
        try {
            var applied = [];
            Object.keys(snap.sections || {}).forEach(function (name) {
                var key = BACKUP_SECTIONS[name];
                if (!key || !backupKeyAllowed(key)) return;
                var value = snap.sections[name];
                if (name === 'settings' && value && typeof value === 'object') {
                    value = Object.assign({}, lsGet('settings', {}) || {}, stripSecrets(value));
                }
                lsSet(key, value);
                applied.push(name);
            });
            if (snap.platform === 'android' && snap.local && typeof snap.local === 'object') {
                Object.keys(snap.local).forEach(function (k) {
                    if (!backupKeyAllowed(k) || backupSectionKeys().indexOf(k) >= 0) return;
                    if (typeof snap.local[k] === 'string') { try { localStorage.setItem(k, snap.local[k]); } catch (_) {} }
                });
            }
            return applied;
        } finally { backupSuspended = false; }
    }
    function backupPrefs() { return lsGet(BACKUP_PREF, null) || {}; }
    function backupSavePrefs(p) { lsSet(BACKUP_PREF, p); }
    function backupPlugin() {
        var p = capPlugin('RuknBackup');
        if (!p) throw backupError('unsupported', 'النسخ الاحتياطي غير متاح على هذا الجهاز');
        return p;
    }
    async function backupFolderReady() {
        var prefs = backupPrefs();
        if (!prefs.uri) throw backupError('no-folder', 'اختر مجلد الحفظ أولاً');
        var access = await backupPlugin().hasAccess({ uri: prefs.uri });
        if (!access || !access.ok) throw backupError('no-access', 'لم يعد التطبيق قادراً على الوصول إلى المجلد، اختره من جديد');
        return prefs;
    }
    async function backupState() {
        var prefs = backupPrefs();
        var accessOk = false;
        if (prefs.uri) {
            try { var a = await backupPlugin().hasAccess({ uri: prefs.uri }); accessOk = !!(a && a.ok); } catch (_) {}
        }
        return {
            supported: !!capPlugin('RuknBackup'), hasFolder: !!prefs.uri, folderName: prefs.name || '',
            accessOk: accessOk, auto: prefs.auto !== false, lastSavedAt: prefs.lastSavedAt || '',
            lastError: prefs.lastError || '', version: BACKUP_VERSION,
        };
    }
    function backupAfterWrite(key) {
        try { if (typeof gdAfterWrite === 'function') gdAfterWrite(key); } catch (_) {}
        if (!backupReady || backupSuspended || !backupKeyAllowed(key)) return;
        var prefs = backupPrefs();
        if (!prefs.uri || prefs.auto === false) return;
        if (backupTimer) clearTimeout(backupTimer);
        backupTimer = setTimeout(function () { backupAutoSave(); }, 20000);
        unrefTimer(backupTimer);
    }
    async function backupAutoSave() {
        backupTimer = null;
        try {
            var prefs = await backupFolderReady();
            await backupPlugin().saveText({ uri: prefs.uri, name: BACKUP_FILE, text: JSON.stringify(backupSnapshot()) });
            prefs = backupPrefs();
            prefs.lastSavedAt = new Date().toISOString();
            prefs.lastError = '';
            backupSavePrefs(prefs);
        } catch (e) {
            var p = backupPrefs();
            p.lastError = (e && e.code) || 'failed';
            backupSavePrefs(p);
        }
    }
    var backupApi = {
        supported: true,
        formatVersion: BACKUP_VERSION,
        getState: backupState,
        pickFolder: async function () {
            var r;
            try { r = await backupPlugin().pickFolder(); }
            catch (e) { throw backupError(String(e && e.message || '') === 'cancelled' ? 'cancelled' : 'failed', 'تعذّر اختيار المجلد'); }
            var prefs = backupPrefs();
            prefs.uri = r.uri;
            prefs.name = r.name || '';
            if (prefs.auto == null) prefs.auto = true;
            prefs.lastError = '';
            backupSavePrefs(prefs);
            return backupState();
        },
        setAuto: async function (on) {
            var prefs = backupPrefs();
            prefs.auto = !!on;
            backupSavePrefs(prefs);
            return backupState();
        },
        forgetFolder: async function () {
            backupSavePrefs({ auto: true });
            return backupState();
        },
        backupNow: async function () {
            var prefs = await backupFolderReady();
            var plugin = backupPlugin();
            await plugin.saveText({ uri: prefs.uri, name: BACKUP_FILE, text: JSON.stringify(backupSnapshot()) });
            var files = await plugin.syncFiles({ uri: prefs.uri, direction: 'toFolder', dirs: BACKUP_FILE_DIRS });
            prefs = backupPrefs();
            prefs.lastSavedAt = new Date().toISOString();
            prefs.lastError = '';
            backupSavePrefs(prefs);
            return { ok: true, files: { copied: (files && files.copied) || 0, skipped: (files && files.skipped) || 0 } };
        },
        inspect: async function () {
            var prefs = await backupFolderReady();
            var r = await backupPlugin().readText({ uri: prefs.uri, name: BACKUP_FILE });
            if (!r || !r.found) throw backupError('not-found', 'لا توجد نسخة احتياطية من رُكن في هذا المجلد');
            return backupDescribe(backupParse(r.text));
        },
        restore: async function () {
            var prefs = await backupFolderReady();
            var plugin = backupPlugin();
            var r = await plugin.readText({ uri: prefs.uri, name: BACKUP_FILE });
            if (!r || !r.found) throw backupError('not-found', 'لا توجد نسخة احتياطية من رُكن في هذا المجلد');
            var snap = backupParse(r.text);
            var applied = backupApply(snap);
            var files = { copied: 0, skipped: 0 };
            if (snap.platform === 'android') {
                try {
                    files = await plugin.syncFiles({ uri: prefs.uri, direction: 'fromFolder', dirs: BACKUP_FILE_DIRS });
                } catch (e) { files = { copied: 0, skipped: 0, error: String(e && e.message || e) }; }
            }
            return { ok: true, sections: applied, files: files };
        },
    };

    /* ------------------------------------------------------------------ */
    /* Rukn 1.1.25: Google Drive backup (opt-in, default off).             */
    /* OAuth 2.0 device flow (a "TVs and Limited Input" client the user    */
    /* creates in Google Cloud); scope drive.file, so the app only ever    */
    /* sees the one file it creates. Everything is stored under the        */
    /* rukn:mobile:backup: prefix, which backups never include.            */
    /* ------------------------------------------------------------------ */
    var GD_KEY = 'rukn:mobile:backup:gdrive';
    var GD_SCOPE = 'https://www.googleapis.com/auth/drive.file';
    var GD_FILE = 'rukn-backup.json';
    var gdPoll = null;
    var gdBackupTimer = null;
    function gdState() { return lsGet(GD_KEY, null) || {}; }
    function gdSave(p) { lsSet(GD_KEY, p); }
    function gdErr(code, message) { var e = new Error(message); e.code = code; return e; }
    function gdForm(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); }).join('&'); }
    async function gdPost(url, params) {
        var http = capPlugin('CapacitorHttp');
        if (http && http.request) {
            var r = await http.request({ url: url, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: gdForm(params) });
            var d = r && r.data;
            if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = {}; } }
            return { status: r.status, json: d || {} };
        }
        var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: gdForm(params) });
        var j = {}; try { j = await res.json(); } catch (_) {}
        return { status: res.status, json: j };
    }
    function gdPublic(st) {
        var pending = !!(st.device && st.device.expiresAt > Date.now());
        return {
            supported: true, hasClient: !!(st.clientId && st.clientSecret), connected: !!st.refreshToken,
            enabled: st.enabled === true, pending: pending,
            userCode: pending ? st.device.userCode : '', verificationUrl: pending ? st.device.url : '',
            lastSavedAt: st.lastSavedAt || '', lastError: st.lastError || '',
        };
    }
    async function gdAccessToken() {
        var st = gdState();
        if (!st.refreshToken) throw gdErr('not-connected', 'اربط حساب Google Drive أولاً');
        if (st.accessToken && st.accessExp > Date.now() + 60000) return st.accessToken;
        var r = await gdPost('https://oauth2.googleapis.com/token', {
            client_id: st.clientId, client_secret: st.clientSecret, refresh_token: st.refreshToken, grant_type: 'refresh_token',
        });
        if (!r.json.access_token) throw gdErr('auth', 'انتهى ربط Drive، اربطه من جديد');
        st = gdState();
        st.accessToken = r.json.access_token;
        st.accessExp = Date.now() + (Number(r.json.expires_in) || 3000) * 1000;
        gdSave(st);
        return st.accessToken;
    }
    async function gdFindFile(token) {
        var q = encodeURIComponent("name='" + GD_FILE + "' and trashed=false");
        var res = await fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,modifiedTime)&spaces=drive', { headers: { Authorization: 'Bearer ' + token } });
        if (!res.ok) throw gdErr('drive', 'تعذّر الوصول إلى Drive');
        var j = await res.json();
        return (j.files && j.files[0]) || null;
    }
    async function gdBackupNow() {
        var token = await gdAccessToken();
        var body = JSON.stringify(backupSnapshot());
        var file = await gdFindFile(token);
        var res;
        if (file) {
            res = await fetch('https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(file.id) + '?uploadType=media', {
                method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body,
            });
        } else {
            var boundary = 'rukn' + Date.now();
            var multipart = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
                JSON.stringify({ name: GD_FILE, mimeType: 'application/json' }) +
                '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + body + '\r\n--' + boundary + '--';
            res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
                method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart,
            });
        }
        if (!res.ok) throw gdErr('drive', 'تعذّر رفع النسخة إلى Drive');
        var st = gdState(); st.lastSavedAt = new Date().toISOString(); st.lastError = ''; gdSave(st);
        return { ok: true };
    }
    async function gdRestoreNow() {
        var token = await gdAccessToken();
        var file = await gdFindFile(token);
        if (!file) throw gdErr('not-found', 'لا توجد نسخة احتياطية من رُكن في Drive');
        var res = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(file.id) + '?alt=media', { headers: { Authorization: 'Bearer ' + token } });
        if (!res.ok) throw gdErr('drive', 'تعذّر تنزيل النسخة من Drive');
        var snap = backupParse(await res.text());
        return { ok: true, sections: backupApply(snap) };
    }
    function gdAfterWrite(key) {
        var st = gdState();
        if (!backupReady || backupSuspended || st.enabled !== true || !st.refreshToken || !backupKeyAllowed(key)) return;
        if (gdBackupTimer) clearTimeout(gdBackupTimer);
        gdBackupTimer = setTimeout(function () {
            gdBackupTimer = null;
            gdBackupNow().catch(function (e) { var s2 = gdState(); s2.lastError = (e && e.code) || 'failed'; gdSave(s2); });
        }, 60000);
        unrefTimer(gdBackupTimer);
    }
    async function gdPollLoop(device, st0) {
        var interval = Math.max(5, Number(device.interval) || 5) * 1000;
        while (gdState().device && gdState().device.deviceCode === device.device_code && Date.now() < gdState().device.expiresAt) {
            await new Promise(function (r) { setTimeout(r, interval); });
            var st = gdState();
            if (!st.device || st.device.deviceCode !== device.device_code) return;
            var r = await gdPost('https://oauth2.googleapis.com/token', {
                client_id: st.clientId, client_secret: st.clientSecret, device_code: device.device_code,
                grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            });
            if (r.json.refresh_token) {
                st = gdState(); st.refreshToken = r.json.refresh_token; st.accessToken = r.json.access_token || '';
                st.accessExp = Date.now() + (Number(r.json.expires_in) || 3000) * 1000; st.device = null; st.lastError = '';
                gdSave(st); return;
            }
            var code = r.json.error;
            if (code === 'authorization_pending') continue;
            if (code === 'slow_down') { interval += 5000; continue; }
            st = gdState(); st.device = null; st.lastError = code === 'access_denied' ? 'denied' : 'auth'; gdSave(st); return;
        }
        var st3 = gdState(); if (st3.device) { st3.device = null; st3.lastError = 'expired'; gdSave(st3); }
    }
    backupApi.drive = {
        getState: async function () { return gdPublic(gdState()); },
        saveClient: async function (clientId, clientSecret) {
            var st = gdState(); var id = String(clientId || '').trim(); var sec = String(clientSecret || '').trim();
            if (id !== st.clientId || sec !== st.clientSecret) { st.refreshToken = ''; st.accessToken = ''; st.enabled = false; }
            st.clientId = id; st.clientSecret = sec; gdSave(st);
            return gdPublic(st);
        },
        connect: async function () {
            var st = gdState();
            if (!st.clientId || !st.clientSecret) throw gdErr('no-client', 'أدخل معرّف العميل وسرّه أولاً');
            var r = await gdPost('https://oauth2.googleapis.com/device/code', { client_id: st.clientId, scope: GD_SCOPE });
            if (!r.json.device_code) throw gdErr('auth', 'رفضت Google معرّف العميل. تأكد أنه من نوع التلفاز والأجهزة المحدودة');
            st = gdState();
            st.device = { deviceCode: r.json.device_code, userCode: r.json.user_code, url: r.json.verification_url || 'https://www.google.com/device',
                expiresAt: Date.now() + (Number(r.json.expires_in) || 1800) * 1000 };
            st.lastError = ''; gdSave(st);
            gdPoll = gdPollLoop(r.json, st).catch(function () {});
            return gdPublic(st);
        },
        disconnect: async function () {
            var st = gdState(); st.refreshToken = ''; st.accessToken = ''; st.device = null; st.enabled = false; gdSave(st);
            return gdPublic(st);
        },
        setEnabled: async function (on) {
            var st = gdState(); st.enabled = on === true && !!st.refreshToken; gdSave(st); return gdPublic(st);
        },
        backupNow: gdBackupNow,
        restore: gdRestoreNow,
    };

    backupReady = true;

    /* ------------------------------------------------------------------ */
    /* window.rukn — the full desktop API surface                      */
    /* ------------------------------------------------------------------ */

    var ruknApi = {
        backup: backupApi,
        app: {
            version: function () { return Promise.resolve(APP_VERSION); },
            path: function () { return Promise.resolve(''); },
        },
        version: function () { return Promise.resolve(APP_VERSION); },
        network: function () {
            return Promise.resolve({ online: typeof navigator !== 'undefined' ? navigator.onLine : true });
        },
        data: function (name) { return getDataset(name); },
        calendar: function () { return Promise.resolve(calendarApi()); },
        prayer: function () { return Promise.resolve(prayerTimes(loadSettings())); },
        qibla: function () { return Promise.resolve(qiblaBearing(loadSettings())); },
        settings: settingsApi,
        search: async function (q, opts) {
            opts = opts || {};
            var query = String(q || '').trim();
            if (!query) return { results: [], total: 0 };
            var lower = query.toLowerCase();
            // Record history (best-effort).
            try {
                var hist = lsGet('rukn:mobile:search:history', []);
                hist = [query].concat(hist.filter(function (h) { return h !== query; })).slice(0, 20);
                lsSet('rukn:mobile:search:history', hist);
            } catch (_) {}
            var lib = await librarySearch(lower, opts.types);
            var extra = await genericSearchDatasets(lower, 10);
            var results = lib.results.concat(extra).slice(0, 100);
            return { results: results, total: results.length };
        },
        searchHistory: function () {
            return Promise.resolve(lsGet('rukn:mobile:search:history', []));
        },
        clearSearchHistory: function () {
            lsRemove('rukn:mobile:search:history');
            return Promise.resolve({ ok: true });
        },
        library: {
            status: async function () {
                var meta = await loadLibraryMeta();
                return { ok: true, loaded: true, totalItems: meta.totalItems || 0, byType: meta.byType || {} };
            },
            item: async function (id) {
                var sid = String(id || '');
                var type = null;
                if (sid.indexOf('binbaz-') === 0) type = 'fatwa';
                else if (sid.indexOf('hist-') === 0) type = 'history';
                else if (sid.indexOf('khut-') === 0) type = 'khutbahs';
                else if (sid.indexOf('quiz-') === 0) type = 'quiz';
                if (type) return libraryItem(type, sid);
                // Fallback: scan every index for the id.
                for (var i = 0; i < LIB_TYPES.length; i++) {
                    var index = await loadLibraryIndex(LIB_TYPES[i]);
                    var found = summariesOf(index).some(function (s) { return String(s.id) === sid; });
                    if (found) return libraryItem(LIB_TYPES[i], sid);
                }
                return null;
            },
            list: async function (opts) {
                opts = opts || {};
                var type = opts.type || 'fatwa';
                var page = parseInt(opts.page || '1', 10) || 1;
                var perPage = parseInt(opts.perPage || opts.limit || '20', 10) || 20;
                var res = await libraryList(type, {
                    query: opts.q || opts.query || '',
                    category: opts.category, author: opts.author,
                    sort: opts.sort || 'newest',
                    offset: (page - 1) * perPage, limit: perPage,
                });
                return {
                    items: res.items, total: res.total, page: page, perPage: perPage,
                    totalPages: Math.max(1, Math.ceil(res.total / perPage)),
                    offset: res.offset, limit: res.limit,
                };
            },
            all: function (type) { return libraryAll(type || 'quiz'); },
            categories: function (type) { return libraryCategories(type || 'fatwa'); },
            authors: function (type) { return libraryAuthors(type || 'fatwa'); },
            related: async function (id) {
                var sid = String(id || '');
                var type = sid.indexOf('binbaz-') === 0 ? 'fatwa'
                    : sid.indexOf('hist-') === 0 ? 'history'
                    : sid.indexOf('khut-') === 0 ? 'khutbahs' : 'quiz';
                return libraryRelated(type, sid);
            },
        },
        quiz: {
            topics: async function () {
                var cats = await libraryCategories('quiz');
                return cats.filter(function (c) { return c.count >= 5; })
                    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });
            },
            questions: async function (opts) {
                opts = opts || {};
                var count = parseInt(opts.count || '10', 10) || 10;
                var res = await libraryList('quiz', {
                    category: opts.topic || opts.category, limit: 200, offset: 0,
                });
                var pool = res.items.slice();
                // Shuffle (Fisher–Yates).
                for (var i = pool.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
                }
                var picked = pool.slice(0, count);
                var out = [];
                for (var k = 0; k < picked.length; k++) {
                    var full = await libraryItem('quiz', picked[k].id);
                    if (!full || !full.quiz || !Array.isArray(full.quiz.answers)) continue;
                    out.push({
                        id: full.id,
                        question: full.title,
                        answers: full.quiz.answers,
                        explanation: (full.refs && full.refs[0] && full.refs[0].url) || '',
                        level: full.quiz.level || '',
                    });
                }
                return out;
            },
            save: function (opts) {
                var scores = lsGet('rukn:mobile:quiz:scores', []);
                scores.push(Object.assign({ at: Date.now() }, opts || {}));
                lsSet('rukn:mobile:quiz:scores', scores.slice(-200));
                return Promise.resolve({ ok: true });
            },
        },
        bookmarks: {
            toggle: function (id) {
                var list = lsGet('rukn:mobile:bookmarks', []);
                var idx = list.indexOf(String(id));
                var bookmarked;
                if (idx >= 0) { list.splice(idx, 1); bookmarked = false; }
                else { list.push(String(id)); bookmarked = true; }
                lsSet('rukn:mobile:bookmarks', list);
                return Promise.resolve({ ok: true, bookmarked: bookmarked });
            },
            get: function () { return Promise.resolve(lsGet('rukn:mobile:bookmarks', [])); },
            list: function () { return Promise.resolve(lsGet('rukn:mobile:bookmarks', [])); },
        },
        hidden: {
            get: function () { return Promise.resolve(lsGet('rukn:mobile:hidden', {})); },
            hide: function (scope, key) {
                var map = lsGet('rukn:mobile:hidden', {});
                var arr = map[scope] || [];
                if (arr.indexOf(key) < 0) arr.push(key);
                map[scope] = arr;
                lsSet('rukn:mobile:hidden', map);
                return Promise.resolve({ ok: true });
            },
            unhide: function (scope, key) {
                var map = lsGet('rukn:mobile:hidden', {});
                map[scope] = (map[scope] || []).filter(function (k) { return k !== key; });
                lsSet('rukn:mobile:hidden', map);
                return Promise.resolve({ ok: true });
            },
        },
        customContent: {
            list: function () { return Promise.resolve(lsGet('rukn:mobile:customContent', [])); },
            add: function (item) {
                var list = lsGet('rukn:mobile:customContent', []);
                var rec = Object.assign({ id: 'custom_' + Date.now() + '_' + randomHex(4) }, item || {});
                list.push(rec);
                lsSet('rukn:mobile:customContent', list);
                return Promise.resolve(rec);
            },
            update: function (id, patch) {
                var list = lsGet('rukn:mobile:customContent', []);
                var rec = list.find(function (x) { return String(x.id) === String(id); });
                if (rec) Object.assign(rec, patch || {});
                lsSet('rukn:mobile:customContent', list);
                return Promise.resolve(rec || null);
            },
            remove: function (id) {
                var list = lsGet('rukn:mobile:customContent', []).filter(function (x) { return String(x.id) !== String(id); });
                lsSet('rukn:mobile:customContent', list);
                return Promise.resolve({ ok: true });
            },
        },
        readerState: {
            get: function (docId) {
                var map = lsGet('rukn:mobile:readerState', {});
                return Promise.resolve(map[String(docId)] || null);
            },
            setPage: function (docId, page) {
                var map = lsGet('rukn:mobile:readerState', {});
                var rec = map[String(docId)] || {};
                rec.page = page;
                map[String(docId)] = rec;
                lsSet('rukn:mobile:readerState', map);
                return Promise.resolve({ ok: true });
            },
            setBookmark: function (docId, page) {
                var map = lsGet('rukn:mobile:readerState', {});
                var rec = map[String(docId)] || {};
                rec.bookmark = page;
                map[String(docId)] = rec;
                lsSet('rukn:mobile:readerState', map);
                return Promise.resolve({ ok: true });
            },
            addHighlight: function (docId, highlight) {
                var map = lsGet('rukn:mobile:readerState', {});
                var rec = map[String(docId)] || {};
                rec.highlights = rec.highlights || [];
                rec.highlights.push(highlight);
                map[String(docId)] = rec;
                lsSet('rukn:mobile:readerState', map);
                return Promise.resolve({ ok: true });
            },
            removeHighlight: function (docId, highlightId) {
                var map = lsGet('rukn:mobile:readerState', {});
                var rec = map[String(docId)] || {};
                rec.highlights = (rec.highlights || []).filter(function (h) { return h.id !== highlightId; });
                map[String(docId)] = rec;
                lsSet('rukn:mobile:readerState', map);
                return Promise.resolve({ ok: true });
            },
        },
        audio: audioApi,
        books: Object.assign({}, booksApi, {
            pickPdf: async function () {
                var file = await pickFileFromDevice('application/pdf');
                return savePickedFile(file, 'books/custom');
            },
            pickCover: async function () {
                var file = await pickFileFromDevice('image/*');
                return savePickedFile(file, 'books/covers');
            },
            add: function (input) {
                var list = lsGet('rukn:mobile:books:custom', []);
                var rec = Object.assign({ id: 'custom_' + Date.now() + '_' + randomHex(4) }, input || {});
                list.push(rec);
                lsSet('rukn:mobile:books:custom', list);
                return Promise.resolve(rec);
            },
            downloadMany: async function (bookList) {
                var done = 0, failed = 0;
                for (var i = 0; i < (bookList || []).length; i++) {
                    try { await booksApi.download(bookList[i]); done++; }
                    catch (_) { failed++; }
                }
                return { ok: true, done: done, failed: failed };
            },
            onDownloadProgress: function (cb) {
                bookProgressListeners.add(cb);
                return function () { bookProgressListeners.delete(cb); };
            },
        }),
        drive: driveApi,
        auth: authApi,
        background: backgroundApi,
        khatmah: {
            mirror: function (plan) {
                lsSet('rukn:mobile:khatmah:plan', plan || null);
                scheduleBackground();
                return Promise.resolve({ ok: true });
            },
        },
        wird: {
            reportReminder: function (state) {
                lsSet('rukn:mobile:wird:reminder', state || {});
                scheduleBackground();
                return Promise.resolve({ ok: true });
            },
            getReminder: function () {
                return Promise.resolve(lsGet('rukn:mobile:wird:reminder', {}));
            },
        },
        courses: {
            ytdlpStatus: function () {
                return Promise.resolve({ available: false, version: null, platform: 'android' });
            },
            stream: function () { return notYet('بث الحلقة'); },
            verifyPlaylist: function () {
                return Promise.resolve({ ok: false, error: 'التحقق من قوائم التشغيل غير متاح على الهاتف' });
            },
            state: function () {
                return Promise.resolve(lsGet('rukn:mobile:courses:user', { persons: [] }));
            },
            download: function (opts) {
                var job = dlEnqueue(opts || {});
                return Promise.resolve({ ok: true, job: dlJobView(job) });
            },
            downloadMany: function (opts) {
                var jobs = (opts && opts.jobs) || [];
                var enqueued = jobs.map(function (j) { return dlJobView(dlEnqueue(j)); });
                return Promise.resolve({ ok: true, jobs: enqueued });
            },
            userGet: function () {
                return Promise.resolve(lsGet('rukn:mobile:courses:user', { persons: [] }));
            },
            userAddPerson: function (opts) {
                var store = lsGet('rukn:mobile:courses:user', { persons: [] });
                store.persons = store.persons || [];
                var person = Object.assign({ id: 'person_' + Date.now(), courses: [] }, opts || {});
                store.persons.push(person);
                lsSet('rukn:mobile:courses:user', store);
                return Promise.resolve(person);
            },
            userAddCourse: function (opts) {
                var store = lsGet('rukn:mobile:courses:user', { persons: [] });
                var person = (store.persons || []).find(function (p) { return String(p.id) === String(opts.personId); });
                if (!person) return Promise.reject(new Error('الشخص غير موجود'));
                person.courses = person.courses || [];
                var course = Object.assign({ id: 'course_' + Date.now(), episodes: [] }, opts.course || {});
                person.courses.push(course);
                lsSet('rukn:mobile:courses:user', store);
                return Promise.resolve(course);
            },
            progressGet: function () {
                return Promise.resolve(lsGet('rukn:mobile:courses:progress', {}));
            },
            progressSet: function (key, watched) {
                var map = lsGet('rukn:mobile:courses:progress', {});
                map[String(key)] = !!watched;
                lsSet('rukn:mobile:courses:progress', map);
                return Promise.resolve({ ok: true });
            },
            audioState: function (state) {
                lsSet('rukn:mobile:courses:audioState', state || {});
                return Promise.resolve({ ok: true });
            },
            onAudioControl: function (cb) {
                var listeners = rukn.courses._audioControlListeners ||
                    (rukn.courses._audioControlListeners = new Set());
                listeners.add(cb);
                return function () { listeners.delete(cb); };
            },
            onDownloadProgress: function (cb) {
                dlListeners.add(cb);
                return function () { dlListeners.delete(cb); };
            },
            downloadsSnapshot: function () { return Promise.resolve(dlSnapshot()); },
            downloadsEnqueue: function (opts) {
                var job = dlEnqueue(opts || {});
                return Promise.resolve(dlJobView(job));
            },
            downloadsPause: function (id) { return coursesDownloadsApi.pause(id); },
            downloadsResume: function (id) { return coursesDownloadsApi.resume(id); },
            downloadsCancel: function (id) { return coursesDownloadsApi.cancel(id); },
            downloadsRetry: function (id) { return coursesDownloadsApi.retry(id); },
            downloadsClearFinished: function () { return coursesDownloadsApi.clearFinished(); },
            onDownloadsUpdate: function (cb) { return coursesDownloadsApi.onUpdate(cb); },
            diagnosticsRun: function () {
                return Promise.resolve({
                    ok: true, platform: 'android',
                    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
                    ytdlpAvailable: false,
                    checks: [
                        { name: 'network', ok: typeof navigator !== 'undefined' ? navigator.onLine : true },
                        { name: 'ytdlp', ok: false, note: 'yt-dlp غير متاح على الهاتف — البث يعمل بدون تنزيل' },
                    ],
                });
            },
            ytdlpUpdateCheck: function () { return notYet('تحديث yt-dlp'); },
            ytdlpUpdate: function () { return notYet('تحديث yt-dlp'); },
        },
        athan: {
            list: function () {
                var custom = lsGet('rukn:mobile:athan:custom', []);
                var bundled = ATHAN_BUNDLED.map(function (file) {
                    return { id: file, name: file.replace(/\.mp3$/i, ''), file: file, bundled: true };
                });
                return Promise.resolve(bundled.concat(custom));
            },
            import: async function () {
                var file = await pickFileFromDevice('audio/*');
                var saved = await savePickedFile(file, 'athan');
                var custom = lsGet('rukn:mobile:athan:custom', []);
                var rec = { id: saved.name, name: saved.name.replace(/\.mp3$/i, ''), file: saved.name, bundled: false };
                custom.push(rec);
                lsSet('rukn:mobile:athan:custom', custom);
                return { ok: true, file: saved.name, name: rec.name };
            },
            remove: async function (id) {
                var custom = lsGet('rukn:mobile:athan:custom', []);
                var found = custom.find(function (c) { return c.id === id || c.file === id; });
                if (!found) return { ok: false, error: 'الصوت المدمج لا يمكن حذفه' };
                lsSet('rukn:mobile:athan:custom', custom.filter(function (c) { return c !== found; }));
                var fs = capPlugin('Filesystem');
                if (fs) {
                    try { await fs.deleteFile({ path: 'athan/' + found.file, directory: 'DATA' }); } catch (_) {}
                }
                return { ok: true };
            },
        },
        updates: updatesApi,
        notify: {
            on: function (cb) {
                notifyListeners.add(cb);
                return function () { notifyListeners.delete(cb); };
            },
            test: function () { return backgroundApi.test(); },
        },
        popup: {
            test: function () { return backgroundApi.test(); },
        },
        navigate: {
            on: function () { return noopUnsub; },
        },
        win: {
            minimize: function () { return Promise.resolve({ ok: true }); },
            toggleMaximize: function () { return Promise.resolve({ ok: true }); },
            close: function () {
                var app = capPlugin('App');
                if (app && app.exitApp) { try { app.exitApp(); } catch (_) {} }
                return Promise.resolve({ ok: true });
            },
            theme: function (dark) {
                var s = loadSettings();
                saveSettings(Object.assign({}, s, { dark_mode: !!dark }));
                return Promise.resolve({ ok: true });
            },
            setFullscreen: function (on) {
                try {
                    if (on && document.documentElement.requestFullscreen) {
                        return document.documentElement.requestFullscreen().then(function () { return { ok: true }; });
                    }
                    if (!on && document.exitFullscreen) {
                        return document.exitFullscreen().then(function () { return { ok: true }; });
                    }
                } catch (_) {}
                return Promise.resolve({ ok: true });
            },
            toggleFullscreen: function () {
                try {
                    if (document.fullscreenElement) return document.exitFullscreen().then(function () { return { ok: true }; });
                    if (document.documentElement.requestFullscreen) {
                        return document.documentElement.requestFullscreen().then(function () { return { ok: true }; });
                    }
                } catch (_) {}
                return Promise.resolve({ ok: true });
            },
            isFullscreen: function () {
                return Promise.resolve({ fullscreen: !!document.fullscreenElement });
            },
            onFullscreenChange: function (cb) {
                var handler = function () { try { cb(!!document.fullscreenElement); } catch (_) {} };
                document.addEventListener('fullscreenchange', handler);
                return function () { document.removeEventListener('fullscreenchange', handler); };
            },
        },
        tray: {
            show: function () { return Promise.resolve({ ok: true }); },
            hide: function () { return Promise.resolve({ ok: true }); },
            quit: function () {
                var app = capPlugin('App');
                if (app && app.exitApp) { try { app.exitApp(); } catch (_) {} }
                return Promise.resolve({ ok: true });
            },
            prayerToday: function () { return Promise.resolve(prayerTimes(loadSettings())); },
            applyAutostart: function () { return Promise.resolve({ ok: true }); },
        },
        widget: {
            /* Rukn 1.1.17: many widgets. On mobile there is no floating
             * window — opening a widget goes to the Widget Studio; the
             * home-screen widget is fed by push() below (RuknWidget
             * Capacitor plugin → Android AppWidgetProvider). */
            open: function (opts) {
                try { window.location.hash = '#/widgets'; } catch (_) {}
                return Promise.resolve({ ok: true });
            },
            close: function () { return Promise.resolve({ ok: true }); },
            push: function (data) {
                var plugin = capPlugin('RuknWidget');
                if (!plugin || typeof plugin.update !== 'function') {
                    return Promise.resolve({ updated: false, reason: 'no-plugin' });
                }
                return Promise.resolve(plugin.update({ data: data || {} }))
                    .then(function () { return { updated: true }; })
                    .catch(function (e) { return { updated: false, reason: (e && e.message) || 'plugin-error' }; });
            },
        },
        prayerTools: {
            /* Rukn 1.1.22: persistent next-prayer alert + auto-silent. */
            syncAlert: function (opts) {
                var plugin = capPlugin('RuknPrayerTools');
                if (!plugin || typeof plugin.syncAlert !== 'function') return Promise.resolve({ ok: false, reason: 'no-plugin' });
                return plugin.syncAlert({ enabled: !!(opts && opts.enabled), prayers: JSON.stringify((opts && opts.prayers) || []) })
                    .then(function () { return { ok: true }; })
                    .catch(function (e) { return { ok: false, reason: (e && e.message) || 'plugin-error' }; });
            },
            syncAutoSilent: function (opts) {
                var plugin = capPlugin('RuknPrayerTools');
                if (!plugin || typeof plugin.syncAutoSilent !== 'function') return Promise.resolve({ ok: false, reason: 'no-plugin' });
                return plugin.syncAutoSilent({ enabled: !!(opts && opts.enabled), events: JSON.stringify((opts && opts.events) || []), restoreMinutes: (opts && opts.restoreMinutes) || 30 })
                    .then(function () { return { ok: true }; })
                    .catch(function (e) { return { ok: false, reason: (e && e.message) || 'plugin-error' }; });
            },
            hasDndAccess: function () {
                var plugin = capPlugin('RuknPrayerTools');
                if (!plugin || typeof plugin.hasDndAccess !== 'function') return Promise.resolve({ granted: true });
                return plugin.hasDndAccess().catch(function () { return { granted: false }; });
            },
            requestDndAccess: function () {
                var plugin = capPlugin('RuknPrayerTools');
                if (!plugin || typeof plugin.requestDndAccess !== 'function') return Promise.resolve({ ok: false });
                return plugin.requestDndAccess().then(function () { return { ok: true }; }).catch(function () { return { ok: false }; });
            },
        },
        system: {
            openLocationSettings: async function () {
                var geo = capPlugin('Geolocation');
                if (geo && geo.requestPermissions) {
                    try {
                        var res = await geo.requestPermissions();
                        var granted = res && (res.location === 'granted' || res.coarseLocation === 'granted');
                        return { ok: !!granted };
                    } catch (_) { return { ok: false }; }
                }
                return { ok: false };
            },
        },
        website: {
            open: function (url) {
                var browser = capPlugin('Browser');
                if (browser) return browser.open({ url: url || WEBSITE_URL }).then(function () { return { ok: true }; });
                return Promise.resolve({ ok: false });
            },
            repair: function () { return Promise.resolve({ ok: true }); },
        },
        openExternal: function (url) {
            var s = typeof url === 'string' ? url.trim() : '';
            if (!s || s.length > 2048) return Promise.resolve(false);
            var u;
            try { u = new URL(s); } catch (_) { return Promise.resolve(false); }
            if (u.protocol !== 'http:' && u.protocol !== 'https:') return Promise.resolve(false);
            if (u.username || u.password) return Promise.resolve(false);
            if (!u.hostname) return Promise.resolve(false);
            var browser = capPlugin('Browser');
            if (!browser) return Promise.resolve(false);
            return browser.open({ url: s }).then(function () { return true; }).catch(function () { return false; });
        },
        downloadFile: async function (opts) {
            opts = opts || {};
            if (!opts.url) throw new Error('لا يوجد رابط');
            var rel = 'downloads/' + (opts.filename || 'file');
            var done = await downloadToFile(opts.url, rel);
            return { ok: true, path: rel, bytes: done.bytes };
        },
        openFile: async function (filePath) {
            var share = capPlugin('Share');
            var url = typeof filePath === 'string' ? filePath : '';
            if (url.indexOf('rukn://') === 0) url = resolveRuknUrl(url) || url;
            if (share && url) {
                try { await share.share({ url: url, dialogTitle: 'فتح الملف' }); } catch (_) {}
            }
            return { ok: true };
        },
        saveFileDialog: async function (opts) {
            opts = opts || {};
            var fs = capPlugin('Filesystem');
            var share = capPlugin('Share');
            var rel = 'downloads/' + (opts.filename || 'export');
            if (opts.content != null && fs) {
                await fs.writeFile({
                    path: rel, data: typeof opts.content === 'string' ? opts.content : JSON.stringify(opts.content),
                    directory: 'DATA', recursive: true, encoding: 'utf8',
                });
            }
            var url = dataFileUrl(rel);
            if (share && url) {
                try { await share.share({ url: url, dialogTitle: opts.filename || 'حفظ الملف' }); } catch (_) {}
            }
            return { ok: true, path: rel };
        },
    };

    window.rukn = ruknApi;

    /* Diagnostics handle (used by tests + the mobile shim). */
    window.__ruknMobileBridge = {
        version: BRIDGE_VERSION,
        appVersion: APP_VERSION,
        works: true,
        notYet: notYet,
        resolveRuknUrl: resolveRuknUrl,
        dataDirReady: function () { return dataDirReady; },
        _internals: {
            settingsApi: settingsApi, loadSettings: loadSettings,
            prayerTimes: prayerTimes, computePrayerInstants: computePrayerInstants,
            libraryList: libraryList, libraryItem: libraryItem, librarySearch: librarySearch,
            buildScheduleEvents: buildScheduleEvents, createPkcePair: createPkcePair,
            compareVersions: compareVersions, dlSnapshot: dlSnapshot, dlEnqueue: dlEnqueue,
            calendarApi: calendarApi, qiblaBearing: qiblaBearing,
        },
    };

    /* ------------------------------------------------------------------ */
    /* init                                                                */
    /* ------------------------------------------------------------------ */

    applyTheme(loadSettings());

    // Android back button: close the drawer, else go back in the app,
    // else exit (the shim exposes the drawer state).
    whenCapacitorReady(function () {
        var app = capPlugin('App');
        if (app && typeof app.addListener === 'function') {
            app.addListener('backButton', function () {
                try {
                    if (typeof window.__ruknMobileDrawerOpen === 'function' &&
                        window.__ruknMobileDrawerOpen()) {
                        if (typeof window.__ruknMobileCloseDrawer === 'function') {
                            window.__ruknMobileCloseDrawer();
                        }
                        return;
                    }
                } catch (_) {}
                var hash = (window.location.hash || '').replace(/^#/, '');
                if (hash && hash !== '/' && hash !== '/prayer') {
                    if (window.history.length > 1) { window.history.back(); return; }
                }
                try { app.exitApp(); } catch (_) {}
            });
            // Tapping a notification while the app is open/backgrounded.
            var ln = capPlugin('LocalNotifications');
            if (ln && typeof ln.addListener === 'function') {
                var onNotif = function (data) {
                    var n = (data && data.notification) || {};
                    var extra = n.extra || {};
                    fireNotifyEvent({
                        id: n.id || Date.now(),
                        kind: extra.kind === 'adhan' ? 'adhan' : 'adhkar',
                        title: n.title || '', text: n.body || '',
                        source: extra.prayer ? 'adhan' : 'adhkar',
                        play: extra.kind === 'adhan',
                        url: extra.kind === 'adhan'
                            ? athanUrl(encodeURIComponent(athanFileFor(loadSettings(), extra.prayer)))
                            : '',
                        volume: loadSettings().adhanVolume != null ? loadSettings().adhanVolume : 1,
                        displayMs: 15000, duration: 15000,
                    });
                };
                ln.addListener('localNotificationActionPerformed', onNotif);
                ln.addListener('localNotificationReceived', onNotif);
            }
        }
    });

    // Background schedule: build it a few seconds after boot (never compete
    // with first paint), then hourly.
    unrefTimer(setTimeout(scheduleBackground, 3000));
    backgroundTimer = setInterval(scheduleBackground, 60 * 60 * 1000);
    unrefTimer(backgroundTimer);

    // Update check at startup: fire onAvailable once if an update is
    // available and not dismissed/snoozed.
    unrefTimer(setTimeout(function () {
        updatesApi._check().then(function (info) {
            if (!info.hasUpdate) {
                if (!info.error) updateAvailableListeners.forEach(function (fn) { try { fn(clone(info)); } catch (_) {} });
                return;
            }
            return updatesApi.shouldShow(info.latestVersion).then(function (show) {
                if (!show) return;
                updateAvailableListeners.forEach(function (fn) {
                    try { fn(clone(info)); } catch (_) {}
                });
            });
        }).catch(function () {});
    }, 8000));

    // Rebuild the schedule when background_notifications is enabled and
    // the permission is granted (LocalNotifications prompts on Android 13+).
    settingsApi.onChange(function (next) {
        if (next.background_notifications) {
            var ln = capPlugin('LocalNotifications');
            if (ln && ln.requestPermissions) {
                ln.requestPermissions().catch(function () {});
            }
        }
    });
})();

