#!/usr/bin/env node
/* ============================================================================
 * Rukn — mobile sync-web (Capacitor) — v1.1.19
 * ----------------------------------------------------------------------------
 * Builds mobile/www/ from the desktop web build + the bundled datasets:
 *   dist/renderer/            → www/            (the Vite app)
 *   resources/data/*.json     → www/data/       (13 datasets, GZIPPED —
 *                                                the bridge reads .json.gz
 *                                                first, plain JSON is only a
 *                                                fallback for old builds)
 *   resources/library/*.json  → www/library/    (meta.json plain + 8 *.json.gz)
 *   resources/courses-covers/ → www/courses-covers/
 *   resources/courses-avatars/→ www/courses-avatars/
 *   resources/books-seed/     → www/books-seed/ (+ per-book index.json)
 *   node_modules/adhan UMD    → www/vendor/adhan.umd.min.js
 *   resources/audio/الأذان/   → www/audio/athan/ (8 adhan mp3s)
 *   resources/audio/أذكار/    → www/audio/adhkar/
 *   (001/002/AM/PM.mp3 are NOT copied — unreferenced, see the note below)
 *   mobile/src/{capacitor-bridge,mobile-shim}.js + mobile.css → www/
 * Then injects the adhan bundle + bridge + shim + mobile.css into
 * www/index.html BEFORE the app bundle.
 *
 * Env overrides (for local runs): RUKN_ROOT, DIST_DIR, RESOURCES_DIR,
 * LIBRARY_DIR, ADHAN_BUNDLE_PATH. Fails loudly when a required input is
 * missing — a half-built www/ must never reach Gradle.
 * ========================================================================== */
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createGzip } from 'node:zlib';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, '..');
const rootDir = process.env.RUKN_ROOT ? path.resolve(process.env.RUKN_ROOT) : path.resolve(mobileDir, '..');
const distDir = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(rootDir, 'dist', 'renderer');
const resourcesDir = process.env.RESOURCES_DIR ? path.resolve(process.env.RESOURCES_DIR) : path.join(rootDir, 'resources');
const libraryDir = process.env.LIBRARY_DIR ? path.resolve(process.env.LIBRARY_DIR) : path.join(resourcesDir, 'library');
const adhanBundlePath = process.env.ADHAN_BUNDLE_PATH
    ? path.resolve(process.env.ADHAN_BUNDLE_PATH)
    : path.join(rootDir, 'node_modules', 'adhan', 'lib', 'bundles', 'adhan.umd.min.js');
const wwwDir = path.join(mobileDir, 'www');

const DATA_FILES = [
    'quran.json', 'tafseerMouaser.json', 'tafseerJalalayn.json', 'seer.json', 'books.json', 'courses.json',
    'radio.json', 'azkar.json', 'hisnmuslim.json', 'daily-hadith.json', 'mp3quran.json', 'geo.json',
    'hadith.json', 'asma.json', 'hadith-nawawi.json',
    'tafseerBaghawi.json', 'tafseerIbnKathir.json', 'qcf-lines.json', 'mushaf-qcf.json',
];
/* Rukn 1.1.17 (tadabbur): single-file datasets under data/tadabbur/. */
const TADABBUR_SINGLES = [
    'tadabbur-asbab.json', 'tadabbur-surah-info.json', 'tadabbur-topics.json',
    'tadabbur-roots.json', 'tadabbur-translation-ur.json', 'tadabbur-warsh.json',
];
/* Rukn 1.1.17 (tadabbur): per-surah datasets — 114 files each. */
const LIBRARY_GZ = [
    'items_fatwa.json', 'items_khutbahs.json', 'items_history.json', 'items_quiz.json',
    'list_index_fatwa.json', 'list_index_khutbahs.json', 'list_index_history.json', 'list_index_quiz.json',
];
const ATHAN_ASCII = {
    'إسلام_صبحي.mp3': 'eslam-sobhi', 'سيد_النقشبندي.mp3': 'naqshabandi', 'عبد_الباسط.mp3': 'abdulbasit',
    'ماهر_المعيقلي.mp3': 'maher-muaiqly', 'نصر_الدين_طوبار.mp3': 'tobar',
};
/* Only the default + two small voices ship in the APK; the other five are
 * streamed from the release assets (see athanUrl in the bridge). */
