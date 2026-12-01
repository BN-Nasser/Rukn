// Rukn — mushaf font coverage manifest generator (1.1.17)
//
// Reads the shipped body font (renderer/public/fonts/Quran.ttf), parses its
// `cmap` subtables by hand (formats 0, 4, 6 and 12 — zero dependencies) and
// writes test/mushaf-font-coverage.json:
//
//   { font, family, subfamily, version, source, sha256, bytes,
//     covered: [unicode codepoints the font maps to a real glyph], coveredCount }
//
// The font is KFGQPC HAFS Uthmanic Script v3.0 — the King Fahd Glorious Quran
// Printing Complex's own Unicode font for Uthmani Quranic text (the face
// quran.com renders its Uthmani text with). It maps every visible codepoint
// in resources/data/quran.json plus the reader's own U+06DD end-of-ayah
// marker; its only gap is U+2009 THIN SPACE (one occurrence, surah 2 ayah 72),
// a Unicode whitespace character that Chromium renders via font fallback as
// blank space, never as a tofu box (see test/mushaf-font-coverage-1-1-17.test.mjs).
//
// Source (native TTF, shipped unmodified — KFGQPC licence: free distribution,
// unmodified only):
//   https://text.quran.ws/files/fonts/UthmanicHafs-v-3.0.ttf
//   SHA-256 5c47602425fb4190327ab9e1a2e8ed2f53dceaf595d8ccc29ac32b8b209ad398
//   (independently published by etqanulquran.online/notices/third-party.txt)
//
// Why not the previous font: the bundled file was KFGQPC Uthman Taha Naskh
// v2.0 (132,048 bytes, 295 cmap entries). Both v2.0 and the original v1.0
// (UthmanTN1-Ver10, 2012) lack the same 25 codepoints — including U+06E1
// (the Uthmani sukoon, 37,147 occurrences) and U+0671 (13,483) — so the
// "complete version of the same font" does not exist; the face had to change
// to KFGQPC's HAFS Uthmanic Script, which covers them all.
//
// Usage:
//   node scripts/mushaf-font-coverage.mjs [--font <path>] [--out <path>]
//
// Exit code is non-zero on any parse failure. Re-run after replacing the
// font; the test pins the manifest's sha256 to the shipped files.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FONT_SOURCE_URL = 'https://text.quran.ws/files/fonts/UthmanicHafs-v-3.0.ttf';
const FONT_SOURCE_SHA256 = '5c47602425fb4190327ab9e1a2e8ed2f53dceaf595d8ccc29ac32b8b209ad398';

function u16(buf, off) { return buf.readUInt16BE(off); }
function i16(buf, off) { return buf.readInt16BE(off); }
function u32(buf, off) { return buf.readUInt32BE(off); }

// Parse one cmap subtable starting at `off` inside the cmap table buffer.
// Returns the set of codepoints mapped to a NON-ZERO glyph id (glyph 0 is
// .notdef — a codepoint mapped to it would still render as a tofu box).
function parseCmapSubtable(cmap, off) {
    const format = u16(cmap, off);
    const covered = new Set();
    if (format === 0) {
        // byte encoding table: 256 one-byte glyph ids
        for (let cp = 0; cp < 256; cp++) {
            if (cmap[off + 6 + cp] !== 0) covered.add(cp);
        }
        return covered;
    }
    if (format === 4) {
        const segCount = u16(cmap, off + 6) / 2;
        const endCodeOff = off + 14;
        const startCodeOff = endCodeOff + 2 * segCount + 2;
        const idDeltaOff = startCodeOff + 2 * segCount;
        const idRangeOffOff = idDeltaOff + 2 * segCount;
        const glyphArrayOff = idRangeOffOff + 2 * segCount;
        for (let s = 0; s < segCount; s++) {
            const endCode = u16(cmap, endCodeOff + 2 * s);
            const startCode = u16(cmap, startCodeOff + 2 * s);
            const idDelta = i16(cmap, idDeltaOff + 2 * s);
            const idRangeOffset = u16(cmap, idRangeOffOff + 2 * s);
            if (startCode === 0xffff && endCode === 0xffff) continue; // terminator segment
            for (let cp = startCode; cp <= endCode; cp++) {
                let glyphId;
                if (idRangeOffset === 0) {
                    glyphId = (cp + idDelta) % 65536;
                } else {
                    const idxOff = idRangeOffOff + 2 * s + idRangeOffset + 2 * (cp - startCode);
                    if (idxOff + 2 > cmap.length) continue;
                    const glyph = u16(cmap, idxOff);
                    glyphId = glyph === 0 ? 0 : (glyph + idDelta) % 65536;
                }
                if (glyphId !== 0) covered.add(cp);
            }
        }
        return covered;
    }
    if (format === 6) {
        const firstCode = u16(cmap, off + 6);
        const entryCount = u16(cmap, off + 8);
        for (let i = 0; i < entryCount; i++) {
            if (u16(cmap, off + 10 + 2 * i) !== 0) covered.add(firstCode + i);
        }
        return covered;
    }
    if (format === 12) {
        const nGroups = u32(cmap, off + 12);
        for (let g = 0; g < nGroups; g++) {
            const base = off + 16 + 12 * g;
            const start = u32(cmap, base);
            const end = u32(cmap, base + 4);
            const startGlyph = u32(cmap, base + 8);
            for (let cp = start; cp <= end; cp++) {
                if (startGlyph + (cp - start) !== 0) covered.add(cp);
            }
        }
        return covered;
    }
    throw new Error(`unsupported cmap subtable format ${format} (only 0, 4, 6, 12 are parsed)`);
}

