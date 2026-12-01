// Rukn 1.1.16 — Google sign-in only (Supabase Auth, PKCE + loopback).
//
// Pure-logic tests (no Electron, no real browser): PKCE pair building,
// the authorize URL, callback parsing, the code exchange, the Supabase
// adapter's refresh-on-401, the loopback auth service end-to-end (real
// local HTTP server, stubbed browser + token endpoint), the bundled
// config (real values now), the old-profile migration, and a sweep asserting
// no GitHub remains in any user-facing app file.
//
// The invisible backend is intentionally NOT swept: the update check
// still calls the public releases mirror API and the course player
// still downloads yt-dlp from its releases (neither is ever shown to
// the user). Those live in electron/core/update-check.mjs,
// electron/services/updates.service.mjs, electron/services/
// update-terminal.mjs and electron/services/courses.service.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import {
    createPkcePair, buildGoogleAuthUrl, exchangePkceCode, parseAuthCallback,
    createSupabaseAdapter, emptySnapshot,
} from '../renderer/src/lib/sync.js';
import {
    SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured, isPlaceholderSupabaseValue,
} from '../renderer/src/lib/sync-config.js';
import {
    loadProfile, saveProfile, loadSyncConfig, isBackendConfigured, PROFILE_KEY,
} from '../renderer/src/lib/account.js';
import { signInWithGoogle, AUTH_CALLBACK_PATH } from '../electron/services/auth.service.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

