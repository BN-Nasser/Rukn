/* Rukn 1.1.8 — Books: user-added book files + on-demand downloads.
 * User PDFs/covers are copied into USER_DATA_DIR/books/user/ (never into
 * the app install, so they survive updates). Built-in book PDFs download
 * from their public source URL into USER_DATA_DIR/books/downloads/<id>/.
 * Pure validation lives in renderer/src/lib/books.js and
 * renderer/src/lib/custom-content.js; this service only does file I/O. */

import fs from 'fs-extra';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR, RESOURCES_DIR } from '../core/paths.mjs';
import { isOnline } from './network.service.mjs';

export const BOOKS_DIR = path.join(USER_DATA_DIR, 'books');
export const USER_BOOKS_DIR = path.join(BOOKS_DIR, 'user');
export const DOWNLOADS_DIR = path.join(BOOKS_DIR, 'downloads');
export const BOOKS_SEED_DIR = path.join(RESOURCES_DIR, 'books-seed');

/* Rukn 1.1.9 — small books that ship pre-downloaded in the app package
 * (resources/books-seed/<id>/<file>), copied to the downloads dir on
 * first run so they open offline. File names must match books.json. */
export const SEED_BOOKS = {
    'arbaeen-nawawi': ['الأربعون النووية بتحقيق الشربيني_text.pdf'],
    'kitab-al-tawhid': ['ilide.info-pr_0adfdc2c1caf8a966d89828e8e865298.pdf'],
};

const MAX_PDF_BYTES = 500 * 1024 * 1024;
const MAX_COVER_BYTES = 10 * 1024 * 1024;
const PDF_EXTS = new Set(['.pdf']);
const COVER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

/* Download one URL to a file, following redirects (archive.org 302s to
 * its content host). Streams to a .part file, then renames. Progress
 * callback receives (receivedBytes, totalBytes|null). */
export function httpDownload(url, dest, { onProgress = () => {}, timeoutMs = 120000 } = {}) {
    return new Promise((resolve, reject) => {
        let redirects = 0;
        const go = (current) => {
            if (redirects > 5) return reject(new Error('too many redirects'));
            const mod = current.startsWith('https') ? https : http;
            const req = mod.get(current, { headers: { 'User-Agent': 'Rukn/1.1.8' } }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    redirects++;
                    const next = new URL(res.headers.location, current).toString();
                    res.resume();
                    go(next);
                    return;
                }
                if (res.statusCode !== 200) {
                    res.resume();
                    return reject(new Error('HTTP ' + res.statusCode));
                }
                const total = Number(res.headers['content-length']) || null;
                const tmp = dest + '.' + crypto.randomBytes(4).toString('hex') + '.part';
                const out = fs.createWriteStream(tmp);
                let received = 0;
                res.on('data', (chunk) => {
                    received += chunk.length;
                    onProgress(received, total);
                });
                res.on('error', (e) => { out.destroy(); fs.removeSync(tmp); reject(e); });
                out.on('error', (e) => { fs.removeSync(tmp); reject(e); });
                out.on('finish', () => {
                    fs.rename(tmp, dest).then(resolve).catch(reject);
                });
                res.pipe(out);
            });
            req.setTimeout(timeoutMs, () => req.destroy(new Error('download timeout')));
            req.on('error', reject);
        };
        go(url);
    });
}

class BooksService {
    constructor(customContent) {
        this.customContent = customContent || null;
    }

    /* --- built-in downloads --- */

    /** Map of bookId → { files: [{ name, bytes }], downloadedAt } for
     * built-in books that have local copies. */
    localState() {
        const out = {};
        try {
            if (!fs.existsSync(DOWNLOADS_DIR)) return out;
            for (const id of fs.readdirSync(DOWNLOADS_DIR)) {
                const dir = path.join(DOWNLOADS_DIR, id);
                if (!fs.statSync(dir).isDirectory()) continue;
                const files = fs.readdirSync(dir)
                    /* Rukn 1.1.16: Drive uploads may be ePub as well as PDF. */
                    .filter((n) => n.toLowerCase().endsWith('.pdf') || n.toLowerCase().endsWith('.epub'))
                    .map((n) => {
                        try { return { name: n, bytes: fs.statSync(path.join(dir, n)).size }; }
                        catch (_) { return { name: n, bytes: 0 }; }
                    })
                    .filter((f) => f.bytes > 0);
                if (files.length) out[id] = { files, downloadedAt: Date.now() };
            }
        } catch (e) { logger.warn('books localState failed', { error: String(e) }); }
        return out;
    }

