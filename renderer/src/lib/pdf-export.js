// Minimal single-page PDF writer that embeds one JPEG image (DCTDecode).
// No dependencies, fully offline: keeps the APK small.

export function dataUrlToBytes(dataUrl) {
    const base64 = String(dataUrl).slice(String(dataUrl).indexOf(',') + 1);
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

export function jpegToPdf({ jpegBytes, imgWidth, imgHeight, pageWidth = 842, pageHeight = 595 }) {
    const margin = 24;
    const scale = Math.min((pageWidth - margin * 2) / imgWidth, (pageHeight - margin * 2) / imgHeight);
    const w = imgWidth * scale;
    const h = imgHeight * scale;
    const x = (pageWidth - w) / 2;
    const y = (pageHeight - h) / 2;
    const content = `q\n${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Im0 Do\nQ\n`;

    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let pos = 0;
    const raw = (s) => { const b = enc.encode(s); parts.push(b); pos += b.length; };
    const obj = (s) => { offsets.push(pos); raw(s); };

    raw('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    obj('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    obj(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
    obj(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
    parts.push(jpegBytes);
    pos += jpegBytes.length;
    raw('\nendstream\nendobj\n');
    obj(`5 0 obj\n<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);

    const xrefPos = pos;
    let xref = 'xref\n0 6\n0000000000 65535 f \n';
    for (const off of offsets) xref += `${String(off).padStart(10, '0')} 00000 n \n`;
    raw(`${xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

    return new Blob(parts, { type: 'application/pdf' });
}

// Canvas -> one-page A4-landscape PDF Blob (JPEG inside, quality 0.92).
export function canvasToPdf(canvas) {
    const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92));
    return jpegToPdf({ jpegBytes, imgWidth: canvas.width, imgHeight: canvas.height });
}
