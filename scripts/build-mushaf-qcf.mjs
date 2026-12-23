// Build resources/data/mushaf-qcf.json — the mushaf page/division index.
//
// Sources (both already shipped in resources/data):
//   qcf-lines.json      Madinah mushaf layout: { "1".."604": lines[][] of
//                       tokens { s, a, t } } — page↔ayah mapping and surah
//                       starts are derived from it exactly.
//   tafseerMouaser.json 6236 entries with jozz/page/sura_no/aya_no — the
//                       first ayah of each jozz gives the 30 juz starts
//                       exactly (cross-checked against qcf-lines below).
//
// Hizb (60) and quarter/rub' (240) start pages are NOT in either source
// (the ۞ rub' markers inside qcf-lines tokens are incomplete), so they are
// derived by dividing each juz page-span into 8 equal parts and rounding to
// the nearest page. Those pages are therefore approximate — the generated
// file says so in meta.derivation.
//
// Output is deterministic: stable key order, no timestamps. Re-running this
// script on unchanged inputs produces a byte-identical file.
//
// Usage: node scripts/build-mushaf-qcf.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'resources', 'data');

const PAGE_COUNT = 604;
const SURAH_COUNT = 114;
const JUZ_COUNT = 30;
const QUARTERS_PER_JUZ = 8; // 1 juz = 2 hizb = 8 quarters (rub')

