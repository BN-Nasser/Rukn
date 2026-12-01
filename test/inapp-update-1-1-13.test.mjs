/* Rukn 1.1.13 — in-app update notification + visible-terminal update.
 * Pure-function tests only (no Electron): version compare, public-repo
 * asset picking, install-method detection, check cadence, never-nag
 * rules, and the terminal scripts the user watches the update in.
 * Asset names below are the REAL v1.1.12 names from the live public
 * releases API (verified 2026-11-30). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, parseRelease } from '../electron/core/versions.mjs';
/* WEBSITE_URL now comes from the tree's update-terminal.mjs (the
 * worker's website-repair.mjs was not merged — see the test-file
 * header note in the integration report). */
import { WEBSITE_URL } from '../electron/services/update-terminal.mjs';
import {
    PUBLIC_REPO,
    UPDATE_API_URL,
    parseReleaseAssets,
    assetKind,
    isPublicReleaseUrl,
    pickAssetForPlatform,
    detectInstallMethod,
    shouldCheckNow,
    shouldNotify,
    summarizeRelease,
    pickTerminal,
    terminalLaunchArgs,
    shellQuote,
    psQuote,
    buildLinuxUpdateScript,
    buildWindowsUpdateScript,
    buildVisibleUpdatePlan,
    BACKGROUND_CHECK_INTERVAL_MS,
} from '../electron/core/update-check.mjs';

