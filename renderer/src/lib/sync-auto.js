/* Background sync watcher: poll the light stores, debounce changes,
 * flush the offline queue on reconnect. Silent when unconfigured or
 * signed out — the Settings «الحساب والمزامنة» tab owns all messaging. */

import { getStatus, getPrefs, syncNow, localFingerprint, initSyncStatus, handleRedirectCallback } from './sync-client';

let started = false;

export function initSyncAuto({ pollMs = 15_000, debounceMs = 8_000 } = {}) {
    if (started) return () => {};
    started = true;
    let stopped = false;
    let lastPrint = '';
    let timer = null;

    const schedule = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { if (!stopped) syncNow('auto').catch(() => {}); }, debounceMs);
    };
    const check = async (initial = false) => {
        if (stopped) return;
        try {
            const status = getStatus();
            if (!status.configured || !status.signedIn || !getPrefs().auto) return;
            const print = await localFingerprint();
            if (initial) {
                lastPrint = print;
                /* Pull the other device's changes shortly after launch,
                 * and flush anything queued while offline. */
                setTimeout(() => { if (!stopped) syncNow('launch').catch(() => {}); }, 2_500);
                return;
            }
            if (print !== lastPrint) { lastPrint = print; schedule(); }
        } catch (_) { /* never crash the app for sync */ }
    };

    const onOnline = () => { if (getStatus().pending) syncNow('online').catch(() => {}); };
    window.addEventListener('online', onOnline);
    const interval = setInterval(() => check(false), pollMs);
    (async () => {
        await handleRedirectCallback().catch(() => false);
        await initSyncStatus().catch(() => {});
        check(true);
    })();

    return () => {
        stopped = true;
        started = false;
        clearInterval(interval);
        if (timer) clearTimeout(timer);
        window.removeEventListener('online', onOnline);
    };
}