const ADHAN_FILES = ['عبدالمجيد_السريحي.mp3', 'ناصر_القطامي.mp3', 'ياسر_الدوسري.mp3'];
/* NOTE: resources/audio/001.mp3, 002.mp3, AM.mp3, PM.mp3 (42 MB of
 * morning/evening adhkar recitations) are deliberately NOT copied: nothing
 * in the renderer or the main process references them (grep-verified
 * 2026-12-01), so bundling them would only bloat the APK. If a use is
 * ever found, re-add the copy here. */

async function mustExist(p, what) {
    try {
        await stat(p);
    } catch {
        throw new Error(`Missing required input (${what}): ${p}`);
    }
}
async function mustDir(p, what) {
    await mustExist(p, what);
    if (!(await stat(p)).isDirectory()) throw new Error(`Not a directory (${what}): ${p}`);
}
async function gzipFile(src, dest) {
    await pipeline(createReadStream(src), createGzip({ level: 9 }), createWriteStream(dest));
}
/* Gzip every *.json under srcDir into the mirrored destDir tree
 * (per-surah tadabbur datasets). Returns the file count. */
async function gzipDir(srcDir, destDir) {
    let count = 0;
    for (const entry of await readdir(srcDir, { withFileTypes: true })) {
        const src = path.join(srcDir, entry.name);
        const dest = path.join(destDir, entry.name);
        if (entry.isDirectory()) {
            await mkdir(dest, { recursive: true });
            count += await gzipDir(src, dest);
        } else if (entry.isFile() && entry.name.endsWith('.json')) {
            await gzipFile(src, dest + '.gz');
            count++;
        }
    }
    return count;
}
async function assertGzOnly(dir, keep = []) {
    // Guard: a plain *.json here (other than the listed keepers) means the
    // APK would ship hundreds of MB of uncompressed JSON. The 1.1.16 debug
    // APK shipped 229 MB of PLAIN library JSON even though sync-web built
    // .gz files — fail loudly instead of shipping that again.
    const files = (await readdir(dir)).sort();
    const bad = files.filter((f) => f.endsWith('.json') && !keep.includes(f));
    if (bad.length) {
        throw new Error(`plain JSON in ${dir} (must be .gz only): ${bad.join(', ')}`);
    }
    return files;
}
async function dirSize(dir) {
    let total = 0;
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) total += await dirSize(p);
        else total += (await stat(p)).size;
    }
    return total;
}
function mb(bytes) { return (bytes / 1024 / 1024).toFixed(1) + ' MB'; }

