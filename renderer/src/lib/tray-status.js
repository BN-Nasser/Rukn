/* Rukn 1.1.13 — premium tray icon: live status + menu model.
 * Pure functions, no Electron / DOM / node imports: the main process
 * (tray tooltip + context menu) and the Settings page (live status line)
 * share exactly this logic, so the tray never disagrees with the app.
 *
 * Status shown in the tooltip (kept short — Windows caps tray tooltips
 * at ~127 chars, GNOME truncates too):
 *   «رُكن — الظهر بعد 02:15:30 · الورد 5/10»
 * Paused: «رُكن — التنبيهات متوقفة مؤقتاً».
 * No prayer location: «رُكن — حدّد موقعك لعرض موعد الصلاة التالي».
 * Countdown digits are ASCII on purpose (Arabic-Indic digits break the
 * renderer's countdown parsing — same rule as prayer.service).
 */

import { PRAYER_NAMES_AR, getNextPrayer, formatHMSString } from './prayer-time.js';
import { todaysWird, todayStr } from './khatmah.js';

export { PRAYER_NAMES_AR };

/** Clamp an integer into [lo, hi]; non-numbers become `fallback`. */
function clampInt(v, lo, hi, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, Math.floor(n)));
}

/**
 * Today's wird progress from a khatmah plan (the mirrored plan on disk
 * or the renderer's localStorage plan — same shape).
 * Returns { hasPlan, done, total, read, remaining, percent, label }.
 * `read` counts only pages read TODAY (lastReadDate must be today);
 * a plan from yesterday never shows as partly read.
 */
export function wirdProgress(plan, today = todayStr()) {
    if (!plan || typeof plan !== 'object') {
        return { hasPlan: false, done: false, total: 0, read: 0, remaining: 0, percent: 0, label: 'لا توجد ختمة بعد' };
    }
    const wird = todaysWird(plan, today);
    if (wird.done || !wird.count) {
        return { hasPlan: true, done: true, total: 0, read: 0, remaining: 0, percent: 100, label: 'ورد اليوم مكتمل' };
    }
    const total = wird.count;
    const read = plan.lastReadDate === today ? clampInt(plan.pagesReadToday, 0, total, 0) : 0;
    const remaining = Math.max(0, total - read);
    return {
        hasPlan: true,
        done: remaining === 0,
        total,
        read,
        remaining,
        percent: total > 0 ? Math.round((read / total) * 100) : 100,
        label: remaining === 0 ? 'ورد اليوم مكتمل' : `ورد اليوم: ${read} من ${total} صفحات`,
    };
}

/** Short wird fragment for the tooltip («الورد 5/10» / «الورد مكتمل»). */
export function wirdTooltipFragment(wird) {
    if (!wird || !wird.hasPlan) return '';
    return wird.done ? 'الورد مكتمل' : `الورد ${wird.read}/${wird.total}`;
}

/**
 * Next prayer from a prayer.times() result (preferred — it already rolls
 * past Isha to tomorrow's Fajr) or, failing that, from raw instants.
 * Returns { key, name, atMs, remainingSec } or null.
 */
export function nextPrayerStatus(times, nowMs = Date.now()) {
    if (!times || typeof times !== 'object' || times.error) return null;
    const now = Number(nowMs);
    if (times.nextPrayer && times.nextPrayer !== 'none' && Number.isFinite(Number(times.nextPrayerAt))) {
        const atMs = Number(times.nextPrayerAt);
        return {
            key: times.nextPrayer,
            name: PRAYER_NAMES_AR[times.nextPrayer] || times.nextPrayer,
            atMs,
            remainingSec: Math.max(0, Math.floor((atMs - now) / 1000)),
        };
    }
    const next = getNextPrayer(times.instants, now);
    if (!next) return null;
    return {
        key: next.key,
        name: PRAYER_NAMES_AR[next.key] || next.key,
        atMs: next.atMs,
        remainingSec: next.remainingSec,
    };
}