/* ---------- test helpers ---------- */
function mockFetch(handler) {
    const prev = globalThis.fetch;
    globalThis.fetch = handler;
    return () => {
        if (prev === undefined) delete globalThis.fetch;
        else globalThis.fetch = prev;
    };
}
function jsonResponse(data, status = 200) {
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(data), json: async () => data };
}
function fakeStorage(initial = {}) {
    const m = new Map(Object.entries(initial));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
        _map: m,
    };
}
function withStorage(store, fn) {
    const prev = globalThis.localStorage;
    globalThis.localStorage = store;
    try { return fn(); } finally {
        if (prev === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prev;
    }
}

/* ---------- PKCE ---------- */
test('1.1.16 pkce: verifier is 43 URL-safe chars; challenge is base64url(sha256(verifier))', async () => {
    const pair = await createPkcePair();
    assert.match(pair.verifier, /^[A-Za-z0-9_-]{43}$/);
    assert.match(pair.challenge, /^[A-Za-z0-9_-]{43}$/);
    const expected = createHash('sha256').update(pair.verifier).digest('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    assert.equal(pair.challenge, expected);
    // Random every time: two pairs never share a verifier.
    const pair2 = await createPkcePair();
    assert.notEqual(pair2.verifier, pair.verifier);
});

test('1.1.16 pkce: deterministic with injected bytes (verifier = base64url of the bytes)', async () => {
    const bytes = new Uint8Array(32).fill(7);
    const pair = await createPkcePair({ bytes });
    assert.equal(pair.verifier, 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc');
    const expected = createHash('sha256').update(pair.verifier).digest('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    assert.equal(pair.challenge, expected);
});

test('1.1.16 pkce: authorize URL carries provider + S256 challenge + loopback redirect + state', () => {
    const url = buildGoogleAuthUrl({
        url: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        codeChallenge: 'CHALLENGE', redirectTo: 'http://127.0.0.1:54713/auth/callback', state: 'STATE-1',
    });
    const u = new URL(url);
    assert.equal(u.origin + u.pathname, 'https://xyz.supabase.co/auth/v1/authorize');
    assert.equal(u.searchParams.get('provider'), 'google');
    assert.equal(u.searchParams.get('code_challenge'), 'CHALLENGE');
    assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(u.searchParams.get('redirect_to'), 'http://127.0.0.1:54713/auth/callback');
    assert.equal(u.searchParams.get('state'), 'STATE-1');
    assert.equal(u.searchParams.get('apikey'), 'eyJ-test');
});

test('1.1.16 pkce: callback parsing — code + state, error, and null for non-auth URLs', () => {
    const ok = parseAuthCallback('http://127.0.0.1:54713/auth/callback?code=CODE-1&state=STATE-1');
    assert.equal(ok.code, 'CODE-1');
    assert.equal(ok.state, 'STATE-1');
    assert.equal(ok.path, '/auth/callback');
    assert.equal(ok.error, '');
    const err = parseAuthCallback('http://127.0.0.1:54713/auth/callback?error=access_denied&error_description=denied');
    assert.equal(err.code, '');
    assert.equal(err.error, 'access_denied');
    assert.equal(parseAuthCallback('http://127.0.0.1:54713/auth/callback'), null);
    assert.equal(parseAuthCallback('http://127.0.0.1:54713/favicon.ico'), null);
    assert.equal(parseAuthCallback('not a url'), null);
});

test('1.1.16 pkce: code exchange posts auth_code + verifier and returns the session', async () => {
    let seen = null;
    const restore = mockFetch(async (url, opts) => {
        seen = { url, opts };
        return jsonResponse({ access_token: 'access-1', refresh_token: 'refresh-1', user: { id: 'u-1', email: 'a@b.c' } });
    });
    try {
        const session = await exchangePkceCode({
            url: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
            code: 'CODE-1', verifier: 'VERIFIER-1',
        });
        assert.match(seen.url, /\/auth\/v1\/token\?grant_type=pkce/);
        assert.equal(seen.opts.method, 'POST');
        const body = JSON.parse(seen.opts.body);
        assert.equal(body.auth_code, 'CODE-1');
        assert.equal(body.code_verifier, 'VERIFIER-1');
        assert.equal(session.accessToken, 'access-1');
        assert.equal(session.refreshToken, 'refresh-1');
        assert.equal(session.user.id, 'u-1');
    } finally { restore(); }
    const restore2 = mockFetch(async () => jsonResponse({}));
    try {
        await assert.rejects(() => exchangePkceCode({ url: 'https://xyz.supabase.co', anonKey: 'k', code: 'x', verifier: 'y' }), /تعذر إكمال تسجيل Google/);
    } finally { restore2(); }
});

/* ---------- Supabase adapter: refresh-on-401 ---------- */
test('1.1.16 supabase: 401 refreshes the token once and retries; the renewed token is kept', async () => {
    const adapter = createSupabaseAdapter({
        url: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        accessToken: 'old-access', refreshToken: 'refresh-1', userId: 'u-1',
    });
    const restCalls = [];
    const restore = mockFetch(async (url, opts = {}) => {
        if (url.includes('/rest/v1/rukn_sync')) {
            restCalls.push(url);
            if (restCalls.length === 1) return jsonResponse({ message: 'Unauthorized' }, 401);
            return jsonResponse([{ snapshot: emptySnapshot('dev-a') }]);
        }
        if (url.includes('/auth/v1/token?grant_type=refresh_token')) {
            const body = JSON.parse(opts.body);
            assert.equal(body.refresh_token, 'refresh-1');
            return jsonResponse({ access_token: 'new-access', refresh_token: 'refresh-2', user: { id: 'u-1' } });
        }
        return jsonResponse({}, 404);
    });
    try {
        const snap = await adapter.fetchSnapshot();
        assert.ok(snap && snap.version === 1);
        assert.equal(restCalls.length, 2, 'one 401, one retry after refresh');
        assert.equal(adapter.token, 'new-access');
        assert.equal(adapter.refreshToken, 'refresh-2');
    } finally { restore(); }
});

test('1.1.16 supabase: a failed refresh surfaces the error (no silent sign-out, token unchanged)', async () => {
    const adapter = createSupabaseAdapter({
        url: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        accessToken: 'old-access', refreshToken: 'bad-refresh', userId: 'u-1',
    });
    let refreshCalls = 0;
    const restore = mockFetch(async (url) => {
        if (url.includes('/rest/v1/')) return jsonResponse({ message: 'Unauthorized' }, 401);
        if (url.includes('grant_type=refresh_token')) {
            refreshCalls++;
            return jsonResponse({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }, 400);
        }
        return jsonResponse({}, 404);
    });
    try {
        await assert.rejects(() => adapter.fetchSnapshot(), /Invalid Refresh Token/);
        assert.equal(refreshCalls, 1, 'refresh tried exactly once');
        assert.equal(adapter.token, 'old-access', 'the stored token is untouched');
    } finally { restore(); }
});

test('1.1.16 supabase: 401 without a refresh token throws at once (no refresh attempt)', async () => {
    const adapter = createSupabaseAdapter({
        url: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        accessToken: 'old-access', userId: 'u-1',
    });
    const seen = [];
    const restore = mockFetch(async (url) => {
        seen.push(url);
        if (url.includes('/rest/v1/')) return jsonResponse({ message: 'Unauthorized' }, 401);
        return jsonResponse({}, 404);
    });
    try {
        const err = await adapter.fetchSnapshot().then(() => null, (e) => e);
        assert.equal(err.status, 401);
        assert.ok(!seen.some((u) => u.includes('grant_type=refresh_token')), 'no refresh attempted');
    } finally { restore(); }
});

/* ---------- auth service: loopback flow end-to-end ---------- */
test('1.1.16 auth service: full Google sign-in via loopback (real server, stubbed browser + token endpoint)', async () => {
    let authorizeUrl = '';
    const fetchStub = async (url, opts) => {
        assert.match(url, /\/auth\/v1\/token\?grant_type=pkce/);
        const body = JSON.parse(opts.body);
        assert.equal(body.auth_code, 'auth-code-123');
        assert.ok(body.code_verifier && body.code_verifier.length >= 43);
        return jsonResponse({ access_token: 'access-1', refresh_token: 'refresh-1', user: { id: 'u-1', email: 'a@b.c' } });
    };
    // The "browser": Google shows the picker, then Supabase redirects the
    // browser back to the loopback callback with the code + state.
    const openExternalStub = async (url) => {
        authorizeUrl = url;
        const u = new URL(url);
        const redirectTo = u.searchParams.get('redirect_to');
        const state = u.searchParams.get('state');
        const res = await fetch(`${redirectTo}?code=auth-code-123&state=${encodeURIComponent(state)}`);
        const text = await res.text();
        assert.match(text, /تم تسجيل الدخول بنجاح/);
    };
    const session = await signInWithGoogle({
        supabaseUrl: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        openExternalFn: openExternalStub, fetchImpl: fetchStub,
    });
    assert.equal(session.accessToken, 'access-1');
    assert.equal(session.refreshToken, 'refresh-1');
    assert.equal(session.user.id, 'u-1');
    const au = new URL(authorizeUrl);
    assert.equal(au.searchParams.get('provider'), 'google');
    assert.equal(au.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(au.searchParams.get('code_challenge'));
    assert.ok(au.searchParams.get('redirect_to').startsWith('http://127.0.0.1:'));
    assert.equal(new URL(au.searchParams.get('redirect_to')).pathname, AUTH_CALLBACK_PATH);
});

test('1.1.16 auth service: placeholder config rejects without opening a browser', async () => {
    let opened = 0;
    await assert.rejects(() => signInWithGoogle({
        supabaseUrl: 'https://YOUR_PROJECT.supabase.co', anonKey: 'eyJ-test',
        openExternalFn: async () => { opened++; },
    }), /غير مفعّلة/);
    assert.equal(opened, 0);
});

test('1.1.16 auth service: a callback with the wrong state is rejected (CSRF)', async () => {
    const openExternalStub = async (url) => {
        const u = new URL(url);
        const redirectTo = u.searchParams.get('redirect_to');
        await fetch(`${redirectTo}?code=auth-code-123&state=WRONG-STATE`);
    };
    await assert.rejects(() => signInWithGoogle({
        supabaseUrl: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        openExternalFn: openExternalStub, fetchImpl: async () => jsonResponse({}),
    }), /غير صالح/);
});

test('1.1.16 auth service: no callback within the timeout rejects, and the port is freed', async () => {
    await assert.rejects(() => signInWithGoogle({
        supabaseUrl: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        timeoutMs: 50,
        openExternalFn: async () => { /* the user never picks an account */ },
        fetchImpl: async () => jsonResponse({}),
    }), /انتهت مهلة تسجيل الدخول/);
    // A second sign-in right after the timeout must still work — the
    // timed-out server was closed and the port is free again.
    const session = await signInWithGoogle({
        supabaseUrl: 'https://xyz.supabase.co', anonKey: 'eyJ-test',
        openExternalFn: async (url) => {
            const u = new URL(url);
            await fetch(`${u.searchParams.get('redirect_to')}?code=c2&state=${u.searchParams.get('state')}`);
        },
        fetchImpl: async () => jsonResponse({ access_token: 'a2', refresh_token: 'r2', user: { id: 'u-2' } }),
    });
    assert.equal(session.accessToken, 'a2');
});

/* ---------- bundled config + profile migration ---------- */
test('1.1.16 config: bundled values are the real project (MOHAMED pasted them)', () => {
    assert.ok(SUPABASE_URL.startsWith('https://') && SUPABASE_URL.endsWith('.supabase.co'), 'URL must be a real Supabase project URL');
    assert.ok(!SUPABASE_URL.includes('YOUR_PROJECT'), 'URL must no longer be a placeholder');
    assert.ok(!SUPABASE_ANON_KEY.includes('PASTE_YOUR'), 'anon key must no longer be a placeholder');
    assert.equal(isPlaceholderSupabaseValue(SUPABASE_URL), false);
    assert.equal(isPlaceholderSupabaseValue(SUPABASE_ANON_KEY), false);
    // placeholder strings are still rejected by the logic itself
    assert.equal(isPlaceholderSupabaseValue('https://YOUR_PROJECT.supabase.co'), true);
    assert.equal(isPlaceholderSupabaseValue('PASTE_YOUR_SUPABASE_ANON_PUBLIC_KEY_HERE'), true);
    assert.equal(isSupabaseConfigured(SUPABASE_URL, SUPABASE_ANON_KEY), true);
    assert.equal(isSupabaseConfigured('https://xyz.supabase.co', 'eyJhbGciOiJ9'), true);
    assert.equal(isBackendConfigured(), true, 'configured now that the real project landed');
    assert.equal(loadSyncConfig().provider, 'supabase');
});

test('1.1.16 config: once the bundled values land, they win over a stored old URL (migration)', () => {
    const store = fakeStorage({
        'rukn-sync-config-v1': JSON.stringify({ provider: 'github', githubClientId: 'Ov23old', supabaseUrl: 'https://old.supabase.co', supabaseAnonKey: 'eyJ-old' }),
    });
    withStorage(store, () => {
        const cfg = loadSyncConfig();
        assert.equal(cfg.provider, 'supabase');
        // Bundled real project wins: all devices converge on the one project.
        // (The stored-value fallback in loadSyncConfig only applies while the
        // bundled values are still placeholders, so it is dormant now.)
        assert.equal(cfg.supabaseUrl, SUPABASE_URL);
        assert.equal(cfg.supabaseAnonKey, SUPABASE_ANON_KEY);
        assert.equal(isBackendConfigured(cfg), true);
    });
});

test('1.1.16 profile: a stored old-provider profile signs out once (token wiped); a Supabase profile is kept', () => {
    const store = fakeStorage({
        [PROFILE_KEY]: JSON.stringify({ provider: 'github', user: { id: '1', login: 'someone' }, token: 'gho_old', createdAt: 1, lastSyncAt: 0 }),
    });
    withStorage(store, () => {
        assert.equal(loadProfile().user, null, 'old-provider profile must not survive');
        assert.equal(store._map.has(PROFILE_KEY), false, 'the stale token is wiped from the device');
        saveProfile({ provider: 'supabase', user: { id: 'u-1', email: 'a@b.c' }, token: 'jwt-1', refreshToken: 'r-1' });
        const p = loadProfile();
        assert.equal(p.provider, 'supabase');
        assert.equal(p.token, 'jwt-1');
        assert.equal(p.refreshToken, 'r-1');
    });
});

/* ---------- seam: renderer → IPC key names must agree ---------- */
// 2026-12-01: Google sign-in failed in the installed 1.1.16 with
// "المزامنة غير مفعّلة بعد" on EVERY click, although the bundled config
// was real. Root cause: the Account page sent the anon key as `anonKey`
// (the name the mobile bridge reads), but the desktop IPC handler read
// `config.supabaseAnonKey` — so main always received `undefined` and the
// placeholder guard threw. The two sides of the IPC boundary must agree
// on the key name; this test pins the seam so it can never drift again.
test('1.1.16 seam: Account page sends the anon key under the names the IPC handler reads', () => {
    const page = read('renderer/src/pages/AccountPage.jsx');
    const ipc = read('electron/ipc/system.ipc.mjs');
    const call = page.match(/signInWithGoogle\(\{\s*supabaseUrl:\s*config\.supabaseUrl,\s*([^}]+)\}\)/);
    assert.ok(call, 'Account page must call signInWithGoogle with { supabaseUrl, ... }');
    const sent = call[1];
    assert.ok(/anonKey:\s*config\.supabaseAnonKey/.test(sent),
        'page must send the key as anonKey (the mobile bridge reads that name)');
    assert.ok(/supabaseAnonKey:\s*config\.supabaseAnonKey/.test(sent),
        'page must also send the key as supabaseAnonKey (the desktop handler reads that name)');
    assert.ok(ipc.includes('config.supabaseAnonKey'),
        'IPC handler must read config.supabaseAnonKey');
    assert.ok(/anonKey:\s*config/.test(ipc),
        'IPC handler must forward the key as anonKey to signInWithGoogle');
});

test('1.1.16 seam: the payload the page builds passes the service placeholder guard (functional)', async () => {
    // The exact payload the Account page builds from the bundled config,
    // run through the same extraction the IPC handler performs.
    const pagePayload = { supabaseUrl: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, supabaseAnonKey: SUPABASE_ANON_KEY };
    const forwarded = {
        supabaseUrl: pagePayload && pagePayload.supabaseUrl,
        anonKey: pagePayload && (pagePayload.supabaseAnonKey || pagePayload.anonKey),
    };
    assert.ok(forwarded.supabaseUrl && forwarded.anonKey, 'the forwarded URL + key must both be present');
    // With a real key the service gets past the placeholder guard and
    // reaches the browser step — stub it to throw a sentinel and assert
    // the error is the sentinel, not the "not enabled" error.
    const sentinel = new Error('browser-stub-called');
    await assert.rejects(
        signInWithGoogle({
            ...forwarded,
            timeoutMs: 5000,
            openExternalFn: async () => { throw sentinel; },
        }),
        (e) => e === sentinel,
    );
    // And the old shape (handler reading only supabaseAnonKey from a
    // payload that only carried anonKey) must still fail the guard —
    // that is exactly what broke 1.1.16.
    await assert.rejects(
        signInWithGoogle({
            supabaseUrl: SUPABASE_URL,
            anonKey: undefined,
            timeoutMs: 5000,
            openExternalFn: async () => {},
        }),
        (e) => /المزامنة غير مفعّلة بعد/.test(e.message),
    );
});

/* ---------- sweep: no GitHub left in any user-facing app file ---------- */
// account.js keeps ONE 'github' string: the migration check above that
// recognises (and wipes) a stored old-provider profile. Everything else
// in these files must be GitHub-free — including comments.
test('1.1.16 sweep: Account page, sync lib, share dialog, Settings, UpdateModal, bridge, preload, IPC, auth service are GitHub-free', () => {
    const files = [
        'renderer/src/pages/AccountPage.jsx',
        'renderer/src/lib/sync.js',
        'renderer/src/lib/sync-config.js',
        'renderer/src/lib/share.js',
        'renderer/src/components/ShareDialog.jsx',
        'renderer/src/pages/SettingsPage.jsx',
        'renderer/src/components/UpdateModal.jsx',
        'renderer/src/lib/bridge.js',
        'electron/preload.cjs',
        'electron/ipc/system.ipc.mjs',
        'electron/services/auth.service.mjs',
        'sync.config.example.json',
    ];
    for (const f of files) {
        assert.ok(!/github/i.test(read(f)), `${f} must not mention GitHub at all`);
    }
    const account = read('renderer/src/lib/account.js');
    assert.ok(!/github\.com|api\.github|githubClientId|validateClientId|createGitHubAdapter|Gist|Device Flow/i.test(account),
        'account.js must not keep any GitHub sign-in code');
    assert.ok(account.includes("p.provider === 'github'"), 'account.js keeps only the migration check for old stored profiles');
    // No config fields at all: no old sign-in strings, no PAT/token
    // field, and not even a text-input placeholder left in the page.
    assert.ok(!/تسجيل الدخول عبر GitHub|Client ID|\bPAT\b|ghp_|githubClientId|setup\./i.test(read('renderer/src/pages/AccountPage.jsx')),
        'Account page must show no config fields and no old sign-in');
    assert.ok(!read('renderer/src/pages/AccountPage.jsx').includes('placeholder='),
        'Account page must have no text-input fields left');
    assert.ok(read('renderer/src/pages/AccountPage.jsx').includes('تسجيل الدخول مع Google'),
        'Account page must offer the one big Google button');
    assert.ok(read('electron/ipc/system.ipc.mjs').includes('auth:google-signin'),
        'the Google sign-in IPC channel must exist');
    assert.ok(read('electron/preload.cjs').includes('signInWithGoogle'),
        'preload must expose signInWithGoogle');
    assert.ok(read('renderer/src/lib/bridge.js').includes('signInWithGoogle'),
        'bridge must expose auth.signInWithGoogle');
});
