/**
 * Rukn 1.1.13 — Windows NSIS installer packaging.
 *
 * Pure-config tests only (no Electron, no DOM): they read the shipped
 * package.json, release workflow and the icon, and assert the packaging
 * contracts that 1.1.13 fixes. Run with:
 *   node --test test/packaging-1-1-13.test.mjs
 *
 * Flatpak is GONE (MOHAMED's order, 2026-11-30 ~13:10 EET): the .flatpak
 * release asset was deleted from v1.1.15 on both repos, and the flatpak
 * target + build job + flatpak/ manifest were removed from main. The
 * tests below pin that removal — no flatpak file, job, target or script
 * may come back. (Flathub listing was already cancelled the same day:
 * no Flathub PR, no io.github ID.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(SRC, rel));

const pkg = JSON.parse(read('package.json'));
const workflow = read('.github/workflows/release.yml');

/* ---------- package.json: identity ---------- */
test('1.1.13 packaging: version is 1.1.17 and identity is Rukn / org.rukn.Rukn', () => {
    assert.equal(pkg.version, '1.1.19');
    assert.equal(pkg.build.productName, 'Rukn');
    assert.equal(pkg.build.appId, 'org.rukn.Rukn');
    assert.equal(pkg.license, 'GPL-3.0');
});

/* ---------- ITEM 1: Windows NSIS installer ---------- */
test('1.1.13 windows: win targets declare nsis + portable + msi', () => {
    assert.deepEqual(pkg.build.win.target, ['nsis', 'portable', 'msi']);
    assert.equal(pkg.build.win.icon, './resources/icons/icon.ico');
});

test('1.1.13 windows: nsis installer is assisted, per-machine, with shortcuts and gold icon', () => {
    const nsis = pkg.build.nsis;
    assert.equal(nsis.oneClick, false, 'assisted installer (install wizard, not one-click)');
    assert.equal(nsis.perMachine, true, 'per-machine install');
    assert.equal(nsis.allowToChangeInstallationDirectory, true);
    assert.equal(nsis.installerIcon, './resources/icons/icon.ico');
    assert.equal(nsis.uninstallerIcon, './resources/icons/icon.ico');
    assert.equal(nsis.createDesktopShortcut, true, 'desktop shortcut');
    assert.equal(nsis.createStartMenuShortcut, true, 'Start Menu shortcut');
    assert.equal(nsis.shortcutName, 'رُكن');
    assert.equal(nsis.uninstallDisplayName, 'رُكن');
    // Uninstall must not wipe user data (khatmah progress, settings):
    // the app never deletes user content, the uninstaller must not either.
    assert.equal(nsis.deleteAppDataOnUninstall, false);
    assert.ok(exists('LICENSE'), 'nsis license file must exist');
    assert.ok(exists(nsis.installerIcon.replace(/^\.\//, '')), 'installer icon must exist');
});

test('1.1.13 windows: installer speaks Arabic first (ar + en fallback)', () => {
    const langs = pkg.build.nsis.installerLanguages;
    assert.ok(Array.isArray(langs), 'installerLanguages must be an array');
    assert.equal(langs[0], 'ar', 'Arabic is the first installer language');
    assert.ok(langs.includes('en_US'), 'English fallback present');
});

test('1.1.13 windows: icon.ico is a real multi-size Windows icon', () => {
    const ico = fs.readFileSync(path.join(SRC, 'resources/icons/icon.ico'));
    assert.equal(ico.readUInt16LE(0), 0, 'ICO reserved field');
    assert.equal(ico.readUInt16LE(2), 1, 'ICO type must be 1 (icon)');
    const count = ico.readUInt16LE(4);
    assert.ok(count >= 4, `icon.ico must hold several sizes, got ${count}`);
    // The icon must carry the large sizes the installer and shortcuts use.
    const sizes = new Set();
    for (let i = 0; i < count; i++) {
        const w = ico[6 + i * 16] || 256;
        const h = ico[7 + i * 16] || 256;
        sizes.add(`${w}x${h}`);
    }
    assert.ok(sizes.has('256x256'), `icon.ico needs 256x256, has ${[...sizes].join(', ')}`);
    assert.ok(sizes.has('48x48') || sizes.has('32x32'), 'icon.ico needs a small size too');
});

/* ---------- ITEM 1: release workflow builds the installer ---------- */
test('1.1.13 release workflow: win job builds ALL configured targets, not portable-only', () => {
    // The win job runs from `build-windows:` to the next job.
    const winBlock = workflow.slice(
        workflow.indexOf('build-windows:'),
        workflow.indexOf('build-and-publish-snap:'),
    );
    assert.ok(winBlock.length > 0, 'build-windows job must exist');
    assert.ok(
        /electron-builder --windows --publish never/.test(winBlock),
        'win job must run plain `electron-builder --windows` (all configured targets)',
    );
    assert.ok(
        !/electron-builder --windows portable/.test(winBlock),
        'win job must NOT be portable-only any more (that is why no installer shipped)',
    );
    assert.ok(/dist\/\*\.msi/.test(winBlock), 'upload glob must include the .msi');
    assert.ok(/dist\/\*\.exe/.test(winBlock), 'upload glob must include the .exe files (NSIS setup + portable)');
});

test('1.1.13 release workflow: win job still runs on windows-latest', () => {
    const winJob = workflow.slice(workflow.indexOf('build-windows:'));
    assert.ok(/runs-on: windows-latest/.test(winJob), 'NSIS/MSI need a real Windows runner (wine cannot build them on Linux)');
});

/* ---------- flatpak: removed 2026-11-30 (MOHAMED's order) ---------- */
test('1.1.15 flatpak: no flatpak files, job, target or script left anywhere', () => {
    assert.ok(!exists('flatpak'), 'flatpak/ directory must be gone');
    assert.ok(!exists('flatpak/org.rukn.Rukn.yml'), 'flatpak manifest must be gone');
    assert.ok(!exists('flatpak/org.rukn.Rukn.metainfo.xml'), 'flatpak metainfo must be gone');
    assert.ok(!exists('flatpak/org.rukn.Rukn.desktop'), 'flatpak desktop file must be gone');
    assert.ok(!exists('flatpak/generated-sources.json'), 'flatpak generated sources must be gone');
    assert.ok(!/build-flatpak/.test(workflow), 'release workflow must have no flatpak job');
    assert.ok(!/flatpak/.test(JSON.stringify(pkg.build.linux || {})), 'package.json linux targets must not include flatpak');
    assert.ok(!Object.keys(pkg.scripts || {}).some((k) => /flatpak/i.test(k)), 'package.json scripts must have no flatpak script');
    assert.ok(!/flatpak/i.test(read('.github/workflows/release.yml')), 'release workflow must not mention flatpak at all');
});
