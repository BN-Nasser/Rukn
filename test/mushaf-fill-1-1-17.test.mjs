import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    TOTAL_MUSHAF_PAGES, PAGE_STARTS, pageOfVerse,
} from '../renderer/src/lib/mushaf-pages.js';
import {
    TAFSIR_OPTIONS, availableTafsirOptions, normalizeTafsirId,
    buildFillFlow, estimateCharsPerScreen, paginateFillFlow,
    fillPageIndexForAyah, fillAyahIndexForPage, fillReadFraction,
    wirdProgressByAyah, ayahAudioUrl, hasPerAyahAudio,
    nextAyahInSurah, resolveAyahReciterId, DEFAULT_AYAH_RECITER_ID,
} from '../renderer/src/lib/mushaf-fill.js';

/* Fake verses: only id + text length matter for the fill logic; the
 * real page mapping comes from PAGE_STARTS via pageOfVerse. */
const fakeVerses = (n, len = 20) => Array.from({ length: n }, (_, i) => ({ id: i + 1, ar: 'x'.repeat(len) }));

test('1.1.17 fill: the 604-page model is untouched (classic mode canonical)', () => {
    assert.strictEqual(TOTAL_MUSHAF_PAGES, 604);
    assert.strictEqual(PAGE_STARTS.length, 604);
    assert.deepStrictEqual(PAGE_STARTS[0], [1, 1]);
    assert.deepStrictEqual(PAGE_STARTS[603], [112, 1]);
});

test('1.1.17 fill: every ayah maps to its correct Madinah page (spot-checks + boundaries)', () => {
    const fatiha = buildFillFlow(fakeVerses(7), 1);
    assert.strictEqual(fatiha[0].page, 1);
    assert.strictEqual(fatiha[6].page, 1);
    const baqarah = buildFillFlow(fakeVerses(286), 2);
    assert.strictEqual(baqarah[0].page, 2); // 2:1 → p.2
    assert.strictEqual(baqarah[4].page, 2); // 2:5 → p.2
    assert.strictEqual(baqarah[5].page, 3); // 2:6 → p.3 (boundary)
    assert.strictEqual(baqarah[268].page, 45); // 2:269 → p.45
    assert.strictEqual(baqarah[269].page, 46); // 2:270 → p.46 (boundary, the reported page)
    assert.strictEqual(baqarah[273].page, 46); // 2:274 → p.46 (last ayah of p.46)
    assert.strictEqual(baqarah[274].page, 47); // 2:275 → p.47 (boundary)
    assert.strictEqual(baqarah[285].page, 49); // 2:286 → p.49
    const nas = buildFillFlow(fakeVerses(6), 114);
    assert.strictEqual(nas[0].page, 604); // 114:1 → p.604
    assert.strictEqual(nas[5].page, 604); // 114:6 → p.604
    // Every ayah in a surah carries a page in 1..604, non-decreasing.
    for (const flow of [fatiha, baqarah, nas]) {
        for (let i = 0; i < flow.length; i++) {
            assert.ok(flow[i].page >= 1 && flow[i].page <= 604);
            if (i) assert.ok(flow[i].page >= flow[i - 1].page);
        }
    }
});

test('1.1.17 fill: dynamic pagination covers every ayah exactly once, in order, never split', () => {
    const flow = buildFillFlow(fakeVerses(286, 60), 2);
    for (const budget of [200, 600, 2000]) {
        const pages = paginateFillFlow(flow, budget);
        assert.ok(pages.length >= 1);
        const seen = pages.flatMap((p) => p.ayahs.map((a) => a.ayah));
        assert.deepStrictEqual(seen, flow.map((a) => a.ayah));
        for (const p of pages) {
            assert.strictEqual(p.endIndex - p.startIndex + 1, p.ayahs.length);
            assert.ok(p.firstPage <= p.lastPage);
            assert.deepStrictEqual(p.mushafPages, [...new Set(p.ayahs.map((a) => a.page))]);
        }
    }
});

