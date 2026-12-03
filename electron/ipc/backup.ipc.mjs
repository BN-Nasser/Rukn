/* Rukn 1.1.20 — backup folder IPC: native folder picker + the backup
 * service surface. Errors travel as { ok:false, code, message } so the
 * preload can rebuild the same e.code contract the Android bridge has
 * (ipcRenderer.invoke drops custom error fields). */

import { dialog, ipcMain } from 'electron';
import path from 'node:path';
import { handle } from './helpers.mjs';
import BackupService from '../services/backup.service.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import logger from '../core/logger.mjs';

function wrap(fn) {
    return async (...args) => {
        try { return await fn(...args); }
        catch (e) { return { ok: false, code: (e && e.code) || 'failed', message: String((e && e.message) || e) }; }
    };
}

export function registerBackupIpc({ settings, hidden, readerState, customContent, library, notifications, getWin, appVersion = '' }) {
    const backup = new BackupService({
        userDataDir: USER_DATA_DIR,
        appVersion,
        logger,
        pickDirectory: async () => {
            const win = getWin && getWin();
            const opts = {
                title: 'اختر مجلد النسخ الاحتياطي',
                buttonLabel: 'اختيار',
                properties: ['openDirectory', 'createDirectory'],
            };
            const res = win && !win.isDestroyed()
                ? await dialog.showOpenDialog(win, opts)
                : await dialog.showOpenDialog(opts);
            if (res.canceled || !res.filePaths.length) return { canceled: true };
            const p = res.filePaths[0];
            return { canceled: false, path: p, name: path.basename(p) };
        },
        requestRendererDump: async () => {
            const win = getWin && getWin();
            if (!win || win.isDestroyed()) return {};
            return new Promise((resolve) => {
                const timer = setTimeout(() => resolve({}), 5000);
                const onDump = (event, dump) => {
                    if (event.sender !== win.webContents) return;
                    clearTimeout(timer);
                    resolve(dump && typeof dump === 'object' ? dump : {});
                };
                ipcMain.once('backup:renderer-dump', onDump);
                win.webContents.send('backup:dump-request');
            });
        },
        onRestored: () => {
            /* Re-read every in-memory store from the files restore wrote. */
            try { settings.load(); } catch (e) { logger.warn('backup reload settings failed', { error: String(e) }); }
            try { hidden.load(); } catch (e) { logger.warn('backup reload hidden failed', { error: String(e) }); }
            try { readerState.load(); } catch (e) { logger.warn('backup reload reader-state failed', { error: String(e) }); }
            try { customContent.load(); } catch (e) { logger.warn('backup reload custom-content failed', { error: String(e) }); }
            try { library.store.init(); } catch (e) { logger.warn('backup reload library failed', { error: String(e) }); }
            try { notifications.reload(); } catch (e) { logger.warn('backup reload notifications failed', { error: String(e) }); }
        },
    });

    backup.startWatching();

    handle('backup:state', () => backup.getState());
    handle('backup:pick-folder', wrap(() => backup.pickFolder()));
    handle('backup:set-auto', (opts = {}) => backup.setAuto(opts.on === true));
    handle('backup:forget-folder', () => backup.forgetFolder());
    handle('backup:now', wrap((opts = {}) => backup.backupNow(opts.local || {})));
    handle('backup:auto-save', wrap((opts = {}) => backup.autoSave(opts.local || {})));
    handle('backup:inspect', wrap(() => backup.inspect()));
    handle('backup:restore', wrap((opts = {}) => backup.restore(opts.local || {})));

    return backup;
}
