import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { basmalaFromTokens } from '../renderer/src/lib/mushaf-reader.js';

const ROOT = path.join(import.meta.dirname, '..');
const FONT = path.join(ROOT, 'renderer/public/fonts/DigitalKhattMadina.woff2');
const LICENCE = path.join(ROOT, 'renderer/public/fonts/DigitalKhattMadina-LICENSE.txt');

/* Minimal WOFF2 reader: table directory + brotli stream, enough to
 * extract the (untransformed) cmap table. Spec: W3C WOFF2. */
const KNOWN_TAGS = [
    'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post',
    'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT',
    'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea',
    'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
    'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar',
    'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar',
    'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop',
    'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

function readBase128(buf, pos) {
    let value = 0;
    for (let i = 0; i < 5; i += 1) {
        const byte = buf[pos]; pos += 1;
        value = (value << 7) | (byte & 0x7f);
        if (!(byte & 0x80)) return [value, pos];
    }
    throw new Error('UIntBase128 too long');
}

function woff2Table(buf, wanted) {
    assert.equal(buf.toString('ascii', 0, 4), 'wOF2', 'not a WOFF2 font');
    const numTables = buf.readUInt16BE(12);
    let pos = 48;
    const entries = [];
    for (let i = 0; i < numTables; i += 1) {
        const flags = buf[pos]; pos += 1;
        const tagIndex = flags & 0x3f;
        const version = flags >> 6;
        let tag;
        if (tagIndex === 63) { tag = buf.toString('ascii', pos, pos + 4); pos += 4; }
        else tag = KNOWN_TAGS[tagIndex];
        let origLength; [origLength, pos] = readBase128(buf, pos);
        const transformed = ((tag === 'glyf' || tag === 'loca') && version === 0)
            || (tag === 'hmtx' && version === 1);
        let streamLength = origLength;
        if (transformed) {
            let transformLength; [transformLength, pos] = readBase128(buf, pos);
            streamLength = tag === 'loca' ? 0 : transformLength;
        }
        entries.push({ tag, origLength, streamLength });
    }
    const totalCompressed = buf.readUInt32BE(20);
    const stream = zlib.brotliDecompressSync(buf.subarray(pos, pos + totalCompressed));
    let offset = 0;
    for (const e of entries) {
        if (e.tag === wanted) return stream.subarray(offset, offset + e.origLength);
        offset += e.streamLength;
    }
    return null;
}

/* cmap format 12 (preferred) or 4 -> predicate codePoint -> covered */
function cmapCoverage(cmap) {
    const numTables = cmap.readUInt16BE(2);
    let best = null;
    for (let i = 0; i < numTables; i += 1) {
        const rec = 4 + i * 8;
        const platform = cmap.readUInt16BE(rec);
        const encoding = cmap.readUInt16BE(rec + 2);
        const offset = cmap.readUInt32BE(rec + 4);
        const format = cmap.readUInt16BE(offset);
        const score = (format === 12 ? 4 : format === 4 ? 2 : 0)
            + (platform === 3 && encoding === 10 ? 2 : platform === 0 ? 1 : 0);
        if (score && (!best || score > best.score)) best = { offset, format, score };
    }
    assert.ok(best, 'no format 4/12 cmap subtable');
    const { offset, format } = best;
    if (format === 12) {
        const nGroups = cmap.readUInt32BE(offset + 12);
        const groups = [];
        for (let g = 0; g < nGroups; g += 1) {
            const at = offset + 16 + g * 12;
            groups.push([cmap.readUInt32BE(at), cmap.readUInt32BE(at + 4)]);
        }
        return (cp) => groups.some(([lo, hi]) => cp >= lo && cp <= hi);
    }
    const segCount = cmap.readUInt16BE(offset + 6) / 2;
    const endAt = offset + 14;
    const startAt = endAt + segCount * 2 + 2;
    const ranges = [];
    for (let s = 0; s < segCount; s += 1) {
        ranges.push([cmap.readUInt16BE(startAt + s * 2), cmap.readUInt16BE(endAt + s * 2)]);
    }
    return (cp) => cp <= 0xffff && ranges.some(([lo, hi]) => cp >= lo && cp <= hi);
}

test('DigitalKhatt Madina covers every glyph in qcf-lines (incl. ٱ + waqf)', () => {
    const lines = JSON.parse(fs.readFileSync(
        path.join(ROOT, 'resources/data/qcf-lines.json'), 'utf8'));
    const chars = new Set();
    for (const page of Object.values(lines)) {
        for (const line of page) {
            for (const t of line) for (const ch of t.t) chars.add(ch.codePointAt(0));
        }
    }
    chars.delete(0x200f); // RLM format char: no glyph by design
    assert.ok(chars.has(0x0671), 'data must contain U+0671');
    assert.ok([...chars].some((cp) => cp >= 0x06d6 && cp <= 0x06ed),
        'data must contain waqf marks');
    const covered = cmapCoverage(woff2Table(fs.readFileSync(FONT), 'cmap'));
    const missing = [...chars].filter((cp) => !covered(cp))
        .map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    // U+06EA/U+06EB occur once each (pages 226/236) and fall back per-glyph
    assert.deepEqual(missing, ['U+06EA', 'U+06EB'], `font missing glyphs: ${missing.join(' ')}`);
});

test('font licence + attribution ship with the bundle', () => {
    const licence = fs.readFileSync(LICENCE, 'utf8');
    assert.match(licence, /SIL Open Font License, Version 1\.1/);
    assert.match(licence, /DigitalKhatt/);
    const notices = fs.readFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8');
    assert.match(notices, /DigitalKhatt Madina/);
    assert.match(notices, /OFL-1\.1/);
    const css = fs.readFileSync(path.join(ROOT, 'renderer/src/styles/theme.css'), 'utf8');
    assert.match(css, /@font-face \{\s+font-family: "DigitalKhatt Madina";/);
    assert.match(css, /--font-mushaf: "DigitalKhatt Madina"/);
});

test('basmala comes from the same qcf-lines tokens (1:1, no digit)', () => {
    const lines = JSON.parse(fs.readFileSync(
        path.join(ROOT, 'resources/data/qcf-lines.json'), 'utf8'));
    const basmala = basmalaFromTokens(lines);
    const expected = lines['1'].flat()
        .filter((t) => t.s === 1 && t.a === 1 && !/^[٠-٩]+$/.test(t.t))
        .map((t) => t.t).join(' ');
    assert.equal(basmala, expected);
    assert.ok(basmala.length > 0 && !/[٠-٩]/.test(basmala));
    assert.equal(basmalaFromTokens(null), '');
    assert.equal(basmalaFromTokens({}), '');
});
