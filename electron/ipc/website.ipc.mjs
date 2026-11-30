/* Rukn 1.1.13 — official website opener + visible-terminal repair.
 *
 * The website is https://rukn-monasser.vercel.app/ — opening it must
 * never fail silently. `website:open` validates the URL (official host
 * only), awaits shell.openExternal and returns { ok, error } so the UI
 * can say what failed. `website:repair` opens a VISIBLE terminal that
 * runs a diagnostic the user can watch (HTTP check + xdg-open), and
 * reports what happened afterwards. */

import { handle } from './helpers.mjs';
import logger from '../core/logger.mjs';
import {
    WEBSITE_URL,
    validateExternalUrl,
    isWebsiteUrl,
    openExternalUrl,
    launchWebsiteRepairTerminal,
} from '../services/update-terminal.mjs';

export function registerWebsiteIpc() {
    /* Open the official website. Only the official host is accepted —
     * every other URL is refused here; general links keep using the
     * existing `openExternal` channel (hardened renderer-side in
     * bridge.js). Returns { ok } / { ok: false, error } — never throws
     * for a failed open, so the renderer can show the repair flow. */
    handle('website:open', async (url) => {
        const target = url ? String(url) : WEBSITE_URL;
        const v = validateExternalUrl(target);
        if (!v.ok) return { ok: false, error: 'invalid-url' };
        if (!isWebsiteUrl(v.url)) return { ok: false, error: 'not-official-website' };
        const res = await openExternalUrl(v.url);
        if (!res.ok) logger.error('website open failed', { error: res.error, url: v.url });
        return res;
    }, { rateLimit: false });

    /* Visible-terminal repair: runs the diagnostic command where the
     * user can see it and reports the outcome back to the UI. */
    handle('website:repair', async () => {
        const res = await launchWebsiteRepairTerminal({ url: WEBSITE_URL });
        if (!res.ok) logger.error('website repair terminal failed', { error: res.error });
        return res;
    }, { rateLimit: false });
}
