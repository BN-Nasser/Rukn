import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    parseSourceUrl, lessonsFromSource, selectPlaylistItems, createEntry, editEntry,
    submitEntry, approveEntry, rejectEntry, withdrawEntry, createPerson, editPerson,
    moveInList, mergeUserCatalog, publicCoursesCatalog, parseCoursesCatalog,
    lightCoursesState, diffEntryStatuses, entryToRow, rowToEntry,
    parseInnertubePlaylist, parsePlaylistRss, renameLesson, moveLesson,
    setLessonPosition, removeLesson, insertLessonAt, insertLessonsAt, lessonLinkState,
} from '../renderer/src/lib/user-courses-core.js';
import { loadUserCourses, saveUserCourses, verifyLessonLink } from '../renderer/src/lib/user-courses-import.js';
import { buildBackup, restorePlan, collectLocal } from '../renderer/src/lib/backup.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const YT = (id) => `https://www.youtube.com/watch?v=${id}`;
const lesson = (id, title = `درس ${id}`) => ({ videoId: id, title, source: 'youtube' });

test('parseSourceUrl: playlist, video, video-in-playlist, youtu.be, shorts', () => {
    const pl = parseSourceUrl('https://www.youtube.com/playlist?list=PLabcDEF1234567890');
    assert.strictEqual(pl.ok, true);
    assert.strictEqual(pl.playlistId, 'PLabcDEF1234567890');
    assert.strictEqual(pl.isVideoInPlaylist, false);

    const inPl = parseSourceUrl('https://www.youtube.com/watch?v=qbWH68mVBVc&list=PLabcDEF1234567890&index=3');
    assert.strictEqual(inPl.isVideoInPlaylist, true);
    assert.strictEqual(inPl.videoId, 'qbWH68mVBVc');
    assert.strictEqual(inPl.index, 3);
    assert.strictEqual(inPl.playlistUrl, 'https://www.youtube.com/playlist?list=PLabcDEF1234567890');

    assert.strictEqual(parseSourceUrl('https://youtu.be/qbWH68mVBVc?list=PLabcDEF1234567890').isVideoInPlaylist, true);
    assert.strictEqual(parseSourceUrl('https://www.youtube.com/shorts/qbWH68mVBVc').videoId, 'qbWH68mVBVc');
    assert.strictEqual(parseSourceUrl('https://m.youtube.com/watch?v=qbWH68mVBVc').videoId, 'qbWH68mVBVc');
});

test('parseSourceUrl: telegram, soundcloud, sheikh site, garbage', () => {
    const tg = parseSourceUrl('https://t.me/somechannel/123');
    assert.strictEqual(tg.source, 'telegram');
    assert.strictEqual(tg.telegram, 'somechannel/123');
    assert.strictEqual(parseSourceUrl('https://soundcloud.com/sheikh/track').source, 'soundcloud');
    const site = parseSourceUrl('https://sheikh.example.com/audio/lesson1.mp3');
    assert.strictEqual(site.source, 'site');
    assert.strictEqual(site.videoId, '');
    assert.strictEqual(parseSourceUrl('مش رابط').ok, false);
    assert.strictEqual(parseSourceUrl('javascript:alert(1)').ok, false);
    assert.strictEqual(parseSourceUrl('').ok, false);
});

test('lessonsFromSource never fabricates YouTube for telegram/site', () => {
    const [tg] = lessonsFromSource(parseSourceUrl('https://t.me/chan/9'), 'درس');
    assert.strictEqual(tg.source, 'telegram');
    assert.strictEqual(tg.videoId, '');
    const [yt] = lessonsFromSource(parseSourceUrl(YT('qbWH68mVBVc')), 'درس');
    assert.strictEqual(yt.thumbnail, 'https://i.ytimg.com/vi/qbWH68mVBVc/hqdefault.jpg');
    assert.deepStrictEqual(
        lessonsFromSource(parseSourceUrl('https://www.youtube.com/playlist?list=PLabcDEF1234567890')), []);
});

test('selectPlaylistItems: all / range / ids, playlist order kept', () => {
    const items = ['a1', 'b2', 'c3', 'd4'].map((id) => lesson(id.padEnd(11, 'x')));
    assert.strictEqual(selectPlaylistItems(items).length, 4);
    assert.deepStrictEqual(
        selectPlaylistItems(items, { mode: 'range', from: 2, to: 3 }).map((i) => i.title),
        [items[1].title, items[2].title]);
    assert.deepStrictEqual(selectPlaylistItems(items, { mode: 'range', from: 9, to: 2 }), []);
    assert.strictEqual(selectPlaylistItems(items, { mode: 'ids', ids: [items[3].videoId, items[0].videoId] })[0].videoId, items[0].videoId);
});

