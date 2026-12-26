/* In-app update service (desktop).
 *
 * - Checks the official GitHub Releases feed (single API call, timeout +
 *   size cap, silent on failure — offline never nags).
 * - Downloads the correct package for this install kind (Windows NSIS /
 *   portable, Linux AppImage / .deb / Flatpak) inside the app with
 *   progress + cancel, then verifies size and the SHA-256 digest GitHub
 *   publishes for the asset before anything is installed.
 * - Install launches the downloaded package (installer / AppImage /
 *   software center) and quits so the installer can replace the app.
 * - Snap installs are never faked: Snap refreshes itself, so the dialog
 *   shows the honest `snap refresh rukn` guidance instead. */

import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fetchJson } from '../core/net.mjs';
import logger from '../core/logger.mjs';
import {
    RELEASES_API, RELEASES_URL, compareVersions, parseRelease,
    pickAssets, detectInstallKind,
} from '../../renderer/src/lib/update-core.js';

export { RELEASES_URL };

const SAFE_NAME = /^[A-Za-z0-9._-]+$/;

class UpdateService {
    constructor({ downloadDir = null } = {}) {
        this.installKind = detectInstallKind({ platform: process.platform, env: process.env });
        this.downloadDir = downloadDir || path.join(app.getPath('downloads'), 'Rukn');
        this.cached = null;        /* last check result */
        this.active = null;        /* { req, file, canceled } while downloading */
        this.downloaded = null;    /* { file, version, kind } after verify */
    }

    /* Fresh check against GitHub. Never throws. */
    async check() {
        const currentVersion = app.getVersion();
        try {
            const json = await fetchJson(RELEASES_API, { maxBytes: 512 * 1024, timeoutMs: 10000 });
            const release = parseRelease(json);
            if (!release || !release.latestVersion) {
                return { updateAvailable: false, currentVersion, installKind: this.installKind };
            }
            const assets = pickAssets(release.assets, this.installKind);
            const res = {
                updateAvailable: compareVersions(release.latestVersion, currentVersion) > 0,
                currentVersion,
                latestVersion: release.latestVersion,
                url: release.url || RELEASES_URL,
                notes: release.notes || '',
                publishedAt: release.publishedAt || '',
                installKind: this.installKind,
                asset: assets[0] || null,
                alternatives: assets.slice(1),
                snap: this.installKind === 'snap',
            };
            this.cached = res;
            return res;
        } catch (e) {
            logger.warn('update check failed', { error: e.message });
            return { updateAvailable: false, currentVersion, installKind: this.installKind, error: e.message };
        }
    }

    state() {
        return {
            installKind: this.installKind,
            downloading: Boolean(this.active),
            downloaded: this.downloaded
                ? { version: this.downloaded.version, kind: this.downloaded.kind, file: path.basename(this.downloaded.file) }
                : null,
            cached: this.cached,
        };
    }

    cancelDownload() {
        if (!this.active) return false;
        this.active.canceled = true;
        try { this.active.req.destroy(new Error('canceled')); } catch (_) { /* already gone */ }
        return true;
    }

