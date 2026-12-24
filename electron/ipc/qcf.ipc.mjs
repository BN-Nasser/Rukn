/* QCF V2 pack IPC: status / user-triggered download (progress events)
 * / cancel / delete / validated per-page code_v2 words. The renderer
 * can never name a URL or a path — the CDN and userData locations are
 * fixed in the service. */

import { handle, num } from './helpers.mjs';

export function registerQcfIpc({ qcf }) {
    handle('qcf:status', () => qcf.status());

    handle('qcf:download', (event) => qcf.download((progress) => {
        try { event.sender.send('qcf:progress', progress); } catch (_) { /* window gone */ }
    }), { rateLimit: false });

    handle('qcf:cancel', () => qcf.cancel(), { rateLimit: false });
    handle('qcf:remove', () => qcf.remove(), { rateLimit: false });

    /* Words for one page (code_v2 + verse_key + line), or null when
     * no synced data exists — the reader falls back to DigitalKhatt. */
    handle('qcf:pageData', (page) => qcf.pageData(num(page, 0, 1, 604)));
}
