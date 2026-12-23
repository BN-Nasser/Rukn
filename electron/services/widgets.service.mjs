/* Stage 4 — widget instance persistence (brief §4.4).
 * One widgets.json under user data: { instances: { id: {...} } }.
 * Settings are per window instance, never one global blob: two copies
 * of the same widget keep their own preset/position/opacity, deleting
 * an instance deletes exactly its settings. */

import fs from 'node:fs';
import path from 'node:path';
import {
    emptyWidgetStore, storeList, storeGet, storePut, storePatch,
    storeRemove, createInstance,
} from './widgets-core.mjs';

export class WidgetsService {
    constructor(file) {
        this.file = file;
        this.store = emptyWidgetStore();
        this.load();
    }

    load() {
        try {
            const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            if (raw && typeof raw === 'object' && raw.instances && typeof raw.instances === 'object') {
                this.store = { instances: raw.instances };
            }
        } catch (_) { /* first run / corrupt file -> empty store */ }
        return this.store;
    }

    save() {
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            const tmp = `${this.file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(this.store, null, '\t'));
            fs.renameSync(tmp, this.file);
        } catch (_) { /* persistence is best-effort, never crash the app */ }
    }

    list() { return storeList(this.store); }
    get(id) { return storeGet(this.store, id); }

    create(widgetId, patch) {
        const inst = createInstance(widgetId, patch);
        if (!inst) return null;
        const saved = storePut(this.store, inst);
        this.save();
        return saved;
    }

    patch(id, patch) {
        const next = storePatch(this.store, id, patch);
        if (next) this.save();
        return next;
    }

    remove(id) {
        const ok = storeRemove(this.store, id);
        if (ok) this.save();
        return ok;
    }
}

export default WidgetsService;
