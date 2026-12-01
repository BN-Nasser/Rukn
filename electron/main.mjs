/* RUKN — secure desktop app.
 * Boot: services → window → IPC → background work (snapshot restore).
 * Everything is local-first; network is used only for audio and library updates. */

import { app, ipcMain, Tray, Menu, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import logger from './core/logger.mjs';
import { App_Path, ICONS_DIR, USER_DATA_DIR } from './core/paths.mjs';
import SettingsService from './services/settings.service.mjs';
import LibraryService from './services/library.service.mjs';
import UpdateService from './services/updates.service.mjs';
import { BACKGROUND_CHECK_INTERVAL_MS } from './core/update-check.mjs';
import { read as readDataset } from './services/data.service.mjs';
import { NotificationService } from './services/notifications.service.mjs';
import * as prayer from './services/prayer.service.mjs';
/* Rukn 1.1.13: background notifications — the 48 h schedule file the
 * helper reads while the app is closed, plus the khatmah plan mirror. */
import {
    readKhatmahMirror,
    writeScheduleFile,
} from './services/background.service.mjs';
import CustomContentService from './services/custom-content.service.mjs';
import BooksService from './services/books.service.mjs';
import DriveService from './services/drive.service.mjs';
import ReaderStateService from './services/reader-state.service.mjs';
import HiddenService from './services/hidden.service.mjs';
import { AudioPlaybackService } from './services/audio-playback.service.mjs';
import { PopupService } from './services/popup.service.mjs';
import { createTray, shouldMinimizeToTray, destroyTray } from './services/tray.service.mjs';
import { buildTrayStatus } from '../renderer/src/lib/tray-status.js';
import { initRendererProtocol, createMainWindow, getMainWindow } from './window/main-window.mjs';
import { createPrayerWidget, getPrayerWidget } from './window/prayer-widget.mjs';
import { applyAutostart } from './services/autostart.service.mjs';
/* Rukn 1.1.13: premium tray icon (gold icon, live tooltip + Arabic menu)
 * and the tray-resident close behaviour — see tray.service.mjs. */
import { registerIpc } from './ipc/index.mjs';

app.setAppUserModelId('org.rukn.Rukn');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
} else {
    app.whenReady().then(main);
}

