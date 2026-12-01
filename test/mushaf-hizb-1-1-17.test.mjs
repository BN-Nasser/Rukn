/* Rukn 1.1.17 — mushaf hizb / juz mapping tests. node:test, no deps.
 * Run: node --test test/mushaf-hizb-1-1-17.test.mjs
 *
 * DATA NOTE (read before "fixing" the expectations): HIZB_QUARTERS is the
 * Tanzil ۞ list (quran-meta Hafs / alquran.cloud hizbQuarter), NOT the
 * pub.dev quran_kit_pro_core list. The pub.dev list failed verification:
 * 117/240 of its page numbers disagree with Rukn's Madinah PAGE_STARTS,
 * its hizb 31 starts at 18:32 (inside juz 15 — impossible, each juz is
 * exactly 2 hizbs), and it puts the last quarter at 90:1 while the
 * ۞-marked Uthmani text puts it at 100:9 (verified live against
 * alquran.cloud /v1/hizbQuarter/240: first ayah 100:9, page 599).
 * The expectations below encode the verified list. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    HIZB_QUARTERS,
    JUZ_STARTS,
    hizbOf,
    hizbLabel,
    juzOfAyah,
    juzStartPage,
} from '../renderer/src/lib/mushaf-hizb.js';
import { pageOfVerse } from '../renderer/src/lib/mushaf-pages.js';

test('exactly 240 quarter markers', () => {
    assert.equal(HIZB_QUARTERS.length, 240);
    assert.equal(JUZ_STARTS.length, 30);
});

test('markers strictly increasing in (surah, ayah) order', () => {
    for (let i = 1; i < HIZB_QUARTERS.length; i++) {
        const [ps, pa] = HIZB_QUARTERS[i - 1];
        const [s, a] = HIZB_QUARTERS[i];
        assert.ok(s > ps || (s === ps && a > pa), `quarter ${i + 1} not after quarter ${i}`);
    }
});

test('anchor markers', () => {
    assert.deepEqual(HIZB_QUARTERS[0], [1, 1]); // quarter 1
    assert.deepEqual(HIZB_QUARTERS[6], [2, 106]); // quarter 7
    assert.deepEqual(HIZB_QUARTERS[120], [18, 75]); // quarter 121 = juz 16 start
    assert.deepEqual(HIZB_QUARTERS[128], [21, 1]); // quarter 129 = juz 17 start
    // quarter 240: 100:9 per the ۞-marked Tanzil text (NOT pub.dev's 90:1).
    assert.deepEqual(HIZB_QUARTERS[239], [100, 9]);
});

test('hizbOf spot checks', () => {
    assert.deepEqual(hizbOf(1, 1), { hizb: 1, quarter: 1, quarterIndex: 1 });
    assert.deepEqual(hizbOf(2, 25), { hizb: 1, quarter: 1, quarterIndex: 1 });
    assert.deepEqual(hizbOf(2, 26), { hizb: 1, quarter: 2, quarterIndex: 2 });
    // The user's own screenshot: ayahs 113-119 of Al-Baqarah show "الحزب 2 — 3/4".
    assert.deepEqual(hizbOf(2, 113), { hizb: 2, quarter: 3, quarterIndex: 7 });
    assert.deepEqual(hizbOf(2, 119), { hizb: 2, quarter: 3, quarterIndex: 7 });
    assert.deepEqual(hizbOf(2, 124), { hizb: 2, quarter: 4, quarterIndex: 8 });
    assert.deepEqual(hizbOf(2, 142), { hizb: 3, quarter: 1, quarterIndex: 9 });
    assert.deepEqual(hizbOf(18, 75), { hizb: 31, quarter: 1, quarterIndex: 121 });
    assert.deepEqual(hizbOf(21, 1), { hizb: 33, quarter: 1, quarterIndex: 129 });
    assert.deepEqual(hizbOf(100, 9), { hizb: 60, quarter: 4, quarterIndex: 240 });
    assert.deepEqual(hizbOf(114, 6), { hizb: 60, quarter: 4, quarterIndex: 240 });
});

test('hizbOf clamps out-of-range input', () => {
    assert.deepEqual(hizbOf(0, 0), { hizb: 1, quarter: 1, quarterIndex: 1 });
    assert.deepEqual(hizbOf(200, 999), { hizb: 60, quarter: 4, quarterIndex: 240 });
});

test('hizbLabel uses Arabic-Indic digits for the hizb number', () => {
    assert.equal(hizbLabel(2, 113), 'الحزب ٢ — 3/4');
    assert.equal(hizbLabel(1, 1), 'الحزب ١ — 1/4');
    assert.equal(hizbLabel(2, 124), 'الحزب ٢ — 4/4');
    assert.equal(hizbLabel(114, 6), 'الحزب ٦٠ — 4/4');
});

test('juzOfAyah spot checks', () => {
    assert.equal(juzOfAyah(1, 1), 1);
    assert.equal(juzOfAyah(2, 141), 1);
    assert.equal(juzOfAyah(2, 142), 2);
    assert.equal(juzOfAyah(2, 253), 3);
    assert.equal(juzOfAyah(3, 91), 3);
    assert.equal(juzOfAyah(3, 92), 4);
    assert.equal(juzOfAyah(3, 93), 4);
    assert.equal(juzOfAyah(18, 75), 16);
    assert.equal(juzOfAyah(78, 1), 30);
    assert.equal(juzOfAyah(114, 6), 30);
});

test('juzStartPage spot checks', () => {
    assert.equal(juzStartPage(1), 1);
    assert.equal(juzStartPage(2), 22);
    assert.equal(juzStartPage(4), 62);
    assert.equal(juzStartPage(16), 302);
    assert.equal(juzStartPage(30), 582);
});

test('every hizb start coincides with a juz start except the known juz-4 edge', () => {
    // Each juz is exactly 2 hizbs, so odd hizbs (1, 3, ...) start at juz starts.
    // Tanzil puts 3:92 in juz 3 and starts juz 4 / hizb 7 at 3:93, while Rukn's
    // JUZ_STARTS (verified against PAGE_STARTS) puts juz 4 at 3:92 — one ayah
    // of difference at this single boundary. All other 29 agree exactly.
    let matches = 0;
    for (let k = 1; k <= 30; k++) {
        const hizbStart = HIZB_QUARTERS[(2 * k - 2) * 4];
        if (hizbStart[0] === JUZ_STARTS[k - 1][0] && hizbStart[1] === JUZ_STARTS[k - 1][1]) matches++;
    }
    assert.equal(matches, 29);
    assert.deepEqual(HIZB_QUARTERS[24], [3, 93]); // hizb 7 start (the exception)
    assert.deepEqual(JUZ_STARTS[3], [3, 92]); // Rukn juz 4 start
});

test('all 240 marker pages are consistent with the Madinah pagination', () => {
    // pageOfVerse() (Rukn PAGE_STARTS) must give a non-decreasing page in
    // 1..604 for every marker, and must equal alquran.cloud's reported page
    // for every quarter verified live there (q7, q21, q25, q121, q130-132, q240).
    const sampledPages = new Map([
        [7, 17], [21, 51], [25, 62], [121, 302],
        [130, 324], [131, 326], [132, 329], [240, 599],
    ]);
    let prev = 0;
    for (let i = 0; i < 240; i++) {
        const [s, a] = HIZB_QUARTERS[i];
        const page = pageOfVerse(s, a);
        assert.ok(page >= 1 && page <= 604, `quarter ${i + 1} page ${page} out of range`);
        assert.ok(page >= prev, `quarter ${i + 1} page ${page} < previous ${prev}`);
        prev = page;
        if (sampledPages.has(i + 1)) {
            assert.equal(page, sampledPages.get(i + 1), `quarter ${i + 1} page mismatch`);
        }
    }
});
