/* pdf-export: structural REAL test for the minimal PDF writer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { jpegToPdf } from '../renderer/src/lib/pdf-export.js';

// Minimal JPEG stub (SOI + JFIF app0 + EOI); PDF structure is what we verify.
const JPEG = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]);

test('jpegToPdf produces a well-formed single-page PDF with correct xref offsets', async () => {
    const blob = jpegToPdf({ jpegBytes: JPEG, imgWidth: 1200, imgHeight: 800 });
    assert.equal(blob.type, 'application/pdf');
    const buf = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder('latin1').decode(buf);
    assert.ok(text.startsWith('%PDF-1.4'), 'PDF header');
    assert.ok(text.endsWith('%%EOF\n'), 'EOF marker');
    assert.ok(text.includes('/Filter /DCTDecode'), 'JPEG image embedded with DCTDecode');
    assert.ok(text.includes('/MediaBox [0 0 842 595]'), 'A4 landscape page');
    assert.ok(text.includes(`/Length ${JPEG.length} >>\nstream`), 'image byte length declared');
    // Every xref offset must point at the start of its object.
    const startxref = Number(text.match(/startxref\n(\d+)/)[1]);
    assert.ok(text.slice(startxref).startsWith('xref'), 'startxref points at xref table');
    const entries = [...text.slice(startxref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    assert.equal(entries.length, 5, 'five objects');
    entries.forEach((off, i) => {
        assert.ok(text.slice(off).startsWith(`${i + 1} 0 obj`), `object ${i + 1} at declared offset ${off}`);
    });
    // Image bytes are embedded verbatim.
    const imgStart = text.indexOf('/DCTDecode /Length');
    const streamStart = buf.indexOf(0xFF, imgStart); // first 0xFF after the dict = JPEG SOI
    assert.equal(buf[streamStart], 0xFF);
    assert.equal(buf[streamStart + 1], 0xD8);
});

test('jpegToPdf scales the image to fit inside the page margins', async () => {
    const blob = jpegToPdf({ jpegBytes: JPEG, imgWidth: 2400, imgHeight: 800 });
    const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    // 794pt usable width on a 842pt page; 2400x800 scales to 794 x ~264.67, centered.
    assert.ok(text.includes('794.00 0 0 264.67 24.00 165.17 cm'), `placement matrix wrong: ${text.match(/q\n[\d. ]+ cm/)?.[0]}`);
});