async function main() {
    console.log('Rukn mobile sync-web 1.1.19');
    console.log('  root:      ' + rootDir);
    console.log('  dist:      ' + distDir);
    console.log('  resources: ' + resourcesDir);
    console.log('  library:   ' + libraryDir);

    // --- required inputs (fail loudly) ---
    await mustDir(distDir, 'vite build output (run `npm run build` at the repo root first)');
    await mustExist(path.join(distDir, 'index.html'), 'dist/renderer/index.html');
    await mustDir(path.join(resourcesDir, 'data'), 'resources/data');
    await mustDir(libraryDir, 'library snapshot (fetch-library job artifact)');
    await mustExist(adhanBundlePath, 'adhan UMD bundle (run `npm ci` at the repo root first)');

    // --- 1. clean www/ and copy the web build ---
    await rm(wwwDir, { recursive: true, force: true });
    await mkdir(wwwDir, { recursive: true });
    await cp(distDir, wwwDir, { recursive: true });
    console.log('  www/ <- dist/renderer');

    // --- 2. datasets (gzipped — the bridge reads .json.gz first) ---
    const dataOut = path.join(wwwDir, 'data');
    await mkdir(dataOut, { recursive: true });
    for (const file of DATA_FILES) {
        const src = path.join(resourcesDir, 'data', file);
        await mustExist(src, 'dataset ' + file);
        await gzipFile(src, path.join(dataOut, file + '.gz'));
    }
    const cardsSrc = path.join(resourcesDir, 'data', 'albitaqat_quran', 'quran_cards.json');
    await mustExist(cardsSrc, 'dataset albitaqat_quran/quran_cards.json');
    await mkdir(path.join(dataOut, 'albitaqat_quran'), { recursive: true });
    await gzipFile(cardsSrc, path.join(dataOut, 'albitaqat_quran', 'quran_cards.json.gz'));
    console.log(`  www/data/ <- ${DATA_FILES.length} datasets + albitaqat_quran/ (all .json.gz)`);
    // --- 2b. tadabbur datasets (Rukn 1.1.17): 6 singles + 114 files
    // each in words/, tajweed/ and irab/ — all gzipped, .gz only.
    const tadabburOut = path.join(dataOut, 'tadabbur');
    await mkdir(tadabburOut, { recursive: true });
    for (const file of TADABBUR_SINGLES) {
        const src = path.join(resourcesDir, 'data', 'tadabbur', file);
        await mustExist(src, 'dataset tadabbur/' + file);
        await gzipFile(src, path.join(tadabburOut, file + '.gz'));
    }
    let tadabburCount = TADABBUR_SINGLES.length;
    for (const sub of ['words', 'tajweed', 'irab']) {
        const srcDir = path.join(resourcesDir, 'data', 'tadabbur', sub);
        await mustDir(srcDir, 'tadabbur dataset dir ' + sub);
        const outDir = path.join(tadabburOut, sub);
        await mkdir(outDir, { recursive: true });
        tadabburCount += await gzipDir(srcDir, outDir);
    }
    console.log(`  www/data/tadabbur/ <- ${tadabburCount} .json.gz (6 singles + 3×114 per-surah)`);

    // --- 3. library: NOT bundled. Gzipped packs go to mobile/release-assets/
    // (uploaded as release assets, downloaded in-app on first use). Only the
    // small meta.json ships inside the APK.
    const libOut = path.join(wwwDir, 'library');
    await mkdir(libOut, { recursive: true });
    const metaSrc = path.join(libraryDir, 'meta.json');
    await mustExist(metaSrc, 'library meta.json');
    await cp(metaSrc, path.join(libOut, 'meta.json'));
    const packOut = path.join(mobileDir, 'release-assets');
    await rm(packOut, { recursive: true, force: true });
    await mkdir(packOut, { recursive: true });
    for (const file of LIBRARY_GZ) {
        const src = path.join(libraryDir, file);
        await mustExist(src, 'library file ' + file);
        await gzipFile(src, path.join(packOut, 'lib-' + file + '.gz'));
    }
    for (const file of (await readdir(path.join(resourcesDir, 'audio', 'الأذان'))).filter((f) => f.endsWith('.mp3') && !ADHAN_FILES.includes(f))) {
        await cp(path.join(resourcesDir, 'audio', 'الأذان', file), path.join(packOut, 'athan-' + ATHAN_ASCII[file] + '.mp3'));
    }
    const meta = JSON.parse(await readFile(metaSrc, 'utf8'));
    console.log(`  www/library/meta.json only; ${LIBRARY_GZ.length} packs + extra adhan -> release-assets/ (totalItems=${meta.totalItems || '?'})`);
    await assertGzOnly(libOut, ['meta.json']);

    // --- 3b. surah header images (Madinah mushaf display, rukn://mushaf-headers/)
    await cp(path.join(resourcesDir, 'images', 'surah-headers'), path.join(wwwDir, 'images', 'surah-headers'), { recursive: true });

    // --- 4. course covers + avatars ---
    await cp(path.join(resourcesDir, 'courses-covers'), path.join(wwwDir, 'courses-covers'), { recursive: true });
    await cp(path.join(resourcesDir, 'courses-avatars'), path.join(wwwDir, 'courses-avatars'), { recursive: true });
    console.log('  www/courses-covers/ + www/courses-avatars/');

    // --- 5. books seed (+ per-book index.json for the bridge) ---
    const seedSrc = path.join(resourcesDir, 'books-seed');
    const seedOut = path.join(wwwDir, 'books-seed');
    await mustDir(seedSrc, 'resources/books-seed');
    await cp(seedSrc, seedOut, { recursive: true });
    for (const bookDir of await readdir(seedOut, { withFileTypes: true })) {
        if (!bookDir.isDirectory()) continue;
        const dir = path.join(seedOut, bookDir.name);
        const files = [];
        for (const f of await readdir(dir, { withFileTypes: true })) {
            if (!f.isFile() || f.name === 'index.json') continue;
            files.push({ name: f.name, bytes: (await stat(path.join(dir, f.name))).size });
        }
        await writeFile(path.join(dir, 'index.json'), JSON.stringify(files, null, 2));
    }
    console.log('  www/books-seed/ (+ index.json per book)');

    // --- 6. adhan UMD bundle ---
    const vendorOut = path.join(wwwDir, 'vendor');
    await mkdir(vendorOut, { recursive: true });
    await cp(adhanBundlePath, path.join(vendorOut, 'adhan.umd.min.js'));
    console.log('  www/vendor/adhan.umd.min.js');

    // --- 7. adhan mp3s + adhkar audio + tones ---
    const athanOut = path.join(wwwDir, 'audio', 'athan');
    await mkdir(athanOut, { recursive: true });
    for (const file of ADHAN_FILES) {
        const src = path.join(resourcesDir, 'audio', 'الأذان', file);
        await mustExist(src, 'adhan audio ' + file);
        await cp(src, path.join(athanOut, file));
    }
    await cp(path.join(resourcesDir, 'audio', 'أذكار'), path.join(wwwDir, 'audio', 'adhkar'), { recursive: true });
    console.log('  www/audio/athan/ (3 mp3s) + www/audio/adhkar/');

    // --- 8. bridge + shim + css ---
    await cp(path.join(mobileDir, 'src', 'capacitor-bridge.js'), path.join(wwwDir, 'mobile-bridge.js'));
    await cp(path.join(mobileDir, 'src', 'mobile-shim.js'), path.join(wwwDir, 'mobile-shim.js'));
    await cp(path.join(mobileDir, 'src', 'mobile.css'), path.join(wwwDir, 'mobile.css'));
    console.log('  www/mobile-bridge.js + www/mobile-shim.js + www/mobile.css');

    // --- 9. inject into index.html (before the app bundle) ---
    const indexPath = path.join(wwwDir, 'index.html');
    let html = await readFile(indexPath, 'utf8');
    const inject = [
        '<script src="./vendor/adhan.umd.min.js"></script>',
        '<script src="./mobile-bridge.js"></script>',
        '<script src="./mobile-shim.js"></script>',
        '<link rel="stylesheet" href="./mobile.css">',
    ].join('\n    ');
    if (html.includes('mobile-bridge.js')) {
        throw new Error('index.html already contains the mobile injection — refusing to inject twice');
    }
    const moduleScript = html.match(/<script[^>]*type=["']module["'][^>]*>/);
    if (!moduleScript) throw new Error('index.html has no <script type="module"> to inject before');
    html = html.replace(moduleScript[0], inject + '\n    ' + moduleScript[0]);
    await writeFile(indexPath, html);
    console.log('  index.html: injected adhan + bridge + shim + mobile.css');

    // --- 10. verify + report ---
    await mustExist(path.join(wwwDir, 'images', 'surah-headers', '1.png'), 'surah header 1.png');
    for (const file of DATA_FILES) await mustExist(path.join(dataOut, file + '.gz'), 'data gz output ' + file);
    await mustExist(path.join(dataOut, 'albitaqat_quran', 'quran_cards.json.gz'), 'data gz output quran_cards.json');
    /* Rukn 1.1.17 (tadabbur): the 6 singles + all 3×114 per-surah files. */
    for (const file of TADABBUR_SINGLES) await mustExist(path.join(dataOut, 'tadabbur', file + '.gz'), 'tadabbur gz output ' + file);
    for (const sub of ['words', 'tajweed', 'irab']) {
        const files = (await readdir(path.join(dataOut, 'tadabbur', sub))).filter((f) => f.endsWith('.json.gz'));
        if (files.length !== 114) throw new Error(`tadabbur/${sub}: expected 114 .json.gz, found ${files.length}`);
    }
    await assertGzOnly(path.join(dataOut, 'tadabbur'), []);
    await assertGzOnly(path.join(dataOut, 'tadabbur', 'words'), []);
    await assertGzOnly(path.join(dataOut, 'tadabbur', 'tajweed'), []);
    await assertGzOnly(path.join(dataOut, 'tadabbur', 'irab'), []);
    await assertGzOnly(dataOut, []);
    await assertGzOnly(path.join(dataOut, 'albitaqat_quran'), []);
    await mustExist(path.join(wwwDir, 'mobile-bridge.js'), 'mobile-bridge.js output');
    await mustExist(path.join(vendorOut, 'adhan.umd.min.js'), 'adhan bundle output');
    const total = await dirSize(wwwDir);
    console.log(`\nDone. www/ total: ${mb(total)}`);
    console.log('  release-assets: ' + mb(await dirSize(packOut)));
    console.log('  data gz:    ' + mb(await dirSize(dataOut)));
    console.log('  audio:      ' + mb(await dirSize(path.join(wwwDir, 'audio'))));
}

main().catch((e) => {
    console.error('sync-web FAILED: ' + (e && e.message ? e.message : e));
    process.exit(1);
});

