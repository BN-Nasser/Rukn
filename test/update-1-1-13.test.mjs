/* Rukn 1.1.13 — in-app update system (item 3) + website opening (item 4).
 *
 * Item 3: a newer release shows a premium in-app notice with three
 * options — "حدّث الآن" (visible terminal, interactive; Linux apt/snap,
 * Windows download page; sudo NEVER runs silently in the background),
 * "نزّلها" (release page), "لاحقًا" (snooze 24h, re-show at most once
 * a day). Item 4: the official website opens through a validated,
 * error-reporting path, and a failed open offers a visible-terminal
 * repair flow instead of failing silently. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    WEBSITE_URL,
    RELEASES_URL,
    TERMINAL_CANDIDATES_LINUX,
    validateExternalUrl,
    isWebsiteUrl,
    detectInstallType,
    buildUpdateCommand,
    wrapInteractiveCommand,
    buildTerminalArgs,
    pickTerminal,
    launchUpdateTerminal,
    buildWebsiteRepairCommand,
    launchWebsiteRepairTerminal,
    openExternalUrl,
    UPDATE_SNOOZE_MS,
    formatSnoozedDismissal,
    parseDismissedVersion,
    shouldShowUpdate,
} from '../electron/services/update-terminal.mjs';
import { isSafeExternalUrl } from '../renderer/src/lib/bridge.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));

const NO_EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function fakeSpawn(calls) {
    return (cmd, args) => {
        calls.push({ cmd, args });
        return { once() {}, unref() {} };
    };
}

/* ---------------- item 3: install detection + update command -------- */

test('1.1.13 update: version is 1.1.17', () => {
    assert.equal(pkg.version, '1.1.17');
});

test('1.1.13 update: PPA install builds the interactive apt command', () => {
    const cmd = buildUpdateCommand({ platform: 'linux', installType: 'ppa' });
    assert.equal(cmd.kind, 'apt');
    assert.equal(cmd.command, 'sudo apt update && sudo apt install rukn');
});

test('1.1.13 update: Snap install builds snap refresh, not apt', () => {
    const cmd = buildUpdateCommand({ platform: 'linux', installType: 'snap' });
    assert.equal(cmd.kind, 'snap');
    assert.equal(cmd.command, 'sudo snap refresh rukn');
});

test('1.1.13 update: Windows has no terminal command — download page instead', () => {
    const cmd = buildUpdateCommand({ platform: 'win32', installType: 'windows' });
    assert.equal(cmd.kind, 'download-page');
    assert.equal(cmd.command, null);
    assert.equal(cmd.url, RELEASES_URL);
});

test('1.1.13 update: Snap detected from SNAP env, unknown is the Linux default (never guess ppa)', () => {
    assert.equal(detectInstallType({ platform: 'linux', env: { SNAP: '/snap/rukn/3' }, exists: () => false }), 'snap');
    assert.equal(detectInstallType({ platform: 'linux', env: { SNAP_NAME: 'rukn' }, exists: () => false }), 'snap');
    /* Rukn 1.1.16 — duplicate installs: the old default was 'ppa', so
     * an AppImage copy was misread as the PPA install and its "update"
     * ran apt (updating the .deb copy, not the running one). Without
     * an execPath the copy cannot be told apart — answer 'unknown'. */
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: () => false }), 'unknown');
    /* A present snap mount point (/snap/rukn/current) proves the Snap
     * copy is INSTALLED — not that THIS copy is the Snap copy (an
     * AppImage copy on the same machine would see the same mount).
     * Only the Snap runtime env identifies the running copy; the
     * mount point belongs to detectInstalledCopies, not detection. */
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: (p) => p === '/snap/rukn/current' }), 'unknown');
    /* Per-copy detection: a PPA .deb binary under /opt/rukn/ + a PPA
     * .sources file is 'ppa'; the same binary without the source is
     * a plain .deb; an AppImage is 'appimage' even when the PPA
     * source is present on the machine. */
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: (p) => p.endsWith('.sources'), execPath: '/opt/rukn/rukn' }), 'ppa');
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: () => false, execPath: '/opt/rukn/rukn' }), 'deb');
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: (p) => p.endsWith('.sources'), execPath: '/opt/Rukn/rukn' }), 'deb');
    assert.equal(detectInstallType({ platform: 'linux', env: { APPIMAGE: '/home/mo/Rukn.AppImage' }, exists: (p) => p.endsWith('.sources'), execPath: '/tmp/.mount_RuknXXXXXX/usr/bin/rukn' }), 'appimage');
    assert.equal(detectInstallType({ platform: 'win32', env: {}, exists: () => false }), 'windows');
});

