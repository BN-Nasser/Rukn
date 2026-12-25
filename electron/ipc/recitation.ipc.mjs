/* Recitation playlists IPC: local audio files for تاب التلاوة.
 * The renderer stores only a path reference (never copies silently);
 * copying into the Rukn library is an explicit user choice. Missing
 * files are reported honestly so the UI can mark them unavailable
 * and offer re-linking instead of breaking the playlist. */

import { dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { handle, str } from './helpers.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import logger from '../core/logger.mjs';

export const AUDIO_EXTS = ['mp3', 'm4a', 'aac', 'opus', 'ogg', 'oga', 'wav', 'flac', 'webm'];
const MAX_FILES = 500;
const MAX_DEPTH = 4;

const isAudio = (file) => AUDIO_EXTS.includes(path.extname(String(file)).slice(1).toLowerCase());

function describe(file) {
    try {
        const st = fs.statSync(file);
        return {
            path: file,
            name: path.basename(file).replace(/\.[^.]+$/, ''),
            size: st.size,
            exists: st.isFile(),
        };
    } catch (_) {
        return { path: file, name: path.basename(String(file)).replace(/\.[^.]+$/, ''), size: 0, exists: false };
    }
}

function scanFolder(dir, depth = 0, out = []) {
    if (depth > MAX_DEPTH || out.length >= MAX_FILES) return out;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
    entries.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    for (const entry of entries) {
        if (out.length >= MAX_FILES) break;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scanFolder(full, depth + 1, out);
        else if (entry.isFile() && isAudio(full)) out.push(full);
    }
    return out;
}

export function registerRecitationIpc({ getWin }) {
    const pick = async (options) => {
        const win = getWin();
        const res = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, options)
            : await dialog.showOpenDialog(options);
        return res;
    };

    handle('recitation:pickFiles', async () => {
        const res = await pick({
            title: 'اختر ملفات صوتية لقائمة التلاوة',
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'ملفات صوتية', extensions: AUDIO_EXTS },
                { name: 'الكل', extensions: ['*'] },
            ],
        });
        if (res.canceled || !res.filePaths?.length) return { canceled: true, files: [] };
        return { canceled: false, files: res.filePaths.filter(isAudio).slice(0, MAX_FILES).map(describe) };
    });

    handle('recitation:pickFolder', async () => {
        const res = await pick({
            title: 'اختر مجلدًا صوتيًا لقائمة التلاوة',
            properties: ['openDirectory'],
        });
        if (res.canceled || !res.filePaths?.[0]) return { canceled: true, files: [] };
        const files = scanFolder(res.filePaths[0]).map(describe);
        return { canceled: false, folder: res.filePaths[0], files, truncated: files.length >= MAX_FILES };
    });

    /* Existence/size for stored references (missing-file detection). */
    handle('recitation:stat', (paths) => {
        const list = (Array.isArray(paths) ? paths : []).slice(0, MAX_FILES);
        return list.map((p) => describe(str(p, 4096)));
    }, { rateLimit: false });

    /* Explicit opt-in copy into <userData>/recitation-library so the
     * playlist survives the original file moving. Returns the new
     * references plus total bytes copied (shown to the user). */
    handle('recitation:copyIntoLibrary', async (paths) => {
        const list = (Array.isArray(paths) ? paths : []).slice(0, MAX_FILES)
            .map((p) => str(p, 4096)).filter((p) => p && isAudio(p) && fs.existsSync(p));
        const dir = path.join(USER_DATA_DIR, 'recitation-library');
        fs.mkdirSync(dir, { recursive: true });
        const files = [];
        let bytes = 0;
        for (const src of list) {
            const ext = path.extname(src);
            const base = path.basename(src, ext).replace(/[/\\?%*:|"<>]/g, ' ').trim() || 'audio';
            let dest = path.join(dir, `${base}${ext}`);
            let n = 2;
            while (fs.existsSync(dest) && fs.statSync(dest).size !== fs.statSync(src).size) {
                dest = path.join(dir, `${base} (${n})${ext}`);
                n += 1;
            }
            if (!fs.existsSync(dest)) {
                await fs.promises.copyFile(src, dest);
                bytes += fs.statSync(dest).size;
            }
            files.push({ ...describe(dest), sourcePath: src });
        }
        logger.info('recitation files copied into library', { count: files.length, bytes });
        return { files, bytes, folder: dir };
    });
}
