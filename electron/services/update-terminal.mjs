/* Rukn 1.1.13 — visible-terminal update launcher + official-website opener.
 *
 * Two rules govern everything in this module:
 *  1. NEVER run `sudo` (or any update command) silently in the background.
 *     The update always opens a VISIBLE terminal in front of the user so
 *     they watch it, type their password there themselves, and interact
 *     with it. Rukn never sees or handles the password.
 *  2. Opening the website must never fail silently. The opener validates
 *     the URL first, awaits shell.openExternal, and reports { ok, error }
 *     so the UI can offer the visible-terminal repair flow instead.
 *
 * The module is dependency-injected (spawn / which / openExternal /
 * exists / env) so it can be unit-tested in plain node — the Electron
 * `shell` import is lazy (dynamic import) for the same reason. */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { buildLinuxUpdateScript, buildWindowsUpdateScript, detectInstallMethod } from '../core/update-check.mjs';

export const WEBSITE_URL = 'https://rukn-monasser.vercel.app/';
export const WEBSITE_HOST = 'rukn-monasser.vercel.app';
/* Rukn 1.1.16: the fallback download page is the official website (its
 * download section links the latest release) — the app never shows a
 * github.com link to the user any more. */
export const RELEASES_URL = WEBSITE_URL;

/* Linux terminal emulators, in preference order (GNOME first — the
 * user's Ubuntu desktop — then KDE, then the ubiquitous fallback). */
export const TERMINAL_CANDIDATES_LINUX = ['gnome-terminal', 'konsole', 'xterm'];

/* ------------------------------------------------------------------ */
/* URL validation (shared by the update + website paths)               */
/* ------------------------------------------------------------------ */

/** Validate an external URL. Only http(s), no embedded credentials,
 *  capped length. Returns { ok: true, url } or { ok: false, error }. */
