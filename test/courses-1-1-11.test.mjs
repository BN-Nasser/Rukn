/* Rukn 1.1.11 — Courses: view modes, watched tracking, progress,
 * bundled folder covers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    EPISODE_VIEW_MODES, normalizeViewMode,
    watchedKey, normalizeWatched, isEpisodeWatched, countWatched,
    courseProgress, personProgress, courseEpisodeCount,
    normalizeCatalog, courseCoverUrl,
} from '../renderer/src/lib/courses.js';
import { loadProgress, saveProgress, markWatched, unmarkWatched, setWatched } from '../electron/services/courses-progress.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

/* ---------- view modes ---------- */
test('1.1.11 courses: view modes are list + grid; unknown falls back to list', () => {
    assert.deepEqual([...EPISODE_VIEW_MODES], ['list', 'grid']);
    assert.equal(normalizeViewMode('grid'), 'grid');
    assert.equal(normalizeViewMode('list'), 'list');
    assert.equal(normalizeViewMode('cards'), 'list');
    assert.equal(normalizeViewMode(null), 'list');
    assert.equal(normalizeViewMode(undefined), 'list');
});

/* ---------- watched tracking ---------- */
test('1.1.11 courses: watchedKey is person:course:video', () => {
    assert.equal(watchedKey('p1', 'c1', 'v1'), 'p1:c1:v1');
    assert.equal(watchedKey('', 'c1', 'v1'), ':c1:v1');
});

test('1.1.11 courses: normalizeWatched keeps finite-number values, drops the rest', () => {
    const w = normalizeWatched({ 'p:c:v': 123, 'bad': 1, 'p:c:v2': 'x', 'p:c:': 5, '': 9, 'p:c:v3': NaN });
    assert.deepEqual(w, { 'p:c:v': 123, bad: 1, 'p:c:': 5 });
    assert.deepEqual(normalizeWatched(null), {});
});

test('1.1.11 courses: isEpisodeWatched / countWatched', () => {
    const watched = { 'p:c:v1': 1, 'p:c:v2': 2 };
    assert.equal(isEpisodeWatched(watched, 'p', 'c', 'v1'), true);
    assert.equal(isEpisodeWatched(watched, 'p', 'c', 'v3'), false);
    assert.equal(isEpisodeWatched(null, 'p', 'c', 'v1'), false);
    const eps = [{ videoId: 'v1' }, { videoId: 'v2' }, { videoId: 'v3' }];
    assert.equal(countWatched(watched, 'p', 'c', eps), 2);
    assert.equal(countWatched({}, 'p', 'c', eps), 0);
});

test('1.1.11 courses: courseProgress + personProgress counts and pct', () => {
    const course = { id: 'c', episodes: [{ videoId: 'v1' }, { videoId: 'v2' }, { videoId: 'v3' }, { videoId: 'v4' }] };
    assert.deepEqual(courseProgress({ 'p:c:v1': 1 }, 'p', course), { done: 1, total: 4, pct: 25 });
    assert.deepEqual(courseProgress({}, 'p', course), { done: 0, total: 4, pct: 0 });
    assert.deepEqual(courseProgress({ 'p:c:v1': 1, 'p:c:v2': 1, 'p:c:v3': 1, 'p:c:v4': 1 }, 'p', course), { done: 4, total: 4, pct: 100 });
    assert.deepEqual(courseProgress({}, 'p', { id: 'c', episodes: [] }), { done: 0, total: 0, pct: 0 });
    const person = { id: 'p', courses: [course, { id: 'c2', episodes: [{ videoId: 'v1' }] }] };
    assert.deepEqual(personProgress({ 'p:c:v1': 1 }, person), { done: 1, total: 5, pct: 20 });
});

