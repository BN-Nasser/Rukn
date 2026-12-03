/* Rukn 1.1.13 — background notification schedule: pure logic, no imports
 * from Electron, the DOM or node built-ins (only the sibling pure libs).
 * Testable in plain node.
 *
 * Problem: the in-app NotificationService only fires while the app is
 * open. When the app is closed (or only the tray icon is alive) nothing
 * reminds the user of a prayer, an adhkar time or today's wird.
 *
 * Solution: the main app pre-computes the next 48 hours of events and
 * writes them to `background-schedule.json` in the user data dir. A
 * lightweight plain-node helper (`electron/background/rukn-notify.mjs`)
 * reads that file and fires OS notifications while the app is closed.
 * The app and the helper share one dedup file (`background-fired.json`)
 * so an event is never announced twice.
 *
 * Event: { id, kind, key, atMs, title, body, route, play, notifyOs,
 *          quiet, toleranceMs, deferredFrom? }
 *   id    — `${kind}:${YYYY-MM-DD}` (local date of the event); the dedup key.
 *   kind  — 'prayer' | 'prayer-pre' | 'adhkar' | 'wird' | 'surah' | 'daily'
 *   key   — the NotificationService fire key ('prayer:fajr', 'adhkar:morning',
 *           'wird', 'surah:kahf', ...) so the app can fire the same event.
 *   play  — play the adhan/adhkar sound (from the adhan mode + sound switch).
 *   quiet — whether quiet hours may defer this event (adhan never defers:
 *           Fajr is usually inside the quiet window, and suppressing the
 *           adhan would defeat the feature).
 *   toleranceMs — how late the event may still fire after its time
 *           (adhan 3 min, like the in-app service; adhkar/wird/surah 10 min).
 *
 * Quiet hours come from the setting the user already has for the periodic
 * pop-up messages (popup_notifications.quietFrom / quietTo, default
 * 22:00–07:00). An event inside the quiet window is DEFERRED to its end,
 * never silently dropped — except an event deferred past the 48 h window,
 * which is dropped by the window itself.
 */

import {
    ADHAN_PRAYERS,
    PRAYER_NAMES_AR,
    normalizeAdhanBells,
    resolveAdhanAction,
} from './prayer-time.js';
import {
    adhkarReminderEnabled,
    isValidTimeHHMM,
    minutesOf,
    normalizeAdhanRemindMinutes,
    normalizePopupSettings,
} from './popup.js';
import { nextDailyTime, nextWeekdayTime } from './surah-reminders.js';
import { tahajjudStartMs } from './tahajjud.js';
import { todaysWird, todayStr } from './khatmah.js';
import { DAILY_DEFAULT_TIME, DAILY_ROUTE } from './daily.js';

export const SCHEDULE_VERSION = 1;
export const SCHEDULE_FILE = 'background-schedule.json';
export const FIRED_FILE = 'background-fired.json';
export const KHATMAH_MIRROR_FILE = 'khatmah-plan.json';
export const SCHEDULE_WINDOW_MS = 48 * 60 * 60 * 1000;
export const ADHAN_TOLERANCE_MS = 3 * 60_000;
export const REMINDER_TOLERANCE_MS = 10 * 60_000;

/* Rukn 1.1.22 — sunnah reminders. */
export const DUHA_AFTER_SUNRISE_MIN = 20;
export const RAWATIB_AFTER_DEFAULT_MIN = 5;
export const RAWATIB_TEXT_AR = Object.freeze({
    fajr: 'ركعتا سنة الفجر قبل الفرض',
    dhuhr: 'سنة الظهر: أربع قبل الفرض وركعتان بعده',
    asr: 'أربع ركعات قبل العصر (سنة غير مؤكدة)',
    maghrib: 'ركعتان بعد الفرض',
    isha: 'ركعتان بعد الفرض، ولا تنسَ الوتر',
});

export function normalizeRawatibAfterMinutes(v) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 1 || n > 30) return RAWATIB_AFTER_DEFAULT_MIN;
    return n;
}

