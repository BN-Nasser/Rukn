/* Rukn 1.1.12 — premium pass: sidebar status removed, Adhkar/Prayer/Books
 * void fills, About open-source card removed, IP geolocation fallback,
 * yt-dlp android client + bv*+ba formats, Seer full texts, true fullscreen
 * everywhere, sidebar gap removed, Qibla/quiz full-width cards.
 *
 * Pure-function tests import the real modules; UI assertions are
 * source-grep checks (the established pattern in this repo). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));

test('1.1.17 version bumped', () => {
    assert.equal(pkg.version, '1.1.19');
});

/* --- Edit 1: sidebar status block removed --- */
test('1.1.12 sidebar: status block gone, sync UI only', () => {
    const sidebar = read('renderer/src/components/Sidebar.jsx');
    assert.ok(!sidebar.includes('عنصراً متاحاً'), 'items-count line must be gone');
    assert.ok(!sidebar.includes('sidebar-net'), 'net pill must be gone');
    assert.ok(!sidebar.includes('sidebar-footer'), 'footer block must be gone');
    const app = read('renderer/src/App.jsx');
    assert.ok(!app.includes('status={status}'), 'App must not pass status to Sidebar');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(!css.includes('.sidebar-net'), 'dead sidebar-net CSS must be gone');
    assert.ok(!css.includes('.sidebar-footer'), 'dead sidebar-footer CSS must be gone');
});

/* --- Edit 3: About open-source card removed, developer credit exact --- */
test('1.1.12 about: open-source card gone, credit is محمد ناصر (بالنصر)', () => {
    const about = read('renderer/src/pages/AboutPage.jsx');
    assert.ok(!about.includes('مفتوح المصدر'), 'no open-source wording left');
    assert.ok(!about.includes('GPL-3.0'), 'no GPL badge/line left');
    assert.ok(!about.includes('GitHub'), 'no GitHub wording left');
    assert.ok(!about.includes('فتح المستودع'), 'no repo button left');
    /* Rukn 1.1.18 (MOHAMED's order): the developer credit is ALWAYS in
     * English — never translated, never changing with the UI language. */
    assert.ok(about.includes('Developer: Mohamed Nasser (BN Nasser)'), 'exact developer credit, in English');
    assert.ok(!about.includes('المطوّر: محمد ناصر'), 'no Arabic developer credit left');
    assert.ok(!about.includes('بن ناصر'), 'never "بن ناصر" for the developer name');
});

/* --- Edit 2: Adhkar daily section --- */
test('1.1.12 adhkar: daily dhikr + today progress fill the page', () => {
    const page = read('renderer/src/pages/AdhkarPage.jsx');
    assert.ok(page.includes('ذكر اليوم'), 'dhikr-of-the-day card');
    assert.ok(page.includes('تقدّمك اليوم'), 'today progress card');
    assert.ok(page.includes('adhkar-daily-grid'), 'daily grid rendered');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.adhkar-daily-grid'), 'daily grid styles');
    assert.ok(css.includes('.adhkar-daily-card'), 'daily card styles');
});

/* --- Edit 4: Prayer IP fallback --- */
test('1.1.12 prayer: three IP providers in order', async () => {
    const { IP_GEO_PROVIDERS, isValidGeoResult, detectLocationByIp } = await import('../renderer/src/lib/location.js');
    assert.deepEqual(IP_GEO_PROVIDERS.map((p) => p.name), ['ip-api', 'ipapi', 'ipwho']);
    assert.equal(isValidGeoResult(null), false);
    assert.equal(isValidGeoResult({ lat: 30.05, lon: 31.25 }), true);
    assert.equal(isValidGeoResult({ lat: 999, lon: 31 }), false);
    assert.equal(isValidGeoResult({ lat: 30, lon: 181 }), false);
    // Stub fetch: ip-api fails, ipapi fails, ipwho succeeds -> fallback chain.
    const stub = async (url) => {
        if (url.includes('ip-api.com')) return { ok: false, status: 403, json: async () => ({}) };
        if (url.includes('ipapi.co')) return { ok: true, json: async () => ({ error: true, reason: 'RateLimited' }) };
        return { ok: true, json: async () => ({ success: true, latitude: 30.05, longitude: 31.25, city: 'القاهرة', country: 'مصر', country_code: 'EG', timezone: { id: 'Africa/Cairo' } }) };
    };
    const loc = await detectLocationByIp(stub);
    assert.equal(loc.provider, 'ipwho');
    assert.equal(loc.city, 'القاهرة');
    assert.equal(loc.lat, 30.05);
    assert.equal(loc.timezone, 'Africa/Cairo');
    // All providers fail -> null, never throws.
    const dead = async () => { throw new Error('offline'); };
    assert.equal(await detectLocationByIp(dead), null);
});

