/* Background sync watcher (hybrid): poll both tiers' stores, debounce
 * changes, flush offline queues on reconnect. Silent when a tier is
 * unconfigured / signed out / not opted in — the Settings
 * «الحساب والمزامنة» tab owns all messaging. */

import { getStatus, getPrefs, syncNow, localFingerprint, initSyncStatus, handleRedirectCallback } from './sync-client.js';
import {
    getDriveStatus, getDrivePrefs, syncDriveNow, driveFingerprint,
    initDriveStatus, handleDriveRedirectCallback,
} from './drive-client.js';

let started = false;

export function initSyncAuto({ pollMs = 15_000, debounceMs = 8_000 } = {}) {
    if (started) return () => {};
    started = true;
    let stopped = false;
    const prints = { tier1: '', drive: '' };
    const timers = { tier1: null, drive: null };

    const schedule = (tier, fn) => {
        if (timers[tier]) clearTimeout(timers[tier]);
        timers[tier] = setTimeout(() => { if (!stopped) fn().catch(() => {}); }, debounceMs);
    };

    const checkTier = async (tier, ready, fingerprint, run, initial) => {
        if (!ready) return;
        const print = await fingerprint();
        if (initial) {
            prints[tier] = print;
            setTimeout(() => { if (!stopped) run().catch(() => {}); }, 2_500);
            return;
        }
        if (print !== prints[tier]) { prints[tier] = print; schedule(tier, run); }
    };

    const check = async (initial = false) => {
        if (stopped) return;
        try {
            const s = getStatus();
            await checkTier('tier1',
                s.configured && s.signedIn && getPrefs().auto,
                localFingerprint, () => syncNow('auto'), initial);
        } catch (_) { /* never crash the app for sync */ }
        try {
            const d = getDriveStatus();
            await checkTier('drive',
                d.configured && d.connected && getDrivePrefs().auto,
                driveFingerprint, () => syncDriveNow('auto'), initial);
        } catch (_) { /* tier 2 is optional; stay silent */ }
    };

    const onOnline = () => {
        if (getStatus().pending) syncNow('online').catch(() => {});
        if (getDriveStatus().pending) syncDriveNow('online').catch(() => {});
    };
    window.addEventListener('online', onOnline);
    const interval = setInterval(() => check(false), pollMs);
    (async () => {
        await handleRedirectCallback().catch(() => false);
        await handleDriveRedirectCallback().catch(() => false);
        await initSyncStatus().catch(() => {});
        await initDriveStatus().catch(() => {});
        check(true);
    })();

    return () => {
        stopped = true;
        started = false;
        clearInterval(interval);
        for (const t of Object.values(timers)) if (t) clearTimeout(t);
        window.removeEventListener('online', onOnline);
    };
}
