/* Rukn 1.1.16 — duplicate installs (MOHAMED 2026-12-01).
 * His Ubuntu launcher showed THREE identical gold "Rukn" icons:
 * the same app installed three ways (Snap + PPA .deb + AppImage),
 * each with its own .desktop entry, and the updater could not tell
 * which copy was running — the AppImage copy was misread as 'ppa'
 * (PPA .sources file present on the machine) so its "update" ran apt
 * on the .deb copy, and the old AppImage update downloaded a NEW
 * AppImage into ~/Downloads while the old file stayed — a second
 * launcher icon.
 * These tests pin the fix: per-copy detection, per-method asset
 * picking, AppImage replace-in-place, .deb upgrade-in-place, and the
 * single shared app identity across all Linux targets. Pure-function
 * tests only (no Electron). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    parseReleaseAssets,
    pickAssetForPlatform,
    detectInstallMethod,
    detectInstalledCopies,
    summarizeRelease,
    buildLinuxUpdateScript,
    buildVisibleUpdatePlan,
} from '../electron/core/update-check.mjs';
import { detectInstallType, buildUpdateCommand } from '../electron/services/update-terminal.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(HERE, '..', rel), 'utf8');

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

const PPA_SOURCE = '/etc/apt/sources.list.d/bn-nasser-ubuntu-apps-noble.sources';
const noFiles = () => false;

test('duplicate installs: detection is per-copy, never from system-wide files alone', () => {
    /* Snap copy — env only, not the mount point. */
    assert.equal(detectInstallMethod({ platform: 'linux', env: { SNAP: '/snap/rukn/3' }, exists: noFiles }), 'snap');
    /* AppImage copy — $APPIMAGE wins even when the PPA source is
     * present on the machine (the exact case that misdetected before:
     * MOHAMED's AppImage copy ran on a machine with the PPA too). */
    assert.equal(detectInstallMethod({
        platform: 'linux', env: { APPIMAGE: '/home/mo/Rukn.AppImage' },
        exists: (p) => p === PPA_SOURCE, execPath: '/tmp/.mount_RuknXXXXXX/usr/bin/rukn',
    }), 'appimage');
    /* PPA copy — the running binary must BE the PPA .deb
     * (/opt/rukn/, debian/rules) AND the PPA source configured. */
    assert.equal(detectInstallMethod({
        platform: 'linux', env: {}, exists: (p) => p === PPA_SOURCE, execPath: '/opt/rukn/rukn',
    }), 'ppa');
    /* Same binary without the PPA source is a plain .deb. */
    assert.equal(detectInstallMethod({
        platform: 'linux', env: {}, exists: noFiles, execPath: '/opt/rukn/rukn',
    }), 'deb');
    /* electron-builder .deb binary (/opt/Rukn/, productName case) is
     * never 'ppa', even with the PPA source present. */
    assert.equal(detectInstallMethod({
        platform: 'linux', env: {}, exists: (p) => p === PPA_SOURCE, execPath: '/opt/Rukn/rukn',
    }), 'deb');
    /* Nothing known about this copy — 'unknown', never a guessed 'ppa'. */
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: (p) => p === PPA_SOURCE }), 'unknown');
    assert.equal(detectInstallMethod({ platform: 'linux', env: {}, exists: noFiles }), 'unknown');
});

test('duplicate installs: detectInstalledCopies lists every method present on the machine', () => {
    /* MOHAMED's machine: Snap + PPA .deb + AppImage, AppImage running. */
    const present = new Set(['/snap/rukn/current', '/opt/rukn/rukn', PPA_SOURCE]);
    const allThree = detectInstalledCopies({
        platform: 'linux',
        env: { APPIMAGE: '/home/mo/Rukn.AppImage' },
        exists: (p) => present.has(p),
        execPath: '/tmp/.mount_RuknXXXXXX/usr/bin/rukn',
        currentAppImage: '/home/mo/Rukn.AppImage',
    });
    assert.equal(allThree.current, 'appimage');
    assert.deepEqual(allThree.methods, ['appimage', 'ppa', 'snap']);
    /* A clean machine with only the PPA .deb. */
    const onlyPpa = detectInstalledCopies({
        platform: 'linux', env: {},
        exists: (p) => p === PPA_SOURCE || p === '/opt/rukn/rukn',
        execPath: '/opt/rukn/rukn',
    });
    assert.equal(onlyPpa.current, 'ppa');
    assert.deepEqual(onlyPpa.methods, ['ppa']);
    /* Nothing installed that can be probed. */
    const none = detectInstalledCopies({ platform: 'linux', env: {}, exists: noFiles });
    assert.equal(none.current, 'unknown');
    assert.deepEqual(none.methods, []);
});

