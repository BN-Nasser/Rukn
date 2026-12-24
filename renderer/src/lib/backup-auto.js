/* Backup auto-save (Stage 5 §5.1): watch the stores, debounce ~20s
 * after a change, write one rukn-backup v1 file to the chosen folder.
 * Desktop only (folder bridge); on mobile this is a no-op and the
 * settings UI says the folder backup is not available there yet. */

import * as bridge from './bridge.js';
import { buildBackup, collectLocal } from './backup.js';

export const BACKUP_DEBOUNCE_MS = 20_000;

export async function collectBackupPayload() {
    const [settings, bookmarks, widgetsSnap] = await Promise.all([
        bridge.settings.get().catch(() => ({})),
        bridge.bookmarks.list().catch(() => []),
        bridge.widgets.list().catch(() => ({ instances: [] })),
    ]);
    return buildBackup({
        settings,
        local: collectLocal(),
        bookmarks: Array.isArray(bookmarks) ? bookmarks : (bookmarks && bookmarks.items) || [],
        widgets: (widgetsSnap && widgetsSnap.instances) || [],
    });
}

export async function saveBackupNow() {
    const payload = await collectBackupPayload();
    return bridge.backup.save(payload);
}

let started = false;
export function initBackupAuto({ debounceMs = BACKUP_DEBOUNCE_MS, pollMs = 5000 } = {}) {
    if (started || !bridge.backup.available()) return () => {};
    started = true;
    let lastHash = '';
    let timer = null;
    let stopped = false;

    const hashOf = (payload) => {
        const copy = { ...payload, savedAt: '' };
        const text = JSON.stringify(copy);
        let h = 0;
        for (let i = 0; i < text.length; i += 1) h = ((h << 5) - h + text.charCodeAt(i)) | 0;
        return `${text.length}:${h}`;
    };

    const check = async () => {
        if (stopped) return;
        try {
            const settings = await bridge.settings.get();
            if (!settings || !settings.backup_folder || settings.backup_auto === false) return;
            const payload = await collectBackupPayload();
            const hash = hashOf(payload);
            if (!lastHash) { lastHash = hash; return; } /* baseline, no write on boot */
            if (hash === lastHash) return;
            lastHash = hash;
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                bridge.backup.save(payload).catch(() => { /* folder gone: stay quiet, UI shows status */ });
            }, debounceMs);
        } catch (_) { /* secret refusal etc.: never write, never crash */ }
    };

    const interval = setInterval(check, pollMs);
    const onStorage = () => check();
    window.addEventListener('storage', onStorage);
    check();
    return () => {
        stopped = true;
        started = false;
        clearInterval(interval);
        if (timer) clearTimeout(timer);
        window.removeEventListener('storage', onStorage);
    };
}
