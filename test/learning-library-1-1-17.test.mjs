/**
 * Rukn 1.1.17 — التعلم والمكتبة (فجوات 30–33):
 * قسم الحديث المخصص، القاعدة النورانية، قسم الأطفال، الدروس المباشرة.
 * Pure-logic tests + data/wiring assertions. Run with:
 *   node --test test/learning-library-1-1-17.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    classifyGrade, GRADE_LABELS, hadithGradeClasses, hadithPrimaryGrade,
    matchesGradeFilter, searchHadiths, formatTakhrij, hadithSunnahUrl,
    gradeCounts, QAIDA_LESSONS, QAIDA_LETTERS, qaidaLesson,
    toggleLessonDone, qaidaProgressPercent,
    shortSurahs, buildOrderGame, isOrderCorrect, buildMatchGame,
    LIVE_LESSONS,
} from '../renderer/src/lib/learning.js';
import { fetchEdition } from '../renderer/src/lib/hadith-store.js';
import { normalizeArabic } from '../renderer/src/lib/adhkar-merge.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const HADITH_JSON = JSON.parse(readSrc('resources/data/hadith.json'));
const QURAN_JSON = JSON.parse(readSrc('resources/data/quran.json'));

/* ---------------- الحديث: الدرجات ---------------- */

test('classifyGrade maps grader verdicts to sahih/hasan/daif/other', () => {
    assert.equal(classifyGrade('Sahih'), 'sahih');
    assert.equal(classifyGrade('Hasan Sahih'), 'sahih');
    assert.equal(classifyGrade('Isnaad Sahih'), 'sahih');
    assert.equal(classifyGrade('Hasan'), 'hasan');
    assert.equal(classifyGrade('Isnaad Hasan'), 'hasan');
    assert.equal(classifyGrade('Daif'), 'daif');
    assert.equal(classifyGrade('Very Daif'), 'daif');
    assert.equal(classifyGrade('Daif Isnaad'), 'daif');
    assert.equal(classifyGrade(''), 'other');
    assert.equal(classifyGrade('Munkar'), 'other');
    assert.equal(GRADE_LABELS.sahih, 'صحيح');
    assert.equal(GRADE_LABELS.daif, 'ضعيف');
});

test('sahih-only books (Bukhari/Muslim) grade every hadith sahih without stored grades', () => {
    const h = { hadithnumber: 1, text: '...', grades: [] };
    assert.deepEqual(hadithGradeClasses(h, 'sahih-only'), ['sahih']);
    assert.equal(hadithPrimaryGrade(h, 'sahih-only'), 'sahih');
    assert.ok(matchesGradeFilter(h, 'sahih', 'sahih-only'));
    assert.ok(!matchesGradeFilter(h, 'daif', 'sahih-only'));
});

test('grade filter matches ANY grader verdict — a disputed hadith appears under each class claimed', () => {
    const h = { hadithnumber: 5, text: '...', grades: [
        { name: 'Al-Albani', grade: 'Sahih' },
        { name: 'Zubair Ali Zai', grade: 'Daif' },
    ] };
    assert.deepEqual(hadithGradeClasses(h, 'graded').sort(), ['daif', 'sahih']);
    assert.equal(hadithPrimaryGrade(h, 'graded'), 'sahih'); // strongest first
    assert.ok(matchesGradeFilter(h, 'sahih', 'graded'));
    assert.ok(matchesGradeFilter(h, 'daif', 'graded'));
    assert.ok(!matchesGradeFilter(h, 'hasan', 'graded'));
    assert.ok(matchesGradeFilter(h, 'all', 'graded'));
});

test('searchHadiths is diacritic-insensitive', () => {
    const list = [
        { hadithnumber: 1, text: 'إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ' },
        { hadithnumber: 2, text: 'الطُّهُورُ شَطْرُ الْإِيمَانِ' },
    ];
    assert.equal(searchHadiths(list, 'الاعمال بالنيات').length, 1);
    assert.equal(searchHadiths(list, 'الطهور').length, 1);
    assert.equal(searchHadiths(list, '').length, 2);
});

test('formatTakhrij and sunnah.com links', () => {
    const book = { title: 'صحيح البخاري', sunnahUrl: 'https://sunnah.com/bukhari' };
    assert.equal(formatTakhrij(book, { hadithnumber: 1 }), 'صحيح البخاري — حديث رقم 1');
    assert.equal(hadithSunnahUrl(book, { hadithnumber: 1 }), 'https://sunnah.com/bukhari:1');
    assert.equal(hadithSunnahUrl(book, {}), 'https://sunnah.com/bukhari');
});

