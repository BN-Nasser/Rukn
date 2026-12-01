import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { coveredCodepoints } from '../scripts/mushaf-font-coverage.mjs';

const ROOT = path.join(import.meta.dirname, '..');

// U+06DD ARABIC END OF AYAH — the reader renders it itself after every verse
// (QuranPage.jsx `.mushaf-aya-end`), so it is required even though it never
// appears inside an 'ar' string in quran.json.
const AYAH_END_MARKER = 0x06dd;

// The ONLY codepoint in the Quran text that the shipped font does not map:
// U+2009 THIN SPACE — one occurrence, surah 2 ayah 72, inside the word
// فَٱدَّارَٰٔتُمۡ. It is Unicode White_Space: when the primary font lacks it,
// Chromium falls back through the --font-quran stack to a font that maps it
// (the system serif always does), so it renders as a thin space — never as a
// □ tofu box. This set must stay exactly this one codepoint: anything else
// uncovered is a real tofu box and must fail this test.
const WHITESPACE_EXEMPT = new Set([0x2009]);

// resources/data/quran.json is verbatim Uthmani text and must never be edited
// to "fix" a font problem — only the font may change. Pin its hash here so an
// accidental text edit fails loudly instead of silently changing the Quran.
const QURAN_JSON_SHA256 = '9527b7e0c6687f5b909af30e8bb6a8a5bbf401b2cb0b34967a2b9c3a9af416cf';
const QURAN_JSON_BYTES = 5229520;
const QURAN_VERSES = 6236;

function sha256(file) {
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// Every codepoint the mushaf reader can render at weight 400: all 'ar'
// strings in quran.json (recursively — they live under Array_Verses) plus the
// reader's own ayah-end marker. Returns { required: Map(cp -> {count, firstSeen}), arCount }.
function collectRequired(quran) {
    const required = new Map();
    let arCount = 0;
    function note(cp, where) {
        const entry = required.get(cp) || { count: 0, firstSeen: where };
        entry.count += 1;
        required.set(cp, entry);
    }
    function walk(node, where) {
        if (Array.isArray(node)) {
            node.forEach((v, i) => walk(v, `${where}[${i}]`));
            return;
        }
        if (node && typeof node === 'object') {
            for (const [key, value] of Object.entries(node)) {
                if (key === 'ar' && typeof value === 'string') {
                    arCount += 1;
                    for (const ch of value) note(ch.codePointAt(0), where);
                } else {
                    walk(value, `${where}.${key}`);
                }
            }
        }
    }
    walk(quran, 'quran.json');
    note(AYAH_END_MARKER, 'reader ayah-end marker');
    return { required, arCount };
}

function loadManifest() {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'mushaf-font-coverage.json'), 'utf8'));
}

test('1.1.17 mushaf font covers every visible codepoint in the Quran text', () => {
    const quran = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources', 'data', 'quran.json'), 'utf8'));
    const { required, arCount } = collectRequired(quran);
    assert.strictEqual(arCount, QURAN_VERSES, `expected ${QURAN_VERSES} verses with 'ar' text`);
    // 73 distinct codepoints in the text + the reader's U+06DD marker = 74.
    assert.strictEqual(required.size, 74, 'required codepoint set changed — check the text, not the font');
    const manifest = loadManifest();
    const covered = new Set(manifest.covered);
    const uncovered = [...required.entries()]
        .filter(([cp]) => !covered.has(cp) && !WHITESPACE_EXEMPT.has(cp))
        .map(([cp, info]) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')} `
            + `${String.fromCodePoint(cp)} (${info.count} occurrences, first at ${info.firstSeen})`);
    assert.deepStrictEqual(uncovered, [], 'codepoints with no glyph in the shipped font (tofu □)');
    // The exemption is narrow on purpose: exactly U+2009, and it must really
    // be whitespace — if the font ever gains it, or another codepoint is added
    // here, this test must be updated deliberately, not silently.
    assert.strictEqual(WHITESPACE_EXEMPT.size, 1, 'whitespace exemption must stay exactly one codepoint');
    for (const cp of WHITESPACE_EXEMPT) {
        assert.ok(required.has(cp), `exempt U+${cp.toString(16)} is not even in the text`);
        assert.match(String.fromCodePoint(cp), /\s/, `exempt U+${cp.toString(16)} is not whitespace`);
    }
});

test('1.1.17 coverage manifest matches the shipped font files byte-for-byte', () => {
    const manifest = loadManifest();
    const shipped = [
        path.join(ROOT, 'renderer', 'public', 'fonts', 'Quran.ttf'),
        path.join(ROOT, 'resources', 'fonts', 'Quran.ttf'),
        path.join(ROOT, 'mobile', 'www', 'fonts', 'Quran.ttf'),
    ];
    const hashes = shipped.map(sha256);
    assert.ok(hashes.every((h) => h === hashes[0]), 'the three shipped Quran.ttf copies differ — they must be byte-identical');
    assert.strictEqual(manifest.sha256, hashes[0], 'manifest sha256 does not match the shipped font — regenerate it');
    assert.strictEqual(manifest.bytes, fs.statSync(shipped[0]).size, 'manifest byte size does not match the shipped font');
    // The shipped file must be the unmodified upstream TTF it claims to be.
    assert.strictEqual(manifest.sha256, manifest.sourceSha256, 'shipped font differs from its published upstream hash');
    assert.deepStrictEqual(manifest.covered, [...new Set(manifest.covered)].sort((a, b) => a - b),
        'manifest covered list must be sorted unique codepoints');
    assert.strictEqual(manifest.coveredCount, manifest.covered.length, 'manifest coveredCount disagrees with its list');
});

test('1.1.17 page 46 (surah 2, ayahs 270-274) has zero uncovered codepoints', () => {
    const quran = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources', 'data', 'quran.json'), 'utf8'));
    const surah2 = quran.find((s) => s.Number === 2);
    const verses = surah2.Array_Verses.flat().filter((v) => v.id >= 270 && v.id <= 274);
    assert.strictEqual(verses.length, 5, 'page-46 verses 270-274 not found');
    const manifest = loadManifest();
    const covered = new Set(manifest.covered);
    const cps = new Set();
    for (const v of verses) for (const ch of v.ar) cps.add(ch.codePointAt(0));
    cps.add(AYAH_END_MARKER);
    const missing = [...cps].filter((cp) => !covered.has(cp) && !WHITESPACE_EXEMPT.has(cp));
    assert.deepStrictEqual(missing, [], 'page 46 still has codepoints with no glyph (tofu □)');
});

test('1.1.17 bold font still covers every surah title (weight 700, me_quran)', () => {
    const quran = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources', 'data', 'quran.json'), 'utf8'));
    const titleCps = new Set();
    for (const s of quran) for (const ch of s.Name) titleCps.add(ch.codePointAt(0));
    const bold = coveredCodepoints(fs.readFileSync(path.join(ROOT, 'renderer', 'public', 'fonts', 'Quran_Bold.ttf')));
    const missing = [...titleCps].filter((cp) => !bold.has(cp));
    assert.deepStrictEqual(missing, [], 'surah title codepoints missing from the bold font');
});

test('1.1.17 quran.json text is untouched (byte-identical)', () => {
    const file = path.join(ROOT, 'resources', 'data', 'quran.json');
    assert.strictEqual(fs.statSync(file).size, QURAN_JSON_BYTES, 'quran.json size changed — the text must never be edited');
    assert.strictEqual(sha256(file), QURAN_JSON_SHA256, 'quran.json hash changed — the text must never be edited');
});