// Union of every cmap subtable in the font. Exported so the test can reuse
// the exact same parser for the bold font instead of duplicating it.
//
// Only the single BEST subtable is used — the one a browser / HarfBuzz uses
// to resolve codepoints (Unicode formats preferred, format 12 over 4 over 6
// over 0; Windows platform 3 over Unicode platform 0 over Macintosh 1).
// Legacy subtables (e.g. a Mac Roman format-6 table mapping control codes)
// must not inflate the manifest: what matters is what actually renders.
export function coveredCodepoints(fontBuffer) {
    if (fontBuffer.readUInt32BE(0) === 0x774f4646) { // 'wOFF'
        throw new Error('WOFF input is not accepted: ship the native TTF, unmodified');
    }
    const numTables = u16(fontBuffer, 4);
    let cmapOff = -1;
    let cmapLen = -1;
    for (let i = 0; i < numTables; i++) {
        const rec = 12 + 16 * i;
        if (fontBuffer.toString('ascii', rec, rec + 4) === 'cmap') {
            cmapOff = u32(fontBuffer, rec + 8);
            cmapLen = u32(fontBuffer, rec + 12);
            break;
        }
    }
    if (cmapOff < 0) throw new Error('no cmap table in font');
    const cmap = fontBuffer.subarray(cmapOff, cmapOff + cmapLen);
    const numSubtables = u16(cmap, 2);
    let bestOff = -1;
    let bestScore = -1;
    for (let i = 0; i < numSubtables; i++) {
        const platform = u16(cmap, 4 + 8 * i);
        const subOff = u32(cmap, 4 + 8 * i + 4);
        const format = u16(cmap, subOff);
        const formatScore = format === 12 ? 30 : format === 4 ? 20 : format === 6 ? 10 : 0;
        const platformScore = platform === 3 ? 3 : platform === 0 ? 2 : platform === 1 ? 1 : 0;
        const score = formatScore + platformScore;
        if (score > bestScore) {
            bestScore = score;
            bestOff = subOff;
        }
    }
    if (bestOff < 0) throw new Error('no cmap subtable in font');
    return parseCmapSubtable(cmap, bestOff);
}

function nameRecord(fontBuffer, nameId) {
    const numTables = u16(fontBuffer, 4);
    for (let i = 0; i < numTables; i++) {
        const rec = 12 + 16 * i;
        if (fontBuffer.toString('ascii', rec, rec + 4) !== 'name') continue;
        const off = u32(fontBuffer, rec + 8);
        const count = u16(fontBuffer, off + 2);
        const stringOff = u16(fontBuffer, off + 4);
        for (let r = 0; r < count; r++) {
            const base = off + 6 + 12 * r;
            const platform = u16(fontBuffer, base);
            const encoding = u16(fontBuffer, base + 2);
            const id = u16(fontBuffer, base + 6);
            if (id !== nameId) continue;
            const len = u16(fontBuffer, base + 8);
            const strOff = off + stringOff + u16(fontBuffer, base + 10);
            const raw = fontBuffer.subarray(strOff, strOff + len);
            // Windows Unicode (platform 3) and Unicode (platform 0) records are UTF-16BE.
            if (platform === 3 || platform === 0) {
                const swapped = Buffer.alloc(raw.length);
                for (let j = 0; j + 1 < raw.length; j += 2) {
                    swapped[j] = raw[j + 1];
                    swapped[j + 1] = raw[j];
                }
                return swapped.toString('utf16le');
            }
            if (platform === 1 && encoding === 0) return raw.toString('ascii');
        }
    }
    return null;
}

function main() {
    const args = process.argv.slice(2);
    const fontArg = args.indexOf('--font');
    const outArg = args.indexOf('--out');
    const fontPath = fontArg >= 0
        ? path.resolve(args[fontArg + 1])
        : path.join(ROOT, 'renderer', 'public', 'fonts', 'Quran.ttf');
    const outPath = outArg >= 0
        ? path.resolve(args[outArg + 1])
        : path.join(ROOT, 'test', 'mushaf-font-coverage.json');
    const fontBuffer = fs.readFileSync(fontPath);
    const sha256 = createHash('sha256').update(fontBuffer).digest('hex');
    const covered = coveredCodepoints(fontBuffer);
    const manifest = {
        font: 'Quran.ttf',
        family: nameRecord(fontBuffer, 1),
        subfamily: nameRecord(fontBuffer, 2),
        version: nameRecord(fontBuffer, 5),
        source: FONT_SOURCE_URL,
        sourceSha256: FONT_SOURCE_SHA256,
        sha256,
        bytes: fontBuffer.length,
        covered: [...covered].sort((a, b) => a - b),
        coveredCount: covered.size,
        note: 'Covered = codepoints mapped to a real (non-.notdef) glyph. '
            + 'The only codepoint in the Quran text this font does not map is '
            + 'U+2009 THIN SPACE (whitespace — see the 1.1.17 coverage test).',
    };
    if (sha256 !== FONT_SOURCE_SHA256) {
        console.warn(`warning: shipped font sha256 ${sha256} differs from the published `
            + `upstream hash ${FONT_SOURCE_SHA256} — verify the file is the unmodified upstream TTF`);
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`mushaf font coverage: ${manifest.family} ${manifest.version} — `
        + `${manifest.coveredCount} codepoints, sha256 ${sha256.slice(0, 16)}… → ${outPath}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
