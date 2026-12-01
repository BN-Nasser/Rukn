#!/usr/bin/env node
/* ============================================================================
 * Rukn — build tadabbur datasets (reading & tadabbur, 1.1.17)
 * ----------------------------------------------------------------------------
 * Turns the downloaded verbatim sources (see SOURCES below) into the compact
 * JSON files the app ships under resources/data/tadabbur/. Run:
 *   node scripts/build-tadabbur-data.mjs [downloads-dir]
 * Downloads dir defaults to /tmp/tadabbur/qp (Quranpedia dumps fetched
 * 2026-12-01, manifest version 2026-12-01).
 *
 * SOURCES (all verbatim — nothing is written by the app):
 *  - Word meanings: «السراج في بيان غريب القرآن» (محمد بن عبد العزيز
 *    الخضيري) via Quranpedia meanings.json.gz — per-word Arabic meaning.
 *  - Morphology/roots: Quranic Arabic Corpus (Dr. Kais Dukes,
 *    corpus.quran.com, GNU GPL) via Quranpedia morphology.json.gz —
 *    per-word translation, transliteration, POS, root, lemma.
 *  - I'rab: «الجدول في إعراب القرآن الكريم» (محمود بن عبد الرحيم صافي،
 *    دار الرشيد 1418هـ) via Quranpedia e3rab-book-1772.json.gz.
 *    NOTE: the i'rab of Qasim Da'as (used by the Ayat app) is NOT
 *    published as an open dataset — al-Jadwal is used instead, complete
 *    (6,233 ayahs) and attributed. See TADABBUR-1-1-17.md.
 *  - Asbab al-nuzul: «أسباب نزول القرآن» (الواحدي) via Quranpedia
 *    asbab-book-2919.json.gz (564 ayahs have a reported reason).
 *  - Surah info: Quranpedia surahs.json.gz (introduction, names,
 *    virtues with hadith references, topics, purposes, revelation).
 *  - Topics: Quranpedia topics-index.json.gz (topic -> ayahs).
 *  - Urdu translation: «الترجمة الأردية» (محمد إبراهيم جوناكري، مجمع
 *    الملك فهد 1417هـ) via Quranpedia translation book 1966.
 *    English translation reuses quran.json's `en` (Sahih International)
 *    — no second English file is shipped.
 *  - Warsh mushaf: «مصحف ورش» (مجمع الملك فهد) via Quranpedia
 *    mushafs-4.json.gz (6,214 ayahs, 604 pages, Warsh numbering;
 *    number_in_hafs maps each ayah to its Hafs number).
 *  - Tajweed coloring is NOT built here — see
 *    scripts/tadabbur-tajweed.py (quranic-phonemizer engine).
 *
 * HTML in the book texts is stripped to plain text (tags removed,
 * <br> -> newline, entities decoded); the WORDS are verbatim.
 * ========================================================================== */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';

const QP = process.argv[2] || '/tmp/tadabbur/qp';
const ROOT = process.argv[3] || process.env.RUKN_ROOT || path.resolve(process.env.HOME || '~', 'workspace/rukn/source');
const QURAN = JSON.parse(readFileSync(path.join(ROOT, 'resources/data/quran.json'), 'utf8'));
const OUT = path.join(ROOT, 'resources/data/tadabbur');

function loadGz(name) {
    return JSON.parse(gunzipSync(readFileSync(path.join(QP, name))).toString('utf8'));
}
function loadJson(name) {
    return JSON.parse(readFileSync(path.join(QP, name), 'utf8'));
}
function stripHtml(html) {
    if (html == null) return null;
    let s = String(html);
    s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?p[^>]*>/gi, '\n').replace(/<\/div>/gi, '\n');
    s = s.replace(/<[^>]+>/g, '');
    s = s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
        .replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    s = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n');
    s = s.replace(/\n{3,}/g, '\n\n').trim();
    return s || null;
}
/* Remove the book's running headers (volume/page + surah/ayah banner)
 * from an i'rab entry — they are print furniture, not content. */
function cleanIrab(joined) {
    if (!joined) return null;
    /* Keep only the «الإعراب» section: the «الصرف» (morphology — the
     * words panel already covers it) and «البلاغة» (rhetoric) sections
     * are dropped, which cuts the dataset from ~40 MB to ~10 MB. The
     * cut runs on the JOINED text (sections span pages). */
    let lines = joined.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    const irabIdx = lines.findIndex((l) => /^الإعراب/.test(l));
    if (irabIdx >= 0) lines = lines.slice(irabIdx + 1);
    const cutIdx = lines.findIndex((l) => /^(الصرف|البلاغة)/.test(l));
    if (cutIdx >= 0) lines = lines.slice(0, cutIdx);
    lines = lines.filter((l) => !/^ج\s*[٠-٩0-9]+،\s*ص\s*:/.test(l) && !/^الجزء (الأول|الثاني|الثالث)/.test(l));
    lines = lines.filter((l) => !/^\[سورة .* : آية [٠-٩0-9]+\]$/.test(l));
    return lines.join('\n') || null;
}
function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    const vs = Array.isArray(holder) ? holder : Object.values(holder || {});
    return vs.sort((a, b) => a.id - b.id);
}
function quranWords(surahNo, ayahNo) {
    const s = QURAN.find((x) => x.Number === surahNo);
    const v = versesOf(s).find((x) => x.id === ayahNo);
    return v ? v.ar.split(' ') : [];
}

