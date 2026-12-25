/* Content packages inside the mushaf: tafsir / translation editions
 * downloaded on demand from the AlQuran Cloud API (Islamic Network),
 * whose terms allow free use with the author/translator credited.
 * Stored in userData/packages/<edition>.json — never bundled, user
 * can delete any pack. No AI content, no unlicensed qiraat packs:
 * the renderer catalog (lib/mushaf-audio.js) is the allowlist and
 * edition ids are validated again here. */

import fs from 'node:fs';
import path from 'node:path';
import fsx from 'fs-extra';
import https from 'node:https';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import { isOnline } from './network.service.mjs';

const PACKAGES_DIR = path.join(USER_DATA_DIR, 'packages');
const EDITION_RE = /^[a-z]{2}\.[a-z0-9-]+$/i;
const MAX_BYTES = 40 * 1024 * 1024;

const packFile = (id) => {
    if (!EDITION_RE.test(String(id || ''))) throw new Error('invalid package id');
    return path.join(PACKAGES_DIR, `${id}.json`);
};

export function listPackages() {
    if (!fs.existsSync(PACKAGES_DIR)) return { packages: [], totalBytes: 0 };
    const packages = [];
    let totalBytes = 0;
    for (const f of fs.readdirSync(PACKAGES_DIR)) {
        if (!f.endsWith('.json')) continue;
        try {
            const bytes = fs.statSync(path.join(PACKAGES_DIR, f)).size;
            packages.push({ id: f.replace(/\.json$/, ''), bytes });
            totalBytes += bytes;
        } catch (_) { /* gone */ }
    }
    return { packages, totalBytes };
}

function httpGetJson(url) {
    return new Promise((resolve, reject) => {
        if (!/^https:\/\/api\.alquran\.cloud\//.test(url)) {
            return reject(new Error('Refusing non-AlQuran-Cloud URL'));
        }
        const req = https.get(url, { headers: { 'User-Agent': 'rukn-desktop', Accept: 'application/json' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                return httpGetJson(res.headers.location).then(resolve, reject);
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            const chunks = [];
            let received = 0;
            res.on('data', (chunk) => {
                received += chunk.length;
                if (received > MAX_BYTES) req.destroy(new Error('Package too large'));
                else chunks.push(chunk);
            });
            res.on('end', () => {
                try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
                catch (e) { reject(e); }
            });
            res.on('error', reject);
        });
        req.setTimeout(60_000, () => req.destroy(new Error('Request timeout')));
        req.on('error', reject);
    });
}

/* Download one edition and store it slim: { id, ayahs: {"s:a": text} }.
 * Quranic text is never edited — tafsir/translation text is stored
 * verbatim as served, with its credit kept in the catalog. */
export async function downloadPackage(id, { onProgress = () => {} } = {}) {
    if (!isOnline()) throw new Error('offline');
    const dest = packFile(id);
    onProgress({ id, phase: 'download' });
    const payload = await httpGetJson(`https://api.alquran.cloud/v1/quran/${id}`);
    const surahs = payload && payload.data && payload.data.surahs;
    if (!Array.isArray(surahs) || !surahs.length) throw new Error('invalid package payload');
    const ayahs = {};
    for (const surah of surahs) {
        for (const ayah of surah.ayahs || []) {
            ayahs[`${surah.number}:${ayah.numberInSurah}`] = ayah.text;
        }
    }
    if (Object.keys(ayahs).length < 6000) throw new Error('incomplete package payload');
    fsx.ensureDirSync(PACKAGES_DIR);
    const tmp = `${dest}.part`;
    await fsx.writeJson(tmp, { id, ayahs, downloadedAt: new Date().toISOString() });
    await fsx.rename(tmp, dest);
    const bytes = fs.statSync(dest).size;
    logger.info('content package downloaded', { id, bytes });
    onProgress({ id, phase: 'done', bytes });
    return { id, bytes, count: Object.keys(ayahs).length };
}

export function readPackage(id) {
    const file = packFile(id);
    if (!fs.existsSync(file)) return null;
    const data = fsx.readJsonSync(file);
    return { id, ayahs: data.ayahs || {}, bytes: fs.statSync(file).size };
}

export function removePackage(id) {
    fsx.removeSync(packFile(id));
    return true;
}
