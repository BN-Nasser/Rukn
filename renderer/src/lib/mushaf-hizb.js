/* Hizb / juz mapping for the Madinah mushaf (Rukn 1.1.17).
 * Pure logic, no storage, no Quran text — only verse positions.
 *
 * SOURCE — the 240 rub' al-hizb (quarter-hizb) markers are the Tanzil
 * Uthmani ۞ markers (the rub' marks printed in the KFGQPC Madinah
 * mushaf), as published by quran-meta 6.0.17 (HafsLists.HizbQuarterList)
 * and served per-quarter by alquran.cloud (/v1/hizbQuarter/{1..240}).
 * The two agree, and each marker's first ayah carries the ۞ in the
 * Uthmani text. Spot-verified live 2026-12-01 against alquran.cloud:
 * q7 = 2:106 (p.17), q21 = 3:15 (p.51), q25 = 3:93 (p.62),
 * q121 = 18:75 (p.302), q130 = 21:29 (p.324), q131 = 21:51 (p.326),
 * q132 = 21:83 (p.329), q240 = 100:9 (p.599) — every one matches
 * pageOfVerse() from mushaf-pages.js (see test/mushaf-hizb-1-1-17).
 *
 * NOTE — this is deliberately NOT the pub.dev quran_kit_pro_core
 * kHizbMarkers list. That list failed verification and was rejected:
 * (1) 117 of its 240 page numbers disagree with Rukn's Madinah
 * PAGE_STARTS (e.g. it puts 2:60 on p.10, the mushaf has it on p.9);
 * (2) it breaks the juz/hizb alignment — its hizb 31 starts at 18:32,
 * inside juz 15, but each juz is exactly 2 hizbs, so hizb 31 must
 * start at the juz 16 start (18:75); (3) it puts the last quarter at
 * 90:1, while the ۞-marked Tanzil text puts it at 100:9. Do not
 * "fix" this file back to the pub.dev list.
 *
 * ONE-AYAH EDGE — Rukn's JUZ_STARTS puts juz 4 at 3:92 ("لن تنالوا
 * البر"), the page-62 start; Tanzil puts 3:92 in juz 3 and starts
 * juz 4 (and hizb 7) at 3:93. So hizbOf(3, 92) is { hizb: 6,
 * quarter: 4 } while juzOfAyah(3, 92) is 4. Every other hizb start
 * coincides exactly with a juz start (29 of 30). */

import { pageOfVerse } from './mushaf-pages.js';

/* HIZB_QUARTERS[quarterIndex - 1] = [surah, ayah] where quarter
 * quarterIndex (1..240) starts. Hizb h (1..60) = quarters 4h-3..4h. */
