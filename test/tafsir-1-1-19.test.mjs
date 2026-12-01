import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    TAFSIR_OPTIONS, availableTafsirOptions, normalizeTafsirId,
    tafsirOption, indexTafsir,
} from '../renderer/src/lib/mushaf-fill.js';

/* Rukn 1.1.19 — five new verbatim per-ayah tafsirs (Task D1).
 *
 * Datasets (resources/data/, all verbatim — nothing written by the app):
 *   tafseerSaadi.json     — السعدي، تيسير الكريم الرحمن (quran.com v4 tafsir 91
 *                            + Quranpedia book 3 fills)
 *   tafseerBaghawi.json   — البغوي، معالم التنزيل (alquran.cloud ar.baghawi)
 *   tafseerIbnKathir.json — ابن كثير، تفسير القرآن العظيم (quran.com v4 tafsir 14
 *                            + Quranpedia book 136/331 fills)
 *   tafseerQurtubi.json   — القرطبي، الجامع لأحكام القرآن (alquran.cloud ar.qurtubi)
 *   tafseerTabari.json    — الطبري، جامع البيان (quran.com v4 tafsir 15
 *                            + Quranpedia book 4 fills)
 * إعراب دعاس is NOT shipped: no verbatim structured per-ayah source exists
 * (verified: not on quran.com, alquran.cloud, Quranpedia, KSU) — no other
 * i'rab book is substituted for it.
 *
 * KNOWN GAPS (honest, documented — never "fixed" by inventing text):
 *   - السعدي 16:64 و 55:22: فارغتان ("") — لا يوجد نص سعدي حرفي لهما في
 *     quran.com ولا Quranpedia ولا surahquran.org. المدخلان موجودان
 *     (present-but-empty) حتى يبقى التغطية 6236 مفتاحًا كاملة.
 *   - السعدي 6:105–107: ليست تفسيرًا للآيات بل حاشية الطبعة نفسها حرفيًا
 *     ("انتقل الشيخ -رحمه الله- ... فلم يفسر الآيات...") — تُبقى كما هي.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', 'resources', 'data');

const NEW_DATASETS = [
    { id: 'saadi', dataset: 'tafseerSaadi', name: 'تفسير السعدي' },
    { id: 'baghawi', dataset: 'tafseerBaghawi', name: 'تفسير البغوي' },
    { id: 'ibnkathir', dataset: 'tafseerIbnKathir', name: 'تفسير ابن كثير' },
    { id: 'qurtubi', dataset: 'tafseerQurtubi', name: 'تفسير القرطبي' },
    { id: 'tabari', dataset: 'tafseerTabari', name: 'تفسير الطبري' },
];

const EXPECTED_IDS = ['mouaser', 'jalalayn', 'saadi', 'baghawi', 'ibnkathir', 'qurtubi', 'tabari'];
const EXPECTED_DATASETS = ['tafseerMouaser', 'tafseerJalalayn', 'tafseerSaadi', 'tafseerBaghawi', 'tafseerIbnKathir', 'tafseerQurtubi', 'tafseerTabari'];

/* Load once: the five new files total ~82 MB, parsing is the slow part. */
const loaded = {};
for (const { dataset } of NEW_DATASETS) {
    const file = path.join(dataDir, `${dataset}.json`);
    assert.ok(fs.existsSync(file), `missing dataset file: ${dataset}.json`);
    loaded[dataset] = JSON.parse(fs.readFileSync(file, 'utf8'));
}

/* Reference key set: the shipped الجلالين file (int sura_no/aya_no,
 * 6236 entries, 1:1–114:6) — the same shape the new files must match. */
const jalalayn = JSON.parse(fs.readFileSync(path.join(dataDir, 'tafseerJalalayn.json'), 'utf8'));
const expectedKeys = new Set(jalalayn.map((e) => `${e.sura_no}:${e.aya_no}`));
assert.strictEqual(expectedKeys.size, 6236);

const HTML_TAG = /<[a-zA-Z][^>]*>/;