test('createEntry: private default, share queues pending, owner publishes', () => {
    const meta = { title: 'دورة', kind: 'course', sourceUrls: [YT('qbWH68mVBVc')] };
    const priv = createEntry(meta);
    assert.strictEqual(priv.status, 'private');
    assert.strictEqual(priv.visibility, 'private');
    assert.strictEqual(priv.lessons.length, 1);

    assert.throws(() => createEntry({ ...meta, visibility: 'community' }), /متاح للنشر/);
    const shared = createEntry({ ...meta, visibility: 'community', rightsConfirmed: true });
    assert.strictEqual(shared.status, 'pending');
    assert.ok(shared.submittedAt);

    const owner = createEntry(meta, { owner: true });
    assert.strictEqual(owner.status, 'approved');
    assert.strictEqual(owner.origin, 'owner');
    assert.strictEqual(owner.visibility, 'community');

    const playlist = createEntry({ ...meta, kind: 'playlist' });
    assert.strictEqual(playlist.kind, 'playlist');
    assert.throws(() => createEntry({ title: '', sourceUrls: [YT('qbWH68mVBVc')] }), /العنوان/);
    assert.throws(() => createEntry({ title: 'x', sourceUrls: [] }), /رابط مصدر/);
    assert.throws(() => createEntry({ title: 'x', sourceUrls: ['nope'] }), /الرابط/);
});

test('state machine: submit/approve-with-edits/reject/withdraw + bad transitions', () => {
    const priv = createEntry({ title: 'قائمتي', kind: 'playlist', sourceUrls: [YT('qbWH68mVBVc')] });
    assert.throws(() => submitEntry(priv), /متاح للنشر/);
    const pending = submitEntry(priv, { rightsConfirmed: true });
    assert.strictEqual(pending.status, 'pending');

    const approved = approveEntry(pending, {
        by: 'محمد', title: 'عنوان معتمد', category: 'فقه',
        personId: 'person-x', personName: 'الشيخ س',
    });
    assert.strictEqual(approved.status, 'approved');
    assert.strictEqual(approved.title, 'عنوان معتمد');
    assert.strictEqual(approved.personName, 'الشيخ س');
    assert.throws(() => approveEntry(priv), /لا يمكن/);

    const rejected = rejectEntry(pending, { note: 'المصدر مش رسمي' });
    assert.strictEqual(rejected.status, 'rejected');
    assert.strictEqual(rejected.decisionNote, 'المصدر مش رسمي');
    const resubmitted = submitEntry(rejected, { rightsConfirmed: true });
    assert.strictEqual(resubmitted.status, 'pending');
    assert.strictEqual(resubmitted.decisionNote, '');

    assert.strictEqual(withdrawEntry(pending).status, 'private');
    assert.strictEqual(withdrawEntry(approved).visibility, 'private');
});

