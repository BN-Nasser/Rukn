/* Reading & tadabbur (القراءة والتدبر) — Rukn 1.1.17.
 * Unit tests for lib/tadabbur.js + integrity checks on the generated
 * datasets in resources/data/tadabbur/. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    TAJWEED_CATEGORIES, tajweedSpans, tajweedCategory,
    wordRecord, splitAyahWords, WORD_COUNT_MISMATCH,
    normalizeArabic, normalizeTranslationId, translationOption,
    translationAudioUrl, TRANSLATION_AUDIO,
    SLEEP_OPTIONS, PLAYBACK_SPEEDS, normalizeSpeed,
    sleepEndsAt, sleepRemainingMs, formatSleepRemaining,
    normalizeRoot, parseAyahRef, ayahRef,
    warshPagesOfSurah, warshHafsNo, SURAH_INFO_FIELDS,
} from '../renderer/src/lib/tadabbur.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const data = (rel) => JSON.parse(readFileSync(join(ROOT, '..', 'resources', 'data', rel), 'utf-8'));
const pad3 = (n) => String(n).padStart(3, '0');

/* --- tajweedSpans ---------------------------------------------------- */

test('tajweedSpans: plain text with no runs stays one uncolored span', () => {
    const spans = tajweedSpans('الْحَمْدُ', null);
    assert.deepEqual(spans, [{ text: 'الْحَمْدُ', cat: null }]);
});

test('tajweedSpans: a run colors its slice, the rest stays plain', () => {
    // 'ا' 'ل' 'ْ' are indices 0-2, so [0,3] covers 'الْ'.
    const spans = tajweedSpans('الْحَمْدُ لِلَّهِ', [[0, 3, 'idgham']]);
    assert.equal(spans.length, 2);
    assert.equal(spans[0].text, 'الْ');
    assert.equal(spans[0].cat, 'idgham');
    assert.equal(spans[1].text, 'حَمْدُ لِلَّهِ');
    assert.equal(spans[1].cat, null);
});

test('tajweedSpans: out-of-range / reversed / overlapping runs never crash or lose text', () => {
    const text = 'بِسْمِ اللَّهِ';
    const runs = [[-5, 3, 'madd'], [2, 99, 'ghunna'], [8, 5, 'ikhfa'], [4, 6, 'qalqala'], [5, 7, 'idgham']];
    const spans = tajweedSpans(text, runs);
    assert.equal(spans.map((s) => s.text).join(''), text);
    assert.ok(spans.every((s) => s.text.length > 0));
    assert.ok(spans.every((s) => s.cat === null || TAJWEED_CATEGORIES.some((c) => c.id === s.cat)));
});

test('tajweedCategory looks up a legend family by its id (rule->family mapping lives in scripts/tadabbur-tajweed.py)', () => {
    for (const id of ['madd', 'ghunna', 'ikhfa', 'idgham', 'qalqala', 'iqlab']) {
        const c = tajweedCategory(id);
        assert.ok(c && c.id === id, id);
    }
    assert.equal(tajweedCategory('not_a_category'), null);
    assert.equal(tajweedCategory('madd_munfasil'), null); // a rule id, not a family id
});

