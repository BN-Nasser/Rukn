/* Rukn 1.1.6 — user-added adhkar & du'as, main-process store.
 * File: USER_DATA_DIR/custom-content.json (outside the app install, so
 * custom items survive app updates). Pure validation/merge lives in
 * renderer/src/lib/custom-content.js; this service only does file I/O. */

import fs from 'fs-extra';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import {
    validateCustomItem,
    createCustomItem,
    addCustomItem,
    updateCustomItem,
    removeCustomItem,
} from '../../renderer/src/lib/custom-content.js';

class CustomContentService {
    constructor(file = path.join(USER_DATA_DIR, 'custom-content.json')) {
        this.file = file;
        this.items = null;
    }

    load() {
        let raw = [];
        try {
            raw = fs.readJsonSync(this.file);
        } catch (_) { /* first run — empty list */ }
        const items = [];
        for (const entry of Array.isArray(raw) ? raw : []) {
            const v = validateCustomItem(entry);
            if (v.ok) items.push(v.item);
        }
        this.items = items;
        return this.items;
    }

    list() {
        return [...(this.items || this.load())];
    }

    add(input) {
        const item = createCustomItem(input);
        this.items = addCustomItem(this.list(), item);
        this.save();
        return item;
    }

    update(id, patch) {
        const list = this.list();
        if (!list.some((x) => x.id === String(id))) return null;
        this.items = updateCustomItem(list, String(id), patch || {});
        this.save();
        return this.items.find((x) => x.id === String(id)) || null;
    }

    remove(id) {
        const before = this.list().length;
        this.items = removeCustomItem(this.list(), String(id));
        if (this.items.length === before) return false;
        this.save();
        return true;
    }

    save() {
        try {
            fs.ensureDirSync(path.dirname(this.file));
            fs.writeJsonSync(this.file, this.items || [], { spaces: '\t' });
        } catch (e) {
            logger.error('Failed to save custom content', { error: String(e) });
        }
    }
}

export default CustomContentService;