/** Local calendar day 'YYYY-MM-DD' for an instant. */
export function dateStrLocal(d) {
    const dt = d instanceof Date ? d : new Date(d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Dedup id for an event kind at an instant. */
export function eventId(kind, atMs) {
    return `${kind}:${dateStrLocal(new Date(atMs))}`;
}

/**
 * Is a wall-clock instant inside the quiet window? `from`/`to` are
 * 'HH:MM'. Handles the overnight wrap (22:00–07:00). Equal from/to
 * means "never quiet". Pure; `at` is injectable for tests.
 */
export function isQuietAt(from, to, at = new Date()) {
    const f = minutesOf(from);
    const t = minutesOf(to);
    if (f == null || t == null || f === t) return false;
    const mins = at.getHours() * 60 + at.getMinutes();
    return f < t ? (mins >= f && mins < t) : (mins >= f || mins < t);
}

/**
 * End of the quiet window containing `atMs`, as an absolute instant.
 * Returns null when `atMs` is not inside a quiet window.
 */
export function quietWindowEndMs(from, to, atMs) {
    const at = new Date(atMs);
    if (!isQuietAt(from, to, at)) return null;
    const f = minutesOf(from);
    const t = minutesOf(to);
    const end = new Date(at.getFullYear(), at.getMonth(), at.getDate(), Math.floor(t / 60), t % 60, 0, 0);
    if (f < t) return end.getTime(); /* same-day window: ends today at `to` */
    /* overnight window: ends today at `to` when before `to`, else tomorrow */
    if (at.getHours() * 60 + at.getMinutes() < t) return end.getTime();
    end.setDate(end.getDate() + 1);
    return end.getTime();
}

/**
 * Defer a quiet-hours event to the end of its quiet window. Adhan and
 * pre-adhan events (quiet === false) are returned unchanged.
 */
export function applyQuietHours(event, quietFrom, quietTo) {
    if (!event || event.quiet !== true) return event;
    const end = quietWindowEndMs(quietFrom, quietTo, event.atMs);
    if (end == null || end <= event.atMs) return event;
    return { ...event, atMs: end, deferredFrom: event.atMs };
}

/**
 * Today's wird event for a khatmah plan, or null when there is nothing
 * to remind about: no plan, reminder off, no time set, plan completed,
 * or today's wird already read (pagesReadToday > 0 today).
 * `nowMs` is injectable for tests.
 */
export function wirdEventForPlan(plan, nowMs = Date.now()) {
    if (!plan || plan.completed) return null;
    if (plan.reminderEnabled !== true) return null;
    if (!isValidTimeHHMM(plan.reminderTime)) return null;
    const today = todayStr(new Date(nowMs));
    if (plan.lastReadDate === today && (plan.pagesReadToday || 0) > 0) return null;
    const atMs = nextDailyTime(plan.reminderTime, new Date(nowMs));
    const w = todaysWird(plan, today);
    if (w.done || w.count <= 0) return null;
    const juzPart = w.juzStart === w.juzEnd
        ? `الجزء ${w.juzStart}`
        : `من الجزء ${w.juzStart} إلى الجزء ${w.juzEnd}`;
    return {
        id: eventId('wird', atMs),
        kind: 'wird',
        key: 'wird',
        atMs,
        title: 'تذكير: وردك اليوم',
        body: `وردك اليوم: من صفحة ${w.start} إلى صفحة ${w.end} · ${juzPart}`,
        route: '/wird',
        play: false,
        notifyOs: true,
        quiet: true,
        toleranceMs: REMINDER_TOLERANCE_MS,
    };
}

/**
 * Build the background schedule for the next 48 hours.
 *
 * @param {object} settings — the Electron settings object.
 * @param {object|null} plan — the mirrored khatmah plan (or null).
 * @param {Array<{instants:{fajr:number,sunrise:number,dhuhr:number,asr:number,maghrib:number,isha:number}}>} days
 *   — one entry per civil day (today + tomorrow), absolute instants as
 *   returned by prayer.targets().
 * @param {number} nowMs — injectable "now" for tests.
 * @returns {Array} events sorted by atMs (quiet-deferred where applicable).
 */
export function buildBackgroundSchedule({ settings, plan, days, nowMs = Date.now() } = {}) {
    const s = settings && typeof settings === 'object' ? settings : {};
    /* Rukn 1.1.13 (tray): paused means paused everywhere — when the user
     * pauses from the tray menu, the closed-app helper gets an empty
     * schedule, so nothing fires while the app is fully closed either.
     * Resuming rebuilds the full schedule (see app.ipc: the pause key
     * triggers a schedule rewrite). No event is marked fired while
     * paused, so nothing is silently skipped. */
    if (s.notifications_paused === true) return [];
    const now = Number(nowMs);
    const horizon = now + SCHEDULE_WINDOW_MS;
    const popup = normalizePopupSettings(s.popup_notifications);
    const events = [];
    const push = (e) => {
        if (!e || !Number.isFinite(e.atMs)) return;
        if (e.atMs <= now || e.atMs > horizon) return;
        const deferred = applyQuietHours(e, popup.quietFrom, popup.quietTo);
        /* A quiet deferral can push the event past the 48 h window. */
        if (deferred.atMs <= now || deferred.atMs > horizon) return;
        events.push(deferred);
    };

    /* --- prayer times + pre-adhan reminders (never quiet-deferred) --- */
    const dayList = Array.isArray(days) ? days : [];
    if (s.notifications_adhan !== false) {
        const bells = normalizeAdhanBells(s.adhan_bells);
        const action = resolveAdhanAction(s.adhan_mode, { adhanSound: s.adhan_sound });
        const remindMin = normalizeAdhanRemindMinutes(s.adhan_remind_minutes);
        if (action.notifyOs) {
            for (const day of dayList) {
                const instants = day && day.instants;
                if (!instants) continue;
                for (const key of ADHAN_PRAYERS) {
                    if (bells[key] === false) continue;
                    const ms = Number(instants[key]);
                    if (!Number.isFinite(ms)) continue;
                    push({
                        id: eventId('prayer:' + key, ms),
                        kind: 'prayer',
                        key: 'prayer:' + key,
                        atMs: ms,
                        title: 'حان الآن وقت صلاة ' + (PRAYER_NAMES_AR[key] || key),
                        body: 'رُكن — الأذان',
                        route: '/prayer',
                        play: action.play,
                        notifyOs: true,
                        quiet: false,
                        toleranceMs: ADHAN_TOLERANCE_MS,
                    });
                    if (remindMin > 0) {
                        const pre = ms - remindMin * 60_000;
                        push({
                            id: eventId('prayer-pre:' + key, pre),
                            kind: 'prayer-pre',
                            key: 'prayer-pre:' + key,
                            atMs: pre,
                            title: remindMin === 1
                                ? 'باقي دقيقة واحدة على أذان ' + (PRAYER_NAMES_AR[key] || key)
                                : `باقي ${remindMin} دقائق على أذان ${PRAYER_NAMES_AR[key] || key}`,
                            body: 'رُكن — مواقيت الصلاة',
                            route: '/prayer',
                            play: false,
                            notifyOs: true,
                            quiet: false,
                            toleranceMs: ADHAN_TOLERANCE_MS,
                        });
                    }
                }
            }
        }
    }

    /* --- morning / evening adhkar reminders (quiet-deferred) --- */
    if (s.notifications_adhkar !== false) {
        const sound = s.adhkar_sound !== false;
        for (const which of ['morning', 'evening']) {
            if (!adhkarReminderEnabled(s, which)) continue;
            const time = which === 'morning' ? s.morning_adhkar_time : s.evening_adhkar_time;
            if (!isValidTimeHHMM(time)) continue;
            const atMs = nextDailyTime(time, new Date(now));
            const label = which === 'morning' ? 'أذكار الصباح' : 'أذكار المساء';
            push({
                id: eventId('adhkar:' + which, atMs),
                kind: 'adhkar',
                key: 'adhkar:' + which,
                atMs,
                title: 'تذكير: ' + label,
                body: 'رُكن — الأذكار',
                route: '/adhkar?cat=' + which,
                play: sound,
                notifyOs: true,
                quiet: true,
                toleranceMs: REMINDER_TOLERANCE_MS,
            });
        }
    }

    /* --- today's wird (quiet-deferred) --- */
    const wird = wirdEventForPlan(plan, now);
    if (wird) push(wird);

    /* --- surah reminders: Kahf Friday morning, Mulk every evening --- */
    if (s.kahf_reminder !== false) {
        const atMs = nextWeekdayTime(5, isValidTimeHHMM(s.kahf_reminder_time) ? s.kahf_reminder_time : '08:00', new Date(now));
        push({
            id: eventId('surah:kahf', atMs),
            kind: 'surah',
            key: 'surah:kahf',
            atMs,
            title: 'اليوم الجمعة — سورة الكهف',
            body: 'سُنّة يوم الجمعة — اقرأ سورة الكهف',
            route: '/quran/18',
            play: false,
            notifyOs: true,
            quiet: true,
            toleranceMs: REMINDER_TOLERANCE_MS,
        });
    }
    if (s.mulk_reminder !== false) {
        const atMs = nextDailyTime(isValidTimeHHMM(s.mulk_reminder_time) ? s.mulk_reminder_time : '21:00', new Date(now));
        push({
            id: eventId('surah:mulk', atMs),
            kind: 'surah',
            key: 'surah:mulk',
            atMs,
            title: 'حان وقت سورة الملك',
            body: 'اقرأ سورة الملك قبل النوم',
            route: '/quran/67',
            play: false,
            notifyOs: true,
            quiet: true,
            toleranceMs: REMINDER_TOLERANCE_MS,
        });
    }

    /* --- Rukn 1.1.17: آية اليوم وحديث اليوم — one daily reminder.
     * Same time setting the in-app service uses (daily_reminder_time,
     * default 08:00). The helper only opens the daily page; the
     * in-app _fireDaily() loads today's actual ayah + hadith. */
    if (s.daily_reminder !== false) {
        const atMs = nextDailyTime(isValidTimeHHMM(s.daily_reminder_time) ? s.daily_reminder_time : DAILY_DEFAULT_TIME, new Date(now));
        push({
            id: eventId('daily', atMs),
            kind: 'daily',
            key: 'daily',
            atMs,
            title: 'آية اليوم وحديث اليوم',
            body: 'رُكن — آية وحديث جديدان بانتظارك',
            route: DAILY_ROUTE,
            play: false,
            notifyOs: true,
            quiet: true,
            toleranceMs: REMINDER_TOLERANCE_MS,
        });
    }

    /* --- Rukn 1.1.22: sunnah rawatib, duha and tahajjud reminders.
     * All three are opt-in (default off): they add up to seven extra
     * notifications a day, so the user turns each one on from settings.
     * Rawatib follows each adhan by a few minutes (sunnah before iqama);
     * duha fires ~20 min after sunrise or at a fixed time; tahajjud fires
     * at the start of the last third of the night (opt-in alarm, never
     * quiet-deferred — deferring it to morning would defeat it). --- */
    if (s.rawatib_reminder === true && s.notifications_adhan !== false) {
        const afterMin = normalizeRawatibAfterMinutes(s.rawatib_after_minutes);
        for (const day of dayList) {
            const instants = day && day.instants;
            if (!instants) continue;
            for (const key of ADHAN_PRAYERS) {
                const ms = Number(instants[key]);
                if (!Number.isFinite(ms)) continue;
                const text = RAWATIB_TEXT_AR[key];
                if (!text) continue;
                push({
                    id: eventId('rawatib:' + key, ms + afterMin * 60_000),
                    kind: 'rawatib',
                    key: 'rawatib:' + key,
                    atMs: ms + afterMin * 60_000,
                    title: 'سنن الرواتب — ' + (PRAYER_NAMES_AR[key] || key),
                    body: text,
                    route: '/prayer',
                    play: false,
                    notifyOs: true,
                    quiet: true,
                    toleranceMs: REMINDER_TOLERANCE_MS,
                });
            }
        }
    }
    if (s.duha_reminder === true) {
        for (const day of dayList) {
            const instants = day && day.instants;
            if (!instants) continue;
            const fixed = isValidTimeHHMM(s.duha_time) ? s.duha_time : null;
            let atMs;
            if (fixed) {
                const d = new Date(Number(instants.sunrise) || now);
                const base = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
                atMs = base.getTime() + minutesOf(fixed) * 60_000;
            } else {
                atMs = Number(instants.sunrise) + DUHA_AFTER_SUNRISE_MIN * 60_000;
            }
            if (!Number.isFinite(atMs)) continue;
            push({
                id: eventId('duha', atMs),
                kind: 'duha',
                key: 'duha',
                atMs,
                title: 'صلاة الضحى',
                body: 'صلاة الأوّابين — ركعتا الضحى أو أكثر',
                route: '/prayer',
                play: false,
                notifyOs: true,
                quiet: true,
                toleranceMs: REMINDER_TOLERANCE_MS,
            });
        }
    }
    if (s.tahajjud_alarm === true) {
        for (let i = 0; i + 1 < dayList.length; i += 1) {
            const tonight = dayList[i] && dayList[i].instants;
            const tomorrow = dayList[i + 1] && dayList[i + 1].instants;
            if (!tonight || !tomorrow) continue;
            const atMs = tahajjudStartMs({ maghribMs: tonight.maghrib, nextFajrMs: tomorrow.fajr });
            if (atMs == null) continue;
            push({
                id: eventId('tahajjud', atMs),
                kind: 'tahajjud',
                key: 'tahajjud',
                atMs,
                title: 'قيام الليل — بدأ الثلث الأخير',
                body: 'أفضل وقت للتهجد والدعاء',
                route: '/prayer',
                play: s.tahajjud_sound !== false,
                notifyOs: true,
                quiet: false,
                toleranceMs: REMINDER_TOLERANCE_MS,
            });
        }
    }

    events.sort((a, b) => a.atMs - b.atMs);
    /* A quiet deferral can push two events onto the same id (e.g. an
     * adhkar time deferred onto the wird time is fine — different ids),
     * but the same event must never appear twice. */
    const seen = new Set();
    return events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

/**
 * Split events into fire / skip / pending at `nowMs`.
 * An event fires when its time has come but is still within tolerance;
 * it is skipped (missed — e.g. the machine was asleep) when it is older
 * than its tolerance, so the adhan never sounds retroactively.
 */
export function dueEvents(events, nowMs = Date.now()) {
    const fire = [];
    const skip = [];
    const pending = [];
    for (const e of Array.isArray(events) ? events : []) {
        if (!e || !Number.isFinite(e.atMs)) continue;
        const late = Number(nowMs) - e.atMs;
        if (late < 0) pending.push(e);
        else if (late <= (e.toleranceMs || 0)) fire.push(e);
        else skip.push(e);
    }
    return { fire, skip, pending };
}

/** Next event at or after `nowMs`, or null. Does not assume sorted input. */
export function nextDueEvent(events, nowMs = Date.now()) {
    let best = null;
    for (const e of Array.isArray(events) ? events : []) {
        if (!e || !Number.isFinite(e.atMs) || e.atMs < Number(nowMs)) continue;
        if (!best || e.atMs < best.atMs) best = e;
    }
    return best;
}

/* ---------- fired marks (shared dedup between app + helper) ---------- */

/** Has this event id already been fired (by either side)? */
export function isFired(marks, id) {
    return Boolean(marks && typeof marks === 'object' && marks[id]);
}

/** Pure: return a new marks object with `id` recorded. */
export function markFired(marks, id, by, nowMs = Date.now()) {
    const out = { ...(marks && typeof marks === 'object' ? marks : {}) };
    out[id] = { by: by === 'helper' ? 'helper' : 'app', at: Number(nowMs) };
    return out;
}

/** Pure: drop marks older than 3 days (date is the id suffix). */
export function pruneFiredMarks(marks, nowMs = Date.now()) {
    const out = {};
    const cutoff = new Date(Number(nowMs) - 3 * 86_400_000);
    const cutoffStr = dateStrLocal(cutoff);
    for (const [id, v] of Object.entries(marks && typeof marks === 'object' ? marks : {})) {
        const datePart = String(id).split(':').slice(-1)[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && datePart < cutoffStr) continue;
        out[id] = v;
    }
    return out;
}

/**
 * Validate a parsed schedule file. Returns { ok, events, error }.
 * Invalid events are dropped; a file with no usable events is an error.
 */
export function validateSchedule(obj) {
    if (!obj || typeof obj !== 'object') return { ok: false, events: [], error: 'not_an_object' };
    if (obj.version !== SCHEDULE_VERSION) return { ok: false, events: [], error: 'bad_version' };
    if (!Array.isArray(obj.events)) return { ok: false, events: [], error: 'no_events' };
    const events = obj.events.filter((e) => (
        e && typeof e === 'object'
        && typeof e.id === 'string' && e.id
        && typeof e.kind === 'string' && e.kind
        && typeof e.key === 'string' && e.key
        && Number.isFinite(Number(e.atMs))
        && typeof e.title === 'string' && e.title
    )).map((e) => ({ ...e, atMs: Number(e.atMs) }));
    if (!events.length) return { ok: false, events: [], error: 'empty' };
    events.sort((a, b) => a.atMs - b.atMs);
    return { ok: true, events, error: '' };
}

/** Serialize a schedule for disk (what the main app writes). */
export function serializeSchedule(events, nowMs = Date.now()) {
    return {
        version: SCHEDULE_VERSION,
        generatedAt: new Date(Number(nowMs)).toISOString(),
        events: (Array.isArray(events) ? events : []).map((e) => ({ ...e })),
    };
}