mkdirSync(path.join(OUT, 'words'), { recursive: true });
mkdirSync(path.join(OUT, 'irab'), { recursive: true });

/* ---------------- words (morphology + meanings) ---------------- */
const morphology = loadGz('morphology.json.gz').data; // 6236 ayahs
const meanings = loadGz('meanings.json.gz').data;     // 4799 ayahs
const meaningsByAyah = new Map();
for (const e of meanings) {
    // Prefer «السراج في بيان غريب القرآن» (id 491); else first book.
    const book = (e.meanings || []).find((m) => m.book_info && m.book_info.id === 491)
        || (e.meanings || [])[0];
    if (!book) continue;
    meaningsByAyah.set(`${e.surah}:${e.ayah}`, {
        book: book.book_info.name,
        words: (book.words || []).map((w) => [w.text, w.meaning]),
    });
}
const rootsIndex = new Map(); // root -> Set("s:a")
const wordMismatch = [];
const wordsBySurah = new Map();
for (const e of morphology) {
    const key = `${e.surah}:${e.ayah}`;
    const morphWords = (e.morphology && e.morphology.words) || [];
    const qw = quranWords(e.surah, e.ayah);
    if (morphWords.length !== qw.length) {
        wordMismatch.push(`${key} morph=${morphWords.length} quran=${qw.length}`);
    }
    const mean = meaningsByAyah.get(key);
    const words = morphWords.map((w, i) => {
        const stem = (w.segments || []).find((s) => s.role === 'stem') || (w.segments || [])[0] || {};
        const root = stem.root || null;
        if (root) {
            if (!rootsIndex.has(root)) rootsIndex.set(root, new Set());
            rootsIndex.get(root).add(key);
        }
        // Meaning: the السراج entry whose text contains this word.
        let meaning = null;
        if (mean) {
            const norm = (t) => t.replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u08D3-\u08E2\u0610-\u061A]/g, '').replace(/ى/g, 'ي').replace(/[\u0671\u0623\u0625\u0622]/g, 'ا').replace(/\u0624/g, 'و').replace(/\u0626/g, 'ي');
            const hit = mean.words.find(([t]) => norm(t).includes(norm(w.text)) || norm(w.text).includes(norm(t)));
            if (hit) meaning = hit[1];
        }
        return [
            w.text,                    // 0 corpus word text
            meaning,                   // 1 Arabic meaning (السراج) or null
            root,                      // 2 root
            stem.lemma || null,        // 3 lemma
            stem.pos || null,          // 4 part of speech (Arabic)
            stem.inflection || null,   // 5 inflection (إعراب موجز)
            w.translation || null,     // 6 English word translation
            w.phonetic || null,        // 7 transliteration
        ];
    });
    if (!wordsBySurah.has(e.surah)) wordsBySurah.set(e.surah, {});
    wordsBySurah.get(e.surah)[String(e.ayah)] = words;
}
for (const [sno, ayahs] of wordsBySurah) {
    writeFileSync(
        path.join(OUT, 'words', `${String(sno).padStart(3, '0')}.json`),
        JSON.stringify({ v: 1, book: 'السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري', ayahs }),
    );
}
const roots = {};
for (const [root, set] of [...rootsIndex.entries()].sort()) roots[root] = [...set].sort();
writeFileSync(path.join(OUT, 'tadabbur-roots.json'), JSON.stringify({ v: 1, roots }));
console.log(`words: ${wordsBySurah.size} surah files, ${Object.keys(roots).length} roots, mismatched word counts: ${wordMismatch.length}`);
if (wordMismatch.length) console.log('  sample mismatches:', wordMismatch.slice(0, 10).join(' | '));

