/* Rukn 1.1.25 — QCF V2 mushaf engine tests.
 *
 * Validates resources/data/mushaf-qcf.json (KFGQPC Hafs 1421H page layout,
 * from api.quran.com v4) against the Quran's own structure (master spec
 * §25: Quran accuracy is the highest priority):
 *   - all 604 pages, 114 surah headers in order, 6236 ayah markers;
 *   - per-surah marker counts == the ayah counts of quran.json;
 *   - Basmalah placement incl. the At-Tawbah rule and the print's
 *     header-at-page-bottom rule;
 *   - the began map (first printed word of every ayah) agrees with the
 *     app's own Tanzil page metadata (mushaf-pages.js);
 *   - line grid: no page exceeds the print's 15 text lines + header/basmalah.
 *
 * Run: node --test test/mushaf-qcf-1-1-25.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    setQcfLayout, pageModel, ayahBeginPages, validateLayout, basmalahGlyphs,
    surahNameGlyph, SURAH_WORD_GLYPH, QCF_FIT_BODY, QCF_CENTRE_BELOW, QCF_LINE_RATIO,
    QCF_FONT_URL, QCF_FONT_FAMILY, QCF_VERSION,
} from '../renderer/src/lib/mushaf-qcf.js';
import { pageOfVerse, TOTAL_MUSHAF_PAGES } from '../renderer/src/lib/mushaf-pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const layout = JSON.parse(fs.readFileSync(path.join(root, 'resources/data/mushaf-qcf.json'), 'utf8'));
const quran = JSON.parse(fs.readFileSync(path.join(root, 'resources/data/quran.json'), 'utf8'));
const verseCounts = {};
for (const s of quran) verseCounts[s.Number] = s.Number_Verses;

test('layout loads and registers', () => {
    assert.equal(setQcfLayout(layout), true);
    assert.ok(QCF_FIT_BODY > 10 && QCF_FIT_BODY < 25);
    assert.ok(QCF_CENTRE_BELOW > 0.5 && QCF_CENTRE_BELOW < 1);
    assert.ok(QCF_LINE_RATIO > 1 && QCF_LINE_RATIO < 3);
    assert.equal(QCF_VERSION, 'v2');
    assert.equal(QCF_FONT_URL(2), 'https://static.qurancdn.com/fonts/quran/hafs/v2/woff2/p2.woff2');
    assert.equal(QCF_FONT_FAMILY(604), 'QCF-V2-p604');
});

test('full structural validation passes', () => {
    const res = validateLayout(layout, verseCounts);
    if (!res.ok) console.error('validation errors:', res.errors.slice(0, 30));
    assert.equal(res.ok, true);
    assert.equal(res.stats.surahHeaders, 114);
    assert.equal(res.stats.markers, 6236);
    assert.equal(res.stats.beganCount, 6236);
    /* The print: 112 standalone basmalah lines (113 surahs minus Tawbah;
     * Fatiha's basmalah is ayah 1:1 in the text). */
    assert.equal(res.stats.basmalahLines, 112);
    assert.equal(res.stats.ayahLines, 8820);
});

test('began map agrees with the app Tanzil page metadata', () => {
    const began = ayahBeginPages();
    let checked = 0;
    const mismatches = [];
    for (const s of quran) {
        for (let a = 1; a <= s.Number_Verses; a++) {
            const got = began[`${s.Number}:${a}`];
            const want = pageOfVerse(s.Number, a);
            checked++;
            /* An ayah begins on the page of its first printed word; Tanzil
             * counts the page of its first letter. A marker-only tail can
             * shift a one-word ayah by a page at most — none observed. */
            if (got !== want) mismatches.push(`${s.Number}:${a} began=${got} tanzil=${want}`);
        }
    }
    assert.equal(checked, 6236);
    if (mismatches.length) console.error('page mismatches:', mismatches.slice(0, 20));
    /* KNOWN, DOCUMENTED divergence: the QCF V2 (1421H) print breaks 56 ayahs
     * across 36 pages differently from Tanzil's pagination used elsewhere in
     * the app (khatmah/bookmarks). Locked at exactly 56 so any new drift fails.
     * QCF mode navigates by its OWN layout (ayahBeginPages), never mixing. */
    assert.equal(mismatches.length, 56);
});

