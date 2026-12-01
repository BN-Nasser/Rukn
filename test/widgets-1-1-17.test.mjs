/* Rukn 1.1.17 — widgets, app theme modes, greeting cards (pure libs).
 * Run: node --test test/widgets-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDailyAyah } from '../renderer/src/lib/daily.js';
import {
    normalizeAppThemeMode, appThemeModeLabel, resolveWidgetShape,
    WIDGET_SHAPES,
} from '../renderer/src/lib/app-themes.js';
import {
    WIDGET_TEMPLATES, getWidgetTemplate, templatesOfType,
    normalizeWidgetConfig, normalizeIqamaMinutes, iqamaAtMs,
    parseSurahAyahs, ayahOfDay, countAyahs, dhikrOfDayIndex,
    flattenAdhkar, khatmahWidgetProgress, widgetSurfaceClass, widgetOpacity,
    DEFAULT_IQAMA_MINUTES, toEasternDigits, formatDigits,
    livingSkySegment, normalizeSmartRules, resolveSmartWidget, DEFAULT_SMART_RULES,
    getHijriParts, daysUntilHijri, nextOccasion, ramadanStatus, moonPhaseLabel,
    lastThirdStartMs, normalizePrayerTracker, toggleTrackedPrayer, trackerWeek,
    trackerStreak, resolveAyah, parseSavedAyahId, myAyahOfDay, dailyPick,
    formatClock, qiblaBearing, kaabaDistanceKm,
    SPIRITUAL_THEMES, getSpiritualTheme, WIDGET_PATTERNS, WIDGET_FRAMES,
} from '../renderer/src/lib/widgets.js';
import {
    CARD_DESIGNS, designsForOccasion, getCardDesign, normalizeCardOptions,
    cardFileName, occasionGreeting, EID_DUA,
} from '../renderer/src/lib/greeting-cards.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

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

/* ---------- widget catalog: 20 templates (design brief §4) ---------- */
test('widget catalog: 20 templates across 5 types', () => {
    assert.equal(WIDGET_TEMPLATES.length, 20);
    const ids = new Set(WIDGET_TEMPLATES.map((t) => t.id));
    assert.equal(ids.size, 20, 'template ids must be unique');
    assert.equal(templatesOfType('prayer').length, 6);
    assert.equal(templatesOfType('quran').length, 6);
    assert.equal(templatesOfType('khatmah').length, 3);
    assert.equal(templatesOfType('date').length, 3);
    assert.equal(templatesOfType('night').length, 2);
    assert.equal(getWidgetTemplate('prayer-next').type, 'prayer');
    assert.equal(getWidgetTemplate('smart-widget').type, 'night');
    assert.equal(getWidgetTemplate('nope'), null);
    for (const t of WIDGET_TEMPLATES) {
        assert.ok(t.label && t.desc && t.size, t.id + ' has label/desc/size');
    }
});

test('widget config: normalize clamps opacity and defaults, patterns/frames/digits', () => {
    const c = normalizeWidgetConfig({ shape: 'glass', opacity: 250, size: 'xl', showIqama: false, pattern: 'girih', frame: 'mihrab', digits: 'eastern', hour12: false });
    assert.equal(c.shape, 'glass');
    assert.equal(c.opacity, 100);
    assert.equal(c.size, 'm');
    assert.equal(c.showIqama, false);
    assert.equal(c.followAppColors, true);
    assert.equal(c.pattern, 'girih');
    assert.equal(c.frame, 'mihrab');
    assert.equal(c.digits, 'eastern');
    assert.equal(c.hour12, false);
    assert.equal(normalizeWidgetConfig({ opacity: 3 }).opacity, 10);
    assert.equal(normalizeWidgetConfig({ pattern: 'nope' }).pattern, 'none');
    assert.equal(normalizeWidgetConfig(null).shape, 'device');
    assert.ok(widgetSurfaceClass({ shape: 'glass' }, 'night').includes('wshape-glass'));
    assert.ok(widgetSurfaceClass({ shape: 'device' }, 'day').includes('wshape-paper'));
    assert.ok(widgetSurfaceClass({ pattern: 'khatim', frame: 'star' }, 'night').includes('wpattern-khatim'));
    assert.equal(widgetOpacity({ opacity: 50 }), 0.5);
});

