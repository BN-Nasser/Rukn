/* Rukn 1.1.13 — background notifications (closed-app adhan + wird).
 * Main-process side. No Electron import: the platform hooks are
 * injected, so the content builders and the file logic are unit-testable
 * in plain node.
 *
 * Two layers, both opt-in via the `background_notifications` setting
 * (default OFF — the user must choose it, see Settings):
 *
 *  1. Tray-resident mode: closing the window hides the app to the tray
 *     instead of quitting (see main.mjs), and the login entry boots
 *     hidden (see autostart.service.mjs). The existing in-app
 *     NotificationService keeps firing — full adhan sound included.
 *     This is the reliable path on Linux AND Windows.
 *
 *  2. Standalone helper (`electron/background/rukn-notify.mjs`, plain
 *     node via ELECTRON_RUN_AS_NODE=1 on the app's own Electron
 *     binary, so no system node is needed): fires OS notifications
 *     while the app is FULLY closed, from the schedule file this
 *     service writes. Linux: systemd user unit (preferred) or an XDG
 *     autostart entry. Windows: a logon Scheduled Task. The Windows
 *     path is UNVERIFIED on a real Windows desktop.
 *
 * The schedule file is the contract between the app and the helper:
 * the app writes it on boot and whenever a notification setting (or
 * the khatmah plan) changes; the helper only reads it.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import {
    FIRED_FILE,
    KHATMAH_MIRROR_FILE,
    SCHEDULE_FILE,
    buildBackgroundSchedule,
    isFired,
    markFired,
    pruneFiredMarks,
    serializeSchedule,
    validateSchedule,
} from '../../renderer/src/lib/background-schedule.js';

export const HELPER_RELATIVE = path.join('electron', 'background', 'rukn-notify.mjs');
export const SYSTEMD_UNIT_NAME = 'rukn-notify.service';
export const HELPER_DESKTOP_FILE = 'org.rukn.Rukn-notify.desktop';
export const WINDOWS_TASK_NAME = 'RuknNotify';
export const WINDOWS_WRAPPER_FILE = 'rukn-notify.cmd';

function defaultExec(cmd, args) {
    try {
        const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 30000 });
        if (r.error) return { ok: false, error: String(r.error.message || r.error) };
        return { ok: r.status === 0, code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

function writeFileAtomic(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
}

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}

/* ---------- helper location ---------- */

/** Absolute path of the helper script. Packaged builds run it from the
 * asar-unpacked dir (see package.json asarUnpack); dev runs it from
 * the source tree. */
export function helperPathFor({ packaged = false, resourcesPath = '', projectRoot = '' } = {}) {
    if (packaged && resourcesPath) {
        return path.join(resourcesPath, 'app.asar.unpacked', ...HELPER_RELATIVE.split(path.sep));
    }
    const root = projectRoot || path.join(import.meta.dirname, '..', '..');
    return path.join(root, HELPER_RELATIVE);
}

/** The command that runs the helper through the app's Electron binary
 * as plain node (ELECTRON_RUN_AS_NODE=1). No system node required. */
export function helperCommand({ execPath, helperPath }) {
    return { env: 'ELECTRON_RUN_AS_NODE=1', execPath, helperPath };
}

/* ---------- install artefacts (pure content builders) ---------- */

export function systemdUnitContent({ execPath, helperPath, userDataDir = '' }) {
    const exec = `/usr/bin/env ELECTRON_RUN_AS_NODE=1 "${String(execPath).replace(/"/g, '')}" "${String(helperPath).replace(/"/g, '')}"`;
    const envLine = userDataDir ? `Environment=RUKN_USER_DATA=${userDataDir}\n` : '';
    return [
        '[Unit]',
        'Description=Rukn background notifications (adhan, adhkar, wird)',
        'After=graphical-session.target',
        '',
        '[Service]',
        'Type=simple',
        `ExecStart=${exec}`,
        envLine,
        'Restart=on-failure',
        'RestartSec=30',
        '',
        '[Install]',
        'WantedBy=default.target',
        '',
    ].join('\n');
}

export function helperDesktopEntryContent({ execPath, helperPath }) {
    const exec = `/usr/bin/env ELECTRON_RUN_AS_NODE=1 "${String(execPath).replace(/"/g, '')}" "${String(helperPath).replace(/"/g, '')}"`;
    return [
        '[Desktop Entry]',
        'Type=Application',
        'Version=1.0',
        'Name=Rukn background notifications',
        'Comment=Rukn — adhan, adhkar and wird reminders while the app is closed',
        `Exec=${exec}`,
        'Icon=org.rukn.Rukn',
        'Terminal=false',
        'Categories=Education;',
        'X-GNOME-Autostart-enabled=true',
        '',
    ].join('\n');
}

/** Windows .cmd wrapper: sets ELECTRON_RUN_AS_NODE and runs the helper. */
export function windowsWrapperContent({ execPath, helperPath }) {
    return [
        '@echo off',
        'set ELECTRON_RUN_AS_NODE=1',
        `"${execPath}" "${helperPath}"`,
        '',
    ].join('\r\n');
}

