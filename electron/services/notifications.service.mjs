/* Notifications service: adhan reminders when a prayer time passes and
 * optional adhkar reminders at configured hours.
 *
 * Two mechanisms drive it:
 *  - precise per-event setTimeout timers armed from absolute prayer instants
 *  - a periodic safety tick that re-arms things after short delays (system
 *    sleep / timer misses) — but the adhan itself is only ever emitted when
 *    the wall clock is AT the scheduled instant. A timer that falls overdue
 *    (e.g. after suspending the machine) is discarded, so the adhan never
 *    sounds retroactively after the exact time.
 *
 * Changing a notification setting re-arms only that event group and clears
 * its "already fired today" mark, so e.g. moving the adhkar time back a few
 * minutes can trigger it again.
 *
 * On trigger it sends a `notify:event` to the renderer (which shows the
 * in-app alert popup and plays the sound) and a system Notification. */

import { Notification } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { ICONS_DIR, USER_DATA_DIR } from '../core/paths.mjs';
import * as prayer from './prayer.service.mjs';
import * as athan from './athan.service.mjs';
/* Rukn 1.1.13: shared fired marks with the background helper — the app
 * and the helper consult the same file so an event is never announced
 * twice when both are alive. */
import {
    markEventFired,
    readScheduleFile,
    wasEventFired,
} from './background.service.mjs';
import { eventId } from '../../renderer/src/lib/background-schedule.js';
import { read as readDataset } from './data.service.mjs';
/* Rukn 1.1.13: wird-reminder helpers live in tray.service.mjs (no
 * Electron import there, so they stay unit-testable in plain node). */
import { normalizeWirdReminder, wirdTodayMs, isWirdDoneToday, localDayStr } from './tray.service.mjs';
import { normalizeAdhanBells, normalizeAdhanMode, resolveAdhanAction } from '../../renderer/src/lib/prayer-time.js';
import {
    normalizeAdhanRemindMinutes,
    adhkarReminderEnabled,
} from '../../renderer/src/lib/popup.js';
import { customAdhkarItems } from '../../renderer/src/lib/custom-content.js';
import { nextWeekdayTime } from '../../renderer/src/lib/surah-reminders.js';
/* Rukn 1.1.17: آية اليوم وحديث اليوم — the shared daily source. */
import { DAILY_DEFAULT_TIME, DAILY_ROUTE, dailyReminderEnabled, getDailyPair } from '../../renderer/src/lib/daily.js';

const PRAYER_NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const CATCHUP_MIN = 10; /* minutes after an adhkar time to still fire (adhkar only) */
const JUMP_MS = 3 * 60_000; /* tick delta treated as a wall-clock change */
const FIRE_TOLERANCE_MS = 3 * 60_000; /* max drift allowed when an adhan timer fires late (system sleep / suspend). Beyond this the timer is discarded. */
const TICK_MS = 20_000;

/* settings keys -> event-group prefixes whose "fired today" marks they reset */
const GROUP_BY_KEY = {
    'morning_adhkar_time': ['adhkar:morning'],
    'evening_adhkar_time': ['adhkar:evening'],
    'adhkar_sound': ['adhkar:'],
    'notifications_adhkar': ['adhkar:'],
    'athan': ['prayer:'],
    'adhan_sound': ['prayer:'],
    /* Rukn 1.1.11: changing the adhan mode re-arms the prayer events. */
    'adhan_mode': ['prayer:'],
    'notifications_adhan': ['prayer:'],
    'adhan_bells': ['prayer:'],
    'prayer_lat': ['prayer:'],
    'prayer_lon': ['prayer:'],
    'prayer_timezone': ['prayer:'],
    'Calculation': ['prayer:'],
    /* Rukn 1.1.6: pre-adhan reminder minutes + per-area adhkar switches. */
    'adhan_remind_minutes': ['prayer:'],
    'morning_adhkar_enabled': ['adhkar:'],
    'evening_adhkar_enabled': ['adhkar:'],
    /* Rukn 1.1.6: surah reminders (Kahf Friday / Mulk evening). */
    'kahf_reminder': ['surah:'],
    'kahf_reminder_time': ['surah:'],
    'mulk_reminder': ['surah:'],
    'mulk_reminder_time': ['surah:'],
    /* Rukn 1.1.17: آية اليوم وحديث اليوم. */
    'daily_reminder': ['daily'],
    'daily_reminder_time': ['daily'],
    /* Rukn 1.1.13: toggling background notifications re-arms everything
     * (the helper takes over / hands back when the app closes). */
    'background_notifications': ['prayer:', 'adhkar:', 'surah:', 'wird:', 'daily'],
};

