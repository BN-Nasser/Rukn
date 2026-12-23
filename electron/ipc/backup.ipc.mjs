/* Backup IPC (Stage 5 §5.1): native folder dialog + save/restore/status.
 * The renderer collects the payload (settings + localStorage stores +
 * bookmarks + widgets); the main process validates (secret scan) and
 * owns the file. Restore returns the payload for the renderer to apply. */

import { dialog } from 'electron';
import { handle } from './helpers.mjs';
import { writeBackup, readBackup, backupStatus } from '../services/backup.service.mjs';

export function registerBackupIpc({ settings, getWin }) {
    handle('backup:status', () => backupStatus(settings.get().backup_folder || ''));

    handle('backup:chooseFolder', async () => {
        const win = getWin();
        const opts = { title: 'اختر مجلد النسخ الاحتياطي', properties: ['openDirectory', 'createDirectory'] };
        const res = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, opts)
            : await dialog.showOpenDialog(opts);
        if (res.canceled || !res.filePaths.length) return { canceled: true, ...backupStatus(settings.get().backup_folder || '') };
        settings.set('backup_folder', res.filePaths[0]);
        return { canceled: false, ...backupStatus(res.filePaths[0]) };
    }, { rateLimit: false });

    handle('backup:save', (payload) => {
        const folder = settings.get().backup_folder || '';
        const out = writeBackup(folder, payload);
        settings.set('backup_last_saved', out.savedAt);
        return { ok: true, ...out, ...backupStatus(folder) };
    }, { rateLimit: false });

    handle('backup:restore', () => {
        const folder = settings.get().backup_folder || '';
        return readBackup(folder);
    }, { rateLimit: false });
}