export function validateExternalUrl(raw) {
    const s = typeof raw === 'string' ? raw.trim() : '';
    if (!s || s.length > 2048) return { ok: false, error: 'invalid-url' };
    let u;
    try { u = new URL(s); } catch (_) { return { ok: false, error: 'invalid-url' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'invalid-url' };
    if (u.username || u.password) return { ok: false, error: 'invalid-url' };
    if (!u.hostname) return { ok: false, error: 'invalid-url' };
    return { ok: true, url: u.toString() };
}

/** True only for the official Rukn website (exact host, https). */
export function isWebsiteUrl(raw) {
    const v = validateExternalUrl(raw);
    if (!v.ok) return false;
    try {
        const u = new URL(v.url);
        return u.protocol === 'https:' && u.hostname.toLowerCase() === WEBSITE_HOST;
    } catch (_) { return false; }
}

/* ------------------------------------------------------------------ */
/* Dismissal: "لاحقًا" (snooze 24h) vs "لا تظهر مجدداً" (permanent)    */
/* ------------------------------------------------------------------ */

/* Both are stored in the existing `update_dismissed_version` setting
 * (see updates.service.mjs, which re-exports these helpers). */
export const UPDATE_SNOOZE_MS = 24 * 60 * 60 * 1000;

/** Encode a "later" dismissal: version + the time it was snoozed. */
export function formatSnoozedDismissal(version, when = new Date()) {
    const v = String(version || '').slice(0, 50);
    const t = when instanceof Date ? when : new Date(when);
    return `${v}@${Number.isFinite(t.getTime()) ? t.toISOString() : new Date().toISOString()}`;
}

/** Decode a stored dismissal: { version, snoozedAt: Date|null,
 *  permanent: boolean }. Plain "1.1.14" is permanent; "1.1.14@<ISO>"
 *  is a snooze; anything else is treated as "no dismissal". */
export function parseDismissedVersion(value) {
    const s = typeof value === 'string' ? value.trim() : '';
    if (!s) return { version: '', snoozedAt: null, permanent: false };
    const at = s.indexOf('@');
    if (at === -1) return { version: s, snoozedAt: null, permanent: true };
    const d = new Date(s.slice(at + 1));
    if (!Number.isFinite(d.getTime())) return { version: s.slice(0, at), snoozedAt: null, permanent: true };
    return { version: s.slice(0, at), snoozedAt: d, permanent: false };
}

/** Should the update notice be shown for `latestVersion`? False when
 *  that exact version was permanently dismissed, or snoozed less than
 *  UPDATE_SNOOZE_MS ago; true otherwise (including a newer version). */
export function shouldShowUpdate({ latestVersion, dismissedValue, now = Date.now() } = {}) {
    const d = parseDismissedVersion(dismissedValue);
    if (!d.version || d.version !== String(latestVersion || '')) return true;
    if (d.permanent) return false;
    if (d.snoozedAt) return (Number(now) - d.snoozedAt.getTime()) >= UPDATE_SNOOZE_MS;
    return true;
}

/* ------------------------------------------------------------------ */
/* Install-type detection + update command                             */
/* ------------------------------------------------------------------ */

/** How was Rukn installed? 'snap' | 'ppa' (APT-based: the PPA .deb) |
 *  'deb' (manually installed .deb) | 'appimage' | 'flatpak' |
 *  'windows' | 'macos' | 'unknown'. The Linux answer comes from the
 *  SAME per-copy detection as the update check
 *  (detectInstallMethod in update-check.mjs) — one source of truth,
 *  so the confirm screen and the run can never disagree about which
 *  copy is running.
 *  Rukn 1.1.16 — duplicate installs (MOHAMED 2026-12-01): the old
 *  default here was 'ppa' on Linux, so an AppImage copy (or a
 *  manually installed .deb) was misread as the PPA install and its
 *  "update" ran `sudo apt install rukn` — updating the .deb copy
 *  instead of the copy in front of the user. The default is now
 *  'unknown' (never guess 'ppa'); an AppImage copy is detected from
 *  $APPIMAGE, a .deb copy from its own executable path. */
export function detectInstallType({ platform = process.platform, env = process.env, exists = fs.existsSync, execPath = process.execPath, currentAppImage = process.env.APPIMAGE || '' } = {}) {
    if (platform === 'win32') return 'windows';
    if (platform === 'darwin') return 'macos';
    if (platform !== 'linux') return 'unknown';
    return detectInstallMethod({ platform, env, exists, execPath, currentAppImage });
}

/** The update step for this install. Linux returns a shell command to
 *  run in a VISIBLE terminal; Windows runs a visible PowerShell script
 *  (when the release asset is known) or the download page; macOS has
 *  no terminal update, so it returns the release download page.
 *  `download` is the picked release asset { name, url, kind } from the
 *  update check (needed for Windows + direct installs).
 *  `currentAppImage` is the running AppImage file ($APPIMAGE) — an
 *  AppImage update replaces THAT file in place (never a second file).
 *  Never returns a command that runs sudo in the background — the
 *  caller must show it.
 *  (Integration: the tree's plain `sudo apt install rukn` is kept as
 *  the no-download fallback — the tree's tests pin it; worker 6's
 *  `--only-upgrade` refinement was not adopted.) */
export function buildUpdateCommand({ platform = process.platform, installType = detectInstallType({ platform }), download = null, currentAppImage = '' } = {}) {
    if (platform === 'win32') {
        /* Windows PowerShell visible update (worker 6, 1.1.13): the
         * installer downloads to Downloads and runs in front of the
         * user. Without a known asset there is nothing to run — the
         * download page instead (the tree's old behaviour, kept). */
        if (download && download.url) {
            const built = buildWindowsUpdateScript({ download });
            return { kind: 'powershell', command: built.script, url: RELEASES_URL };
        }
        return { kind: 'download-page', command: null, url: RELEASES_URL };
    }
    if (platform === 'darwin') {
        return { kind: 'download-page', command: null, url: RELEASES_URL };
    }
    /* Flatpak (worker 6, 1.1.13): the store updates it — appId stays
     * org.rukn.Rukn (the Flathub rename is a separate, MOHAMED-gated
     * step; see the Flathub report). */
    if (installType === 'flatpak') {
        return { kind: 'flatpak', command: 'flatpak update org.rukn.Rukn', url: RELEASES_URL };
    }
    if (installType === 'snap') {
        return { kind: 'snap', command: 'sudo snap refresh rukn', url: RELEASES_URL };
    }
    /* Direct install (AppImage / manual .deb / unknown): download the
     * picked asset visibly and install it IN PLACE — only when a
     * download is known. An AppImage update replaces the running
     * AppImage file itself (same path, same launcher icon); a .deb
     * update runs `sudo apt install ./file` on the same package.
     * Without a known asset there is nothing to run in place, so the
     * apt command stays as the fallback (best guess on Ubuntu). */
    if ((installType === 'unknown' || installType === 'appimage' || installType === 'deb') && download && download.url) {
        const built = buildLinuxUpdateScript({ installMethod: installType, download, currentAppImage });
        return { kind: 'direct', command: built.script, url: RELEASES_URL };
    }
    return { kind: 'apt', command: 'sudo apt update && sudo apt install rukn', url: RELEASES_URL };
}

/* ------------------------------------------------------------------ */
/* Visible-terminal launching                                          */
/* ------------------------------------------------------------------ */

/** Wrap a command so the terminal stays open afterwards: the user sees
 *  the result and closes the window with Enter themselves. */
export function wrapInteractiveCommand(command) {
    return `${command}; echo; echo 'انتهى الأمر — اضغط Enter لإغلاق هذه النافذة'; read -r _`;
}

/** argv for `terminal` to run `command` interactively and stay open. */
export function buildTerminalArgs(terminal, command) {
    const inner = wrapInteractiveCommand(command);
    if (terminal === 'gnome-terminal') return ['--', 'bash', '-c', inner];
    /* konsole, xterm and any other -e terminal */
    return ['-e', 'bash', '-c', inner];
}

/** First available Linux terminal emulator, or null. */
export function pickTerminal({ platform = process.platform, available = [] } = {}) {
    if (platform !== 'linux') return null;
    for (const name of TERMINAL_CANDIDATES_LINUX) {
        if (available.includes(name)) return name;
    }
    return null;
}

function defaultWhich(cmd) {
    try {
        const r = spawnSync('which', [cmd], { stdio: 'ignore' });
        return r && r.status === 0;
    } catch (_) { return false; }
}

export async function findAvailableTerminals({ platform = process.platform, whichFn = defaultWhich } = {}) {
    if (platform !== 'linux') return [];
    const found = [];
    for (const name of TERMINAL_CANDIDATES_LINUX) {
        try { if (whichFn(name)) found.push(name); } catch (_) { /* not present */ }
    }
    return found;
}

function spawnDetached(cmd, args, spawnFn) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (ok, error) => { if (!done) { done = true; resolve({ ok, error }); } };
        try {
            const child = spawnFn(cmd, args, { detached: true, stdio: 'ignore' });
            if (child && typeof child.once === 'function') child.once('error', (e) => finish(false, String((e && e.message) || e)));
            if (child && typeof child.unref === 'function') child.unref();
            setTimeout(() => finish(true), 400);
        } catch (e) {
            finish(false, String((e && e.message) || e));
        }
    });
}

