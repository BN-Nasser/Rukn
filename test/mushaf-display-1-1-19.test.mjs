/* Rukn 1.1.19 — mushaf display data + logic tests (Task B).
 * Run: node --test test/mushaf-display-1-1-19.test.mjs
 *
 * Covers: exact QCF lines (Quran.com API data, all 604 pages),
 * division labels (juz words / hizb numbers / rub' numbers),
 * next-division changes, RTL spreads, real surah-header files,
 * and the no-opacity rule for page-turn animations.
 * Pure node:test, no deps. Does NOT touch QuranPage / TafseerPage. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    JUZ_WORDS,
    divisionLabel,
    divisionChanges,
    nextDivisionChange,
    setQcfLines,
    qcfLinesForPage,
    qcfPageRange,
    spreadForPage,
    surahStartPage,
    surahHeaderFile,
    surahHeaderPath,
    SURAH_HEADER_DIR,
    ANIMATION_MODES,
    resolveAnimationMode,
    pageTurnTransform,
    pageTurnStyle,
    pageTurnKeyframes,
} from '../renderer/src/lib/mushaf-display-1-1-19.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QCF_PATH = join(ROOT, 'resources/data/qcf-lines.json');
const HEADERS_DIR = join(ROOT, SURAH_HEADER_DIR);

const qcf = JSON.parse(readFileSync(QCF_PATH, 'utf-8'));

function firstWord(page) {
    return qcfLinesForPage(page, qcf)[0][0];
}
function lastWord(page) {
    const lines = qcfLinesForPage(page, qcf);
    return lines[lines.length - 1][lines[lines.length - 1].length - 1];
}
function versesOf(page) {
    const seen = [];
    for (const line of qcfLinesForPage(page, qcf)) {
        for (const w of line) {
            const key = `${w.s}:${w.a}`;
            if (seen[seen.length - 1] !== key) seen.push(key);
        }
    }
    return seen;
}

/* ------------------------------------------------------------------ */
/* QCF data                                                            */
/* ------------------------------------------------------------------ */

test('QCF data covers all 604 pages and all 6,236 verses', () => {
    assert.equal(Object.keys(qcf).length, 604);
    const verses = new Set();
    let lines = 0;
    let words = 0;
    for (const page of Object.values(qcf)) {
        lines += page.length;
        for (const line of page) {
            words += line.length;
            for (const w of line) verses.add(`${w.s}:${w.a}`);
        }
    }
    assert.equal(verses.size, 6236);
    assert.ok(lines > 8000, `expected >8000 lines, got ${lines}`);
    assert.ok(words > 80000, `expected >80000 words, got ${words}`);
});

test('QCF page 1: 1:1-1:7, 7 lines (Fatiha, decorated page)', () => {
    const lines = qcfLinesForPage(1, qcf);
    assert.equal(lines.length, 7);
    assert.deepEqual(firstWord(1), { s: 1, a: 1, t: 'بِسْمِ' });
    assert.deepEqual(lastWord(1), { s: 1, a: 7, t: '٧' });
    assert.deepEqual(versesOf(1), ['1:1', '1:2', '1:3', '1:4', '1:5', '1:6', '1:7']);
});

test('QCF page 2: 2:1-2:5 only, lines 3-8 (6 stored lines)', () => {
    const lines = qcfLinesForPage(2, qcf);
    assert.equal(lines.length, 6); // QCF lines 3-8; 1-2 are header + basmala
    assert.deepEqual(versesOf(2), ['2:1', '2:2', '2:3', '2:4', '2:5']);
    assert.deepEqual(firstWord(2), { s: 2, a: 1, t: 'الٓمٓ' });
    assert.deepEqual(lastWord(2), { s: 2, a: 5, t: '٥' });
});

test('QCF page 3: 2:6-2:16, 15 lines', () => {
    const lines = qcfLinesForPage(3, qcf);
    assert.equal(lines.length, 15);
    assert.deepEqual(versesOf(3).slice(0, 1), ['2:6']);
    assert.deepEqual(versesOf(3).slice(-1), ['2:16']);
    assert.deepEqual(firstWord(3), { s: 2, a: 6, t: 'إِنَّ' });
    assert.deepEqual(lastWord(3), { s: 2, a: 16, t: '١٦' });
});

test('QCF page 5: 2:25-2:29, rub\' 2 starts at 2:26 (۞ marker kept)', () => {
    const lines = qcfLinesForPage(5, qcf);
    assert.equal(lines.length, 15);
    assert.deepEqual(versesOf(5), ['2:25', '2:26', '2:27', '2:28', '2:29']);
    const allText = lines.flat().map((w) => w.t).join(' ');
    assert.ok(allText.includes('۞'), 'rub\' marker ۞ must be kept verbatim');
    assert.deepEqual(firstWord(5), { s: 2, a: 25, t: 'وَبَشِّرِ' });
    assert.deepEqual(lastWord(5), { s: 2, a: 29, t: '٢٩' });
});

