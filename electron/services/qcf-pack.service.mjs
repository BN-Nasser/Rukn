/* QCF V2 font pack service: user-triggered first-run download of the
 * 604 page fonts + surah-names font from the documented Quran
 * Foundation CDN into userData (never the repo/installer — see
 * qcf-pack-core.mjs for the licence reasoning). Resumable (valid
 * files are skipped), cancellable, every file verified as woff2
 * before it counts. Deleting the pack returns the reader to the
 * bundled DigitalKhatt Madina fallback.
 *
 * No credentials are used or stored here: the font CDN is the
 * documented public path. The code_v2 word data needs Content API /
 * Content Sync credentials and is NOT fetched by this service; it
 * only reads a data file a future credential-safe sync may write. */

import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import logger from '../core/logger.mjs';
import {
    QCF_CREDIT, QCF_TERMS_URL, qcfFontFiles, isQcfFontName, isWoff2,
    packStatusFromEntries, normalizeCodeV2Page, normalizeCodeV2Lines, codeV2PagesPresent,
} from './qcf-pack-core.mjs';

const MAX_FONT_BYTES = 4 * 1024 * 1024; // real page fonts are far smaller
const CONCURRENCY = 6;
const RETRIES = 2;

function fetchBuffer(url, { timeoutMs = 30000 } = {}) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, {
            headers: { 'User-Agent': 'rukn-desktop', Accept: 'font/woff2' },
        }, (res) => {
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            const chunks = [];
            let size = 0;
            res.on('data', (chunk) => {
                size += chunk.length;
                if (size > MAX_FONT_BYTES) {
                    req.destroy(new Error('font too large'));
                    return;
                }
                chunks.push(chunk);
            });
            res.on('end', () => resolve(Buffer.concat(chunks)));
            res.on('error', reject);
        });
        req.setTimeout(timeoutMs, () => req.destroy(new Error('request timeout')));
        req.on('error', reject);
    });
}

export class QcfPackService {
    /* packDir: <userData>/qcf-v2 — fonts in fonts/, data in data/.
     * fetchImpl is injectable for tests (no network in unit tests). */
    constructor(packDir, { fetchImpl = fetchBuffer } = {}) {
        this.packDir = packDir;
        this.fontsDir = path.join(packDir, 'fonts');
        this.dataFile = path.join(packDir, 'data', 'code_v2.json');
        this.fetchImpl = fetchImpl;
        this.downloading = false;
        this.cancelled = false;
        this._dataCache = undefined; // undefined=unread, null=absent/invalid
    }

    _entries() {
        let names = [];
        try { names = fs.readdirSync(this.fontsDir); } catch (_) { return []; }
        const entries = [];
        for (const name of names) {
            if (!isQcfFontName(name)) continue;
            try {
                const file = path.join(this.fontsDir, name);
                const head = Buffer.alloc(4);
                const fd = fs.openSync(file, 'r');
                const read = fs.readSync(fd, head, 0, 4, 0);
                fs.closeSync(fd);
                const size = fs.statSync(file).size;
                entries.push({
                    name, size,
                    valid: read === 4 && size >= 1024
                        && head.toString('latin1') === 'wOF2',
                });
            } catch (_) { /* unreadable file counts as missing */ }
        }
        return entries;
    }

    _readData() {
        if (this._dataCache !== undefined) return this._dataCache;
        try {
            const doc = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
            this._dataCache = doc && typeof doc === 'object' ? doc : null;
        } catch (_) {
            this._dataCache = null;
        }
        return this._dataCache;
    }

    status() {
        const pack = packStatusFromEntries(this._entries(), { downloading: this.downloading });
        const doc = this._readData();
        const dataPages = doc ? codeV2PagesPresent(doc) : [];
        return {
            ...pack,
            credit: QCF_CREDIT,
            termsUrl: QCF_TERMS_URL,
            /* code_v2 word data: present only after a credential-safe
             * Content Sync; absent today — stated, never faked. */
            codeV2: {
                present: dataPages.length > 0,
                pages: dataPages.length,
                syncedAt: doc && typeof doc.syncedAt === 'string' ? doc.syncedAt : null,
            },
        };
    }