/* Real v1.1.12 payload shape, trimmed (from the live public API). */
const V112 = {
    tag_name: 'v1.1.12',
    html_url: 'https://github.com/BN-Nasser/Rukn-releases/releases/tag/v1.1.12',
    body: 'إصلاحات وتحسينات',
    draft: false,
    assets: [
        { name: 'Rukn-1.1.12-x86_64.flatpak', browser_download_url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/Rukn-1.1.12-x86_64.flatpak', size: 205618408 },
        { name: 'Rukn-1.1.12.AppImage', browser_download_url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/Rukn-1.1.12.AppImage', size: 264397704 },
        { name: 'Rukn.1.1.12.exe', browser_download_url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/Rukn.1.1.12.exe', size: 203708478 },
        { name: 'rukn_1.1.12_amd64.deb', browser_download_url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/rukn_1.1.12_amd64.deb', size: 238220772 },
        { name: 'rukn_1.1.12_amd64.snap', browser_download_url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/rukn_1.1.12_amd64.snap', size: 254816256 },
    ],
};

test('public repo is the releases mirror, never the private code repo', () => {
    assert.equal(PUBLIC_REPO, 'BN-Nasser/Rukn-releases');
    assert.match(UPDATE_API_URL, /\/BN-Nasser\/Rukn-releases\/releases\/latest$/);
    assert.doesNotMatch(UPDATE_API_URL, /\/Rukn\/releases/);
});

test('compareVersions still orders releases (existing behaviour)', () => {
    assert.equal(compareVersions('1.1.12', '1.1.11'), 1);
    assert.equal(compareVersions('1.1.12', '1.1.12'), 0);
    assert.equal(compareVersions('1.1.11', '1.1.12'), -1);
    assert.equal(compareVersions('v1.1.12', '1.1.12'), 0);
});

test('parseReleaseAssets keeps the 5 real v1.1.12 assets, drops untrusted URLs', () => {
    const assets = parseReleaseAssets(V112);
    assert.equal(assets.length, 5);
    assert.deepEqual(assets.map((a) => a.kind).sort(), ['appimage', 'deb', 'exe', 'flatpak', 'snap']);
    const evil = parseReleaseAssets({
        assets: [
            { name: 'x.exe', browser_download_url: 'https://github.com/BN-Nasser/Rukn/releases/download/v1.1.12/x.exe', size: 1 },
            { name: 'y.exe', browser_download_url: 'https://evil.example.com/y.exe', size: 1 },
        ],
    });
    assert.equal(evil.length, 0); /* private repo + foreign host both rejected */
});

test('isPublicReleaseUrl accepts only the public releases repo', () => {
    assert.equal(isPublicReleaseUrl('https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/Rukn.1.1.12.exe'), true);
    assert.equal(isPublicReleaseUrl('https://github.com/BN-Nasser/Rukn/releases/download/v1.1.12/Rukn.1.1.12.exe'), false);
    assert.equal(isPublicReleaseUrl('http://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/x.exe'), false);
    assert.equal(isPublicReleaseUrl('not a url'), false);
});

test('pickAssetForPlatform: windows gets the .exe installer', () => {
    const assets = parseReleaseAssets(V112);
    const { asset, viaStore } = pickAssetForPlatform(assets, { platform: 'win32', installMethod: 'unknown' });
    assert.equal(viaStore, false);
    assert.equal(asset.name, 'Rukn.1.1.12.exe');
});

test('pickAssetForPlatform: linux unknown gets AppImage first (no system install touched)', () => {
    const assets = parseReleaseAssets(V112);
    const { asset, viaStore } = pickAssetForPlatform(assets, { platform: 'linux', installMethod: 'unknown' });
    assert.equal(viaStore, false);
    assert.equal(asset.name, 'Rukn-1.1.12.AppImage');
});

test('pickAssetForPlatform: snap/flatpak/ppa get NO direct asset (store only)', () => {
    const assets = parseReleaseAssets(V112);
    for (const method of ['snap', 'flatpak', 'ppa']) {
        const r = pickAssetForPlatform(assets, { platform: 'linux', installMethod: method });
        assert.equal(r.asset, null, method);
        assert.equal(r.viaStore, true, method);
    }
});

test('detectInstallMethod: snap env, flatpak env/file, PPA .deb, AppImage beats PPA', () => {
    assert.equal(detectInstallMethod({ platform: 'linux', env: { SNAP: '/snap/rukn/3' }, exists: () => false }), 'snap');
    assert.equal(detectInstallMethod({ platform: 'linux', env: { FLATPAK_ID: 'org.rukn.Rukn' }, exists: () => false }), 'flatpak');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: (p) => p === '/.flatpak-info' }), 'flatpak');
    /* Rukn 1.1.16 — duplicate installs: 'ppa' is per-copy now — the
     * running binary must be the PPA .deb (under /opt/rukn/) AND the
     * PPA source must be configured. The .sources file alone is NOT
     * enough: an AppImage copy on the same machine was misread as
     * 'ppa' and its update ran apt on the wrong copy. */
    const ppaExists = (p) => p.endsWith('bn-nasser-ubuntu-apps-noble.sources');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: ppaExists, execPath: '/opt/rukn/rukn' }), 'ppa');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: (p) => p.endsWith('bn-nasser-ubuntu-apps-resolute.sources'), execPath: '/opt/rukn/rukn' }), 'ppa');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: ppaExists }), 'unknown', 'PPA source alone, no execPath — cannot tell which copy is running');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: ppaExists, execPath: '/opt/Rukn/rukn' }), 'deb', 'electron-builder .deb binary is not the PPA .deb');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: () => false, execPath: '/opt/rukn/rukn' }), 'deb', 'PPA .deb binary without the PPA source is a plain .deb');
    assert.equal(detectInstallMethod({ platform: 'linux', env: { APPIMAGE: '/home/mo/Rukn.AppImage' }, exists: ppaExists, execPath: '/tmp/.mount_RuknXXXXXX/usr/bin/rukn' }), 'appimage', 'AppImage copy beats a present PPA source');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: () => false }), 'unknown');
    assert.equal(detectInstallMethod({ platform: 'win32', env: {}, exists: () => false }), 'unknown');
});

test('shouldCheckNow: once a day, not on every launch', () => {
    const now = Date.now();
    assert.equal(shouldCheckNow({ lastCheckIso: '' }), true);
    assert.equal(shouldCheckNow({ lastCheckIso: 'not-a-date' }), true);
    assert.equal(shouldCheckNow({ lastCheckIso: new Date(now - 60 * 1000).toISOString(), nowMs: now }), false);
    assert.equal(shouldCheckNow({ lastCheckIso: new Date(now - BACKGROUND_CHECK_INTERVAL_MS).toISOString(), nowMs: now }), true);
    assert.equal(BACKGROUND_CHECK_INTERVAL_MS, 24 * 60 * 60 * 1000);
});