test('1.1.13 update: terminal argv keeps the window open after the command', () => {
    const inner = wrapInteractiveCommand('sudo apt update && sudo apt install rukn');
    assert.match(inner, /sudo apt update && sudo apt install rukn/);
    assert.match(inner, /read -r _/, 'terminal must stay open so the user sees the result');
    assert.deepEqual(buildTerminalArgs('gnome-terminal', 'sudo apt update && sudo apt install rukn').slice(0, 2), ['--', 'bash']);
    assert.deepEqual(buildTerminalArgs('konsole', 'echo hi').slice(0, 2), ['-e', 'bash']);
    assert.deepEqual(buildTerminalArgs('xterm', 'echo hi').slice(0, 2), ['-e', 'bash']);
    assert.equal(pickTerminal({ platform: 'linux', available: ['xterm', 'konsole'] }), 'konsole', 'GNOME first, then KDE, then xterm');
    assert.equal(pickTerminal({ platform: 'linux', available: [] }), null);
    assert.equal(pickTerminal({ platform: 'win32', available: TERMINAL_CANDIDATES_LINUX }), null);
});

test('1.1.13 update: launch opens gnome-terminal with the apt command (visible, interactive)', async () => {
    const calls = [];
    const res = await launchUpdateTerminal({
        platform: 'linux', env: {}, exists: () => false, execPath: '', currentAppImage: '',
        spawnFn: fakeSpawn(calls), whichFn: (c) => c === 'gnome-terminal',
    });
    assert.equal(res.ok, true);
    assert.equal(res.via, 'terminal');
    assert.equal(res.terminal, 'gnome-terminal');
    /* Rukn 1.1.16: no env/execPath given, so the install type is
     * 'unknown' (never a guessed 'ppa'); the apt command stays as the
     * fallback for an undetectable Ubuntu install. */
    assert.equal(res.installType, 'unknown');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, 'gnome-terminal');
    assert.match(calls[0].args.join(' '), /sudo apt update && sudo apt install rukn/);
    assert.match(calls[0].args.join(' '), /read -r _/);
});

test('1.1.13 update: Snap launch uses snap refresh in the terminal', async () => {
    const calls = [];
    const res = await launchUpdateTerminal({
        platform: 'linux', env: { SNAP: '/snap/rukn/3' }, exists: () => false,
        spawnFn: fakeSpawn(calls), whichFn: () => true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.installType, 'snap');
    assert.match(calls[0].args.join(' '), /sudo snap refresh rukn/);
    assert.doesNotMatch(calls[0].args.join(' '), /apt update/);
});

test('1.1.13 update: no terminal emulator → honest failure with the command included', async () => {
    const calls = [];
    const res = await launchUpdateTerminal({
        platform: 'linux', env: {}, exists: () => false,
        spawnFn: fakeSpawn(calls), whichFn: () => false,
    });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'no-terminal');
    assert.equal(res.command, 'sudo apt update && sudo apt install rukn');
    assert.equal(calls.length, 0, 'nothing is run silently in the background');
});

test('1.1.13 update: Windows update-now opens the release page, never a terminal', async () => {
    const calls = [];
    const opened = [];
    const res = await launchUpdateTerminal({
        platform: 'win32',
        spawnFn: fakeSpawn(calls),
        openExternalFn: async (url) => { opened.push(url); },
    });
    assert.equal(res.ok, true);
    assert.equal(res.via, 'download-page');
    assert.deepEqual(opened, [RELEASES_URL]);
    assert.equal(calls.length, 0);
});

/* ---------------- item 3: snooze ("لاحقًا") -------------------------- */

test('1.1.13 update: snooze is 24h — re-show at most once a day', () => {
    assert.equal(UPDATE_SNOOZE_MS, 24 * 60 * 60 * 1000);
    const now = Date.now();
    const snoozed = formatSnoozedDismissal('1.1.14', new Date(now));
    assert.match(snoozed, /^1\.1\.14@/);
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: snoozed, now }), false);
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: snoozed, now: now + 23 * 60 * 60 * 1000 }), false);
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: snoozed, now: now + 25 * 60 * 60 * 1000 }), true);
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.15', dismissedValue: snoozed, now }), true, 'a newer version still notifies');
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: '', now }), true);
});