test('editEntry keeps status; owner person create/edit/reorder', () => {
    const pending = createEntry({
        title: 'د', sourceUrls: [YT('qbWH68mVBVc')],
        visibility: 'community', rightsConfirmed: true,
    });
    const edited = editEntry(pending, { title: 'دورة معدّلة', lessons: [lesson('aaaaaaaaaaa'), lesson('bbbbbbbbbbb')] });
    assert.strictEqual(edited.status, 'pending');
    assert.strictEqual(edited.lessons.length, 2);
    assert.strictEqual(edited.createdAt, pending.createdAt);

    const person = createPerson({ name: 'الشيخ الجديد', title: 'فقيه', bio: 'نبذة' });
    assert.ok(person.id.startsWith('person-'));
    assert.strictEqual(editPerson(person, { bio: 'نبذة أطول' }).bio, 'نبذة أطول');
    assert.throws(() => createPerson({ name: '' }), /مطلوب/);

    const list = moveInList([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'c', -1);
    assert.deepStrictEqual(list.map((x) => x.id), ['a', 'c', 'b']);
    assert.deepStrictEqual(list.map((x) => x.order), [0, 1, 2]);
    assert.deepStrictEqual(moveInList(list, 'a', -1).map((x) => x.id), ['a', 'c', 'b']);
});

test('mergeUserCatalog: approved public, private only mine, new sheikh card', () => {
    const base = { people: [{ id: 'base', name: 'شيخ أساسي', courses: [{ id: 'c0', title: 'أساسية', videos: [] }] }] };
    const sheikh = createPerson({ name: 'شيخ جديد' });
    const ownerCourse = createEntry(
        { title: 'دورة المالك', personId: sheikh.id, personName: sheikh.name, sourceUrls: [YT('qbWH68mVBVc')] },
        { owner: true });
    const priv = createEntry({ title: 'خاصة', kind: 'playlist', sourceUrls: [YT('aaaaaaaaaaa')] });
    const pending = createEntry({
        title: 'قيد المراجعة', sourceUrls: [YT('bbbbbbbbbbb')],
        visibility: 'community', rightsConfirmed: true,
    });
    const state = { people: [sheikh], entries: [ownerCourse, priv, pending] };

    const mine = mergeUserCatalog(base, state);
    assert.ok(mine.people.some((p) => p.id === sheikh.id && p.courseCount === 1));
    assert.ok(mine.people.some((p) => p.id === 'my-courses' && p.courseCount === 2));

    const pub = mergeUserCatalog(base, state, { includeMine: false });
    const titles = pub.people.flatMap((p) => p.courses.map((c) => c.title));
    assert.ok(titles.includes('دورة المالك'));
    assert.ok(!titles.includes('خاصة'));
    assert.ok(!titles.includes('قيد المراجعة'));
});

test('public catalog strips contributor ids; parse round-trips approved only', () => {
    const approved = createEntry(
        { title: 'منشورة', sourceUrls: [YT('qbWH68mVBVc')], ownerId: 'secret-user-id', ownerName: 'أحمد' },
        { owner: true });
    const priv = createEntry({ title: 'خاصة', sourceUrls: [YT('aaaaaaaaaaa')] });
    const catalog = publicCoursesCatalog({ people: [], entries: [approved, priv] });
    assert.strictEqual(catalog.entries.length, 1);
    assert.ok(!JSON.stringify(catalog).includes('secret-user-id'));
    const parsed = parseCoursesCatalog(catalog);
    assert.strictEqual(parsed.entries[0].status, 'approved');
    assert.throws(() => parseCoursesCatalog({ format: 'x' }), /مش سليم/);
    assert.strictEqual(lightCoursesState({ entries: [approved] }).entries[0].lessons.length, 1);
});

test('diffEntryStatuses notifies approve/reject once', () => {
    const e = { id: 'e1', title: 'دورة', status: 'approved', decidedAt: '2026-12-24T00:00:00Z' };
    const first = diffEntryStatuses({ e1: 'pending' }, [e]);
    assert.strictEqual(first.notifications.length, 1);
    assert.strictEqual(first.notifications[0].kind, 'approved');
    assert.strictEqual(diffEntryStatuses(first.seen, [e]).notifications.length, 0);
    const rej = diffEntryStatuses({ e1: 'pending' }, [{ ...e, status: 'rejected', decisionNote: 'سبب' }]);
    assert.match(rej.notifications[0].message, /سبب/);
});

test('lesson review: rename / drag-move / numeric position / delete', () => {
    const lessons = [lesson('aaaaaaaaaaa', 'أ'), lesson('bbbbbbbbbbb', 'ب'), lesson('ccccccccccc', 'ج')];
    assert.strictEqual(renameLesson(lessons, 1, 'ب معدّل')[1].title, 'ب معدّل');
    assert.deepStrictEqual(moveLesson(lessons, 0, 2).map((l) => l.title), ['ب', 'ج', 'أ']);
    assert.deepStrictEqual(setLessonPosition(lessons, 2, 1).map((l) => l.title), ['ج', 'أ', 'ب']);
    assert.deepStrictEqual(setLessonPosition(lessons, 0, 99).map((l) => l.title), ['ب', 'ج', 'أ']);
    assert.deepStrictEqual(removeLesson(lessons, 1).map((l) => l.title), ['أ', 'ج']);
    assert.strictEqual(lessons[0].title, 'أ'); /* input untouched */
});

test('lesson review: insert missing at any position, block import dedupes', () => {
    const lessons = [lesson('aaaaaaaaaaa', 'أ'), lesson('ccccccccccc', 'ج')];
    const withB = insertLessonAt(lessons, lesson('bbbbbbbbbbb', 'ب'), 2);
    assert.deepStrictEqual(withB.map((l) => l.title), ['أ', 'ب', 'ج']);
    assert.deepStrictEqual(insertLessonAt(lessons, lesson('ddddddddddd', 'د'), 1).map((l) => l.title), ['د', 'أ', 'ج']);
    assert.strictEqual(insertLessonAt(lessons, lesson('aaaaaaaaaaa', 'أ'), 2).length, 2);

    const block = [lesson('bbbbbbbbbbb', 'ب'), lesson('aaaaaaaaaaa', 'أ مكررة'), lesson('ddddddddddd', 'د')];
    assert.deepStrictEqual(
        insertLessonsAt(lessons, block, 2).map((l) => l.title), ['أ', 'ب', 'د', 'ج']);
});

test('verify states: shape check + real probe mapping (injected fetch)', async () => {
    assert.strictEqual(lessonLinkState(lesson('aaaaaaaaaaa')), 'unchecked');
    assert.strictEqual(lessonLinkState({ title: 'x', source: 'youtube' }), 'broken');
    assert.strictEqual(lessonLinkState({ title: 'x', source: 'site', url: 'https://a.b/c' }), 'unchecked');

    const ok = await verifyLessonLink(lesson('aaaaaaaaaaa'), {
        fetchImpl: async () => ({ ok: true, json: async () => ({ title: 'حقيقي', author_name: 'شيخ' }) }),
    });
    assert.strictEqual(ok.state, 'ok');
    assert.strictEqual(ok.title, 'حقيقي');
    const broken = await verifyLessonLink(lesson('aaaaaaaaaaa'), {
        fetchImpl: async () => ({ ok: false, status: 404 }),
    });
    assert.strictEqual(broken.state, 'broken');
    const unknown = await verifyLessonLink(
        { title: 'x', source: 'site', url: 'https://sheikh.example.com/a' },
        { fetchImpl: async () => { throw new Error('cors'); } });
    assert.strictEqual(unknown.state, 'unknown');
});

test('playlist parsers: innertube + RSS', () => {
    const json = {
        header: { playlistHeaderRenderer: { title: { simpleText: 'قائمة تجريبية' } } },
        contents: [{ playlistVideoRenderer: { videoId: 'aaaaaaaaaaa', title: { runs: [{ text: 'درس ١' }] } } },
            { playlistVideoRenderer: { videoId: 'bbbbbbbbbbb', title: { simpleText: 'درس ٢' } } },
            { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'tok' } } } }],
    };
    const parsed = parseInnertubePlaylist(json);
    assert.strictEqual(parsed.title, 'قائمة تجريبية');
    assert.strictEqual(parsed.items.length, 2);
    assert.strictEqual(parsed.continuation, 'tok');

    const rss = `<feed><title>قائمة</title><entry><yt:videoId>aaaaaaaaaaa</yt:videoId><title>درس &amp; شرح</title></entry></feed>`;
    const feed = parsePlaylistRss(rss);
    assert.strictEqual(feed.items[0].title, 'درس & شرح');
});

