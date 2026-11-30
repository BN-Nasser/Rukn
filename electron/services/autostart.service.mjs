/* Autostart — launch Rukn (and optionally the prayer mini widget) at login.
 * No Electron import here on purpose: the platform hook is injected, so the
 * pure decision logic is unit-testable in plain node.
 *
 * - Linux: XDG autostart — write/remove ~/.config/autostart/org.rukn.Rukn.desktop.
 *   (app.setLoginItemSettings does not manage Linux autostart.)
 * - Windows/macOS: app.setLoginItemSettings, injected as `setLoginItem`.
 *
 * Rules: nothing starts unless the user enabled it. `--prayer-widget` means
 * "boot hidden and show only the mini prayer widget"; `--hidden` means boot
 * to the tray. Widget autostart wins over plain hidden start.
 *
 * Rukn 1.1.13: `--hidden` is also added when close-to-tray is on
 * (settings.minimize_to_tray, default true) — with background running the
 * app is meant to live in the tray at login, and the tray icon is how the
 * user reopens it. `--hidden` is NOT added when the user explicitly
 * turned minimize-to-tray off (minimize_to_tray === false) — unless
 * background notifications are on, or tray mode is on (the default):
 * an autostart the user opted into boots hidden to the tray, never with
 * a window popping up at login.
 *
 * ONE mechanism for the app itself, on every platform: this service.
 * Linux = ONE XDG autostart file (org.rukn.Rukn.desktop); Windows/macOS =
 * setLoginItemSettings. There is deliberately NO systemd unit for the
 * main app: worker 5's systemd unit belongs to the background helper
 * only (org.rukn.Rukn-notify). A second launcher for the app would
 * double-launch it at login. */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const AUTOSTART_DESKTOP_FILE = 'org.rukn.Rukn.desktop';

/** What should launch at login for these settings? { enabled, args }. */
export function autostartTarget(settings) {
    const widget = settings && settings.prayer_widget_autostart === true;
    const main = settings && settings.autostart === true;
    if (!widget && !main) return { enabled: false, args: [] };
    const args = [];
    if (widget) args.push('--prayer-widget');
    /* Rukn 1.1.13: boot to the tray when the app starts hidden, when
     * close-to-tray is on (its default — EITHER tray key set to false
     * disables it, so an old saved minimize_to_tray choice is honoured),
     * or when background notifications are on — the tray keeps the app
     * alive in the background with reminders running. */
    else if (settings && (settings.startHidden === true || (settings.minimize_to_tray !== false && settings.tray_mode !== false) || settings.background_notifications === true)) args.push('--hidden');
    return { enabled: true, args };
}

/** Contents of the XDG autostart .desktop file. */
export function desktopEntryContent(execPath, args = []) {
    const quoted = `"${String(execPath).replace(/"/g, '')}"`;
    const argStr = (Array.isArray(args) ? args : []).join(' ');
    return [
        '[Desktop Entry]',
        'Type=Application',
        'Version=1.0',
        'Name=Rukn',
        'Comment=Rukn — premium offline Quran app (prayer times, adhkar, khatmah)',
        `Exec=${quoted}${argStr ? ' ' + argStr : ''}`,
        'Icon=org.rukn.Rukn',
        'Terminal=false',
        'Categories=Education;',
        'X-GNOME-Autostart-enabled=true',
        '',
    ].join('\n');
}

/**
 * Apply the autostart decision. deps lets tests (and the main process)
 * inject the platform, executable path, autostart dir and the
 * setLoginItemSettings function.
 */
export function applyAutostart(settings, deps = {}) {
    const platform = deps.platform || process.platform;
    const target = autostartTarget(settings);
    if (platform === 'linux') {
        const dir = deps.autostartDir || path.join(os.homedir(), '.config', 'autostart');
        const file = path.join(dir, AUTOSTART_DESKTOP_FILE);
        try {
            if (!target.enabled) {
                try { fs.unlinkSync(file); } catch (_) { /* already gone */ }
                return { ok: true, enabled: false, file };
            }
            const execPath = deps.execPath || process.execPath;
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(file, desktopEntryContent(execPath, target.args));
            return { ok: true, enabled: true, file, args: target.args };
        } catch (e) {
            return { ok: false, error: String(e && e.message || e) };
        }
    }
    const setLoginItem = deps.setLoginItem;
    if (typeof setLoginItem !== 'function') return { ok: false, error: 'no setLoginItem' };
    try {
        setLoginItem({ openAtLogin: target.enabled, args: target.args });
        return { ok: true, enabled: target.enabled, args: target.args };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}