    /* Download one release asset (defaults to the primary asset from the
     * last check; the dialog may pass an alternative kind). Only assets
     * from the cached official release are accepted — the renderer can
     * never point the updater at an arbitrary URL. */
    async download(kind, onProgress = () => {}) {
        if (this.installKind === 'snap') return { ok: false, snap: true, error: 'snap_refresh' };
        if (this.active) return { ok: false, error: 'already_downloading' };
        if (!this.cached || !this.cached.updateAvailable) await this.check();
        const pool = [this.cached?.asset, ...(this.cached?.alternatives || [])].filter(Boolean);
        const asset = (kind && pool.find((a) => a.kind === kind)) || pool[0];
        if (!asset) return { ok: false, error: 'no_asset' };
        if (!SAFE_NAME.test(asset.name)) return { ok: false, error: 'bad_asset_name' };

        fs.mkdirSync(this.downloadDir, { recursive: true });
        const dest = path.join(this.downloadDir, asset.name);
        const part = dest + '.part';
        try {
            await this.streamToFile(asset, part, onProgress);
            const stat = fs.statSync(part);
            if (asset.size > 0 && stat.size !== asset.size) {
                throw new Error(`size mismatch (${stat.size} != ${asset.size})`);
            }
            if (asset.digest && asset.digest.startsWith('sha256:')) {
                const hash = await sha256File(part);
                if (hash !== asset.digest.slice('sha256:'.length).toLowerCase()) {
                    throw new Error('sha256 mismatch');
                }
            }
            fs.renameSync(part, dest);
            if (asset.kind === 'appimage') fs.chmodSync(dest, 0o755);
            this.downloaded = { file: dest, version: this.cached.latestVersion, kind: asset.kind };
            logger.info('update downloaded + verified', { file: asset.name, bytes: stat.size });
            return { ok: true, file: dest, name: asset.name, kind: asset.kind, version: this.downloaded.version, bytes: stat.size };
        } catch (e) {
            try { fs.unlinkSync(part); } catch (_) { /* nothing to clean */ }
            if (e.message === 'canceled') return { ok: false, canceled: true };
            logger.warn('update download failed', { error: e.message });
            return { ok: false, error: e.message };
        } finally {
            this.active = null;
        }
    }

    streamToFile(asset, part, onProgress) {
        return new Promise((resolve, reject) => {
            const follow = (url, hops) => {
                const req = https.get(url, { headers: { 'User-Agent': 'rukn-desktop' } }, (res) => {
                    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                        res.resume();
                        if (hops >= 5) return reject(new Error('too many redirects'));
                        const next = new URL(res.headers.location, url).toString();
                        if (!next.startsWith('https://')) return reject(new Error('non-https redirect'));
                        return follow(next, hops + 1);
                    }
                    if (res.statusCode !== 200) {
                        res.resume();
                        return reject(new Error(`HTTP ${res.statusCode}`));
                    }
                    const total = Number(res.headers['content-length']) || asset.size || 0;
                    const out = fs.createWriteStream(part);
                    let done = 0;
                    let lastEmit = 0;
                    this.active = { req, file: part, canceled: false };
                    res.on('data', (chunk) => {
                        done += chunk.length;
                        const now = Date.now();
                        if (now - lastEmit > 200 || done === total) {
                            lastEmit = now;
                            onProgress({ done, total, percent: total ? Math.min(100, Math.round((done / total) * 100)) : 0, name: asset.name });
                        }
                    });
                    res.pipe(out);
                    out.on('finish', () => out.close(() => resolve()));
                    out.on('error', reject);
                    res.on('error', (e) => { out.destroy(); reject(this.active?.canceled ? new Error('canceled') : e); });
                });
                req.setTimeout(60000, () => req.destroy(new Error('download timeout')));
                req.on('error', (e) => reject(this.active?.canceled ? new Error('canceled') : e));
                if (!this.active) this.active = { req, file: part, canceled: false };
                else this.active.req = req;
            };
            follow(asset.url, 0);
        });
    }

    /* Launch the verified package, then quit so it can replace the app.
     * .deb/.flatpak go through the system software center (openPath);
     * NSIS/portable/AppImage are spawned detached. */
    async install() {
        if (this.installKind === 'snap') {
            return { ok: false, snap: true, command: 'snap refresh rukn' };
        }
        if (!this.downloaded || !fs.existsSync(this.downloaded.file)) {
            return { ok: false, error: 'nothing_downloaded' };
        }
        const { file, kind } = this.downloaded;
        try {
            if (kind === 'deb' || kind === 'flatpak') {
                const err = await shell.openPath(file);
                if (err) return { ok: false, error: err };
                return { ok: true, opened: true };
            }
            const child = spawn(file, [], { detached: true, stdio: 'ignore' });
            child.unref();
            setTimeout(() => { app.isQuiting = true; app.quit(); }, 600);
            return { ok: true, launched: true, quitting: true };
        } catch (e) {
            return { ok: false, error: e.message };
        }
    }
}

function sha256File(file) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        const stream = fs.createReadStream(file);
        stream.on('data', (chunk) => hash.update(chunk));
        stream.on('end', () => resolve(hash.digest('hex')));
        stream.on('error', reject);
    });
}

export default UpdateService;
