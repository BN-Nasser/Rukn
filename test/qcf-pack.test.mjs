import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    QCF_TOTAL_FILES, qcfFontFiles, isQcfFontName, isWoff2,
    packStatusFromEntries, normalizeCodeV2Page, codeV2PagesPresent,
} from '../electron/services/qcf-pack-core.mjs';
import { QcfPackService } from '../electron/services/qcf-pack.service.mjs';
import {
    qcfFontFamily, qcfFontUrl, qcfRenderMode, groupWordsByLine,
    highlightSpans, verseKeysOnLines, qcfStatusTextAr,
} from '../renderer/src/lib/qcf-reader.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const fakeWoff2 = (n = 2048) => {
    const b = Buffer.alloc(n, 7);
    b.write('wOF2', 0, 'latin1');
    return b;
};
/* Synthetic glyph words (dummy codes, NOT Quran text): two ayahs
 * across two lines, ayah 2:6 split over the line break. */
const WORDS = [
    { verse_key: '2:5', position: 1, code_v2: 'ﰀ', line_number: 1, v2_page: 3, char_type_name: 'word' },
    { verse_key: '2:5', position: 2, code_v2: 'ﰁ', line_number: 1, v2_page: 3, char_type_name: 'end' },
    { verse_key: '2:6', position: 1, code_v2: 'ﰂ', line_number: 1, v2_page: 3, char_type_name: 'word' },
    { verse_key: '2:6', position: 2, code_v2: 'ﰃ', line_v2: 2, v2_page: 3, char_type_name: 'word' },
    { verse_key: '2:6', position: 3, code_v2: 'ﰄ', line_v2: 2, v2_page: 3, char_type_name: 'end' },
];