test('spiritual themes: 9 named presets', () => {
    assert.equal(SPIRITUAL_THEMES.length, 9);
    assert.equal(getSpiritualTheme('sakina').label, 'سكينة');
    assert.equal(getSpiritualTheme('nur').family, 'gold');
    assert.equal(getSpiritualTheme('nope'), null);
    assert.ok(WIDGET_PATTERNS.some((p) => p.key === 'khatim'));
    assert.ok(WIDGET_FRAMES.some((f) => f.key === 'mihrab'));
});

test('digits: eastern conversion', () => {
    assert.equal(toEasternDigits('12:34'), '١٢:٣٤');
    assert.equal(formatDigits('50%', 'eastern'), '٥٠%');
    assert.equal(formatDigits('50%', 'western'), '50%');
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

/* ---------- living sky + smart rotation ---------- */
test('living sky follows current prayer', () => {
    assert.equal(livingSkySegment({ currentPrayer: 'asr' }), 'asr');
    assert.equal(livingSkySegment({ currentPrayer: 'none', nextPrayer: 'sunrise' }), 'fajr');
    assert.equal(livingSkySegment({ currentPrayer: 'none', nextPrayer: 'isha' }), 'isha');
    assert.equal(livingSkySegment(null), 'dhuhr');
});

test('smart widget: rules resolve by segment, Ramadan and Friday win', () => {
    assert.deepEqual(DEFAULT_SMART_RULES.fajr, 'adhkar-morning');
    assert.equal(normalizeSmartRules({ fajr: 'ayah-day', bogus: 'x' }).fajr, 'ayah-day');
    assert.equal(normalizeSmartRules({ fajr: 'bogus-kind' }).fajr, 'adhkar-morning');
    const fri = resolveSmartWidget({ now: new Date('2026-12-04T09:00:00'), prayer: { currentPrayer: 'fajr', nextPrayer: 'sunrise' }, hijriMonth: 8 });
    assert.equal(fri.segment, 'friday');
    assert.equal(fri.kind, 'kahf');
    const ram = resolveSmartWidget({ now: new Date('2026-12-01T12:00:00'), prayer: { currentPrayer: 'dhuhr' }, hijriMonth: 9 });
    assert.equal(ram.segment, 'ramadan');
    const eve = resolveSmartWidget({ now: new Date('2026-12-01T17:00:00'), prayer: { currentPrayer: 'asr', nextPrayer: 'maghrib' }, hijriMonth: 8 });
    assert.equal(eve.kind, 'adhkar-evening');
});

/* ---------- hijri occasions ---------- */
test('hijri parts and occasions use the Intl Islamic calendar', () => {
    const h = getHijriParts(new Date('2026-12-01T12:00:00'));
    assert.ok(h && h.month >= 1 && h.month <= 12 && h.day >= 1 && h.day <= 30, 'hijri parts parse, got ' + JSON.stringify(h));
    const next = nextOccasion(new Date('2026-12-01T12:00:00'));
    assert.ok(next && next.daysLeft >= 0 && next.daysLeft < 400, 'next occasion within a year');
    assert.ok(['ramadan', 'eid-fitr', 'arafah', 'eid-adha', 'ashura'].includes(next.key));
    const ram = ramadanStatus(new Date('2026-12-01T12:00:00'));
    assert.equal(typeof ram.inRamadan, 'boolean');
    assert.ok(ram.daysUntilRamadan >= 0 && ram.daysUntilRamadan < 400);
    assert.equal(moonPhaseLabel(15), 'بدر');
    assert.equal(moonPhaseLabel(1), 'محاق');
    assert.equal(daysUntilHijri(9, 1, new Date('2026-12-01T12:00:00')), ram.daysUntilRamadan);
});

test('last third of the night starts at maghrib + 2/3 of the night', () => {
    const maghrib = Date.UTC(2026, 11, 1, 17, 0);
    const fajr = Date.UTC(2026, 11, 2, 5, 0);
    const start = lastThirdStartMs(maghrib, fajr);
    assert.equal(start, maghrib + ((fajr - maghrib) * 2) / 3);
    assert.equal(lastThirdStartMs(fajr, maghrib), null);
});

test('formatClock honours digits and 12/24h; qibla bearing and distance', () => {
    const ms = Date.UTC(2026, 11, 1, 13, 5);
    const western12 = formatClock(ms, { hour12: true, digits: 'western' });
    assert.match(western12, /1:05/);
    assert.match(western12, /PM/);
    assert.equal(formatClock(ms, { hour12: false, digits: 'western' }), '13:05');
    assert.match(formatClock(ms, { hour12: true, digits: 'eastern' }), /١:٠٥/);
    assert.equal(formatClock(null), '');
    /* Cairo → Kaaba is roughly south-east (~136°), ~1,280 km. */
    const bearing = qiblaBearing(30.0444, 31.2357);
    assert.ok(bearing > 120 && bearing < 150, 'Cairo qibla bearing, got ' + bearing);
    const dist = kaabaDistanceKm(30.0444, 31.2357);
    assert.ok(dist > 1100 && dist < 1450, 'Cairo→Kaaba distance, got ' + dist);
    assert.equal(qiblaBearing(NaN, 31), null);
    assert.equal(kaabaDistanceKm(30, NaN), null);
});

/* ---------- prayer tracker ---------- */
test('prayer tracker: toggle, week grid, streak', () => {
    let t = normalizePrayerTracker({ days: { '2026-12-01': ['fajr', 'bogus'], 'bad-date': ['fajr'] } });
    assert.deepEqual(t.days['2026-12-01'], ['fajr']);
    assert.equal(t.days['bad-date'], undefined);
    t = toggleTrackedPrayer(t, '2026-12-01', 'dhuhr');
    assert.deepEqual([...t.days['2026-12-01']].sort(), ['dhuhr', 'fajr']);
    t = toggleTrackedPrayer(t, '2026-12-01', 'fajr');
    assert.deepEqual(t.days['2026-12-01'], ['dhuhr']);
    const week = trackerWeek(t, new Date('2026-12-01T12:00:00'));
    assert.equal(week.length, 7);
    assert.equal(week[6].dateStr, '2026-12-01');
    assert.equal(week[6].done, 1);
    const full = { days: { '2026-12-01': ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'], '2026-11-30': ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] } };
    assert.equal(trackerStreak(full, new Date('2026-12-01T12:00:00')), 2);
    assert.equal(trackerStreak({ days: {} }, new Date('2026-12-01T12:00:00')), 0);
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

test('ayahOfDay is the ONE daily source: same ayah as lib/daily.js getDailyAyah', () => {
    const quran = readJson('resources/data/quran.json');
    /* Home screen, Adhkar daily section and every widget must show the
     * SAME آية اليوم on the same day — five dates, both paths. */
    for (const iso of ['2026-01-01', '2026-06-15', '2026-12-01', '2026-12-31', '2027-02-28']) {
        const d = new Date(iso + 'T12:00:00');
        const a = ayahOfDay(quran, d);
        const b = getDailyAyah(quran, d);
        assert.ok(a && b, `both paths return an ayah on ${iso}`);
        assert.equal(a.surahNumber, b.surah);
        assert.equal(a.ayahNumber, b.ayah);
        assert.equal(a.surahName, b.surahName);
        assert.equal(a.text, b.text);
    }
    /* Determinism: same local day → same ayah; next day → next ayah. */
    const day = new Date(2026, 11, 1, 12);
    assert.deepEqual(ayahOfDay(quran, day), ayahOfDay(quran, new Date(2026, 11, 1, 23)));
    assert.notDeepEqual(ayahOfDay(quran, day), ayahOfDay(quran, new Date(2026, 11, 2, 12)));
    assert.equal(ayahOfDay([], day), null);
    assert.equal(ayahOfDay(null, day), null);
    assert.equal(ayahOfDay(quran, new Date('invalid')), null);
});

test('resolveAyah + saved-ayah ids + myAyahOfDay', () => {
    const r = resolveAyah(FAKE_QURAN, 112, 2);
    assert.equal(r.text, 'اللَّهُ الصَّمَدُ');
    assert.equal(resolveAyah(FAKE_QURAN, 112, 99), null);
    assert.deepEqual(parseSavedAyahId('ayah:112:2'), { surah: 112, ayah: 2 });
    assert.deepEqual(parseSavedAyahId('3:5'), { surah: 3, ayah: 5 });
    assert.equal(parseSavedAyahId('hello'), null);
    const mine = myAyahOfDay({ bookmarkIds: ['ayah-112-2', 'ayah-1-2'], surahs: FAKE_QURAN, date: new Date('2026-12-01T12:00:00') });
    assert.ok(mine && mine.text);
    assert.equal(myAyahOfDay({ surahs: FAKE_QURAN }), null);
});

test('resolveAyah against the REAL quran.json: Al-Fatiha Basmalah is ayah 1', () => {
    const quran = readJson('resources/data/quran.json');
    /* The Surah string for Al-Fatiha lacks the Basmalah, so the old
     * (n)-marker split returned ayah 2's text labeled as ayah 1 and
     * counted 6235 ayahs. Resolution now goes through flattenAyahs
     * (Array_Verses) — the same path lib/daily.js uses. */
    assert.equal(countAyahs(quran), 6236);
    /* Bare letters: strip diacritics + dagger alef (U+0670) the way
     * the daily test does, plus the maddah (U+0653) so «الٓمٓ» reads «الم». */
    const bare = (t) => [...String(t).replace(/ٱ/g, 'ا')].filter((c) => {
        const cp = c.codePointAt(0);
        return !((cp >= 0x064B && cp <= 0x065F) || (cp >= 0x0670 && cp <= 0x06ED));
    }).join('');
    const first = resolveAyah(quran, 1, 1);
    assert.ok(first);
    assert.equal(first.surahName, 'الفاتحة');
    assert.equal(first.ayahNumber, 1);
    assert.equal(bare(first.text), 'بسم الله الرحمن الرحيم');
    assert.notEqual(bare(first.text), 'الحمد لله رب العلمين', 'ayah 1 must be the Basmalah, not ayah 2');
    const second = resolveAyah(quran, 1, 2);
    assert.equal(second.ayahNumber, 2);
    assert.ok(bare(second.text).startsWith('الحمد لله رب'), 'ayah 2 is Al-Hamd, got ' + bare(second.text));
    assert.equal(bare(resolveAyah(quran, 2, 1).text), 'الم');
    assert.ok(bare(resolveAyah(quran, 2, 255).text).startsWith('الله لا إله إلا هو الحي القيوم'), 'Ayat al-Kursi');
    assert.equal(bare(resolveAyah(quran, 114, 1).text), 'قل أعوذ برب الناس');
    assert.equal(resolveAyah(quran, 1, 8), null, 'Al-Fatiha has 7 ayahs');
    assert.equal(resolveAyah(quran, 115, 1), null);
    /* Saved-ayah path: a bookmark of 1:1 resolves to the Basmalah. */
    const mine = myAyahOfDay({ bookmarkIds: ['ayah-1-1'], surahs: quran, date: new Date('2026-12-01T12:00:00') });
    assert.ok(mine);
    assert.equal(mine.ayahNumber, 1);
    assert.equal(bare(mine.text), 'بسم الله الرحمن الرحيم');
});

test('dhikrOfDayIndex rotates deterministically', () => {
    const d = new Date('2026-12-01T12:00:00');
    assert.equal(dhikrOfDayIndex(10, d), dhikrOfDayIndex(10, new Date('2026-12-01T20:00:00')));
    assert.equal(dhikrOfDayIndex(0, d), -1);
});

test('flattenAdhkar keeps verbatim text; dailyPick rotates', () => {
    const flat = flattenAdhkar([{ category: 'أذكار الصباح', array: [{ title: 'ت', adhkar: 'سُبْحَانَ اللهِ' }, { title: 'فارغ', adhkar: '' }] }]);
    assert.equal(flat.length, 1);
    assert.equal(flat[0].text, 'سُبْحَانَ اللهِ');
    assert.equal(dailyPick(['a', 'b', 'c'], new Date('2026-12-01T12:00:00')), dailyPick(['a', 'b', 'c'], new Date('2026-12-01T20:00:00')));
    assert.equal(dailyPick([], new Date()), null);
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
