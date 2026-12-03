/* Rukn 1.1.25: daily share card (today's prayer times + the day's ayah).
 * Drawing only; no religious text is written here. The ayah text is the
 * verbatim string from the data file, only wrapped to lines. */
export const CARD_W = 1080;
export const CARD_H = 1350;
export const CARD_ROWS = [
    ['fajr', 'الفجر'], ['sunrise', 'الشروق'], ['dhuhr', 'الظهر'],
    ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء'],
];

/** Rows with a valid HH:MM; missing times are left out, never invented. */
export function cardRows(times) {
    const t = times || {};
    return CARD_ROWS.filter(([k]) => /^\d{1,2}:\d{2}/.test(String(t[k] || ''))).map(([k, label]) => ({ key: k, label, time: String(t[k]).slice(0, 5) }));
}

export function wrapLines(measure, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = []; let line = '';
    for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (measure(test) > maxWidth && line) { lines.push(line); line = w; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
}

export function drawDailyCard(canvas, { ayahText, ref, times, dateText, hijriText, city }) {
    const ctx = canvas.getContext('2d');
    canvas.width = CARD_W; canvas.height = CARD_H;
    const W = CARD_W; const H = CARD_H;
    ctx.fillStyle = '#1e1d22'; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, 260, 60, W / 2, 260, 700);
    glow.addColorStop(0, 'rgba(212,175,105,0.16)'); glow.addColorStop(1, 'rgba(212,175,105,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d4af69'; ctx.lineWidth = 3; ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(212,175,105,0.45)'; ctx.strokeRect(52, 52, W - 104, H - 104);
    ctx.textAlign = 'center'; ctx.direction = 'rtl';
    ctx.fillStyle = '#d4af69'; ctx.font = '700 60px "Quran Uthmani", serif';
    ctx.fillText('رُكن', W / 2, 150);
    ctx.font = '400 30px system-ui, sans-serif'; ctx.fillStyle = 'rgba(230,220,200,0.8)';
    const sub = [hijriText, dateText].filter(Boolean).join('  ·  ');
    if (sub) ctx.fillText(sub, W / 2, 205);
    if (city) ctx.fillText(city, W / 2, 245);
    // Prayer times: 2 columns x 3 rows.
    const rows = cardRows(times);
    const colX = [W / 2 + 190, W / 2 - 190];
    rows.forEach((r, i) => {
        const x = colX[i % 2]; const y = 330 + Math.floor(i / 2) * 120;
        ctx.fillStyle = 'rgba(212,175,105,0.10)'; ctx.fillRect(x - 160, y - 56, 320, 96);
        ctx.strokeStyle = 'rgba(212,175,105,0.5)'; ctx.strokeRect(x - 160, y - 56, 320, 96);
        ctx.fillStyle = '#d4af69'; ctx.font = '700 30px system-ui, sans-serif'; ctx.fillText(r.label, x, y - 12);
        ctx.fillStyle = '#f5efe0'; ctx.font = '700 40px system-ui, sans-serif'; ctx.direction = 'ltr'; ctx.fillText(r.time, x, y + 28); ctx.direction = 'rtl';
    });
    // Divider + ayah.
    ctx.strokeStyle = 'rgba(212,175,105,0.6)'; ctx.beginPath(); ctx.moveTo(W / 2 - 130, 740); ctx.lineTo(W / 2 + 130, 740); ctx.stroke();
    if (ayahText) {
        ctx.fillStyle = '#f5efe0'; ctx.font = '50px "Quran Uthmani", serif';
        const lines = wrapLines((s) => ctx.measureText(s).width, ayahText, W - 200);
        const lh = 92; const total = lines.length * lh;
        let y = 800 + Math.max(0, (360 - total) / 2) + 50;
        for (const l of lines.slice(0, 6)) { ctx.fillText(l, W / 2, y); y += lh; }
        ctx.fillStyle = 'rgba(230,220,200,0.7)'; ctx.font = '400 28px system-ui, sans-serif';
        if (ref) ctx.fillText(ref, W / 2, Math.min(y + 20, H - 150));
    }
    ctx.fillStyle = 'rgba(230,220,200,0.55)'; ctx.font = '400 24px system-ui, sans-serif';
    ctx.fillText('رفيقك الإسلامي اليومي', W / 2, H - 90);
}