test('shouldNotify: skip silences only that version; later snoozes a day', () => {
    const now = Date.now();
    assert.equal(shouldNotify({ latestVersion: '1.1.13', dismissedVersion: '1.1.13', nowMs: now }), false);
    assert.equal(shouldNotify({ latestVersion: '1.1.14', dismissedVersion: '1.1.13', nowMs: now }), true);
    assert.equal(shouldNotify({ latestVersion: '1.1.13', dismissedVersion: '', remindLaterUntilIso: new Date(now + 3600e3).toISOString(), nowMs: now }), false);
    assert.equal(shouldNotify({ latestVersion: '1.1.13', dismissedVersion: '', remindLaterUntilIso: new Date(now - 1000).toISOString(), nowMs: now }), true);
});

test('summarizeRelease: v1.1.12 is newer than 1.1.11, not newer than itself', () => {
    const newer = summarizeRelease(V112, { currentVersion: '1.1.11', platform: 'linux', installMethod: 'unknown' });
    assert.equal(newer.updateAvailable, true);
    assert.equal(newer.latestVersion, '1.1.12');
    assert.equal(newer.download.name, 'Rukn-1.1.12.AppImage');
    // Rukn 1.1.16: the user-facing release URL is always the official
    // website — never the GitHub tag URL from the API payload.
    assert.equal(newer.url, 'https://rukn-monasser.vercel.app/');
    const same = summarizeRelease(V112, { currentVersion: '1.1.12', platform: 'linux', installMethod: 'unknown' });
    assert.equal(same.updateAvailable, false);
    const snap = summarizeRelease(V112, { currentVersion: '1.1.11', platform: 'linux', installMethod: 'snap' });
    assert.equal(snap.viaStore, true);
    assert.equal(snap.download, null);
    assert.match(snap.storeGuidance.command, /snap refresh rukn/);
    assert.equal(summarizeRelease({ tag_name: 'v1.0.0', draft: true }, { currentVersion: '0.9.0' }), null);
});

/* --- visible terminal --- */

test('pickTerminal tries gnome-terminal, then konsole, then xterm', () => {
    assert.equal(pickTerminal(['xterm']), 'xterm');
    assert.equal(pickTerminal(['konsole', 'xterm']), 'konsole');
    assert.equal(pickTerminal(['gnome-terminal', 'konsole', 'xterm']), 'gnome-terminal');
    assert.equal(pickTerminal([]), null);
    assert.equal(pickTerminal(new Set(['xterm'])), 'xterm');
});

test('terminalLaunchArgs: every terminal runs bash -c and holds the window', () => {
    assert.deepEqual(terminalLaunchArgs('gnome-terminal', 'echo hi'), ['--', 'bash', '-c', 'echo hi']);
    assert.deepEqual(terminalLaunchArgs('konsole', 'echo hi'), ['-e', 'bash', '-c', 'echo hi']);
    assert.deepEqual(terminalLaunchArgs('xterm', 'echo hi'), ['-hold', '-e', 'bash', '-c', 'echo hi']);
    assert.equal(terminalLaunchArgs('unknown-term', 'echo hi'), null);
});

test('shellQuote / psQuote neutralise quotes', () => {
    assert.equal(shellQuote("a'b"), `'a'\\''b'`);
    assert.equal(psQuote("a'b"), `'a''b'`);
});

test('linux script (snap): refreshes from the store, pauses so the user sees the result', () => {
    const s = buildLinuxUpdateScript({ installMethod: 'snap' });
    assert.match(s.script, /sudo snap refresh rukn/);
    assert.match(s.script, /UPDATE_OK=\$\?/);
    assert.match(s.script, /اضغط أي مفتاح لإغلاق/);
    assert.match(s.script, /\[نجاح\] تم التحديث بنجاح/);
    assert.match(s.script, /\[خطأ\] فشل التحديث/);
    assert.equal(s.steps.length, 2);
});

test('linux script (ppa): exact command MOHAMED asked for', () => {
    const s = buildLinuxUpdateScript({ installMethod: 'ppa' });
    assert.ok(s.commands.includes('sudo apt update && sudo apt install --only-upgrade rukn'));
    assert.match(s.script, /sudo apt update && sudo apt install --only-upgrade rukn/);
    assert.match(s.script, /اضغط أي مفتاح لإغلاق/);
});

