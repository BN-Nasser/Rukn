/* Rukn 1.1.2 — fullscreen reading (Quran reader + wird reading).
 * True fullscreen via the Electron BrowserWindow (same code path on
 * Windows and Linux), with a DOM requestFullscreen fallback when the
 * bridge is absent (plain-browser dev). Session toggle only — the app
 * never launches in fullscreen. State is shared with App.jsx (which
 * hides the titlebar / sidebar / player) through the
 * `rukn:reader-fullscreen` window event and the main-process
 * `window:fullscreen-changed` IPC event (so an OS-level exit, e.g. the
 * window manager leaving fullscreen, stays in sync). */
import * as bridge from './bridge';

export const OPEN_FULLSCREEN_FLAG = 'rukn-open-fullscreen';

export function dispatchFullscreen(on) {
    try { window.dispatchEvent(new CustomEvent('rukn:reader-fullscreen', { detail: { on: Boolean(on) } })); } catch (_) { /* non-DOM */ }
}

/* Ask the next reader page to open already in fullscreen (used by the
 * "read in fullscreen" buttons in Settings and on the Current Wird page). */
export function requestFullscreenOnNextReader() {
    try { sessionStorage.setItem(OPEN_FULLSCREEN_FLAG, '1'); } catch (_) { /* private mode */ }
}

export function consumeFullscreenRequest() {
    try {
        if (sessionStorage.getItem(OPEN_FULLSCREEN_FLAG) === '1') {
            sessionStorage.removeItem(OPEN_FULLSCREEN_FLAG);
            return true;
        }
    } catch (_) { /* ignore */ }
    return false;
}

export async function enterFullscreen() {
    try {
        const on = await bridge.win.setFullscreen(true);
        if (on) { dispatchFullscreen(true); return true; }
    } catch (_) { /* bridge unavailable — fall through to DOM fullscreen */ }
    try {
        await document.documentElement.requestFullscreen();
        dispatchFullscreen(true);
        return true;
    } catch (_) { return false; }
}

export async function exitFullscreen() {
    let done = false;
    try { await bridge.win.setFullscreen(false); done = true; } catch (_) { /* fall through */ }
    try {
        if (document.fullscreenElement) { await document.exitFullscreen(); done = true; }
    } catch (_) { /* ignore */ }
    dispatchFullscreen(false);
    return done;
}

export async function toggleFullscreen(current) {
    return current ? exitFullscreen() : enterFullscreen();
}