test('duplicate installs: the updater picks the asset for THIS copy, never a parallel install', () => {
    const assets = parseReleaseAssets(V112);
    const appimage = pickAssetForPlatform(assets, { platform: 'linux', installMethod: 'appimage' });
    assert.equal(appimage.viaStore, false);
    assert.equal(appimage.asset.name, 'Rukn-1.1.12.AppImage');
    const deb = pickAssetForPlatform(assets, { platform: 'linux', installMethod: 'deb' });
    assert.equal(deb.viaStore, false);
    assert.equal(deb.asset.name, 'rukn_1.1.12_amd64.deb');
    for (const method of ['snap', 'flatpak', 'ppa']) {
        const picked = pickAssetForPlatform(assets, { platform: 'linux', installMethod: method });
        assert.equal(picked.asset, null, `${method} must never get a direct download`);
        assert.equal(picked.viaStore, true, `${method} updates through its store`);
    }
    const unknown = pickAssetForPlatform(assets, { platform: 'linux', installMethod: 'unknown' });
    assert.equal(unknown.asset.name, 'Rukn-1.1.12.AppImage', 'unknown copy gets the AppImage (runs without touching any system install)');
});

test('duplicate installs: AppImage update replaces the running file in place', () => {
    const download = { name: 'Rukn-1.1.12.AppImage', url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/Rukn-1.1.12.AppImage', kind: 'appimage' };
    const current = '/home/mo/Rukn.AppImage';
    const built = buildLinuxUpdateScript({ installMethod: 'appimage', download, currentAppImage: current });
    /* Downloads NEXT TO the running file as "<name>.new", then moves
     * it OVER the same path — the launcher entry keeps pointing at
     * the same file, so no second icon ever appears. */
    assert.match(built.script, /Rukn-1\.1\.12\.AppImage\.new/);
    assert.match(built.script, /chmod \+x \.\/Rukn-1\.1\.12\.AppImage\.new/);
    assert.match(built.script, /mv \.\/Rukn-1\.1\.12\.AppImage\.new '\/home\/mo\/Rukn\.AppImage'/);
    /* The old file is never left behind in Downloads, and user data
     * is never touched: no rm, no .config, no foreign app dir anywhere. */
    assert.doesNotMatch(built.script, /\bDownloads\b/);
    assert.doesNotMatch(built.script, /\brm\b/);
    assert.doesNotMatch(built.script, new RegExp(['alta', 'qwaa'].join('')));
    assert.doesNotMatch(built.script, /\.config/);
    assert.doesNotMatch(built.script, /sudo apt/);
    /* Without a known running path, the fallback says plainly to
     * delete the old AppImage after the new one runs. */
    const fallback = buildLinuxUpdateScript({ installMethod: 'appimage', download });
    assert.match(fallback.script, /Downloads/);
    assert.match(fallback.script, /احذف ملف AppImage القديم/);
});

test('duplicate installs: .deb update upgrades the same package in place, data untouched', () => {
    const download = { name: 'rukn_1.1.12_amd64.deb', url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/rukn_1.1.12_amd64.deb', kind: 'deb' };
    const built = buildLinuxUpdateScript({ installMethod: 'deb', download });
    /* `sudo apt install ./file` replaces the SAME package — no second
     * install, and apt never touches files under the user's home. */
    assert.match(built.script, /sudo apt install \.\/rukn_1\.1\.12_amd64\.deb/);
    assert.doesNotMatch(built.script, /\brm\b/);
    assert.doesNotMatch(built.script, new RegExp(['alta', 'qwaa'].join('')));
    assert.doesNotMatch(built.script, /\.config/);
    /* PPA and Snap scripts are also in-place store upgrades. */
    const ppa = buildLinuxUpdateScript({ installMethod: 'ppa' });
    assert.match(ppa.script, /sudo apt update && sudo apt install --only-upgrade rukn/);
    const snap = buildLinuxUpdateScript({ installMethod: 'snap' });
    assert.match(snap.script, /sudo snap refresh rukn/);
});

test('duplicate installs: buildUpdateCommand never runs apt for an AppImage/.deb copy', () => {
    const appimageDl = { name: 'Rukn-1.1.12.AppImage', url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/Rukn-1.1.12.AppImage', kind: 'appimage' };
    const appimage = buildUpdateCommand({ platform: 'linux', installType: 'appimage', download: appimageDl, currentAppImage: '/home/mo/Rukn.AppImage' });
    assert.equal(appimage.kind, 'direct');
    assert.match(appimage.command, /mv \.\/Rukn-1\.1\.12\.AppImage\.new/);
    const debDl = { name: 'rukn_1.1.12_amd64.deb', url: 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.12/rukn_1.1.12_amd64.deb', kind: 'deb' };
    const deb = buildUpdateCommand({ platform: 'linux', installType: 'deb', download: debDl });
    assert.equal(deb.kind, 'direct');
    assert.match(deb.command, /sudo apt install \.\/rukn_1\.1\.12_amd64\.deb/);
    assert.equal(buildUpdateCommand({ platform: 'linux', installType: 'ppa' }).kind, 'apt');
    assert.equal(buildUpdateCommand({ platform: 'linux', installType: 'snap' }).kind, 'snap');
    /* The terminal-side detection agrees with the check-side one. */
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: noFiles, execPath: '', currentAppImage: '' }), 'unknown');
    assert.equal(detectInstallType({ platform: 'linux', env: { APPIMAGE: '/home/mo/Rukn.AppImage' }, exists: (p) => p === PPA_SOURCE, execPath: '/tmp/.mount_RuknXXXXXX/usr/bin/rukn' }), 'appimage');
    assert.equal(detectInstallType({ platform: 'linux', env: {}, exists: (p) => p === PPA_SOURCE, execPath: '/opt/rukn/rukn' }), 'ppa');
});

test('duplicate installs: summarizeRelease + visible plan carry the AppImage in place', () => {
    const result = summarizeRelease(V112, { currentVersion: '1.1.11', platform: 'linux', installMethod: 'appimage' });
    assert.equal(result.updateAvailable, true);
    assert.equal(result.installMethod, 'appimage');
    assert.equal(result.download.name, 'Rukn-1.1.12.AppImage');
    const plan = buildVisibleUpdatePlan({
        platform: 'linux', installMethod: 'appimage', download: result.download,
        terminal: 'gnome-terminal', currentAppImage: '/home/mo/Rukn.AppImage',
    });
    assert.match(plan.script, /mv \.\/Rukn-1\.1\.12\.AppImage\.new/);
    assert.doesNotMatch(plan.script, /\bDownloads\b/);
});

test('duplicate installs: one shared app identity across all Linux targets', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.build.appId, 'org.rukn.Rukn');
    assert.equal(pkg.build.productName, 'Rukn');
    assert.equal(pkg.desktopName, 'rukn.desktop', 'all Linux targets share the one desktop file name');
    /* The one desktop entry every method installs (PPA .deb via
     * debian/rules, Snap/AppImage via electron-builder): same Name,
     * same StartupWMClass, same icon — GNOME groups them as one app
     * when only ONE of these files is present. */
    const desktop = read('resources/rukn.desktop');
    assert.match(desktop, /^Name=Rukn$/m);
    assert.match(desktop, /^StartupWMClass=rukn$/m);
    assert.match(desktop, /^Icon=rukn$/m);
    assert.match(desktop, /^Exec=rukn %U$/m);
    /* Windows: the NSIS installer upgrades in place and never wipes
     * user data on uninstall — the data lives outside the install. */
    assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false);
    /* Main process: one Windows taskbar / GNOME app id. */
    assert.match(read('electron/main.mjs'), /app\.setAppUserModelId\('org\.rukn\.Rukn'\)/);
    /* PPA .deb: package name 'rukn', installs under /opt/rukn/ with
     * the same desktop file — apt upgrades replace it in place. */
    const control = read('debian/control');
    assert.match(control, /^Package: rukn$/m);
    const rules = read('debian/rules');
    assert.match(rules, /debian\/rukn\/opt\/rukn/);
    assert.match(rules, /resources\/rukn\.desktop debian\/rukn\/usr\/share\/applications\/rukn\.desktop/);
    /* User data lives in ONE place per method (deb/AppImage share
     * ~/.config/rukn/data; Snap has its own ~/snap/rukn/… copy)
     * and no update script ever touches it — pinned here via the
     * paths module the app actually uses. */
    const paths = read('electron/core/paths.mjs');
    assert.match(paths, /App_Path = path\.join\(app\.getPath\('appData'\), 'rukn'\)/);
    assert.match(paths, /USER_DATA_DIR = path\.join\(App_Path, 'data'\)/);
});

