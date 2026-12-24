/* Desktop sync auth plumbing (main process only):
 *  - OAuth via the system browser + a one-shot 127.0.0.1 loopback
 *    listener (PKCE happens in the renderer; we only carry the code).
 *  - Session persistence encrypted with Electron safeStorage when the
 *    OS keyring is available, else a 0600 file in userData. Tokens
 *    never enter settings.json, the backup, or the sync payload. */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { shell, safeStorage } from 'electron';
import { USER_DATA_DIR } from '../core/paths.mjs';
import logger from '../core/logger.mjs';

const VAULT_FILES = {
    sync: path.join(USER_DATA_DIR, 'sync-session.bin'),
    drive: path.join(USER_DATA_DIR, 'drive-session.bin'),
};
const SESSION_FILE = VAULT_FILES.sync;
const REDIRECT_PLACEHOLDER = '__RUKN_REDIRECT_URI__';
const OAUTH_TIMEOUT_MS = 180_000;

const SUCCESS_PAGE = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<title>رُكن</title><body style="font-family:system-ui;background:#0a0908;color:#f3ead9;
display:grid;place-items:center;min-height:100vh;margin:0;text-align:center">
<div><div style="font-size:44px;color:#d9b45b">رُكن</div>
<p style="font-size:18px">تم تسجيل الدخول ✓</p>
<p style="opacity:.7">ارجع لتطبيق رُكن — تقدر تقفل الصفحة دي.</p></div></body></html>`;

/* urlTemplate must be an https authorize URL (Supabase Auth or Google
 * OAuth for Drive) containing the redirect placeholder. Returns
 * {code} or {error}. Anything else is refused in the main process. */
export function runLoopbackOAuth(urlTemplate) {
    return new Promise((resolve) => {
        let url;
        try { url = new URL(String(urlTemplate || '').replace(REDIRECT_PLACEHOLDER, 'http://127.0.0.1/')); }
        catch (_) { resolve({ error: 'invalid authorize url' }); return; }
        const isSupabase = url.pathname.endsWith('/auth/v1/authorize');
        const isGoogle = url.hostname === 'accounts.google.com' && url.pathname === '/o/oauth2/v2/auth';
        if (url.protocol !== 'https:' || !String(urlTemplate).includes(REDIRECT_PLACEHOLDER)
            || (!isSupabase && !isGoogle)) {
            resolve({ error: 'invalid authorize url' });
            return;
        }
        let settled = false;
        let redirectUri = '';
        const server = http.createServer((req, res) => {
            try {
                const reqUrl = new URL(req.url, 'http://127.0.0.1');
                if (reqUrl.pathname !== '/auth/callback') { res.writeHead(404).end(); return; }
                const code = reqUrl.searchParams.get('code');
                const error = reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('error');
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(SUCCESS_PAGE);
                finish(code ? { code, redirectUri } : { error: error || 'no code returned' });
            } catch (_) { res.writeHead(400).end(); }
        });
        const timer = setTimeout(() => finish({ error: 'timeout' }), OAUTH_TIMEOUT_MS);
        function finish(result) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { server.close(); } catch (_) { /* already closed */ }
            resolve(result);
        }
        server.on('error', (e) => finish({ error: String(e.message || e) }));
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            redirectUri = `http://127.0.0.1:${port}/auth/callback`;
            const finalUrl = String(urlTemplate).replace(REDIRECT_PLACEHOLDER, encodeURIComponent(redirectUri));
            shell.openExternal(finalUrl).catch((e) => {
                logger.error('sync oauth openExternal failed', { error: String(e) });
                finish({ error: 'could not open browser' });
            });
        });
    });
}

export function readSyncSession(name = 'sync') {
    const file = VAULT_FILES[name];
    if (!file) return null;
    try {
        const raw = fs.readFileSync(file);
        const text = safeStorage.isEncryptionAvailable()
            ? safeStorage.decryptString(raw)
            : raw.toString('utf8');
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) { return null; }
}

export function writeSyncSession(session, name = 'sync') {
    const file = VAULT_FILES[name];
    if (!file) return false;
    try {
        if (!session) {
            fs.rmSync(file, { force: true });
            return true;
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const text = JSON.stringify(session);
        const data = safeStorage.isEncryptionAvailable()
            ? safeStorage.encryptString(text)
            : Buffer.from(text, 'utf8');
        fs.writeFileSync(file, data, { mode: 0o600 });
        return true;
    } catch (e) {
        logger.error('sync session save failed', { error: String(e) });
        return false;
    }
}