export class NotificationService {
    constructor({ settings, getWin, customContent, hidden }) {
        this.settings = settings;
        this.getWin = getWin;
        this.customContent = customContent || null;
        /* Rukn 1.1.11: hidden custom adhkar never appear in reminders. */
        this.hidden = hidden || null;
        this._fired = new Map(); /* eventKey -> true (one fire per day) */
        this._timers = new Set(); /* armed event timeouts */
        this._interval = null; /* safety tick */
        this._paused = false; /* Rukn 1.1.13 (tray): pause from the tray menu */
        this._dayKey = '';
        this._lastTick = Date.now();
        this._adhkarCache = null;
        /* Rukn 1.1.13: daily wird reminder, armed in the MAIN process
         * (not the renderer) so it fires even when the window is closed
         * to the tray. The renderer reports the khatmah plan's reminder
         * over `wird:reminder-state`; main persists it here so the
         * reminder survives a restart even if the Khatmah page is never
         * opened again. */
        this._wirdFile = path.join(USER_DATA_DIR, 'wird-reminder.json');
        this._wird = this._loadWird();
        /* Gold icon for OS notifications (tray icon, else the app icon). */
        this._icon = undefined;
        try {
            const trayIcon = path.join(ICONS_DIR, 'tray.png');
            this._icon = fs.existsSync(trayIcon) ? trayIcon : path.join(ICONS_DIR, 'icon.png');
        } catch (_) { /* no icon — notifications still work */ }
    }

    /* ---- daily wird reminder (main process, works from the tray) ---- */

    _loadWird() {
        try {
            if (!fs.existsSync(this._wirdFile)) return null;
            return normalizeWirdReminder(JSON.parse(fs.readFileSync(this._wirdFile, 'utf8')));
        } catch (_) {
            return null;
        }
    }

    /** Renderer reports the khatmah plan's reminder: { enabled, time
     * ('HH:MM'), doneToday, date ('YYYY-MM-DD') }. Persisted + armed
     * immediately. Returns the stored (normalized) reminder or null. */
    setWirdReminder(state) {
        const norm = normalizeWirdReminder(state || {});
        this._wird = norm;
        try {
            if (norm) {
                fs.mkdirSync(path.dirname(this._wirdFile), { recursive: true });
                fs.writeFileSync(this._wirdFile, JSON.stringify(norm));
            } else {
                try { fs.unlinkSync(this._wirdFile); } catch (_) { /* already gone */ }
            }
        } catch (e) {
            logger.warn('wird reminder save failed', { error: e.message });
        }
        this._schedule();
        return this.getWirdReminder();
    }

    getWirdReminder() {
        return this._wird ? { ...this._wird } : null;
    }

    /** Local YYYY-MM-DD key — the same calendar-day key the renderer
     * uses for "today's wird is done". */
    _todayKey() {
        return localDayStr();
    }

    start() {
        this.stop();
        this._schedule();
        this._interval = setInterval(() => this._tick(), TICK_MS);
        this._interval.unref();
        logger.info('notification service started');
    }

    stop() {
        if (this._interval) clearInterval(this._interval);
        this._interval = null;
        this._clearArmed();
    }

    reload(changedKey) {
        this._clearFiredFor(changedKey);
        /* Rukn 1.1.13 (tray): a settings change must not silently
         * un-pause the user — stay stopped while paused. */
        if (this._paused === true) { this.stop(); return; }
        this.start();
    }

    /* Rukn 1.1.13 (tray): pause / resume all notifications from the tray
     * menu («إيقاف التنبيهات مؤقتاً») or Settings. Pausing stops the
     * timers AND the safety tick, so nothing fires while paused — and
     * resuming re-arms everything from the current settings. The
     * already-fired marks are kept, so resuming never re-fires an adhan
     * that already sounded today. The manual test() is NOT paused: the
     * user asked for that preview explicitly. */
    setPaused(paused) {
        this._paused = paused === true;
        if (this._paused) this.stop();
        else this.start();
        return this._paused;
    }

