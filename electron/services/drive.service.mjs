/* Rukn 1.1.16 — Google Drive for owner-uploaded books (MOHAMED's order).
 *
 * Flow: the OWNER (MOHAMED) uploads a book file himself from a
 * metadata-only card. The file goes to HIS Google Drive, is set PUBLIC,
 * and is listed in a public manifest (rukn-drive-books.json) on the
 * same Drive. Any other user downloads that book from his Drive
 * (public link) — no Drive account needed on their side.
 *
 * OAuth: the owner's own Google Cloud "Desktop app" client (free, he
 * creates it once and pastes its Client ID in Settings). PKCE + a
 * loopback server on 127.0.0.1 — no client secret (public client).
 * Scope is drive.file (least privilege: only files the app creates).
 * Tokens live in USER_DATA_DIR/drive/token.json, encrypted with
 * safeStorage when available, plain JSON otherwise (with a warning).
 *
 * The manifest is PUBLIC: other users fetch it over plain HTTPS with
 * the bundled file id (renderer/src/lib/drive-books.json, filled after
 * the owner's first upload) — no token needed on their side. Until the
 * id ships in a release, only the owner's device knows it (saved in
 * settings as drive_manifest_file_id after his first upload).
 *
 * No accounts are created here and no secrets are recorded — the
 * client id comes from the owner's Settings, the token from his own
 * Google sign-in in the system browser. */

import fs from 'fs-extra';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { shell, safeStorage } from 'electron';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import { DOWNLOADS_DIR, httpDownload } from './books.service.mjs';
import {
    DRIVE_MANIFEST_NAME,
    DRIVE_SCOPE,
    GOOGLE_AUTH_URL,
    GOOGLE_TOKEN_URL,
    DRIVE_API_BASE,
    DRIVE_UPLOAD_BASE,
    driveFileDownloadUrl,
    driveFileDownloadUrlFallback,
    driveFileViewUrl,
    validateManifest,
    manifestEntryForUpload,
    normalizeDriveFileName,
    isAllowedBookFile,
} from '../../renderer/src/lib/drive-books.js';

const DRIVE_DIR = path.join(USER_DATA_DIR, 'drive');
const TOKEN_PATH = path.join(DRIVE_DIR, 'token.json');
const MAX_BOOK_BYTES = 500 * 1024 * 1024;
const CONNECT_TIMEOUT_MS = 5 * 60 * 1000;

const base64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function fetchJson(url, { method = 'GET', headers = {}, body = null, timeoutMs = 30000 } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { method, headers, body, signal: controller.signal });
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch (_) { /* non-JSON body */ }
        return { ok: res.ok, status: res.status, json, text };
    } finally {
        clearTimeout(timer);
    }
}

class DriveService {
    constructor({ settings } = {}) {
        this.settings = settings || null;
    }

    /* ---------- settings helpers ---------- */

    clientId() {
        try {
            const s = this.settings ? this.settings.get() : null;
            return String((s && s.drive_client_id) || '').trim();
        } catch (_) { return ''; }
    }

    manifestFileId() {
        try {
            const s = this.settings ? this.settings.get() : null;
            return String((s && s.drive_manifest_file_id) || '').trim();
        } catch (_) { return ''; }
    }

    saveManifestFileId(id) {
        try {
            if (this.settings && typeof this.settings.set === 'function') {
                this.settings.set('drive_manifest_file_id', String(id || ''));
            }
        } catch (_) { /* settings unavailable — the id still travels in the return value */ }
    }

    /* ---------- token store ---------- */

    loadToken() {
        try {
            if (!fs.existsSync(TOKEN_PATH)) return null;
            const raw = fs.readFileSync(TOKEN_PATH);
            try {
                if (safeStorage.isEncryptionAvailable()) {
                    const dec = safeStorage.decryptString(raw);
                    if (dec) return JSON.parse(dec);
                }
            } catch (_) { /* not encrypted — fall through to plain JSON */ }
            return JSON.parse(raw.toString('utf8'));
        } catch (_) { return null; }
    }

    saveToken(token) {
        fs.ensureDirSync(DRIVE_DIR);
        const payload = JSON.stringify(token);
        try {
            if (safeStorage.isEncryptionAvailable()) {
                fs.writeFileSync(TOKEN_PATH, safeStorage.encryptString(payload));
                return;
            }
        } catch (e) { logger.warn('drive token encrypt failed, storing plain', { error: String(e) }); }
        logger.warn('drive token stored unencrypted (safeStorage unavailable on this machine)');
        fs.writeFileSync(TOKEN_PATH, payload);
    }