test('1.1.11 courses: progress file load/save/mark/unmark round-trips on disk', async () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), 'courses-prog-'));
    const file = path.join(dir, 'progress.json');
    try {
        assert.deepEqual(loadProgress(file), { watched: {} });
        markWatched('p:c:v1', file);
        assert.equal(loadProgress(file).watched['p:c:v1'] > 0, true);
        unmarkWatched('p:c:v1', file);
        assert.deepEqual(loadProgress(file), { watched: {} });
        setWatched('p:c:v2', true, file);
        assert.equal(isEpisodeWatched(loadProgress(file).watched, 'p', 'c', 'v2'), true);
        setWatched('p:c:v2', false, file);
        assert.equal(isEpisodeWatched(loadProgress(file).watched, 'p', 'c', 'v2'), false);
        saveProgress({ watched: { 'p:c:v9': 42 } }, file);
        assert.deepEqual(loadProgress(file), { watched: { 'p:c:v9': 42 } });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

/* ---------- bundled folder covers ---------- */
test('1.1.11 courses: courseCoverUrl — bundled file wins, remote is the fallback', () => {
    assert.equal(
        courseCoverUrl({ coverFile: 'courses-covers/abdulrahman-zakir-al-hashimi/fiqh-firasa.jpg', thumbnail: 'https://i.ytimg.com/vi/x/hqdefault.jpg' }),
        'altaqwaa://courses-covers/abdulrahman-zakir-al-hashimi/fiqh-firasa.jpg',
    );
    assert.equal(courseCoverUrl({ coverFile: 'altaqwaa://courses-covers/p/c.jpg' }), 'altaqwaa://courses-covers/p/c.jpg');
    assert.equal(courseCoverUrl({ thumbnail: 'https://i.ytimg.com/vi/x/hqdefault.jpg' }), 'https://i.ytimg.com/vi/x/hqdefault.jpg');
    assert.equal(courseCoverUrl({}), '');
    assert.equal(courseCoverUrl(null), '');
});

test('1.1.11 courses: normalizeCatalog preserves coverFile', () => {
    const n = normalizeCatalog({ people: [{ id: 'p', name: 'X', courses: [{ id: 'c', title: 'T', coverFile: 'courses-covers/p/c.jpg', videos: [{ id: 'v1', title: 'E1' }] }] }] });
    assert.equal(n.people[0].courses[0].coverFile, 'courses-covers/p/c.jpg');
    assert.equal(courseEpisodeCount(n.people[0].courses[0]), 1);
});

test('1.1.11 courses: EVERY bundled course has a bundled cover file on disk', () => {
    const catalog = JSON.parse(read('resources/data/courses.json'));
    const missing = [];
    let count = 0;
    for (const p of catalog.people) {
        for (const c of p.courses) {
            count++;
            const f = c.coverFile || '';
            if (!f.startsWith('courses-covers/') || !fs.existsSync(path.join(SRC, 'resources', f))) {
                missing.push(p.id + '/' + c.id);
            } else {
                const size = fs.statSync(path.join(SRC, 'resources', f)).size;
                if (size < 2048) missing.push(p.id + '/' + c.id + ' (tiny file)');
            }
        }
    }
    assert.equal(count, 99);
    assert.deepEqual(missing, []);
});

test('1.1.11 courses: no bundled course has zero episodes', () => {
    const catalog = JSON.parse(read('resources/data/courses.json'));
    const empty = [];
    for (const p of catalog.people) {
        for (const c of p.courses) {
            if (!(c.videos || []).length) empty.push(p.id + '/' + c.id);
        }
    }
    assert.deepEqual(empty, []);
});

test('1.1.11 courses: covers wiring — protocol host, packaging, page UI', () => {
    const mainWindow = read('electron/window/main-window.mjs');
    assert.ok(mainWindow.includes("host === 'courses-covers'"), 'protocol must serve the courses-covers host');
    assert.ok(mainWindow.includes('COURSES_COVERS_DIR'), 'protocol must use COURSES_COVERS_DIR');
    const pkg = JSON.parse(read('package.json'));
    const extra = pkg.build.extraResources || [];
    assert.ok(extra.some((e) => e.from === 'resources/courses-covers' && e.to === 'courses-covers'), 'extraResources must ship resources/courses-covers');
    const page = read('renderer/src/pages/CoursesPage.jsx');
    assert.ok(page.includes('courseCoverUrl'), 'CoursesPage must use courseCoverUrl');
    assert.ok(page.includes('CourseCover'), 'CoursesPage must render the CourseCover component');
    assert.ok(page.includes('course-folder-cover'), 'folder card must use the cover layout');
    assert.ok(!page.includes('course-card-thumb'), 'the old remote-thumb strip must be gone');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.course-folder-cover'), 'theme.css must style the cover');
    assert.ok(css.includes('.course-folder-card'), 'theme.css must style the folder card');
});
