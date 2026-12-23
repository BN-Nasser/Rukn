import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    normalizeCatalog, searchCatalog, findPerson, findCourse,
    videoModel, resolveLocalFile, loadLocalIndex, LOCAL_INDEX_KEY,
} from '../renderer/src/lib/courses.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources', 'data', 'courses.json'), 'utf8'));
const catalog = normalizeCatalog(raw);

test('normalizeCatalog counts the real catalog: 3 people / 99 courses / 2126 videos', () => {
    assert.strictEqual(catalog.totals.people, 3);
    assert.strictEqual(catalog.totals.courses, 99);
    assert.strictEqual(catalog.totals.videos, 2126);
    for (const person of catalog.people) {
        assert.strictEqual(person.courseCount, person.courses.length, `${person.id} courseCount`);
        assert.strictEqual(
            person.videoCount,
            person.courses.reduce((n, c) => n + c.videoCount, 0),
            `${person.id} videoCount`,
        );
        for (const course of person.courses) {
            assert.strictEqual(course.videoCount, course.videos.length, `${person.id}/${course.id} videoCount`);
        }
    }
    assert.deepStrictEqual(normalizeCatalog(null).totals, {
        people: 0, courses: 0, videos: 0, personCount: 0, courseCount: 0, videoCount: 0,
    });
    assert.deepStrictEqual(normalizeCatalog({ people: 'nope' }).people, []);
});

test('searchCatalog finds the known course البيت المسلم (and its lessons)', () => {
    const results = searchCatalog(catalog, 'البيت المسلم');
    const hit = results.courses.find((r) => r.course.title === 'البيت المسلم');
    assert.ok(hit, 'course البيت المسلم found');
    assert.strictEqual(hit.person.id, 'ayman-abdel-rahim');
    assert.strictEqual(hit.course.id, 'bayt-muslim');
    assert.ok(results.videos.length >= 8, 'its lessons match too');
    /* Arabic-insensitive: hamza/alef variants still match */
    assert.ok(searchCatalog(catalog, 'ايمن عبد الرحيم').people.some((r) => r.person.id === 'ayman-abdel-rahim'));
    assert.deepStrictEqual(searchCatalog(catalog, '   '), { people: [], courses: [], videos: [] });
});

test('findPerson / findCourse resolve ids, unknown ids give null', () => {
    assert.strictEqual(findPerson(catalog, 'amjad-samir').name, 'الشيخ أمجد سمير');
    assert.strictEqual(findPerson(catalog, 'nobody'), null);
    const found = findCourse(catalog, 'ayman-abdel-rahim', 'bayt-muslim');
    assert.strictEqual(found.course.title, 'البيت المسلم');
    assert.strictEqual(found.person.id, 'ayman-abdel-rahim');
    assert.strictEqual(findCourse(catalog, 'bayt-muslim').course.id, 'bayt-muslim');
    assert.strictEqual(findCourse(catalog, 'ayman-abdel-rahim', 'nope'), null);
});

test('videoModel builds the YouTube URL and the stable local-index key', () => {
    const { person, course } = findCourse(catalog, 'ayman-abdel-rahim', 'bayt-muslim');
    const model = videoModel(person, course, course.videos[0]);
    assert.strictEqual(model.key, 'ayman-abdel-rahim/bayt-muslim/qbWH68mVBVc');
    assert.strictEqual(model.personId, 'ayman-abdel-rahim');
    assert.strictEqual(model.courseId, 'bayt-muslim');
    assert.strictEqual(model.videoId, 'qbWH68mVBVc');
    assert.strictEqual(model.youtubeUrl, 'https://www.youtube.com/watch?v=qbWH68mVBVc');
    assert.strictEqual(model.sourceUrl, model.youtubeUrl);
    assert.strictEqual(model.localFile, null);
    assert.strictEqual(model.downloadState, 'none');
});

test('videoModel never fabricates a YouTube URL for SoundCloud/Telegram lessons', () => {
    const person = findPerson(catalog, 'amjad-samir');
    const course = person.courses.find((c) => c.videos.some((v) => v.source === 'soundcloud'));
    const video = course.videos.find((v) => v.source === 'soundcloud');
    const model = videoModel(person, course, video);
    assert.strictEqual(model.source, 'soundcloud');
    assert.strictEqual(model.youtubeUrl, null);
    assert.ok(model.sourceUrl && !model.sourceUrl.includes('youtube.com'), 'points at its real home');
    if (video.telegram) assert.strictEqual(model.sourceUrl, 'https://t.me/' + video.telegram);
});

test('resolveLocalFile flips to downloaded only when the index has the lesson', () => {
    const { person, course } = findCourse(catalog, 'ayman-abdel-rahim', 'bayt-muslim');
    const model = videoModel(person, course, course.videos[0]);

    const local = resolveLocalFile(model, { [model.key]: '/home/user/courses/bayt-1.mp4' });
    assert.strictEqual(local.downloadState, 'downloaded');
    assert.strictEqual(local.localFile, '/home/user/courses/bayt-1.mp4');
    assert.strictEqual(local.key, model.key);

    const objectEntry = resolveLocalFile(model, { [model.key]: { file: '/tmp/bayt-1.mp4' } });
    assert.strictEqual(objectEntry.localFile, '/tmp/bayt-1.mp4');

    assert.strictEqual(resolveLocalFile(model, {}), model, 'no entry → unchanged model');
    assert.strictEqual(resolveLocalFile(model, null), model);
    assert.strictEqual(resolveLocalFile(model, { [model.key]: '' }), model, 'empty path → still online');
    assert.strictEqual(model.downloadState, 'none', 'original model not mutated');
});

test('loadLocalIndex reads the Tuneget key and survives corrupt storage', () => {
    const good = { getItem: (k) => (k === LOCAL_INDEX_KEY ? JSON.stringify({ 'a/b/c': '/x.mp4' }) : null) };
    assert.deepStrictEqual(loadLocalIndex(good), { 'a/b/c': '/x.mp4' });
    assert.strictEqual(LOCAL_INDEX_KEY, 'rukn-course-local-v1');

    assert.deepStrictEqual(loadLocalIndex({ getItem: () => '{not json' }), {}, 'corrupt JSON');
    assert.deepStrictEqual(loadLocalIndex({ getItem: () => '"a string"' }), {}, 'wrong shape');
    assert.deepStrictEqual(loadLocalIndex({ getItem: () => '[1,2]' }), {}, 'array shape');
    assert.deepStrictEqual(loadLocalIndex({ getItem: () => null }), {}, 'missing key');
    assert.deepStrictEqual(loadLocalIndex({ getItem: () => { throw new Error('denied'); } }), {}, 'throwing storage');
    assert.deepStrictEqual(loadLocalIndex({}), {}, 'no getItem');
});
