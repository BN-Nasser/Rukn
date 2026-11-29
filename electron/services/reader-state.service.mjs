/* Rukn 1.1.8 — durable reader state (reading position, bookmarks,
 * highlights). Shared by the Books PDF reader now and the Seer text
 * reader in its rework — both use the same store and the same shapes.
 *
 * WRITE-THROUGH persistence: every mutation writes the whole JSON file
 * to disk synchronously (USER_DATA_DIR/reader-state.json) before the
 * call returns, so a crash, a force-quit, or a power-off never loses
 * the last position. Never keep the position in memory only.
 *
 * Pure state transforms live in renderer/src/lib/reader-state.js;
 * this service only does file I/O. */

import fs from 'fs-extra';
import path from 'node:path';
import os from 'node:os';
import logger from '../core/logger.mjs';
import {
    getReaderEntry,
    setReaderPage,
    setReaderBookmark,
    addHighlight,
    removeHighlight,
    normalizeReaderEntry,
} from '../../renderer/src/lib/reader-state.js';

/* Default file — resolved WITHOUT importing electron (so plain-node tests
 * can load this service). Matches Electron's appData path on Linux
 * (~/.config/altaqwaa/data); main.mjs passes the real USER_DATA_DIR
 * path explicitly, which always wins. */
export function defaultReaderStateFile() {
    const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    return path.join(base, 'altaqwaa', 'data', 'reader-state.json');
}

class ReaderStateService {
    constructor(file = defaultReaderStateFile()) {
        this.file = file;
        this.store = null;
    }

    load() {
        let raw = {};
        try { raw = fs.readJsonSync(this.file); } catch (_) { /* first run */ }
        const store = {};
        if (raw && typeof raw === 'object') {
            for (const [docId, entry] of Object.entries(raw)) {
                store[String(docId)] = normalizeReaderEntry(entry);
            }
        }
        this.store = store;
        return this.store;
    }

    all() {
        return { ...(this.store || this.load()) };
    }

    get(docId) {
        return getReaderEntry(this.store || this.load(), String(docId));
    }

    /* Every setter below persists synchronously before returning. */
    save() {
        try {
            fs.ensureDirSync(path.dirname(this.file));
            fs.writeJsonSync(this.file, this.store || {}, { spaces: '\t' });
        } catch (e) {
            logger.error('Failed to save reader state', { error: String(e) });
        }
    }

    setPage(docId, page) {
        this.store = setReaderPage(this.store || this.load(), String(docId), page);
        this.save();
        return this.get(docId);
    }

    setBookmark(docId, page) {
        this.store = setReaderBookmark(this.store || this.load(), String(docId), page);
        this.save();
        return this.get(docId);
    }

    addHighlight(docId, raw) {
        const r = addHighlight(this.store || this.load(), String(docId), raw);
        this.store = r.store;
        this.save();
        return r.highlight;
    }

    removeHighlight(docId, highlightId) {
        const r = removeHighlight(this.store || this.load(), String(docId), highlightId);
        this.store = r.store;
        this.save();
        return r.removed;
    }
}

export default ReaderStateService;