test('1.1.19 tafsir: selector offers exactly 7 per-ayah tafsirs in the agreed order', () => {
    assert.strictEqual(TAFSIR_OPTIONS.length, 7);
    assert.deepStrictEqual(TAFSIR_OPTIONS.map((o) => o.id), EXPECTED_IDS);
    assert.deepStrictEqual(TAFSIR_OPTIONS.map((o) => o.dataset), EXPECTED_DATASETS);
    assert.deepStrictEqual(
        TAFSIR_OPTIONS.map((o) => o.name),
        ['التفسير الميسر', 'تفسير الجلالين', 'تفسير السعدي', 'تفسير البغوي', 'تفسير ابن كثير', 'تفسير القرطبي', 'تفسير الطبري'],
    );
    for (const o of TAFSIR_OPTIONS) {
        assert.ok(typeof o.id === 'string' && o.id.length > 0);
        assert.ok(typeof o.dataset === 'string' && o.dataset.startsWith('tafseer'));
        assert.ok(typeof o.name === 'string' && o.name.length > 0);
        assert.ok(typeof o.source === 'string' && o.source.length > 10, `missing attribution for ${o.id}`);
    }
    // quran.com-sourced tafsirs cite their quran.com tafsir id.
    assert.ok(tafsirOption('saadi').source.includes('91'));
    assert.ok(tafsirOption('ibnkathir').source.includes('14'));
    assert.ok(tafsirOption('tabari').source.includes('15'));
    // alquran.cloud-sourced tafsirs cite their edition id.
    assert.ok(tafsirOption('baghawi').source.includes('ar.baghawi'));
    assert.ok(tafsirOption('qurtubi').source.includes('ar.qurtubi'));
    // No Daas i'rab option: no verbatim structured source exists.
    assert.ok(!TAFSIR_OPTIONS.some((o) => /دعاس|daas|إعراب/i.test(o.id + o.name)));
    assert.strictEqual(normalizeTafsirId('tabari'), 'tabari');
    assert.strictEqual(normalizeTafsirId('saadi'), 'saadi');
});

test('1.1.19 tafsir: all 5 new datasets are present, 6236 entries each, keys cover 1:1–114:6', () => {
    for (const { dataset } of NEW_DATASETS) {
        const data = loaded[dataset];
        assert.strictEqual(data.length, 6236, `${dataset}: expected 6236 entries`);
        const keys = data.map((e) => `${Number(e.sura_no)}:${Number(e.aya_no)}`);
        assert.strictEqual(new Set(keys).size, 6236, `${dataset}: duplicate keys`);
        assert.deepStrictEqual(new Set(keys), expectedKeys, `${dataset}: keys must cover exactly 1:1–114:6`);
        assert.strictEqual(new Set(data.map((e) => e.sura_no)).size, 114, `${dataset}: expected 114 surahs`);
        assert.deepStrictEqual([data[0].sura_no, data[0].aya_no], [1, 1], `${dataset}: first entry`);
        const last = data[data.length - 1];
        assert.deepStrictEqual([last.sura_no, last.aya_no, last.page], [114, 6, 604], `${dataset}: last entry`);
        for (const e of data) {
            assert.ok(Number.isInteger(e.sura_no) && Number.isInteger(e.aya_no), `${dataset}: int keys at ${e.sura_no}:${e.aya_no}`);
            assert.ok(typeof e.aya_tafseer === 'string', `${dataset}: aya_tafseer must be a string at ${e.sura_no}:${e.aya_no}`);
            assert.ok(Number.isInteger(e.page) && Number.isInteger(e.jozz), `${dataset}: page/jozz metadata at ${e.sura_no}:${e.aya_no}`);
            assert.ok(!HTML_TAG.test(e.aya_tafseer), `${dataset}: HTML tag left in ${e.sura_no}:${e.aya_no}`);
        }
    }
});

