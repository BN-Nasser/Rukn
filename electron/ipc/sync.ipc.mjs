/* Sync IPC: loopback OAuth + encrypted session store. The renderer
 * owns PKCE and all Supabase REST calls; main only opens the browser
 * and guards the refresh token. */

import { handle } from './helpers.mjs';
import { runLoopbackOAuth, readSyncSession, writeSyncSession } from '../services/sync-oauth.service.mjs';

export function registerSyncIpc() {
    handle('sync:oauth', (urlTemplate) => runLoopbackOAuth(String(urlTemplate || '').slice(0, 4096)),
        { rateLimit: false });
    handle('sync:session:get', () => readSyncSession());
    handle('sync:session:set', (session) => writeSyncSession(
        session && typeof session === 'object' ? session : null));
    /* named vaults: 'sync' (Supabase) | 'drive' (Google Drive) */
    handle('sync:vault:get', (name) => readSyncSession(String(name || '')));
    handle('sync:vault:set', (name, session) => writeSyncSession(
        session && typeof session === 'object' ? session : null, String(name || '')));
}
