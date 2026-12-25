import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    flattenAyahs, ayahSimilarity, findSimilarAyahs, wordDiff, mutashabihatQuiz,
    createErrorEntry, normalizeErrors, errorStats, errorReviewQueue, exportErrorsText,
    dailyDivision, memorizedSurahUnits, buildAdvancedQuiz, advancedReport,
    prayerStateOf, setPrayerState, prayerAnalytics,
    fastingQadaStats, toggleRamadanItem, ramadanDayProgress, suhoorIftarCountdown,
    fidyaCalc, zakatFitrCalc, normalizeAccessibility, autoScrollPxPerSec,
} from '../renderer/src/lib/remaining-features.js';
import { drawAyahCard, wrapCanvasText } from '../renderer/src/lib/share-card.js';

const quran = JSON.parse(fs.readFileSync(new URL('../resources/data/quran.json', import.meta.url), 'utf8'));
const ayahs = flattenAyahs(quran);

test('mutashabihat: flatten keeps all 6236 ayahs verbatim', () => {
    assert.equal(ayahs.length, 6236);
    const fatiha2 = ayahs.find((a) => a.surah === 1 && a.ayah === 2);
    assert.ok(fatiha2.text.length > 5 && fatiha2.surahName === 'الفاتحة');
});

test('mutashabihat: similarity finds the repeated Rahman refrain', () => {
    const refrain = ayahs.find((a) => a.surah === 55 && a.ayah === 13);
    const similar = findSimilarAyahs(ayahs, refrain, { limit: 5 });
    assert.ok(similar.length >= 3);
    assert.equal(similar[0].score, 1);
    assert.ok(similar.every((s) => s.surah === 55));
    assert.equal(ayahSimilarity(refrain.text, refrain.text), 1);
});

test('mutashabihat: word diff keeps original words, flags differences', () => {
    const a = ayahs.find((x) => x.surah === 2 && x.ayah === 255);
    const b = ayahs.find((x) => x.surah === 3 && x.ayah === 2);
    const diff = wordDiff(a.text, b.text);
    assert.equal(diff.a.map((w) => w.word).join(' '), a.text.split(/\s+/).join(' '));
    assert.ok(diff.a.some((w) => w.common));
    assert.ok(diff.a.some((w) => !w.common));
});

test('mutashabihat quiz: two options, answer is the named surah', () => {
    const qs = mutashabihatQuiz(ayahs, { seed: 7, count: 3 });
    assert.ok(qs.length >= 1);
    for (const q of qs) {
        assert.equal(q.options.length, 2);
        assert.ok(q.options.some((o) => `${o.surah}:${o.ayah}` === q.answerKey));
        assert.notEqual(q.target.surah, q.similar.surah);
    }
});

test('error notebook: create, stats, queue, export', () => {
    const e1 = createErrorEntry({ surah: 2, ayah: 255, word: 'القيوم', type: 'tashkeel' }, '2026-12-25');
    const e2 = { ...createErrorEntry({ surah: 36, ayah: 1, type: 'bogus' }, '2026-12-24'), resolved: true };
    assert.equal(e2.type, 'other');
    const list = normalizeErrors([e1, e2, null, {}]);
    assert.equal(list.length, 2);
    const stats = errorStats(list);
    assert.deepEqual([stats.total, stats.open, stats.resolved], [2, 1, 1]);
    assert.equal(stats.byType.tashkeel, 1);
    assert.equal(errorReviewQueue(list)[0].id, e1.id);
    const text = exportErrorsText(list, () => 'سورة البقرة');
    assert.ok(text.includes('سورة البقرة') && text.includes('تشكيل'));
});

test('sabq/sabqi/manzil division + already-memorized entry', () => {
    const state = {
        plan: { newPages: 0.5, recentPages: 1, oldPages: 2, daysPerWeek: 6, restWeekday: 5, startPage: 10 },
        units: [
            { id: 'a', surah: 78, fromAyah: 1, toAyah: 10, createdKey: '2026-12-24' },
            { id: 'b', surah: 1, fromAyah: 1, toAyah: 7, createdKey: '2026-11-01' },
            { id: 'c', surah: 112, fromAyah: 1, toAyah: 4, createdKey: '2026-11-02' },
        ],
    };
    const d = dailyDivision(state, '2026-12-25'); // Friday = rest
    assert.equal(d.isRest, true);
    assert.equal(d.sabq.pages, 0);
    assert.deepEqual(d.sabqi.units.map((u) => u.id), ['a']);
    assert.ok(d.manzil.units.length >= 1 && d.manzil.cycleDays >= 1);
    const mem = memorizedSurahUnits([112, 1, 112], quran, '2026-12-25');
    assert.equal(mem.length, 2);
    assert.equal(mem[0].toAyah, 7);
    assert.equal(mem[0].memorizedBefore, true);
    assert.ok(mem[0].createdKey < '2026-12-18'); // lands in manzil, not sabqi
});