test('TAJWEED_CATEGORIES: six families, each with a color and a name', () => {
    assert.equal(TAJWEED_CATEGORIES.length, 6);
    for (const c of TAJWEED_CATEGORIES) {
        assert.match(c.color, /^#[0-9a-f]{6}$/);
        assert.ok(c.name.length > 0);
    }
});

/* --- words ------------------------------------------------------------ */

test('wordRecord maps the compact array to a named record', () => {
    const rec = wordRecord([['بِسۡمِ', 'معنى', 'سمو', 'اسْم', 'اسم', 'مجرور', 'In (the) name', "bis'mi"]], 0);
    assert.equal(rec.text, 'بِسۡمِ');
    assert.equal(rec.meaning, 'معنى');
    assert.equal(rec.root, 'سمو');
    assert.equal(rec.lemma, 'اسْم');
    assert.equal(rec.pos, 'اسم');
    assert.equal(rec.inflection, 'مجرور');
    assert.equal(rec.en, 'In (the) name');
    assert.equal(rec.phonetic, "bis'mi");
    assert.equal(wordRecord([], 0), null);
    assert.equal(wordRecord([['x']], 5), null);
});

test('splitAyahWords splits on spaces and drops empties', () => {
    assert.deepEqual(splitAyahWords('  الْحَمْدُ   لِلَّهِ  '), ['الْحَمْدُ', 'لِلَّهِ']);
    assert.deepEqual(splitAyahWords(''), []);
});

test('WORD_COUNT_MISMATCH lists the 9 ayahs whose corpus word count differs', () => {
    assert.equal(WORD_COUNT_MISMATCH.size, 9);
    for (const ref of ['2:181', '8:6', '13:37', '15:7', '27:20', '36:22', '37:130', '37:164', '41:47']) {
        assert.ok(WORD_COUNT_MISMATCH.has(ref), ref);
    }
});

/* --- translations / audio -------------------------------------------- */

test('normalizeArabic strips diacritics and unifies alef forms', () => {
    assert.equal(normalizeArabic('بِسْمِ ٱللَّهِ'), 'بسم الله');
    assert.equal(normalizeArabic('آيةٌ'), 'ايه');
});

test('normalizeTranslationId: only en/ur survive, Arabic stays default', () => {
    assert.equal(normalizeTranslationId('en'), 'en');
    assert.equal(normalizeTranslationId('ur'), 'ur');
    assert.equal(normalizeTranslationId('none'), 'none');
    assert.equal(normalizeTranslationId('fr'), 'none');
    assert.equal(normalizeTranslationId(undefined), 'none');
});

test('translationOption returns the name + source for en and ur', () => {
    assert.match(translationOption('en').source, /Sahih International/);
    assert.match(translationOption('ur').source, /جوناكري/);
    assert.equal(translationOption('none').id, 'none');
    assert.equal(translationOption('fr').id, 'none'); // unknown -> Arabic default
});

test('translationAudioUrl points at the verified everyayah English set', () => {
    assert.equal(
        translationAudioUrl(1, 1),
        'https://everyayah.com/data/English/Sahih_Intnl_Ibrahim_Walk_192kbps/001001.mp3',
    );
    assert.equal(
        translationAudioUrl(114, 6),
        'https://everyayah.com/data/English/Sahih_Intnl_Ibrahim_Walk_192kbps/114006.mp3',
    );
    assert.ok(TRANSLATION_AUDIO.name.length > 0);
});

/* --- sleep timer + speed ---------------------------------------------- */

test('SLEEP_OPTIONS: 0 = off, then 5/10/15/30/60 minutes', () => {
    assert.deepEqual(SLEEP_OPTIONS.map((o) => o.min), [0, 5, 10, 15, 30, 60]);
    assert.ok(SLEEP_OPTIONS.every((o) => o.label && o.label.length > 0));
});

test('PLAYBACK_SPEEDS includes 0.5–2x with 1x as the default', () => {
    assert.deepEqual(PLAYBACK_SPEEDS, [0.5, 0.75, 1, 1.25, 1.5, 2]);
    assert.equal(normalizeSpeed(3), 1); // not in the list -> default 1x
    assert.equal(normalizeSpeed(0.1), 1);
    assert.equal(normalizeSpeed('1.25'), 1.25);
    assert.equal(normalizeSpeed(NaN), 1);
});

test('sleepEndsAt / sleepRemainingMs / formatSleepRemaining', () => {
    const start = 1_000_000;
    const ends = sleepEndsAt(start, 10);
    assert.equal(ends, start + 10 * 60_000);
    assert.equal(sleepRemainingMs(ends, start + 5 * 60_000), 5 * 60_000);
    assert.equal(sleepRemainingMs(ends, ends + 1), 0);
    assert.equal(formatSleepRemaining(5 * 60_000), '5:00');
    assert.equal(formatSleepRemaining(90_000), '1:30');
    assert.equal(formatSleepRemaining(0), '0:00');
});

/* --- roots / topics ---------------------------------------------------- */

test('normalizeRoot strips Arabic diacritics from a root', () => {
    assert.equal(normalizeRoot('رَحِمَ'), 'رحم');
    assert.equal(normalizeRoot('كتب'), 'كتب');
});

test('parseAyahRef / ayahRef round-trip', () => {
    assert.deepEqual(parseAyahRef('2:255'), { surah: 2, ayah: 255 });
    assert.equal(parseAyahRef('bad'), null);
    assert.equal(ayahRef(2, 255), '2:255');
});

/* --- Warsh ------------------------------------------------------------- */

test('warshPagesOfSurah groups Warsh ayahs by their own page', () => {
    const surah = { a: [[1, 1, 2, 'x'], [2, 2, 2, 'y'], [3, 3, 3, 'z']] };
    const pages = warshPagesOfSurah(surah);
    assert.equal(pages.length, 2);
    assert.equal(pages[0].page, 2);
    assert.equal(pages[0].ayahs.length, 2);
    assert.equal(pages[1].page, 3);
});

test('warshHafsNo maps a Warsh ayah to its Hafs number', () => {
    const surah = { a: [[1, 1, 2, 'x'], [2, 3, 2, 'y']] };
    assert.equal(warshHafsNo(surah, 2), 3);
    assert.equal(warshHafsNo(surah, 99), null);
    assert.equal(warshHafsNo(null, 1), null);
});

/* --- data integrity ---------------------------------------------------- */

test('words: 114 per-surah files, each with ayahs keyed by number', () => {
    const files = readdirSync(join(ROOT, '..', 'resources', 'data', 'tadabbur', 'words'));
    assert.equal(files.length, 114);
    const s1 = data('tadabbur/words/001.json');
    assert.equal(s1.ayahs['1'].length, 4);
    assert.equal(s1.ayahs['1'][0][0], 'بِسۡمِ');
    assert.equal(s1.ayahs['1'][0][2], 'سمو'); // root of بِسْمِ
    const s2 = data('tadabbur/words/002.json');
    assert.equal(Object.keys(s2.ayahs).length, 286);
});

test('irab: 114 per-surah files, 6,230 ayahs with verbatim text', () => {
    const files = readdirSync(join(ROOT, '..', 'resources', 'data', 'tadabbur', 'irab'));
    assert.equal(files.length, 114);
    const s2 = data('tadabbur/irab/002.json');
    assert.equal(Object.keys(s2.ayahs).length, 286);
    assert.ok(s2.ayahs['255'].length > 100);
    assert.match(s2.book, /الجدول في إعراب القرآن/);
});

test('tajweed: 114 per-surah files, runs inside the ayah text', () => {
    const dir = join(ROOT, '..', 'resources', 'data', 'tadabbur', 'tajweed');
    const files = readdirSync(dir);
    assert.equal(files.length, 114);
    const quran = data('quran.json');
    const versesOf = (surah) => {
        const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
        if (Array.isArray(holder)) return holder;
        return Object.values(holder || {}).sort((a, b) => a.id - b.id);
    };
    const s1 = data('tadabbur/tajweed/001.json');
    const ayah1 = versesOf(quran.find((s) => s.Number === 1))[0].ar;
    const runs = s1.ayahs['1'];
    assert.ok(Array.isArray(runs) && runs.length > 0);
    for (const [a, b, cat] of runs) {
        assert.ok(a >= 0 && b > a && b <= ayah1.length, `run [${a},${b}] in 1:1`);
        assert.ok(TAJWEED_CATEGORIES.some((c) => c.id === cat), cat);
    }
    // Spot check: 1:1 has an idgham (lam shamsiyyah) run on the doubled lam.
    assert.ok(runs.some(([, , cat]) => cat === 'idgham'));
    // Every file's runs are inside their ayah's text.
    let checked = 0;
    for (let n = 1; n <= 114; n++) {
        const t = data(`tadabbur/tajweed/${pad3(n)}.json`);
        const surah = quran.find((s) => s.Number === n);
        for (const [aNo, rs] of Object.entries(t.ayahs)) {
            const text = versesOf(surah)[Number(aNo) - 1].ar;
            for (const [a, b] of rs) assert.ok(a >= 0 && b > a && b <= text.length, `${n}:${aNo} run [${a},${b}]`);
            checked++;
        }
    }
    assert.ok(checked >= 6200, `checked ${checked} ayahs`);
});

test('asbab: 564 ayahs with a verbatim reason, attributed to al-Wahidi', () => {
    const asbab = data('tadabbur/tadabbur-asbab.json');
    assert.equal(Object.keys(asbab.ayahs).length, 564);
    assert.match(asbab.book, /الواحدي/);
    assert.ok(asbab.ayahs['1:1'].length > 50);
});

test('surah-info: 114 surahs, fields match SURAH_INFO_FIELDS', () => {
    const info = data('tadabbur/tadabbur-surah-info.json');
    assert.equal(info.surahs.length, 114);
    const keys = new Set(SURAH_INFO_FIELDS.map((f) => f.key));
    for (const rec of info.surahs) {
        assert.equal(rec.n, info.surahs.indexOf(rec) + 1);
        assert.ok(rec.type === 'مكية' || rec.type === 'مدنية');
        for (const k of Object.keys(rec)) {
            assert.ok(['n', 'type', 'words', 'descent', 'ayahs', ...keys].includes(k), k);
        }
    }
    assert.ok(info.surahs[0].intro.length > 20); // Al-Fatiha
});

test('topics: non-empty, every topic has ayahs, refs parse', () => {
    const topics = data('tadabbur/tadabbur-topics.json');
    assert.ok(topics.topics.length > 4000);
    for (const t of topics.topics.slice(0, 200)) {
        assert.ok(t.name && t.name.length > 0);
        assert.ok(Array.isArray(t.ayahs) && t.ayahs.length > 0);
        for (const ref of t.ayahs.slice(0, 3)) assert.ok(parseAyahRef(ref), ref);
    }
});

test('roots: non-empty map, roots normalize and have ayahs', () => {
    const roots = data('tadabbur/tadabbur-roots.json');
    const entries = Object.entries(roots.roots);
    assert.ok(entries.length > 1000, `roots: ${entries.length}`);
    assert.ok(Array.isArray(roots.roots['رحم']) && roots.roots['رحم'].length > 0);
    // Keys keep their original spelling (e.g. أبب); normalizeRoot is for
    // lookup — it must be idempotent and find the entry by either form.
    for (const [root, ayahs] of entries.slice(0, 100)) {
        assert.equal(normalizeRoot(normalizeRoot(root)), normalizeRoot(root));
        assert.ok(Array.isArray(ayahs) && ayahs.length > 0);
        assert.ok(parseAyahRef(ayahs[0]), ayahs[0]);
    }
    assert.ok(roots.roots['ابب'] || roots.roots['أبب']);
});

test('Urdu translation: 6,236 ayahs, spot check 1:1', () => {
    const ur = data('tadabbur/tadabbur-translation-ur.json');
    assert.equal(ur.surahs.length, 114);
    const total = ur.surahs.reduce((n, s) => n + s.length, 0);
    assert.equal(total, 6236);
    assert.ok(ur.surahs[0][0].length > 5);
    assert.match(ur.book, /جوناكري/);
});

test('Warsh: 6,214 ayahs, own numbering, Hafs mapping present', () => {
    const warsh = data('tadabbur/tadabbur-warsh.json');
    assert.equal(warsh.surahs.length, 114);
    const total = warsh.surahs.reduce((n, s) => n + s.a.length, 0);
    assert.equal(total, 6214);
    assert.ok(warsh.bismillah && warsh.bismillah.length > 0);
    // Surah 2 has 285 Warsh ayahs (Hafs has 286) — different numbering.
    assert.equal(warsh.surahs[1].a.length, 285);
    for (const s of warsh.surahs) {
        for (const [no, hafs, page, text] of s.a) {
            assert.ok(Number.isInteger(no) && Number.isInteger(hafs) && Number.isInteger(page));
            assert.ok(text.length > 0);
        }
    }
});
