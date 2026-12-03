/* Rukn 1.1.10 — Courses tab + NO-DELETE RULE (hide) + SVG sweep.
 * Verifies: the courses catalog (3 people, 99 courses, 2126 episodes —
 * Ayman 5/48, Makany 42/1198 incl. the full 36-playlist list MOHAMED
 * sent, Amjad 52/890), every episode has id+title+source, every course
 * folder carries its source playlist/series cover at the best available
 * resolution, avatars are premium high-res (short side >= 1024px),
 * playlist URL parsing, player URL builders, hide/unhide key helpers,
 * the Books hide UI (no delete button anywhere in Books/Courses), the
 * SVG sweep (no text ✓/✗ icons left), and wiring (routes, sidebar,
 * protocol hosts, extraResources, version 1.1.10). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    normalizeCatalog,
    validateCoursesCatalog,
    personById,
    courseById,
    sortedEpisodes,
    personCourseCount,
    personEpisodeCount,
    searchCourses,
    mergeUserCourses,
    parsePlaylistUrl,
    youtubeEmbedUrl,
    soundcloudEmbedUrl,
    telegramEmbedUrl,
    openOriginalUrl,
    openOriginalLabel,
    personAvatarUrl,
} from '../renderer/src/lib/courses.js';
import {
    bookKey,
    bookFolderKey,
    personKey,
    courseKey,
    episodeKey,
    isBookHidden,
    isPersonHidden,
    isCourseHidden,
    isEpisodeHidden,
    visibleBooks,
} from '../renderer/src/lib/hidden.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const RAW = JSON.parse(readSrc('resources/data/courses.json'));
const CATALOG = normalizeCatalog(RAW);

/* Minimal JPEG dimension reader (SOF0/SOF2) — no deps. */
function jpegSize(buf) {
    let i = 2;
    while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc2) {
            const h = buf.readUInt16BE(i + 5);
            const w = buf.readUInt16BE(i + 7);
            return { width: w, height: h };
        }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        const len = buf.readUInt16BE(i + 2);
        i += 2 + len;
    }
    throw new Error('no SOF marker');
}

test('catalog: 3 people, 99 courses, 2126 episodes', () => {
    const errors = validateCoursesCatalog(CATALOG);
    assert.deepEqual(errors, [], 'catalog must validate clean: ' + errors.slice(0, 5).join('; '));
    assert.equal(CATALOG.people.length, 3);
    const counts = {};
    for (const p of CATALOG.people) {
        counts[p.id] = { courses: personCourseCount(p), episodes: personEpisodeCount(p) };
    }
    assert.deepEqual(counts['ayman-abdel-rahim'], { courses: 5, episodes: 48 });
    assert.deepEqual(counts['abdulrahman-zakir-al-hashimi'], { courses: 42, episodes: 1188 });
    assert.deepEqual(counts['amjad-samir'], { courses: 52, episodes: 890 });
    const totalCourses = CATALOG.people.reduce((n, p) => n + personCourseCount(p), 0);
    const totalEpisodes = CATALOG.people.reduce((n, p) => n + personEpisodeCount(p), 0);
    assert.equal(totalCourses, 99);
    assert.equal(totalEpisodes, 2126);
});

test('catalog: every episode has videoId + title + source + thumbnail; order is first-to-last', () => {
    for (const p of CATALOG.people) {
        for (const c of p.courses) {
            assert.ok(c.episodes.length > 0, `course ${c.id} has no episodes`);
            const seen = new Set();
            const sorted = sortedEpisodes(c);
            sorted.forEach((e, i) => {
                assert.ok(e.videoId, `episode without videoId in ${c.id}`);
                assert.ok(e.title, `episode ${e.videoId} without title`);
                assert.ok(['youtube', 'soundcloud', 'telegram'].includes(e.source), `bad source ${e.source} in ${c.id}`);
                assert.ok(e.thumbnail, `episode ${e.videoId} without thumbnail`);
                assert.ok(!seen.has(e.videoId), `duplicate episode ${e.videoId} in ${c.id}`);
                seen.add(e.videoId);
                assert.equal(e.order, i + 1, `episode order must be 1..n in ${c.id}`);
            });
        }
    }
});

