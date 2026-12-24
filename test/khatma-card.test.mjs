/* «كارت الختمة الحالية» — Home card + desktop widget model.
 * Exact surah/ayah/page endpoints come from the bundled mushaf index
 * and quran dataset; schedule/awrad/tomorrow from the real plan. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPlan, completeWird } from '../renderer/src/lib/khatmah.js';
import { createMushaf } from '../renderer/src/lib/mushaf-qcf.js';
import { buildKhatmaCard, surahNamesFromQuran } from '../renderer/src/lib/khatma-card.js';
import { WIDGET_CATALOG, widgetById } from '../renderer/src/lib/widgets.js';
import * as core from '../electron/services/widgets-core.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const mushafData = JSON.parse(read('resources/data/mushaf-qcf.json'));
const quranRows = JSON.parse(read('resources/data/quran.json'));
const mushaf = createMushaf(mushafData);
const surahNames = surahNamesFromQuran(quranRows);

test('pageRange: exact first/last ayah from the bundled index', () => {
    assert.deepEqual(mushaf.pageRange(1).first, [1, 1]);
    assert.deepEqual(mushaf.pageRange(1).last, [1, 7]);
    const p100 = mushaf.pageRange(100);
    assert.deepEqual(p100.first, mushafData.pages['100'].first);
    assert.deepEqual(p100.last, mushafData.pages['100'].last);
    assert.equal(createMushaf(null).pageRange(100), null);
    assert.equal(Object.keys(surahNames).length, 114);
    assert.equal(surahNames[1], 'الفاتحة');
});

test('card model: today range surah/ayah/page both ends, juz, tomorrow start', () => {
    const plan = { ...createPlan({ dailyPages: 20, name: 'ختمة رمضان' }), currentPage: 101, startDate: '2026-12-20' };
    const card = buildKhatmaCard(plan, { mushaf, surahNames, today: '2026-12-24' });
    assert.equal(card.hasPlan, true);
    assert.equal(card.planName, 'ختمة رمضان');
    assert.equal(card.today.start, 101);
    assert.equal(card.today.end, 120);
    assert.deepEqual([card.today.from.surah, card.today.from.ayah],
        mushafData.pages['101'].first);
    assert.deepEqual([card.today.to.surah, card.today.to.ayah],
        mushafData.pages['120'].last);
    assert.equal(card.today.from.page, 101);
    assert.equal(card.today.to.page, 120);
    assert.ok(card.today.from.surahName, 'surah name resolved from dataset');
    assert.ok(card.today.juzStart >= 1 && card.today.juzEnd >= card.today.juzStart);
    /* tomorrow starts right after today, with its own exact endpoint */
    assert.equal(card.tomorrow.start, 121);
    assert.deepEqual([card.tomorrow.from.surah, card.tomorrow.from.ayah],
        mushafData.pages['121'].first);
    /* progress + awrad counts are real plan math */
    assert.equal(card.read, 100);
    assert.equal(card.total, 604);
    assert.equal(card.remaining, 504);
    assert.equal(card.previousAwrad, 5);
    assert.equal(card.futureAwrad, 26);
});

test('card model: behind status is real, on-time/ahead honest', () => {
    const base = { ...createPlan({ dailyPages: 20 }), startDate: '2026-12-01' };
    const behind = buildKhatmaCard({ ...base, currentPage: 41 }, { mushaf, surahNames, today: '2026-12-24' });
    assert.equal(behind.schedule, 'behind');
    assert.ok(behind.behindDays > 0);
    const fresh = buildKhatmaCard({ ...base, startDate: '2026-12-24', currentPage: 1 },
        { mushaf, surahNames, today: '2026-12-24' });
    assert.equal(fresh.schedule, 'on-time');
    assert.equal(fresh.behindDays, 0);
});

