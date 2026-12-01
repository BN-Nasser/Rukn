/* Update IPC: manual check, per-version dismissal, visible-terminal
 * update with a confirm screen, in-app download with progress, push
 * events to the renderer. Rukn 1.1.13. */

import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { handle } from './helpers.mjs';
import { RELEASES_URL, formatSnoozedDismissal, shouldShowUpdate } from '../services/updates.service.mjs';
import { launchUpdateTerminal, validateExternalUrl, findAvailableTerminals, pickTerminal } from '../services/update-terminal.mjs';
import { isPublicReleaseUrl, buildVisibleUpdatePlan } from '../core/update-check.mjs';
import logger from '../core/logger.mjs';

const MAX_REDIRECTS = 5;

/* Download a release asset to the user's Downloads folder, emitting
 * `updates:download-progress` events ({ received, total, percent }) to
 * the window as bytes arrive. Only URLs inside the public releases
 * repo are accepted — anything else is rejected before any request.
 * GitHub asset links redirect to object storage, so redirects are
 * followed (same allow-list re-checked on every hop). */
function downloadAsset(url, destPath, onProgress) {
    return new Promise((resolve, reject) => {
        const step = (currentUrl, redirectsLeft) => {
            if (!isPublicReleaseUrl(currentUrl) && redirectsLeft === MAX_REDIRECTS) {
                reject(new Error('untrusted download url'));
                return;
            }
            const mod = currentUrl.startsWith('https') ? https : http;
            const req = mod.get(currentUrl, { headers: { 'User-Agent': 'Rukn/1' } }, (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    if (redirectsLeft <= 0) {
                        res.resume();
                        reject(new Error('too many redirects'));
                        return;
                    }
                    res.resume();
                    /* Redirect targets are object-storage hosts, not
                     * github.com — resolve relative ones, then allow
                     * the hop (the original URL was allow-listed). */
                    const next = new URL(res.headers.location, currentUrl).toString();
                    step(next, redirectsLeft - 1);
                    return;
                }
                if (res.statusCode !== 200) {
                    res.resume();
                    reject(new Error('HTTP ' + res.statusCode));
                    return;
                }
                const total = Number(res.headers['content-length']) || 0;
                let received = 0;
                const stream = fs.createWriteStream(destPath);
                res.on('data', (chunk) => {
                    received += chunk.length;
                    if (typeof onProgress === 'function') {
                        onProgress({
                            received,
                            total,
                            percent: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0,
                        });
                    }
                });
                res.pipe(stream);
                stream.on('finish', () => { stream.close(); resolve({ path: destPath }); });
                stream.on('error', (e) => { fs.unlink(destPath, () => {}); reject(e); });
            });
            req.on('error', reject);
            req.setTimeout(60000, () => { req.destroy(new Error('download timeout')); });
        };
        step(url, MAX_REDIRECTS);
    });
}