test('1.1.13 update: permanent dismissal hides the version forever, snooze does not', () => {
    assert.deepEqual(parseDismissedVersion('1.1.14'), { version: '1.1.14', snoozedAt: null, permanent: true });
    const p = parseDismissedVersion(formatSnoozedDismissal('1.1.14', new Date('2026-11-30T07:00:00.000Z')));
    assert.equal(p.version, '1.1.14');
    assert.equal(p.permanent, false);
    assert.equal(p.snoozedAt.toISOString(), '2026-11-30T07:00:00.000Z');
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: '1.1.14' }), false);
    assert.deepEqual(parseDismissedVersion(''), { version: '', snoozedAt: null, permanent: false });
});

/* ---------------- item 4: website URL validation + opener ------------ */

test('1.1.13 website: official URL is the Vercel site', () => {
    assert.equal(WEBSITE_URL, 'https://rukn-monasser.vercel.app/');
    assert.equal(isWebsiteUrl(WEBSITE_URL), true);
    assert.equal(isWebsiteUrl('https://rukn-monasser.vercel.app'), true);
    assert.equal(isWebsiteUrl('https://github.com/BN-Nasser/Rukn'), false);
    assert.equal(isWebsiteUrl('http://rukn-monasser.vercel.app/'), false, 'website must be https');
    assert.equal(isWebsiteUrl('https://evil-rukn-monasser.vercel.app/'), false);
});

test('1.1.13 website: validateExternalUrl rejects dangerous URLs', () => {
    assert.equal(validateExternalUrl('https://example.com/x').ok, true);
    assert.equal(validateExternalUrl('javascript:alert(1)').ok, false);
    assert.equal(validateExternalUrl('file:///etc/passwd').ok, false);
    assert.equal(validateExternalUrl('data:text/html,hi').ok, false);
    assert.equal(validateExternalUrl('https://user:pass@example.com/').ok, false, 'embedded credentials rejected');
    assert.equal(validateExternalUrl('').ok, false);
    assert.equal(validateExternalUrl(null).ok, false);
    /* renderer-side mirror of the same rule */
    assert.equal(isSafeExternalUrl('https://example.com/x'), true);
    assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
    assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
    assert.equal(isSafeExternalUrl('https://user:pass@example.com/'), false);
});

test('1.1.13 website: openExternalUrl reports success and failure (never silent)', async () => {
    const ok = await openExternalUrl(WEBSITE_URL, { openExternalFn: async () => {} });
    assert.equal(ok.ok, true);
    assert.equal(ok.url, WEBSITE_URL);
    const bad = await openExternalUrl(WEBSITE_URL, { openExternalFn: async () => { throw new Error('no browser'); } });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /no browser/);
    const invalid = await openExternalUrl('javascript:alert(1)', { openExternalFn: async () => {} });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error, 'invalid-url');
});

test('1.1.13 website: repair command diagnoses visibly (curl + xdg-open)', () => {
    const linux = buildWebsiteRepairCommand({ platform: 'linux' });
    assert.equal(linux.kind, 'terminal');
    assert.match(linux.command, /curl -sI/);
    assert.match(linux.command, /xdg-open 'https:\/\/rukn-monasser\.vercel\.app\/'/);
    assert.match(linux.command, /read -r _/);
    const win = buildWebsiteRepairCommand({ platform: 'win32' });
    assert.equal(win.kind, 'powershell');
    assert.match(win.command, /Start-Process/);
});

test('1.1.13 website: repair opens a visible terminal with the diagnostic', async () => {
    const calls = [];
    const res = await launchWebsiteRepairTerminal({
        platform: 'linux',
        spawnFn: fakeSpawn(calls), whichFn: (c) => c === 'gnome-terminal',
    });
    assert.equal(res.ok, true);
    assert.equal(res.via, 'terminal');
    assert.equal(res.terminal, 'gnome-terminal');
    assert.equal(calls.length, 1);
    assert.match(calls[0].args.join(' '), /xdg-open/);
});

test('1.1.13 website: repair with no terminal fails honestly', async () => {
    const res = await launchWebsiteRepairTerminal({
        platform: 'linux',
        spawnFn: fakeSpawn([]), whichFn: () => false,
    });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'no-terminal');
});

/* ---------------- wiring: IPC / preload / bridge / UI ---------------- */

