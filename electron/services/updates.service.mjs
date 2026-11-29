/* Update service: checks the official GitHub repo for a newer release.
 * - Single GitHub API call with timeout + size cap (never blocks the app)
 * - Silent on failure (offline / rate-limit) — the app must never nag
 * - Version comparison against the running app version */

import { app } from 'electron';
import { fetchJson } from '../core/net.mjs';
import { compareVersions, parseRelease } from '../core/versions.mjs';
import logger from '../core/logger.mjs';

const REPO = 'BN-Nasser/Rukn';
const API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;

/* Rukn 1.1.11: the repo is PRIVATE (2026-11-29), so the releases endpoint
 * 404s for anonymous callers. When the user is signed in with GitHub
 * (Account page), the renderer passes their token and the check works;
 * without a token the failure is reported as authRequired so the UI can
 * say so instead of pretending "you are on the latest version". */
export function authHeadersForUpdateCheck(token) {
    const t = typeof token === 'string' ? token.trim() : '';
    return t ? { Authorization: `Bearer ${t}` } : {};
}

/** True when an update-check failure is the private-repo 404 (no token). */
export function isAuthRequiredUpdateError(error, hadToken) {
    if (hadToken) return false;
    return /HTTP 404/.test(String((error && error.message) || error || ''));
}

class UpdateService {
    /* Fresh check against GitHub. Resolves with a stable result object —
     * never throws, so callers don't need try/catch. `token` is the
     * signed-in user's GitHub token (optional); it is only ever sent to
     * api.github.com for this one request and never stored here. */
    async check(token) {
        const currentVersion = app.getVersion();
        const headers = authHeadersForUpdateCheck(token);
        try {
            const json = await fetchJson(API_URL, { headers });
            const release = parseRelease(json);
            if (!release || !release.latestVersion) {
                return { updateAvailable: false, currentVersion };
            }
            return {
                updateAvailable: compareVersions(release.latestVersion, currentVersion) > 0,
                currentVersion,
                latestVersion: release.latestVersion,
                url: release.url || RELEASES_URL,
                notes: release.notes || '',
            };
        } catch (e) {
            logger.warn('update check failed', { error: e.message });
            return {
                updateAvailable: false,
                currentVersion,
                error: e.message,
                ...(isAuthRequiredUpdateError(e, Boolean(headers.Authorization)) ? { authRequired: true } : {}),
            };
        }
    }
}

export default UpdateService;
