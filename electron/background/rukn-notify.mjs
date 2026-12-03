#!/usr/bin/env node
/* Rukn 1.1.13 — background notification helper.
 * Plain node, no Electron, no npm dependencies. It runs while the app
 * is CLOSED and fires OS notifications for prayer times, adhkar, today's
 * wird and surah reminders from the schedule file the main app writes
 * (`background-schedule.json` in the user data dir).
 *
 * How it is launched (see electron/services/background.service.mjs):
 *   Linux:   systemd user service `rukn-notify.service`, or an XDG
 *            autostart entry — both run it through the app's own
 *            Electron binary with ELECTRON_RUN_AS_NODE=1, so no system
 *            node is required. The script + the pure libs it imports
 *            are unpacked from the asar (see package.json asarUnpack).
 *   Windows: a logon Scheduled Task running a small .cmd wrapper that
 *            sets ELECTRON_RUN_AS_NODE=1. UNVERIFIED on real Windows.
 *
 * Dedup: before firing, the helper checks `background-fired.json`
 * (shared with the app). After firing it marks the event. If the app
 * is ALSO running, whichever side fires first wins; the other sees
 * the mark and stays silent. Missed events (machine asleep past the
 * tolerance) are marked skipped, never fired retroactively.
 *
 * Usage:
 *   node rukn-notify.mjs [--test] [--once] [--user-data <dir>]
 *     --test       send one test notification and exit
 *     --once       one scheduling pass and exit (no daemon loop)
 *     (no flag)    daemon: wake every minute / at the next event
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
    FIRED_FILE,
    SCHEDULE_FILE,
    dueEvents,
    isFired,
    markFired,
    nextDueEvent,
    pruneFiredMarks,
    validateSchedule,
} from '../../renderer/src/lib/background-schedule.js';
import { notify, playAdhanSound, resolveAdhanFile } from './notifier.mjs';

const TICK_MS = 60_000;
const LOG_MAX_BYTES = 200_000;

/** Where the app stores user data (settings, schedule, fired marks). */
export function resolveUserDataDir({ platform = process.platform, homedir = os.homedir(), appData = process.env.APPDATA || '' } = {}) {
    if (process.env.RUKN_USER_DATA) {
        /* A background unit installed by an earlier build still points at the
         * old folder name; the app moved that folder, so follow it. */
        const legacy = ['alta', 'qwaa'].join('');
        const env = process.env.RUKN_USER_DATA;
        const moved = env.replace(new RegExp('([\\\\/])' + legacy + '([\\\\/]data)$'), '$1rukn$2');
        return moved;
    }
    if (platform === 'win32' && appData) return path.join(appData, 'rukn', 'data');
    if (platform === 'darwin') return path.join(homedir, 'Library', 'Application Support', 'rukn', 'data');
    return path.join(homedir, '.config', 'rukn', 'data');
}

/**
 * Where the bundled resources live (adhan audio, ...). Tries the dev
 * layout first, then the packaged layout (app.asar.unpacked sibling
 * of the resources dir). Returns '' when nothing matches.
 */
export function resolveResourcesDir(helperDir) {
    if (process.env.RUKN_RESOURCES) return process.env.RUKN_RESOURCES;
    const candidates = [
        path.join(helperDir, '..', '..', 'resources'),
        path.join(helperDir, '..', '..', '..'),
    ];
    for (const c of candidates) {
        try { if (fs.existsSync(path.join(c, 'audio'))) return c; } catch (_) { /* next */ }
    }
    return '';
}

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_) {
        return fallback;
    }
}

function writeJsonAtomic(file, obj) {
    const tmp = file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmp, file);
}

export function logLine(userDataDir, msg) {
    const line = `[${new Date().toISOString()}] ${msg}\n`;
    try {
        const file = path.join(userDataDir, 'background-helper.log');
        if (fs.existsSync(file) && fs.statSync(file).size > LOG_MAX_BYTES) {
            fs.writeFileSync(file, line, 'utf8');
        } else {
            fs.appendFileSync(file, line, 'utf8');
        }
    } catch (_) { /* logging must never crash the helper */ }
    process.stderr.write(line);
}

/**
 * One scheduling pass. Pure IO through the injected deps so tests can
 * run it without a desktop or files.
 * Returns { fired: [ids], skipped: [ids], failed: [{id, error}], marks }.
 */
