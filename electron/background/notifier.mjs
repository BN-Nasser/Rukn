/* Rukn 1.1.13 — OS notifier for the background helper.
 * Plain node, no Electron, no npm dependencies. `execFn` is injectable
 * so tests can assert the exact commands without touching the desktop.
 *
 * Linux:   `notify-send` (freedesktop notification, present on GNOME /
 *          KDE / most desktops). Icon: the installed app icon name.
 * Windows: PowerShell toast via Windows.UI.Notifications with the app's
 *          AppUserModelId (org.rukn.Rukn). Falls back to nothing — the
 *          caller logs the failure. UNVERIFIED on a real Windows desktop.
 * macOS:   `osascript` display notification (best-effort fallback only;
 *          the app targets Linux + Windows first).
 *
 * Adhan sound (full mode only): best-effort on Linux via a system audio
 * player if one is installed (paplay / ffplay / mpv / aplay). On Windows
 * the helper does NOT play audio — a toast only. Full adhan sound while
 * the app is fully closed on Windows needs the tray-resident mode
 * (Settings → «التنبيهات تعمل والتطبيق مغلق» keeps the app hidden in
 * the tray instead of quitting). This limitation is stated in Settings.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

export const APP_NAME = 'Rukn';
export const APP_USER_MODEL_ID = 'org.rukn.Rukn';
export const APP_ICON = 'org.rukn.Rukn';

function defaultExec(cmd, args, opts = {}) {
    try {
        const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 15000, ...opts });
        if (r.error) return { ok: false, error: String(r.error.message || r.error) };
        return { ok: r.status === 0, code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

/** Build the Linux notify-send argv for a notification. */
export function notifySendArgs({ title, body }) {
    return [
        '--app-name=' + APP_NAME,
        '--icon=' + APP_ICON,
        '--urgency=normal',
        String(title || APP_NAME),
        String(body || ''),
    ];
}

/** Build the Windows PowerShell toast script for a notification. */
export function windowsToastScript({ title, body }) {
    const esc = (s) => String(s || '').replace(/'/g, "''");
    return [
        '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null;',
        '$template = [Windows.UI.Notifications.ToastTemplateType]::ToastText02;',
        "$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent($template);",
        `$xml.GetElementsByTagName('text')[0].AppendChild($xml.CreateTextNode('${esc(title)}')) | Out-Null;`,
        `$xml.GetElementsByTagName('text')[1].AppendChild($xml.CreateTextNode('${esc(body)}')) | Out-Null;`,
        '$toast = [Windows.UI.Notifications.ToastNotification]::new($xml);',
        `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${APP_USER_MODEL_ID}').Show($toast);`,
    ].join(' ');
}

/** Build the macOS osascript argv (best-effort fallback only). */
export function osascriptArgs({ title, body }) {
    return ['-e', `display notification ${JSON.stringify(String(body || ''))} with title ${JSON.stringify(String(title || APP_NAME))}`];
}

/**
 * Send one OS notification. Returns { ok, method, error? }.
 * `platform` and `execFn` are injectable for tests.
 */
export function notify({ title, body }, { platform = process.platform, execFn = defaultExec } = {}) {
    if (platform === 'linux') {
        const r = execFn('notify-send', notifySendArgs({ title, body }));
        if (r.ok) return { ok: true, method: 'notify-send' };
        return { ok: false, method: 'notify-send', error: r.error || ('exit ' + r.code) };
    }
    if (platform === 'win32') {
        const r = execFn('powershell.exe', [
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-Command', windowsToastScript({ title, body }),
        ]);
        if (r.ok) return { ok: true, method: 'windows-toast' };
        return { ok: false, method: 'windows-toast', error: r.error || ('exit ' + r.code) };
    }
    if (platform === 'darwin') {
        const r = execFn('osascript', osascriptArgs({ title, body }));
        if (r.ok) return { ok: true, method: 'osascript' };
        return { ok: false, method: 'osascript', error: r.error || ('exit ' + r.code) };
    }
    return { ok: false, method: 'none', error: 'unsupported platform: ' + platform };
}

/** Is an OS notifier available on this machine? Best-effort probe. */
export function notifierAvailable({ platform = process.platform, execFn = defaultExec } = {}) {
    if (platform === 'linux') {
        const r = execFn('which', ['notify-send']);
        return { available: Boolean(r.ok), method: 'notify-send' };
    }
    if (platform === 'win32') return { available: true, method: 'windows-toast' };
    if (platform === 'darwin') return { available: true, method: 'osascript' };
    return { available: false, method: 'none' };
}

const LINUX_PLAYERS = [
    { cmd: 'paplay', args: (f) => [f] },
    { cmd: 'ffplay', args: (f) => ['-nodisp', '-autoexit', '-loglevel', 'quiet', f] },
    { cmd: 'mpv', args: (f) => ['--no-video', '--really-quiet', f] },
    { cmd: 'aplay', args: (f) => [f] },
];

/**
 * Best-effort adhan playback on Linux: try each known player until one
 * succeeds. `file` must be an existing audio file. Returns
 * { ok, method } or { ok: false, error }. Never throws, never blocks
 * the notification itself — the caller fires the toast first.
 * On Windows/macOS this is a no-op returning { ok: false } (see the
 * header note: full adhan sound there needs the tray-resident app).
 */
export function playAdhanSound(file, { platform = process.platform, execFn = defaultExec } = {}) {
    if (platform !== 'linux') return { ok: false, error: 'sound only on Linux helper' };
    if (!file || !fs.existsSync(file)) return { ok: false, error: 'adhan file missing' };
    for (const p of LINUX_PLAYERS) {
        const probe = execFn('which', [p.cmd]);
        if (!probe.ok) continue;
        const r = execFn(p.cmd, p.args(file));
        if (r.ok) return { ok: true, method: p.cmd };
    }
    return { ok: false, error: 'no audio player found (paplay/ffplay/mpv/aplay)' };
}

/**
 * Resolve the bundled adhan audio file for the stored `athan` setting.
 * `resourcesDir` is the packaged resources dir (or resources/ in dev);
 * the helper gets it from RUKN_RESOURCES or from its own location.
 * Returns an absolute path or null. Only a bare file name (or a name
 * matching a bundled file) resolves — custom imports live in the user
 * data dir and are resolved by the caller when present.
 */
export function resolveAdhanFile(athanSetting, { resourcesDir = '', userDataDir = '' } = {}) {
    const v = String(athanSetting || '').trim();
    if (!v) return null;
    const base = v.split(/[\\/]/).pop();
    if (!base) return null;
    const candidates = [];
    if (userDataDir) candidates.push(userDataDir + '/athan/' + base);
    if (resourcesDir) candidates.push(resourcesDir + '/audio/الأذان/' + base);
    for (const c of candidates) {
        try { if (fs.existsSync(c)) return c; } catch (_) { /* try next */ }
    }
    return null;
}
