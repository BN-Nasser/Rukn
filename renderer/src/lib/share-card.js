/* Shareable day card (Stage 5 §5.13) + shared canvas helpers the
 * imsakiya export (§5.2) reuses. Drawn on a <canvas>, exported to PNG;
 * premium deep-emerald/gold style matching the app, no external assets.
 * Drawing functions take a 2d context so they run headless in QA. */

export const arNum = (n) => Number(n || 0).toLocaleString('ar-EG');

export function paintPremiumBg(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0b1f1a');
    g.addColorStop(0.55, '#0e2a22');
    g.addColorStop(1, '#071510');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    /* soft gold glow, top corner */
    const glow = ctx.createRadialGradient(w * 0.88, h * 0.06, 10, w * 0.88, h * 0.06, w * 0.55);
    glow.addColorStop(0, 'rgba(217,180,91,0.30)');
    glow.addColorStop(1, 'rgba(217,180,91,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    /* girih-ish lattice dots */
    ctx.fillStyle = 'rgba(217,180,91,0.10)';
    const step = Math.max(34, w / 26);
    for (let x = step / 2; x < w; x += step) {
        for (let y = step / 2; y < h; y += step) {
            ctx.beginPath();
            ctx.arc(x, y, 1.6, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    /* double gold frame */
    ctx.strokeStyle = 'rgba(217,180,91,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(217,180,91,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(30, 30, w - 60, h - 60);
}

export function drawCrescent(ctx, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(231,196,106,0.16)';
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e7c46a';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.45, cy - r * 0.25, r * 0.85, 0, Math.PI * 2);
    ctx.fill('evenodd');
    ctx.restore();
    /* star */
    ctx.save();
    ctx.fillStyle = '#f5dd9a';
    ctx.translate(cx + r * 0.95, cy - r * 0.75);
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
        const ang = (i * Math.PI) / 4;
        const rad = i % 2 ? r * 0.12 : r * 0.30;
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

const FONT = '"Vazirmatn","Cairo","Noto Naskh Arabic",sans-serif';

/* Day card data: { title, gregorian, hijri, location,
 * prayers: [{name, time, next}], adhkar: {morning, evening},
 * wird: {donePages, totalPages, percent} | null, fasting: bool } */
export function drawDayCard(ctx, w, h, data) {
    paintPremiumBg(ctx, w, h);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    drawCrescent(ctx, w - 110, 105, 34);
    ctx.fillStyle = '#f5dd9a';
    ctx.font = `900 ${Math.round(w * 0.052)}px ${FONT}`;
    ctx.fillText(data.title || 'يومي في رُكن', w / 2, 105);
    ctx.fillStyle = 'rgba(240,234,216,0.92)';
    ctx.font = `700 ${Math.round(w * 0.028)}px ${FONT}`;
    ctx.fillText([data.weekday, data.gregorian].filter(Boolean).join(' · '), w / 2, 152);
    if (data.hijri) {
        ctx.fillStyle = '#e7c46a';
        ctx.font = `800 ${Math.round(w * 0.030)}px ${FONT}`;
        ctx.fillText(data.hijri, w / 2, 196);
    }
    if (data.location) {
        ctx.fillStyle = 'rgba(240,234,216,0.65)';
        ctx.font = `600 ${Math.round(w * 0.024)}px ${FONT}`;
        ctx.fillText(data.location, w / 2, 232);
    }

    /* prayer tiles: 5 across */
    const prayers = (data.prayers || []).slice(0, 5);
    const gap = 16;
    const tileW = (w - 120 - gap * 4) / 5;
    const tileY = 268;
    const tileH = 138;
    prayers.forEach((p, i) => {
        /* RTL: first prayer rightmost */
        const x = w - 60 - tileW - i * (tileW + gap);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, tileY, tileW, tileH, 20);
        ctx.fillStyle = p.next ? 'rgba(217,180,91,0.20)' : 'rgba(255,255,255,0.055)';
        ctx.fill();
        ctx.strokeStyle = p.next ? 'rgba(231,196,106,0.95)' : 'rgba(217,180,91,0.30)';
        ctx.lineWidth = p.next ? 2.4 : 1.2;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = p.next ? '#f5dd9a' : 'rgba(240,234,216,0.85)';
        ctx.font = `800 ${Math.round(w * 0.027)}px ${FONT}`;
        ctx.fillText(p.name, x + tileW / 2, tileY + 52);
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(w * 0.030)}px ${FONT}`;
        ctx.fillText(p.time || '—', x + tileW / 2, tileY + 96);
        if (p.next) {
            ctx.fillStyle = '#e7c46a';
            ctx.font = `700 ${Math.round(w * 0.020)}px ${FONT}`;
            ctx.fillText('التالية', x + tileW / 2, tileY + 124);
        }
    });

    /* adhkar + fasting row */
    const rowY = tileY + tileH + 34;
    const chips = [];
    if (data.adhkar) {
        chips.push({ label: 'أذكار الصباح', done: Boolean(data.adhkar.morning) });
        chips.push({ label: 'أذكار المساء', done: Boolean(data.adhkar.evening) });
    }
    if (data.fasting != null) chips.push({ label: 'صيام اليوم', done: Boolean(data.fasting) });
    const chipW = Math.min(300, (w - 120 - (chips.length - 1) * 16) / Math.max(1, chips.length));
    const totalW = chips.length * chipW + (chips.length - 1) * 16;
    chips.forEach((c, i) => {
        const x = w / 2 + totalW / 2 - chipW - i * (chipW + 16);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, rowY, chipW, 64, 32);
        ctx.fillStyle = c.done ? 'rgba(52,211,153,0.18)' : 'rgba(255,255,255,0.05)';
        ctx.fill();
        ctx.strokeStyle = c.done ? 'rgba(52,211,153,0.8)' : 'rgba(240,234,216,0.25)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = c.done ? '#a7f3d0' : 'rgba(240,234,216,0.75)';
        ctx.font = `800 ${Math.round(w * 0.026)}px ${FONT}`;
        ctx.fillText(`${c.done ? '✓ ' : ''}${c.label}`, x + chipW / 2, rowY + 41);
    });

    /* wird progress */
    const wirdY = rowY + 104;
    if (data.wird) {
        ctx.fillStyle = 'rgba(240,234,216,0.92)';
        ctx.font = `800 ${Math.round(w * 0.028)}px ${FONT}`;
        ctx.fillText(`ورد اليوم: ${arNum(data.wird.donePages)} من ${arNum(data.wird.totalPages)} صفحة · ${arNum(data.wird.percent)}٪`, w / 2, wirdY);
        const barW = w - 220;
        const barX = (w - barW) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(barX, wirdY + 22, barW, 18, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fill();
        ctx.beginPath();
        const fillW = Math.max(18, barW * Math.min(1, (data.wird.percent || 0) / 100));
        ctx.roundRect(barX + barW - fillW, wirdY + 22, fillW, 18, 9);
        const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
        g.addColorStop(0, '#a8842c');
        g.addColorStop(1, '#f5dd9a');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.restore();
    }

    ctx.fillStyle = 'rgba(231,196,106,0.9)';
    ctx.font = `900 ${Math.round(w * 0.030)}px ${FONT}`;
    ctx.fillText('رُكن', w / 2, h - 52);
    return { width: w, height: h };
}

export function makeCanvas(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
}

export async function canvasPngBlob(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png export failed'))), 'image/png');
    });
}

/* Share via the system sheet when available, else download. */
export async function shareOrDownloadPng(canvas, filename, title) {
    const blob = await canvasPngBlob(canvas);
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return 'shared';
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
}

/* Ayah share card: premium template, ayah text verbatim from the
 * bundled mushaf data, wrapped to fit. Returns the drawn line count
 * so callers/tests can verify nothing overflowed silently. */
export function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
        const trial = line ? `${line} ${word}` : word;
        if (ctx.measureText(trial).width > maxWidth && line) {
            lines.push(line);
            line = word;
        } else line = trial;
    }
    if (line) lines.push(line);
    return lines;
}

export function drawAyahCard(ctx, w, h, { text, reference }) {
    paintPremiumBg(ctx, w, h);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    drawCrescent(ctx, w - 110, 105, 34);
    ctx.fillStyle = '#f5dd9a';
    ctx.font = `900 ${Math.round(w * 0.042)}px ${FONT}`;
    ctx.fillText('آية من القرآن الكريم', w / 2, 108);

    /* ayah text: shrink until it fits the card body */
    const maxWidth = w - 200;
    const bodyTop = 190;
    const bodyBottom = h - 210;
    let size = Math.round(w * 0.052);
    let lines = [];
    while (size >= 26) {
        ctx.font = `700 ${size}px "Quran Uthmani","Amiri Quran",${FONT}`;
        lines = wrapCanvasText(ctx, text, maxWidth);
        if (lines.length * size * 1.9 <= bodyBottom - bodyTop) break;
        size -= 4;
    }
    ctx.fillStyle = '#fdf8ea';
    ctx.font = `700 ${size}px "Quran Uthmani","Amiri Quran",${FONT}`;
    const lineHeight = size * 1.9;
    const startY = bodyTop + ((bodyBottom - bodyTop) - lines.length * lineHeight) / 2 + size;
    lines.forEach((line, i) => ctx.fillText(line, w / 2, startY + i * lineHeight));

    ctx.fillStyle = '#e7c46a';
    ctx.font = `800 ${Math.round(w * 0.030)}px ${FONT}`;
    ctx.fillText(reference || '', w / 2, h - 130);
    ctx.fillStyle = 'rgba(231,196,106,0.9)';
    ctx.font = `900 ${Math.round(w * 0.030)}px ${FONT}`;
    ctx.fillText('رُكن', w / 2, h - 64);
    return { width: w, height: h, lines: lines.length, fontSize: size };
}
