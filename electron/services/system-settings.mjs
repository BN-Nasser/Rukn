/* Open the OS location settings panel — the place where the operating
 * system itself may ask for the user's password to turn location services
 * on. Rukn never asks for or handles the system password; the OS does.
 *
 * - Windows: ms-settings:privacy-location
 * - macOS: System Settings → Privacy → Location Services
 * - Linux: GNOME Control Center (location panel, then privacy as fallback),
 *   KDE's location module as a last resort.
 *
 * The Electron `shell` import is lazy (dynamic import) so this module can
 * be unit-tested in plain node; pass `deps` to inject fakes instead. */

import { spawn as nodeSpawn } from 'node:child_process';

async function defaultOpenExternal(url) {
    const { shell } = await import('electron');
    return shell.openExternal(url);
}

/* Spawn a GUI command detached; resolve true when it starts without an
 * immediate error (the panel stays open, so we never wait for its exit). */
function spawnOnce(cmd, args, spawnFn) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
        try {
            const child = spawnFn(cmd, args, { detached: true, stdio: 'ignore' });
            child.once('error', () => finish(false));
            child.unref();
            setTimeout(() => finish(true), 400);
        } catch (_) {
            finish(false);
        }
    });
}

export async function openOsLocationSettings(platform = process.platform, deps = {}) {
    const spawnFn = deps.spawn || nodeSpawn;
    const openExternal = deps.open || defaultOpenExternal;
    try {
        if (platform === 'win32') {
            await openExternal('ms-settings:privacy-location');
            return { ok: true };
        }
        if (platform === 'darwin') {
            await openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices');
            return { ok: true };
        }
        /* Linux */
        if (await spawnOnce('gnome-control-center', ['location'], spawnFn)) return { ok: true, via: 'gnome-control-center' };
        if (await spawnOnce('gnome-control-center', ['privacy'], spawnFn)) return { ok: true, via: 'gnome-control-center' };
        if (await spawnOnce('kcmshell6', ['kcm_location'], spawnFn)) return { ok: true, via: 'kcmshell6' };
        if (await spawnOnce('kcmshell5', ['kcm_location'], spawnFn)) return { ok: true, via: 'kcmshell5' };
        return { ok: false, error: 'no system settings app found' };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}