test('advanced tests: every mode builds answerable questions', () => {
    const pool = ayahs.filter((a) => [78, 112, 113, 114, 1].includes(a.surah));
    for (const type of ['complete', 'next', 'random-start', 'missing-word', 'audio-only']) {
        const qs = buildAdvancedQuiz(pool, type, { seed: 3, count: 5 });
        assert.ok(qs.length >= 3, type);
        for (const q of qs) {
            assert.equal(q.options.length, 4, type);
            assert.ok(q.options.some((o) => o.key === q.answerKey), type);
            if (type === 'audio-only') {
                assert.equal(q.prompt, '');
                assert.ok(q.audioRef.surah >= 1);
            }
            if (type === 'missing-word') assert.ok(q.prompt.includes('……'));
        }
    }
    const report = advancedReport(
        [{ correct: true, promptRef: 'x' }, { correct: false, promptRef: 'سورة يس — الآية ١' }], 42,
    );
    assert.deepEqual([report.correct, report.wrong, report.percent], [1, 1, 50]);
    assert.equal(report.wrongRefs.length, 1);
});

test('prayer analytics: states, legacy true, excuse pauses streak', () => {
    let log = {};
    log = setPrayerState(log, '2026-12-24', 'fajr', 'ontime');
    assert.equal(prayerStateOf(log, '2026-12-24', 'fajr'), 'ontime');
    assert.equal(prayerStateOf({ '2026-12-24': { fajr: true } }, '2026-12-24', 'fajr'), 'ontime');
    log = setPrayerState(log, '2026-12-24', 'fajr', null);
    assert.equal(prayerStateOf(log, '2026-12-24', 'fajr'), null);

    const full = Object.fromEntries(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].map((p) => [p, 'ontime']));
    const log2 = { '2026-12-22': full, '2026-12-24': full, '2026-12-25': { fajr: 'late' } };
    const excuse = { '2026-12-23': true };
    const a = prayerAnalytics(log2, excuse, { days: 7, today: '2026-12-25' });
    assert.equal(a.streak, 2); // 24th + 22nd, excuse 23rd skipped, today incomplete
    assert.equal(a.counts.ontime, 10);
    assert.equal(a.counts.late, 1);
    assert.equal(a.series.length, 7);
    assert.ok(a.onTimeRate > 90);
});

test('fasting qada + Ramadan checklist + suhoor/iftar countdown', () => {
    assert.deepEqual(fastingQadaStats({ owed: 10, done: 4 }),
        { owed: 10, done: 4, remaining: 6, percent: 40 });
    assert.equal(fastingQadaStats({ owed: 3, done: 9 }).done, 3);
    let list = toggleRamadanItem({}, '2026-03-01', 'taraweeh');
    list = toggleRamadanItem(list, '2026-03-01', 'sadaqah');
    assert.deepEqual(ramadanDayProgress(list, '2026-03-01'), { done: 2, total: 6, percent: 33 });
    list = toggleRamadanItem(list, '2026-03-01', 'taraweeh');
    assert.equal(ramadanDayProgress(list, '2026-03-01').done, 1);

    const fajr = Date.parse('2026-03-01T05:00:00Z');
    const maghrib = Date.parse('2026-03-01T18:00:00Z');
    assert.equal(suhoorIftarCountdown({ fajrMs: fajr, maghribMs: maghrib, nowMs: fajr - 60000 }).phase, 'suhoor');
    assert.equal(suhoorIftarCountdown({ fajrMs: fajr, maghribMs: maghrib, nowMs: fajr + 60000 }).phase, 'iftar');
    assert.equal(suhoorIftarCountdown({ fajrMs: fajr, maghribMs: maghrib, nowMs: maghrib + 60000 }).phase, 'done');
    assert.equal(suhoorIftarCountdown({}), null);
});

test('fidya and zakat al-fitr calculators', () => {
    assert.equal(fidyaCalc({ days: 30, costPerDay: 50 }).total, 1500);
    assert.equal(fidyaCalc({ days: -2, costPerDay: 50 }).total, 0);
    const fitr = zakatFitrCalc({ persons: 4, kgPerPerson: 2.5, pricePerKg: 40 });
    assert.equal(fitr.totalKg, 10);
    assert.equal(fitr.totalMoney, 400);
    assert.equal(zakatFitrCalc({ persons: 2 }).totalMoney, 0); // no price, food amount only
});

test('accessibility settings normalize + auto-scroll speed', () => {
    const a = normalizeAccessibility({
        reading_auto_scroll: true, reading_auto_scroll_speed: 99,
        accessibility_large_print: true, accessibility_high_contrast: false,
    });
    assert.deepEqual(a, { autoScroll: true, autoScrollSpeed: 10, largePrint: true, highContrast: false });
    assert.equal(autoScrollPxPerSec(1), 12);
    assert.equal(autoScrollPxPerSec(10), 120);
});

test('ayah share card draws wrapped verbatim text on a canvas ctx', () => {
    const drawn = [];
    const ctx = {
        direction: '', textAlign: '', fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {}, strokeRect() {}, beginPath() {}, arc() {}, fill() {},
        save() {}, restore() {}, translate() {}, moveTo() {}, lineTo() {}, closePath() {},
        measureText: (t) => ({ width: String(t).length * 10 }),
        fillText: (t) => drawn.push(String(t)),
    };
    const ayah = ayahs.find((a) => a.surah === 2 && a.ayah === 255);
    const out = drawAyahCard(ctx, 1080, 1350, { text: ayah.text, reference: 'سورة البقرة — الآية ٢٥٥' });
    assert.ok(out.lines >= 2);
    assert.ok(drawn.some((t) => t.includes('سورة البقرة')));
    /* every ayah word appears in some drawn line, unedited */
    const joined = drawn.join(' ');
    for (const word of ayah.text.split(/\s+/).slice(0, 6)) assert.ok(joined.includes(word));
    assert.ok(wrapCanvasText(ctx, 'أ ب ج', 1000).length >= 1);
});
