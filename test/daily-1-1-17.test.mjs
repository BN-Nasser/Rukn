/* Rukn 1.1.17 — آية اليوم / حديث اليوم + أدعية المناسبات.
 * Pure logic tests: the shared daily source (renderer/src/lib/daily.js),
 * the bundled hadith dataset, the Hisn occasion coverage, and the daily
 * background-schedule event. No Electron, no DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DAILY_ROUTE,
    OCCASIONS,
    dailyReminderEnabled,
    dayOfYear,
    flattenAyahs,
    getDailyAyah,
    getDailyHadith,
    getDailyPair,
    groupHisnByOccasion,
    hadithList,
    localDateKey,
    occasionOfChapter,
    shareTextForAyah,
    shareTextForHadith,
} from '../renderer/src/lib/daily.js';
import { buildBackgroundSchedule } from '../renderer/src/lib/background-schedule.js';
/* The Home card / widget / Widget Studio path — must read the same
 * shared daily source as the Adhkar page (see test below). */
import { ayahOfDay } from '../renderer/src/lib/widgets.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

const quran = readJson('resources/data/quran.json');
const hadithData = readJson('resources/data/daily-hadith.json');
const hisn = readJson('resources/data/hisnmuslim.json');

test('dayOfYear / localDateKey', () => {
    assert.equal(dayOfYear(new Date(2026, 0, 1)), 1);
    assert.equal(dayOfYear(new Date(2026, 11, 31)), 365);
    assert.equal(localDateKey(new Date(2026, 11, 1)), '2026-12-01');
});

test('flattenAyahs: the whole Quran, verbatim, in order', () => {
    const all = flattenAyahs(quran);
    assert.equal(all.length, 6236);
    assert.equal(all[0].surah, 1);
    assert.equal(all[0].ayah, 1);
    /* Uthmani text uses combining marks (e.g. U+06E1) — compare the
     * bare letters, not the exact diacritic codepoints. */
    const bare = (t) => [...String(t).replace(/ٱ/g, 'ا')].filter((c) => {
        const cp = c.codePointAt(0);
        return !((cp >= 0x064B && cp <= 0x0652) || (cp >= 0x0670 && cp <= 0x06ED));
    }).join('');
    assert.equal(bare(all[0].text), 'بسم الله الرحمن الرحيم');
    assert.equal(all[0].surahName, 'الفاتحة');
    assert.equal(all[all.length - 1].surah, 114);
    assert.equal(all[all.length - 1].ayah, 6);
});

test('getDailyAyah: deterministic, same ayah everywhere on the same day', () => {
    const d = new Date(2026, 11, 1);
    const a = getDailyAyah(quran, d);
    assert.deepEqual(getDailyAyah(quran, new Date(2026, 11, 1)), a);
    assert.ok(a.surah >= 1 && a.surah <= 114);
    assert.ok(a.text.length > 0);
    /* A fresh ayah every day of the year (rotation never repeats
     * within one year: 365 distinct picks). */
    const seen = new Set();
    for (let i = 0; i < 365; i++) {
        const day = getDailyAyah(quran, new Date(2026, 0, 1 + i));
        seen.add(day.surah + ':' + day.ayah);
    }
    assert.equal(seen.size, 365);
});

test('one verse of the day everywhere: Adhkar page, Home card, widget and daily pair agree', () => {
    /* Every consumer of "آية اليوم" over the bundled Quran must show
     * the SAME verse on the same date: the Adhkar daily section
     * (getDailyAyah / getDailyPair), the Home card + widget windows +
     * Widget Studio (ayahOfDay in widgets.js), and the daily
     * notification (getDailyPair in notifications.service). Regression
     * test: before the 1.1.17 fix the widget path picked its own verse
     * (2026-12-01: 17:56) while the Adhkar page showed 3:43. */
    const dates = [
        new Date(2026, 0, 1, 12, 0, 0),
        new Date(2026, 5, 15, 8, 0, 0),
        new Date(2026, 11, 1, 12, 0, 0),
        new Date(2026, 11, 2, 23, 30, 0),
        new Date(2026, 11, 31, 6, 0, 0),
    ];
    for (const d of dates) {
        const fromDaily = getDailyAyah(quran, d);
        const fromWidgets = ayahOfDay(quran, d);
        const fromPair = getDailyPair(quran, hadithData, d).ayah;
        const key = `${d.toISOString().slice(0, 10)}`;
        assert.equal(fromWidgets.surahNumber, fromDaily.surah, key + ': Home/widget surah must match Adhkar surah');
        assert.equal(fromWidgets.ayahNumber, fromDaily.ayah, key + ': Home/widget ayah must match Adhkar ayah');
        assert.equal(fromWidgets.text, fromDaily.text, key + ': Home/widget text must match Adhkar text');
        assert.equal(fromWidgets.ref, `سورة ${fromDaily.surahName} — الآية ${fromDaily.ayah}`, key + ': ref');
        assert.deepEqual(fromPair, fromDaily, key + ': daily pair ayah must match getDailyAyah');
    }
    /* The verse actually changes day to day (not stuck on one ayah). */
    assert.notDeepEqual(
        ayahOfDay(quran, new Date(2026, 11, 1, 12, 0, 0)),
        ayahOfDay(quran, new Date(2026, 11, 2, 12, 0, 0)),
    );
});

