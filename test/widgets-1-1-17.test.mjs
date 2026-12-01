/* Rukn 1.1.17 — widgets, app theme modes, greeting cards (pure libs).
 * Run: node --test test/widgets-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeAppThemeMode, appThemeModeLabel, resolveWidgetShape,
    WIDGET_SHAPES,
} from '../renderer/src/lib/app-themes.js';
import {
    WIDGET_TEMPLATES, getWidgetTemplate, templatesOfType,
    normalizeWidgetConfig, normalizeIqamaMinutes, iqamaAtMs,
    parseSurahAyahs, ayahOfDay, countAyahs, dhikrOfDayIndex,
    flattenAdhkar, khatmahWidgetProgress, widgetSurfaceClass, widgetOpacity,
    DEFAULT_IQAMA_MINUTES,
} from '../renderer/src/lib/widgets.js';
import {
    CARD_DESIGNS, designsForOccasion, getCardDesign, normalizeCardOptions,
    cardFileName, occasionGreeting, EID_DUA,
} from '../renderer/src/lib/greeting-cards.js';

/* ---------- app theme modes ---------- */
test('app theme modes: three modes, night default', () => {
    assert.equal(normalizeAppThemeMode('day'), 'day');
    assert.equal(normalizeAppThemeMode('glass'), 'glass');
    assert.equal(normalizeAppThemeMode('night'), 'night');
    assert.equal(normalizeAppThemeMode('bogus'), 'night');
    assert.equal(normalizeAppThemeMode(undefined), 'night');
    assert.equal(appThemeModeLabel('day'), 'نهاري');
    assert.equal(appThemeModeLabel('glass'), 'زجاج سائل');
});

test('widget shapes: five shapes incl. follow-device', () => {
    assert.deepEqual(WIDGET_SHAPES.map((s) => s.key), ['ink', 'paper', 'transparent', 'glass', 'device']);
    assert.equal(resolveWidgetShape('ink', 'day'), 'ink');
    assert.equal(resolveWidgetShape('device', 'day'), 'paper');
    assert.equal(resolveWidgetShape('device', 'night'), 'ink');
    assert.equal(resolveWidgetShape('device', 'glass'), 'glass');
    assert.equal(resolveWidgetShape('nope', 'night'), 'ink', 'unknown shape falls back to device → ink at night');
});

/* ---------- widget catalog: 18 templates ---------- */
test('widget catalog: 18 templates across 5 types', () => {
    assert.equal(WIDGET_TEMPLATES.length, 18);
    const ids = new Set(WIDGET_TEMPLATES.map((t) => t.id));
    assert.equal(ids.size, 18, 'template ids must be unique');
    for (const type of ['prayer', 'dhikr', 'quran', 'khatmah', 'date']) {
        assert.ok(templatesOfType(type).length > 0, type + ' has templates');
    }
    assert.equal(templatesOfType('prayer').length, 6);
    assert.equal(templatesOfType('dhikr').length, 3);
    assert.equal(templatesOfType('quran').length, 4);
    assert.equal(templatesOfType('khatmah').length, 3);
    assert.equal(templatesOfType('date').length, 2);
    assert.equal(getWidgetTemplate('prayer-hero').type, 'prayer');
    assert.equal(getWidgetTemplate('nope'), null);
});

test('widget config: normalize clamps opacity and defaults', () => {
    const c = normalizeWidgetConfig({ shape: 'glass', opacity: 250, size: 'xl', showIqama: false });
    assert.equal(c.shape, 'glass');
    assert.equal(c.opacity, 100);
    assert.equal(c.size, 'm');
    assert.equal(c.showIqama, false);
    assert.equal(c.followAppColors, true);
    assert.equal(normalizeWidgetConfig({ opacity: 3 }).opacity, 10);
    assert.equal(normalizeWidgetConfig(null).shape, 'device');
    assert.ok(widgetSurfaceClass({ shape: 'glass' }, 'night').includes('wshape-glass'));
    assert.ok(widgetSurfaceClass({ shape: 'device' }, 'day').includes('wshape-paper'));
    assert.equal(widgetOpacity({ opacity: 50 }), 0.5);
});

