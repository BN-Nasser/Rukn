import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    KIND_GUIDES, classifyKindSource, mergeFetchedCourseLessons,
    programPeople, isProgramCourse, mergeUserCatalog, createEntry,
    ENTRY_STATUS_LABELS, COMMUNITY_PERSON_ID, MINE_PERSON_ID,
} from '../renderer/src/lib/user-courses-core.js';
import { STATUS_LABELS } from '../renderer/src/lib/books-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PL = 'https://www.youtube.com/playlist?list=PLabcDEF1234567890';
const VID = 'https://www.youtube.com/watch?v=qbWH68mVBVc';
const lesson = (id, title = `درس ${id}`) => ({ videoId: id, title, source: 'youtube' });

test('course vs playlist: the guides say two different things', () => {
    assert.match(KIND_GUIDES.course.tagline, /رابط قائمة جاهزة واحد/);
    assert.match(KIND_GUIDES.course.how, /كل محاضراتها تلقائيًا/);
    assert.match(KIND_GUIDES.course.how, /مصدر تاني/);
    assert.match(KIND_GUIDES.playlist.tagline, /فيديو فيديو/);
    assert.match(KIND_GUIDES.playlist.how, /كل فيديو بنفسك/);
    assert.notStrictEqual(KIND_GUIDES.course.fetchLabel, KIND_GUIDES.playlist.fetchLabel);
});

test('classifyKindSource: a course takes ONE ready playlist link', () => {
    assert.strictEqual(classifyKindSource('course', PL).ok, true);
    const inPl = classifyKindSource('course', `${VID}&list=PLabcDEF1234567890`);
    assert.strictEqual(inPl.ok, true);
    assert.strictEqual(inPl.parsed.playlistId, 'PLabcDEF1234567890');
    const single = classifyKindSource('course', VID);
    assert.strictEqual(single.ok, false);
    assert.match(single.error, /قائمة تشغيل جاهزة واحد/);
    assert.match(single.error, /قائمة تشغيل/);
    assert.strictEqual(classifyKindSource('course', 'https://t.me/example/1').ok, false);
});

test('classifyKindSource: a playlist is collected video by video', () => {
    assert.strictEqual(classifyKindSource('playlist', VID).ok, true);
    assert.strictEqual(classifyKindSource('playlist', `${VID}&list=PLabcDEF1234567890`).ok, true);
    assert.strictEqual(classifyKindSource('playlist', 'https://t.me/example/1').ok, true);
    const bare = classifyKindSource('playlist', PL);
    assert.strictEqual(bare.ok, false);
    assert.match(bare.error, /فيديو فيديو/);
    assert.match(bare.error, /دورة/);
});

test('mergeFetchedCourseLessons: ALL fetched, extras + renames survive', () => {
    const existing = [
        lesson('aaaaaaaaaaa', 'اسم عدّلته بنفسي'),
        { videoId: '', title: 'محاضرة إضافية من تيليجرام', source: 'telegram', telegram: 'example/9' },
    ];
    const fetched = [lesson('aaaaaaaaaaa', 'الاسم الأصلي'), lesson('bbbbbbbbbbb'), lesson('ccccccccccc')];
    const merged = mergeFetchedCourseLessons(existing, fetched);
    assert.deepStrictEqual(merged.map((l) => l.videoId || l.telegram),
        ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'example/9']);
    assert.strictEqual(merged[0].title, 'اسم عدّلته بنفسي');
});