    clearToken() {
        try { fs.removeSync(TOKEN_PATH); } catch (_) {}
    }

    /* ---------- OAuth (PKCE + loopback) ---------- */

    async connect(clientId) {
        const id = String(clientId || this.clientId() || '').trim();
        if (!id) throw new Error('no-client-id');
        const verifier = base64url(crypto.randomBytes(48));
        const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
        const state = base64url(crypto.randomBytes(16));
        return new Promise((resolve) => {
            let settled = false;
            /* Assigned in the listen callback, before the browser opens —
             * the callback handler only runs after that, so it is set. */
            let redirectUri = '';
            const finish = (result) => {
                if (settled) return;
                settled = true;
                try { server.close(); } catch (_) {}
                resolve(result);
            };
            const server = http.createServer(async (req, res) => {
                try {
                    const u = new URL(req.url, 'http://127.0.0.1');
                    if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
                    const code = u.searchParams.get('code');
                    const gotState = u.searchParams.get('state');
                    const error = u.searchParams.get('error');
                    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                    res.end('<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>تم الربط بنجاح</h2><p>يمكنك إغلاق هذه النافذة والعودة إلى تطبيق رُكن.</p></body></html>');
                    if (error) { finish({ ok: false, error: 'denied' }); return; }
                    if (!code || gotState !== state) { finish({ ok: false, error: 'bad-callback' }); return; }
                    try {
                        const token = await this.exchangeCode(code, verifier, redirectUri, id);
                        this.saveToken(token);
                        const email = await this.fetchAccountEmail(token.accessToken).catch(() => '');
                        finish({ ok: true, email });
                    } catch (e) {
                        logger.warn('drive connect exchange failed', { error: String(e) });
                        finish({ ok: false, error: 'exchange-failed' });
                    }
                } catch (e) {
                    finish({ ok: false, error: String(e && e.message || e) });
                }
            });
            server.on('error', () => finish({ ok: false, error: 'loopback-failed' }));
            server.listen(0, '127.0.0.1', () => {
                const port = server.address().port;
                redirectUri = `http://127.0.0.1:${port}/callback`;
                const params = new URLSearchParams({
                    client_id: id,
                    redirect_uri: redirectUri,
                    response_type: 'code',
                    scope: DRIVE_SCOPE,
                    code_challenge: challenge,
                    code_challenge_method: 'S256',
                    access_type: 'offline',
                    prompt: 'consent',
                    state,
                });
                shell.openExternal(`${GOOGLE_AUTH_URL}?${params.toString()}`).catch(() => finish({ ok: false, error: 'browser-failed' }));
                setTimeout(() => finish({ ok: false, error: 'timeout' }), CONNECT_TIMEOUT_MS);
            });
        });
    }