export function registerUpdatesIpc({ updates, settings, getWin }) {
    /* Manual check (settings page / anywhere): always returns the raw result
     * and pushes an event so the update modal appears — explicit user action
     * overrides any previous dismissal. The pushed event carries
     * `manual: true` so App.jsx shows it without the snooze gate. */
    handle('updates:check', async () => {
        /* Rukn 1.1.13: no token — the public releases repo answers
         * anonymous callers. Any token passed by an old renderer is
         * ignored. */
        const res = await updates.check();
        if (res.updateAvailable) {
            const win = getWin();
            if (win && !win.isDestroyed()) win.webContents.send('updates:available', { ...res, manual: true });
        }
        return res;
    }, { rateLimit: false });

    /* "لا تظهر مجدداً" — suppresses the popup for this version; a newer
     * version in the future will still notify. Stored as the plain
     * version, which main.mjs's startup check already honours. */
    handle('updates:dismiss', (version) => {
        settings.set('update_dismissed_version', String(version || '').slice(0, 50));
        return true;
    });

    /* Rukn 1.1.13 "لاحقاً" — snooze this version: hidden for 24 hours,
     * then it may be shown again (at most once a day). Stored as
     * "version@ISO-time" in the same setting; see shouldShowUpdate()
     * in updates.service.mjs for why the "@…" form is used. */
    handle('updates:dismiss-later', (version) => {
        settings.set('update_dismissed_version', formatSnoozedDismissal(version));
        return true;
    });

    /* Rukn 1.1.13: the renderer asks this before showing a startup
     * (non-manual) update notice, so a snoozed version stays hidden
     * for a day. Manual checks bypass it (they carry manual: true). */
    handle('updates:should-show', (version) => {
        const dismissed = settings.get().update_dismissed_version;
        return shouldShowUpdate({ latestVersion: version, dismissedValue: dismissed });
    }, { rateLimit: false });

    /* Rukn 1.1.13 "حدّث الآن" — run the update INTERACTIVELY in a
     * visible terminal (Linux: gnome-terminal/konsole/xterm running the
     * apt/snap/flatpak command, so the user types their password there;
     * Windows: a visible PowerShell window) or open the release
     * download page (macOS / no asset known). sudo is NEVER run
     * silently in the background. Returns a stable result object so
     * the modal can report what happened. `download` + `installMethod`
     * come from the check result when the confirm screen ran first. */
    handle('updates:update-now', async (opts = {}) => {
        const rawUrl = opts && typeof opts.url === 'string' && opts.url.trim() ? opts.url.trim() : RELEASES_URL;
        const v = validateExternalUrl(rawUrl);
        const releaseUrl = v.ok ? v.url : RELEASES_URL;
        const download = opts && typeof opts.download === 'object' ? opts.download : null;
        if (download && download.url && !isPublicReleaseUrl(download.url)) throw new Error('untrusted download url');
        const installMethod = opts && typeof opts.installMethod === 'string' && opts.installMethod ? opts.installMethod : null;
        /* Rukn 1.1.16: the running AppImage file ($APPIMAGE) — an
         * AppImage update replaces THAT file in place, never a second
         * file in Downloads. */
        const currentAppImage = process.env.APPIMAGE || '';
        return launchUpdateTerminal({ releaseUrl, download, installType: installMethod, currentAppImage });
    }, { rateLimit: false });

    /* Visible-terminal update (MOHAMED 2026-11-30: approved explicitly).
     * The confirm screen in the app calls this FIRST to learn what
     * will happen — steps + exact commands — before any terminal
     * opens. `terminal` is null when no terminal is installed, so the
     * UI can offer the direct-download fallback instead. (Integration:
     * the tree's launchUpdateTerminal runs the update; this plan is
     * built from the same update-check.mjs builders, so the confirm
     * screen and the run can never disagree.) */
    handle('updates:visible-plan', async (opts = {}) => {
        const download = opts && typeof opts.download === 'object' ? opts.download : null;
        if (download && download.url && !isPublicReleaseUrl(download.url)) {
            throw new Error('untrusted download url');
        }
        const installMethod = String((opts && opts.installMethod) || 'unknown');
        const platform = process.platform;
        let terminal = null;
        if (platform === 'linux') {
            const available = await findAvailableTerminals({ platform });
            terminal = pickTerminal({ platform, available });
        } else if (platform === 'win32') {
            terminal = 'powershell';
        }
        /* Rukn 1.1.16: the running AppImage file ($APPIMAGE), so the
         * confirm screen shows the in-place replace plan. */
        const currentAppImage = process.env.APPIMAGE || '';
        return buildVisibleUpdatePlan({ platform, installMethod, download, terminal, currentAppImage });
    }, { rateLimit: false });

    /* Runs the visible update: opens the terminal in front of the user
     * and the update happens there step by step. Returns
     * { ok, terminal } or { ok: false, reason } — 'no-terminal' means
     * the UI must show the direct-download fallback. */
    handle('updates:run-visible', async (opts = {}) => {
        const download = opts && typeof opts.download === 'object' ? opts.download : null;
        if (download && download.url && !isPublicReleaseUrl(download.url)) {
            throw new Error('untrusted download url');
        }
        const installMethod = opts && typeof opts.installMethod === 'string' && opts.installMethod ? opts.installMethod : null;
        const currentAppImage = process.env.APPIMAGE || '';
        return launchUpdateTerminal({ releaseUrl: RELEASES_URL, download, installType: installMethod, currentAppImage });
    }, { rateLimit: false });

    /* "حدّث الآن" / "نزّلها" — download the picked release asset for
     * this platform into Downloads, with progress events. Returns
     * { path, existed } on success. */
    handle('updates:download', async (opts = {}) => {
        const url = String((opts && opts.url) || '');
        const filename = String((opts && opts.filename) || '').replace(/[/\\?%*:|"<>]/g, '_');
        if (!isPublicReleaseUrl(url)) throw new Error('untrusted download url');
        if (!filename) throw new Error('missing filename');
        const destPath = path.join(app.getPath('downloads'), filename);
        if (fs.existsSync(destPath)) return { path: destPath, existed: true };
        const win = getWin();
        const emit = (p) => {
            if (win && !win.isDestroyed()) win.webContents.send('updates:download-progress', p);
        };
        try {
            await downloadAsset(url, destPath, emit);
            let done = 0;
            try { done = fs.statSync(destPath).size; } catch (_) { /* already downloaded */ }
            emit({ received: done, total: 0, percent: 100 });
            return { path: destPath, existed: false };
        } catch (e) {
            logger.warn('update download failed', { error: e.message });
            throw e;
        }
    }, { rateLimit: false });

    /* Open the downloaded installer/package with the system default app
     * (double-click behaviour: runs the .exe installer, opens the .deb /
     * AppImage with its handler). Only files inside Downloads are opened. */
    handle('updates:open-downloaded', (filePath) => {
        const p = String(filePath || '');
        const downloads = app.getPath('downloads');
        if (!p || !p.startsWith(downloads + path.sep)) return false;
        if (!fs.existsSync(p)) return false;
        shell.openPath(p);
        return true;
    });
}