test('catalog: Makany has all 36 playlists MOHAMED sent + the 6 older verified ones', () => {
    const md = fs.readFileSync(path.join(SRC, 'ABDULRAHMAN-PLAYLISTS.md'), 'utf8');
    const ids = [...md.matchAll(/—\s+(PL[A-Za-z0-9_-]+)/g)].map((m) => m[1]);
    assert.equal(ids.length, 36, 'the list file must hold 36 playlists');
    const makany = personById(CATALOG, 'abdulrahman-zakir-al-hashimi');
    const have = new Set(makany.courses.map((c) => c.playlistId));
    for (const id of ids) assert.ok(have.has(id), `missing Makany playlist ${id}`);
    // The 6 older verified Makany courses not in the 36-list are kept.
    for (const id of ['PLvGpI5t1gJ8QJzbA7fP4Iq6XtumVZ2sY6', 'PLvGpI5t1gJ8SkEJaQTRbfNTdvBXws1emO', 'PLvGpI5t1gJ8TaNCghtSeC4mHsGOrIpl0v', 'PLvGpI5t1gJ8QBXD00hjpdYbH8ozN0ntE2', 'PLvGpI5t1gJ8S3AOXb6YLqWdBQT8ME5_vG', 'PLvGpI5t1gJ8SiNCo-0FDS_yCffny1RDZc']) {
        assert.ok(have.has(id), `older Makany course ${id} must be kept`);
    }
    // #31 (Adam Al-Suqur explaining Abdulrahman's booklet) is a Makany
    // playlist — its 5 videos are by Adam, the playlist is Makany's.
    const kurrasa = makany.courses.find((c) => c.playlistId === 'PLvGpI5t1gJ8TZOa8t3YVRACTSEOPLahUo');
    assert.ok(kurrasa, 'شرح كراسة قراءة النفس must be in the catalog');
    assert.equal(kurrasa.episodes.length, 5);
    assert.equal(kurrasa.title, 'شرح كراسة قراءة النفس | آدم الصقور');
});

test('catalog: Ayman has exactly his 5 verified playlists', () => {
    const ayman = personById(CATALOG, 'ayman-abdel-rahim');
    const have = new Set(ayman.courses.map((c) => c.playlistId));
    for (const id of ['PLnFJTGgdQYTOWcUXdFLzpsgy6_rlXkwrh', 'PL9saDKf7tQ7u280crdGI8ZsWu782ZVsDU', 'PL9saDKf7tQ7uPlqhlafX3tRbnr4oKrvQG', 'PLdj3Xlyk7FeMNVE6T-57HHdFict_zCTC0', 'PL9saDKf7tQ7usEdh1iKGgx69tgI5Vnfbp']) {
        assert.ok(have.has(id), `missing Ayman playlist ${id}`);
    }
});

test('covers: every course folder shows its source playlist/series cover', () => {
    for (const p of CATALOG.people) {
        for (const c of p.courses) {
            assert.ok(c.thumbnail, `course ${c.id} has no cover`);
            if (c.source === 'youtube' || p.id !== 'amjad-samir') {
                // YouTube playlist cover = first video's thumb at the best
                // resolution that exists (maxres > sd > hq).
                assert.match(c.thumbnail, /i\.ytimg\.com\/vi\/[A-Za-z0-9_-]{11}\/(maxresdefault|sddefault|hqdefault)\.jpg/, `course ${c.id} cover is not a playlist cover: ${c.thumbnail}`);
            } else {
                // Amjad series cover: SoundCloud artwork (original size when
                // available) or the series' own YouTube thumb.
                assert.ok(c.thumbnail.includes('sndcdn.com') || c.thumbnail.includes('ytimg.com'), `course ${c.id} cover is not a series cover: ${c.thumbnail}`);
            }
        }
    }
});