test('QCF page 604 ends the Quran at 114:6', () => {
    assert.deepEqual(firstWord(604), { s: 112, a: 1, t: 'قُلْ' });
    assert.deepEqual(lastWord(604), { s: 114, a: 6, t: '٦' });
    assert.deepEqual(qcfPageRange(604, qcf), { first: { s: 112, a: 1 }, last: { s: 114, a: 6 } });
});

test('qcfLinesForPage guards bad input and works from injected data', () => {
    assert.equal(qcfLinesForPage(0, qcf), null);
    assert.equal(qcfLinesForPage(605, qcf), null);
    assert.equal(qcfLinesForPage('x', qcf), null);
    assert.equal(qcfLinesForPage(2), null); // no cached data yet
    assert.ok(setQcfLines(qcf));
    assert.equal(qcfLinesForPage(2).length, 6); // now served from cache
    assert.equal(qcfLinesForPage(999), null);
});

/* ------------------------------------------------------------------ */
/* Division labels                                                     */
/* ------------------------------------------------------------------ */

test('divisionLabel: 2:1 is Juz 1 / Hizb 1 / Rub\' 1', () => {
    assert.deepEqual(divisionLabel(2, 1), {
        juz: 1,
        juzWord: 'الجزء الأول',
        hizb: 'الحزب رقم 1',
        hizbNumber: 1,
        rub: 'الربع رقم 1',
        rubNumber: 1,
        quarterInHizb: 1,
        quarterIndex: 1,
        rubJuz: 1,
    });
});

test('divisionLabel: 2:26 starts Rub\' 2 (same juz, same hizb)', () => {
    const d = divisionLabel(2, 26);
    assert.equal(d.juzWord, 'الجزء الأول');
    assert.equal(d.hizb, 'الحزب رقم 1');
    assert.equal(d.rub, 'الربع رقم 2');
    assert.equal(d.quarterInHizb, 2);
    assert.equal(divisionLabel(2, 25).rub, 'الربع رقم 1');
});

test('divisionLabel: 2:74/2:75 boundary starts Hizb 2', () => {
    assert.equal(divisionLabel(2, 74).hizb, 'الحزب رقم 1');
    assert.equal(divisionLabel(2, 74).rub, 'الربع رقم 4');
    const d = divisionLabel(2, 75);
    assert.equal(d.hizb, 'الحزب رقم 2');
    assert.equal(d.rub, 'الربع رقم 5');
    assert.equal(d.quarterInHizb, 1);
});

test('divisionLabel: first ayah of Juz 2 (2:142) is Juz 2 / Hizb 3 / Rub\' 1', () => {
    const d = divisionLabel(2, 142);
    assert.equal(d.juz, 2);
    assert.equal(d.juzWord, 'الجزء الثاني');
    assert.equal(d.hizb, 'الحزب رقم 3'); // hizb numbers continue across juz
    assert.equal(d.rub, 'الربع رقم 1');
    assert.equal(divisionLabel(2, 141).juzWord, 'الجزء الأول');
});

test('divisionLabel: juz words only, 30 juz, last verse is Juz 30 / Hizb 60', () => {
    assert.equal(JUZ_WORDS.length, 30);
    assert.equal(JUZ_WORDS[0], 'الأول');
    assert.equal(JUZ_WORDS[29], 'الثلاثون');
    const d = divisionLabel(114, 6);
    assert.equal(d.juzWord, 'الجزء الثلاثون');
    assert.equal(d.hizb, 'الحزب رقم 60');
    assert.equal(d.rub, 'الربع رقم 8');
    assert.ok(!/\d/.test(d.juzWord), 'juz must be words, never digits');
});

test('divisionLabel: the 3:92 one-ayah edge keeps the quarter it belongs to', () => {
    const d = divisionLabel(3, 92);
    assert.equal(d.juzWord, 'الجزء الرابع');
    assert.equal(d.hizb, 'الحزب رقم 6');
    assert.equal(d.rub, 'الربع رقم 8'); // quarter 24 = 8th rub' of juz 3
    assert.equal(d.rubJuz, 3);
});

