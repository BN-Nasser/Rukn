/* Resolve the bundled Tuneget engine sidecar + ffmpeg.
 *
 * Packaged: <resources>/engine/tuneget[.exe] + ffmpeg[.exe] (built in CI
 * from BN-Nasser/TunegetPlus — features only, not the whole app — plus a
 * static ffmpeg, so the user needs no Python/ffmpeg install).
 * Dev: resources/engine/ in the repo, RUKN_TUNEGET_ENGINE override, or a
 * `tuneget` on PATH. Returns null when no engine exists (UI says so). */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const EXE = process.platform === 'win32' ? '.exe' : '';

function firstExisting(candidates) {
    for (const c of candidates) {
        try { if (c && fs.existsSync(c)) return c; } catch (_) { /* keep looking */ }
    }
    return null;
}

function onPath(name) {
    try {
        const probe = process.platform === 'win32' ? 'where' : 'which';
        const r = spawnSync(probe, [name], { encoding: 'utf8', timeout: 4000 });
        const line = String(r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0];
        return r.status === 0 && line ? line : null;
    } catch (_) {
        return null;
    }
}

export function engineDirs() {
    const dirs = [];
    if (process.resourcesPath) dirs.push(path.join(process.resourcesPath, 'engine'));
    dirs.push(path.join(process.cwd(), 'resources', 'engine'));
    dirs.push(path.join(import.meta.dirname, '..', '..', 'resources', 'engine'));
    return [...new Set(dirs)];
}

export function resolveEngine() {
    const dirs = engineDirs();
    const override = process.env.RUKN_TUNEGET_ENGINE;
    const cmd = firstExisting([
        override,
        ...dirs.map((d) => path.join(d, `tuneget${EXE}`)),
    ]) || onPath(`tuneget${EXE}`) || onPath('tuneget');
    if (!cmd) return null;
    const ffmpegPath = firstExisting([
        process.env.RUKN_FFMPEG,
        ...dirs.map((d) => path.join(d, `ffmpeg${EXE}`)),
        path.join(path.dirname(cmd), `ffmpeg${EXE}`),
    ]) || onPath(`ffmpeg${EXE}`) || onPath('ffmpeg');
    return { cmd, argsPrefix: [], ffmpegPath: ffmpegPath || null };
}