test('persistence: local store round-trip + backup carries metadata', () => {
    const mem = new Map();
    const storage = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => mem.set(k, v),
    };
    const entry = createEntry({ title: 'خاصة', sourceUrls: [YT('qbWH68mVBVc')] });
    saveUserCourses({ people: [], entries: [entry] }, storage);
    assert.strictEqual(loadUserCourses(storage).entries[0].title, 'خاصة');
    assert.deepStrictEqual(loadUserCourses({ getItem: () => '{broken' }), { people: [], entries: [] });

    const backup = buildBackup({ settings: {}, local: collectLocal(storage), bookmarks: [] });
    assert.strictEqual(backup.data.userCourses.entries[0].title, 'خاصة');
    const plan = restorePlan(backup);
    assert.ok(plan.local['rukn-user-courses-v1'].includes('خاصة'));
});

test('supabase row mapping round-trips', () => {
    const entry = createEntry({
        title: 'دورة', kind: 'playlist', sourceUrls: [YT('qbWH68mVBVc')],
        visibility: 'community', rightsConfirmed: true,
    });
    const row = entryToRow(entry, 'user-1');
    assert.strictEqual(row.status, 'pending');
    assert.strictEqual(row.kind, 'playlist');
    const back = rowToEntry({ ...row, owner_id: 'user-1' });
    assert.strictEqual(back.title, 'دورة');
    assert.strictEqual(back.lessons.length, 1);
});

test('UI wiring: panel in courses + owner-only settings tab, migration RLS', () => {
    const courses = read('renderer/src/pages/CoursesPage.jsx');
    assert.match(courses, /UserCoursesPanel/);
    assert.match(courses, /mergeUserCatalog/);
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(settings, /books_owner_mode === true \? \[\['owner', 'إدارة المالك'\]\]/);
    const panel = read('renderer/src/components/UserCourses.jsx');
    for (const needle of ['أضف دورة', 'أضف قائمة تشغيل', 'أضف شيخًا ودورة (نشر فوري)',
        'قائمة مراجعة المشاركات', 'مراجعة المحاضرات', 'افحص كل الروابط',
        'ضيف محاضرة ناقصة من أي مصدر', 'جوّه قائمة تشغيل', 'خاصة بيّا', 'شاركها مع الكل']) {
        assert.ok(panel.includes(needle), `panel missing: ${needle}`);
    }
    const sql = read('supabase/migrations/20261224020000_rukn_user_courses.sql');
    assert.match(sql, /rukn_is_moderator\(\)/);
    assert.match(sql, /only the owner\/moderator can publish courses/);
    assert.match(sql, /enable row level security/);
});