test('programPeople: program courses first, mine never mixed in', () => {
    const people = [
        { id: 'sheikh-1', name: 'شيخ', courses: [
            { id: 'builtin', title: 'مدمجة', videos: [lesson('aaaaaaaaaaa')] },
            { id: 'approved', title: 'معتمدة', status: 'approved', videos: [] },
            { id: 'private', title: 'خاصتي', status: 'private', videos: [lesson('bbbbbbbbbbb')] },
            { id: 'pending', title: 'قيد المراجعة', status: 'pending', videos: [] },
        ] },
        { id: MINE_PERSON_ID, name: 'دوراتي وقوائمي', courses: [{ id: 'mine', status: 'private', videos: [] }] },
        { id: 'empty-sheikh', name: 'شيخ بلا دورات برنامج', courses: [{ id: 'p', status: 'rejected', videos: [] }] },
    ];
    const prog = programPeople(people);
    assert.deepStrictEqual(prog.map((p) => p.id), ['sheikh-1']);
    assert.deepStrictEqual(prog[0].courses.map((c) => c.id), ['builtin', 'approved']);
    assert.strictEqual(prog[0].courseCount, 2);
    assert.strictEqual(prog[0].videoCount, 1);
    assert.strictEqual(isProgramCourse({}), true);
    assert.strictEqual(isProgramCourse({ status: 'private' }), false);
});

test('approved entries without a sheikh land under منشورات البرنامج', () => {
    const entry = createEntry(
        { title: 'دورة معتمدة', kind: 'course', sourceUrls: [PL], lessons: [lesson('aaaaaaaaaaa')] },
        { owner: true });
    const catalog = mergeUserCatalog({ people: [] }, { people: [], entries: [entry] });
    const person = catalog.people.find((p) => p.id === COMMUNITY_PERSON_ID);
    assert.ok(person);
    assert.strictEqual(person.name, 'منشورات البرنامج');
    assert.match(person.title, /البرنامج/);
});

test('wording: approved means منشور في البرنامج (courses + books)', () => {
    assert.strictEqual(ENTRY_STATUS_LABELS.approved, 'منشور في البرنامج');
    assert.strictEqual(STATUS_LABELS.approved, 'منشور في البرنامج');
});

function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? walk(p) : [p];
    });
}

test('no «المجتمع» anywhere in the UI code', () => {
    const files = [...walk(path.join(ROOT, 'renderer/src')), ...walk(path.join(ROOT, 'electron'))]
        .filter((f) => /\.(jsx|js|mjs|cjs|html)$/.test(f));
    const offenders = files.filter((f) => fs.readFileSync(f, 'utf8').includes('مجتمع'));
    assert.deepStrictEqual(offenders.map((f) => path.relative(ROOT, f)), []);
});

test('courses tab: دورات البرنامج subtab first/default, إضافاتي after it', () => {
    const src = read('renderer/src/pages/CoursesPage.jsx');
    assert.match(src, /parseHash\(\)\.query\.tab \|\| 'program'/);
    const bar = src.slice(src.indexOf('<SubTabsBar'));
    assert.ok(bar.indexOf('دورات البرنامج') > -1);
    assert.ok(bar.indexOf('دورات البرنامج') < bar.indexOf('إضافاتي'));
    assert.match(src, /programPeople\(catalog\.people\)/);
    assert.match(src, /effectiveSubtab === 'mine'[\s\S]*<UserCoursesPanel/);
});

test('library: كتب البرنامج tab first and the default tab', () => {
    const src = read('renderer/src/pages/BooksPage.jsx');
    assert.match(src, /useState\('community'\)/);
    const tabs = src.slice(src.indexOf('<SubTabsBar'));
    assert.ok(tabs.indexOf('كتب البرنامج') < tabs.indexOf('كتبي'));
});

test('creation flows are distinct in the sheet', () => {
    const src = read('renderer/src/components/UserCourses.jsx');
    assert.match(src, /classifyKindSource\('course', sourceUrl\)/);
    assert.match(src, /mergeFetchedCourseLessons\(prev, got\.items\)/);
    assert.match(src, /classifyKindSource\('playlist', sourceUrl\)/);
    assert.match(src, /KIND_GUIDES\[k\]\.tagline/);
    assert.match(src, /uc-choice-card/);
    /* the old shared multi-url textarea is gone */
    assert.ok(!src.includes('روابط المصدر (رابط في كل سطر)'));
});