test('avatars: all three people have premium high-res photos (short side >= 1024px)', () => {
    const expected = {
        'ayman-abdel-rahim': 'ayman.jpg',
        'abdulrahman-zakir-al-hashimi': 'abdulrahman.jpg',
        'amjad-samir': 'amjad.jpg',
    };
    for (const p of CATALOG.people) {
        const file = expected[p.id];
        assert.ok(file, `unexpected person ${p.id}`);
        assert.equal(p.avatar, 'courses-avatars/' + file);
        const full = path.join(SRC, 'resources', 'courses-avatars', file);
        assert.ok(fs.existsSync(full), `avatar file missing: ${file}`);
        const size = jpegSize(fs.readFileSync(full));
        assert.ok(Math.min(size.width, size.height) >= 1024, `${file} is only ${size.width}x${size.height} — short side must be >= 1024px`);
        assert.ok(fs.statSync(full).size > 20000, `${file} suspiciously small`);
        // The renderer resolves the bundled avatar through altaqwaa://courses.
        assert.equal(personAvatarUrl(p), 'altaqwaa://courses/' + file);
    }
});

test('playlist URL parsing: valid ids, invalid links rejected', () => {
    assert.equal(parsePlaylistUrl('https://www.youtube.com/playlist?list=PLnFJTGgdQYTOWcUXdFLzpsgy6_rlXkwrh'), 'PLnFJTGgdQYTOWcUXdFLzpsgy6_rlXkwrh');
    assert.equal(parsePlaylistUrl('https://www.youtube.com/watch?v=abc123&list=PL9saDKf7tQ7u280crdGI8ZsWu782ZVsDU'), 'PL9saDKf7tQ7u280crdGI8ZsWu782ZVsDU');
    assert.equal(parsePlaylistUrl('PLvGpI5t1gJ8QJzbA7fP4Iq6XtumVZ2sY6'), 'PLvGpI5t1gJ8QJzbA7fP4Iq6XtumVZ2sY6');
    assert.equal(parsePlaylistUrl('https://www.youtube.com/watch?v=qbWH68mVBVc'), null);
    assert.equal(parsePlaylistUrl('https://www.youtube.com/'), null);
    assert.equal(parsePlaylistUrl(''), null);
    assert.equal(parsePlaylistUrl(null), null);
});

test('player URLs: embed + open-original per source', () => {
    const yt = { videoId: 'qbWH68mVBVc', source: 'youtube' };
    assert.equal(youtubeEmbedUrl('qbWH68mVBVc'), 'https://www.youtube-nocookie.com/embed/qbWH68mVBVc?rel=0&modestbranding=1');
    assert.equal(openOriginalUrl(yt), 'https://www.youtube.com/watch?v=qbWH68mVBVc');
    assert.equal(openOriginalLabel(yt), 'فتح في يوتيوب');
    const sc = { videoId: '1577952146', source: 'soundcloud' };
    assert.ok(soundcloudEmbedUrl('1577952146').startsWith('https://w.soundcloud.com/player/?url='), 'soundcloud widget embed');
    assert.ok(soundcloudEmbedUrl('1577952146').includes(encodeURIComponent('https://api.soundcloud.com/tracks/1577952146')));
    assert.equal(openOriginalUrl(sc), 'https://soundcloud.com/tracks/1577952146');
    assert.equal(openOriginalLabel(sc), 'فتح في ساوند كلاود');
    const tg = { videoId: 'amgadsamir/8330', source: 'telegram' };
    assert.equal(telegramEmbedUrl('amgadsamir/8330'), 'https://t.me/amgadsamir/8330?embed=1');
    assert.equal(openOriginalUrl(tg), 'https://t.me/amgadsamir/8330');
    assert.equal(openOriginalLabel(tg), 'فتح في تيليجرام');
});