    /* Rukn 1.1.9 — copy the small pre-downloaded seed books from the
     * app package into the downloads dir (first run only; never
     * overwrites a copy the user already has). Returns seeded book ids. */
    seedBooks() {
        const seeded = [];
        for (const [bookId, names] of Object.entries(SEED_BOOKS)) {
            try {
                const dir = path.join(DOWNLOADS_DIR, bookId);
                fs.ensureDirSync(dir);
                let copied = false;
                for (const name of names) {
                    const dest = path.join(dir, name);
                    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) continue;
                    const src = path.join(BOOKS_SEED_DIR, bookId, name);
                    if (!fs.existsSync(src)) { logger.warn('seed book missing', { book: bookId, file: name }); continue; }
                    fs.copySync(src, dest);
                    copied = true;
                }
                if (copied) seeded.push(bookId);
            } catch (e) { logger.warn('seed book failed', { book: bookId, error: String(e) }); }
        }
        return seeded;
    }

    hasDownload(bookId, fileName) {
        const p = path.join(DOWNLOADS_DIR, String(bookId), String(fileName));
        try { return fs.existsSync(p) && fs.statSync(p).size > 0; }
        catch (_) { return false; }
    }

    async downloadBook(book, { onProgress = () => {} } = {}) {
        if (!book || !book.id || !Array.isArray(book.files) || !book.files.length) {
            throw new Error('invalid book');
        }
        if (!isOnline()) throw new Error('offline');
        const dir = path.join(DOWNLOADS_DIR, String(book.id));
        fs.ensureDirSync(dir);
        const total = book.files.length;
        let done = 0;
        const failed = [];
        for (const f of book.files) {
            const dest = path.join(dir, f.name);
            if (this.hasDownload(book.id, f.name)) { done++; onProgress({ done, total, file: f.name, received: 0, totalBytes: null, skipped: true }); continue; }
            try {
                await httpDownload(f.url, dest, {
                    onProgress: (received, totalBytes) => onProgress({ done, total, file: f.name, received, totalBytes, skipped: false }),
                });
            } catch (e) {
                logger.warn('book download failed', { book: book.id, file: f.name, error: String(e) });
                failed.push(f.name);
                try { fs.removeSync(dest); } catch (_) {}
            }
            done++;
            onProgress({ done, total, file: f.name, received: 0, totalBytes: null, skipped: false });
        }
        return { done, total, failed, state: this.localState()[String(book.id)] || null };
    }

    /** Rukn 1.1.9 — download several books in order (folder download /
     * multi-select). Skips metadata-only books (no files) and books
     * already fully downloaded. Progress callback receives
     * { bookIndex, bookTotal, bookId, done, total, file, received,
     * totalBytes, skipped } per file event. Returns per-book results. */
    async downloadBooks(books, { onProgress = () => {} } = {}) {
        const list = (Array.isArray(books) ? books : []).filter(
            (b) => b && b.id && Array.isArray(b.files) && b.files.length);
        const results = [];
        for (let i = 0; i < list.length; i++) {
            const book = list[i];
            const res = await this.downloadBook(book, {
                onProgress: (p) => onProgress({ ...p, bookIndex: i, bookTotal: list.length, bookId: book.id }),
            });
            results.push({ bookId: book.id, ...res });
        }
        return results;
    }

    /* 1.1.10 NO-DELETE RULE: the old deleteDownload is removed —
     * downloaded copies are HIDDEN now (hidden service), never deleted. */

    /* --- user-added books --- */

    /** Copy the picked PDF (+ optional cover) into user data and create
     * the custom-content item. input: { name, author, description,
     * source, toc, pdfPath, coverPath }. Returns the created item. */
    addUserBook(input = {}) {
        if (!this.customContent) throw new Error('custom content unavailable');
        const src = input || {};
        const pdfPath = String(src.pdfPath || '');
        if (!pdfPath || !PDF_EXTS.has(path.extname(pdfPath).toLowerCase())) {
            throw new Error('attach a PDF file first');
        }
        let pdfStat;
        try { pdfStat = fs.statSync(pdfPath); }
        catch (_) { throw new Error('PDF file not found'); }
        if (!pdfStat.isFile() || pdfStat.size <= 0 || pdfStat.size > MAX_PDF_BYTES) {
            throw new Error('invalid PDF file');
        }
        let coverPath = String(src.coverPath || '');
        let coverStat = null;
        if (coverPath) {
            if (!COVER_EXTS.has(path.extname(coverPath).toLowerCase())) throw new Error('cover must be an image (jpg/png/webp)');
            try { coverStat = fs.statSync(coverPath); }
            catch (_) { throw new Error('cover file not found'); }
            if (!coverStat.isFile() || coverStat.size <= 0 || coverStat.size > MAX_COVER_BYTES) throw new Error('invalid cover file');
        }
        fs.ensureDirSync(USER_BOOKS_DIR);
        const id = 'b-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
        const pdfName = id + '.pdf';
        const destPdf = path.join(USER_BOOKS_DIR, pdfName);
        fs.copySync(pdfPath, destPdf);
        let coverRel = '';
        if (coverPath) {
            const ext = path.extname(coverPath).toLowerCase();
            const coverName = id + '-cover' + ext;
            fs.copySync(coverPath, path.join(USER_BOOKS_DIR, coverName));
            coverRel = 'books/user/' + coverName;
        }
        try {
            return this.customContent.add({
                type: 'book',
                name: src.name,
                author: src.author,
                description: src.description,
                source: src.source,
                toc: src.toc,
                folderId: src.folderId,
                fileName: path.basename(pdfPath),
                fileSize: pdfStat.size,
                localFile: 'books/user/' + pdfName,
                coverFile: coverRel,
            });
        } catch (e) {
            try { fs.removeSync(destPdf); } catch (_) {}
            throw e;
        }
    }
}

export default BooksService;
