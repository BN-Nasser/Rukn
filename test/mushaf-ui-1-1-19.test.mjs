import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    spreadForPage,
    nextSpreadPage, prevSpreadPage,
    isAyahEndWord, lineAyahSegments, surahStartsInLines,
    qcfLinesForPage, qcfPageRange,
} from '../renderer/src/lib/mushaf-display-1-1-19.js';
import { TAFSIR_OPTIONS } from '../renderer/src/lib/mushaf-fill.js';

/* Rukn 1.1.19 — UI wiring helpers for the Madinah display (Task D2).
 * Pure logic only: spread navigation, QCF line → ayah segments,
 * surah-start detection, and the wiring contracts (DATASETS allows
 * the new names, TAFSIR_OPTIONS is the one 7-source list). */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const qcf = JSON.parse(readFileSync(join(ROOT, 'resources/data/qcf-lines.json'), 'utf-8'));

/* ---------- spread navigation ---------- */

test('spread walk: [1], [2,3], …, [602,603], [604] — 303 spreads', () => {
    const spreads = [];
    let p = 1;
    spreads.push(spreadForPage(p));
    while (true) {
        const n = nextSpreadPage(p);
        if (n == null) break;
        p = n;
        spreads.push(spreadForPage(p));
    }
    assert.equal(spreads.length, 303);
    assert.deepEqual(spreads[0], [1, null]);
    assert.deepEqual(spreads[1], [2, 3]);
    assert.deepEqual(spreads[301], [602, 603]);
    assert.deepEqual(spreads[302], [604, null]);
    assert.equal(nextSpreadPage(604), null);
    assert.equal(nextSpreadPage(603), 604);
    assert.equal(nextSpreadPage(2), 4);
    assert.equal(nextSpreadPage(3), 4);
});

test('prevSpreadPage mirrors nextSpreadPage', () => {
    assert.equal(prevSpreadPage(1), null);
    assert.equal(prevSpreadPage(2), 1);
    assert.equal(prevSpreadPage(3), 1);
    assert.equal(prevSpreadPage(4), 2);
    assert.equal(prevSpreadPage(604), 602);
    assert.equal(prevSpreadPage(603), 600);
    for (let p = 2; p <= 604; p++) {
        /* next(prev(p)) is the right page of p's own spread. */
        assert.equal(nextSpreadPage(prevSpreadPage(p)), spreadForPage(p)[0], `p=${p}`);
    }
});

/* ---------- ayah-end words + line segments ---------- */

test('isAyahEndWord: Arabic-Indic digits only', () => {
    assert.equal(isAyahEndWord({ s: 2, a: 1, t: '١' }), true);
    assert.equal(isAyahEndWord({ s: 2, a: 7, t: '٢٨٦' }), true);
    assert.equal(isAyahEndWord({ s: 2, a: 1, t: 'الٓمٓ' }), false);
    assert.equal(isAyahEndWord({ s: 2, a: 1, t: '١٢a' }), false);
    assert.equal(isAyahEndWord({ s: 2, a: 1, t: '' }), false);
    assert.equal(isAyahEndWord(null), false);
});

test('lineAyahSegments: page 2 line 1 splits at ayah ends', () => {
    const line = qcfLinesForPage(2, qcf)[0];
    const segs = lineAyahSegments(line);
    assert.equal(segs[0].surah, 2);
    assert.equal(segs[0].ayah, 1);
    assert.deepEqual(segs[0].words, ['الٓمٓ']);
    assert.equal(segs[0].endNum, '١');
    assert.equal(segs[1].ayah, 2);
    assert.equal(segs[1].words[0], 'ذَٰلِكَ');
    /* Every word of the line is accounted for: text words + end numbers. */
    const accounted = segs.reduce((n, s) => n + s.words.length + (s.endNum ? 1 : 0), 0);
    assert.equal(accounted, line.length);
});