test('card model: no plan / completed / last stretch', () => {
    assert.equal(buildKhatmaCard(null, { mushaf, surahNames }).hasPlan, false);
    const done = buildKhatmaCard(
        { ...createPlan({ dailyPages: 20 }), completed: true, currentPage: 604 },
        { mushaf, surahNames, today: '2026-12-24' });
    assert.equal(done.completed, true);
    assert.equal(done.today, null);
    assert.equal(done.tomorrow, null);
    assert.equal(done.percent, 100);
    const last = buildKhatmaCard(
        { ...createPlan({ dailyPages: 20 }), currentPage: 600, startDate: '2026-12-24' },
        { mushaf, surahNames, today: '2026-12-24' });
    assert.equal(last.today.end, 604);
    assert.equal(last.tomorrow, null, 'no tomorrow wird past the last page');
    /* without the index the ayah is honestly unknown, page still real */
    const bare = buildKhatmaCard(
        { ...createPlan({ dailyPages: 20 }), currentPage: 101, startDate: '2026-12-24' },
        { today: '2026-12-24' });
    assert.equal(bare.today.from.ayah, null);
    assert.equal(bare.today.from.page, 101);
});

test('completeWird advances the card to the next wird', () => {
    const plan = { ...createPlan({ dailyPages: 20 }), currentPage: 101, startDate: '2026-12-24' };
    const next = completeWird(plan, '2026-12-24');
    const card = buildKhatmaCard(next, { mushaf, surahNames, today: '2026-12-24' });
    assert.equal(card.today.start, 121);
    assert.equal(card.read, 120);
});

test('widget catalog: khatma-card added, wird widgets kept, electron parity', () => {
    const ids = WIDGET_CATALOG.map((w) => w.id);
    for (const id of ['khatma-card', 'wird', 'quran-wird', 'wird-streak']) {
        assert.ok(ids.includes(id), `missing ${id}`);
    }
    const def = widgetById('khatma-card');
    assert.equal(def.label, 'كارت الختمة الحالية');
    assert.equal(def.size, 'wide');
    assert.equal(def.status, 'ready');
    assert.ok(core.WIDGET_IDS.includes('khatma-card'));
    assert.equal(core.DEFAULT_SIZE['khatma-card'], 'wide');
    assert.notEqual(core.createInstance('khatma-card'), null);
});

test('home + widget wiring: buttons, completeWird, no invented text', () => {
    const home = read('renderer/src/pages/Home.jsx');
    for (const label of ['الختمة الحالية', 'اقرأ الورد', 'أتممت القراءة',
        'الأوراد السابقة', 'ورد بكرة — يبدأ غداً', 'ابدأ ختمة جديدة']) {
        assert.ok(home.includes(label), `${label} missing on home card`);
    }
    assert.ok(home.includes('completeWird(s.plan)'), 'home أتممت القراءة must wire completeWird');
    assert.ok(home.includes('buildKhatmaCard'), 'home must use the shared card model');
    const view = read('renderer/src/components/WidgetView.jsx');
    assert.ok(view.includes("case 'khatma-card'"), 'widget renderer case missing');
    assert.ok(view.includes('اقرأ الورد') && view.includes('أتممت القراءة'));
    const data = read('renderer/src/lib/widget-data.js');
    assert.ok(data.includes('completeWird(state.plan)'), 'widget action must complete the real plan');
    assert.ok(data.includes('buildKhatmaCard'), 'widget data must build the shared model');
    /* card css is token-only so every theme recolors it */
    const css = read('renderer/src/styles/theme.css');
    const block = css.slice(css.indexOf('«كارت الختمة الحالية» on Home'), css.indexOf('Dynamic home hero: prayer-period sky'));
    assert.ok(block.includes('.home-khatma-card'), 'khatma card css missing');
    assert.ok(!/#[0-9a-fA-F]{6}/.test(block), 'hard-coded hex breaks theme recolor');
    assert.ok(block.includes('var(--feature-bg)'), 'charcoal-amber feature identity missing');
});