test('1.1.17 fill: page count is DYNAMIC — smaller screen/font budget means more pages', () => {
    const flow = buildFillFlow(fakeVerses(286, 60), 2);
    const small = paginateFillFlow(flow, 200);
    const large = paginateFillFlow(flow, 5000);
    assert.ok(small.length > large.length, `small=${small.length} large=${large.length}`);
    assert.ok(large.length < 604, 'a wide screen fits a whole surah in fewer pages than the fixed 604');
    // The estimate also moves with viewport + font size.
    const estSmall = estimateCharsPerScreen({ viewportHeight: 600, viewportWidth: 800, fontSize: 40 });
    const estLarge = estimateCharsPerScreen({ viewportHeight: 1400, viewportWidth: 1920, fontSize: 24 });
    assert.ok(estLarge > estSmall, `est small=${estSmall} large=${estLarge}`);
});

test('1.1.17 fill: page index ↔ ayah index round-trips (position preserved)', () => {
    const flow = buildFillFlow(fakeVerses(286, 60), 2);
    const pages = paginateFillFlow(flow, 600);
    for (let i = 0; i < flow.length; i += 17) {
        const p = fillPageIndexForAyah(pages, i);
        assert.ok(i >= pages[p].startIndex && i <= pages[p].endIndex, `ayah ${i} must be inside page ${p}`);
        assert.strictEqual(fillAyahIndexForPage(pages, p), pages[p].startIndex);
    }
    assert.strictEqual(fillPageIndexForAyah(pages, 0), 0);
    assert.strictEqual(fillPageIndexForAyah(pages, 285), pages.length - 1);
});

test('1.1.17 fill: switching modes preserves the exact ayah (classic → fill → classic)', () => {
    // Classic page of the anchor ayah, then back: the ayah's real page.
    assert.strictEqual(pageOfVerse(2, 270), 46);
    assert.strictEqual(pageOfVerse(2, 269), 45);
    assert.strictEqual(pageOfVerse(114, 1), 604);
    // Fill fraction is ayah-based: first ayah 0, last ayah 1.
    assert.strictEqual(fillReadFraction(286, 0), 0);
    assert.strictEqual(fillReadFraction(286, 285), 1);
    assert.ok(fillReadFraction(286, 142) > 0.49 && fillReadFraction(286, 142) < 0.51);
});

test('1.1.17 fill: khatmah progress is tracked by AYAH position, current page is the ayah\'s exact Madinah page', () => {
    // Today's wird: pages 40..50 (11 pages). Surah 2 spans pages 2..49.
    const wird = { start: 40, end: 50, count: 11, done: false };
    const atStart = wirdProgressByAyah(wird, 2, 1, 286);
    assert.ok(atStart);
    assert.strictEqual(atStart.currentPage, 40); // 2:1 is p.2, clamped into the wird
    assert.strictEqual(atStart.read, 0);
    const at270 = wirdProgressByAyah(wird, 2, 270, 286);
    assert.ok(at270);
    assert.strictEqual(at270.currentPage, 46); // exact Madinah page of 2:270, NOT an estimate
    assert.strictEqual(at270.read, 9);
    assert.strictEqual(at270.remaining, 2);
    // A surah outside today's wird still returns null, as in classic mode.
    assert.strictEqual(wirdProgressByAyah(wird, 114, 1, 6), null);
});

test('1.1.17 tafsir: selector offers exactly the per-ayah datasets the app ships', () => {
    // Rukn 1.1.19: five verbatim per-ayah tafsirs joined الميسر والجلالين.
    assert.deepStrictEqual(TAFSIR_OPTIONS.map((o) => o.id), ['mouaser', 'jalalayn', 'saadi', 'baghawi', 'ibnkathir', 'qurtubi', 'tabari']);
    assert.deepStrictEqual(TAFSIR_OPTIONS.map((o) => o.dataset), ['tafseerMouaser', 'tafseerJalalayn', 'tafseerSaadi', 'tafseerBaghawi', 'tafseerIbnKathir', 'tafseerQurtubi', 'tafseerTabari']);
    assert.strictEqual(normalizeTafsirId('jalalayn'), 'jalalayn');
    assert.strictEqual(normalizeTafsirId('ibn-kathir'), 'mouaser'); // unknown → safe default ('ibnkathir' has no hyphen)
    assert.strictEqual(normalizeTafsirId(undefined), 'mouaser');
    // A dataset that failed to load drops out of the selector.
    assert.deepStrictEqual(
        availableTafsirOptions(['tafseerMouaser']).map((o) => o.id),
        ['mouaser'],
    );
    assert.deepStrictEqual(
        availableTafsirOptions(['tafseerMouaser', 'tafseerJalalayn']).map((o) => o.id),
        ['mouaser', 'jalalayn'],
    );
    assert.deepStrictEqual(
        availableTafsirOptions(['tafseerMouaser', 'tafseerJalalayn', 'tafseerSaadi', 'tafseerBaghawi', 'tafseerIbnKathir', 'tafseerQurtubi', 'tafseerTabari']).map((o) => o.id),
        ['mouaser', 'jalalayn', 'saadi', 'baghawi', 'ibnkathir', 'qurtubi', 'tabari'],
    );
    // Rukn 1.1.19: ابن كثير IS now offered as per-ayah tafsir (verbatim
    // quran.com tafsir 14) — it is no longer books-only like عمدة التفسير.
    const kathir = TAFSIR_OPTIONS.find((o) => o.id === 'ibnkathir');
    assert.ok(kathir);
    assert.strictEqual(kathir.dataset, 'tafseerIbnKathir');
    assert.strictEqual(kathir.name, 'تفسير ابن كثير');
    assert.ok(!TAFSIR_OPTIONS.some((o) => /عمدة/i.test(o.id + o.name)));
});