test('lineAyahSegments: a line opening with an end number renders the marker alone', () => {
    const lines = qcfLinesForPage(600, qcf);
    const idx = lines.findIndex((l) => l.length && isAyahEndWord(l[0]));
    assert.ok(idx >= 0, 'page 600 has a line starting with an end number');
    const segs = lineAyahSegments(lines[idx]);
    assert.equal(segs[0].words.length, 0);
    assert.ok(segs[0].endNum);
    assert.equal(segs[0].ayah, Number(segs[0].endNum.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
});

test('lineAyahSegments: all 604 pages segment without losing words', () => {
    for (let p = 1; p <= 604; p++) {
        for (const line of qcfLinesForPage(p, qcf)) {
            const segs = lineAyahSegments(line);
            const accounted = segs.reduce((n, s) => n + s.words.length + (s.endNum ? 1 : 0), 0);
            assert.equal(accounted, line.length, `page ${p}: words lost in segmentation`);
            for (const s of segs) assert.ok(s.words.length > 0 || s.endNum, `page ${p}: empty segment without a marker`);
        }
    }
});

/* ---------- surah starts ---------- */

test('surahStartsInLines: page 2 starts surah 2 at line 0', () => {
    assert.deepEqual(surahStartsInLines(qcfLinesForPage(2, qcf)), [{ surah: 2, lineIndex: 0 }]);
});

test('surahStartsInLines: page 600 starts surahs 101 and 102 mid-page', () => {
    const starts = surahStartsInLines(qcfLinesForPage(600, qcf));
    assert.deepEqual(starts.map((s) => s.surah), [101, 102]);
    assert.ok(starts.every((s) => s.lineIndex > 0));
});

test('surahStartsInLines: every surah starts exactly once, at a line start', () => {
    const seen = new Map();
    for (let p = 1; p <= 604; p++) {
        for (const s of surahStartsInLines(qcfLinesForPage(p, qcf))) {
            assert.ok(!seen.has(s.surah), `surah ${s.surah} starts twice`);
            seen.set(s.surah, p);
        }
    }
    assert.equal(seen.size, 114);
    assert.equal(seen.get(1), 1);
    assert.equal(seen.get(9), 187);
    assert.equal(seen.get(114), 604);
});

test('division verse: spread [2,3] opens at 2:1', () => {
    const range = qcfPageRange(2, qcf);
    assert.deepEqual(range.first, { s: 2, a: 1 });
});

/* ---------- wiring contracts ---------- */

test('TAFSIR_OPTIONS is the one 7-source list', () => {
    assert.equal(TAFSIR_OPTIONS.length, 7);
    assert.deepEqual(
        TAFSIR_OPTIONS.map((o) => o.id),
        ['mouaser', 'jalalayn', 'saadi', 'baghawi', 'ibnkathir', 'qurtubi', 'tabari'],
    );
    assert.deepEqual(
        TAFSIR_OPTIONS.map((o) => o.dataset),
        ['tafseerMouaser', 'tafseerJalalayn', 'tafseerSaadi', 'tafseerBaghawi', 'tafseerIbnKathir', 'tafseerQurtubi', 'tafseerTabari'],
    );
    for (const o of TAFSIR_OPTIONS) {
        assert.ok(o.name && o.source, `${o.id} needs a name and a verbatim source`);
    }
});

test('data.service DATASETS allows qcf-lines and the five new tafsirs', () => {
    const src = readFileSync(join(ROOT, 'electron/services/data.service.mjs'), 'utf-8');
    for (const name of ['qcf-lines', 'tafseerSaadi', 'tafseerBaghawi', 'tafseerIbnKathir', 'tafseerQurtubi', 'tafseerTabari']) {
        assert.ok(src.includes(`'${name}'`), `DATASETS must allow ${name}`);
    }
});

test('altaqwaa:// protocol serves surah-header images', () => {
    const src = readFileSync(join(ROOT, 'electron/window/main-window.mjs'), 'utf-8');
    assert.ok(src.includes(`host === 'mushaf-headers'`), 'main-window must serve the mushaf-headers host');
    assert.ok(src.includes(`'images', 'surah-headers'`), 'headers must come from resources/images/surah-headers');
});

test('QuranPage wires the Madinah display (no classic-flip deletion)', () => {
    const src = readFileSync(join(ROOT, 'renderer/src/pages/QuranPage.jsx'), 'utf-8');
    for (const token of [
        'qcfLinesForPage', 'spreadForPage', 'divisionLabel', 'surahHeaderImgUrl',
        'openTafsir', 'tafsirPageContent', 'createRepeatWizard',
        'MadinahPage', 'OppositeTafsirPage', 'RepeatWizardPanel',
        "mushaf_display", 'mushaf_turn_animation',
    ]) {
        assert.ok(src.includes(token), `QuranPage must wire ${token}`);
    }
    /* The old modes stay: classic flip, fill, verse, scroll. */
    for (const token of ['VerseFlow', 'FillPageFlow', 'VerseByVerse', "readingMode === 'scroll'"]) {
        assert.ok(src.includes(token), `QuranPage must keep ${token}`);
    }
    /* No opacity in the turn animation CSS. */
    const css = readFileSync(join(ROOT, 'renderer/src/styles/theme.css'), 'utf-8');
    const turnBlock = css.slice(css.indexOf('.mushaf-turn-flip-next'));
    assert.ok(turnBlock.includes('@keyframes mushaf-turn-flip-next'));
    assert.ok(!/mushaf-turn-[a-z-]+ \{[^}]*opacity/.test(css), 'turn animations must be transform-only');
});