export const HIZB_QUARTERS = [
    [1, 1], [2, 26], [2, 44], [2, 60],
    [2, 75], [2, 92], [2, 106], [2, 124],
    [2, 142], [2, 158], [2, 177], [2, 189],
    [2, 203], [2, 219], [2, 233], [2, 243],
    [2, 253], [2, 263], [2, 272], [2, 283],
    [3, 15], [3, 33], [3, 52], [3, 75],
    [3, 93], [3, 113], [3, 133], [3, 153],
    [3, 171], [3, 186], [4, 1], [4, 12],
    [4, 24], [4, 36], [4, 58], [4, 74],
    [4, 88], [4, 100], [4, 114], [4, 135],
    [4, 148], [4, 163], [5, 1], [5, 12],
    [5, 27], [5, 41], [5, 51], [5, 67],
    [5, 82], [5, 97], [5, 109], [6, 13],
    [6, 36], [6, 59], [6, 74], [6, 95],
    [6, 111], [6, 127], [6, 141], [6, 151],
    [7, 1], [7, 31], [7, 47], [7, 65],
    [7, 88], [7, 117], [7, 142], [7, 156],
    [7, 171], [7, 189], [8, 1], [8, 22],
    [8, 41], [8, 61], [9, 1], [9, 19],
    [9, 34], [9, 46], [9, 60], [9, 75],
    [9, 93], [9, 111], [9, 122], [10, 11],
    [10, 26], [10, 53], [10, 71], [10, 90],
    [11, 6], [11, 24], [11, 41], [11, 61],
    [11, 84], [11, 108], [12, 7], [12, 30],
    [12, 53], [12, 77], [12, 101], [13, 5],
    [13, 19], [13, 35], [14, 10], [14, 28],
    [15, 1], [15, 50], [16, 1], [16, 30],
    [16, 51], [16, 75], [16, 90], [16, 111],
    [17, 1], [17, 23], [17, 50], [17, 70],
    [17, 99], [18, 17], [18, 32], [18, 51],
    [18, 75], [18, 99], [19, 22], [19, 59],
    [20, 1], [20, 55], [20, 83], [20, 111],
    [21, 1], [21, 29], [21, 51], [21, 83],
    [22, 1], [22, 19], [22, 38], [22, 60],
    [23, 1], [23, 36], [23, 75], [24, 1],
    [24, 21], [24, 35], [24, 53], [25, 1],
    [25, 21], [25, 53], [26, 1], [26, 52],
    [26, 111], [26, 181], [27, 1], [27, 27],
    [27, 56], [27, 82], [28, 12], [28, 29],
    [28, 51], [28, 76], [29, 1], [29, 26],
    [29, 46], [30, 1], [30, 31], [30, 54],
    [31, 22], [32, 11], [33, 1], [33, 18],
    [33, 31], [33, 51], [33, 60], [34, 10],
    [34, 24], [34, 46], [35, 15], [35, 41],
    [36, 28], [36, 60], [37, 22], [37, 83],
    [37, 145], [38, 21], [38, 52], [39, 8],
    [39, 32], [39, 53], [40, 1], [40, 21],
    [40, 41], [40, 66], [41, 9], [41, 25],
    [41, 47], [42, 13], [42, 27], [42, 51],
    [43, 24], [43, 57], [44, 17], [45, 12],
    [46, 1], [46, 21], [47, 10], [47, 33],
    [48, 18], [49, 1], [49, 14], [50, 27],
    [51, 31], [52, 24], [53, 26], [54, 9],
    [55, 1], [56, 1], [56, 75], [57, 16],
    [58, 1], [58, 14], [59, 11], [60, 7],
    [62, 1], [63, 4], [65, 1], [66, 1],
    [67, 1], [68, 1], [69, 1], [70, 19],
    [72, 1], [73, 20], [75, 1], [76, 19],
    [78, 1], [80, 1], [82, 1], [84, 1],
    [87, 1], [90, 1], [94, 1], [100, 9],
];

/* JUZ_STARTS[juz - 1] = [surah, ayah] where juz (1..30) starts.
 * Verified against PAGE_STARTS in mushaf-pages.js (each start is a
 * page start, except that juz 4 starts at 3:92 — see header note). */
export const JUZ_STARTS = [
    [1, 1], [2, 142], [2, 253], [3, 92], [4, 24], [4, 148], [5, 82],
    [6, 111], [7, 88], [8, 41], [9, 93], [11, 6], [12, 53], [15, 1],
    [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56], [29, 46],
    [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1],
    [67, 1], [78, 1],
];

/* Arabic-Indic digits (٠-٩), like the app's arabicNum. */
function arabicIndic(n) {
    return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

/* Index of the last [surah, ayah] start <= (surah, ayah), or -1. */
function lastStartAtOrBefore(starts, surah, ayah) {
    const s = Math.min(114, Math.max(1, Number(surah) || 1));
    const a = Math.max(1, Number(ayah) || 1);
    let lo = 0;
    let hi = starts.length - 1;
    let found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const [ms, ma] = starts[mid];
        if (ms < s || (ms === s && ma <= a)) { found = mid; lo = mid + 1; }
        else { hi = mid - 1; }
    }
    return found;
}

/* Hizb position of a verse: { hizb: 1..60, quarter: 1..4,
 * quarterIndex: 1..240 }. Clamped at both ends. */
export function hizbOf(surah, ayah) {
    const idx = lastStartAtOrBefore(HIZB_QUARTERS, surah, ayah);
    const quarterIndex = Math.min(240, Math.max(1, idx + 1));
    return {
        hizb: Math.ceil(quarterIndex / 4),
        quarter: ((quarterIndex - 1) % 4) + 1,
        quarterIndex,
    };
}

/* "الحزب ٢ — 3/4" — hizb number in Arabic-Indic digits, quarter as n/4. */
export function hizbLabel(surah, ayah) {
    const { hizb, quarter } = hizbOf(surah, ayah);
    return `الحزب ${arabicIndic(hizb)} — ${quarter}/4`;
}

/* Juz (1..30) containing a verse. */
export function juzOfAyah(surah, ayah) {
    const idx = lastStartAtOrBefore(JUZ_STARTS, surah, ayah);
    return Math.min(30, Math.max(1, idx + 1));
}

/* Madinah page (1..604) where a juz starts. */
export function juzStartPage(juz) {
    const j = Math.min(30, Math.max(1, Number(juz) || 1));
    const [surah, ayah] = JUZ_STARTS[j - 1];
    return pageOfVerse(surah, ayah);
}
