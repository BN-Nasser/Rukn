/* Rukn 1.1.10 — NO-DELETE RULE: nothing in the app may be deleted.
 * Instead of deleting, items are HIDDEN: the item stays on disk / in
 * its data file, disappears from its normal view, and appears in a
 * «مخفية» section from which it can be unhidden (restored).
 * Stored in USER_DATA_DIR/hidden.json: { books: [], bookFolders: [],
 * courses: [], adhkar: [], seer: [] } — plain string keys, so unhiding
 * is always possible.
 *
 * Key shapes:
 *   books:       'book:<built-in book id>' | 'custom:<custom-content id>'
 *   bookFolders: '<custom-content folder id>'
 *   courses:     'person:<personId>' | 'course:<personId>:<courseId>'
 *                | 'episode:<personId>:<courseId>:<videoId>'
 *   adhkar:      'custom:<custom-content id>' (user adhkar & du'as)
 *   seer:        'custom:<custom-content id>' (user biographies)
 * Pure key helpers live in renderer/src/lib/hidden.js (same shapes).
 */

import fs from 'fs-extra';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';

export const HIDDEN_FILE = path.join(USER_DATA_DIR, 'hidden.json');
export const HIDDEN_SCOPES = ['books', 'bookFolders', 'courses', 'adhkar', 'seer'];

function emptyState() {
    return { books: [], bookFolders: [], courses: [], adhkar: [], seer: [] };
}

class HiddenService {
    constructor() {
        this.state = emptyState();
        this.load();
    }

    load() {
        try {
            if (!fs.existsSync(HIDDEN_FILE)) { this.state = emptyState(); return this.state; }
            const raw = JSON.parse(fs.readFileSync(HIDDEN_FILE, 'utf8'));
            const next = emptyState();
            for (const scope of HIDDEN_SCOPES) {
                if (Array.isArray(raw[scope])) {
                    next[scope] = raw[scope].filter((k) => typeof k === 'string').slice(0, 5000);
                }
            }
            this.state = next;
        } catch (e) {
            logger.warn('hidden load failed', { error: String(e) });
            this.state = emptyState();
        }
        return this.state;
    }

    save() {
        try {
            fs.ensureDirSync(path.dirname(HIDDEN_FILE));
            fs.writeFileSync(HIDDEN_FILE, JSON.stringify(this.state, null, 1), 'utf8');
        } catch (e) {
            logger.warn('hidden save failed', { error: String(e) });
        }
    }

    get() {
        return JSON.parse(JSON.stringify(this.state));
    }

    isHidden(scope, key) {
        if (!HIDDEN_SCOPES.includes(scope) || typeof key !== 'string') return false;
        return this.state[scope].includes(key);
    }

    hide(scope, key) {
        if (!HIDDEN_SCOPES.includes(scope)) throw new Error('unknown hidden scope');
        if (typeof key !== 'string' || !key) throw new Error('invalid hidden key');
        if (!this.state[scope].includes(key)) {
            this.state[scope].push(key);
            this.save();
        }
        return this.get();
    }

    unhide(scope, key) {
        if (!HIDDEN_SCOPES.includes(scope)) throw new Error('unknown hidden scope');
        this.state[scope] = this.state[scope].filter((k) => k !== key);
        this.save();
        return this.get();
    }
}

export default HiddenService;
