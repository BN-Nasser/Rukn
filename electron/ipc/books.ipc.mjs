/* User books IPC: local store, file picker, reader bytes/text.
 * The renderer owns metadata + status transitions (books-core.js);
 * main owns the filesystem. Picked files are copied in, never linked,
 * so moving the original cannot break the library. */

import fs from 'node:fs';
import path from 'node:path';
import { dialog } from 'electron';
import { handle } from './helpers.mjs';

const FORMATS = ['pdf', 'epub', 'txt'];
const formatOf = (name) => {
    const ext = String(name || '').split('.').pop().toLowerCase();
    return FORMATS.includes(ext) ? ext : null;
};

export function registerBooksIpc({ books, getWin }) {
    handle('books:list', () => books.list());
    handle('books:upsert', (record) => books.upsert(record || {}));
    handle('books:remove', (id) => books.remove(String(id || '')));
    handle('books:folders:list', () => books.listFolders());
    handle('books:folders:upsert', (folder) => books.upsertFolder(folder || {}));
    handle('books:folders:remove', (id) => books.removeFolder(String(id || '')));

    /* Native picker: returns the chosen file's facts; the copy into
     * the store happens in books:import once metadata is confirmed. */
    handle('books:pick', async () => {
        const win = getWin && getWin();
        const out = await dialog.showOpenDialog(win || undefined, {
            title: 'اختر ملف الكتاب',
            properties: ['openFile'],
            filters: [
                { name: 'كتب (PDF / EPUB / TXT)', extensions: FORMATS },
                { name: 'PDF', extensions: ['pdf'] },
                { name: 'EPUB', extensions: ['epub'] },
                { name: 'نص TXT', extensions: ['txt'] },
            ],
        });
        if (out.canceled || !out.filePaths?.[0]) return { canceled: true };
        const filePath = out.filePaths[0];
        const stat = fs.statSync(filePath);
        return {
            canceled: false,
            path: filePath,
            fileName: path.basename(filePath),
            format: formatOf(filePath),
            sizeBytes: stat.size,
        };
    }, { rateLimit: false });

    handle('books:import', (opts = {}) => books.importFile(
        String(opts.id || ''), String(opts.format || ''), String(opts.path || '')));
    handle('books:write', (opts = {}) => books.writeBytes(
        String(opts.id || ''), String(opts.format || ''), opts.bytes || []));
    handle('books:bytes', (id) => books.readBytes(String(id || '')));
    handle('books:text', async (id) => books.readText(String(id || '')));
}
