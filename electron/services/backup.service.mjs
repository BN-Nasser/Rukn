/* Backup folder service (Stage 5 §5.1, desktop): writes the single
 * rukn-backup v1 JSON into the user-chosen folder, keeping the
 * previous file as an undo snapshot (rukn-backup.prev.json), and
 * reads it back on restore. Refuses to write anything matching a
 * secret pattern — the backup must never contain credentials.
 * Pure helpers are exported for tests; dialog/IPC in backup.ipc.mjs. */

import fs from 'node:fs';
import path from 'node:path';
import logger from '../core/logger.mjs';

export const BACKUP_FORMAT = 'rukn-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_FILE = 'rukn-backup.json';
export const BACKUP_PREV_FILE = 'rukn-backup.prev.json';

const SECRET_KEY_RE = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|auth[_-]?key|session[_-]?id|pin[_-]?hash)/i;
const SECRET_VALUE_RES = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\bghp_[A-Za-z0-9]{20,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    /\bsk-[A-Za-z0-9]{20,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    /\bBearer\s+[A-Za-z0-9._-]{16,}/,
];

export function findSecret(value, p = '$') {
    if (typeof value === 'string') {
        return SECRET_VALUE_RES.some((re) => re.test(value)) ? p : null;
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
            const hit = findSecret(value[i], `${p}[${i}]`);
            if (hit) return hit;
        }
        return null;
    }
    if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
            if (SECRET_KEY_RE.test(k) && v !== '' && v != null && v !== false) return `${p}.${k}`;
            const hit = findSecret(v, `${p}.${k}`);
            if (hit) return hit;
        }
    }
    return null;
}

export function validateBackup(payload) {
    if (!payload || payload.format !== BACKUP_FORMAT || payload.version !== BACKUP_VERSION
        || !payload.data || typeof payload.data !== 'object') {
        const e = new Error('not a rukn-backup v1 payload');
        e.code = 'invalid';
        throw e;
    }
    const hit = findSecret(payload);
    if (hit) {
        const e = new Error(`secret pattern in backup at ${hit} — refusing to write`);
        e.code = 'secret';
        e.path = hit;
        throw e;
    }
    return payload;
}

/* Write payload into folder; previous file becomes the undo snapshot.
 * Atomic-ish: write temp then rename over. */
export function writeBackup(folder, payload) {
    validateBackup(payload);
    if (!folder || typeof folder !== 'string') {
        const e = new Error('no backup folder chosen');
        e.code = 'no_folder';
        throw e;
    }
    fs.mkdirSync(folder, { recursive: true });
    const dest = path.join(folder, BACKUP_FILE);
    const prev = path.join(folder, BACKUP_PREV_FILE);
    if (fs.existsSync(dest)) fs.copyFileSync(dest, prev);
    const tmp = path.join(folder, `.${BACKUP_FILE}.tmp-${process.pid}`);
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, dest);
    logger.info('backup written', { folder });
    return { file: dest, savedAt: payload.savedAt || new Date().toISOString() };
}

export function readBackup(folder) {
    if (!folder) { const e = new Error('no backup folder chosen'); e.code = 'no_folder'; throw e; }
    const dest = path.join(folder, BACKUP_FILE);
    if (!fs.existsSync(dest)) { const e = new Error('no backup file in folder'); e.code = 'not_found'; throw e; }
    let obj;
    try { obj = JSON.parse(fs.readFileSync(dest, 'utf8')); }
    catch (_) { const e = new Error('backup file is not valid JSON'); e.code = 'invalid'; throw e; }
    return validateBackup(obj);
}

export function backupStatus(folder) {
    if (!folder) return { folder: '', exists: false, savedAt: null, prevExists: false };
    const dest = path.join(folder, BACKUP_FILE);
    let savedAt = null;
    let exists = false;
    try {
        exists = fs.existsSync(dest);
        if (exists) savedAt = JSON.parse(fs.readFileSync(dest, 'utf8')).savedAt || null;
    } catch (_) { /* unreadable counts as present-but-unknown */ }
    return {
        folder,
        exists,
        savedAt,
        prevExists: fs.existsSync(path.join(folder, BACKUP_PREV_FILE)),
    };
}
