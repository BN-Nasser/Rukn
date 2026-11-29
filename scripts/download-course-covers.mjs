/* Rukn 1.1.11 — bundle course folder covers locally.
 *
 * Why: course folders rendered their cover from a remote URL
 * (i.ytimg.com / i1.sndcdn.com). In the packaged app those images
 * often never load, so the folder shows only a gold folder icon.
 * This script downloads every course's cover ONCE, at the highest
 * resolution available, into resources/courses-covers/ and records
 * the local file in courses.json as `coverFile`. The app then serves
 * covers from the bundle (altaqwaa://courses-covers/…) — offline,
 * on any machine, no remote loading.
 *
 * Usage: node scripts/download-course-covers.mjs
 * Re-runnable: existing valid files are skipped; delete a file to
 * re-download it. Exits non-zero if any cover could not be fetched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = path.join(ROOT, 'resources', 'data', 'courses.json');
const OUT_DIR = path.join(ROOT, 'resources', 'courses-covers');

const MIME_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

function isImage(buf) {
    if (buf.length < 12) return false;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return true; // WEBP
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true; // GIF
    return false;
}

/* Candidate cover URLs, best first. YouTube: the stored thumbnail is
 * one video's thumb — try maxres, then sd, then hq, then the stored
 * URL itself. SoundCloud artwork: try the original upload first
 * (often larger than t500x500), then the stored URL. */
function candidates(thumbnail) {
    const t = String(thumbnail || '').trim();
    if (!t) return [];
    const yt = t.match(/^https:\/\/i\.ytimg\.com\/vi\/([\w-]{6,})\/(\w+)\.jpg$/);
    if (yt) {
        const base = `https://i.ytimg.com/vi/${yt[1]}`;
        return [`${base}/maxresdefault.jpg`, `${base}/sddefault.jpg`, `${base}/hqdefault.jpg`, `${base}/mqdefault.jpg`, t];
    }
    const sc = t.match(/^(https:\/\/i1\.sndcdn\.com\/artworks-[\w-]+)-t500x500\.jpg$/);
    if (sc) return [`${sc[1]}-original.jpg`, t];
    return [t];
}

async function fetchImage(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36' } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2048 || !isImage(buf)) return null;
    const ext = MIME_EXT[(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()] || '.jpg';
    return { buf, ext };
}

const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
let ok = 0, skipped = 0, failed = [];
let totalBytes = 0;

for (const person of catalog.people || []) {
    const dir = path.join(OUT_DIR, person.id);
    fs.mkdirSync(dir, { recursive: true });
    for (const course of person.courses || []) {
        const existing = ['.jpg', '.png', '.webp'].map((e) => path.join(dir, course.id + e)).find((f) => fs.existsSync(f));
        if (existing) {
            const buf = fs.readFileSync(existing);
            if (buf.length >= 2048 && isImage(buf)) {
                course.coverFile = 'courses-covers/' + person.id + '/' + path.basename(existing);
                skipped++;
                totalBytes += buf.length;
                continue;
            }
            fs.rmSync(existing, { force: true });
        }
        let got = null;
        for (const url of candidates(course.thumbnail)) {
            try { got = await fetchImage(url); } catch (_) { got = null; }
            if (got) break;
        }
        if (!got) { failed.push(person.id + '/' + course.id + ' (' + (course.thumbnail || 'no thumbnail') + ')'); continue; }
        const file = path.join(dir, course.id + got.ext);
        fs.writeFileSync(file, got.buf);
        course.coverFile = 'courses-covers/' + person.id + '/' + course.id + got.ext;
        ok++;
        totalBytes += got.buf.length;
    }
}

fs.writeFileSync(CATALOG, JSON.stringify(catalog, null, 2) + '\n');
console.log(`covers: downloaded ${ok}, reused ${skipped}, failed ${failed.length}, total ${(totalBytes / 1024 / 1024).toFixed(1)} MB`);
if (failed.length) {
    console.log('FAILED:');
    for (const f of failed) console.log('  - ' + f);
    process.exit(1);
}
