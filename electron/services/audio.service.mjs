/* Audio service: hybrid playback — streams from reciter CDNs when online,
 * plays from local disk when downloaded (offline-first, user opt-in). */

import fs from 'node:fs';
import path from 'node:path';
import fsx from 'fs-extra';
import crypto from 'node:crypto';
import https from 'node:https';
import logger from '../core/logger.mjs';
import { AUDIO_DOWNLOAD_DIR } from '../core/paths.mjs';
import { isOnline } from './network.service.mjs';

const MAX_FILE_BYTES = 250 * 1024 * 1024; // safety cap per surah MP3 (largest surahs can exceed 150MB)

export function localDir(reciterId) {
    return path.join(AUDIO_DOWNLOAD_DIR, String(reciterId));
}

export function localFile(reciterId, n) {
    return path.join(localDir(reciterId), String(n).padStart(3, '0') + '.mp3');
}

export function hasLocal(reciterId, n) {
    try {
        const file = localFile(reciterId, n);
        return fs.existsSync(file) && fs.statSync(file).size > 0;
    } catch (_) { return false; }
}

export function localBytes(reciterId) {
    const dir = localDir(reciterId);
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    try {
        for (const f of fs.readdirSync(dir)) {
            if (f.endsWith('.mp3')) total += fs.statSync(path.join(dir, f)).size;
        }
    } catch (_) { /* ignore */ }
    return total;
}

export function listLocal(reciterId) {
    const dir = localDir(reciterId);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort();
}

export function removeLocal(reciterId) {
    fsx.removeSync(localDir(reciterId));
    logger.info('local audio removed', { reciterId });
}

/* Total size of every downloaded surah across all reciters. */
export function totalLocalBytes() {
    return storageSummary().totalBytes;
}

/* Factory reset: delete all downloaded audio. Returns freed bytes. */
export function removeAllLocal() {
    const freed = totalLocalBytes();
    fsx.removeSync(AUDIO_DOWNLOAD_DIR);
    logger.info('all local audio removed', { freedBytes: freed });
    return freed;
}

/* Resolve the playable URL for a surah MP3 given settings.
 * Local-first: a downloaded surah always plays from disk — works fully
 * offline. Falls back to the reciter CDN only when not downloaded.
 * Returns { url, source: 'local'|'remote'|'missing', local: boolean }. */
export function resolve(reciter, n, { audio_mode = 'online' } = {}) {
    const pad = String(n).padStart(3, '0');
    if (hasLocal(reciter.id, n)) {
        return { url: `rukn://audio/${reciter.id}/${pad}.mp3`, source: 'local', local: true };
    }
    if (audio_mode === 'local') {
        return { url: null, source: 'missing', local: false, remoteUrl: `${reciter.Server}/${pad}.mp3` };
    }
    return { url: `${reciter.Server}/${pad}.mp3`, source: 'remote', local: false };
}

