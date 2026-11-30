/* Rukn 1.1.16 — Google sign-in (Supabase Auth, PKCE + loopback).
 *
 * One big button in the Account page → this service opens the SYSTEM
 * browser at the Supabase Google authorize URL (Google shows its normal
 * account picker — the accounts on the device) → the user picks an
 * account → Supabase redirects the browser to a loopback URL on this
 * machine (http://127.0.0.1:<port>/auth/callback?code=…) → this service
 * exchanges the code (+ the PKCE verifier, which never left the device)
 * for a Supabase session and returns it to the renderer. Signed in, done.
 *
 * Why a loopback server and not a custom `rukn://` protocol: it works
 * identically in every package (Snap strict confinement, AppImage, .deb,
 * NSIS, .appx) with no OS protocol registration, and GoTrue always
 * allows localhost redirect URLs — no dashboard allowlisting needed.
 *
 * The module is dependency-injected (server factory / openExternal /
 * fetch / ports / timeout) so it is unit-testable in plain node — the
 * Electron `shell` import is lazy (dynamic import) for the same reason.
 * No token is ever written to a file; the session is returned to the
 * renderer, which stores it on-device only (localStorage, like before).
 */

import http from 'node:http';
import {
    createPkcePair, buildGoogleAuthUrl, exchangePkceCode,
    parseAuthCallback, randomHex,
} from '../../renderer/src/lib/sync.js';

/* Fixed loopback ports (first free one wins) + callback path. */
export const AUTH_CALLBACK_PORTS = [54713, 54714, 54715];
export const AUTH_CALLBACK_PATH = '/auth/callback';
export const AUTH_TIMEOUT_MS = 5 * 60 * 1000; // the user has 5 minutes to pick an account

const SUCCESS_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رُكن</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:48px 16px;color:#222}h1{color:#b8860b;font-size:22px}p{font-size:15px;line-height:2}</style></head><body><h1>تم تسجيل الدخول بنجاح</h1><p>يمكنك إغلاق هذه الصفحة والعودة إلى تطبيق رُكن.</p></body></html>`;
const CANCELLED_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رُكن</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:48px 16px;color:#222}h1{font-size:22px}p{font-size:15px;line-height:2}</style></head><body><h1>أُلغي تسجيل الدخول</h1><p>يمكنك إغلاق هذه الصفحة والعودة إلى تطبيق رُكن والمحاولة مجدداً.</p></body></html>`;

function isPlaceholder(v) {
    return !v || /YOUR_PROJECT|PASTE_YOUR/.test(String(v));
}

async function defaultOpenExternal(url) {
    const { shell } = await import('electron');
    return shell.openExternal(url);
}

/* Start a loopback HTTP server on the first free port in `ports`.
 * Resolves { server, port }; rejects when every port is taken. */
async function listenOnLoopback(createServerFn, handler, ports) {
    let lastError = null;
    for (const port of ports) {
        const server = createServerFn(handler);
        try {
            await new Promise((resolve, reject) => {
                const onError = (e) => reject(e);
                server.once('error', onError);
                server.listen(port, '127.0.0.1', () => {
                    server.removeListener('error', onError);
                    resolve();
                });
            });
            return { server, port };
        } catch (e) {
            lastError = e;
            try { server.close(); } catch (_) {}
        }
    }
    throw lastError || new Error('تعذر فتح منفذ محلي لتسجيل الدخول');
}

/* One sign-in at a time — a second click while one is in flight returns
 * the same promise instead of opening a second browser tab. */
let _inFlight = null;
export function signInWithGoogle(options = {}) {
    if (_inFlight) return _inFlight;
    _inFlight = _signInWithGoogle(options).finally(() => { _inFlight = null; });
    return _inFlight;
}

async function _signInWithGoogle({
    supabaseUrl,
    anonKey,
    timeoutMs = AUTH_TIMEOUT_MS,
    ports = AUTH_CALLBACK_PORTS,
    createServerFn = http.createServer,
    openExternalFn = defaultOpenExternal,
    fetchImpl = (typeof fetch !== 'undefined' ? fetch : null),
} = {}) {
    if (isPlaceholder(supabaseUrl) || isPlaceholder(anonKey)) {
        throw new Error('المزامنة غير مفعّلة بعد — تُفعَّل بعد إعداد المشروع المجاني');
    }
    const { verifier, challenge } = await createPkcePair();
    const state = randomHex(16);
    let server = null;
    try {
        const { code } = await new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) { settled = true; reject(new Error('انتهت مهلة تسجيل الدخول — أعد المحاولة')); }
            }, timeoutMs);
            const done = (fn) => (value) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                fn(value);
            };
            const resolveOnce = done(resolve);
            const rejectOnce = done(reject);
            const handler = (req, res) => {
                try {
                    const parsed = parseAuthCallback(`http://127.0.0.1${req.url || ''}`);
                    if (!parsed || parsed.path !== AUTH_CALLBACK_PATH) {
                        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
                        res.end('<h1>404</h1>');
                        return;
                    }
                    if (parsed.state && parsed.state !== state) {
                        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
                        res.end(CANCELLED_HTML);
                        rejectOnce(new Error('طلب تسجيل دخول غير صالح — أعد المحاولة'));
                        return;
                    }
                    if (parsed.error) {
                        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                        res.end(CANCELLED_HTML);
                        rejectOnce(new Error('أُلغي تسجيل الدخول أو رُفض — حاول مجدداً'));
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                    res.end(SUCCESS_HTML);
                    resolveOnce({ code: parsed.code });
                } catch (e) {
                    rejectOnce(e);
                }
            };
            listenOnLoopback(createServerFn, handler, ports)
                .then(({ server: s, port }) => {
                    server = s;
                    const redirectTo = `http://127.0.0.1:${port}${AUTH_CALLBACK_PATH}`;
                    const url = buildGoogleAuthUrl({
                        url: supabaseUrl, anonKey,
                        codeChallenge: challenge, redirectTo, state,
                    });
                    return openExternalFn(url);
                })
                .catch(rejectOnce);
        });
        return exchangePkceCode({
            url: supabaseUrl, anonKey, code, verifier, fetchImpl,
        });
    } finally {
        if (server) {
            try { await new Promise((r) => server.close(() => r())); } catch (_) {}
        }
    }
}
