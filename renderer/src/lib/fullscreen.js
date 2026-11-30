/* Rukn 1.1.2 — fullscreen reading (Quran reader + wird reading).
 * True fullscreen via the Electron BrowserWindow (same code path on
 * Windows and Linux), with a DOM requestFullscreen fallback when the
 * bridge is absent (plain-browser dev). Session toggle only — the app
 * never launches in fullscreen. State is shared with App.jsx (which
 * hides the titlebar / sidebar / player) through the
 * `rukn:reader-fullscreen` window event and the main-process
 * `window:fullscreen-changed` IPC event (so an OS-level exit, e.g. the
 * window manager leaving fullscreen, stays in sync).
 *
 * Rukn 1.1.12 — the sidebar-stays-visible bug: the old enterFullscreen
 * gated on the IPC return value (`win.isFullScreen()` right after
 * `setFullScreen(true)`), but on Linux that call is asynchronous, so it
 * returned false and the `rukn:reader-fullscreen` event never fired —
 * the window went fullscreen while App.jsx still showed the sidebar.
 * enter/exitFullscreen now treat a non-throwing bridge call as success
 * and always dispatch the event. App.jsx also subscribes to the OS
 * `window:fullscreen-changed` event (subscribeFullscreenSync) so F11 /
 * Esc / window-manager exits stay in sync. All readers share the
 * useReaderFullscreen hook + FullscreenButton component, so every
 * toolbar button drives the same true focus mode. */
import { useState, useEffect, useCallback } from 'react';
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

/* Subscribe App.jsx to the OS-level fullscreen event so the chrome
 * (titlebar / sidebar / player) follows the real window state even when
 * fullscreen changes outside our buttons (F11, Esc, window manager).
 * Returns an unsubscribe function (a no-op when the bridge is absent). */
export function subscribeFullscreenSync() {
    try {
        const off = bridge.win.onFullscreenChange((on) => dispatchFullscreen(on));
        return typeof off === 'function' ? off : () => {};
    } catch (_) { return () => {}; }
}

/* Rukn 1.1.16 — DOM fullscreen sync: the native <video> controls button
 * and an embedded player's own fullscreen button request DOM fullscreen
 * on the element (not the Electron window), so the OS event never fires
 * and the app never learns about it. This listener mirrors DOM
 * fullscreen into the same `rukn:reader-fullscreen` event, so the
 * sidebar/titlebar follow a video fullscreen too. It only drives the
 * state for DOM fullscreen it saw start (tracked in `domFullscreen`),
 * so leaving a DOM fullscreen never clobbers a window fullscreen. */
let domFullscreen = false;
let domSyncInstalled = false;
export function ensureDomFullscreenSync() {
    if (domSyncInstalled) return;
    domSyncInstalled = true;
    try {
        document.addEventListener('fullscreenchange', () => {
            const isDomFullscreen = Boolean(document.fullscreenElement);
            if (isDomFullscreen) {
                domFullscreen = true;
                dispatchFullscreen(true);
            } else if (domFullscreen) {
                domFullscreen = false;
                dispatchFullscreen(false);
            }
        });
    } catch (_) { /* non-DOM */ }
}
ensureDomFullscreenSync();

export async function enterFullscreen() {
    /* Rukn 1.1.12: do NOT gate on the IPC return value — on Linux
     * win.isFullScreen() right after setFullScreen(true) still returns
     * false (the transition is asynchronous), which used to swallow the
     * event and leave the sidebar visible. A non-throwing call is success. */
    try {
        await bridge.win.setFullscreen(true);
        dispatchFullscreen(true);
        /* Rukn 1.1.16: verified fallback — if the window still is not
         * fullscreen a moment later (the IPC call silently did not take
         * effect), fall back to DOM fullscreen so the button never
         * appears to do nothing. Checked late (600 ms) so the normal
         * asynchronous Linux transition has finished first. */
        setTimeout(async () => {
            try {
                if (document.fullscreenElement) return;
                const alreadyFullscreen = await bridge.win.isFullscreen().catch(() => true);
                if (!alreadyFullscreen) {
                    await document.documentElement.requestFullscreen();
                    dispatchFullscreen(true);
                }
            } catch (_) { /* leave as-is */ }
        }, 600);
        return true;
    } catch (_) { /* bridge unavailable — fall through to DOM fullscreen */ }
    try {
        await document.documentElement.requestFullscreen();
        dispatchFullscreen(true);
        return true;
    } catch (_) { return false; }
}

export async function exitFullscreen() {
    try { await bridge.win.setFullscreen(false); } catch (_) { /* fall through */ }
    try {
        if (document.fullscreenElement) { await document.exitFullscreen(); }
    } catch (_) { /* ignore */ }
    dispatchFullscreen(false);
    return true;
}

export async function toggleFullscreen(current) {
    return current ? exitFullscreen() : enterFullscreen();
}

/* Shared reader-fullscreen state: every reader toolbar button (and the
 * Seer / Quran gold buttons) reads the same state, so the icon flips
 * correctly even after an OS-level exit (F11 / Esc). */
export function useReaderFullscreen() {
    const [isFullscreen, setIsFullscreen] = useState(false);
    useEffect(() => {
        const onFs = (e) => setIsFullscreen(Boolean(e.detail && e.detail.on));
        window.addEventListener('rukn:reader-fullscreen', onFs);
        return () => window.removeEventListener('rukn:reader-fullscreen', onFs);
    }, []);
    const toggle = useCallback(async () => {
        if (isFullscreen) { await exitFullscreen(); }
        else { await enterFullscreen(); }
    }, [isFullscreen]);
    return { isFullscreen, toggleFullscreen: toggle, enterFullscreen, exitFullscreen };
}