test('daily hadith dataset: 30 Nawawi hadiths, verbatim, fully attributed', () => {
    const list = hadithList(hadithData);
    assert.equal(list.length, 30);
    assert.equal(hadithData.collection, 'الأربعون النووية');
    const texts = new Set();
    for (const h of list) {
        assert.ok(Number.isInteger(h.id) && Number.isInteger(h.nawawi), 'id/nawawi');
        assert.ok(h.narrator && h.narrator.length > 2, 'narrator');
        assert.ok(h.text && h.text.length >= 10, 'verbatim text');
        assert.ok(h.source && h.source.includes('رواه'), 'source: ' + h.source);
        assert.ok(h.grade && h.grade.length > 0, 'grade');
        texts.add(h.text);
    }
    assert.equal(texts.size, 30, 'no duplicate hadith text');
    assert.deepEqual(list.map((h) => h.nawawi),
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 25, 26, 27, 28, 29, 30, 31]);
});

test('getDailyHadith: one per day of the month, rotating', () => {
    assert.equal(getDailyHadith(hadithData, new Date(2026, 11, 1)).nawawi, 1);
    assert.equal(getDailyHadith(hadithData, new Date(2026, 11, 30)).nawawi, 31);
    /* Day 31 wraps back to hadith 1 (months with 31 days). */
    assert.equal(getDailyHadith(hadithData, new Date(2026, 0, 31)).nawawi, 1);
    assert.deepEqual(
        getDailyHadith(hadithData, new Date(2026, 11, 15)),
        getDailyHadith(hadithData, new Date(2026, 0, 15)),
    );
});

test('getDailyPair + share texts carry the reference', () => {
    const pair = getDailyPair(quran, hadithData, new Date(2026, 11, 1));
    assert.equal(pair.dateKey, '2026-12-01');
    assert.ok(pair.ayah && pair.hadith);
    const ayahText = shareTextForAyah(pair.ayah);
    assert.ok(ayahText.includes(pair.ayah.text));
    assert.ok(ayahText.includes('سورة ' + pair.ayah.surahName));
    const hadithText = shareTextForHadith(pair.hadith);
    assert.ok(hadithText.includes(pair.hadith.text));
    assert.ok(hadithText.includes(pair.hadith.source));
    assert.ok(hadithText.includes(pair.hadith.narrator));
});

test('daily reminder switch defaults to ON', () => {
    assert.equal(dailyReminderEnabled(undefined), true);
    assert.equal(dailyReminderEnabled({}), true);
    assert.equal(dailyReminderEnabled({ daily_reminder: true }), true);
    assert.equal(dailyReminderEnabled({ daily_reminder: false }), false);
});

test('occasions: every Hisn chapter (1..132) in exactly one occasion', () => {
    const seen = new Map();
    for (const o of OCCASIONS) {
        for (const id of o.chapterIds) {
            assert.ok(!seen.has(id), 'chapter ' + id + ' in two occasions');
            seen.set(id, o.id);
        }
    }
    const hisnIds = hisn.map((c) => Number(c.id)).sort((a, b) => a - b);
    assert.deepEqual(hisnIds, Array.from({ length: 132 }, (_, i) => i + 1));
    assert.deepEqual([...seen.keys()].sort((a, b) => a - b), hisnIds);
    assert.equal(occasionOfChapter(96).id, 'travel');
    assert.equal(occasionOfChapter(69).id, 'food');
    assert.equal(occasionOfChapter(34).id, 'difficulty');
});

test('groupHisnByOccasion: all chapters grouped, none dropped', () => {
    const groups = groupHisnByOccasion(hisn);
    assert.equal(groups.length, OCCASIONS.length);
    assert.equal(groups.reduce((n, g) => n + g.chapters.length, 0), 132);
    const travel = groups.find((g) => g.id === 'travel');
    assert.equal(travel.chapters.length, 11);
    assert.ok(travel.chapters.every((c) => c.audio), 'every travel chapter has audio');
    /* A chapter id the map does not know lands in "أدعية أخرى" —
     * never silently dropped. */
    const extra = groupHisnByOccasion([...hisn, { id: 999, category: 'دعاء تجريبي', array: [], audio: '' }]);
    assert.equal(extra[extra.length - 1].id, 'other');
    assert.equal(extra[extra.length - 1].chapters.length, 1);
});

test('background schedule: daily event armed when enabled, absent when off', () => {
    const nowMs = new Date(2026, 11, 2, 6, 0, 0).getTime(); /* before 08:00 */
    const base = {
        notifications_adhan: false,
        notifications_adhkar: false,
        kahf_reminder: false,
        mulk_reminder: false,
        popup_notifications: { enabled: false },
    };
    const on = buildBackgroundSchedule({
        settings: { ...base, daily_reminder: true, daily_reminder_time: '08:00' },
        plan: null, days: [], nowMs,
    });
    const daily = on.filter((e) => e.key === 'daily');
    assert.equal(daily.length, 1);
    assert.equal(daily[0].kind, 'daily');
    assert.equal(daily[0].route, DAILY_ROUTE);
    assert.equal(daily[0].notifyOs, true);
    assert.equal(daily[0].quiet, true);
    assert.equal(daily[0].title, 'آية اليوم وحديث اليوم');
    const off = buildBackgroundSchedule({
        settings: { ...base, daily_reminder: false, daily_reminder_time: '08:00' },
        plan: null, days: [], nowMs,
    });
    assert.equal(off.filter((e) => e.key === 'daily').length, 0);
});
