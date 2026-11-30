/**
 * Rukn 1.1.13 — Windows NSIS installer + flatpak packaging.
 *
 * Pure-config tests only (no Electron, no DOM): they read the shipped
 * package.json, release workflow, flatpak manifest/metainfo/desktop
 * files and the icon, and assert the packaging contracts that 1.1.13
 * fixes. Run with:
 *   node --test test/packaging-1-1-13.test.mjs
 *
 * Flatpak app ID is org.rukn.Rukn (same as package.json appId).
 * Flathub listing was CANCELLED 2026-11-30 by MOHAMED (he does not
 * want to give Flathub the source) — no Flathub PR, no io.github ID.
 * The flatpak manifest is kept in-repo for the direct-download
 * .flatpak build path (electron-builder builds the release asset).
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

const FLATPAK_ID = 'org.rukn.Rukn';

const pkg = JSON.parse(read('package.json'));
const workflow = read('.github/workflows/release.yml');
const manifest = read(`flatpak/${FLATPAK_ID}.yml`);
const metainfo = read(`flatpak/${FLATPAK_ID}.metainfo.xml`);
const desktop = read(`flatpak/${FLATPAK_ID}.desktop`);
const generatedSources = JSON.parse(read('flatpak/generated-sources.json'));

/* ---------- package.json: identity ---------- */
test('1.1.13 packaging: version is 1.1.13 and identity is Rukn / org.rukn.Rukn', () => {
    assert.equal(pkg.version, '1.1.13');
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

/* ---------- ITEM 7: flatpak manifest (Flathub cancelled) ---------- */
test('1.1.13 flatpak: manifest identity is org.rukn.Rukn on the supported runtime', () => {
    assert.ok(new RegExp(`^app-id: ${FLATPAK_ID}$`, 'm').test(manifest));
    assert.ok(/^runtime: org\.freedesktop\.Platform$/m.test(manifest));
    assert.ok(/^runtime-version: '26\.08'$/m.test(manifest), '24.08 is EOL');
    assert.ok(/^base: org\.electronjs\.Electron2\.BaseApp$/m.test(manifest));
    assert.ok(/^base-version: '26\.08'$/m.test(manifest));
    assert.ok(/^command: rukn$/m.test(manifest));
    // Flathub cancelled — the ID is org.rukn.Rukn everywhere (same as
    // package.json appId): no io.github ID may appear in any real
    // reference (the header comment explains the cancellation).
    assert.ok(!manifest.includes('io.github.bn_nasser.Rukn'));
    assert.ok(manifest.includes('/app/share/applications/org.rukn.Rukn.desktop'));
    assert.ok(manifest.includes('/app/share/metainfo/org.rukn.Rukn.metainfo.xml'));
    assert.ok(manifest.includes('/apps/org.rukn.Rukn.png'));
});

test('1.1.13 flatpak: generated sources are listed as a bare filename (the only form flatpak-builder expands)', () => {
    const sourcesBlock = manifest.slice(manifest.indexOf('sources:'));
    assert.ok(/^\s+- generated-sources\.json\s*$/m.test(sourcesBlock), 'sources must contain the bare line `- generated-sources.json`');
    assert.ok(!/type: file\s*\n\s*path: generated-sources\.json/.test(manifest), '`type: file` + path would copy the JSON as one plain file and the npm cache would stay empty');
});

test('1.1.13 flatpak: Node comes from the SDK extension (neither SDK nor baseapp ships node)', () => {
    assert.ok(/^sdk-extensions:\s*\n\s+- org\.freedesktop\.Sdk\.Extension\.node24$/m.test(manifest), 'node24 SDK extension required');
    assert.ok(/append-path: \/usr\/lib\/sdk\/node24\/bin/.test(manifest), 'node24 bin dir must be on PATH at build time');
});

test('1.1.13 flatpak: offline npm cache env is set so `npm ci --offline` finds the generated cache', () => {
    assert.ok(/npm_config_cache: \/run\/build\/rukn\/flatpak-node\/npm-cache/.test(manifest));
    assert.ok(/XDG_CACHE_HOME: \/run\/build\/rukn\/flatpak-node\/cache/.test(manifest));
    assert.ok(/npm_config_offline: 'true'/.test(manifest));
    assert.ok(/npm_config_nodedir: \/usr\/lib\/sdk\/node24/.test(manifest));
});

test('1.1.13 flatpak: build packs the Electron app before copying it, offline', () => {
    const buildIdx = manifest.indexOf('build-commands:');
    const packIdx = manifest.indexOf('electron-builder --linux --dir', buildIdx);
    const copyIdx = manifest.indexOf('cp -a dist/linux', buildIdx);
    assert.ok(packIdx !== -1, 'manifest must run electron-builder --linux --dir (npm run build alone never creates dist/linux-unpacked)');
    assert.ok(packIdx < copyIdx, 'pack step must run before the copy of dist/linux-unpacked');
    assert.ok(manifest.includes('npm ci --offline'), 'offline npm install from generated sources');
    assert.ok(manifest.includes('. flatpak-node/electron-builder-arch-args.sh'), 'arch-args script (a generated source) must be sourced before packing');
    assert.ok(/\$ELECTRON_BUILDER_ARCH_ARGS/.test(manifest), 'pack step must pass the Flatpak arch through');
    // electron-builder would try to fetch AppImage tooling / verify the
    // Electron checksum online; the jq step forces the dir target and
    // disables the redundant in-build checksum check (flatpak already
    // verified the zip's SHA-256 when it fetched the source).
    assert.ok(manifest.includes('.build.linux.target="dir"'), 'linux target must be forced to "dir" at build time');
    assert.ok(manifest.includes('.build.electronDownload.isVerifyChecksum=false'), 'in-build checksum check must be disabled for the offline build');
    assert.ok(manifest.includes('/app/bin/patch-electron-desktop-filename /app/rukn/resources/app.asar'), 'desktop filename must be patched to the flatpak ID');
    assert.ok(manifest.includes('zypak-wrapper /app/rukn/rukn'), 'app must launch through the zypak wrapper');
    assert.ok(manifest.includes(`install -Dm644 flatpak/${FLATPAK_ID}.desktop /app/share/applications/${FLATPAK_ID}.desktop`));
    assert.ok(manifest.includes(`install -Dm644 flatpak/${FLATPAK_ID}.metainfo.xml /app/share/metainfo/${FLATPAK_ID}.metainfo.xml`));
    for (const size of ['128x128', '256x256', '512x512']) {
        assert.ok(manifest.includes(`install -Dm644 resources/icons/${size}.png /app/share/icons/hicolor/${size}/apps/${FLATPAK_ID}.png`), `${size} icon must be installed`);
        assert.ok(exists(`resources/icons/${size}.png`), `${size} icon file must exist`);
    }
});

test('1.1.13 flatpak: manifest flags the private-repo source blocker, does not hide it', () => {
    assert.ok(/PRIVATE/i.test(manifest), 'manifest must say the git source is private');
    assert.ok(/tag: v1\.1\.12/.test(manifest), 'manifest pins the last released tag until 1.1.13 exists');
    assert.ok(/x-checker-data:/.test(manifest), 'x-checker-data keeps the tag tracked for updates');
});

test('1.1.13 flatpak: generated node sources are present, hashed, and cover the whole lockfile', () => {
    assert.ok(Array.isArray(generatedSources), 'generated-sources.json must be a JSON array');
    assert.ok(generatedSources.length >= 600, `expected ~650+ sources, got ${generatedSources.length}`);
    for (const entry of generatedSources) {
        if (entry.type === 'archive' || entry.type === 'file') {
            // npm tarballs carry sha512 integrity hashes; other files sha256.
            const hash = entry.sha256 || entry.sha512 || '';
            assert.ok(/^[0-9a-f]{64}$/.test(hash) || /^[0-9a-f]{128}$/.test(hash), `source ${entry.url || entry.path} needs a sha256/sha512`);
            assert.ok(entry.url, 'downloadable sources need a url');
        }
    }
    assert.ok(
        generatedSources.some((e) => (e.url || '').includes('electronjs.org/headers/v43')),
        'generated sources must cover the Electron 43 headers the app builds against',
    );
    assert.ok(
        generatedSources.some((e) => e.type === 'script' && e['dest-filename'] === 'electron-builder-arch-args.sh'),
        'generated sources must include the electron-builder arch-args script the manifest sources',
    );
    assert.ok(
        generatedSources.some((e) => e.type === 'script' && e['dest-filename'] === 'setup_sdk_node_headers.sh'),
        'generated sources must include the SDK node-headers setup script',
    );
    // REGRESSION: the pre-1.1.13 file was missing pdfjs-dist (a direct
    // dependency) because it was generated from an older lockfile, and
    // the offline `npm ci` failed with ENOTCACHED. Every lockfile
    // package must be covered — regenerate the file whenever
    // package-lock.json changes.
    const lockfile = JSON.parse(read('package-lock.json'));
    const genUrls = new Set(generatedSources.map((e) => e.url).filter(Boolean));
    const genHashes = new Set(generatedSources.map((e) => e.sha512 || e.sha256).filter(Boolean));
    const missing = [];
    for (const [pkgPath, entry] of Object.entries(lockfile.packages || {})) {
        if (!entry.resolved || !entry.integrity) continue;
        const hex = Buffer.from(entry.integrity.split('-', 2)[1], 'base64').toString('hex');
        if (!genUrls.has(entry.resolved) && !genHashes.has(hex)) missing.push(pkgPath);
    }
    assert.deepEqual(missing, [], 'generated-sources.json is stale: these lockfile packages are not covered (regenerate it)');
});

/* ---------- flatpak: metainfo + desktop file ---------- */
test('1.1.13 flatpak: metainfo id, license and launchable match the flatpak ID', () => {
    assert.ok(new RegExp(`<id>${FLATPAK_ID}</id>`).test(metainfo));
    assert.ok(/<metadata_license>CC0-1\.0<\/metadata_license>/.test(metainfo));
    assert.ok(/<project_license>GPL-3\.0-only<\/project_license>/.test(metainfo));
    assert.ok(/<name>Rukn<\/name>/.test(metainfo));
    assert.ok(new RegExp(`<launchable type="desktop-id">${FLATPAK_ID}\\.desktop</launchable>`).test(metainfo));
    assert.ok(/<developer id="org\.rukn">/.test(metainfo));
    assert.ok(/<summary>Premium offline Quran desktop app<\/summary>/.test(metainfo));
    assert.ok(/<release version="1\.1\.12" date="2026-11-29">/.test(metainfo), 'latest release entry must exist');
    assert.ok(/<icon type="stock">/.test(metainfo), 'stock icon (installed hicolor icon)');
});

test('1.1.13 flatpak: metainfo screenshots and links are public (website), never the private repo', () => {
    // Check real URLs (element text), not the header comment, which
    // mentions the old private-repo URLs to explain why they were dropped.
    const urls = [...metainfo.matchAll(/>(https:[^<]+)</g)].map((m) => m[1]);
    assert.ok(urls.length >= 5, `expected several URLs in the metainfo, got ${urls.length}`);
    for (const url of urls) {
        assert.ok(!url.includes('github.com/BN-Nasser/Rukn'), `no link may point at the private repo: ${url}`);
        assert.ok(!url.includes('raw.githubusercontent.com'), `no link may point at the private repo: ${url}`);
    }
    assert.ok(/<url type="homepage">https:\/\/rukn-monasser\.vercel\.app\/<\/url>/.test(metainfo), 'homepage is the public website');
    const shots = [...metainfo.matchAll(/<image type="source" width="(\d+)" height="(\d+)">(https:[^<]+)<\/image>/g)];
    assert.ok(shots.length >= 5, `expected at least 5 screenshots, got ${shots.length}`);
    for (const [, w, h, url] of shots) {
        assert.ok(url.startsWith('https://rukn-monasser.vercel.app/assets/shots/'), `screenshot must be on the public website: ${url}`);
        assert.ok(Number(w) > 0 && Number(h) > 0, `screenshot needs real dimensions: ${url}`);
    }
    const captions = [...metainfo.matchAll(/<caption>([^<]+)<\/caption>/g)].map((m) => m[1]);
    assert.equal(captions.length, shots.length, 'every screenshot needs a caption');
    for (const c of captions) assert.ok(c.length > 10, 'caption must describe the screen');
});

test('1.1.13 flatpak: desktop file matches the metainfo and the manifest', () => {
    assert.ok(/^Name=Rukn$/m.test(desktop));
    assert.ok(/^Name\[ar\]=رُكن$/m.test(desktop));
    assert.ok(/^Exec=rukn %U$/m.test(desktop));
    assert.ok(new RegExp(`^Icon=${FLATPAK_ID}$`, 'm').test(desktop));
    assert.ok(new RegExp(`^StartupWMClass=${FLATPAK_ID}$`, 'm').test(desktop));
    assert.ok(/^Type=Application$/m.test(desktop));
    assert.ok(/^Categories=.*Education/m.test(desktop));
    assert.ok(manifest.includes(`flatpak/${FLATPAK_ID}.desktop /app/share/applications/${FLATPAK_ID}.desktop`));
});