test('gradeCounts counts per class (a hadith can count under two classes)', () => {
    const list = [
        { grades: [{ name: 'A', grade: 'Sahih' }] },
        { grades: [{ name: 'A', grade: 'Daif' }, { name: 'B', grade: 'Hasan' }] },
        { grades: [] },
    ];
    const c = gradeCounts(list, 'graded');
    assert.equal(c.all, 3);
    assert.equal(c.sahih, 1);
    assert.equal(c.daif, 1);
    assert.equal(c.hasan, 1);
    assert.equal(c.other, 1);
});

test('fetchEdition refuses a book with no downloadable edition (Musnad Ahmad)', async () => {
    await assert.rejects(fetchEdition({ id: 'ahmad', editionUrl: null }), /بلا نسخة رقمية/);
});

/* ---------------- بيانات الحديث المضمّنة ---------------- */

test('hadith.json: seven books with verified counts and sources', () => {
    assert.equal(HADITH_JSON.books.length, 7);
    const byId = Object.fromEntries(HADITH_JSON.books.map((b) => [b.id, b]));
    assert.equal(byId.bukhari.hadithCount, 7589);
    assert.equal(byId.muslim.hadithCount, 7563);
    assert.equal(byId.abudawud.hadithCount, 5274);
    assert.equal(byId.tirmidhi.hadithCount, 3998);
    assert.equal(byId.nasai.hadithCount, 5765);
    assert.equal(byId.ibnmajah.hadithCount, 4343);
    assert.equal(byId.ahmad.hadithCount, 27647);
    for (const b of HADITH_JSON.books) {
        assert.ok(b.title && b.author && b.dates && b.gradingNote && b.sunnahUrl);
        assert.ok(b.sunnahUrl.startsWith('https://sunnah.com/'));
        if (b.downloadable) assert.ok(b.editionUrl.includes('hadith-api'));
        else assert.equal(b.id, 'ahmad'); // only Musnad Ahmad has no open digital edition
    }
    assert.equal(byId.bukhari.libraryBookId, 'sahih-bukhari');
});

test('hadith.json: Nawawi 42 verbatim, numbered 1–42, with takhrij tails', () => {
    const items = HADITH_JSON.nawawi.items;
    assert.equal(items.length, 42);
    assert.deepEqual(items.map((x) => x.n), Array.from({ length: 42 }, (_, i) => i + 1));
    for (const it of items) assert.ok(it.text.length > 50, `nawawi ${it.n} too short`);
    const withTakhrij = items.filter((x) => /رواه|رَوَاهُ|أخرجه/.test(x.text)).length;
    assert.ok(withTakhrij >= 40, `only ${withTakhrij}/42 carry a takhrij tail`);
    assert.ok(
        normalizeArabic(HADITH_JSON.nawawi.items[0].text).includes(normalizeArabic('إنما الأعمال بالنيات')),
        'first Nawawi hadith must be the intentions hadith');
});

/* ---------------- القاعدة النورانية ---------------- */

test('Qaida: exactly 27 lessons, numbered 1–27 in the classic order', () => {
    assert.equal(QAIDA_LESSONS.length, 27);
    assert.deepEqual(QAIDA_LESSONS.map((l) => l.n), Array.from({ length: 27 }, (_, i) => i + 1));
    assert.equal(QAIDA_LESSONS[0].title, 'الحروف المفردة');
    assert.equal(QAIDA_LESSONS[3].title, 'الحركات: الفتحة والضمة والكسرة');
    assert.equal(QAIDA_LESSONS[16].title, 'أحكام النون الساكنة والتنوين');
    assert.equal(qaidaLesson(25).surah, 112);
    assert.equal(qaidaLesson(26).surah, 113);
    assert.equal(qaidaLesson(27).surah, 114);
    assert.equal(qaidaLesson(99), null);
    for (const l of QAIDA_LESSONS) {
        assert.ok(l.title && l.goal, `lesson ${l.n} needs title+goal`);
        assert.ok(['rule', 'drill', 'practice'].includes(l.kind), `lesson ${l.n} kind`);
    }
});

test('Qaida lesson 1 covers all 29 letters; harakat lessons cover every letter', () => {
    assert.equal(QAIDA_LETTERS.length, 29);
    assert.deepEqual(QAIDA_LESSONS[0].items, QAIDA_LETTERS);
    assert.equal(QAIDA_LESSONS[3].items.length, 29 * 3); // fatha + kasra + damma
    assert.equal(QAIDA_LESSONS[4].items.length, 29 * 3); // three tanweens
});