    async exchangeCode(code, verifier, redirectUri, clientId) {
        const body = new URLSearchParams({
            client_id: clientId,
            code,
            code_verifier: verifier,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
        });
        const { ok, json } = await fetchJson(GOOGLE_TOKEN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
        });
        if (!ok || !json || !json.access_token) throw new Error('token exchange failed');
        return {
            accessToken: json.access_token,
            refreshToken: json.refresh_token || '',
            expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
            scope: json.scope || DRIVE_SCOPE,
        };
    }

    async refreshAccessToken(token) {
        const clientId = this.clientId();
        if (!token || !token.refreshToken || !clientId) return null;
        const body = new URLSearchParams({
            client_id: clientId,
            grant_type: 'refresh_token',
            refresh_token: token.refreshToken,
        });
        const { ok, json } = await fetchJson(GOOGLE_TOKEN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
        });
        if (!ok || !json || !json.access_token) return null;
        const next = {
            accessToken: json.access_token,
            refreshToken: json.refresh_token || token.refreshToken,
            expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
            scope: json.scope || token.scope || DRIVE_SCOPE,
        };
        this.saveToken(next);
        return next.accessToken;
    }

    async getAccessToken() {
        const token = this.loadToken();
        if (!token || !token.accessToken) return null;
        if (token.expiresAt && Date.now() < token.expiresAt - 60000) return token.accessToken;
        const refreshed = await this.refreshAccessToken(token).catch(() => null);
        return refreshed || token.accessToken;
    }

    async fetchAccountEmail(accessToken) {
        const { ok, json } = await fetchJson('https://www.googleapis.com/oauth2/v2/userinfo', {
            headers: { Authorization: 'Bearer ' + accessToken },
        });
        if (!ok || !json || !json.email) throw new Error('userinfo failed');
        return String(json.email);
    }

    /* ---------- status ---------- */

    async status() {
        const token = this.loadToken();
        let email = '';
        if (token && token.accessToken) {
            try { email = await this.fetchAccountEmail(token.accessToken); } catch (_) { /* token may be expired; refresh on next call */ }
        }
        return {
            connected: Boolean(token && token.accessToken),
            email,
            hasClientId: Boolean(this.clientId()),
            manifestFileId: this.manifestFileId(),
        };
    }

    disconnect() {
        this.clearToken();
        return { ok: true };
    }

    /* ---------- Drive API ---------- */

    async driveJson(path, { method = 'GET', body = null, accessToken } = {}) {
        const token = accessToken || await this.getAccessToken();
        if (!token) throw new Error('not-connected');
        const headers = { Authorization: 'Bearer ' + token };
        if (body !== null && typeof body === 'object' && !(body instanceof Buffer)) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(body);
        }
        const { ok, status, json, text } = await fetchJson(DRIVE_API_BASE + path, { method, headers, body });
        if (!ok) {
            const msg = (json && json.error && json.error.message) || text || ('HTTP ' + status);
            throw new Error('drive api failed: ' + msg);
        }
        return json;
    }

    async setPublic(fileId, accessToken) {
        await this.driveJson(`/files/${encodeURIComponent(fileId)}/permissions`, {
            method: 'POST',
            body: { role: 'reader', type: 'anyone' },
            accessToken,
        });
    }

    async uploadFile({ filePath, fileName, mimeType }) {
        const token = await this.getAccessToken();
        if (!token) throw new Error('not-connected');
        const data = fs.readFileSync(filePath);
        const boundary = 'rukn-' + crypto.randomBytes(12).toString('hex');
        const meta = Buffer.from(JSON.stringify({ name: fileName, mimeType }), 'utf8');
        const head = Buffer.from(
            `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`, 'utf8');
        const mid = Buffer.from(
            `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`, 'utf8');
        const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
        const body = Buffer.concat([head, meta, mid, data, tail]);
        const { ok, json } = await fetchJson(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart`, {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': `multipart/related; boundary=${boundary}` },
            body,
            timeoutMs: 300000,
        });
        if (!ok || !json || !json.id) throw new Error('drive upload failed');
        return json.id;
    }

    async updateManifestFile(fileId, manifest, accessToken) {
        const token = accessToken || await this.getAccessToken();
        if (!token) throw new Error('not-connected');
        const body = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
        const { ok, json } = await fetchJson(`${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=media`, {
            method: 'PATCH',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body,
        });
        if (!ok || !json || !json.id) throw new Error('manifest update failed');
        return json.id;
    }

    /* ---------- manifest (public — no token needed to READ) ---------- */

    async fetchManifestFile(fileId) {
        const url = driveFileDownloadUrl(fileId);
        const res = await fetch(url, { redirect: 'follow' });
        if (!res.ok) return null;
        const text = await res.text();
        try {
            const parsed = JSON.parse(text);
            return validateManifest(parsed);
        } catch (_) { return null; }
    }

    async findManifestFileId(accessToken) {
        const q = `name = '${DRIVE_MANIFEST_NAME}' and trashed = false`;
        const json = await this.driveJson(`/files?q=${encodeURIComponent(q)}&spaces=drive&fields=files(id,name,modifiedTime)`, { accessToken });
        const files = (json && json.files) || [];
        return files.length ? files[0].id : '';
    }

    async fetchManifest(bundledFileId = '') {
        const knownId = this.manifestFileId() || String(bundledFileId || '').trim();
        if (knownId) {
            const manifest = await this.fetchManifestFile(knownId).catch(() => null);
            if (manifest) return manifest;
        }
        /* No bundled id (or it failed) — the owner can locate it by name
         * with his own token; everyone else gets null until the id
         * ships in a release. */
        const token = await this.getAccessToken().catch(() => null);
        if (!token) return null;
        const foundId = await this.findManifestFileId(token).catch(() => '');
        if (!foundId) return null;
        this.saveManifestFileId(foundId);
        return this.fetchManifestFile(foundId).catch(() => null);
    }

    /* ---------- owner upload ---------- */

    async uploadBook({ bookId, title, filePath }) {
        const id = String(bookId || '').trim();
        if (!id) throw new Error('invalid book');
        const src = String(filePath || '');
        if (!src || !fs.existsSync(src)) throw new Error('file not found');
        const stat = fs.statSync(src);
        if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_BOOK_BYTES) throw new Error('invalid file');
        const fileName = normalizeDriveFileName(path.basename(src));
        if (!isAllowedBookFile(fileName)) throw new Error('only PDF or ePub files');
        const token = await this.getAccessToken();
        if (!token) throw new Error('not-connected');
        const email = await this.fetchAccountEmail(token).catch(() => '');
        const mimeType = fileName.toLowerCase().endsWith('.epub') ? 'application/epub+zip' : 'application/pdf';
        const driveFileId = await this.uploadFile({ filePath: src, fileName, mimeType });
        await this.setPublic(driveFileId, token);
        /* Load the current manifest (or start one — the uploader is the
         * owner; first upload wins the ownerEmail). */
        let manifest = await this.fetchManifest().catch(() => null);
        if (!manifest) {
            manifest = { ownerEmail: email, updatedAt: new Date().toISOString(), books: [] };
        }
        if (!manifest.ownerEmail && email) manifest.ownerEmail = email;
        const entry = manifestEntryForUpload({ bookId: id, title, driveFileId, fileName, sizeMB: stat.size / 1048576 });
        const others = (manifest.books || []).filter((b) => b && b.bookId !== id);
        manifest.books = [...others, entry];
        manifest.updatedAt = new Date().toISOString();
        let manifestFileId = this.manifestFileId();
        if (!manifestFileId) {
            manifestFileId = await this.findManifestFileId(token).catch(() => '');
        }
        if (manifestFileId) {
            await this.updateManifestFile(manifestFileId, manifest, token);
        } else {
            manifestFileId = await this.uploadFile({
                filePath: this.writeManifestTemp(manifest),
                fileName: DRIVE_MANIFEST_NAME,
                mimeType: 'application/json',
            });
            await this.setPublic(manifestFileId, token);
        }
        this.saveManifestFileId(manifestFileId);
        return {
            ok: true,
            driveFileId,
            fileName,
            viewUrl: driveFileViewUrl(driveFileId),
            manifestFileId,
            ownerEmail: manifest.ownerEmail,
        };
    }

    writeManifestTemp(manifest) {
        fs.ensureDirSync(DRIVE_DIR);
        const tmp = path.join(DRIVE_DIR, DRIVE_MANIFEST_NAME + '.tmp');
        fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2), 'utf8');
        return tmp;
    }

    /* ---------- anyone downloads (public link, no token) ---------- */

    async downloadBook({ bookId, driveFileId, fileName }) {
        const id = String(bookId || '').trim();
        const fid = String(driveFileId || '').trim();
        const name = normalizeDriveFileName(String(fileName || ''));
        if (!id || !fid || !isAllowedBookFile(name)) throw new Error('invalid book');
        const dir = path.join(DOWNLOADS_DIR, id);
        fs.ensureDirSync(dir);
        const dest = path.join(dir, name);
        const expectPdf = name.toLowerCase().endsWith('.pdf');
        const looksRight = (buf) => {
            if (!buf || buf.length < 4) return false;
            if (expectPdf) return buf.slice(0, 4).toString('ascii') === '%PDF';
            return buf[0] === 0x50 && buf[1] === 0x4b; /* ePub is a zip (PK) */
        };
        const tryUrl = async (url) => {
            await httpDownload(url, dest, { timeoutMs: 300000 });
            const buf = fs.readFileSync(dest);
            if (!looksRight(buf)) {
                try { fs.removeSync(dest); } catch (_) {}
                throw new Error('bad download (not a book file)');
            }
            return { ok: true, fileName: name, bytes: buf.length };
        };
        try {
            return await tryUrl(driveFileDownloadUrl(fid));
        } catch (e) {
            logger.warn('drive download primary failed, trying fallback', { book: id, error: String(e) });
        }
        /* Fallback host (drive.google.com/uc) — same public file. */
        const res = await tryUrl(driveFileDownloadUrlFallback(fid));
        return res;
    }

    openDownloaded({ bookId, fileName }) {
        const id = String(bookId || '').trim();
        const name = normalizeDriveFileName(String(fileName || ''));
        if (!id || !isAllowedBookFile(name)) return { ok: false, error: 'invalid book' };
        const p = path.join(DOWNLOADS_DIR, id, name);
        if (!fs.existsSync(p)) return { ok: false, error: 'not downloaded yet' };
        const err = shell.openPath(p);
        return err ? { ok: false, error: err } : { ok: true };
    }
}

export default DriveService;