export function processDueEvents({
    events,
    marks,
    nowMs = Date.now(),
    settings = {},
    userDataDir = '',
    resourcesDir = '',
    notifyFn = notify,
    playFn = playAdhanSound,
    platform = process.platform,
} = {}) {
    const { fire, skip } = dueEvents(events, nowMs);
    let next = { ...(marks || {}) };
    const fired = [];
    const failed = [];
    const skipped = [];
    for (const e of skip) {
        if (isFired(next, e.id)) continue;
        next = markFired(next, e.id, 'helper', nowMs);
        next[e.id] = { ...next[e.id], skipped: true };
        skipped.push(e.id);
    }
    for (const e of fire) {
        if (isFired(next, e.id)) continue; /* the app already fired it */
        if (e.notifyOs === false) {
            /* silent mode: nothing to do while closed — in-app only. */
            next = markFired(next, e.id, 'helper', nowMs);
            next[e.id] = { ...next[e.id], skipped: true, reason: 'silent_mode' };
            skipped.push(e.id);
            continue;
        }
        const res = notifyFn({ title: e.title, body: e.body || '' }, { platform });
        if (!res.ok) {
            failed.push({ id: e.id, error: res.error || 'notify failed' });
            next = markFired(next, e.id, 'helper', nowMs);
            next[e.id] = { ...next[e.id], failed: true, error: res.error || '' };
            continue;
        }
        fired.push(e.id);
        next = markFired(next, e.id, 'helper', nowMs);
        /* Full adhan sound, Linux only, best-effort — never blocks. */
        if (e.play === true && e.kind === 'prayer' && platform === 'linux') {
            try {
                const file = resolveAdhanFile(settings.athan, { resourcesDir, userDataDir });
                if (file) playFn(file, { platform });
            } catch (_) { /* sound is best-effort */ }
        }
    }
    return { fired, skipped, failed, marks: pruneFiredMarks(next, nowMs) };
}

function loadSchedule(userDataDir) {
    const raw = readJson(path.join(userDataDir, SCHEDULE_FILE), null);
    return validateSchedule(raw);
}

function loadMarks(userDataDir) {
    const raw = readJson(path.join(userDataDir, FIRED_FILE), null);
    return raw && typeof raw === 'object' ? raw : {};
}

function pass(userDataDir, ctx) {
    const schedule = loadSchedule(userDataDir);
    if (!schedule.ok) {
        logLine(userDataDir, `schedule unreadable (${schedule.error}) — waiting for the app to write it`);
        return null;
    }
    const marks = loadMarks(userDataDir);
    const result = processDueEvents({
        events: schedule.events.filter((e) => !isFired(marks, e.id)),
        marks,
        settings: ctx.settings,
        userDataDir,
        resourcesDir: ctx.resourcesDir,
        platform: ctx.platform,
    });
    if (result.fired.length || result.skipped.length || result.failed.length) {
        logLine(userDataDir, `pass: fired=${result.fired.join(',') || '-'} skipped=${result.skipped.join(',') || '-'} failed=${result.failed.map((f) => f.id + ':' + f.error).join(',') || '-'}`);
    }
    try { writeJsonAtomic(path.join(userDataDir, FIRED_FILE), result.marks); } catch (e) {
        logLine(userDataDir, 'could not write fired marks: ' + String(e && e.message || e));
    }
    return result;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function daemon(userDataDir, ctx) {
    logLine(userDataDir, 'rukn-notify helper started (daemon)');
    for (;;) {
        const settings = readJson(path.join(userDataDir, 'settings.json'), {});
        if (settings.background_notifications !== true) {
            logLine(userDataDir, 'background_notifications is off — helper exiting');
            return 0;
        }
        pass(userDataDir, { ...ctx, settings });
        const schedule = loadSchedule(userDataDir);
        const next = schedule.ok ? nextDueEvent(schedule.events.filter((e) => !isFired(loadMarks(userDataDir), e.id))) : null;
        const wait = next ? Math.min(Math.max(next.atMs - Date.now(), 1000), TICK_MS) : TICK_MS;
        await sleep(wait);
    }
}

function parseArgs(argv) {
    const out = { test: false, once: false, userData: '' };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--test') out.test = true;
        else if (argv[i] === '--once') out.once = true;
        else if (argv[i] === '--user-data' && argv[i + 1]) out.userData = argv[++i];
    }
    return out;
}

export async function main(argv = process.argv.slice(2)) {
    const args = parseArgs(argv);
    const userDataDir = args.userData || resolveUserDataDir();
    const helperDir = path.dirname(fileURLToPath(import.meta.url));
    const resourcesDir = resolveResourcesDir(helperDir);
    const settings = readJson(path.join(userDataDir, 'settings.json'), {});
    if (args.test) {
        const res = notify({ title: 'رُكن — تجربة إشعارات الخلفية', body: 'إذا رأيت هذا الإشعار فالتنبيهات تعمل والتطبيق مغلق' }, {});
        logLine(userDataDir, 'test notification: ' + JSON.stringify(res));
        return res.ok ? 0 : 1;
    }
    if (settings.background_notifications !== true && !args.once) {
        logLine(userDataDir, 'background_notifications is off — nothing to do');
        return 0;
    }
    if (args.once) {
        pass(userDataDir, { settings, resourcesDir, platform: process.platform });
        return 0;
    }
    return daemon(userDataDir, { settings, resourcesDir, platform: process.platform });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    main().then((code) => process.exit(code)).catch((e) => {
        process.stderr.write('rukn-notify failed: ' + String(e && e.stack || e) + '\n');
        process.exit(1);
    });
}