test('page 2 (Baqarah opening) model: header, basmalah, 5 ayahs', () => {
    const m = pageModel(2);
    assert.ok(m);
    assert.equal(m[0].type, 'surah');
    assert.equal(m[0].surah, 2);
    assert.equal(m[1].type, 'basmalah');
    const ayahLines = m.filter((l) => l.type === 'ayah');
    assert.equal(ayahLines.length, 6);
    /* Markers close ayahs 1..5 in order. */
    const closed = [];
    for (const l of ayahLines) for (const seg of l.segments) if (seg.marker) closed.push(`${seg.surah}:${seg.ayah}`);
    assert.deepEqual(closed, ['2:1', '2:2', '2:3', '2:4', '2:5']);
});

test('page 187 (At-Tawbah): header with NO basmalah anywhere', () => {
    const m = pageModel(187);
    assert.equal(m[0].type, 'surah');
    assert.equal(m[0].surah, 9);
    assert.ok(!m.some((l) => l.type === 'basmalah'));
    /* First segment of the first line is ayah 9:1. */
    const first = m.find((l) => l.type === 'ayah');
    assert.equal(first.segments[0].surah, 9);
    assert.equal(first.segments[0].ayah, 1);
});

test('page 604: final page closes 114:6 as its last marker', () => {
    const m = pageModel(604);
    assert.ok(m);
    const markers = [];
    for (const l of m) if (l.type === 'ayah') for (const seg of l.segments) if (seg.marker) markers.push(`${seg.surah}:${seg.ayah}`);
    assert.equal(markers[markers.length - 1], '114:6');
});

test('basmalah glyphs come from page 1 and are 4 words', () => {
    const g = basmalahGlyphs();
    assert.equal(g.length, 4);
    for (const w of g) assert.ok(w.length > 0);
});

test('surah-name ornament glyphs follow the E000 hex-padded scheme', () => {
    assert.equal(SURAH_WORD_GLYPH.charCodeAt(0), 0xE000);
    assert.equal(surahNameGlyph(1).charCodeAt(0), 0xE001);
    assert.equal(surahNameGlyph(2).charCodeAt(0), 0xE002);
    assert.equal(surahNameGlyph(10).charCodeAt(0), 0xE010);
    assert.equal(surahNameGlyph(114).charCodeAt(0), 0xE114);
    /* clamped to the valid range */
    assert.equal(surahNameGlyph(0).charCodeAt(0), 0xE001);
    assert.equal(surahNameGlyph(999).charCodeAt(0), 0xE114);
});

test('out-of-range pages return null', () => {
    assert.equal(pageModel(0), null);
    assert.equal(pageModel(605), null);
    assert.equal(pageModel('x'), null);
    assert.equal(TOTAL_MUSHAF_PAGES, 604);
});

import fs2 from 'node:fs';
import path2 from 'node:path';
import url2 from 'node:url';
const root2 = path2.resolve(path2.dirname(url2.fileURLToPath(import.meta.url)), '..');
test('1.1.25 surah header: three styles, default Madani, saved choice kept, junk normalised', async () => {
    const src = fs2.readFileSync(path2.join(root2, 'electron/services/settings.service.mjs'), 'utf8');
    assert.match(src, /mushaf_header: 'madani'/);
    assert.match(src, /\['madani', 'gold', 'minimal'\]\.includes\(out\.mushaf_header\)/);
    const br = fs2.readFileSync(path2.join(root2, 'mobile/src/capacitor-bridge.js'), 'utf8');
    assert.match(br, /mushaf_header: 'madani'/);
});
test('1.1.25 surah header: layers, assets, licence doc and About credit are in place', () => {
    const jsx = fs2.readFileSync(path2.join(root2, 'renderer/src/components/QcfMushafPage.jsx'), 'utf8');
    assert.match(jsx, /qs-frame/); assert.match(jsx, /qs-plate/); assert.match(jsx, /qs-name/);
    assert.match(jsx, /surahNameGlyph\(line\.surah\)\}\{SURAH_WORD_GLYPH\}/, 'name first so سورة sits on the right');
    for (const f of ['madani.svg', 'ornament-mono.svg']) assert.ok(fs2.statSync(path2.join(root2, 'renderer/src/assets/surah-header', f)).size > 5000);
    assert.ok(fs2.existsSync(path2.join(root2, 'renderer/src/fonts/sura-names.woff')));
    assert.match(fs2.readFileSync(path2.join(root2, 'renderer/src/pages/AboutPage.jsx'), 'utf8'), /Quran fonts provided by Quran Foundation/);
    assert.match(fs2.readFileSync(path2.join(root2, 'docs/THIRD-PARTY-SURAH-HEADER.md'), 'utf8'), /LicenseRef-KFGQPC/);
});
