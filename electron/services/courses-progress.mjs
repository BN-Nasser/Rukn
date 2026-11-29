/* Rukn 1.1.11 — watched-episode progress persistence (pure module).
 *
 * Split out of courses.service.mjs so plain node tests can import it:
 * no Electron, no logger, only node:fs / node:path. The service wraps
 * these with the real user-data default path and re-exports them.
 *
 * File format: { watched: { "person:course:video": <ms epoch> } }.
 * `file` is always explicit here — callers pass a temp path in tests. */
import fs from 'node:fs';
import path from 'node:path';

export function loadProgress(file) {
    try {
        if (!file || !fs.existsSync(file)) return { watched: {} };
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        const watched = {};
        const src = (raw && typeof raw === 'object' && raw.watched && typeof raw.watched === 'object') ? raw.watched : {};
        for (const [k, v] of Object.entries(src)) {
            if (typeof k === 'string' && k && Number.isFinite(Number(v))) watched[k] = Number(v);
        }
        return { watched };
    } catch (_) {
        return { watched: {} };
    }
}

export function saveProgress(data, file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const watched = {};
    const src = (data && typeof data === 'object' && data.watched && typeof data.watched === 'object') ? data.watched : {};
    for (const [k, v] of Object.entries(src)) {
        if (typeof k === 'string' && k && Number.isFinite(Number(v))) watched[k] = Number(v);
    }
    fs.writeFileSync(file, JSON.stringify({ watched }, null, 1), 'utf8');
    return { watched };
}

export function markWatched(key, file) {
    if (typeof key !== 'string' || !key) throw new Error('invalid watched key');
    const data = loadProgress(file);
    data.watched[key] = Date.now();
    return saveProgress(data, file);
}

export function unmarkWatched(key, file) {
    if (typeof key !== 'string' || !key) throw new Error('invalid watched key');
    const data = loadProgress(file);
    delete data.watched[key];
    return saveProgress(data, file);
}

export function setWatched(key, watched, file) {
    return watched ? markWatched(key, file) : unmarkWatched(key, file);
}
