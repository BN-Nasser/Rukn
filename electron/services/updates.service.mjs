/* Update service: checks the official GitHub releases for a newer version.
 * - Single GitHub API call with timeout + size cap (never blocks the app)
 * - Silent on failure (offline / rate-limit) — the app must never nag
 * - Version comparison against the running app version
 *
 * Rukn 1.1.13: the check moved from the PRIVATE code repo
 * (BN-Nasser/Rukn — anonymous calls 404 there since 1.1.11) to the
 * PUBLIC releases mirror BN-Nasser/Rukn-releases. No token is needed
 * any more — the token parameter is kept only so old renderer calls
 * still work, and is deliberately ignored and never sent. Asset download
 * links point at the public mirror (invisible to the user); the
 * user-facing releases page is the official website instead (Rukn 1.1.16
 * — the app never shows a github.com link to the user any more).
 * (Integration note: the tree's parallel 1.1.13 implementation had
 * already dropped the old token-header helper definitions while keeping
 * their call sites, so check() threw ReferenceError — this rewire fixes
 * that too.) */

import { app } from 'electron';
import fs from 'node:fs';
import { fetchJson } from '../core/net.mjs';
import {
    UPDATE_API_URL,
    PUBLIC_RELEASES_URL,
    detectInstallMethod,
    detectInstalledCopies,
    summarizeRelease,
} from '../core/update-check.mjs';
import logger from '../core/logger.mjs';

export const RELEASES_URL = PUBLIC_RELEASES_URL;

/* Detect how this copy was installed (Snap / Flatpak / PPA / .deb /
 * AppImage / unknown) from THIS process — its env + its own
 * executable path — never from system-wide files alone. Rukn 1.1.16:
 * the old call passed no execPath, so an AppImage copy running on a
 * machine that also has the PPA installed was misread as 'ppa'. */
export function detectCurrentInstallMethod() {
    return detectInstallMethod({
        platform: process.platform,
        env: process.env,
        exists: (p) => {
            try { return fs.existsSync(p); } catch (_) { return false; }
        },
        execPath: process.execPath,
        currentAppImage: process.env.APPIMAGE || '',
    });
}

/* Rukn 1.1.13 — "later" (snooze) vs "never again" (permanent).
 * The pure helpers live in update-terminal.mjs (plain node, no Electron
 * import, so they are unit-testable) and are re-exported here; the
 * storage rule is documented there. Both are stored in the existing
 * `update_dismissed_version` setting (no new settings key —
 * SettingsService drops unknown keys on load).
 *  - Permanent: the plain version, e.g. "1.1.14". main.mjs already
 *    skips the notice when latestVersion equals this value, so a
 *    permanently dismissed version never nags again.
 *  - Snooze: "1.1.14@2026-11-30T07:00:00.000Z". The "@…" suffix makes
 *    main.mjs's equality check miss, so the startup check still pushes
 *    the event — and the renderer gates it with shouldShowUpdate()
 *    (via the `updates:should-show` IPC): hidden for 24h after the
 *    snooze, shown again at most once a day after that. */
export {
    UPDATE_SNOOZE_MS,
    formatSnoozedDismissal,
    parseDismissedVersion,
    shouldShowUpdate,
} from './update-terminal.mjs';

class UpdateService {
    /* Fresh check against the PUBLIC releases repo. Resolves with a
     * stable result object — never throws, so callers don't need
     * try/catch. The optional `token` argument is accepted for
     * backwards compatibility and ignored: the public repo needs none. */
    async check(_token) {
        const currentVersion = app.getVersion();
        const installMethod = detectCurrentInstallMethod();
        try {
            const json = await fetchJson(UPDATE_API_URL);
            const result = summarizeRelease(json, {
                currentVersion,
                platform: process.platform,
                installMethod,
            });
            if (!result) {
                return { updateAvailable: false, currentVersion, installMethod };
            }
            /* Rukn 1.1.16 — duplicate installs: which methods are
             * present on this machine (e.g. ['appimage','ppa','snap']
             * on a machine with all three). The UI can warn the user
             * that the same app is installed more than once; the
             * updater itself already updates THIS copy in place. */
            const installedCopies = detectInstalledCopies({
                platform: process.platform,
                env: process.env,
                exists: (p) => {
                    try { return fs.existsSync(p); } catch (_) { return false; }
                },
                execPath: process.execPath,
                currentAppImage: process.env.APPIMAGE || '',
            });
            return { ...result, installedCopies };
        } catch (e) {
            logger.warn('update check failed', { error: e.message });
            return {
                updateAvailable: false,
                currentVersion,
                installMethod,
                error: e.message,
            };
        }
    }
}

export default UpdateService;