test('1.1.12 prayer: setup is a full-width hero, no narrow card', () => {
    const page = read('renderer/src/pages/PrayerPage.jsx');
    assert.ok(!page.includes('maxWidth: 460'), 'narrow centered setup card gone');
    assert.ok(page.includes('prayer-setup-hero'), 'full-width setup hero');
    assert.ok(page.includes('prayer-setup-grid'), 'three method cards side by side');
    assert.ok(page.includes('detectIp'), 'IP fallback wired into the page');
    assert.ok(page.includes("gpsState === 'ip'"), 'IP detecting status state');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.prayer-setup-hero'), 'setup hero styles');
});

/* --- Edit 5: Courses yt-dlp --- */
test('1.1.12 courses: bv*+ba formats carry audio at every quality', () => {
    // The service imports electron (paths), so plain node can only assert
    // on source — the real values were verified live under Electron in
    // the VM (2026-11-29): videoFormat('720') returned
    // 'bv*[height<=720]+ba/b[height<=720]/b' and extractorArgs('youtube')
    // returned ['--extractor-args', 'youtube:player_client=android'].
    const svc = read('electron/services/courses.service.mjs');
    assert.ok(svc.includes("return 'bv*[height<=360]+ba/b[height<=360]/b'"), '360p format carries audio');
    assert.ok(svc.includes("return 'bv*[height<=480]+ba/b[height<=480]/b'"), '480p format carries audio');
    assert.ok(svc.includes("return 'bv*[height<=720]+ba/b[height<=720]/b'"), '720p format carries audio');
    assert.ok(svc.includes("return 'bv*[height<=1080]+ba/b[height<=1080]/b'"), '1080p format carries audio');
    assert.ok(svc.includes("return 'bestaudio/best'"), 'audio-only format');
    assert.ok(svc.includes('youtube:player_client=android'), 'android player client for YouTube');
    assert.ok(svc.includes('export function extractorArgs'), 'extractorArgs exported');
    assert.ok(svc.includes('export function videoFormat'), 'videoFormat exported');
});

test('1.1.12 courses: resolve retries once, service caches binary check', () => {
    const src = read('electron/services/courses.service.mjs');
    assert.ok(src.includes('player_client=android'), 'android client in service');
    assert.ok(src.includes('--no-playlist'), 'no-playlist flag');
    assert.ok(src.includes('ytDlpReadyCache'), 'in-memory ready cache');
    assert.ok(src.includes('export function isYtDlpCached'), 'sync cached check exported');
    assert.ok(src.includes('existsSync(ytDlpBinaryPath())'), 'cached check is a disk check');
});

test('1.1.12 courses: player shows first-run text only when yt-dlp is new', () => {
    const player = read('renderer/src/components/CoursePlayer.jsx');
    assert.ok(player.includes('ytdlpStatus'), 'player asks the cached-status IPC');
    assert.ok(player.includes('مرة واحدة فقط، ثم يُحفظ على جهازك'), 'honest first-run wording');
    assert.ok(!player.includes('أول تشغيل قد يستغرق بضع ثوانٍ'), 'old misleading loading text gone');
    assert.ok(player.includes('بعد كل المحاولات'), 'error text says all attempts were made');
    const ipc = read('electron/ipc/app.ipc.mjs');
    assert.ok(ipc.includes('courses:ytdlp-status'), 'IPC channel registered');
    const preload = read('electron/preload.cjs');
    assert.ok(preload.includes('ytdlp-status'), 'preload exposes the channel');
});

/* --- Edit 7: Books link icon replaces the buy button --- */
test('1.1.12 books: no buy button, link icon opens the same URL', () => {
    const page = read('renderer/src/pages/BooksPage.jsx');
    assert.ok(!page.includes('اشترِ الكتاب'), 'buy button gone everywhere');
    assert.ok(page.includes('book-card-link'), 'link icon button class');
    assert.ok(page.includes('فتح صفحة الكتاب في المتجر'), 'link icon tooltip');
    assert.ok(page.includes('onBuy(b)'), 'same store URL handler reused');
    assert.ok(page.includes('books-footer'), 'footer stats fill the void');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.book-card-link'), 'link icon styles');
    assert.ok(css.includes('.books-footer'), 'footer styles');
    // The link icon lives only in the metadata-only branch: downloaded books
    // never show it (catalog rule: no book has both files and a buyUrl).
    // books.json is nested: folders -> authors/subfolders -> books.
    const booksDoc = JSON.parse(read('resources/data/books.json'));
    const walk = (node) => {
        let out = node.books || [];
        for (const k of ['authors', 'subfolders', 'folders']) {
            if (node[k]) for (const c of node[k]) out = out.concat(walk(c));
        }
        return out;
    };
    const books = booksDoc.folders.flatMap((f) => walk(f));
    assert.equal(books.length, 222);
    assert.equal(books.filter((b) => b.files && b.files.length).length, 15);
    assert.equal(books.filter((b) => b.buyUrl).length, 207);
    assert.ok(books.every((b) => !(b.files && b.files.length && b.buyUrl)), 'no book has both files and buyUrl');
});