test('Qaida progress helpers', () => {
    assert.deepEqual(toggleLessonDone([], 3), [3]);
    assert.deepEqual(toggleLessonDone([3, 1], 3), [1]);
    assert.equal(qaidaProgressPercent([]), 0);
    assert.equal(qaidaProgressPercent(Array.from({ length: 27 }, (_, i) => i + 1)), 100);
});

/* ---------------- قسم الأطفال ---------------- */

test('shortSurahs returns Juz Amma (78–114) in order', () => {
    const shorts = shortSurahs(QURAN_JSON);
    assert.equal(shorts.length, 37);
    assert.equal(shorts[0].number, 78);
    assert.equal(shorts[shorts.length - 1].number, 114);
    assert.equal(shorts.find((s) => s.number === 112).name, 'الإخلاص');
    assert.equal(shorts.find((s) => s.number === 112).verses, 4);
});

test('order game: deterministic shuffle, correct-order check', () => {
    const shorts = shortSurahs(QURAN_JSON);
    const seeded = (() => { let s = 42; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; })();
    const g1 = buildOrderGame(shorts, 5, seeded);
    const g2 = buildOrderGame(shorts, 5, () => 0.99);
    assert.deepEqual(g1.correct, [78, 79, 80, 81, 82]);
    assert.deepEqual(g2.display.map((s) => s.number), [78, 79, 80, 81, 82]); // no-op shuffle
    assert.ok(isOrderCorrect([78, 79, 80, 81, 82], g1.correct));
    assert.ok(!isOrderCorrect([79, 78, 80, 81, 82], g1.correct));
    assert.ok(!isOrderCorrect([78, 79], g1.correct));
});

test('match game pairs surah names with their ayah counts', () => {
    const shorts = shortSurahs(QURAN_JSON);
    const g = buildMatchGame(shorts, 6, () => 0.5);
    assert.equal(g.names.length, 6);
    assert.equal(g.counts.length, 6);
    assert.deepEqual(
        g.counts.map((c) => c.verses).sort((a, b) => a - b),
        g.names.map((n) => shorts.find((s) => s.number === n.number).verses).sort((a, b) => a - b));
});

/* ---------------- الدروس المباشرة: واجهة صادقة ---------------- */

test('live lessons are honestly marked not-available, with needs listed', () => {
    assert.equal(LIVE_LESSONS.status, 'not-available');
    assert.ok(LIVE_LESSONS.needs.length >= 3);
    assert.equal(LIVE_LESSONS.alternativeRoute, '/courses');
    assert.match(LIVE_LESSONS.note, /معلمين/);
});

/* ---------------- الربط: routes + sidebar + mobile sync ---------------- */

test('wiring: App routes, Sidebar section, mobile sync include the new category', () => {
    const app = readSrc('renderer/src/App.jsx');
    for (const r of ['/hadith', '/qaida', '/kids', '/live-lessons']) {
        assert.ok(app.includes(`path === '${r}'`), `App missing route ${r}`);
    }
    for (const p of ['HadithPage', 'QaidaPage', 'KidsPage', 'LiveLessonsPage']) {
        assert.ok(app.includes(`import ${p} from './pages/${p}'`), `App missing import ${p}`);
    }
    const sidebar = readSrc('renderer/src/components/Sidebar.jsx');
    assert.ok(sidebar.includes('التعلم والمكتبة'));
    for (const r of ['/hadith', '/qaida', '/kids', '/live-lessons']) {
        assert.ok(sidebar.includes(`to: '${r}'`), `Sidebar missing ${r}`);
    }
    const sync = readSrc('mobile/scripts/sync-web.mjs');
    assert.ok(sync.includes("'hadith.json'"), 'sync-web must ship hadith.json to mobile');
    const bridge = readSrc('mobile/src/capacitor-bridge.js');
    assert.ok(bridge.includes("hadith: 'hadith.json'"), 'mobile bridge must know the hadith dataset');
    const dataSvc = readSrc('electron/services/data.service.mjs');
    assert.ok(dataSvc.includes("'hadith'"), 'desktop data service must allow the hadith dataset');
});

test('new pages use SVG icons only — no emoji in the new files', () => {
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const f of [
        'renderer/src/pages/HadithPage.jsx', 'renderer/src/pages/QaidaPage.jsx',
        'renderer/src/pages/KidsPage.jsx', 'renderer/src/pages/LiveLessonsPage.jsx',
        'renderer/src/lib/learning.js',
    ]) {
        assert.ok(!emoji.test(readSrc(f)), `${f} contains an emoji`);
    }
});
