/* «أول آية في الورد» (2026-12-24): the current wird's first ayah
 * beside its surah/ayah/page details on Home, the Current Wird
 * page, the Khatma page and the khatma-card widget. The text is
 * the bundled quran dataset's verbatim ayah (the reader's source);
 * a short ayah shows whole, a long one is an exact prefix cut at
 * a space — never a split word, never a rewritten character. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPlan, completeWird, undoLastWird } from '../renderer/src/lib/khatmah.js';
import { createMushaf } from '../renderer/src/lib/mushaf-qcf.js';
import {
    buildKhatmaCard, surahNamesFromQuran, ayahTextsFromQuran,
    ayahExcerpt, firstAyahFor,
} from '../renderer/src/lib/khatma-card.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const mushaf = createMushaf(JSON.parse(read('resources/data/mushaf-qcf.json')));
const quranRows = JSON.parse(read('resources/data/quran.json'));
const surahNames = surahNamesFromQuran(quranRows);
const ayahTexts = ayahTextsFromQuran(quranRows);
const TODAY = '2026-12-24';
const cardAt = (plan) => buildKhatmaCard(plan, { mushaf, surahNames, ayahTexts, today: TODAY });
const planAt = (currentPage, dailyPages = 20) => ({
    ...createPlan({ dailyPages }), currentPage, startDate: TODAY,
});

test('dataset index: every ayah verbatim, keyed surah:ayah', () => {
    assert.equal(ayahTexts.size, 6236);
    /* the index carries the dataset rows' own `ar` strings, untouched */
    const fatiha = quranRows.find((r) => r.Number === 1);
    const holder = Array.isArray(fatiha.Array_Verses) ? fatiha.Array_Verses[0] : fatiha.Array_Verses;
    const verses = Array.isArray(holder) ? holder : Object.values(holder);
    assert.equal(ayahTexts.get('1:1'), verses.find((v) => v.id === 1).ar);
    assert.equal(ayahTextsFromQuran(null).size, 0);
    assert.equal(ayahTextsFromQuran([{ Number: 999 }, null, {}]).size, 0);
});

test('short ayah shows whole; surah-start wird resolves its first ayah', () => {
    /* page 1: wird starts at the first ayah of Al-Fatiha */
    const card = cardAt(planAt(1));
    assert.deepEqual([card.today.firstAyah.surah, card.today.firstAyah.ayah], [1, 1]);
    assert.equal(card.today.firstAyah.surahName, 'الفاتحة');
    assert.equal(card.today.firstAyah.text, ayahTexts.get('1:1'));
    const whole = ayahExcerpt(card.today.firstAyah.text, 170);
    assert.equal(whole.truncated, false);
    assert.equal(whole.text, card.today.firstAyah.text);
    /* page 2: wird starts exactly at a surah's first ayah (2:1) */
    const baqara = cardAt(planAt(2));
    assert.deepEqual([baqara.today.firstAyah.surah, baqara.today.firstAyah.ayah], [2, 1]);
    assert.equal(ayahExcerpt(baqara.today.firstAyah.text, 64).truncated, false);
    /* last page: 112:1, still whole even at the widget's short cut */
    const last = cardAt(planAt(604));
    assert.deepEqual([last.today.firstAyah.surah, last.today.firstAyah.ayah], [112, 1]);
    assert.equal(ayahExcerpt(last.today.firstAyah.text, 64).text, ayahTexts.get('112:1'));
});

test('long ayah: exact verbatim prefix, cut at a space, word never split', () => {
    /* page 48 starts with 2:282, the longest ayah in the dataset */
    const card = cardAt(planAt(48));
    assert.deepEqual([card.today.firstAyah.surah, card.today.firstAyah.ayah], [2, 282]);
    const full = card.today.firstAyah.text;
    assert.equal(full, ayahTexts.get('2:282'));
    assert.ok(full.length > 1000, 'fixture ayah really is long');
    for (const limit of [240, 170, 150, 64]) {
        const ex = ayahExcerpt(full, limit);
        assert.equal(ex.truncated, true);
        assert.ok(full.startsWith(ex.text), 'excerpt is a verbatim prefix');
        assert.ok(ex.text.length <= limit, 'excerpt respects the surface limit');
        assert.equal(full[ex.text.length], ' ', 'cut lands exactly on a space');
        assert.ok(!ex.text.endsWith(' '), 'no dangling space inside the excerpt');
        /* the excerpt ends on a whole word of the ayah */
        const words = full.split(' ');
        assert.equal(ex.text, words.slice(0, ex.text.split(' ').length).join(' '));
    }
    /* every ayah in the dataset excerpts to a verbatim space-cut prefix */
    for (const text of ayahTexts.values()) {
        const ex = ayahExcerpt(text, 170);
        assert.ok(text.startsWith(ex.text));
        if (ex.truncated) assert.equal(text[ex.text.length], ' ');
        else assert.equal(ex.text, text);
    }
    /* degenerate inputs never invent text */
    assert.deepEqual(ayahExcerpt('', 170), { text: '', truncated: false });
    assert.deepEqual(ayahExcerpt(null, 170), { text: '', truncated: false });
    assert.equal(firstAyahFor(null, ayahTexts), null);
    assert.equal(firstAyahFor({ surah: 2, ayah: null }, ayahTexts), null);
    assert.equal(firstAyahFor({ surah: 2, ayah: 999 }, ayahTexts), null);
    assert.equal(firstAyahFor({ surah: 2, ayah: 1 }, null), null);
});