async function main() {
    logger.init(path.join(App_Path, 'logs'));
    initRendererProtocol();

    const settings = new SettingsService();
    settings.load();

    /* Rukn 1.1.11: background audio state — the renderer reports when
     * course audio is playing; the tray menu and the close behaviour
     * follow it (see the tray section below). */
    const audioPlayback = new AudioPlaybackService();
    /* Rukn 1.1.13 (tray): refreshed by the tray block below; IPC calls it
     * through onTrayRefresh whenever a setting or the khatmah mirror
     * changes, so the tooltip/menu never go stale. Assigned later. */
    let refreshTrayNow = () => {};

    /* background boot: never blocks the UI */
    const library = new LibraryService();
    library.init();
    setTimeout(() => {
        library.restore().catch((e) => logger.error('Snapshot restore failed', { error: e.message }));
    }, 1500);

    /* warm the library list index + item collections in the background so the
     * first visit to fatwa/khutbahs/history sections is instant */
    setTimeout(() => {
        library.warmup().catch((e) => logger.error('Library warmup failed', { error: e.message }));
    }, 3000);

    /* warm the static datasets (tafseer/quran/radio...) so the first visit
     * to those pages is instant instead of a seconds-long spinner */
    setTimeout(() => {
        try {
            for (const name of ['tafseerMouaser', 'tafseerJalalayn', 'quran', 'radio']) {
                try { readDataset(name); } catch (_) { /* optional dataset */ }
            }
        } catch (e) {
            logger.warn('dataset warmup failed', { error: e.message });
        }
    }, 2500);

    /* Rukn 1.1.13 (tray): the tray handle, set by the tray block below.
     * The close handler reads it at event time — if tray creation failed
     * (no system tray on this desktop) closing quits normally instead of
     * stranding a hidden app nobody can reopen. */
    const trayAlive = () => Boolean(trayApi);

    /* Window behaviour, attached to the initial window AND to any window
     * recreated from the tray (a destroyed window must come back with
     * the same close-to-tray behaviour, not the default quit). */
    const attachWindowHandlers = (w, autoShow) => {
        w.once('ready-to-show', () => {
            setTimeout(() => {
                if (autoShow) w.show();
            }, 400);
        });
        w.on('minimize', () => { if (settings.get().minimizeToPanel === true) w.hide(); });
        /* Rukn 1.1.11: background audio — while course audio is playing and
         * the user enabled background audio, closing the window hides the
         * app to the system tray instead of quitting, so the audio keeps
         * playing. An explicit Quit (tray menu / before-quit) still quits.
         * Rukn 1.1.13: background notifications do the same unconditionally
         * — the tray-resident app is what keeps adhan/wird reminders
         * firing after the window is closed.
         * Rukn 1.1.13 (tray): tray mode does the same whenever it is on —
         * closing hides to the tray; quitting happens only from the tray
         * menu (or an explicit Quit action). No tray icon, no hiding:
         * without a live tray the user would have no way back in. */
        w.on('close', (e) => {
            const s = settings.get();
            const keepAlive = trayAlive()
                && (shouldMinimizeToTray(s, audioPlayback.get()) || s.background_notifications === true);
            if (!app.isQuiting && keepAlive) {
                e.preventDefault();
                w.hide();
                logger.info('background mode — window hid to tray instead of quitting');
                if (trayApi) trayApi.rebuild();
            }
        });
        w.on('show', () => { if (trayApi) trayApi.rebuild(); });
        w.on('hide', () => { if (trayApi) trayApi.rebuild(); });
        /* Rukn 1.1.13 (tray): with a live tray the app outlives its
         * window — the tray menu recreates it on demand. Without a tray
         * (or while quitting) the old behaviour stands. */
        w.on('closed', () => {
            if (trayAlive() && !app.isQuiting) return;
            app.quit();
        });
    };

    /* Show the main window, recreating it if it was destroyed, and
     * navigate to a route (tray menu: '/wird', '/prayer',
     * '/settings'). A fresh window gets the navigation after it is
     * ready, otherwise the message would be lost before the renderer
     * listens. */
    const showMainWindow = (route) => {
        let w = getWin();
        const fresh = !w || w.isDestroyed();
        if (fresh) {
            w = createMainWindow({ preloadPath, dark: settings.get().dark_mode, canUseLocation });
            attachWindowHandlers(w, true);
        }
        if (w.isMinimized()) w.restore();
        if (!w.isVisible()) w.show();
        w.focus();
        if (route && w.webContents) {
            if (fresh) {
                w.once('ready-to-show', () => {
                    setTimeout(() => {
                        try { w.webContents.send('navigate', route); } catch (_) { /* window gone */ }
                    }, 600);
                });
            } else {
                w.webContents.send('navigate', route);
            }
        }
        return w;
    };

    let win = null;
    const getWin = () => getMainWindow();
    const preloadPath = path.join(import.meta.dirname, 'preload.cjs');
    /* Rukn 1.1.5: geolocation is allowed only when the user granted it in
     * Rukn's own permission dialog (settings.location_permission). */
    const canUseLocation = () => settings.get().location_permission === 'granted';
    const createWidget = () => createPrayerWidget({ preloadPath, settings, dark: settings.get().dark_mode });

    /* Rukn 1.1.13: tray (created later in main(); null when the platform
     * has no tray — then closing the window quits, as before). */
    let trayApi = null;

    /* Open the Prayer page from the tray (show first, then navigate —
     * waiting for the page load when the window was just recreated). */
    const openPrayer = () => {
        const w = showMainWindow();
        if (!w || w.isDestroyed() || !w.webContents) return;
        const send = () => { try { w.webContents.send('navigate', '/prayer'); } catch (_) { /* gone */ } };
        try {
            if (w.webContents.isLoading()) w.webContents.once('did-finish-load', send);
            else send();
        } catch (_) { send(); }
    };

    /* Rukn 1.1.13: window lifecycle for background running.
     * - minimize: legacy minimizeToPanel still hides to the tray.
     * - close: hides to the tray instead of quitting (default ON —
     *   settings.minimize_to_tray; the 1.1.11 background-audio rule
     *   still applies too). Background notifications (closed-app adhan
     *   + wird) keep the app resident even if the user turned
     *   minimize-to-tray off — the tray-resident app is what fires them.
     *   Quitting happens only via the tray menu ("إنهاء رُكن") or an
     *   explicit quit (before-quit sets isQuiting).
     * - closed: with a tray the app stays alive and the window is
     *   recreated on demand; without a tray a closed window quits. */
    /* Rukn 1.1.5: --prayer-widget boots hidden and shows only the mini
     * prayer widget (used by the autostart entry when only the widget is
     * enabled at login). */
    const widgetRequested = process.argv.includes('--prayer-widget');
    /* Rukn 1.1.13: --notify-event <id> delivers ONE scheduled event
     * (adhan / wird / ...) and quits — used by external launchers such
     * as the background helper or a Task Scheduler entry. Always hidden. */
    const notifyEventIdx = process.argv.indexOf('--notify-event');
    const notifyEventId = notifyEventIdx >= 0 ? String(process.argv[notifyEventIdx + 1] || '') : '';
    const startHidden = process.argv.includes('--hidden') || settings.get().startHidden === true || widgetRequested || Boolean(notifyEventId);
    if (!startHidden) {
        win = createMainWindow({ preloadPath, dark: settings.get().dark_mode, canUseLocation });
    } else {
        /* create hidden window so IPC + audio work, shown later by tray */
        win = createMainWindow({ preloadPath, dark: settings.get().dark_mode, canUseLocation });
        win.hide();
    }
    attachWindowHandlers(win);

    if (widgetRequested) {
        setTimeout(() => { try { createWidget(); } catch (e) { logger.error('widget autostart failed', { error: e.message }); } }, 800);
    }

    win.once('ready-to-show', () => {
        setTimeout(() => {
            if (!startHidden) win.show();
        }, 400);
    });

    /* notifications + adhan — created before IPC so settings changes can
     * re-arm the schedulers */
    const customContent = new CustomContentService();
    customContent.load();
    /* Rukn 1.1.8: books (user files + downloads) and durable reader state. */
    const books = new BooksService(customContent);
    /* Rukn 1.1.16: Google Drive for owner-uploaded books (reads the
     * owner's Drive client id from settings). */
    const drive = new DriveService({ settings });
    const readerState = new ReaderStateService(path.join(USER_DATA_DIR, 'reader-state.json'));
    readerState.load();
    /* Rukn 1.1.10: hide/unhide (NO-DELETE RULE — nothing is deleted,
     * hidden items live in USER_DATA_DIR/hidden.json). */
    const hidden = new HiddenService();
    const notifications = new NotificationService({ settings, getWin, customContent, hidden });
    notifications.start();

    /* Rukn 1.1.13: write the 48 h background schedule (prayer + adhkar
     * + wird + surah) so the helper can fire while the app is closed.
     * Re-written on boot and on every notification-setting change (see
     * app.ipc) and whenever the khatmah plan is mirrored. Offline-first:
     * prayer times come from the stored coordinates, no network. */
    const refreshBackgroundSchedule = () => {
        try {
            const s = settings.get();
            const tomorrow = new Date(Date.now() + 86_400_000);
            const days = [];
            for (const at of [undefined, tomorrow]) {
                const instants = prayer.targets(s, at);
                if (instants && !instants.error) days.push({ instants });
            }
            const res = writeScheduleFile({
                settings: s,
                plan: readKhatmahMirror(USER_DATA_DIR),
                days,
                userDataDir: USER_DATA_DIR,
            });
            if (!res.ok) logger.warn('background schedule write failed', { error: res.error });
        } catch (e) {
            logger.warn('background schedule refresh failed', { error: e.message });
        }
    };
    refreshBackgroundSchedule();

    /* Rukn 1.1.13: single-event delivery, then quit. The window stays
     * hidden; the OS notification (+ adhan sound, per the adhan mode)
     * is the whole point of this launch. */
    if (notifyEventId) {
        setTimeout(() => {
            try {
                const res = notifications.fireScheduledEvent(notifyEventId);
                logger.info('notify-event delivery', { id: notifyEventId, ok: res.ok, key: res.key || res.error });
            } catch (e) {
                logger.warn('notify-event failed', { error: e.message });
            }
            setTimeout(() => { app.isQuiting = true; app.quit(); }, 12_000);
        }, 1500);
    }

    /* Rukn 1.1.6: periodic pop-up notifications (adhkar / duas rotation). */
    const popup = new PopupService({ settings, getWin, customContent, hidden });
    popup.start();

    /* Rukn 1.1.13 (tray): a pause survives restarts — if the user paused
     * from the tray menu before quitting, the timers stay stopped after
     * the next boot until they resume. */
    if (settings.get().notifications_paused === true) {
        notifications.setPaused(true);
        popup.setPaused(true);
    }

    /* update checker — silent, at most once a day, never nags.
     * Rukn 1.1.13 (update icon + worker 6): the check runs on startup
     * AND periodically while the app runs (setInterval below, same
     * 24 h throttle — the interval is cheap because runUpdateCheck
     * returns early until 24 h have passed since the last check).
     * The result is pushed on 'updates:available' in BOTH cases: when
     * an update exists the modal/icon react, and when none exists the
     * renderer learns the up-to-date state for the sidebar icon instead
     * of staying "unknown". A permanently dismissed version is still
     * never pushed (the icon keeps its last quiet state). */
    const updates = new UpdateService();
    const UPDATE_CHECK_INTERVAL_MS = BACKGROUND_CHECK_INTERVAL_MS;
    const runUpdateCheck = async () => {
        const s = settings.get();
        if (s.update_notifications === false) return;
        const last = s.last_update_check ? new Date(s.last_update_check).getTime() : 0;
        if (Date.now() - last < UPDATE_CHECK_INTERVAL_MS) return;
        settings.set('last_update_check', new Date().toISOString());
        const res = await updates.check().catch(() => null);
        if (!res) return;
        const w = getWin();
        if (!w || w.isDestroyed()) return;
        if (!res.updateAvailable) {
            w.webContents.send('updates:available', res);
            return;
        }
        if (res.latestVersion === settings.get().update_dismissed_version) return;
        w.webContents.send('updates:available', res);
    };
    setTimeout(runUpdateCheck, 8000);
    setInterval(runUpdateCheck, UPDATE_CHECK_INTERVAL_MS);

    /* IPC */
    registerIpc({ library, settings, getWin, notifications, updates, getWidget: getPrayerWidget, createWidget, popup, customContent, books, readerState, hidden, audioPlayback, onTrayRefresh: () => refreshTrayNow(), drive });

    /* Rukn 1.1.13: tray + background-wird IPC (tray-specific channels;
     * app.ipc owns the settings channels). */
    ipcMain.handle('tray:show', () => { showMainWindow(); return true; });
    ipcMain.handle('tray:hide', () => { const w = getWin(); if (w && !w.isDestroyed()) w.hide(); return true; });
    ipcMain.handle('tray:quit', () => { app.isQuiting = true; app.quit(); return true; });
    ipcMain.handle('tray:prayer-today', () => prayer.times(settings.get()));
    /* Re-apply the login/autostart entry (its --hidden flag follows
     * minimize_to_tray, which app.ipc does not know about). */
    ipcMain.handle('tray:apply-autostart', () => {
        try {
            return applyAutostart(settings.get(), { setLoginItem: (opts) => app.setLoginItemSettings(opts) });
        } catch (e) {
            return { ok: false, error: String(e && e.message || e) };
        }
    });
    /* Daily wird reminder, reported by the renderer from the khatmah
     * plan — main persists + schedules it, so it fires from the tray
     * even when the window is closed. */
    ipcMain.handle('wird:reminder-state', (_event, state) => notifications.setWirdReminder(state || {}));
    ipcMain.handle('wird:reminder-get', () => notifications.getWirdReminder());

    /* Rukn 1.1.13: system tray — gold icon, Arabic menu (فتح رُكن /
     * مواقيت صلاة اليوم / إنهاء رُكن), plus the 1.1.11 audio section
     * while course audio plays. If the platform has no tray, trayApi
     * stays null and closing the window quits the app as before — the
     * app never lingers invisible. */
    /* Rukn 1.1.13 (tray): live tray status — next prayer + countdown +
     * today's wird, from the same buildTrayStatus() the Settings page
     * uses, so the tray never disagrees with the app. */
    const computeTrayStatus = () => {
        let times = null;
        try { times = prayer.times(settings.get()); } catch (_) { times = null; }
        return buildTrayStatus({
            times,
            plan: readKhatmahMirror(USER_DATA_DIR),
            paused: settings.get().notifications_paused === true,
            audio: audioPlayback.get(),
        });
    };
    refreshTrayNow = () => {
        try { if (trayApi) trayApi.rebuild(); } catch (_) { /* tray gone */ }
    };
    const toggleTrayPause = () => {
        const next = settings.get().notifications_paused !== true;
        settings.set('notifications_paused', next);
        if (notifications) notifications.setPaused(next);
        if (popup) popup.setPaused(next);
        /* The pause also empties the closed-app helper's schedule (see
         * background-schedule.js), so nothing fires while fully closed. */
        refreshBackgroundSchedule();
        refreshTrayNow();
        logger.info(next ? 'notifications paused from tray' : 'notifications resumed from tray');
    };
    try {
        trayApi = createTray({
            electron: { Tray, Menu, nativeImage },
            iconsDir: ICONS_DIR,
            getAudioState: () => audioPlayback.get(),
            getPrayerTimes: () => prayer.times(settings.get()),
            getStatus: computeTrayStatus,
            onTogglePause: toggleTrayPause,
            onOpenPage: (route) => showMainWindow(route),
            onShow: () => showMainWindow(),
            onOpenPrayer: () => openPrayer(),
            onQuit: () => { app.isQuiting = true; app.quit(); },
            onAudioControl: (action) => {
                const w = getWin();
                if (w && !w.isDestroyed() && w.webContents) w.webContents.send('courses:audio-control', { action });
            },
        });
    } catch (e) {
        trayApi = null;
        logger.error('system tray unavailable — close will quit the app', { error: e.message });
    }
    audioPlayback.onChange(() => { if (trayApi) trayApi.rebuild(); });
    if (trayApi) {
        /* Live status: the countdown ticks every 30 s (cheap — one
         * prayer computation + one small file read). Not unref'd on
         * purpose: the tray-resident app must stay alive while hidden. */
        setInterval(refreshTrayNow, 30_000);
        /* First-run explanation, once: a tray balloon (best-effort —
         * Linux desktops often ignore balloons) plus the permanent
         * explanation in Settings → «أيقونة العلبة وبدء التشغيل». */
        if (settings.get().tray_intro_seen !== true) {
            trayApi.showBalloon({
                title: 'رُكن يعمل في الخلفية',
                content: 'أغلق النافذة وسيبقى رُكن في شريط النظام — اضغط على الأيقونة لفتحه، ومن قائمتها توقف التنبيهات أو تنهي التطبيق.',
            });
            settings.set('tray_intro_seen', true);
        }
    }

    /* Rukn 1.1.5: login/autostart entry — XDG .desktop on Linux (with the
     * --prayer-widget flag when only the mini widget should start),
     * app.setLoginItemSettings on Windows/macOS. Applied at boot and
     * re-applied whenever an autostart setting changes (see app.ipc). */
    try {
        applyAutostart(settings.get(), { setLoginItem: (opts) => app.setLoginItemSettings(opts) });
    } catch (_) { /* autostart not available */ }

    /* notifications + adhan */
    app.on('second-instance', (_event, argv) => {
        if (Array.isArray(argv) && argv.includes('--prayer-widget')) {
            try { createWidget(); } catch (_) { /* ignore */ }
            return;
        }
        showMainWindow();
    });

    app.on('window-all-closed', () => {
        /* Rukn 1.1.13: with tray mode the app stays alive in the tray
         * when the window closes — the main-process schedulers
         * (notifications + adhan + wird) keep firing from the
         * background. Quitting happens only on an explicit quit. */
        if (!app.isQuiting && trayApi && shouldMinimizeToTray(settings.get(), audioPlayback.get())) {
            logger.info('window closed — app stays alive in the system tray');
            return;
        }
        notifications.stop();
        app.quit();
    });

    app.on('before-quit', () => {
        app.isQuiting = true;
        /* Rukn 1.1.13 (tray): destroy the icon so no stale icon is left
         * behind on the panel (Linux). */
        try { destroyTray(); } catch (_) { /* already gone */ }
    });

    /* activate (macOS) */
    app.on('activate', () => {
        showMainWindow();
    });

    /* protocol (after ready) */
    logger.info('Boot complete', { version: app.getVersion(), hidden: startHidden });
}