/* --- Edit 8: Seer full texts + reader layout --- */
test('1.1.12 seer: full verbatim texts for all 25 people', () => {
    const seer = JSON.parse(read('resources/data/seer.json'));
    const people = seer.people;
    assert.equal(people.length, 25);
    const sections = people.flatMap((p) => p.sections);
    assert.ok(sections.length >= 800, `expected 800+ sections, got ${sections.length}`);
    const chars = sections.reduce((n, s) => n + (s.text || '').length, 0);
    assert.ok(chars > 1_500_000, `expected 1.5M+ chars, got ${chars}`);
    assert.ok(sections.every((s) => s.text && s.text.trim().length > 0), 'no empty sections');
    assert.ok(sections.every((s) => s.verbatim === true), 'every section marked verbatim');
    assert.ok(sections.every((s) => s.citation && s.citation.book && s.citation.page != null), 'exact citation (book + page) on every section');
    assert.ok(people.every((p) => typeof p.source === 'string' && p.source.trim() && p.sourceUrl), 'attribution kept per person');
    assert.ok(read('resources/data/seer.json').includes('نصوص كاملة حرفية'), 'description says full texts');
});

test('1.1.12 seer: reader is wide, fullscreen is a true focus mode', () => {
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.seer-detail {') || css.includes('.seer-detail{'), 'seer detail rules exist');
    assert.ok(!/\.seer-detail\s*\{[^}]*max-width:\s*860px/.test(css), 'narrow 860px reader gone');
    assert.ok(css.includes('.reader-fullscreen-page .seer-detail'), 'fullscreen reader width rule');
    const seerPage = read('renderer/src/pages/SeerPage.jsx');
    assert.ok(seerPage.includes('useReaderFullscreen'), 'Seer uses the shared fullscreen hook');
    const app = read('renderer/src/App.jsx');
    assert.ok(app.includes('reader-fullscreen'), 'App hides chrome in fullscreen');
    assert.ok(app.includes('subscribeFullscreenSync'), 'App syncs OS-level fullscreen changes');
});

/* --- Edit 9: fullscreen button everywhere --- */
test('1.1.12 fullscreen: shared button exists and is used in every reader', () => {
    const btn = read('renderer/src/components/FullscreenButton.jsx');
    assert.ok(btn.includes('Maximize'), 'expand icon');
    assert.ok(btn.includes('Minimize'), 'collapse icon');
    assert.ok(btn.includes('useReaderFullscreen'), 'uses the shared hook');
    const lib = read('renderer/src/lib/fullscreen.js');
    assert.ok(lib.includes('subscribeFullscreenSync'), 'OS sync helper exists');
    assert.ok(!lib.includes('if (on)'), 'enter must not gate on the async isFullScreen return');
    for (const [file, note] of [
        ['renderer/src/pages/AdhkarPage.jsx', 'adhkar reader (also the hisn reader — unified tab)'],
        // SeerPage uses the shared hook directly (gold text button + exit
        // bar) — its FullscreenButton lives in SeerReader's toolbar.
        ['renderer/src/components/SeerReader.jsx', 'seer toolbar'],
        ['renderer/src/components/PdfReader.jsx', 'books/library reader'],
        ['renderer/src/pages/TafseerPage.jsx', 'tafseer'],
        ['renderer/src/pages/ArticlePage.jsx', 'library article'],
    ]) {
        const src = read(file);
        assert.ok(src.includes('FullscreenButton'), `${note} (${file}) has the fullscreen button`);
    }
    /* Rukn 1.1.16: HisnPage.jsx is a thin wrapper into the unified
     * Adhkar tab — its fullscreen button is the shared reader's
     * FullscreenButton in AdhkarPage (first entry above). */
    const hisn = read('renderer/src/pages/HisnPage.jsx');
    assert.ok(hisn.includes('AdhkarPage'), 'HisnPage wraps the unified tab');
    assert.ok(hisn.includes('initialSection'), 'HisnPage routes into the hisn section');
});

/* --- Edit 10: sidebar gap + general voids --- */
test('1.1.12 layout: content flush to the sidebar, pages full-width', () => {
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('padding-inline-start: 12px'), 'content starts at the sidebar');
    assert.ok(/\.page\s*\{[^}]*max-width:\s*none/.test(css), '.page is full-width');
    const qibla = read('renderer/src/pages/QiblaPage.jsx');
    assert.ok(!qibla.includes('maxWidth: 560'), 'Qibla card is full-width');
    const quiz = read('renderer/src/pages/QuestionsPage.jsx');
    assert.ok(!quiz.includes('maxWidth: 460'), 'quiz result card is full-width');
});

/* --- Edit 6: general pass — no narrow centered setup cards left --- */
test('1.1.12 general: no leftover narrow centered page cards', () => {
    const prayer = read('renderer/src/pages/PrayerPage.jsx');
    assert.ok(!prayer.includes('maxWidth: 460'), 'prayer setup is full-width');
});