test('hide/unhide keys: books + courses, pure helpers', () => {
    assert.equal(bookKey({ id: 'arbaeen-nawawi' }), 'book:arbaeen-nawawi');
    assert.equal(bookKey({ _custom: true, _customId: 'abc' }), 'custom:abc');
    assert.equal(bookFolderKey({ id: 'f1' }), 'f1');
    assert.equal(personKey('ayman-abdel-rahim'), 'person:ayman-abdel-rahim');
    assert.equal(courseKey('ayman-abdel-rahim', 'bayt-muslim'), 'course:ayman-abdel-rahim:bayt-muslim');
    assert.equal(episodeKey('ayman-abdel-rahim', 'bayt-muslim', 'qbWH68mVBVc'), 'episode:ayman-abdel-rahim:bayt-muslim:qbWH68mVBVc');
    const hidden = { books: ['book:arbaeen-nawawi'], bookFolders: [], courses: ['person:amjad-samir', 'course:ayman-abdel-rahim:bayt-muslim', 'episode:ayman-abdel-rahim:bayt-muslim:qbWH68mVBVc'] };
    assert.ok(isBookHidden(hidden, { id: 'arbaeen-nawawi' }));
    assert.ok(!isBookHidden(hidden, { id: 'kitab-al-tawhid' }));
    assert.ok(isPersonHidden(hidden, 'amjad-samir'));
    assert.ok(isCourseHidden(hidden, 'ayman-abdel-rahim', 'bayt-muslim'));
    assert.ok(isEpisodeHidden(hidden, 'ayman-abdel-rahim', 'bayt-muslim', 'qbWH68mVBVc'));
    assert.ok(!isEpisodeHidden(hidden, 'ayman-abdel-rahim', 'bayt-muslim', 'other'));
    const books = [{ id: 'arbaeen-nawawi' }, { id: 'kitab-al-tawhid' }];
    assert.deepEqual(visibleBooks(hidden, books).map((b) => b.id), ['kitab-al-tawhid']);
});

test('mergeUserCourses: user-added person/course merge into the bundled catalog', () => {
    const merged = mergeUserCourses(CATALOG, { people: [{ id: 'user-1', name: 'شيخ تجريبي', custom: true, courses: [{ id: 'c-x', title: 'دورة تجريبية', source: 'youtube', episodes: [{ videoId: 'abc', title: 'حلقة 1', order: 1, source: 'youtube', thumbnail: '' }] }] }] });
    assert.equal(merged.people.length, 4);
    assert.equal(personById(merged, 'user-1').courses.length, 1);
    // A user-added course for a bundled person appends to that person.
    const merged2 = mergeUserCourses(CATALOG, { people: [{ id: 'ayman-abdel-rahim', courses: [{ id: 'c-y', title: 'دورة جديدة', source: 'youtube', episodes: [] }] }] });
    assert.equal(personById(merged2, 'ayman-abdel-rahim').courses.length, 6);
    assert.equal(personById(merged2, 'ayman-abdel-rahim').courses[5].id, 'c-y');
});

test('search: finds episodes by title across people', () => {
    const hits = searchCourses(CATALOG, 'البيت المسلم');
    assert.ok(hits.length >= 8, 'البيت المسلم has 8 episodes');
    assert.ok(hits.every((h) => h.person.id === 'ayman-abdel-rahim'));
    assert.equal(searchCourses(CATALOG, 'zzz-no-such-title-zzz').length, 0);
    assert.equal(searchCourses(CATALOG, '').length, 0);
});

