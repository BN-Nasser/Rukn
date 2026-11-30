/* Rukn 1.1.16 — Google Drive IPC (owner-uploaded books).
 * The file picker lives here (main process dialog); the upload,
 * download and manifest work lives in DriveService. */

import { ipcMain, dialog } from 'electron';

export function registerDriveIpc({ drive, getWin }) {
    if (!drive) return;
    ipcMain.handle('drive:status', () => drive.status());
    ipcMain.handle('drive:connect', (_e, clientId) => drive.connect(clientId));
    ipcMain.handle('drive:disconnect', () => drive.disconnect());
    /* Public manifest — bundledFileId is the id shipped in
     * renderer/src/lib/drive-books.json ('' until the owner's first
     * upload ships in a release). */
    ipcMain.handle('drive:manifest', (_e, bundledFileId) => drive.fetchManifest(bundledFileId || ''));
    /* Owner picks a book file (PDF/ePub) to upload to his Drive. */
    ipcMain.handle('drive:pick-file', async () => {
        const win = getWin ? getWin() : null;
        const res = await dialog.showOpenDialog(win, {
            title: 'اختر ملف الكتاب',
            filters: [{ name: 'كتب (PDF / ePub)', extensions: ['pdf', 'epub'] }],
            properties: ['openFile'],
        });
        if (res.canceled || !res.filePaths || !res.filePaths.length) return null;
        return res.filePaths[0];
    });
    ipcMain.handle('drive:upload-book', (_e, input) => drive.uploadBook(input || {}));
    ipcMain.handle('drive:download-book', (_e, input) => drive.downloadBook(input || {}));
    ipcMain.handle('drive:open-downloaded', (_e, input) => drive.openDownloaded(input || {}));
}