test('nextDivisionChange: next ayah where any division changes', () => {
    assert.deepEqual(nextDivisionChange(2, 25), { surah: 2, ayah: 26 });
    assert.deepEqual(nextDivisionChange(2, 74), { surah: 2, ayah: 75 });
    assert.deepEqual(nextDivisionChange(2, 141), { surah: 2, ayah: 142 });
    assert.deepEqual(nextDivisionChange(3, 91), { surah: 3, ayah: 92 }); // juz 4 starts
    assert.deepEqual(nextDivisionChange(3, 92), { surah: 3, ayah: 93 }); // hizb 7 starts
    assert.deepEqual(nextDivisionChange(100, 9), null); // last quarter: nothing changes after
    assert.deepEqual(nextDivisionChange(114, 6), null);
    assert.equal(divisionChanges().length, 241); // 240 quarters + juz 4 start 3:92
});

/* ------------------------------------------------------------------ */
/* Spreads + headers                                                   */
/* ------------------------------------------------------------------ */

test('spreadForPage: RTL — right page is the earlier one', () => {
    assert.deepEqual(spreadForPage(2), [2, 3]);
    assert.deepEqual(spreadForPage(3), [2, 3]);
    assert.deepEqual(spreadForPage(4), [4, 5]);
    assert.deepEqual(spreadForPage(5), [4, 5]);
    assert.deepEqual(spreadForPage(603), [602, 603]);
    assert.deepEqual(spreadForPage(1), [1, null]); // first page stands alone
    assert.deepEqual(spreadForPage(604), [604, null]); // last page stands alone
});

test('surahStartPage + header file names', () => {
    assert.equal(surahStartPage(1), 1);
    assert.equal(surahStartPage(2), 2);
    assert.equal(surahStartPage(3), 50);
    assert.equal(surahStartPage(36), 440);
    assert.equal(surahStartPage(114), 604);
    assert.equal(surahHeaderFile(1), '1.png');
    assert.equal(surahHeaderFile(114), '114.png');
    assert.equal(surahHeaderPath(2), 'resources/images/surah-headers/2.png');
});

test('real surah-header images exist for surahs 1 and 2 (minimum)', () => {
    for (const s of [1, 2]) {
        const p = join(HEADERS_DIR, surahHeaderFile(s));
        assert.ok(existsSync(p), `missing header ${p}`);
        assert.ok(statSync(p).size > 1000, `header ${p} suspiciously small`);
    }
});

test('real surah-header images exist for all 114 surahs', () => {
    const files = readdirSync(HEADERS_DIR).filter((f) => f.endsWith('.png'));
    assert.equal(files.length, 114);
    for (let s = 1; s <= 114; s++) {
        const p = join(HEADERS_DIR, `${s}.png`);
        assert.ok(existsSync(p), `missing header for surah ${s}`);
        assert.ok(statSync(p).size > 1000, `header for surah ${s} suspiciously small`);
    }
});

/* ------------------------------------------------------------------ */
/* Animation: transform-only, NEVER opacity                            */
/* ------------------------------------------------------------------ */

test('animation helpers never mention opacity (text must never fade)', () => {
    assert.deepEqual(ANIMATION_MODES, ['flip', 'slide']);
    assert.equal(resolveAnimationMode('slide'), 'slide');
    assert.equal(resolveAnimationMode('flip'), 'flip');
    assert.equal(resolveAnimationMode('bogus'), 'flip');
    assert.equal(resolveAnimationMode(undefined), 'flip');
    for (const mode of ANIMATION_MODES) {
        for (const dir of ['next', 'prev']) {
            for (const p of [0, 0.5, 1]) {
                const t = pageTurnTransform(mode, dir, p);
                assert.ok(!t.includes('opacity'), `transform contains opacity: ${t}`);
                const style = pageTurnStyle(mode, dir, p);
                assert.ok(!JSON.stringify(style).includes('opacity'), 'style contains opacity');
                assert.ok('transform' in style && 'transition' in style);
            }
            const frames = pageTurnKeyframes(mode, dir);
            assert.ok(frames.length >= 2);
            assert.ok(!JSON.stringify(frames).includes('opacity'), 'keyframes contain opacity');
            assert.ok(frames.every((f) => Object.keys(f).every((k) => k === 'transform')));
        }
    }
});

test('flip rotates, slide translates, both rest flat at progress 1', () => {
    assert.ok(pageTurnTransform('flip', 'next', 0).includes('rotateY(0.00deg)'));
    assert.ok(pageTurnTransform('flip', 'next', 0.5).includes('rotateY(-90.00deg)'));
    assert.ok(pageTurnTransform('flip', 'prev', 0.5).includes('rotateY(90.00deg)'));
    assert.ok(pageTurnTransform('slide', 'next', 0).includes('translateX(100.00%)'));
    assert.ok(pageTurnTransform('slide', 'prev', 0).includes('translateX(-100.00%)'));
    assert.ok(pageTurnTransform('slide', 'next', 1).includes('translateX(0.00%)'));
    assert.ok(pageTurnTransform('flip', 'next', 1).includes('rotateY(-180.00deg)'));
});