/**
 * The whole live tray status in one object.
 * Input: { times, plan, paused, audio, nowMs } where `times` is a
 * prayer.times() result, `plan` a khatmah plan (or null), `audio` the
 * AudioPlaybackService state { playing, title } (or null).
 */
export function buildTrayStatus({ times, plan, paused = false, audio = null, nowMs = Date.now() } = {}) {
    const next = nextPrayerStatus(times, nowMs);
    /* The wird is "today's" wird for the day `nowMs` falls on — not
     * the wall-clock day — so a status built for a given moment (and
     * every test that passes an explicit nowMs) can never disagree
     * with the date it was computed for. */
    const wird = wirdProgress(plan, todayStr(new Date(nowMs)));
    const countdown = next ? formatHMSString(next.remainingSec) : null;
    const audioPlaying = Boolean(audio && audio.playing);
    const audioTitle = audioPlaying && audio.title ? String(audio.title) : '';
    const pausedState = paused === true;

    let tooltip;
    if (pausedState) {
        tooltip = 'رُكن — التنبيهات متوقفة مؤقتاً';
    } else if (next) {
        tooltip = `رُكن — ${next.name} بعد ${countdown}`;
        const frag = wirdTooltipFragment(wird);
        if (frag) tooltip += ` · ${frag}`;
    } else {
        tooltip = 'رُكن — حدّد موقعك لعرض موعد الصلاة التالي';
        const frag = wirdTooltipFragment(wird);
        if (frag) tooltip += ` · ${frag}`;
    }
    if (audioTitle) tooltip = `رُكن — يعمل الآن: ${audioTitle}`;

    return {
        nextPrayerKey: next ? next.key : null,
        nextPrayerName: next ? next.name : null,
        nextPrayerAtMs: next ? next.atMs : null,
        countdownSec: next ? next.remainingSec : null,
        countdown,
        wird,
        paused: pausedState,
        audioPlaying,
        audioTitle,
        tooltip,
    };
}

/**
 * Context-menu model: plain data, no Electron — the main process maps
 * each item's `id` to a click handler (see tray.service.mjs).
 * `windowVisible` flips the show/hide label. Audio items appear only
 * while course audio plays (keeps the 1.1.11 behaviour).
 */
export function trayMenuModel(status, { windowVisible = false } = {}) {
    const st = status && typeof status === 'object' ? status : buildTrayStatus({});
    const items = [];
    if (st.audioPlaying && st.audioTitle) {
        items.push({ id: 'audio-now', label: `يعمل الآن: ${st.audioTitle}`, enabled: false });
        items.push({ id: 'audio-toggle', label: 'إيقاف مؤقت' });
        items.push({ id: 'audio-stop', label: 'إيقاف التشغيل' });
        items.push({ type: 'separator' });
    }
    items.push({ id: 'show-hide', label: windowVisible ? 'إخفاء النافذة' : 'فتح رُكن' });
    const w = st.wird || { hasPlan: false, done: false, read: 0, total: 0 };
    items.push({
        id: 'wird',
        label: !w.hasPlan
            ? 'ورد اليوم — فتح الورد'
            : w.done
                ? 'ورد اليوم مكتمل — فتح الورد'
                : `ورد اليوم: ${w.read} من ${w.total} صفحات — فتح الورد`,
    });
    items.push({
        id: 'prayer',
        label: st.nextPrayerName && st.countdown
            ? `مواقيت الصلاة — ${st.nextPrayerName} بعد ${st.countdown}`
            : 'مواقيت الصلاة',
    });
    items.push({ type: 'separator' });
    items.push({
        id: 'pause',
        type: 'checkbox',
        checked: st.paused === true,
        label: st.paused ? 'استئناف التنبيهات' : 'إيقاف التنبيهات مؤقتاً',
    });
    items.push({ id: 'settings', label: 'الإعدادات' });
    items.push({ type: 'separator' });
    items.push({ id: 'quit', label: 'إنهاء رُكن' });
    return items;
}
