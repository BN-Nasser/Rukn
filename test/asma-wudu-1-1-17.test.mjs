/* Rukn 1.1.17 — Asma al-Husna data + wudu/prayer guide data (pure libs).
 * Run: node --test test/asma-wudu-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ASMA_HUSNA, ASMA_AUDIO_URL, nameByNumber, searchNames, nameOfDay,
} from '../renderer/src/lib/asma-husna.js';
import {
    WUDU_STEPS, PRAYER_STEPS, WUDU_NULLS, WUDU_HADITH, PRAYER_RAKAHS,
} from '../renderer/src/lib/wudu-guide.js';

test('asma: exactly 99 names, numbered 1..99, no gaps', () => {
    assert.equal(ASMA_HUSNA.length, 99);
    const nums = ASMA_HUSNA.map((e) => e.number);
    assert.deepEqual(nums, Array.from({ length: 99 }, (_, i) => i + 1));
    for (const e of ASMA_HUSNA) {
        assert.ok(e.name && e.name.length > 1, `name ${e.number}`);
        assert.ok(e.transliteration, `transliteration ${e.number}`);
        assert.ok(e.meaning && e.meaning.length > 3, `meaning ${e.number}`);
        assert.ok(e.meaningEn, `english meaning ${e.number}`);
    }
    assert.equal(nameByNumber(1).name, 'الرَّحْمَنُ');
    assert.equal(nameByNumber(99).name, 'الصَّبُورُ');
    assert.equal(nameByNumber(0), null);
    assert.equal(nameByNumber(100), null);
    assert.equal(ASMA_AUDIO_URL, 'https://islam.hasnats.com/api/asma-ul-husna/audio');
});

test('asma search: Arabic (diacritic-insensitive), transliteration, meaning', () => {
    assert.deepEqual(searchNames('رحمن').map((e) => e.number), [1]);
    assert.deepEqual(searchNames('الرحيم').map((e) => e.number), [2]);
    assert.ok(searchNames('rahmaan').some((e) => e.number === 1));
    assert.ok(searchNames('الملك').some((e) => e.number === 3));
    assert.equal(searchNames('').length, 99);
    assert.equal(searchNames('zzzzzz').length, 0);
});

test('asma nameOfDay rotates deterministically through all 99', () => {
    const a = nameOfDay(new Date('2026-12-01T12:00:00'));
    const b = nameOfDay(new Date('2026-12-01T23:00:00'));
    assert.deepEqual(a, b);
    const c = nameOfDay(new Date('2026-12-02T12:00:00'));
    assert.notDeepEqual(a, c);
    assert.ok(a.number >= 1 && a.number <= 99);
});

test('wudu guide: 9 steps, each with title/detail/kind/icon; hadith attributed', () => {
    assert.equal(WUDU_STEPS.length, 9);
    const ids = new Set(WUDU_STEPS.map((s) => s.id));
    assert.equal(ids.size, 9);
    for (const s of WUDU_STEPS) {
        assert.ok(s.title && s.detail && ['فرض', 'سنة'].includes(s.kind) && s.icon);
    }
    assert.equal(WUDU_STEPS[0].id, 'niyyah');
    assert.equal(WUDU_STEPS[WUDU_STEPS.length - 1].id, 'feet');
    assert.equal(WUDU_HADITH.source, 'صحيح البخاري (135)');
    assert.ok(WUDU_HADITH.text.includes('يَتَوَضَّأَ'));
    assert.ok(WUDU_NULLS.length >= 3);
});

test('prayer guide: 9 positions + rakahs of the five prayers', () => {
    assert.equal(PRAYER_STEPS.length, 9);
    const ids = new Set(PRAYER_STEPS.map((s) => s.id));
    assert.equal(ids.size, 9);
    for (const s of PRAYER_STEPS) {
        assert.ok(s.title && s.detail && s.say && s.icon);
    }
    assert.deepEqual(PRAYER_RAKAHS.map((p) => p.rakahs), [2, 4, 4, 3, 4]);
    assert.equal(PRAYER_RAKAHS[0].sunnah, 'ركعتان قبل الفرض');
    assert.equal(PRAYER_RAKAHS[3].name, 'المغرب');
});