test('1.1.19 tafsir: the ONLY empty entries in all 5 datasets are السعدي 16:64 and 55:22', () => {
    const empties = [];
    for (const { dataset } of NEW_DATASETS) {
        for (const e of loaded[dataset]) {
            if (e.aya_tafseer.trim() === '') empties.push(`${dataset} ${e.sura_no}:${e.aya_no}`);
        }
    }
    // Exactly two, both Saadi, both present-but-empty (not missing keys):
    // no verbatim Saadi commentary exists for them in quran.com,
    // Quranpedia, or surahquran.org — the gap is documented, not filled.
    assert.deepStrictEqual(empties, ['tafseerSaadi 16:64', 'tafseerSaadi 55:22']);
    const saadi = loaded.tafseerSaadi;
    for (const [s, a] of [[16, 64], [55, 22]]) {
        const entry = saadi.find((e) => e.sura_no === s && e.aya_no === a);
        assert.ok(entry, `Saadi ${s}:${a} must exist (present-but-empty)`);
        assert.strictEqual(entry.aya_tafseer, '');
    }
    // Saadi 6:105–107 carry the edition's own footnote verbatim, not
    // invented commentary — they are non-empty and identical.
    const footnotes = new Set(
        saadi.filter((e) => e.sura_no === 6 && [105, 106, 107].includes(e.aya_no)).map((e) => e.aya_tafseer),
    );
    assert.strictEqual(footnotes.size, 1);
    assert.ok([...footnotes][0].includes('انتقل الشيخ'));
});

test('1.1.19 tafsir: spot-checks — 1:1 and 2:255 (آية الكرسي) are non-empty in every tafsir', () => {
    for (const { dataset, name } of NEW_DATASETS) {
        const data = loaded[dataset];
        const fatiha = data.find((e) => e.sura_no === 1 && e.aya_no === 1);
        assert.ok(fatiha && fatiha.aya_tafseer.length > 50, `${name} 1:1 must be non-empty`);
        assert.strictEqual(fatiha.page, 1);
        const kursi = data.find((e) => e.sura_no === 2 && e.aya_no === 255);
        assert.ok(kursi && kursi.aya_tafseer.length > 50, `${name} 2:255 must be non-empty`);
        assert.strictEqual(kursi.page, 42, `${name} 2:255 is on Madinah page 42`);
    }
});

test('1.1.19 tafsir: availableTafsirOptions() and indexTafsir() work for all 7', () => {
    assert.deepStrictEqual(availableTafsirOptions().map((o) => o.id), EXPECTED_IDS);
    assert.deepStrictEqual(
        availableTafsirOptions(EXPECTED_DATASETS).map((o) => o.id),
        EXPECTED_IDS,
    );
    // A missing dataset drops out; order of the rest is preserved.
    assert.deepStrictEqual(
        availableTafsirOptions(['tafseerTabari', 'tafseerMouaser']).map((o) => o.id),
        ['mouaser', 'tabari'],
    );
    assert.deepStrictEqual(availableTafsirOptions([]), []);
    for (const { id, dataset } of [...NEW_DATASETS, { id: 'jalalayn', dataset: 'tafseerJalalayn' }]) {
        const data = dataset === 'tafseerJalalayn' ? jalalayn : loaded[dataset];
        const map = indexTafsir(data);
        assert.strictEqual(map.size, 6236, `${id}: indexTafsir must hold all 6236 ayahs`);
        // 1:1 is short in الجلالين («بسم الله الرحمن الرحيم») — non-empty is the check.
        assert.ok(typeof map.get('1:1') === 'string' && map.get('1:1').length > 0, `${id}: 1:1`);
        assert.ok(typeof map.get('2:255') === 'string' && map.get('2:255').length > 50, `${id}: 2:255`);
        assert.ok(typeof map.get('114:6') === 'string' && map.get('114:6').length > 0, `${id}: 114:6`);
    }
    // Saadi's two documented gaps index as empty strings, not as missing keys.
    const saadiMap = indexTafsir(loaded.tafseerSaadi);
    assert.strictEqual(saadiMap.get('16:64'), '');
    assert.strictEqual(saadiMap.get('55:22'), '');
    assert.ok(saadiMap.has('16:64') && saadiMap.has('55:22'));
});
