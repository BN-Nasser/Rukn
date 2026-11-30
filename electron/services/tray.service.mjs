/* Rukn 1.1.13 — system tray + background running + background reminders.
 *
 * This module is the "background mode" home of the app. It deliberately
 * has NO top-level Electron import: the Electron API (Tray/Menu/
 * nativeImage) is injected into createTray(), so every pure helper here
 * stays unit-testable in plain node (see test/tray-1-1-13.test.mjs).
 *
 * - Tray: premium gold icon (resources/icons/tray.png, derived from the
 *   gold app icon) with an Arabic menu — "فتح رُكن", "مواقيت صلاة اليوم"
 *   (submenu with today's times), "إنهاء رُكن" — plus the 1.1.11
 *   background-audio section while course audio is playing.
 * - 1.1.13 (tray worker, merged): live tooltip (next prayer + countdown
 *   + today's wird, via renderer/src/lib/tray-status.js — the same
 *   model the Settings live-status line uses), a «ورد اليوم» menu item,
 *   a pause/resume checkbox, a Settings item, a first-run balloon, and
 *   a single-instance guard so a second createTray() reuses the icon.
 * - Close-to-tray: closing the main window hides it to the tray instead
 *   of quitting (see shouldMinimizeToTray). Default ON — the user asked
 *   for background running. Quitting happens only via the tray menu
 *   ("إنهاء رُكن") or an explicit quit.
 * - Wird reminder: the pure helpers (normalizeWirdReminder /
 *   wirdNextMs) are shared with notifications.service.mjs, which arms
 *   the daily wird reminder in the MAIN process so it fires even when
 *   the window is closed to the tray. The renderer reports the plan's
 *   reminder (time + whether today's wird is done) over the
 *   `wird:reminder-state` IPC channel; main persists it and schedules
 *   it like any other notification event.
 *
 * No Seerah/biography text is written here; no user content is deleted
 * (hide-only rule is untouched). */

import fs from 'node:fs';
import path from 'node:path';
import { buildTrayStatus, trayMenuModel } from '../../renderer/src/lib/tray-status.js';

export const PRAYER_NAMES_AR = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
export const PRAYER_ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/* ------------------------------------------------------------------ */
/* Close-to-tray decision                                             */
/* ------------------------------------------------------------------ */

/**
 * Should closing the main window hide the app to the tray instead of
 * quitting? Default is YES (minimize_to_tray defaults to true — the
 * user asked for background running). The only way to turn it off is
 * an explicit `minimize_to_tray: false` or `tray_mode: false` in
 * settings — the two keys are one behaviour (tray_mode is the 1.1.13
 * Settings toggle, minimize_to_tray the older key): either one set to
 * false disables close-to-tray, so an old saved choice is honoured.
 *
 * Legacy behaviour is preserved: the 1.1.11 background-audio rule
 * (courses_background_audio ON + audio playing) still hides to tray
 * even when the user turned minimize-to-tray off, so course audio
 * never stops unexpectedly.
 */
export function shouldMinimizeToTray(settings, audioState) {
    const audioPlaying = Boolean(audioState && audioState.playing);
    const audioRule = settings && settings.courses_background_audio === true && audioPlaying;
    if (audioRule) return true;
    if (settings && settings.minimize_to_tray === false) return false;
    if (settings && settings.tray_mode === false) return false;
    if (settings && settings.minimizeToPanel === true) return true;
    return true;
}

/* ------------------------------------------------------------------ */
/* Tray icon                                                          */
/* ------------------------------------------------------------------ */

/** Preferred tray icon: the small gold tray.png, then 32x32, then the
 * full app icon. `exists` is injectable so tests can use temp dirs. */
export function resolveTrayIconPath(iconsDir, exists = fs.existsSync) {
    for (const name of ['tray.png', '32x32.png', 'icon.png']) {
        const p = path.join(iconsDir, name);
        try { if (exists(p)) return p; } catch (_) { /* try next */ }
    }
    return path.join(iconsDir, 'icon.png');
}

/* ------------------------------------------------------------------ */
/* Tray menu model (pure — returns an Electron menu template)        */
/* ------------------------------------------------------------------ */

/**
 * Build the tray context menu template.
 *
 * @param {object} opts
 * @param {object} opts.audio  { playing, title } from AudioPlaybackService
 * @param {object|null} opts.prayerTimes  prayer.times(settings) output, or
 *   null/ {error} when no location is set yet
 * @param {object} opts.on  callbacks: show, openPrayer, quit, audioControl
 * @param {object|null} [opts.status]  buildTrayStatus() output — when
 *   given, the menu gains the live wird item, the pause checkbox and the
 *   Settings item, and the prayer submenu label shows the countdown.
 * @param {function} [opts.onTogglePause]  pause/resume callback
 * @param {function} [opts.onOpenPage]  (route) => void — opens /wird,
 *   /prayer, /settings from the menu
 */
