/* User books service (desktop): the local store behind «كتبي».
 *
 * Layout under userData/data/user-books/:
 *   index.json        book records (metadata + status + Drive ref)
 *   files/<id>.<ext>  the book files themselves
 *   reports.json      community reports filed from this device
 *
 * Private books never leave this folder except to the user's OWN
 * Google Drive (Rukn/books) when they connect it. Community state
 * transitions are validated by renderer/src/lib/books-core.js; this
 * service only persists records and guards the filesystem (ids and
 * basenames are sanitized, sizes capped, writes atomic). */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import yauzl from 'yauzl';
/* No electron/paths import here: the service stays unit-testable in
 * plain Node; main passes the userData dir explicitly. */
const MAX_BYTES = 500 * 1024 * 1024;
const FORMATS = ['pdf', 'epub', 'txt'];

const safeId = (id) => /^[A-Za-z0-9][A-Za-z0-9-]{2,80}$/.test(String(id || '')) ? String(id) : null;

export function stripHtml(html) {
    return String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, '\n\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/* EPUB = zip of XHTML. Extract readable text in spine-ish order
 * (entry name order), capped so a hostile book cannot OOM the app. */
export function epubText(file, { maxChars = 2_000_000, maxEntries = 400 } = {}) {
    return new Promise((resolve, reject) => {
        yauzl.open(file, { lazyEntries: true }, (err, zip) => {
            if (err) return reject(err);
            const chapters = [];
            let total = 0;
            let entries = 0;
            zip.readEntry();
            zip.on('entry', (entry) => {
                entries += 1;
                const name = entry.fileName || '';
                const readable = /\.(xhtml|html|htm)$/i.test(name) && !/nav|toc|cover/i.test(name);
                if (!readable || entries > maxEntries || total > maxChars) { zip.readEntry(); return; }
                zip.openReadStream(entry, (e2, stream) => {
                    if (e2) { zip.readEntry(); return; }
                    const chunks = [];
                    let size = 0;
                    stream.on('data', (c) => { size += c.length; if (size <= 4 * 1024 * 1024) chunks.push(c); });
                    stream.on('end', () => {
                        const text = stripHtml(Buffer.concat(chunks).toString('utf8'));
                        if (text) { chapters.push({ name, text }); total += text.length; }
                        zip.readEntry();
                    });
                    stream.on('error', () => zip.readEntry());
                });
            });
            zip.on('end', () => {
                chapters.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
                resolve(chapters.map((c) => c.text).join('\n\n').slice(0, maxChars));
            });
            zip.on('error', reject);
        });
    });
}

export class BooksService {
    constructor(dir) {
        if (!dir) throw new Error('BooksService needs a directory');
        this.dir = dir;
        this.filesDir = path.join(dir, 'files');
        this.indexFile = path.join(dir, 'index.json');
        this.books = null;
        this.folders = null;
    }

    init() {
        fs.mkdirSync(this.filesDir, { recursive: true });
        try {
            const parsed = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'));
            this.books = Array.isArray(parsed?.books) ? parsed.books : [];
            this.folders = Array.isArray(parsed?.folders) ? parsed.folders : [];
        } catch (_) { this.books = []; this.folders = []; }
        return this.list();
    }

    list() {
        if (!this.books) this.init();
        return this.books.map((b) => ({
            ...b,
            downloaded: Boolean(b.localFile && fs.existsSync(path.join(this.filesDir, path.basename(b.localFile)))),
        }));
    }

    save() {
        fs.mkdirSync(this.filesDir, { recursive: true });
        const tmp = `${this.indexFile}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, JSON.stringify({ format: 'rukn-user-books', version: 1, books: this.books, folders: this.folders || [] }, null, 2));
        fs.renameSync(tmp, this.indexFile);
    }

    listFolders() {
        if (!this.folders) this.init();
        return [...this.folders];
    }

    upsertFolder(folder) {
        if (!this.folders) this.init();
        const id = safeId(folder?.id);
        if (!id || !String(folder?.name || '').trim()) throw new Error('invalid folder');
        const clean = { ...folder, id, name: String(folder.name).slice(0, 60) };
        const at = this.folders.findIndex((f) => f.id === id);
        if (at >= 0) this.folders[at] = clean; else this.folders.push(clean);
        this.save();
        return clean;
    }

    removeFolder(id) {
        if (!this.folders) this.init();
        this.folders = this.folders.filter((f) => f.id !== id);
        /* books survive: back to «بدون مجلد» */
        this.books = this.books.map((b) => (b.folderId === id ? { ...b, folderId: '', folderName: '' } : b));
        this.save();
        return true;
    }

    get(id) {
        if (!this.books) this.init();
        return this.books.find((b) => b.id === id) || null;
    }

    upsert(record) {
        if (!this.books) this.init();
        const id = safeId(record?.id);
        if (!id || !FORMATS.includes(record?.format)) throw new Error('invalid book record');
        const clean = { ...record, id, localFile: record.localFile ? path.basename(record.localFile) : '' };
        const at = this.books.findIndex((b) => b.id === id);
        if (at >= 0) this.books[at] = clean; else this.books.unshift(clean);
        this.save();
        return this.list().find((b) => b.id === id);
    }

    /* Copy a user-picked file into the store; returns size + sha256. */
    importFile(id, format, sourcePath) {
        const bid = safeId(id);
        if (!bid || !FORMATS.includes(format)) throw new Error('invalid book');
        const stat = fs.statSync(sourcePath);
        if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_BYTES) throw new Error('invalid book file size');
        fs.mkdirSync(this.filesDir, { recursive: true });
        const localFile = `${bid}.${format}`;
        const dest = path.join(this.filesDir, localFile);
        fs.copyFileSync(sourcePath, dest);
        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
        return { localFile, sizeBytes: stat.size, sha256 };
    }

    /* Bytes from the renderer (community download / Drive restore). */
    writeBytes(id, format, bytes) {
        const bid = safeId(id);
        if (!bid || !FORMATS.includes(format)) throw new Error('invalid book');
        const buf = Buffer.from(bytes);
        if (buf.length <= 0 || buf.length > MAX_BYTES) throw new Error('invalid book file size');
        fs.mkdirSync(this.filesDir, { recursive: true });
        const localFile = `${bid}.${format}`;
        fs.writeFileSync(path.join(this.filesDir, localFile), buf);
        const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
        return { localFile, sizeBytes: buf.length, sha256 };
    }

    filePath(book) {
        if (!book?.localFile) return null;
        const p = path.join(this.filesDir, path.basename(book.localFile));
        return fs.existsSync(p) ? p : null;
    }

    readBytes(id) {
        const book = this.get(id);
        const p = book && this.filePath(book);
        if (!p) throw new Error('book file not downloaded');
        return fs.readFileSync(p);
    }

    async readText(id) {
        const book = this.get(id);
        const p = book && this.filePath(book);
        if (!p) throw new Error('book file not downloaded');
        if (book.format === 'txt') {
            return fs.readFileSync(p, 'utf8').slice(0, 2_000_000);
        }
        if (book.format === 'epub') return epubText(p);
        throw new Error('pdf books open in the PDF reader');
    }

    remove(id) {
        if (!this.books) this.init();
        const book = this.get(id);
        if (!book) return false;
        const p = this.filePath(book);
        if (p) { try { fs.rmSync(p, { force: true }); } catch (e) { console.warn('books remove file failed', e.message); } }
        this.books = this.books.filter((b) => b.id !== id);
        this.save();
        return true;
    }
}

export default BooksService;