test('linux script (direct .deb): downloads visibly, installs only if download worked', () => {
    const dl = parseReleaseAssets(V112).find((a) => a.kind === 'deb');
    const s = buildLinuxUpdateScript({ installMethod: 'unknown', download: dl });
    assert.match(s.script, /curl -L --fail -o 'rukn_1\.1\.12_amd64\.deb'/);
    assert.match(s.script, /sudo apt install \.\/rukn_1\.1\.12_amd64\.deb/);
    assert.match(s.script, /DL_OK/); /* install is skipped when the download fails */
    assert.match(s.script, /اضغط أي مفتاح لإغلاق/);
});

test('linux script (direct AppImage): downloads visibly, chmod +x, never touches the system install', () => {
    const dl = parseReleaseAssets(V112).find((a) => a.kind === 'appimage');
    const s = buildLinuxUpdateScript({ installMethod: 'unknown', download: dl });
    assert.match(s.script, /Rukn-1\.1\.12\.AppImage/);
    assert.match(s.script, /chmod \+x/);
    assert.doesNotMatch(s.script, /apt install/);
});

test('linux script: no download and no store method means no script (fallback instead)', () => {
    const s = buildLinuxUpdateScript({ installMethod: 'unknown', download: null });
    assert.equal(s.script, '');
});

test('windows script: downloads the installer and runs it in front of the user', () => {
    const dl = parseReleaseAssets(V112).find((a) => a.kind === 'exe');
    const s = buildWindowsUpdateScript({ download: dl });
    assert.match(s.script, /\$url = 'https:\/\/github\.com\/BN-Nasser\/Rukn-releases\/releases\/download\/v1\.1\.12\/Rukn\.1\.1\.12\.exe'/);
    assert.match(s.script, /Invoke-WebRequest -Uri \$url -OutFile \$out/);
    assert.match(s.script, /Start-Process -FilePath \$out -Wait/);
    assert.match(s.script, /Read-Host "اضغط Enter لإغلاق هذه النافذة"/);
    assert.match(s.script, /\[نجاح\] اكتمل التثبيت/);
    assert.equal(buildWindowsUpdateScript({ download: null }).script, '');
});

test('buildVisibleUpdatePlan: linux with terminal, windows powershell, no terminal → fallback', () => {
    const dl = parseReleaseAssets(V112).find((a) => a.kind === 'deb');
    const withTerm = buildVisibleUpdatePlan({ platform: 'linux', installMethod: 'ppa', download: dl, terminal: 'gnome-terminal' });
    assert.equal(withTerm.terminal, 'gnome-terminal');
    assert.ok(withTerm.steps.length > 0 && withTerm.script.length > 0);
    // Rukn 1.1.16: the fallback page is the official website (its
    // download section links the latest release), not the releases repo.
    assert.equal(withTerm.fallbackUrl, 'https://rukn-monasser.vercel.app/');
    const noTerm = buildVisibleUpdatePlan({ platform: 'linux', installMethod: 'ppa', download: dl, terminal: null });
    assert.equal(noTerm.terminal, null); /* UI must show the direct-download fallback */
    assert.ok(noTerm.script.length > 0); /* script still built — terminal detection is the only gap */
    const win = buildVisibleUpdatePlan({ platform: 'win32', installMethod: 'unknown', download: parseReleaseAssets(V112).find((a) => a.kind === 'exe') });
    assert.equal(win.terminal, 'powershell');
    const other = buildVisibleUpdatePlan({ platform: 'darwin', installMethod: 'unknown', download: null });
    assert.equal(other.terminal, null);
    assert.equal(other.script, '');
});

/* --- app version vs website version (MOHAMED 2026-11-30 06:46) --- */

test('comparison uses the APP version, never the website version', () => {
    /* The updater's only input is the app version (main passes
     * app.getVersion() = package.json). The website URL appears
     * nowhere in the update endpoint or the comparison. */
    assert.doesNotMatch(UPDATE_API_URL, /vercel/);
    assert.equal(WEBSITE_URL, 'https://rukn-monasser.vercel.app/');
    const asApp1112 = summarizeRelease(V112, { currentVersion: '1.1.12', platform: 'linux', installMethod: 'unknown' });
    assert.equal(asApp1112.updateAvailable, false); /* running app == latest app release */
    const asApp1111 = summarizeRelease(V112, { currentVersion: '1.1.11', platform: 'linux', installMethod: 'unknown' });
    assert.equal(asApp1111.updateAvailable, true); /* older app < latest app release */
});

/* --- program website repair (MOHAMED 2026-11-30 06:46) --- */