test('1.1.13 wiring: update IPC has update-now, dismiss-later, should-show; check pushes manual', () => {
    const ipc = read('electron/ipc/updates.ipc.mjs');
    assert.match(ipc, /updates:update-now/);
    assert.match(ipc, /updates:dismiss-later/);
    assert.match(ipc, /updates:should-show/);
    assert.match(ipc, /manual: true/);
    assert.match(ipc, /launchUpdateTerminal/);
    assert.doesNotMatch(ipc, /exec\(|spawn\(.*sudo/, 'sudo must never run via a background exec/spawn here');
});

test('1.1.13 wiring: website IPC registered and restricted to the official host', () => {
    const ipc = read('electron/ipc/website.ipc.mjs');
    assert.match(ipc, /website:open/);
    assert.match(ipc, /website:repair/);
    assert.match(ipc, /isWebsiteUrl/);
    assert.match(ipc, /launchWebsiteRepairTerminal/);
    assert.match(read('electron/ipc/index.mjs'), /registerWebsiteIpc/);
});

test('1.1.13 wiring: preload + bridge expose the new update/website calls', () => {
    const preload = read('electron/preload.cjs');
    assert.match(preload, /updateNow: \(opts\) => ipcRenderer\.invoke\('updates:update-now'/);
    assert.match(preload, /dismissLater: \(version\) => ipcRenderer\.invoke\('updates:dismiss-later'/);
    assert.match(preload, /shouldShow: \(version\) => ipcRenderer\.invoke\('updates:should-show'/);
    assert.match(preload, /website: \{/);
    assert.match(preload, /open: \(url\) => ipcRenderer\.invoke\('website:open'/);
    assert.match(preload, /repair: \(\) => ipcRenderer\.invoke\('website:repair'/);
    const bridge = read('renderer/src/lib/bridge.js');
    assert.match(bridge, /dismissLater/);
    assert.match(bridge, /shouldShow/);
    assert.match(bridge, /updateNow/);
    assert.match(bridge, /export const website/);
    assert.match(bridge, /isSafeExternalUrl/);
    assert.match(bridge, /WEBSITE_URL = 'https:\/\/rukn-monasser\.vercel\.app\/'/);
});

test('1.1.13 wiring: App gates startup notices on the snooze, manual checks bypass it', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /info\.manual/);
    assert.match(app, /bridge\.updates\.shouldShow\(/);
    assert.match(app, /closeUpdate\('never'\)/);
    assert.match(app, /closeUpdate\('later'\)/);
    assert.match(app, /onLater=\{\(\) => closeUpdate\('later'\)\}/);
});

test('1.1.13 UI: update modal offers حدّث الآن / نزّلها / لاحقًا, gold, SVG icons only', () => {
    const modal = read('renderer/src/components/UpdateModal.jsx');
    assert.match(modal, /حدّث الآن/);
    assert.match(modal, /نزّلها/);
    assert.match(modal, /لاحقًا/);
    assert.match(modal, /لا تظهر لي هذه النافذة مجدداً/);
    assert.match(modal, /bridge\.updates\.updateNow/);
    assert.match(modal, /var\(--gold\)/);
    assert.match(modal, /from 'lucide-react'/);
    assert.equal(NO_EMOJI.test(modal), false, 'update modal must use SVG icons, no emoji');
    assert.doesNotMatch(modal, /sudo apt.*exec|execSync/, 'modal never runs the update itself');
});

/* Rukn 1.1.18 (MOHAMED's order): the official-website CARD and its
 * repair flow are gone — one simple button opens the site directly
 * in the browser; on failure, one short message only. The main-process
 * website:repair IPC stays (wiring test above) — only the UI is gone. */
test('1.1.18 UI: About page has one simple official-website button, no card, no repair flow', () => {
    const about = read('renderer/src/pages/AboutPage.jsx');
    assert.match(about, /الموقع الرسمي/);
    assert.match(about, /bridge\.website\.open\(\)/);
    assert.match(about, /toast\('تعذّر فتح الموقع', 'err'\)/);
    assert.doesNotMatch(about, /websiteStatus/);
    assert.doesNotMatch(about, /repairWebsite/);
    assert.doesNotMatch(about, /bridge\.website\.repair/);
    assert.doesNotMatch(about, /إصلاح تلقائي من الطرفية/);
    assert.doesNotMatch(about, /جارٍ فتح الموقع/);
    assert.doesNotMatch(about, /تعذّر فتح الموقع الرسمي/);
    assert.doesNotMatch(about, /فُتحت الطرفية أمامك/);
    assert.doesNotMatch(about, /copyWebsiteUrl/);
    assert.equal(NO_EMOJI.test(about), false, 'about page must use SVG icons, no emoji');
});