export function buildTrayMenuModel({ audio, prayerTimes, on, status, onTogglePause, onOpenPage }) {
    const items = [];
    const st = audio || { playing: false, title: '' };

    /* 1.1.11: while course audio plays, show the episode + controls. */
    if (st.playing && st.title) {
        items.push({ label: `يعمل الآن: ${st.title}`, enabled: false });
        items.push({ label: 'إيقاف مؤقت', click: () => on.audioControl('toggle') });
        items.push({ label: 'إيقاف التشغيل', click: () => on.audioControl('stop') });
        items.push({ type: 'separator' });
    }

    /* Open the app (show + focus the main window). */
    items.push({ label: 'فتح رُكن', click: () => on.show() });

    /* 1.1.13: today's wird with live progress (from tray-status.js, the
     * same model the Settings live-status line uses). */
    if (status && typeof onOpenPage === 'function') {
        const model = trayMenuModel(status);
        const wird = model.find((i) => i && i.id === 'wird');
        if (wird) items.push({ label: wird.label, click: () => onOpenPage('/wird') });
    }

    /* Today's prayer times — submenu so the tray stays compact. */
    const sub = [{ label: 'فتح صفحة المواقيت', click: () => on.openPrayer() }, { type: 'separator' }];
    if (prayerTimes && !prayerTimes.error) {
        for (const key of PRAYER_ORDER) {
            const t = prayerTimes[key];
            sub.push({ label: `${PRAYER_NAMES_AR[key]} — ${t || '--:--'}`, enabled: false });
        }
    } else {
        sub.push({ label: 'لم يتم ضبط الموقع بعد', enabled: false });
    }
    const prayerLabel = status && status.nextPrayerName && status.countdown
        ? `مواقيت الصلاة — ${status.nextPrayerName} بعد ${status.countdown}`
        : 'مواقيت صلاة اليوم';
    items.push({ label: prayerLabel, submenu: sub });

    /* 1.1.13: pause/resume notifications (tray menu + Settings share the
     * same `notifications_paused` setting). */
    if (status && typeof onTogglePause === 'function') {
        items.push({ type: 'separator' });
        items.push({
            label: status.paused ? 'استئناف التنبيهات' : 'إيقاف التنبيهات مؤقتاً',
            type: 'checkbox',
            checked: status.paused === true,
            click: () => onTogglePause(),
        });
    }
    if (typeof onOpenPage === 'function') {
        items.push({ label: 'الإعدادات', click: () => onOpenPage('/settings') });
    }

    items.push({ type: 'separator' });
    /* The ONLY way to quit the app (besides an explicit quit): closing
     * the window never quits while tray mode is on. */
    items.push({ label: 'إنهاء رُكن', click: () => on.quit() });
    return items;
}

/* ------------------------------------------------------------------ */
/* Tray creation (Electron injected)                                  */
/* ------------------------------------------------------------------ */

/* Single live tray handle: a second createTray() call reuses it instead
 * of a second icon (the classic Electron double-tray bug). Cleared on
 * destroy(). */
let liveTray = null;

/** Destroy the live tray icon (before-quit), if one exists. */
export function destroyTray() {
    if (!liveTray) return;
    try { liveTray.destroy(); } catch (_) { /* already gone */ }
    liveTray = null;
}

/** Live tray handle (null when no tray exists). */
export function getTrayHandle() {
    return liveTray;
}

/**
 * Map a trayMenuModel() model (id'd items) to an Electron menu template.
 * Items that already carry a `click` keep it; otherwise the callback is
 * looked up by id in `callbacks`. Submenus are mapped recursively.
 */
export function buildMenuTemplate(model, callbacks = {}) {
    return (model || []).map((item) => {
        if (!item || item.type === 'separator') return { type: 'separator' };
        const entry = { label: item.label };
        if (item.type === 'checkbox') {
            entry.type = 'checkbox';
            entry.checked = item.checked === true;
        }
        if (item.enabled === false) entry.enabled = false;
        if (Array.isArray(item.submenu)) entry.submenu = buildMenuTemplate(item.submenu, callbacks);
        const cb = item.click
            || (item.id && typeof callbacks[item.id] === 'function' ? callbacks[item.id] : undefined);
        if (cb) entry.click = cb;
        return entry;
    });
}

/**
 * Create the system tray icon. `electron` is injected ({ Tray, Menu,
 * nativeImage }) so tests can pass fakes. Throws when the platform has
 * no tray — the caller (main.mjs) must catch that and fall back to
 * "close quits the app", otherwise the app could linger invisible.
 *
 * @param {object} opts
 * @param {function} [opts.getStatus]  () => buildTrayStatus() output —
 *   when given, the tooltip is the live text (next prayer + countdown +
 *   today's wird, or the paused text) and the menu gains the wird item,
 *   the pause checkbox and Settings. Without it the tooltip is the
 *   1.1.11 static text (audio title or 'رُكن').
 * @param {function} [opts.onTogglePause]  pause/resume callback
 * @param {function} [opts.onOpenPage]  (route) => void
 * @returns {{ tray, rebuild, destroy, showBalloon }}
 */
