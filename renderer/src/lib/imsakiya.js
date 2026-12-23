/* Monthly imsakiya (Stage 5 §5.2): suhoor (fajr) + iftar (maghrib)
 * for every day of a month, computed by the same prayer service as
 * the rest of the app (rows come from prayer:month / mobile month).
 * Arabic-Indic digits, today marked, month navigable, sharable as an
 * image and exportable as a one-page A4 landscape PDF. */

import { paintPremiumBg, drawCrescent, arNum } from './share-card.js';

export { arNum };

export const MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const WEEKDAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function shiftMonth(year, month, delta) {
    const d = new Date(year, month + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
}

/* Normalise service rows -> display rows; validates completeness. */
export function buildImsakiya(rows, year, month, today = new Date()) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const byDay = new Map();
    for (const r of rows || []) {
        if (r && Number.isInteger(r.day)) byDay.set(r.day, r);
    }
    const todayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
    const out = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
        const r = byDay.get(d) || {};
        const date = new Date(year, month, d);
        out.push({
            day: d,
            weekday: WEEKDAY_NAMES[date.getDay()],
            suhoor: r.fajr || null,
            sunrise: r.sunrise || null,
            dhuhr: r.dhuhr || null,
            asr: r.asr || null,
            iftar: r.maghrib || null,
            isha: r.isha || null,
            suhoorMs: Number.isFinite(r.fajrMs) ? r.fajrMs : null,
            iftarMs: Number.isFinite(r.maghribMs) ? r.maghribMs : null,
            today: `${year}-${month}-${d}` === todayKey,
        });
    }
    return {
        year, month, daysInMonth,
        label: `${MONTH_NAMES[month]} ${arNum(year)}`,
        rows: out,
        complete: out.every((r) => r.suhoor && r.iftar),
    };
}

/* "5:12 AM" (service format) -> Arabic-Indic "٥:١٢ ص". */
export function arabicTime(str) {
    if (!str) return '—';
    const m = String(str).match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return String(str);
    const suffix = m[3] ? (m[3].toUpperCase() === 'AM' ? ' ص' : ' م') : '';
    return `${arNum(Number(m[1]))}:${String(m[2]).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}${suffix}`;
}

const FONT = '"Vazirmatn","Cairo","Noto Naskh Arabic",sans-serif';
const COLS = [
    ['day', 'التاريخ'], ['weekday', 'اليوم'], ['suhoor', 'السحور (الفجر)'], ['sunrise', 'الشروق'],
    ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['iftar', 'الإفطار (المغرب)'], ['isha', 'العشاء'],
];

/* Draw the whole month table into ctx (image share + PDF source).
 * Landscape 1754x1240 ≈ A4 @150dpi. */
export function drawImsakiya(ctx, w, h, imsakiya, { location = '', method = '' } = {}) {
    paintPremiumBg(ctx, w, h);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    drawCrescent(ctx, w - 96, 84, 28);
    ctx.fillStyle = '#f5dd9a';
    ctx.font = `900 52px ${FONT}`;
    ctx.fillText(`إمساكية ${imsakiya.label}`, w / 2, 88);
    ctx.fillStyle = 'rgba(240,234,216,0.8)';
    ctx.font = `700 27px ${FONT}`;
    const sub = [location, method ? `طريقة ${method}` : '', 'السحور عند الفجر · الإفطار عند المغرب']
        .filter(Boolean).join(' · ');
    ctx.fillText(sub, w / 2, 132);

    const tableX = 56;
    const tableW = w - tableX * 2;
    const headY = 158;
    const rows = imsakiya.rows;
    const rowH = Math.min(34, (h - headY - 86) / (rows.length + 1));
    const colW = tableW / COLS.length;
    /* header */
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(tableX, headY, tableW, rowH + 8, 12);
    ctx.fillStyle = 'rgba(217,180,91,0.22)';
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#f5dd9a';
    ctx.font = `900 ${Math.round(rowH * 0.72)}px ${FONT}`;
    COLS.forEach(([, label], i) => {
        const cx = tableX + tableW - colW * (i + 0.5);
        ctx.fillText(label, cx, headY + rowH * 0.82);
    });
    rows.forEach((r, idx) => {
        const y = headY + rowH + 8 + idx * rowH;
        if (r.today) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(tableX, y + 2, tableW, rowH - 3, 10);
            ctx.fillStyle = 'rgba(52,211,153,0.20)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(52,211,153,0.85)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.restore();
        } else if (idx % 2 === 1) {
            ctx.fillStyle = 'rgba(255,255,255,0.035)';
            ctx.fillRect(tableX, y + 2, tableW, rowH - 3);
        }
        ctx.font = `${r.today ? 900 : 700} ${Math.round(rowH * 0.68)}px ${FONT}`;
        COLS.forEach(([key], i) => {
            const cx = tableX + tableW - colW * (i + 0.5);
            let text;
            if (key === 'day') text = arNum(r.day);
            else if (key === 'weekday') text = r.weekday;
            else text = arabicTime(r[key]);
            ctx.fillStyle = key === 'suhoor' || key === 'iftar'
                ? '#f5dd9a'
                : r.today ? '#ffffff' : 'rgba(240,234,216,0.92)';
            ctx.fillText(text, cx, y + rowH * 0.76);
        });
    });
    ctx.fillStyle = 'rgba(231,196,106,0.9)';
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText('رُكن · محسوبة محلياً على جهازك', w / 2, h - 34);
    return { width: w, height: h };
}
