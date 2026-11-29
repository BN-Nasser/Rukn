/* RUKN — secure desktop app.
 * Boot: services → window → IPC → background work (snapshot restore).
 * Everything is local-first; network is used only for audio and library updates. */

import { app, Tray, Menu, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import logger from './core/logger.mjs';
import { App_Path, ICONS_DIR, USER_DATA_DIR } from './core/paths.mjs';
import SettingsService from './services/settings.service.mjs';
import LibraryService from './services/library.service.mjs';
import UpdateService from './services/updates.service.mjs';
import { read as readDataset } from './services/data.service.mjs';
import { NotificationService } from './services/notifications.service.mjs';
import CustomContentService from './services/custom-content.service.mjs';
import BooksService from './services/books.service.mjs';
import ReaderStateService from './services/reader-state.service.mjs';
import HiddenService from './services/hidden.service.mjs';
import { AudioPlaybackService } from './services/audio-playback.service.mjs';
import { PopupService } from './services/popup.service.mjs';
import { initRendererProtocol, createMainWindow, getMainWindow } from './window/main-window.mjs';
import { createPrayerWidget, getPrayerWidget } from './window/prayer-widget.mjs';
import { applyAutostart } from './services/autostart.service.mjs';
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
            for (const name of ['tafseerMouaser', 'quran', 'radio']) {
                try { readDataset(name); } catch (_) { /* optional dataset */ }
            }
        } catch (e) {
            logger.warn('dataset warmup failed', { error: e.message });
        }
    }, 2500);

    let win = null;
    const getWin = () => getMainWindow();
    const preloadPath = path.join(import.meta.dirname, 'preload.cjs');
    /* Rukn 1.1.5: geolocation is allowed only when the user granted it in
     * Rukn's own permission dialog (settings.location_permission). */
    const canUseLocation = () => settings.get().location_permission === 'granted';
    const createWidget = () => createPrayerWidget({ preloadPath, settings, dark: settings.get().dark_mode });

    /* Rukn 1.1.5: --prayer-widget boots hidden and shows only the mini
     * prayer widget (used by the autostart entry when only the widget is
     * enabled at login). */
    const widgetRequested = process.argv.includes('--prayer-widget');
    const startHidden = process.argv.includes('--hidden') || settings.get().startHidden === true || widgetRequested;
    if (!startHidden) {
        win = createMainWindow({ preloadPath, dark: settings.get().dark_mode, canUseLocation });
    } else {
        /* create hidden window so IPC + audio work, shown later by tray */
        win = createMainWindow({ preloadPath, dark: settings.get().dark_mode, canUseLocation });
        win.hide();
    }

    if (widgetRequested) {
        setTimeout(() => { try { createWidget(); } catch (e) { logger.error('widget autostart failed', { error: e.message }); } }, 800);
    }

    win.once('ready-to-show', () => {
        setTimeout(() => {
            if (!startHidden) win.show();
        }, 400);
    });

    win.on('minimize', () => { if (settings.get().minimizeToPanel === true) win.hide(); });
    /* Rukn 1.1.11: background audio — while course audio is playing and
     * the user enabled background audio, closing the window hides the
     * app to the system tray instead of quitting, so the audio keeps
     * playing. An explicit Quit (tray menu / before-quit) still quits. */
    win.on('close', (e) => {
        if (!app.isQuiting && settings.get().courses_background_audio === true && audioPlayback.get().playing) {
            e.preventDefault();
            win.hide();
            logger.info('background audio playing — window hid to tray instead of quitting');
        }
    });
    win.on('closed', () => { app.quit(); });

    /* notifications + adhan — created before IPC so settings changes can
     * re-arm the schedulers */
    const customContent = new CustomContentService();
    customContent.load();
    /* Rukn 1.1.8: books (user files + downloads) and durable reader state. */
    const books = new BooksService(customContent);
    const readerState = new ReaderStateService(path.join(USER_DATA_DIR, 'reader-state.json'));
    readerState.load();
    /* Rukn 1.1.10: hide/unhide (NO-DELETE RULE — nothing is deleted,
     * hidden items live in USER_DATA_DIR/hidden.json). */
    const hidden = new HiddenService();
    const notifications = new NotificationService({ settings, getWin, customContent, hidden });
    notifications.start();

    /* Rukn 1.1.6: periodic pop-up notifications (adhkar / duas rotation). */
    const popup = new PopupService({ settings, getWin, customContent, hidden });
    popup.start();

    /* update checker — silent, at most once every 6 hours, never nags */
    const updates = new UpdateService();
    const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
    setTimeout(async () => {
        const s = settings.get();
        if (s.update_notifications === false) return;
        const last = s.last_update_check ? new Date(s.last_update_check).getTime() : 0;
        if (Date.now() - last < UPDATE_CHECK_INTERVAL_MS) return;
        settings.set('last_update_check', new Date().toISOString());
        const res = await updates.check().catch(() => null);
        if (!res || !res.updateAvailable) return;
        if (res.latestVersion === settings.get().update_dismissed_version) return;
        const w = getWin();
        if (w && !w.isDestroyed()) w.webContents.send('updates:available', res);
    }, 8000);

    /* IPC */
    registerIpc({ library, settings, getWin, notifications, updates, getWidget: getPrayerWidget, createWidget, popup, customContent, books, readerState, hidden, audioPlayback });
    const icon = nativeImage.createFromPath(path.join(ICONS_DIR, 'icon.png'));
    const tray = new Tray(icon);
    /* Rukn 1.1.11: dynamic tray menu. While course audio plays it shows
     * the episode + play/pause/stop controls (Linux tray + Windows
     * notification area alike); otherwise the plain show/quit menu. */
    const rebuildTrayMenu = () => {
        const st = audioPlayback.get();
        const w = getWin();
        const sendControl = (action) => {
            if (w && !w.isDestroyed() && w.webContents) w.webContents.send('courses:audio-control', { action });
        };
        const items = [];
        if (st.playing && st.title) {
            items.push({ label: `يعمل الآن: ${st.title}`, enabled: false });
            items.push({ label: 'إيقاف مؤقت', click: () => sendControl('toggle') });
            items.push({ label: 'إيقاف التشغيل', click: () => sendControl('stop') });
            items.push({ type: 'separator' });
        }
        items.push({ label: 'عرض / إخفاء التطبيق', click: () => (getWin()?.isVisible() ? getWin()?.hide() : getWin()?.show()) });
        items.push({ label: 'إغلاق', click: () => { app.isQuiting = true; app.quit(); } });
        tray.setContextMenu(Menu.buildFromTemplate(items));
        tray.setToolTip(st.playing && st.title ? `رُكن — يعمل الآن: ${st.title}` : 'رُكن');
    };
    audioPlayback.onChange(rebuildTrayMenu);
    rebuildTrayMenu();
    tray.on('click', () => {
        const w = getWin();
        if (!w) return;
        w.isVisible() ? w.hide() : w.show();
    });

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
        const w = getWin();
        if (w) { w.show(); if (w.isMinimized()) w.restore(); w.focus(); }
    });

    app.on('window-all-closed', () => {
        notifications.stop();
        app.quit();
    });

    app.on('before-quit', () => {
        app.isQuiting = true;
    });

    /* activate (macOS) */
    app.on('activate', () => {
        if (getWin() === null) {
            createMainWindow({ preloadPath: path.join(import.meta.dirname, 'preload.cjs'), dark: settings.get().dark_mode, canUseLocation: () => settings.get().location_permission === 'granted' });
        }
    });

    /* protocol (after ready) */
    logger.info('Boot complete', { version: app.getVersion(), hidden: startHidden });
}
