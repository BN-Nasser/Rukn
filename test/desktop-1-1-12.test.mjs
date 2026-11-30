/* Rukn 1.1.12 — Linux desktop icon + name (dock showed a generic grey
 * gear and the name "org.rukn.Rukn" instead of the gold Rukn icon + "Rukn").
 *
 * Root cause (verified in the VM, 2026-11-29): the packaged app opened TWO
 * top-level X windows. The main window had WM_CLASS "rukn / Rukn", but the
 * tray helper window had WM_CLASS "org.rukn.rukn / org.rukn.Rukn" — because
 * package.json set top-level desktopName to "org.rukn.Rukn", so Electron
 * used the appId as its desktop name / app_id. No installed .desktop file
 * matched that class, so GNOME showed a generic gear + the appId as the
 * name. The PPA desktop file (resources/rukn.desktop) also had no
 * StartupWMClass at all, and only a 256x256 icon was installed.
 *
 * Fix: top-level desktopName is "rukn.desktop" (Electron then uses "rukn"
 * as its app_id, so the tray window's WM_CLASS becomes "rukn / rukn"),
 * StartupWMClass=rukn in the PPA desktop file, and the gold icon is
 * installed at every hicolor size. Verified live: after the fix the tray
 * window reports WM_CLASS "rukn / rukn" under Xvfb. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));

const ICON_SIZES = [16, 32, 48, 64, 128, 256, 512];

/* PNG signature + IHDR dimensions (no image dep needed). */
function pngSize(rel) {
    const b = fs.readFileSync(path.join(SRC, rel));
    assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', rel + ' is not a PNG');
    assert.equal(b.toString('ascii', 12, 16), 'IHDR', rel + ' has no IHDR');
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

test('1.1.12 desktop: package.json desktopName is rukn.desktop (top level)', () => {
    assert.equal(pkg.desktopName, 'rukn.desktop');
    assert.equal(pkg.build.appId, 'org.rukn.Rukn');
    assert.equal(pkg.build.productName, 'Rukn');
    assert.ok(!('desktopName' in (pkg.build || {})), 'desktopName inside build{} is rejected by the electron-builder schema');
    assert.ok(!JSON.stringify(pkg).includes('"desktopName": "org.rukn.Rukn"'), 'no stale appId desktopName left');
    assert.equal(pkg.build.linux.syncDesktopName, true);
});

test('1.1.12 desktop: PPA desktop file matches the window class', () => {
    const d = read('resources/rukn.desktop');
    assert.match(d, /^Name=Rukn$/m);
    assert.match(d, /^Name\[ar\]=رُكن$/m);
    assert.match(d, /^Exec=rukn %U$/m);
    assert.match(d, /^Icon=rukn$/m);
    assert.match(d, /^StartupWMClass=rukn$/m, 'StartupWMClass must match the main window res_name and the tray window class');
    assert.match(d, /^Type=Application$/m);
    assert.doesNotMatch(d, /org\.rukn\.Rukn/);
});

test('1.1.12 desktop: gold icon exists at every hicolor size', () => {
    for (const s of ICON_SIZES) {
        const rel = `resources/icons/${s}x${s}.png`;
        assert.ok(fs.existsSync(path.join(SRC, rel)), rel + ' is missing');
        const { width, height } = pngSize(rel);
        assert.equal(width, s, rel + ' width');
        assert.equal(height, s, rel + ' height');
    }
});

test('1.1.12 desktop: debian/rules installs the desktop file and all icon sizes', () => {
    const rules = read('debian/rules');
    assert.match(rules, /resources\/rukn\.desktop debian\/rukn\/usr\/share\/applications\/rukn\.desktop/);
    // sizes are installed by a loop: "for s in 16 32 48 64 128 256 512"
    const loop = rules.match(/for s in ([\d ]+);/);
    assert.ok(loop, 'debian/rules must loop over the icon sizes');
    const installed = loop[1].trim().split(/\s+/).map(Number);
    assert.deepEqual(installed, ICON_SIZES, 'debian/rules must install every icon size');
    assert.match(rules, /hicolor\/\$\$\{s\}x\$\$\{s\}\/apps\/rukn\.png/);
});

test('1.1.12 desktop: flatpak desktop file uses the flatpak app-id for icon + class', () => {
    const d = read('flatpak/io.github.bn_nasser.Rukn.desktop');
    assert.match(d, /^Name=Rukn$/m);
    assert.match(d, /^Exec=rukn %U$/m);
    assert.match(d, /^Icon=io\.github\.bn_nasser\.Rukn$/m, 'flatpak Icon must match the installed icon file name');
    assert.match(d, /^StartupWMClass=io\.github\.bn_nasser\.Rukn$/m);
});

test('1.1.12 desktop: flatpak manifest installs desktop file, icons and metainfo', () => {
    const y = read('flatpak/io.github.bn_nasser.Rukn.yml');
    assert.match(y, /flatpak\/io\.github\.bn_nasser\.Rukn\.desktop \/app\/share\/applications\/io\.github\.bn_nasser\.Rukn\.desktop/);
    assert.match(y, /256x256\.png \/app\/share\/icons\/hicolor\/256x256\/apps\/io\.github\.bn_nasser\.Rukn\.png/);
    assert.match(y, /512x512\.png \/app\/share\/icons\/hicolor\/512x512\/apps\/io\.github\.bn_nasser\.Rukn\.png/);
    assert.match(y, /flatpak\/io\.github\.bn_nasser\.Rukn\.metainfo\.xml \/app\/share\/metainfo\/io\.github\.bn_nasser\.Rukn\.metainfo\.xml/);
    assert.ok(fs.existsSync(path.join(SRC, 'flatpak/io.github.bn_nasser.Rukn.metainfo.xml')), 'metainfo file must exist');
});

test('1.1.12 desktop: flatpak metainfo id + launchable match the app-id', () => {
    const m = read('flatpak/io.github.bn_nasser.Rukn.metainfo.xml');
    assert.match(m, /<id>io\.github\.bn_nasser\.Rukn<\/id>/);
    assert.match(m, /<launchable type="desktop-id">io\.github\.bn_nasser\.Rukn\.desktop<\/launchable>/);
    assert.match(m, /<name>Rukn<\/name>/);
    assert.match(m, /<release version="1\.1\.12"/);
});