async function defaultOpenExternal(url) {
    const { shell } = await import('electron');
    return shell.openExternal(url);
}

/** Open a URL with the OS browser and report the real outcome —
 *  shell.openExternal resolves even when nothing opened on some
 *  platforms, so a throw is the failure signal we can act on. */
export async function openExternalUrl(url, { openExternalFn = defaultOpenExternal } = {}) {
    const v = validateExternalUrl(url);
    if (!v.ok) return { ok: false, error: 'invalid-url' };
    try {
        await openExternalFn(v.url);
        return { ok: true, url: v.url };
    } catch (e) {
        return { ok: false, error: String((e && e.message) || e), url: v.url };
    }
}

/** Run the update INTERACTIVELY in a visible terminal (Linux) or open
 *  the release download page (Windows/macOS). Never runs sudo in the
 *  background. Returns a stable result object, never throws. */
export async function launchUpdateTerminal({
    platform = process.platform,
    env = process.env,
    exists = fs.existsSync,
    spawnFn = spawn,
    whichFn = defaultWhich,
    openExternalFn = defaultOpenExternal,
    releaseUrl = RELEASES_URL,
    /* The check result may already know the install method + picked
     * asset (worker 6 flow) — prefer it over re-detecting, so a direct
     * install is not misread as PPA. Old callers omit both and get the
     * shared detection (per-copy: AppImage from $APPIMAGE, .deb from
     * its own executable path, 'unknown' when it cannot be told —
     * never a guessed 'ppa'). */
    installType: installTypeOpt = null,
    download = null,
    currentAppImage = process.env.APPIMAGE || '',
    execPath = process.execPath,
} = {}) {
    const installType = installTypeOpt || detectInstallType({ platform, env, exists, execPath, currentAppImage });
    const built = buildUpdateCommand({ platform, installType, download, currentAppImage });
    if (built.kind === 'download-page') {
        const opened = await openExternalUrl(built.url || releaseUrl, { openExternalFn });
        return { ok: opened.ok, via: 'download-page', installType, url: built.url || releaseUrl, ...(opened.ok ? {} : { error: opened.error }) };
    }
    /* Windows PowerShell visible update (worker 6, 1.1.13): the script
     * downloads the installer and runs it in front of the user. */
    if (built.kind === 'powershell') {
        const started = await spawnDetached('powershell.exe', ['-NoExit', '-Command', built.command], spawnFn);
        if (!started.ok) {
            return { ok: false, error: started.error || 'terminal-launch-failed', via: 'powershell', installType, command: built.command, url: built.url };
        }
        return { ok: true, via: 'powershell', installType, terminal: 'powershell.exe', command: built.command, url: built.url };
    }
    const available = await findAvailableTerminals({ platform, whichFn });
    const terminal = pickTerminal({ platform, available });
    if (!terminal) {
        return { ok: false, error: 'no-terminal', installType, command: built.command, url: built.url };
    }
    const started = await spawnDetached(terminal, buildTerminalArgs(terminal, built.command), spawnFn);
    if (!started.ok) {
        return { ok: false, error: started.error || 'terminal-launch-failed', installType, terminal, command: built.command, url: built.url };
    }
    return { ok: true, via: 'terminal', installType, terminal, command: built.command, url: built.url };
}