    /* Validated words for one page, or null (reader falls back). */
    pageData(page) {
        const p = Number(page);
        if (!Number.isInteger(p) || p < 1 || p > 604) return null;
        const doc = this._readData();
        if (!doc || !doc.pages) return null;
        const words = normalizeCodeV2Page(doc.pages[String(p)]);
        return words ? { page: p, words, lines: normalizeCodeV2Lines(doc.pages[String(p)]) } : null;
    }

    cancel() {
        if (this.downloading) this.cancelled = true;
        return this.status();
    }

    /**
     * Download every missing/invalid font. onProgress receives
     * { done, total, bytes, file } after each file. Resolves with the
     * final status plus { cancelled, failed: [names] } — a partial
     * pack is kept (resume skips valid files) and never counted as
     * complete.
     */
    async download(onProgress = () => {}) {
        if (this.downloading) return { ...this.status(), alreadyRunning: true };
        this.downloading = true;
        this.cancelled = false;
        const failed = [];
        try {
            fs.mkdirSync(this.fontsDir, { recursive: true });
            const have = new Map(this._entries().filter((e) => e.valid).map((e) => [e.name, e.size]));
            const queue = qcfFontFiles().filter((f) => !have.has(f.name));
            let done = qcfFontFiles().length - queue.length;
            let bytes = [...have.values()].reduce((a, b) => a + b, 0);
            const total = qcfFontFiles().length;
            onProgress({ done, total, bytes, file: null });

            const worker = async () => {
                while (queue.length && !this.cancelled) {
                    const file = queue.shift();
                    let ok = false;
                    for (let attempt = 0; attempt <= RETRIES && !ok && !this.cancelled; attempt++) {
                        try {
                            const buf = await this.fetchImpl(file.url);
                            if (!isWoff2(buf)) throw new Error('not a woff2 font');
                            const tmp = path.join(this.fontsDir, `${file.name}.part`);
                            fs.writeFileSync(tmp, buf);
                            fs.renameSync(tmp, path.join(this.fontsDir, file.name));
                            bytes += buf.length;
                            ok = true;
                        } catch (e) {
                            /* never leave a partial file behind (disk
                             * full, cancel, bad payload) */
                            try { fs.rmSync(path.join(this.fontsDir, `${file.name}.part`), { force: true }); } catch (_) {}
                            if (attempt === RETRIES) {
                                failed.push(file.name);
                                logger.warn('QCF font download failed', { file: file.name, error: e.message });
                            }
                        }
                    }
                    if (ok) done++;
                    onProgress({ done, total, bytes, file: file.name });
                }
            };
            await Promise.all(Array.from({ length: CONCURRENCY }, worker));

            if (!this.cancelled && failed.length === 0) this._writeManifest();
            const status = this.status();
            logger.info('QCF pack download finished', {
                present: status.presentFiles, total: status.totalFiles,
                failed: failed.length, cancelled: this.cancelled,
            });
            return { ...status, cancelled: this.cancelled, failed };
        } finally {
            this.downloading = false;
            this.cancelled = false;
        }
    }

    _writeManifest() {
        const status = packStatusFromEntries(this._entries());
        const manifest = {
            pack: 'qcf-v2',
            mushaf: 1,
            credit: QCF_CREDIT,
            source: 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2',
            terms: QCF_TERMS_URL,
            downloadedAt: new Date().toISOString(),
            files: status.presentFiles,
            bytes: status.bytes,
            note: 'Downloaded by the user into userData for use inside Rukn only. '
                + 'Not part of the Rukn repository or installer; delete from '
                + 'Settings «مصحف QCF» at any time.',
        };
        fs.mkdirSync(this.packDir, { recursive: true });
        fs.writeFileSync(path.join(this.packDir, 'manifest.json'),
            JSON.stringify(manifest, null, 2));
    }

    /* Remove the downloaded fonts + manifest. Synced code_v2 data (if
     * any) is kept: it is useless without fonts, and re-downloading
     * the fonts restores the reader without another sync. */
    remove() {
        if (this.downloading) throw new Error('download in progress');
        fs.rmSync(this.fontsDir, { recursive: true, force: true });
        fs.rmSync(path.join(this.packDir, 'manifest.json'), { force: true });
        return this.status();
    }
}