test('NO-DELETE RULE: Books + Courses pages have hide, no delete button', () => {
    const booksPage = readSrc('renderer/src/pages/BooksPage.jsx');
    const coursesPage = readSrc('renderer/src/pages/CoursesPage.jsx');
    for (const [name, src] of [['BooksPage', booksPage], ['CoursesPage', coursesPage]]) {
        assert.ok(src.includes('إخفاء'), `${name} must have an إخفاء (hide) action`);
        assert.ok(src.includes('إظهار'), `${name} must have an إظهار (unhide) action`);
        assert.ok(src.includes('مخفية'), `${name} must have a مخفية (hidden) section`);
        assert.ok(!src.includes('حذف'), `${name} must not contain any حذف (delete)`);
        assert.ok(!src.includes('Trash2'), `${name} must not use the Trash2 icon`);
        assert.ok(!src.includes('deleteDownload'), `${name} must not call deleteDownload`);
    }
    assert.ok(booksPage.includes('كتب مخفية'), 'Books page must have a «كتب مخفية» section');
    const preload = readSrc('electron/preload.cjs');
    assert.ok(!preload.includes('delete-download'), 'preload must not expose delete-download');
    assert.ok(preload.includes('hidden:'), 'preload must expose the hidden API');
    assert.ok(preload.includes('courses:stream'), 'preload must expose courses:stream');
    const ipc = readSrc('electron/ipc/app.ipc.mjs');
    assert.ok(!ipc.includes('books:delete-download'), 'IPC must not register books:delete-download');
    assert.ok(ipc.includes('hidden:hide'), 'IPC must register hidden:hide');
    assert.ok(ipc.includes('courses:verify-playlist'), 'IPC must register courses:verify-playlist');
});

test('SVG sweep: no text checkmarks / emoji icons left in the renderer', () => {
    const files = [];
    const walk = (dir) => {
        for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, f.name);
            if (f.isDirectory()) walk(p);
            else if (/\.(jsx?|css)$/.test(f.name)) files.push(p);
        }
    };
    walk(path.join(SRC, 'renderer', 'src'));
    for (const f of files) {
        const src = fs.readFileSync(f, 'utf8');
        assert.ok(!src.includes('✓'), `${path.relative(SRC, f)} still has a text ✓`);
        assert.ok(!src.includes('✗'), `${path.relative(SRC, f)} still has a text ✗`);
    }
    // No emoji used as icons in the new pages.
    const courses = readSrc('renderer/src/pages/CoursesPage.jsx');
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(courses), 'CoursesPage must not use emoji icons');
});

test('wiring: version 1.1.17, routes, sidebar, protocol hosts, packaging', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.version, '1.1.24'); /* Rukn 1.1.16: the tree is already 1.1.16 */
    assert.ok((pkg.build.extraResources || []).some((r) => r.from === 'resources/courses-avatars' && r.to === 'courses-avatars'), 'courses-avatars must be packaged as extraResources');
    const app = readSrc('renderer/src/App.jsx');
    assert.ok(app.includes("path === '/courses'"), 'App.jsx must route #/courses');
    assert.ok(app.includes('CoursesPage'), 'App.jsx must import CoursesPage');
    const sidebar = readSrc('renderer/src/lib/nav-items.js'); /* 1.1.23: nav items live in the shared lib (sidebar + drawer) */
    assert.ok(sidebar.includes("'/courses'"), 'Sidebar must link to #/courses');
    assert.ok(sidebar.includes('الدورات'), 'Sidebar label must be الدورات');
    assert.ok(sidebar.includes('GraduationCap'), 'Sidebar must use the GraduationCap SVG icon');
    const mainWin = readSrc('electron/window/main-window.mjs');
    assert.ok(mainWin.includes("host === 'courses'"), 'protocol must serve altaqwaa://courses (avatars)');
    assert.ok(mainWin.includes("host === 'courses-dl'"), 'protocol must serve altaqwaa://courses-dl (downloads)');
    const data = readSrc('electron/services/data.service.mjs');
    assert.ok(data.includes("'courses'"), 'data service must allow the courses dataset');
    const main = readSrc('electron/main.mjs');
    assert.ok(main.includes('HiddenService'), 'main must create the HiddenService');
    // The courses service fetches yt-dlp on first use (not bundled).
    const svc = readSrc('electron/services/courses.service.mjs');
    assert.ok(svc.includes('ensureYtDlp'), 'courses service must fetch yt-dlp on first use');
    assert.ok(svc.includes('resolveStream'), 'courses service must resolve streams');
    assert.ok(svc.includes('verifyPlaylist'), 'courses service must verify playlists');
    assert.ok(!svc.includes('resources/bin'), 'yt-dlp must NOT be bundled in resources');
});