/* ---------- iqama ---------- */
test('iqama: defaults and offsets', () => {
    assert.deepEqual(DEFAULT_IQAMA_MINUTES, { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 });
    assert.equal(iqamaAtMs(1_000_000, 15), 1_000_000 + 15 * 60000);
    assert.equal(iqamaAtMs(null, 15), null);
    assert.equal(normalizeIqamaMinutes({ fajr: 99, dhuhr: -5 }).fajr, 60);
    assert.equal(normalizeIqamaMinutes({ fajr: 99, dhuhr: -5 }).dhuhr, 0);
    assert.equal(normalizeIqamaMinutes(null).maghrib, 10);
});

/* ---------- ayah of the day ---------- */
const FAKE_QURAN = [
    { Name: 'الفاتحة', Number: 1, Surah: 'بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ (2) الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ (3) الرَّحْمَنِ الرَّحِيمِ' },
    { Name: 'الإخلاص', Number: 112, Surah: 'قُلْ هُوَ اللَّهُ أَحَدٌ (2) اللَّهُ الصَّمَدُ (3) لَمْ يَلِدْ وَلَمْ يُولَدْ (4) وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ' },
];

test('parseSurahAyahs splits on (n) markers', () => {
    assert.equal(parseSurahAyahs(FAKE_QURAN[0].Surah).length, 3);
    assert.equal(parseSurahAyahs('').length, 0);
    assert.equal(countAyahs(FAKE_QURAN), 7);
});

test('ayahOfDay is deterministic, same day same ayah, covers all ayahs', () => {
    const day = new Date('2026-12-01T12:00:00');
    const a = ayahOfDay(FAKE_QURAN, day);
    const b = ayahOfDay(FAKE_QURAN, new Date('2026-12-01T23:00:00'));
    assert.deepEqual(a, b, 'same calendar day (UTC) → same ayah');
    assert.ok(a && a.text && a.surahName && a.ayahNumber >= 1);
    const next = ayahOfDay(FAKE_QURAN, new Date('2026-12-02T12:00:00'));
    assert.notDeepEqual(a, next, 'next day → next ayah in the cycle');
    assert.equal(ayahOfDay([], day), null);
    assert.equal(ayahOfDay(null, day), null);
});

test('dhikrOfDayIndex rotates deterministically', () => {
    const d = new Date('2026-12-01T12:00:00');
    assert.equal(dhikrOfDayIndex(10, d), dhikrOfDayIndex(10, new Date('2026-12-01T20:00:00')));
    assert.equal(dhikrOfDayIndex(0, d), -1);
});

test('flattenAdhkar keeps verbatim text', () => {
    const flat = flattenAdhkar([{ category: 'أذكار الصباح', array: [{ title: 'ت', adhkar: 'سُبْحَانَ اللهِ' }, { title: 'فارغ', adhkar: '' }] }]);
    assert.equal(flat.length, 1);
    assert.equal(flat[0].text, 'سُبْحَانَ اللهِ');
});

test('khatmahWidgetProgress computes percent and pages left', () => {
    assert.equal(khatmahWidgetProgress(null), null);
    const p = khatmahWidgetProgress({ startPage: 1, currentPage: 303, durationDays: 30 });
    assert.equal(p.percent, 50);
    assert.equal(p.pagesLeft, 302);
});

/* ---------- greeting cards ---------- */
test('greeting cards: 6 designs, 3 occasions', () => {
    assert.equal(CARD_DESIGNS.length, 6);
    assert.equal(designsForOccasion('ramadan').length, 2);
    assert.equal(designsForOccasion('fitr').length, 2);
    assert.equal(designsForOccasion('adha').length, 2);
    assert.equal(occasionGreeting('adha'), 'عيد أضحى مبارك');
    assert.ok(EID_DUA.length > 0);
    const o = normalizeCardOptions({ occasion: 'ramadan', designId: 'gold-night', name: '  محمد  ', message: 'x'.repeat(300) });
    assert.equal(o.occasion, 'ramadan');
    assert.equal(o.name, 'محمد');
    assert.ok(o.message.length <= 200);
    assert.ok(o.designId !== 'gold-night', 'design must match the occasion');
    assert.match(cardFileName(o), /^rukn-card-ramadan-\d{4}-\d{2}-\d{2}\.png$/);
    assert.equal(getCardDesign('nope').id, 'gold-night');
});