test('pack file list: p1..p604 + surah-names from documented QF CDN', () => {
    const files = qcfFontFiles();
    assert.equal(files.length, QCF_TOTAL_FILES);
    assert.equal(files[0].url, 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p1.woff2');
    assert.equal(files[603].url, 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p604.woff2');
    assert.equal(files[604].name, 'sura_names.woff2');
    assert.match(files[604].url, /verses\.quran\.foundation\/fonts\/quran\/surah-names\/v1\/sura_names\.woff2$/);
});

test('font name whitelist blocks traversal and out-of-range pages', () => {
    for (const ok of ['p1.woff2', 'p3.woff2', 'p604.woff2', 'sura_names.woff2']) {
        assert.ok(isQcfFontName(ok), ok);
    }
    for (const bad of ['p0.woff2', 'p605.woff2', '../p3.woff2', 'p3.woff', 'p3.woff2.part', 'code_v2.json', '']) {
        assert.ok(!isQcfFontName(bad), bad);
    }
});

test('woff2 verification rejects HTML/truncated downloads', () => {
    assert.ok(isWoff2(fakeWoff2()));
    assert.ok(!isWoff2(Buffer.from('<html>not a font</html>'.repeat(100))));
    assert.ok(!isWoff2(fakeWoff2(100)));
    assert.ok(!isWoff2(null));
});

test('pack status counts only valid whitelisted files', () => {
    const entries = [
        { name: 'p1.woff2', size: 50000, valid: true },
        { name: 'p2.woff2', size: 50000, valid: false },
        { name: 'evil.woff2', size: 50000, valid: true },
    ];
    const s = packStatusFromEntries(entries);
    assert.equal(s.presentFiles, 1);
    assert.equal(s.bytes, 50000);
    assert.equal(s.complete, false);
    const full = packStatusFromEntries(
        qcfFontFiles().map((f) => ({ name: f.name, size: 40000, valid: true })));
    assert.equal(full.complete, true);
    assert.equal(full.presentFiles, 605);
});

test('code_v2 validation: API shape, stored shape, strict rejection', () => {
    const apiShape = { verses: [{ verse_key: '2:5', words: WORDS.slice(0, 2) }] };
    assert.equal(normalizeCodeV2Page(apiShape).length, 2);
    assert.equal(normalizeCodeV2Page({ words: WORDS }).length, 5);
    assert.equal(normalizeCodeV2Page(WORDS)[3].line_number, 2, 'line_v2 wins');
    assert.equal(normalizeCodeV2Page(null), null);
    assert.equal(normalizeCodeV2Page({ words: [] }), null);
    assert.equal(normalizeCodeV2Page({ words: [{ verse_key: '2:5', code_v2: '', line_number: 1 }] }), null);
    assert.equal(normalizeCodeV2Page({ words: [{ verse_key: 'x', code_v2: 'a', line_number: 1 }] }), null);
    assert.equal(normalizeCodeV2Page({ words: [{ verse_key: '2:5', code_v2: 'a' }] }), null);
    const doc = { pages: { 3: { words: WORDS }, 4: { words: [] } } };
    assert.deepEqual(codeV2PagesPresent(doc), [3]);
});

test('line grouping + verse_key highlight across line breaks', () => {
    const lines = groupWordsByLine(WORDS);
    assert.equal(lines.length, 2);
    assert.deepEqual(lines.map((l) => l.line), [1, 2]);
    assert.equal(lines[0].words.length, 3);
    assert.equal(lines[0].words[1].isEnd, true);
    assert.deepEqual(verseKeysOnLines(lines), ['2:5', '2:6']);
    const spans = highlightSpans(lines, '2:6');
    assert.deepEqual(spans, [{ first: 2, last: 2 }, { first: 0, last: 1 }]);
    assert.deepEqual(highlightSpans(lines, null), [null, null]);
    assert.equal(groupWordsByLine([{ verse_key: '2:5', code_v2: '', line_number: 1 }]), null);
    assert.equal(groupWordsByLine([]), null);
});

test('render mode: qcf only with complete pack + valid words', () => {
    const complete = { complete: true };
    assert.equal(qcfRenderMode(complete, WORDS), 'qcf');
    assert.equal(qcfRenderMode(complete, null), 'pending-data');
    assert.equal(qcfRenderMode({ complete: false }, WORDS), 'digitalkhatt');
    assert.equal(qcfRenderMode({ unavailable: true, complete: true }, WORDS), 'digitalkhatt');
    assert.equal(qcfRenderMode(null, WORDS), 'digitalkhatt');
    assert.equal(qcfFontFamily(3), 'QCF V2 p3');
    assert.equal(qcfFontUrl(3), 'rukn://app/qcf-fonts/p3.woff2');
    assert.match(qcfStatusTextAr({ complete: true, codeV2: { present: false } }), /بانتظار مزامنة/);
    assert.match(qcfStatusTextAr({ complete: false, presentFiles: 0, totalFiles: 605 }), /DigitalKhatt/);
});

test('service: download verifies, resumes, deletes (injected fetch, tmp dir)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-qcf-'));
    let fetches = 0;
    const svc = new QcfPackService(dir, {
        fetchImpl: async () => { fetches++; return fakeWoff2(); },
    });
    assert.equal(svc.status().complete, false);
    assert.equal(svc.status().codeV2.present, false);
    const progress = [];
    const res = await svc.download((p) => progress.push(p));
    assert.equal(res.complete, true);
    assert.equal(res.presentFiles, 605);
    assert.equal(fetches, 605);
    assert.ok(progress.at(-1).done === 605);
    assert.ok(fs.existsSync(path.join(dir, 'manifest.json')));
    assert.match(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'), /Quran Foundation/);
    /* resume: nothing re-fetched */
    fetches = 0;
    const again = await svc.download();
    assert.equal(again.complete, true);
    assert.equal(fetches, 0);
    /* delete returns to fallback */
    const after = svc.remove();
    assert.equal(after.presentFiles, 0);
    assert.equal(after.complete, false);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('service: bad downloads never count; cancel keeps partial pack', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-qcf-'));
    const bad = new QcfPackService(dir, {
        fetchImpl: async () => Buffer.from('<html>error</html>'.repeat(200)),
    });
    const res = await bad.download();
    assert.equal(res.complete, false);
    assert.equal(res.presentFiles, 0);
    assert.equal(res.failed.length, 605);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('service: pageData only from validated synced data file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-qcf-'));
    const svc = new QcfPackService(dir, { fetchImpl: async () => fakeWoff2() });
    assert.equal(svc.pageData(3), null, 'no sync yet — honest null');
    fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'data', 'code_v2.json'), JSON.stringify({
        version: 1, mushaf: 1, syncedAt: '2026-12-23T00:00:00Z',
        pages: { 3: { words: WORDS } },
    }));
    const fresh = new QcfPackService(dir, { fetchImpl: async () => fakeWoff2() });
    assert.equal(fresh.pageData(3).words.length, 5);
    assert.equal(fresh.pageData(4), null);
    assert.equal(fresh.status().codeV2.pages, 1);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('no QCF fonts/data/secrets in repo; Settings section + credit wired', () => {
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(settings, /\['mushaf', 'مصحف QCF'\]/);
    assert.match(settings, /tab === 'mushaf'/);
    assert.match(settings, /bridge\.qcf\.download\(\)/);
    assert.match(settings, /bridge\.qcf\.remove\(\)/);
    assert.match(settings, /Quran Foundation/);
    assert.match(settings, /client_secret/, 'warns never to paste the secret');
    const quran = read('renderer/src/pages/QuranPage.jsx');
    assert.match(quran, /QcfMushafPageView/);
    assert.match(quran, /data-verse-key=\{w\.verse_key\}/);
    assert.match(quran, /onSelectAyah\(w\.surah, w\.ayah, page(, e)?\)/, 'tap -> ayah tools (tafsir/audio)');
    const gitignore = read('.gitignore');
    assert.match(gitignore, /qcf-v2\//);
    for (const dir of ['renderer/public/fonts', 'resources/fonts']) {
        const names = fs.readdirSync(path.join(root, dir));
        assert.ok(!names.some((n) => /^p\d+\.woff2$/.test(n) || n === 'sura_names.woff2'),
            `no QCF font committed in ${dir}`);
    }
    for (const f of ['electron/services/qcf-pack-core.mjs', 'electron/services/qcf-pack.service.mjs',
        'electron/ipc/qcf.ipc.mjs', 'renderer/src/lib/qcf-reader.js']) {
        assert.ok(!/client_secret\s*[:=]\s*['"][^'"]+['"]/.test(read(f)), `no secret in ${f}`);
    }
});