export function createTray({ electron, iconsDir, getAudioState, getPrayerTimes, onShow, onOpenPrayer, onQuit, onAudioControl, getStatus, onTogglePause, onOpenPage }) {
    if (liveTray && !liveTray.destroyed) return liveTray;
    const { Tray, Menu, nativeImage } = electron;
    const iconPath = resolveTrayIconPath(iconsDir);
    const image = nativeImage.createFromPath(iconPath);
    const tray = new Tray(image);

    const rebuild = () => {
        let prayerTimes = null;
        try { prayerTimes = getPrayerTimes ? getPrayerTimes() : null; } catch (_) { prayerTimes = null; }
        let status = null;
        try { status = typeof getStatus === 'function' ? getStatus() : null; } catch (_) { status = null; }
        tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenuModel({
            audio: getAudioState ? getAudioState() : { playing: false, title: '' },
            prayerTimes,
            status,
            onTogglePause,
            onOpenPage,
            on: {
                show: onShow,
                openPrayer: onOpenPrayer,
                quit: onQuit,
                audioControl: onAudioControl,
            },
        })));
        /* Live tooltip (1.1.13): next prayer + countdown + wird progress
         * from the same buildTrayStatus() the Settings page uses — the
         * tray can never disagree with the app. */
        if (status && status.tooltip) {
            tray.setToolTip(status.tooltip);
        } else {
            const st = getAudioState ? getAudioState() : null;
            tray.setToolTip(st && st.playing && st.title ? `رُكن — يعمل الآن: ${st.title}` : 'رُكن');
        }
    };

    rebuild();
    tray.on('click', () => { onShow(); });
    /* Right-click shows the context menu — rebuild first so the prayer
     * times in it are never stale. */
    tray.on('right-click', () => { rebuild(); });

    const api = {
        tray,
        rebuild,
        destroyed: false,
        /* First-run balloon, best-effort — Linux desktops often ignore
         * balloons entirely; never throws. */
        showBalloon({ title = '', content = '' } = {}) {
            try { if (typeof tray.displayBalloon === 'function') tray.displayBalloon({ title, content }); } catch (_) { /* ignored */ }
        },
        destroy() {
            try { tray.destroy(); } catch (_) { /* already gone */ }
            api.destroyed = true;
            if (liveTray === api) liveTray = null;
        },
    };
    liveTray = api;
    return api;
}

/* ------------------------------------------------------------------ */
/* Daily wird reminder — pure helpers (shared with                 */
/* notifications.service.mjs, which arms the reminder in main)      */
/* ------------------------------------------------------------------ */

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Validate/normalize a wird reminder reported by the renderer.
 * Input shape (from the khatmah plan): { enabled, time, doneToday,
 * date } where `date` is YYYY-MM-DD and `doneToday` says whether
 * today's wird is already read. Returns null when the reminder is
 * off or has no valid time — nothing to schedule.
 */
export function normalizeWirdReminder(state) {
    if (!state || typeof state !== 'object') return null;
    const time = typeof state.time === 'string' ? state.time.slice(0, 5) : '';
    if (state.enabled !== true || !HHMM_RE.test(time)) return null;
    return {
        enabled: true,
        time,
        doneToday: state.doneToday === true,
        date: typeof state.date === 'string' ? state.date.slice(0, 10) : '',
    };
}

/** Local YYYY-MM-DD for a Date (same calendar-day key the renderer uses). */
export function localDayStr(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/**
 * Next occurrence (ms) of a daily "HH:MM" wall clock after `from` —
 * today when the time is still ahead, otherwise tomorrow.
 */
export function wirdNextMs(normalized, from = new Date()) {
    if (!normalized) return null;
    const m = String(normalized.time || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), Number(m[1]) % 24, Number(m[2]), 0, 0);
    if (d.getTime() <= from.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
}

/** Today's instance of a daily "HH:MM" (may already be in the past). */
export function wirdTodayMs(normalized, from = new Date()) {
    if (!normalized) return null;
    const m = String(normalized.time || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return new Date(from.getFullYear(), from.getMonth(), from.getDate(), Number(m[1]) % 24, Number(m[2]), 0, 0).getTime();
}

/** True when today's wird is already done (so the reminder must not fire). */
export function isWirdDoneToday(normalized, today = localDayStr()) {
    if (!normalized) return false;
    return normalized.doneToday === true && normalized.date === today;
}