/* ------------------------------------------------------------------ */
/* Website repair flow (visible terminal diagnostics)                  */
/* ------------------------------------------------------------------ */

/** A diagnostic command the user can watch: it prints the site's HTTP
 *  status, then tries to open the site in the browser. Linux only for
 *  the terminal form; Windows uses PowerShell, macOS is unsupported
 *  (the caller falls back to the download page). */
export function buildWebsiteRepairCommand({ platform = process.platform, url = WEBSITE_URL } = {}) {
    const v = validateExternalUrl(url);
    const target = v.ok ? v.url : WEBSITE_URL;
    if (platform === 'win32') {
        return { kind: 'powershell', command: `Start-Process '${target}'`, url: target };
    }
    if (platform === 'darwin') {
        return { kind: 'unsupported', command: null, url: target };
    }
    const inner = `echo 'فحص الموقع الرسمي: ${target}'; curl -sI --max-time 10 '${target}' | head -n 5; echo '---'; xdg-open '${target}'; echo; echo 'إن فُتح الموقع في المتصفح فقد تم الإصلاح — اضغط Enter للإغلاق'; read -r _`;
    return { kind: 'terminal', command: inner, url: target };
}

/** Open a VISIBLE terminal running the website diagnostic. Returns a
 *  stable result object, never throws — the UI reports what happened. */
export async function launchWebsiteRepairTerminal({
    platform = process.platform,
    url = WEBSITE_URL,
    spawnFn = spawn,
    whichFn = defaultWhich,
} = {}) {
    const built = buildWebsiteRepairCommand({ platform, url });
    if (built.kind === 'powershell') {
        const started = await spawnDetached('powershell.exe', ['-NoExit', '-Command', built.command], spawnFn);
        if (!started.ok) return { ok: false, error: started.error || 'terminal-launch-failed', via: 'powershell', command: built.command, url: built.url };
        return { ok: true, via: 'powershell', terminal: 'powershell.exe', command: built.command, url: built.url };
    }
    if (built.kind !== 'terminal') {
        return { ok: false, error: 'unsupported-platform', via: built.kind, command: built.command, url: built.url };
    }
    const available = await findAvailableTerminals({ platform, whichFn });
    const terminal = pickTerminal({ platform, available });
    if (!terminal) {
        return { ok: false, error: 'no-terminal', via: 'terminal', command: built.command, url: built.url };
    }
    /* The repair command is already interactive (it ends with read), so
     * it is passed to bash -c directly — no double wrapping. */
    const args = terminal === 'gnome-terminal'
        ? ['--', 'bash', '-c', built.command]
        : ['-e', 'bash', '-c', built.command];
    const started = await spawnDetached(terminal, args, spawnFn);
    if (!started.ok) {
        return { ok: false, error: started.error || 'terminal-launch-failed', via: 'terminal', terminal, command: built.command, url: built.url };
    }
    return { ok: true, via: 'terminal', terminal, command: built.command, url: built.url };
}
