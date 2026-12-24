import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    normalizeCatalog, findPerson, personInitials,
    courseImageSrc, personAvatarSrc, courseCoverSrcs,
} from '../renderer/src/lib/courses.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const raw = JSON.parse(read('resources/data/courses.json'));
const catalog = normalizeCatalog(raw);

/* Regression: person photos + course covers lived in resources/
 * but were never packaged or rendered — cards showed initials and
 * remote thumbnails only, so the images «disappeared». */
test('every person avatar and course cover exists on disk and resolves locally', () => {
    assert.strictEqual(catalog.totals.people, 3);
    assert.strictEqual(catalog.totals.courses, 99);
    for (const person of catalog.people) {
        assert.ok(person.avatar, `${person.id} avatar field`);
        assert.ok(fs.existsSync(path.join(ROOT, 'resources', person.avatar)),
            `${person.id} avatar file ${person.avatar}`);
        assert.strictEqual(personAvatarSrc(person), `./${person.avatar}`);
        for (const course of person.courses) {
            assert.ok(course.coverFile, `${person.id}/${course.id} coverFile`);
            assert.ok(fs.existsSync(path.join(ROOT, 'resources', course.coverFile)),
                `${person.id}/${course.id} cover file ${course.coverFile}`);
            const srcs = courseCoverSrcs(course);
            assert.strictEqual(srcs[0], `./${course.coverFile}`, 'local cover first (offline)');
            if (course.thumbnail) assert.strictEqual(srcs[1], course.thumbnail, 'remote fallback second');
        }
    }
    assert.strictEqual(courseImageSrc('https://example.com/a.jpg'), 'https://example.com/a.jpg');
    assert.strictEqual(courseImageSrc('/etc/passwd'), '', 'unknown local paths never resolve');
    assert.strictEqual(courseImageSrc(''), '');
});

test('vite build emits all 3 avatars + 99 course covers into the renderer', async () => {
    const config = (await import('../vite.config.mjs')).default;
    const plugin = config.plugins.find((p) => p && p.name === 'rukn-courses-images');
    assert.ok(plugin, 'rukn-courses-images plugin registered');
    const emitted = [];
    plugin.generateBundle.call({ emitFile: (f) => emitted.push(f) });
    const names = emitted.map((f) => f.fileName);
    assert.strictEqual(names.filter((n) => n.startsWith('courses-avatars/')).length, 3);
    assert.strictEqual(names.filter((n) => n.startsWith('courses-covers/')).length, 99);
    assert.ok(names.includes('courses-avatars/amjad.jpg'));
    assert.ok(emitted.every((f) => f.source && f.source.length > 0), 'no empty image assets');
});

test('CoursesPage renders person photos and local course covers with initials fallback', () => {
    const src = read('renderer/src/pages/CoursesPage.jsx');
    assert.match(src, /function PersonAvatar/, 'person avatar component');
    assert.match(src, /personAvatarSrc\(person\)/, 'avatar src from catalog');
    assert.match(src, /courseCoverSrcs\(/, 'local course covers');
    assert.match(src, /course-person-letter/, 'pinned avatar letter badge');
    assert.match(src, /onError=\{\(\) => setFailed\(true\)\}/, 'photo failure falls back to initials');
});

/* Mohamed: أمجد سمير is مهندس — never شيخ, avatar letter «م»,
 * and «مهندس» written under his name. */
test('م. أمجد سمير: مهندس everywhere, avatar letter م, no شيخ label', () => {
    const amjad = findPerson(catalog, 'amjad-samir');
    assert.strictEqual(amjad.name, 'م. أمجد سمير');
    assert.strictEqual(amjad.title, 'مهندس');
    assert.strictEqual(amjad.avatarInitial, 'م');
    assert.strictEqual(personInitials(amjad), 'م');
    assert.ok(amjad.bio.startsWith('مهندس'), 'bio starts with مهندس');
    const serialized = JSON.stringify(amjad);
    assert.ok(!serialized.includes('الشيخ أمجد'), 'no شيخ label in name/courses/lectures');
    assert.ok(!read('resources/data/courses.json').includes('الشيخ أمجد سمير'),
        'catalog file carries no شيخ label for him');
    /* A stale catalog cannot resurrect the old label either. */
    const stale = normalizeCatalog({
        people: [{
            id: 'amjad-samir', name: 'الشيخ أمجد سمير', title: 'شيخ',
            bio: 'داعية مصري معاصر.', avatar: 'courses-avatars/amjad.jpg',
            courses: [{ id: 'c', title: 'دورة', videos: [{ id: 'v', title: '١- الشيخ أمجد سمير' }] }],
        }],
    });
    const fixed = stale.people[0];
    assert.strictEqual(fixed.name, 'م. أمجد سمير');
    assert.strictEqual(fixed.title, 'مهندس');
    assert.strictEqual(personInitials(fixed), 'م');
    assert.strictEqual(fixed.courses[0].videos[0].title, '١- م. أمجد سمير');
    /* Other people keep their own initials. */
    assert.strictEqual(personInitials(findPerson(catalog, 'ayman-abdel-rahim')), 'أع');
});