function readJson(name) {
    // tafseerMouaser.json starts with a UTF-8 BOM; JSON.parse rejects it.
    const text = readFileSync(join(dataDir, name), 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(text);
}

function fail(message) {
    throw new Error(`build-mushaf-qcf: ${message}`);
}

// ---------- pages, surah starts, ayah→page (from qcf-lines) ----------

const qcfLines = readJson('qcf-lines.json');

const pages = {};
const surahStartPage = new Array(SURAH_COUNT + 1).fill(null); // index = surah
const ayahPage = {}; // "surah:ayah" -> page, inserted in reading order

for (let page = 1; page <= PAGE_COUNT; page += 1) {
    const lines = qcfLines[String(page)];
    if (!Array.isArray(lines) || lines.length === 0) fail(`page ${page} missing from qcf-lines.json`);

    const starts = []; // surahs whose first ayah begins on this page
    const surahs = []; // distinct surahs present, in reading order
    const ayat = []; // distinct [surah, ayah] pairs, in reading order
    const seenSurah = new Set();
    const seenAyah = new Set();

    for (const line of lines) {
        for (const token of line) {
            const s = Number(token?.s);
            const a = Number(token?.a);
            if (!Number.isInteger(s) || s < 1 || s > SURAH_COUNT) fail(`page ${page}: bad token surah ${token?.s}`);
            if (!Number.isInteger(a) || a < 1) fail(`page ${page}: bad token ayah ${token?.a}`);

            if (!seenSurah.has(s)) {
                seenSurah.add(s);
                surahs.push(s);
            }
            const key = `${s}:${a}`;
            if (!seenAyah.has(key)) {
                seenAyah.add(key);
                ayat.push([s, a]);
                if (!(key in ayahPage)) ayahPage[key] = page;
            }
            if (a === 1 && surahStartPage[s] === null) {
                surahStartPage[s] = page;
                starts.push(s);
            }
        }
    }

    if (ayat.length === 0) fail(`page ${page} has no ayat`);
    pages[String(page)] = {
        starts,
        surahs,
        first: ayat[0],
        last: ayat[ayat.length - 1],
        ayat,
    };
}

for (let s = 1; s <= SURAH_COUNT; s += 1) {
    if (surahStartPage[s] === null) fail(`surah ${s} never starts in qcf-lines.json`);
}

// ---------- juz starts (exact, from tafseerMouaser jozz) ----------

const tafseer = readJson('tafseerMouaser.json');
if (!Array.isArray(tafseer)) fail('tafseerMouaser.json is not an array');

// First ayah of each jozz = smallest (sura_no, aya_no) among its entries.
// All numeric fields in that file are strings.
const juzFirst = new Map();
for (const entry of tafseer) {
    const jozz = Number(entry?.jozz);
    const surah = Number(entry?.sura_no);
    const ayah = Number(entry?.aya_no);
    const page = Number(entry?.page);
    if (![jozz, surah, ayah, page].every(Number.isInteger)) continue;
    const prev = juzFirst.get(jozz);
    if (!prev || surah < prev.surah || (surah === prev.surah && ayah < prev.ayah)) {
        juzFirst.set(jozz, { surah, ayah, page });
    }
}

const juz = [];
for (let n = 1; n <= JUZ_COUNT; n += 1) {
    const first = juzFirst.get(n);
    if (!first) fail(`juz ${n} missing from tafseerMouaser.json`);
    // Cross-check: the tafseer page must agree with the qcf-lines layout.
    const qcfPage = ayahPage[`${first.surah}:${first.ayah}`];
    if (qcfPage !== first.page) {
        fail(`juz ${n} starts at ${first.surah}:${first.ayah}: tafseer says page ${first.page}, qcf-lines says page ${qcfPage}`);
    }
    if (n > 1 && first.page <= juz[n - 2].page) fail(`juz ${n} start page ${first.page} is not after juz ${n - 1}`);
    juz.push({ n, page: first.page, surah: first.surah, ayah: first.ayah });
}

// ---------- hizb / quarter starts (approximate: divide each juz span) ----------

const quarter = [];
for (let j = 0; j < JUZ_COUNT; j += 1) {
    const start = juz[j].page;
    const endExclusive = j + 1 < JUZ_COUNT ? juz[j + 1].page : PAGE_COUNT + 1;
    const span = endExclusive - start;
    for (let k = 0; k < QUARTERS_PER_JUZ; k += 1) {
        quarter.push({
            n: j * QUARTERS_PER_JUZ + k + 1,
            page: start + Math.round((k * span) / QUARTERS_PER_JUZ),
        });
    }
}
for (let i = 1; i < quarter.length; i += 1) {
    if (quarter[i].page <= quarter[i - 1].page) fail(`quarter ${quarter[i].n} page is not increasing`);
}

// Hizb h starts where its first quarter starts: 1 hizb = 4 quarters, so
// hizb h begins at quarter 4(h - 1) + 1 (hizb 3 = quarter 9 = juz 2).
const hizb = [];
for (let n = 1; n <= JUZ_COUNT * 2; n += 1) {
    hizb.push({ n, page: quarter[(n - 1) * 4].page });
}

// ---------- assemble + serialize ----------

const data = {
    meta: {
        version: 1,
        pageCount: PAGE_COUNT,
        surahCount: SURAH_COUNT,
        ayahCount: Object.keys(ayahPage).length,
        derivedFrom: ['resources/data/qcf-lines.json', 'resources/data/tafseerMouaser.json'],
        generatedBy: 'scripts/build-mushaf-qcf.mjs',
        derivation:
            'Page↔ayah mapping and surah start pages are exact, derived from the Madinah mushaf ' +
            'layout in qcf-lines.json. Juz start ayahs/pages are exact, from the jozz field of ' +
            'tafseerMouaser.json (cross-checked against qcf-lines). Hizb and quarter (rub\') start ' +
            'pages are approximate: each juz page-span divided into 8 equal parts, rounded to the ' +
            'nearest page, because neither source records them exactly.',
    },
    pages,
    surahStartPage,
    ayahPage,
    divisions: { juz, hizb, quarter },
};

// Compact but readable: one page per line, ayahPage grouped one surah per
// line, divisions one entry per line. Every value goes through
// JSON.stringify, so the result is plain JSON with a stable key order.
function serialize(d) {
    const lines = [];
    lines.push('{');
    lines.push(` "meta": ${JSON.stringify(d.meta, null, 1).replace(/\n/g, '\n ')},`);
    lines.push(' "pages": {');
    for (let p = 1; p <= PAGE_COUNT; p += 1) {
        const comma = p < PAGE_COUNT ? ',' : '';
        lines.push(`  ${JSON.stringify(String(p))}: ${JSON.stringify(d.pages[String(p)])}${comma}`);
    }
    lines.push(' },');
    lines.push(` "surahStartPage": ${JSON.stringify(d.surahStartPage)},`);
    lines.push(' "ayahPage": {');
    const ayahEntries = Object.entries(d.ayahPage);
    let currentSurah = null;
    let chunk = [];
    const flush = (last) => {
        if (chunk.length === 0) return;
        lines.push(`  ${chunk.join(',')}${last ? '' : ','}`);
        chunk = [];
    };
    for (const [key, page] of ayahEntries) {
        const surah = Number(key.split(':')[0]);
        if (currentSurah !== null && surah !== currentSurah) flush(false);
        currentSurah = surah;
        chunk.push(`${JSON.stringify(key)}:${page}`);
    }
    flush(true);
    lines.push(' },');
    lines.push(' "divisions": {');
    const divisionKinds = ['juz', 'hizb', 'quarter'];
    divisionKinds.forEach((kind, kindIndex) => {
        lines.push(`  ${JSON.stringify(kind)}: [`);
        d.divisions[kind].forEach((entry, i) => {
            const comma = i < d.divisions[kind].length - 1 ? ',' : '';
            lines.push(`   ${JSON.stringify(entry)}${comma}`);
        });
        lines.push(`  ]${kindIndex < divisionKinds.length - 1 ? ',' : ''}`);
    });
    lines.push(' }');
    lines.push('}');
    return `${lines.join('\n')}\n`;
}

const output = serialize(data);

// Sanity: the serialized form must parse back to the same structure.
const reparsed = JSON.parse(output);
if (Object.keys(reparsed.pages).length !== PAGE_COUNT) fail('serialized pages count mismatch');
if (Object.keys(reparsed.ayahPage).length !== data.meta.ayahCount) fail('serialized ayahPage count mismatch');
if (reparsed.divisions.juz.length !== JUZ_COUNT) fail('serialized juz count mismatch');
if (reparsed.divisions.hizb.length !== JUZ_COUNT * 2) fail('serialized hizb count mismatch');
if (reparsed.divisions.quarter.length !== JUZ_COUNT * QUARTERS_PER_JUZ) fail('serialized quarter count mismatch');

const outPath = join(dataDir, 'mushaf-qcf.json');
writeFileSync(outPath, output, 'utf8');
console.log(
    `wrote resources/data/mushaf-qcf.json (${output.length} bytes): ` +
        `${PAGE_COUNT} pages, ${data.meta.ayahCount} ayat, ` +
        `${juz.length} juz / ${hizb.length} hizb / ${quarter.length} quarters`,
);
