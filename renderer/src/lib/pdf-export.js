/* Dependency-free one-page PDF export (Stage 5 §5.2): a single A4
 * landscape page with the table drawn into an embedded JPEG (the
 * canvas render). No libraries — just the PDF object graph + xref.
 * Pure: bytes in, bytes out, so tests can verify the structure. */

export const A4_LANDSCAPE = { widthPt: 841.89, heightPt: 595.28 };

const enc = (s) => new TextEncoder().encode(s);

/* jpegBytes: Uint8Array of a JPEG; imgW/imgH its pixel size.
 * Returns Uint8Array of a complete PDF. */
export function jpegToPdf(jpegBytes, imgW, imgH, { page = A4_LANDSCAPE, marginPt = 24 } = {}) {
    if (!jpegBytes || !jpegBytes.length || !(imgW > 0) || !(imgH > 0)) {
        throw new Error('jpegToPdf: image required');
    }
    const drawW = page.widthPt - marginPt * 2;
    const drawH = page.heightPt - marginPt * 2;
    const content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${marginPt} ${marginPt} cm /Im0 Do Q\n`;
    const objects = [];
    objects[1] = enc('<< /Type /Catalog /Pages 2 0 R >>');
    objects[2] = enc('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    objects[3] = enc(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.widthPt} ${page.heightPt}] `
        + '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
    const imgHead = enc(`<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} `
        + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
    const imgTail = enc('\nendstream');
    const imgObj = new Uint8Array(imgHead.length + jpegBytes.length + imgTail.length);
    imgObj.set(imgHead, 0);
    imgObj.set(jpegBytes, imgHead.length);
    imgObj.set(imgTail, imgHead.length + jpegBytes.length);
    objects[4] = imgObj;
    const contentBytes = enc(content);
    const cHead = enc(`<< /Length ${contentBytes.length} >>\nstream\n`);
    const cTail = enc('endstream');
    const cObj = new Uint8Array(cHead.length + contentBytes.length + cTail.length);
    cObj.set(cHead, 0); cObj.set(contentBytes, cHead.length); cObj.set(cTail, cHead.length + contentBytes.length);
    objects[5] = cObj;

    const chunks = [enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
    const offsets = [0];
    let pos = chunks[0].length;
    for (let i = 1; i <= 5; i += 1) {
        offsets[i] = pos;
        const head = enc(`${i} 0 obj\n`);
        const tail = enc('\nendobj\n');
        chunks.push(head, objects[i], tail);
        pos += head.length + objects[i].length + tail.length;
    }
    const xrefPos = pos;
    let xref = `xref\n0 6\n0000000000 65535 f \n`;
    for (let i = 1; i <= 5; i += 1) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    xref += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    chunks.push(enc(xref));
    const total = chunks.reduce((a, c) => a + c.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
}

/* Canvas -> JPEG bytes (browser/Electron renderer only). */
export async function canvasJpegBytes(canvas, quality = 0.92) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('canvas export failed');
    return new Uint8Array(await blob.arrayBuffer());
}

export function downloadBytes(bytes, filename, type) {
    const blob = new Blob([bytes], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}