    isPaused() {
        return this._paused === true;
    }

    /* Manual "test" — exercises the full adhan pipeline (popup + sound)
     * in the CURRENT adhan mode, so the preview shows what a real adhan
     * will do: full → sound + popup, notify → popup only, silent → popup
     * only, no OS notification. */
    test() {
        const s = this.settings.get();
        const mode = normalizeAdhanMode(s.adhan_mode);
        const action = resolveAdhanAction(mode, { adhanSound: s.adhan_sound });
        if (action.notifyOs) this._notify('تجربة الأذان', 'رُكن — تأكد من الصوت والنافذة');
        const url = action.play ? athan.resolve(s.athan) : null;
        this._send({
            id: 'test:' + Date.now(),
            kind: 'adhan',
            title: 'تجربة الأذان',
            subtitle: mode === 'full'
                ? 'هذه تجربة — عند دخول وقت الصلاة سيظهر إشعارك هنا'
                : mode === 'notify'
                    ? 'نمط «تنبيه فقط» — نافذة وإشعار بدون صوت الأذان'
                    : 'نمط «صامت» — نافذة داخل التطبيق فقط',
            url,
            play: Boolean(url),
            volume: Number(s.adhanVolume) || 1,
            displayMs: 15_000,
        });
        return true;
    }

    _today() {
        return new Date().toDateString();
    }

    _schedule() {
        this._clearArmed();
        const s = this.settings.get();
        const dayKey = this._today();
        if (dayKey !== this._dayKey) {
            this._dayKey = dayKey;
            this._fired.clear(); /* new day, all events can fire again */
        }
        if (s.notifications_adhan === true) {
            const tg = prayer.targets(s);
            if (tg && !tg.error) {
                const bells = normalizeAdhanBells(s.adhan_bells);
                /* Rukn 1.1.6: optional reminder N minutes before the adhan. */
                const remindMin = normalizeAdhanRemindMinutes(s.adhan_remind_minutes);
                for (const key of Object.keys(PRAYER_NAMES)) {
                    if (bells[key] === false) continue; /* bell off for this prayer */
                    const ms = tg[key];
                    if (ms == null) continue;
                    this._arm('prayer:' + key, ms);
                    if (remindMin > 0) {
                        const pre = ms - remindMin * 60_000;
                        if (pre > Date.now()) this._arm('prayer-pre:' + key, pre);
                    }
                }
            }
        }
        /* Rukn 1.1.6: morning and evening reminders have separate switches. */
        if (adhkarReminderEnabled(s, 'morning')) {
            this._arm('adhkar:morning', this._ms24(s.morning_adhkar_time));
        }
        if (adhkarReminderEnabled(s, 'evening')) {
            this._arm('adhkar:evening', this._ms24(s.evening_adhkar_time));
        }
        /* Rukn 1.1.6: surah reminders — Kahf next Friday morning, Mulk
         * every evening. _arm only accepts instants within ~25h; a Friday
         * further out is armed by the daily re-schedule (the 20s tick
         * re-runs _schedule on every day change), so the reminder is
         * always armed in time. */
        if (s.kahf_reminder !== false) {
            this._arm('surah:kahf', nextWeekdayTime(5, s.kahf_reminder_time || '08:00'));
        }
        if (s.mulk_reminder !== false) {
            this._arm('surah:mulk', this._ms24(s.mulk_reminder_time || '21:00'));
        }
        /* Rukn 1.1.17: آية اليوم وحديث اليوم — one daily reminder. */
        if (dailyReminderEnabled(s)) {
            this._arm('daily', this._ms24(s.daily_reminder_time || DAILY_DEFAULT_TIME));
        }
        /* Rukn 1.1.13: daily wird reminder — armed here in the main
         * process, so it fires from the tray even when the window is
         * closed. Skipped when today's wird is already done. */
        if (this._wird && this._wird.enabled && !isWirdDoneToday(this._wird, this._todayKey())) {
            this._arm('wird', this._ms24(this._wird.time));
        }
    }