/** schtasks argv to create the logon task (Windows). */
export function windowsTaskCreateArgs({ wrapperPath }) {
    return ['/create', '/tn', WINDOWS_TASK_NAME, '/tr', `"${wrapperPath}"`, '/sc', 'onlogon', '/f'];
}

export function windowsTaskDeleteArgs() {
    return ['/delete', '/tn', WINDOWS_TASK_NAME, '/f'];
}

/* ---------- schedule + fired marks (the app <-> helper contract) ---------- */

export function schedulePath(userDataDir) {
    return path.join(userDataDir, SCHEDULE_FILE);
}

export function firedPath(userDataDir) {
    return path.join(userDataDir, FIRED_FILE);
}

export function khatmahMirrorPath(userDataDir) {
    return path.join(userDataDir, KHATMAH_MIRROR_FILE);
}

/** Build the 48 h schedule and write it to disk. `days` are the
 * { instants } objects from prayer.targets() (today + tomorrow). */
export function writeScheduleFile({ settings, plan, days, nowMs = Date.now(), userDataDir }) {
    try {
        const events = buildBackgroundSchedule({ settings, plan, days, nowMs });
        const file = schedulePath(userDataDir);
        writeFileAtomic(file, JSON.stringify(serializeSchedule(events, nowMs), null, 2));
        return { ok: true, events: events.length, path: file };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

export function readScheduleFile(userDataDir) {
    return validateSchedule(readJson(schedulePath(userDataDir), null));
}

export function loadFiredMarks(userDataDir) {
    const raw = readJson(firedPath(userDataDir), null);
    return raw && typeof raw === 'object' ? raw : {};
}

export function saveFiredMarks(userDataDir, marks, nowMs = Date.now()) {
    try {
        writeFileAtomic(firedPath(userDataDir), JSON.stringify(pruneFiredMarks(marks, nowMs), null, 2));
        return true;
    } catch (_) {
        return false;
    }
}

/** Record that an event fired (by 'app' or 'helper'). Returns the new marks. */
export function markEventFired(userDataDir, id, by, nowMs = Date.now()) {
    const marks = markFired(loadFiredMarks(userDataDir), id, by, nowMs);
    saveFiredMarks(userDataDir, marks, nowMs);
    return marks;
}

export function wasEventFired(userDataDir, id) {
    return isFired(loadFiredMarks(userDataDir), id);
}

/* ---------- khatmah plan mirror (renderer localStorage -> disk) ---------- */

/** Only the fields the background schedule needs — never the whole
 * localStorage state, and never anything sensitive. */
export function sanitizeKhatmahMirror(plan) {
    if (!plan || typeof plan !== 'object') return null;
    return {
        id: String(plan.id || ''),
        currentPage: Number(plan.currentPage) || 1,
        durationDays: Number(plan.durationDays) || 0,
        dailyPages: Number(plan.dailyPages) || 0,
        dailyAmount: String(plan.dailyAmount || ''),
        startPage: Number(plan.startPage) || 1,
        startDate: String(plan.startDate || ''),
        pagesReadToday: Number(plan.pagesReadToday) || 0,
        lastReadDate: String(plan.lastReadDate || ''),
        streak: Number(plan.streak) || 0,
        reminderTime: String(plan.reminderTime || ''),
        reminderEnabled: plan.reminderEnabled === true,
        completed: plan.completed === true,
    };
}

export function writeKhatmahMirror(userDataDir, plan) {
    try {
        const clean = sanitizeKhatmahMirror(plan);
        writeFileAtomic(khatmahMirrorPath(userDataDir), JSON.stringify(clean, null, 2));
        return { ok: true, plan: clean };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

export function readKhatmahMirror(userDataDir) {
    const raw = readJson(khatmahMirrorPath(userDataDir), null);
    return raw && typeof raw === 'object' ? raw : null;
}

/* ---------- install / remove the background helper ---------- */

/**
 * Apply the `background_notifications` setting: install the helper
 * launchers when ON, remove them when OFF. Never throws; returns
 * { ok, enabled, method, detail } where method is one of
 * 'systemd' | 'autostart' | 'scheduled-task' | 'none'.
 * deps are injectable for tests (platform, dirs, execPath, execFn).
 */
export function applyBackground(settings, deps = {}) {
    const platform = deps.platform || process.platform;
    const enabled = Boolean(settings && settings.background_notifications === true);
    const homedir = deps.homedir || os.homedir();
    const userDataDir = deps.userDataDir || path.join(homedir, '.config', 'altaqwaa', 'data');
    const execFn = deps.execFn || defaultExec;
    const execPath = deps.execPath || process.execPath;
    const helperPath = deps.helperPath || helperPathFor({});
    const removed = [];
    const installed = [];

    const removeLinux = () => {
        try {
            const unit = path.join(homedir, '.config', 'systemd', 'user', SYSTEMD_UNIT_NAME);
            if (fs.existsSync(unit)) {
                execFn('systemctl', ['--user', 'disable', '--now', SYSTEMD_UNIT_NAME]);
                fs.unlinkSync(unit);
                execFn('systemctl', ['--user', 'daemon-reload']);
                removed.push('systemd');
            }
        } catch (_) { /* best-effort removal */ }
        try {
            const desktop = path.join(homedir, '.config', 'autostart', HELPER_DESKTOP_FILE);
            if (fs.existsSync(desktop)) { fs.unlinkSync(desktop); removed.push('autostart'); }
        } catch (_) { /* best-effort removal */ }
    };
    const removeWindows = () => {
        try {
            const r = execFn('schtasks.exe', windowsTaskDeleteArgs());
            if (r.ok) removed.push('scheduled-task');
        } catch (_) { /* best-effort removal */ }
        try {
            const wrapper = path.join(userDataDir, WINDOWS_WRAPPER_FILE);
            if (fs.existsSync(wrapper)) { fs.unlinkSync(wrapper); removed.push('wrapper'); }
        } catch (_) { /* best-effort removal */ }
    };

    if (!enabled) {
        if (platform === 'linux') removeLinux();
        else if (platform === 'win32') removeWindows();
        return { ok: true, enabled: false, method: 'none', removed };
    }

    if (platform === 'linux') {
        /* Prefer a systemd user service; fall back to an XDG autostart
         * entry when systemd --user is unavailable (e.g. no systemd). */
        const hasSystemd = execFn('systemctl', ['--user', '--version']).ok;
        if (hasSystemd) {
            try {
                const unit = path.join(homedir, '.config', 'systemd', 'user', SYSTEMD_UNIT_NAME);
                writeFileAtomic(unit, systemdUnitContent({ execPath, helperPath, userDataDir }));
                execFn('systemctl', ['--user', 'daemon-reload']);
                const r = execFn('systemctl', ['--user', 'enable', '--now', SYSTEMD_UNIT_NAME]);
                if (r.ok) { installed.push('systemd'); return { ok: true, enabled: true, method: 'systemd', installed, removed }; }
            } catch (e) {
                /* fall through to the autostart entry */
            }
        }
        try {
            const desktop = path.join(homedir, '.config', 'autostart', HELPER_DESKTOP_FILE);
            writeFileAtomic(desktop, helperDesktopEntryContent({ execPath, helperPath }));
            installed.push('autostart');
            return { ok: true, enabled: true, method: 'autostart', installed, removed };
        } catch (e) {
            return { ok: false, enabled: true, method: 'none', error: String(e && e.message || e) };
        }
    }

    if (platform === 'win32') {
        try {
            const wrapper = path.join(userDataDir, WINDOWS_WRAPPER_FILE);
            writeFileAtomic(wrapper, windowsWrapperContent({ execPath, helperPath }));
            const r = execFn('schtasks.exe', windowsTaskCreateArgs({ wrapperPath: wrapper }));
            if (r.ok) { installed.push('scheduled-task'); return { ok: true, enabled: true, method: 'scheduled-task', installed, removed }; }
            return { ok: false, enabled: true, method: 'none', error: r.error || ('schtasks exit ' + r.code) };
        } catch (e) {
            return { ok: false, enabled: true, method: 'none', error: String(e && e.message || e) };
        }
    }

    return { ok: false, enabled: true, method: 'none', error: 'unsupported platform: ' + platform };
}

/**
 * Best-effort status for Settings ("does the background helper look
 * installed, and is the schedule fresh?"). Never throws.
 */
export function backgroundStatus(settings, deps = {}) {
    const platform = deps.platform || process.platform;
    const homedir = deps.homedir || os.homedir();
    const userDataDir = deps.userDataDir || path.join(homedir, '.config', 'altaqwaa', 'data');
    const helperPath = deps.helperPath || helperPathFor({});
    const enabled = Boolean(settings && settings.background_notifications === true);
    const schedule = readScheduleFile(userDataDir);
    const marks = loadFiredMarks(userDataDir);
    const systemdUnit = path.join(homedir, '.config', 'systemd', 'user', SYSTEMD_UNIT_NAME);
    const desktopFile = path.join(homedir, '.config', 'autostart', HELPER_DESKTOP_FILE);
    const wrapper = path.join(userDataDir, WINDOWS_WRAPPER_FILE);
    let method = 'none';
    if (platform === 'linux' && fs.existsSync(systemdUnit)) method = 'systemd';
    else if (platform === 'linux' && fs.existsSync(desktopFile)) method = 'autostart';
    else if (platform === 'win32' && fs.existsSync(wrapper)) method = 'scheduled-task';
    let scheduleAgeMs = null;
    if (schedule.ok) {
        try {
            const raw = readJson(schedulePath(userDataDir), null);
            if (raw && raw.generatedAt) scheduleAgeMs = Date.now() - new Date(raw.generatedAt).getTime();
        } catch (_) { /* ignore */ }
    }
    return {
        enabled,
        platform,
        method,
        helperExists: (() => { try { return fs.existsSync(helperPath); } catch (_) { return false; } })(),
        scheduleOk: schedule.ok,
        scheduleEvents: schedule.ok ? schedule.events.length : 0,
        scheduleAgeMs,
        firedCount: Object.keys(marks).length,
    };
}
