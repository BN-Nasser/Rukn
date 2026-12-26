/* RUKN — secure desktop app.
 * Boot: services → window → IPC → background work (snapshot restore).
 * Everything is local-first; network is used only for audio and library updates. */

import { app, Tray, Menu, nativeImage, globalShortcut } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import logger from './core/logger.mjs';
import { App_Path, ICONS_DIR, USER_DATA_DIR, QCF_PACK_DIR } from './core/paths.mjs';
import SettingsService from './services/settings.service.mjs';
import LibraryService from './services/library.service.mjs';
import UpdateService from './services/updates.service.mjs';
import { shouldCheck, isSuppressed } from '../renderer/src/lib/update-core.js';
import DownloadsService from './services/downloads.service.mjs';
import { resolveEngine } from './services/engine-resolver.mjs';
import { Notification } from 'electron';
import { read as readDataset } from './services/data.service.mjs';
import { NotificationService } from './services/notifications.service.mjs';
import { initRendererProtocol, createMainWindow, getMainWindow } from './window/main-window.mjs';
import { registerIpc } from './ipc/index.mjs';
import WidgetsService from './services/widgets.service.mjs';
import { QcfPackService } from './services/qcf-pack.service.mjs';
import { BooksService } from './services/books.service.mjs';
import { initWidgetWindows, restoreWidgetWindows, setWidgetsQuitting } from './window/widget-window.mjs';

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

    const startHidden = process.argv.includes('--hidden') || settings.get().startHidden === true;
    if (!startHidden) {
        win = createMainWindow({ preloadPath: path.join(import.meta.dirname, 'preload.cjs'), dark: settings.get().dark_mode });
    } else {
        /* create hidden window so IPC + audio work, shown later by tray */
        win = createMainWindow({ preloadPath: path.join(import.meta.dirname, 'preload.cjs'), dark: settings.get().dark_mode });
        win.hide();
    }

    win.once('ready-to-show', () => {
        setTimeout(() => {
            if (!startHidden) win.show();
        }, 400);
    });

    win.on('minimize', () => { if (settings.get().minimizeToPanel === true) win.hide(); });
    /* Close-to-tray (default ON, switchable in Settings): closing the
     * window hides it and playback continues in the tray; the real
     * exit is «الخروج من رُكن» in the tray menu, which stops audio.
     * Same behaviour on Windows and Linux. */
    win.on('close', (event) => {
        const cfg = settings.get();
        if (!app.isQuiting && cfg.player_background !== false && cfg.player_close_to_tray !== false) {
            event.preventDefault();
            win.hide();
            logger.info('Window hidden to tray (playback continues)');
        }
    });
    win.on('closed', () => { if (!app.isQuiting) app.quit(); });

    /* notifications + adhan — created before IPC so settings changes can
     * re-arm the schedulers */
    const notifications = new NotificationService({ settings, getWin });
    notifications.start();

    /* In-app updates: check on launch, then re-evaluate hourly against the
     * user's cadence (Settings > البيانات > التحديثات, default daily).
     * Silent offline, never nags: skipped versions and "remind me later"
     * are honoured, and each version sends at most one outside-the-app
     * notification. When the window is visible the premium dialog opens
     * directly; in the tray/background a system notification appears and
     * clicking it opens the app on the update dialog. */
    const updates = new UpdateService();
    const showUpdateDialog = (res) => {
        const w = getWin();
        if (!w || w.isDestroyed()) return;
        if (w.isMinimized()) w.restore();
        w.show(); w.focus();
        w.webContents.send('updates:available', res);
    };
    const autoUpdateCheck = async (force = false) => {
        const s = settings.get();
        if (!shouldCheck({
            enabled: s.update_notifications !== false,
            lastCheck: s.last_update_check,
            intervalHours: s.update_check_interval_hours,
            force,
        })) return null;
        const res = await updates.check().catch(() => null);
        settings.set('last_update_check', new Date().toISOString());
        if (!res || !res.updateAvailable) return res;
        const cfg = settings.get();
        if (!force && isSuppressed({
            version: res.latestVersion,
            dismissedVersion: cfg.update_dismissed_version,
            remindAfter: cfg.update_remind_after,
        })) return res;
        const w = getWin();
        const visible = Boolean(w && !w.isDestroyed() && w.isVisible() && !w.isMinimized());
        if (visible || force) {
            showUpdateDialog(res);
        } else if (cfg.update_last_notified_version !== res.latestVersion) {
            settings.set('update_last_notified_version', res.latestVersion);
            try {
                if (Notification.isSupported()) {
                    const n = new Notification({
                        title: 'يتوفر تحديث جديد لرُكن',
                        body: `الإصدار v${res.latestVersion} جاهز — اضغط للتحديث من داخل التطبيق`,
                    });
                    n.on('click', () => showUpdateDialog(res));
                    n.show();
                }
            } catch (_) { /* notifications are optional */ }
        }
        return res;
    };
    setTimeout(() => { autoUpdateCheck().catch(() => {}); }, 8000);
    setInterval(() => { autoUpdateCheck().catch(() => {}); }, 60 * 60 * 1000);

    /* course downloads: Tuneget engine sidecar (features only) */
    const downloads = new DownloadsService({
        dataDir: path.join(USER_DATA_DIR, 'downloads'),
        getFolder: () => settings.get().courses_download_folder
            || path.join(app.getPath('downloads'), 'Rukn'),
        setFolder: (folder) => settings.set('courses_download_folder', folder),
        engineResolver: resolveEngine,
        notify: (title) => {
            try {
                if (Notification.isSupported()) {
                    new Notification({ title: 'اكتمل التنزيل', body: String(title || '') }).show();
                }
            } catch (_) { /* optional */ }
        },
    });
    downloads.init().catch((e) => logger.error('Downloads init failed', { error: e.message }));

    /* desktop widgets (Stage 4): per-instance floating windows */
    const widgets = new WidgetsService(path.join(USER_DATA_DIR, 'widgets.json'));
    initWidgetWindows({
        widgets,
        preloadPath: path.join(import.meta.dirname, 'preload.cjs'),
        changed: () => {
            const w = getWin();
            if (w && !w.isDestroyed()) {
                w.webContents.send('widgets:changed', {
                    instances: widgets.list(),
                    restoreOnLaunch: settings.get().widgets_restore_on_launch !== false,
                });
            }
        },
    });

    /* IPC */
    /* QCF V2 mushaf pack (user-downloaded fonts in userData) */
    const qcf = new QcfPackService(QCF_PACK_DIR);
    /* user books: local store (private) + Drive/community via renderer */
    const books = new BooksService(path.join(USER_DATA_DIR, 'user-books'));
    books.init();
    let tray = null;
    let playerState = { title: '', sub: '', playing: false, hasTrack: false, canStep: false };
    registerIpc({ library, settings, getWin, notifications, updates, downloads, widgets, qcf, books, onPlayerState: (state) => updateTrayPlayer(state) });

    /* restore widget windows that were open last session (optional) */
    if (settings.get().widgets_restore_on_launch !== false) {
        setTimeout(() => {
            try { restoreWidgetWindows(); } catch (e) { logger.error('Widget restore failed', { error: e.message }); }
        }, 900);
    }
    /* System tray: always present while the app runs (Windows tray +
     * Linux status area). Playback controls mirror the in-app player;
     * the current item/reciter shows in the menu header and tooltip. */
    const trayIconPath = process.platform === 'win32'
        ? path.join(ICONS_DIR, 'icon.ico')
        : path.join(ICONS_DIR, 'tray-32x32.png');
    let trayIcon = nativeImage.createFromPath(trayIconPath);
    if (trayIcon.isEmpty()) trayIcon = nativeImage.createFromPath(path.join(ICONS_DIR, 'icon.png'));
    if (process.platform !== 'win32' && !trayIcon.isEmpty()) {
        trayIcon = trayIcon.resize({ width: 22, height: 22 });
    }
    tray = new Tray(trayIcon);
    const showApp = (route) => {
        const w = getWin();
        if (!w || w.isDestroyed()) return;
        if (w.isMinimized()) w.restore();
        w.show(); w.focus();
        if (route) w.webContents.send('navigate', route);
    };
    const playerCommand = (cmd) => {
        const w = getWin();
        if (w && !w.isDestroyed()) w.webContents.send('player:command', cmd);
    };
    const rebuildTrayMenu = () => {
        if (!tray) return;
        const nowPlaying = playerState.hasTrack
            ? [playerState.title, playerState.sub].filter(Boolean).join(' — ')
            : 'لا يوجد تشغيل الآن';
        tray.setToolTip(playerState.hasTrack ? `رُكن — ${nowPlaying}` : 'رُكن');
        tray.setContextMenu(Menu.buildFromTemplate([
            { label: 'فتح رُكن', click: () => showApp() },
            { label: nowPlaying, enabled: false },
            { type: 'separator' },
            {
                label: playerState.playing ? 'إيقاف مؤقت' : 'تشغيل',
                enabled: playerState.hasTrack,
                click: () => playerCommand('toggle'),
            },
            { label: 'التالي', enabled: playerState.hasTrack && playerState.canStep, click: () => playerCommand('next') },
            { label: 'السابق', enabled: playerState.hasTrack && playerState.canStep, click: () => playerCommand('prev') },
            { label: 'إيقاف', enabled: playerState.hasTrack, click: () => playerCommand('stop') },
            { type: 'separator' },
            { label: 'فتح رُكن', click: () => showApp() },
            { label: 'فتح التلاوة', click: () => showApp('/recitation') },
            { label: 'استوديو الويدجتات', click: () => showApp('/widgets') },
            { label: 'التحقق من التحديثات', click: () => { autoUpdateCheck(true).catch(() => {}); } },
            { label: 'استعادة الويدجتات', click: () => { try { restoreWidgetWindows(); } catch (_) { /* optional */ } } },
            { type: 'separator' },
            {
                label: 'الخروج من رُكن',
                click: () => { app.isQuiting = true; app.quit(); },
            },
        ]));
    };
    function updateTrayPlayer(state) {
        playerState = {
            title: String(state.title || '').slice(0, 160),
            sub: String(state.sub || '').slice(0, 160),
            playing: Boolean(state.playing),
            hasTrack: Boolean(state.hasTrack),
            canStep: Boolean(state.canStep),
        };
        rebuildTrayMenu();
    }
    rebuildTrayMenu();
    tray.on('click', () => showApp());
    tray.on('double-click', () => showApp());
    tray.on('right-click', () => tray.popUpContextMenu());

    /* Hardware media keys (optional, on by default). Chromium's
     * MediaSession covers SMTC/MPRIS; these global shortcuts are the
     * fallback when the window is hidden in the tray. */
    const registerMediaKeys = () => {
        try { globalShortcut.unregisterAll(); } catch (_) { /* noop */ }
        if (settings.get().player_media_keys === false) return;
        const bindings = [
            ['MediaPlayPause', 'toggle'],
            ['MediaNextTrack', 'next'],
            ['MediaPreviousTrack', 'prev'],
            ['MediaStop', 'stop'],
        ];
        for (const [key, cmd] of bindings) {
            try { globalShortcut.register(key, () => playerCommand(cmd)); } catch (_) { /* key taken */ }
        }
    };
    registerMediaKeys();

    /* login item (non-Linux) */
    if (process.platform !== 'linux') {
        try {
            app.setLoginItemSettings({
                openAtLogin: settings.get().autostart === true,
                args: settings.get().startHidden === true ? ['--hidden'] : [],
            });
        } catch (_) { /* login item not available */ }
    }

    /* notifications + adhan */
    app.on('second-instance', () => {
        const w = getWin();
        if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
    });

    app.on('window-all-closed', () => {
        /* Real close (close-to-tray off, or quit from tray): exit.
         * A window hidden in the tray never reaches this handler. */
        notifications.stop();
        app.isQuiting = true;
        app.quit();
    });

    app.on('before-quit', () => {
        app.isQuiting = true;
        setWidgetsQuitting();
        try { globalShortcut.unregisterAll(); } catch (_) { /* noop */ }
    });

    /* activate (macOS) */
    app.on('activate', () => {
        if (getWin() === null) {
            createMainWindow({ preloadPath: path.join(import.meta.dirname, 'preload.cjs'), dark: settings.get().dark_mode });
        }
    });

    /* protocol (after ready) */
    logger.info('Boot complete', { version: app.getVersion(), hidden: startHidden });
}