    /* setTimeout for an event at an absolute instant (only if in-range). */
    _arm(key, targetMs) {
        if (targetMs == null) return;
        const delay = targetMs - Date.now();
        if (delay <= 0 || delay > 90_000_000) return;
        const t = setTimeout(() => {
            /* a timer that fires late (system was asleep / clock jumped) must
             * not sound the adhan retroactively: only emit if the wall clock
             * is still within FIRE_TOLERANCE_MS of the scheduled instant. */
            if (Math.abs(Date.now() - targetMs) <= FIRE_TOLERANCE_MS) this._fire(key);
        }, delay + 400);
        t.unref();
        this._timers.add(t);
    }

    _clearArmed() {
        for (const t of this._timers) clearTimeout(t);
        this._timers.clear();
    }

    /* Parse "HH:MM" (24h, user-entered wall-clock) into the next local ms. */
    _ms24(hhmm) {
        const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        const now = new Date();
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]) % 24, Number(m[2]), 0, 0);
        return d.getTime() <= now.getTime() ? d.getTime() + 86_400_000 : d.getTime();
    }

    /* Today's instance of an "HH:MM" wall clock (may be in the past). */
    _ms24Today(hhmm) {
        const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]) % 24, Number(m[2]), 0, 0).getTime();
    }

    _tick() {
        const now = Date.now();
        const delta = now - this._lastTick;
        this._lastTick = now;
        if (this._today() !== this._dayKey) this._schedule();
        const s = this.settings.get();
        if (Math.abs(delta) > JUMP_MS) {
            /* the wall clock moved (manual change / suspend): re-arm every
             * timer from the new clock. Events whose time already passed are
             * skipped — the adhan never sounds retroactively. */
            this._schedule();
        }
        if (s.notifications_adhkar === true) this._catchUpAdhkar(s);
        /* Rukn 1.1.13: wird catch-up — if the machine slept past the
         * reminder time, still fire within 10 minutes of waking. */
        this._catchUpWird();
        /* Rukn 1.1.17: same catch-up for the daily ayah/hadith. */
        this._catchUpDaily(s);
    }

    _catchUpDaily(s) {
        if (!dailyReminderEnabled(s)) return;
        if (this._fired.get('daily:' + this._today())) return;
        const ms = this._ms24Today(s.daily_reminder_time || DAILY_DEFAULT_TIME);
        if (ms == null) return;
        const mins = (Date.now() - ms) / 60_000;
        if (mins >= 0 && mins <= CATCHUP_MIN) this._fire('daily');
    }

    _catchUpWird() {
        const w = this._wird;
        if (!w || !w.enabled) return;
        if (this._fired.get('wird:' + this._today())) return;
        if (isWirdDoneToday(w, this._todayKey())) return;
        const ms = wirdTodayMs(w);
        if (ms == null) return;
        const mins = (Date.now() - ms) / 60_000;
        if (mins >= 0 && mins <= CATCHUP_MIN) this._fire('wird');
    }

    _catchUpAdhkar(s) {
        const now = Date.now();
        for (const k of ['morning', 'evening']) {
            /* Rukn 1.1.6: each area has its own switch. */
            if (!adhkarReminderEnabled(s, k)) continue;
            if (this._fired.get('adhkar:' + k + ':' + this._today())) continue;
            const ms = this._ms24Today(k === 'morning' ? s.morning_adhkar_time : s.evening_adhkar_time);
            if (ms == null) continue;
            const mins = (now - ms) / 60_000;
            if (mins >= 0 && mins <= CATCHUP_MIN) this._fire('adhkar:' + k);
        }
    }

    /* A settings change for one event group re-arms it: drop its "already
     * fired today" mark so the new time can trigger (once per day). */
    _clearFiredFor(changedKey) {
        const prefixes = GROUP_BY_KEY[changedKey]
            || (String(changedKey || '').startsWith('prayer_') ? ['prayer:'] : null);
        if (!prefixes) return;
        /* the pre-adhan reminders live under 'prayer-pre:' — clear them
         * together with the adhan marks. */
        const all = [...prefixes];
        if (prefixes.includes('prayer:')) all.push('prayer-pre:');
        for (const p of all) {
            for (const k of Array.from(this._fired.keys())) {
                if (k.startsWith(p)) this._fired.delete(k);
            }
        }
    }

    /* Fire one scheduled event by its schedule id (e.g. 'prayer:fajr:2026-12-01').
     * Used by the --notify-event flag: an external launcher (helper /
     * Task Scheduler) asks the app to deliver a single event. The shared
     * fired marks are checked unconditionally here, so this can never
     * double-fire with the helper. Returns { ok, key } or { ok:false, error }. */
    fireScheduledEvent(eventIdStr) {
        const id = String(eventIdStr || '');
        if (!id) return { ok: false, error: 'missing_id' };
        let event = null;
        try {
            const schedule = readScheduleFile(USER_DATA_DIR);
            if (schedule.ok) event = schedule.events.find((e) => e.id === id) || null;
        } catch (_) { /* fall through to not_found */ }
        if (!event) return { ok: false, error: 'not_found' };
        try {
            if (wasEventFired(USER_DATA_DIR, id)) return { ok: false, error: 'already_fired' };
        } catch (_) { /* a failed dedup read must not block the delivery */ }
        this._fire(event.key);
        return { ok: true, key: event.key };
    }

    _fire(key) {
        /* Rukn 1.1.13 (tray): paused means paused — belt & braces next
         * to setPaused()'s stop(), so a timer that slipped through (or a
         * --notify-event delivery) cannot sound while paused. */
        if (this._paused === true) return;
        const fk = key + ':' + this._today();
        if (this._fired.get(fk)) return;
        /* Rukn 1.1.13: when background notifications are on, the helper
         * may already have fired this event while the app was closed —
         * check the shared file first, and record our own fires there. */
        let fileId = null;
        if (this.settings.get().background_notifications === true) {
            try {
                fileId = eventId(key, Date.now());
                if (wasEventFired(USER_DATA_DIR, fileId)) {
                    this._fired.set(fk, true);
                    return;
                }
            } catch (_) { /* dedup failure must not block the adhan */ }
        }
        this._fired.set(fk, true);
        if (key.startsWith('prayer:')) this._firePrayer(key.slice(7));
        else if (key.startsWith('prayer-pre:')) this._firePrayerPre(key.slice(11));
        else if (key.startsWith('surah:')) this._fireSurah(key.slice(6));
        else if (key === 'daily') this._fireDaily();
        else if (key === 'wird') this._fireWird();
        else if (key.startsWith('adhkar:')) this._fireAdhkar(key.slice(7));
        else if (key === 'wird') this._fireWird();
        if (fileId) {
            try { markEventFired(USER_DATA_DIR, fileId, 'app'); } catch (_) { /* best-effort */ }
        }
    }

    _firePrayer(key) {
        const s = this.settings.get();
        const name = PRAYER_NAMES[key];
        if (!name) return;
        const times = prayer.times(s);
        const timeStr = times && !times.error ? times[key.toLowerCase()] : '';
        /* Rukn 1.1.11: the adhan mode decides what happens at prayer time —
         * full: sound + pop-up + OS notification; notify: pop-up + OS
         * notification, no sound; silent: in-app pop-up only. */
        const action = resolveAdhanAction(s.adhan_mode, { adhanSound: s.adhan_sound });
        const url = action.play ? athan.resolve(s.athan) : null;
        this._send({
            id: 'adhan:' + Date.now(),
            kind: 'adhan',
            title: 'حان الآن وقت صلاة ' + name,
            subtitle: timeStr ? 'الأذان الآن · ' + timeStr : 'الأذان الآن',
            url,
            play: Boolean(url),
            volume: Number(s.adhanVolume) || 1,
            displayMs: 15_000, /* no-sound fallback: brief readable display */
            navigate: '/prayer',
        });
        if (action.notifyOs) this._notify('حان الآن وقت صلاة ' + name, 'رُكن — الأذان', '/prayer');
    }

    /* Rukn 1.1.6: reminder N minutes before the adhan — silent, no adhan
     * sound, just a heads-up so the user can get ready. */
    _firePrayerPre(key) {
        const s = this.settings.get();
        const name = PRAYER_NAMES[key];
        if (!name) return;
        const min = normalizeAdhanRemindMinutes(s.adhan_remind_minutes);
        const title = min === 1
            ? 'باقي دقيقة واحدة على أذان ' + name
            : `باقي ${min} دقائق على أذان ${name}`;
        this._send({
            id: 'adhan-pre:' + Date.now(),
            kind: 'adhan',
            title,
            subtitle: 'رُكن — مواقيت الصلاة',
            url: null,
            play: false,
            displayMs: 15_000,
            navigate: '/prayer',
        });
        this._notify(title, 'رُكن — مواقيت الصلاة', '/prayer');
    }

    /* Rukn 1.1.6: surah reminders — Kahf on Friday mornings, Mulk in the
     * evening. Clicking the notification opens the reader at the surah. */
    _fireSurah(kind) {
        if (kind === 'kahf') {
            this._send({
                id: 'surah-kahf:' + Date.now(),
                kind: 'adhan',
                title: 'اليوم الجمعة — سورة الكهف',
                subtitle: 'سُنّة يوم الجمعة — اقرأ سورة الكهف',
                url: null,
                play: false,
                displayMs: 15_000,
                navigate: '/quran/18',
            });
            this._notify('اليوم الجمعة — سورة الكهف', 'رُكن — سُنّة يوم الجمعة', '/quran/18');
        } else if (kind === 'mulk') {
            this._send({
                id: 'surah-mulk:' + Date.now(),
                kind: 'adhan',
                title: 'حان وقت سورة الملك',
                subtitle: 'اقرأ سورة الملك قبل النوم',
                url: null,
                play: false,
                displayMs: 15_000,
                navigate: '/quran/67',
            });
            this._notify('حان وقت سورة الملك', 'رُكن — اقرأها قبل النوم', '/quran/67');
        }
    }

    /* Rukn 1.1.17: آية اليوم وحديث اليوم — the notification carries
     * today's actual ayah (verbatim, with its surah) and hadith, from
     * the SAME shared source the Adhkar page and the Home card read.
     * Clicking it (or the in-app popup) opens the daily page. Fires
     * from the tray too, like the surah reminders; the background
     * helper delivers it while the app is closed via the 'daily' key. */
    _fireDaily() {
        let ayah = null;
        let hadith = null;
        try {
            const pair = getDailyPair(readDataset('quran'), readDataset('daily-hadith'), new Date());
            ayah = pair.ayah;
            hadith = pair.hadith;
        } catch (_) { /* dataset missing — the generic reminder still fires */ }
        const subtitle = ayah
            ? `﴿${String(ayah.text).slice(0, 90)}${ayah.text.length > 90 ? '…' : ''}﴾ — سورة ${ayah.surahName}`
            : 'آية وحديث جديدان بانتظارك';
        this._send({
            id: 'daily:' + Date.now(),
            kind: 'daily',
            title: 'آية اليوم وحديث اليوم',
            subtitle,
            text: hadith ? hadith.text : '',
            source: hadith ? `${hadith.narrator || ''} · ${hadith.source || ''}` : '',
            url: null,
            play: false,
            displayMs: 15_000,
            navigate: DAILY_ROUTE,
        });
        this._notify('آية اليوم وحديث اليوم', subtitle, DAILY_ROUTE);
    }

    /* Rukn 1.1.13: daily wird reminder — fires from the main process
     * even when the window is closed to the tray (the adhan modes are
     * untouched: _firePrayer still decides full / notify / silent).
     * The OS notification click reopens the window at the wird page;
     * the in-app popup is also sent, so it shows when the window is
     * reopened. */
    _fireWird() {
        /* Re-check: the renderer may have reported the wird done after
         * the timer was armed (read it, then closed the window). */
        if (isWirdDoneToday(this._wird, this._todayKey())) return;
        this._send({
            id: 'wird:' + Date.now(),
            kind: 'wird',
            title: 'تذكير الورد اليومي',
            subtitle: 'وردك اليومي بانتظارك — افتح المصحف واقرأ وردك',
            url: null,
            play: false,
            displayMs: 60_000,
            navigate: '/wird',
        });
        this._notify('تذكير الورد اليومي', 'رُكن — وردك اليومي بانتظارك', '/wird');
    }

    _fireAdhkar(k) {
        const s = this.settings.get();
        const title = k === 'morning' ? 'أذكار الصباح' : 'أذكار المساء';
        const zekr = this._randomZekr(k);
        const soundFile = k === 'morning' ? 'AM.mp3' : 'PM.mp3';
        const url = s.adhkar_sound === false ? null : `altaqwaa://assets/${encodeURI(soundFile)}`;
        this._send({
            id: 'adhkar:' + Date.now(),
            kind: 'adhkar',
            title: 'حان الآن وقت ' + title,
            subtitle: zekr ? zekr.title || '' : '',
            text: zekr ? zekr.adhkar : '',
            source: zekr ? zekr.source : '',
            url,
            play: Boolean(url),
            volume: Number(s.adhanVolume) || 1,
            autoDismiss: true,
            duration: Math.max(15, Number(s.zekr_duration) || 20) * 1000, /* reading time */
            navigate: '/adhkar?cat=' + k,
        });
        this._notify('تذكير: ' + title, 'رُكن — الأذكار', '/adhkar?cat=' + k);
    }

    /* Rukn 1.1.13: today's wird reminder. The text comes from the
     * background schedule (same wording the helper shows while the app
     * is closed); falls back to a generic line when the schedule file
     * is missing. No sound — the wird reminder is a silent nudge. */
    _fireWird() {
        let event = null;
        try {
            const schedule = readScheduleFile(USER_DATA_DIR);
            if (schedule.ok) event = schedule.events.find((e) => e.key === 'wird') || null;
        } catch (_) { /* fallback below */ }
        const title = (event && event.title) || 'تذكير: وردك اليوم';
        const body = (event && event.body) || 'رُكن — وردك اليوم من الختمة';
        this._send({
            id: 'wird:' + Date.now(),
            kind: 'wird',
            title,
            subtitle: body,
            url: null,
            play: false,
            displayMs: 15_000,
            navigate: '/wird',
        });
        this._notify(title, body, '/wird');
    }

    _randomZekr(key) {
        try {
            if (!this._adhkarCache) this._adhkarCache = readDataset('azkar') || [];
        } catch (_) {
            this._adhkarCache = [];
        }
        const cat = (this._adhkarCache || []).find((c) => c.key === key);
        const arr = [...((cat && cat.array) || [])];
        /* Rukn 1.1.6: the user's own adhkar of this category join the
         * rotation, so a morning reminder can show something they wrote.
         * Rukn 1.1.11: hidden ones never appear. */
        try {
            const custom = this.customContent ? this.customContent.list() : [];
            for (const it of customAdhkarItems(custom)) {
                if (it.category !== key) continue;
                if (this.hidden && this.hidden.isHidden('adhkar', 'custom:' + it.id)) continue;
                arr.push({
                    id: 'custom:' + it.id,
                    title: '',
                    adhkar: it.text,
                    description: it.fadl || '',
                    source: it.source || '',
                    repetition: it.repetition || 3,
                    _custom: true,
                });
            }
        } catch (_) { /* custom content is optional */ }
        if (!arr.length) return null;
        return arr[Math.floor(Math.random() * arr.length)];
    }

    _send(payload) {
        const win = this.getWin();
        if (!win || win.isDestroyed() || !win.webContents) return;
        win.webContents.send('notify:event', payload);
    }

    _notify(title, subtitle, route) {
        try {
            if (!Notification.isSupported()) return;
            /* Rukn 1.1.13: gold tray icon on the OS notification. The
             * click reopens the main window even when it is closed to
             * the tray (hidden, not destroyed) and navigates there. */
            const n = new Notification({ title, body: subtitle, silent: true, icon: this._icon });
            if (route) {
                n.on('click', () => {
                    const win = this.getWin();
                    if (win && !win.isDestroyed()) {
                        if (win.isMinimized()) win.restore();
                        win.show();
                        win.focus();
                        if (win.webContents) win.webContents.send('navigate', route);
                    }
                });
            }
            n.show();
        } catch (e) {
            logger.warn('notification failed', { error: e.message });
        }
    }
}

export default NotificationService;