function httpGet(url, { maxBytes = MAX_FILE_BYTES, onProgress } = {}) {
    return new Promise((resolve, reject) => {
        if (!/^https:\/\//i.test(url)) return reject(new Error('Refusing non-HTTPS URL'));
        const req = https.get(url, { headers: { 'User-Agent': 'rukn-desktop', Accept: 'application/octet-stream' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                return httpGet(res.headers.location, { maxBytes, onProgress }).then(resolve, reject);
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            const chunks = [];
            let received = 0;
            res.on('data', (chunk) => {
                received += chunk.length;
                if (received > maxBytes) return req.destroy(new Error('File too large'));
                chunks.push(chunk);
                if (onProgress) onProgress(received);
            });
            res.on('end', () => resolve(Buffer.concat(chunks)));
            res.on('error', reject);
        });
        req.setTimeout(45_000, () => req.destroy(new Error('Request timeout')));
        req.on('error', reject);
    });
}

/* ---- cancellable streaming downloads (surah + per-ayah) ---- */
let cancelRequested = false;
let activeRequest = null;
export function cancelDownloads() {
    cancelRequested = true;
    if (activeRequest) activeRequest.destroy(new Error('cancelled'));
    return true;
}
const wasCancelled = () => cancelRequested;

function httpGetToFile(url, dest, { maxBytes = MAX_FILE_BYTES, onBytes } = {}) {
    return new Promise((resolve, reject) => {
        if (!/^https:\/\//i.test(url)) return reject(new Error('Refusing non-HTTPS URL'));
        const req = https.get(url, { headers: { 'User-Agent': 'rukn-desktop', Accept: 'application/octet-stream' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                return httpGetToFile(res.headers.location, dest, { maxBytes, onBytes }).then(resolve, reject);
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            const total = Number(res.headers['content-length']) || 0;
            const out = fs.createWriteStream(dest);
            let received = 0;
            res.on('data', (chunk) => {
                received += chunk.length;
                if (received > maxBytes) { req.destroy(new Error('File too large')); return; }
                if (onBytes) onBytes(received, total);
            });
            res.pipe(out);
            out.on('finish', () => out.close(() => resolve(received)));
            out.on('error', reject);
            res.on('error', reject);
        });
        activeRequest = req;
        req.setTimeout(60_000, () => req.destroy(new Error('Request timeout')));
        req.on('error', reject);
        req.on('close', () => { if (activeRequest === req) activeRequest = null; });
    });
}

async function downloadTo(url, dest, onBytes) {
    fsx.ensureDirSync(path.dirname(dest));
    const tmp = dest + '.' + crypto.randomBytes(4).toString('hex') + '.part';
    try {
        const bytes = await httpGetToFile(url, tmp, { onBytes });
        await fsx.rename(tmp, dest);
        return bytes;
    } catch (e) {
        fsx.removeSync(tmp);
        throw e;
    }
}

/* Download one surah for a reciter. Throws when offline. Returns local file path. */
export async function downloadOne(reciter, n, { onProgress = () => {} } = {}) {
    if (!isOnline()) throw new Error('offline');
    const pad = String(n).padStart(3, '0');
    const url = `${String(reciter.Server).replace(/\/$/, '')}/${pad}.mp3`;
    const dest = localFile(reciter.id, n);
    await downloadTo(url, dest, (b, total) => onProgress(b, n, total));
    return dest;
}

/* Download a full recitation set (selected surahs) sequentially with progress. */
export async function downloadMany(reciter, surahs, { onProgress = () => {} } = {}) {
    if (!isOnline()) throw new Error('offline');
    cancelRequested = false;
    const total = surahs.length;
    let done = 0;
    let bytes = 0;
    const failed = [];
    for (const n of surahs) {
        if (wasCancelled()) break;
        if (hasLocal(reciter.id, n)) {
            done++;
            onProgress({ done, total, failed: failed.length, bytes, kind: 'surah' });
            continue;
        }
        try {
            await downloadOne(reciter, n, {
                onProgress: (b) => onProgress({
                    done, total, failed: failed.length, bytes: bytes + b, current: n, kind: 'surah',
                }),
            });
            bytes += fs.statSync(localFile(reciter.id, n)).size;
        } catch (e) {
            if (wasCancelled()) break;
            failed.push(n);
            logger.warn('audio download failed', { reciter: reciter.id, surah: n, error: e.message });
        }
        done++;
        onProgress({ done, total, failed: failed.length, bytes, kind: 'surah' });
    }
    return { done, total, failed, bytes, cancelled: wasCancelled() };
}

export function removeSurah(reciterId, n) {
    fsx.removeSync(localFile(reciterId, n));
    return true;
}

/* Exact size before downloading full-surah files: HEAD each surah
 * (bounded concurrency). Unknown sizes are reported, never guessed. */
function headSize(url) {
    return new Promise((resolve) => {
        if (!/^https:\/\//i.test(url)) return resolve(null);
        const req = https.request(url, { method: 'HEAD', headers: { 'User-Agent': 'rukn-desktop' } }, (res) => {
            res.resume();
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                return headSize(res.headers.location).then(resolve);
            }
            const len = Number(res.headers['content-length']);
            resolve(res.statusCode === 200 && Number.isFinite(len) && len > 0 ? len : null);
        });
        req.setTimeout(15_000, () => { req.destroy(); resolve(null); });
        req.on('error', () => resolve(null));
        req.end();
    });
}
export async function probeSizes(reciter, surahs) {
    const base = String(reciter.Server).replace(/\/$/, '');
    const list = [...new Set(surahs.map(Number).filter((n) => n >= 1 && n <= 114))];
    let bytes = 0; let known = 0;
    const queue = [...list];
    async function worker() {
        while (queue.length) {
            const n = queue.shift();
            if (hasLocal(reciter.id, n)) { known++; continue; }
            const size = await headSize(`${base}/${String(n).padStart(3, '0')}.mp3`);
            if (size) { bytes += size; known++; }
        }
    }
    await Promise.all(Array.from({ length: Math.min(6, list.length || 1) }, worker));
    return { bytes, known, total: list.length };
}

/* ---- per-ayah downloads (Islamic Network CDN), user-triggered ----
 * Layout: AUDIO_DOWNLOAD_DIR/ayah/<reciterId-bitrate>/SSSAAA.mp3, served
 * by the existing rukn://audio/ protocol. Existing files are skipped,
 * so re-running a download resumes where it stopped. */
const AYAH_KEY_RE = /^[a-z0-9][a-z0-9-]{0,60}$/i;
const AYAH_EDITION_RE = /^[a-z]{2}\.[a-z0-9-]+$/i;
export function ayahDir(key) {
    if (!AYAH_KEY_RE.test(String(key || ''))) throw new Error('invalid ayah reciter key');
    return path.join(AUDIO_DOWNLOAD_DIR, 'ayah', String(key));
}
export const ayahFileName = (s, a) =>
    `${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`;
export function hasLocalAyah(key, s, a) {
    try {
        const f = path.join(ayahDir(key), ayahFileName(s, a));
        return fs.existsSync(f) && fs.statSync(f).size > 0;
    } catch (_) { return false; }
}
export function resolveAyah(key, s, a) {
    if (hasLocalAyah(key, s, a)) {
        return { url: `rukn://audio/ayah/${key}/${ayahFileName(s, a)}`, source: 'local', local: true };
    }
    return { url: null, source: 'missing', local: false };
}
export function listLocalAyah(key) {
    const dir = ayahDir(key);
    if (!fs.existsSync(dir)) return { files: [], bytes: 0, count: 0 };
    const files = fs.readdirSync(dir).filter((f) => /^\d{6}\.mp3$/.test(f)).sort();
    let bytes = 0;
    for (const f of files) { try { bytes += fs.statSync(path.join(dir, f)).size; } catch (_) { /* gone */ } }
    return { files, bytes, count: files.length };
}
export function removeAyahReciter(key) {
    fsx.removeSync(ayahDir(key));
    logger.info('local ayah audio removed', { key });
    return true;
}
export async function downloadAyahs({ key, edition, bitrate, ayahs }, { onProgress = () => {} } = {}) {
    if (!isOnline()) throw new Error('offline');
    if (!AYAH_EDITION_RE.test(String(edition || ''))) {
        throw new Error('invalid ayah edition');
    }
    const rate = [32, 40, 48, 64, 128, 192].includes(Number(bitrate)) ? Number(bitrate) : 128;
    const dir = ayahDir(key);
    const list = (ayahs || [])
        .map((x) => ({ s: Number(x.s), a: Number(x.a), g: Number(x.g) }))
        .filter((x) => x.s >= 1 && x.s <= 114 && x.a >= 1 && x.a <= 286 && x.g >= 1 && x.g <= 6236);
    cancelRequested = false;
    let done = 0; let bytes = 0; let skipped = 0;
    const failed = [];
    for (const { s, a, g } of list) {
        if (wasCancelled()) break;
        const name = ayahFileName(s, a);
        if (hasLocalAyah(key, s, a)) { skipped++; done++; continue; }
        try {
            bytes += await downloadTo(
                `https://cdn.islamic.network/quran/audio/${rate}/${edition}/${g}.mp3`,
                path.join(dir, name),
                (b) => onProgress({ done, total: list.length, failed: failed.length, bytes: bytes + b, kind: 'ayah' }),
            );
        } catch (e) {
            if (wasCancelled()) break;
            failed.push(`${s}:${a}`);
            logger.warn('ayah download failed', { key, s, a, error: e.message });
        }
        done++;
        onProgress({ done, total: list.length, failed: failed.length, bytes, kind: 'ayah' });
    }
    return { done, total: list.length, failed, bytes, skipped, cancelled: wasCancelled() };
}

/* Every downloaded reciter (full-surah + per-ayah) with sizes, for the
 * Settings download manager. */
export function storageSummary() {
    const reciters = [];
    let totalBytes = 0;
    if (!fs.existsSync(AUDIO_DOWNLOAD_DIR)) return { totalBytes, reciters };
    for (const entry of fs.readdirSync(AUDIO_DOWNLOAD_DIR)) {
        if (entry === 'ayah') {
            const ayahRoot = path.join(AUDIO_DOWNLOAD_DIR, 'ayah');
            for (const key of fs.readdirSync(ayahRoot)) {
                try {
                    const { bytes, count } = listLocalAyah(key);
                    if (count) { reciters.push({ id: key, kind: 'ayah', bytes, files: count }); totalBytes += bytes; }
                } catch (_) { /* skip */ }
            }
        } else {
            const bytes = localBytes(entry);
            const files = listLocal(entry).length;
            if (files) { reciters.push({ id: entry, kind: 'surah', bytes, files }); totalBytes += bytes; }
        }
    }
    reciters.sort((a, b) => b.bytes - a.bytes);
    return { totalBytes, reciters };
}