test('completing a wird moves the excerpt; undo brings the previous one back', () => {
    const plan = planAt(101);
    const before = cardAt(plan).today.firstAyah;
    assert.deepEqual([before.surah, before.ayah], mushaf.pageRange(101).first);
    const next = completeWird(plan, TODAY);
    const after = cardAt(next).today.firstAyah;
    assert.deepEqual([after.surah, after.ayah], mushaf.pageRange(121).first);
    assert.notEqual(after.text, before.text, 'excerpt follows the next wird');
    const back = undoLastWird(next, TODAY);
    const restored = cardAt(back).today.firstAyah;
    assert.deepEqual([restored.surah, restored.ayah], [before.surah, before.ayah]);
    assert.equal(restored.text, before.text, 'undo restores the previous excerpt');
    /* without the dataset/index the excerpt is honestly absent */
    const bare = buildKhatmaCard(plan, { today: TODAY });
    assert.equal(bare.today.firstAyah, null);
    const noTexts = buildKhatmaCard(plan, { mushaf, surahNames, today: TODAY });
    assert.equal(noTexts.today.firstAyah, null);
});

test('wiring: one component on Home / Wird / Khatma / widget, ellipsis outside the text', () => {
    const comp = read('renderer/src/components/WirdFirstAyah.jsx');
    assert.ok(comp.includes('أول آية في الورد'), 'label missing');
    assert.ok(comp.includes('ayahExcerpt'), 'component must cut via ayahExcerpt');
    assert.ok(comp.includes('wfa-ellipsis'), 'ellipsis must be its own span outside the excerpt');
    assert.ok(comp.includes('data-first-ayah'), 'surface marker missing');
    const home = read('renderer/src/pages/Home.jsx');
    assert.ok(home.includes('<WirdFirstAyah firstAyah={t.firstAyah}'), 'home card excerpt missing');
    assert.ok(home.includes('ayahTextsFromQuran(quranRows)'), 'home must resolve texts from the bundled dataset');
    const wirdPage = read('renderer/src/pages/CurrentWirdPage.jsx');
    assert.ok(wirdPage.includes('<WirdFirstAyah firstAyah={firstAyah}'), 'wird page excerpt missing');
    assert.ok(!wirdPage.includes('firstVerseOf'), 'old surah-first-verse block must be gone');
    const khatma = read('renderer/src/pages/KhatmahPage.jsx');
    assert.ok(khatma.includes('<WirdFirstAyah firstAyah={firstAyah}'), 'khatma page excerpt missing');
    const view = read('renderer/src/components/WidgetView.jsx');
    assert.ok(view.includes('<WirdFirstAyah firstAyah={t.firstAyah} maxChars={64}'),
        'widget excerpt must use the shorter cut');
    const data = read('renderer/src/lib/widget-data.js');
    assert.ok(data.includes('ayahTexts: ayahTextsFromQuran(quranRows)'), 'widget data must carry ayah texts');
    /* excerpt css is token-only so every theme recolors it */
    const css = read('renderer/src/styles/theme.css');
    const block = css.slice(css.indexOf('«أول آية في الورد» beside'), css.indexOf('Dynamic home hero: prayer-period sky'));
    assert.ok(block.includes('.wird-first-ayah') && block.includes('var(--font-quran)'));
    assert.ok(block.includes('var(--feature-text)'), 'home excerpt must use feature tokens');
    assert.ok(!/#[0-9a-fA-F]{6}/.test(block), 'hard-coded hex breaks theme recolor');
    const wcss = read('renderer/src/styles/widgets.css');
    const wblock = wcss.slice(wcss.indexOf('«أول آية في الورد» in the khatma-card widget'));
    assert.ok(wblock.includes('var(--wg-ink)'), 'widget excerpt must use widget tokens');
});
