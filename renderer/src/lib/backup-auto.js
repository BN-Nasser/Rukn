/* Rukn 1.1.20 — desktop auto-save trigger for renderer localStorage.
 * The main process watches its own JSON stores; renderer-local data
 * (habits, khatmah, prayer tracker, challenges) writes straight to
 * localStorage, so those writes are mirrored here with the same light
 * 20s debounce the Android bridge uses. No-op on Android, where the
 * bridge has its own auto-save and exposes no `autoSave` method. */

let timer = null;

export function initBackupAuto() {
    try {
        const original = localStorage.setItem.bind(localStorage);
        localStorage.setItem = (key, value) => {
            original(key, value);
            try {
                const api = typeof window !== 'undefined' && window.altaqwaa ? window.altaqwaa.backup : null;
                if (!api || typeof api.autoSave !== 'function') return;
                if (!/^rukn[-_:]/.test(String(key))) return;
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => {
                    timer = null;
                    api.autoSave().catch(() => {});
                }, 20000);
            } catch (_) { /* never break a write */ }
        };
    } catch (_) { /* localStorage unavailable */ }
}