/* ---------------- i'rab (al-Jadwal) ---------------- */
const irab = loadGz('e3rab-book-1772.json.gz');
const irabBySurah = new Map();
let irabCount = 0;
for (const e of irab.ayahs || []) {
    const joined = (e.content || []).map((c) => stripHtml(c.text)).filter(Boolean).join('\n');
    const text = cleanIrab(joined);
    if (!text) continue;
    if (!irabBySurah.has(e.surah)) irabBySurah.set(e.surah, {});
    irabBySurah.get(e.surah)[String(e.ayah)] = text;
    irabCount++;
}
for (const [sno, ayahs] of irabBySurah) {
    writeFileSync(
        path.join(OUT, 'irab', `${String(sno).padStart(3, '0')}.json`),
        JSON.stringify({ v: 1, book: 'الجدول في إعراب القرآن الكريم — محمود بن عبد الرحيم صافي', ayahs }),
    );
}
console.log(`irab: ${irabCount} ayahs in ${irabBySurah.size} surah files`);

/* ---------------- asbab al-nuzul (al-Wahidi) ---------------- */
const asbab = loadGz('asbab-book-2919.json.gz');
const asbabOut = {};
for (const e of asbab.ayahs || []) {
    const parts = (e.content || []).map((c) => stripHtml(c.text)).filter(Boolean);
    if (!parts.length) continue;
    asbabOut[`${e.surah}:${e.ayah}`] = parts.join('\n\n');
}
writeFileSync(path.join(OUT, 'tadabbur-asbab.json'), JSON.stringify({
    v: 1, book: 'أسباب نزول القرآن — الواحدي', ayahs: asbabOut,
}));
console.log(`asbab: ${Object.keys(asbabOut).length} ayahs`);

/* ---------------- surah info ---------------- */
const surahs = loadGz('surahs.json.gz').data;
const infoOut = surahs.map((e) => {
    const inf = e.information || {};
    const get = (k) => (inf[k] && inf[k].value != null ? stripHtml(inf[k].value) : null);
    const kufi = (inf.ayahs_count || []).find((c) => c.title && c.title.includes('الكوفي'));
    return {
        n: e.surah,
        type: get('surah_type'),
        words: get('words_count'),
        descent: get('descent'),
        ayahs: kufi ? kufi.value : null,
        intro: get('introduction'),
        names: get('asmaoha'),
        grace: get('grace'),
        prophet: get('prophet'),
        revelation: get('revelation'),
        topics: get('topics'),
        purposes: get('purposes'),
    };
});
writeFileSync(path.join(OUT, 'tadabbur-surah-info.json'), JSON.stringify({ v: 1, surahs: infoOut }));
console.log(`surah-info: ${infoOut.length} surahs (grace present: ${infoOut.filter((s) => s.grace).length}, revelation present: ${infoOut.filter((s) => s.revelation).length})`);

/* ---------------- topics ---------------- */
const topicsIdx = loadGz('topics-index.json.gz').data;
const topicsOut = topicsIdx
    .filter((t) => t.ayahs && t.ayahs.trim())
    .map((t) => ({ id: t.id, name: t.name, parent: t.parent_id || null, ayahs: t.ayahs.split(',').map((s) => s.trim()) }));
const parentName = new Map(topicsIdx.map((t) => [t.id, t.name]));
for (const t of topicsOut) t.parent = t.parent ? (parentName.get(t.parent) || null) : null;
writeFileSync(path.join(OUT, 'tadabbur-topics.json'), JSON.stringify({ v: 1, topics: topicsOut }));
console.log(`topics: ${topicsOut.length} topics with ayahs (of ${topicsIdx.length} total)`);

/* ---------------- Urdu translation ---------------- */
const ur = loadJson('1966.json');
const urSurahs = Array.from({ length: 114 }, () => []);
for (const a of ur.ayahs || []) {
    urSurahs[a.surah_number - 1][a.ayah_number - 1] = a.translated_text;
}
let urCount = 0;
for (const s of urSurahs) urCount += s.filter(Boolean).length;
writeFileSync(path.join(OUT, 'tadabbur-translation-ur.json'), JSON.stringify({
    v: 1, book: 'الترجمة الأردية — محمد إبراهيم جوناكري (مجمع الملك فهد، 1417هـ)', surahs: urSurahs,
}));
console.log(`urdu translation: ${urCount} ayahs`);

/* ---------------- Warsh mushaf ---------------- */
const warsh = loadGz('mushafs-4.json.gz').data;
const warshSurahs = warsh.surahs.map((s) => ({
    n: s.id,
    a: s.ayahs.map((a) => [a.number, Array.isArray(a.number_in_hafs) ? a.number_in_hafs[0] : a.number_in_hafs, a.page_number, a.text]),
}));
writeFileSync(path.join(OUT, 'tadabbur-warsh.json'), JSON.stringify({
    v: 1, book: 'مصحف ورش عن نافع — مجمع الملك فهد لطباعة المصحف الشريف',
    bismillah: warsh.bismillah, surahs: warshSurahs,
}));
const warshAyahs = warshSurahs.reduce((n, s) => n + s.a.length, 0);
console.log(`warsh: ${warshSurahs.length} surahs, ${warshAyahs} ayahs`);
console.log('DONE');
