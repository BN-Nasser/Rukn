/* Downloads IPC: course downloads through the Tuneget engine.
 * Thin layer over DownloadsService — validation/sanitizing here,
 * all state and queue logic in the service. The service snapshot is
 * pushed to the renderer as 'downloads:changed' on every change
 * (including progress ticks), so the UI never polls.
 *
 * Channels:
 *   downloads:list          → snapshot { jobs, index, folder, usage, engine }
 *   downloads:info          (url) → engine info + qualityOptions
 *   downloads:enqueue       (items, opts) → { added, skipped, rejected }
 *   downloads:pause|resume|cancel|retry  (id) → snapshot
 *   downloads:remove        (id, { deleteFile }) → snapshot
 *   downloads:clearFinished () → snapshot
 *   downloads:chooseFolder  () → { canceled, folder, snapshot }
 *   downloads:openFolder    () → { ok, folder }
 *   downloads:reveal        (filePath | jobId) → { ok, file } */

import { dialog, shell } from 'electron';
import fs from 'node:fs';
import { handle, str } from './helpers.mjs';

const MAX_ITEMS = 500;

/* Only known fields cross into the service, strings capped. */
function sanitizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
        key: str(raw.key, 500),
        title: str(raw.title, 500),
        thumbnail: str(raw.thumbnail, 2048) || null,
        source: str(raw.source, 50),
        url: str(raw.url, 4096),
        courseTitle: str(raw.courseTitle, 500),
        personName: str(raw.personName, 500),
        mode: str(raw.mode, 20) || undefined,
        quality: str(raw.quality, 20) || undefined,
        afmt: str(raw.afmt, 20) || undefined,
        bitrate: str(raw.bitrate, 20) || undefined,
        formatId: str(raw.formatId, 100) || undefined,
    };
}

function sanitizeOpts(raw) {
    if (!raw || typeof raw !== 'object') return {};
    return {
        mode: str(raw.mode, 20) || undefined,
        quality: str(raw.quality, 20) || undefined,
        afmt: str(raw.afmt, 20) || undefined,
        bitrate: str(raw.bitrate, 20) || undefined,
        formatId: str(raw.formatId, 100) || undefined,
        folder: str(raw.folder, 4096) || undefined,
        again: raw.again === false ? false : undefined,
    };
}

export function registerDownloadsIpc({ downloads, getWin, settings }) {
    /* Push every snapshot (queue changes + progress) to the window. */
    downloads.setEmitter((snapshot) => {
        const win = getWin();
        if (win && !win.isDestroyed()) win.webContents.send('downloads:changed', snapshot);
    });

    handle('downloads:list', () => downloads.snapshot(), { rateLimit: false });

    handle('downloads:info', (url) => downloads.info(str(url, 4096)));

    /* Preload sends one wrapped { items, opts } object; accept both
     * that shape and plain (items, opts) so course + recitation
     * downloads share one working channel. */
    handle('downloads:enqueue', (itemsOrWrapped, maybeOpts) => {
        const wrapped = itemsOrWrapped && !Array.isArray(itemsOrWrapped)
            && Array.isArray(itemsOrWrapped.items);
        const items = wrapped ? itemsOrWrapped.items : itemsOrWrapped;
        const opts = wrapped ? itemsOrWrapped.opts : maybeOpts;
        const list = (Array.isArray(items) ? items : [items])
            .slice(0, MAX_ITEMS)
            .map(sanitizeItem)
            .filter(Boolean);
        return downloads.enqueue(list, sanitizeOpts(opts));
    });

    /* Queue controls are cheap and user-driven; no rate limit so a
     * pause/resume spree never trips the generic limiter. */
    handle('downloads:pause', (id) => downloads.pause(str(id, 200)), { rateLimit: false });
    handle('downloads:resume', (id) => downloads.resume(str(id, 200)), { rateLimit: false });
    handle('downloads:cancel', (id) => downloads.cancel(str(id, 200)), { rateLimit: false });
    handle('downloads:retry', (id) => downloads.retry(str(id, 200)), { rateLimit: false });
    handle('downloads:remove', (idOrWrapped, maybeOpts) => {
        const wrapped = idOrWrapped && typeof idOrWrapped === 'object';
        const id = wrapped ? idOrWrapped.id : idOrWrapped;
        const opts = wrapped ? idOrWrapped : maybeOpts;
        return downloads.remove(str(id, 200), {
            deleteFile: Boolean(opts && opts.deleteFile === true),
        });
    }, { rateLimit: false });
    handle('downloads:clearFinished', () => downloads.clearFinished(), { rateLimit: false });

    /* User-chosen download folder, persisted in settings so the
     * service's getFolder finds it on the next launch. */
    handle('downloads:chooseFolder', async () => {
        const win = getWin();
        const current = downloads.snapshot().folder;
        const options = {
            title: 'اختر مجلد تحميل المحاضرات',
            properties: ['openDirectory', 'createDirectory'],
            ...(current ? { defaultPath: current } : {}),
        };
        const res = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, options)
            : await dialog.showOpenDialog(options);
        if (res.canceled || !res.filePaths || !res.filePaths[0]) {
            return { canceled: true, folder: current, snapshot: downloads.snapshot() };
        }
        const folder = res.filePaths[0];
        if (settings) settings.set('courses_download_folder', folder);
        const snapshot = downloads.setFolderPath(folder);
        return { canceled: false, folder, snapshot };
    });

    handle('downloads:openFolder', async () => {
        const folder = downloads.snapshot().folder;
        if (!folder) return { ok: false, folder: null };
        const error = await shell.openPath(folder);
        return { ok: !error, folder, ...(error ? { error } : {}) };
    });

    /* Reveal a downloaded file in the OS file manager. Accepts the
     * file path itself or a job id (resolved through the snapshot). */
    handle('downloads:reveal', (fileOrId) => {
        const value = str(fileOrId, 4096);
        let file = value && fs.existsSync(value) ? value : null;
        if (!file) {
            const job = downloads.snapshot().jobs.find((j) => j.id === value);
            if (job && job.file && fs.existsSync(job.file)) file = job.file;
        }
        if (!file) return { ok: false, file: null };
        shell.showItemInFolder(file);
        return { ok: true, file };
    }, { rateLimit: false });
}