test('1.1.17 tafsir: bundled الجلالين dataset is complete and verbatim-shaped', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const file = path.join(here, '..', 'resources', 'data', 'tafseerJalalayn.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(data.length, 6236);
    assert.deepStrictEqual(
        { s: data[0].sura_no, a: data[0].aya_no, t: data[0].aya_tafseer, p: data[0].page, j: data[0].jozz },
        { s: 1, a: 1, t: '«بسم الله الرحمن الرحيم»', p: 1, j: 1 },
    );
    const kursi = data.find((e) => e.sura_no === 2 && e.aya_no === 255);
    assert.ok(kursi && kursi.page === 42 && typeof kursi.aya_tafseer === 'string' && kursi.aya_tafseer.length > 50);
    const last = data[data.length - 1];
    assert.deepStrictEqual([last.sura_no, last.aya_no, last.page], [114, 6, 604]);
    assert.strictEqual(new Set(data.map((e) => e.sura_no)).size, 114);
    for (const e of data) {
        assert.ok(typeof e.aya_tafseer === 'string' && e.aya_tafseer.length > 0, `empty tafsir at ${e.sura_no}:${e.aya_no}`);
    }
});

test('1.1.17 audio: per-ayah URLs follow the everyayah pattern only for verified reciters', () => {
    assert.strictEqual(
        ayahAudioUrl(131, 2, 7),
        'https://everyayah.com/data/Alafasy_64kbps/002007.mp3',
    );
    assert.strictEqual(ayahAudioUrl(126, 114, 6), 'https://everyayah.com/data/Husary_64kbps/114006.mp3');
    assert.strictEqual(ayahAudioUrl(51, 1, 1), 'https://everyayah.com/data/Abu_Bakr_Ash-Shaatree_64kbps/001001.mp3');
    assert.ok(hasPerAyahAudio(131) && hasPerAyahAudio(66) && hasPerAyahAudio(113) && hasPerAyahAudio(122));
    assert.strictEqual(ayahAudioUrl(1, 2, 7), null); // أحمد الحواشي: no per-ayah files → surah fallback
    assert.strictEqual(hasPerAyahAudio(1), false);
    assert.strictEqual(DEFAULT_AYAH_RECITER_ID, 131);
});

test('1.1.17 audio: the chain reads the following ayahs in order and stops at the surah end', () => {
    const flow = buildFillFlow(fakeVerses(7), 1);
    assert.deepStrictEqual(nextAyahInSurah(flow, 1), { surah: 1, ayah: 2 });
    assert.deepStrictEqual(nextAyahInSurah(flow, 6), { surah: 1, ayah: 7 });
    assert.strictEqual(nextAyahInSurah(flow, 7), null);
    assert.strictEqual(nextAyahInSurah(flow, 99), null);
});

test('1.1.17 audio: reciter resolution — saved choice wins, else the per-ayah default', () => {
    const reciters = [{ id: 1, name: 'أ' }, { id: 126, name: 'ب' }, { id: 131, name: 'ج' }];
    assert.strictEqual(resolveAyahReciterId(126, reciters), 126);
    assert.strictEqual(resolveAyahReciterId(999, reciters), 131); // unknown saved id → default
    assert.strictEqual(resolveAyahReciterId(undefined, reciters), 131);
    assert.strictEqual(resolveAyahReciterId(0, reciters), 131);
});
