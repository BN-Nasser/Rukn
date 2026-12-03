/* Monthly prayer timetable (الإمساكية) — Rukn 1.1.22.
 * A full month of prayer times for the user's location, computed
 * offline by the app's own engine, with month navigation, a shareable
 * image (canvas-rendered) and copyable text. Imsak = Fajr − 10 minutes,
 * same convention as the Ramadan imsakia. */

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageDown, FileDown, ClipboardCopy, MapPin } from 'lucide-react';
import { useSettings, useToasts } from '../lib/hooks';
import { imsakiyaMonth, imsakiyaText, IMSAKIYA_COLUMNS } from '../lib/imsakiya';
import { canvasToPdf } from '../lib/pdf-export';
import { navigate } from '../lib/router';

const GOLD = '#c9a227';

function drawImsakiyaImage(model, locationName) {
    const pad = 48;
    const rowH = 44;
    const headH = 190;
    const cols = 2 + IMSAKIYA_COLUMNS.length; /* weekday+date, then times */
    const width = 1400;
    const colW = (width - pad * 2) / cols;
    const height = headH + (model.rows.length + 1) * rowH + pad;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0e1b16';
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText('رُكن — إمساكية المواقيت', width / 2, pad + 20);
    ctx.fillStyle = '#e8e4d8';
    ctx.font = '32px sans-serif';
    const subtitle = `شهر ${model.month}/${model.year}${locationName ? ' — ' + locationName : ''}`;
    ctx.fillText(subtitle, width / 2, pad + 70);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 220, pad + 100);
    ctx.lineTo(width / 2 + 220, pad + 100);
    ctx.stroke();

    const top = headH;
    const labels = ['التاريخ', 'اليوم', ...IMSAKIYA_COLUMNS.map((c) => c.label)];
    /* header row, right to left */
    ctx.font = 'bold 26px sans-serif';
    labels.forEach((label, i) => {
        const cx = width - pad - colW * (i + 0.5);
        ctx.fillStyle = 'rgba(201,162,39,0.16)';
        ctx.fillRect(width - pad - colW * (i + 1), top, colW, rowH);
        ctx.fillStyle = GOLD;
        ctx.fillText(label, cx, top + 30);
    });

    ctx.font = '24px sans-serif';
    model.rows.forEach((r, ri) => {
        const y = top + rowH * (ri + 1);
        const cells = [`${r.day} ${r.hijriLabel ? '(' + r.hijriLabel + ')' : ''}`, r.weekday, ...IMSAKIYA_COLUMNS.map((c) => r.cells[c.key] || '-')];
        if (r.isToday) {
            ctx.fillStyle = 'rgba(201,162,39,0.22)';
            ctx.fillRect(pad, y, width - pad * 2, rowH);
        } else if (ri % 2 === 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.04)';
            ctx.fillRect(pad, y, width - pad * 2, rowH);
        }
        cells.forEach((cell, i) => {
            const cx = width - pad - colW * (i + 0.5);
            ctx.fillStyle = r.isToday ? GOLD : '#e8e4d8';
            ctx.fillText(cell, cx, y + 30);
        });
    });

    ctx.strokeStyle = 'rgba(201,162,39,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad, top, width - pad * 2, rowH * (model.rows.length + 1));
    return canvas;
}

export default function ImsakiyaPage() {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const now = new Date();
    const [ym, setYm] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });

    const lat = Number(settings?.prayer_lat);
    const lon = Number(settings?.prayer_lon);
    const hasLoc = Number.isFinite(lat) && Number.isFinite(lon);
    const method = settings?.Calculation || 'UmmAlQura';
    const locationName = settings?.prayer_city || '';

    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const model = useMemo(() => (
        hasLoc ? imsakiyaMonth({ lat, lon, method, year: ym.year, month: ym.month, todayDateStr: todayStr }) : null
    ), [hasLoc, lat, lon, method, ym, todayStr]);

    const shift = (delta) => setYm((cur) => {
        const m = cur.month + delta;
        if (m < 1) return { year: cur.year - 1, month: 12 };
        if (m > 12) return { year: cur.year + 1, month: 1 };
        return { year: cur.year, month: m };
    });

    const saveImage = () => {
        if (!model) return;
        try {
            const canvas = drawImsakiyaImage(model, locationName);
            canvas.toBlob((blob) => {
                if (!blob) return;
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `imsakiya-${model.year}-${String(model.month).padStart(2, '0')}.png`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 10000);
                toast('نزلت صورة الإمساكية');
            }, 'image/png');
        } catch (_) {
            toast('تعذر إنشاء الصورة');
        }
    };

    const savePdf = () => {
        if (!model) return;
        try {
            const canvas = drawImsakiyaImage(model, locationName);
            const blob = canvasToPdf(canvas);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `imsakiya-${model.year}-${String(model.month).padStart(2, '0')}.pdf`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            toast('نزل ملف الإمساكية PDF');
        } catch (_) {
            toast('تعذر إنشاء ملف PDF');
        }
    };

    const copyText = async () => {
        if (!model) return;
        try {
            await navigator.clipboard.writeText(imsakiyaText(model, { locationName }));
            toast('اتنسخ نص الإمساكية');
        } catch (_) {
            toast('تعذر النسخ');
        }
    };

    return (
        <div className="page imsakiya-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">الإمساكية</h1>
                <p className="page-sub">مواقيت الصلاة لشهر كامل — احفظها صورة أو انسخها نصًا</p>
            </div>
            {!hasLoc ? (
                <p className="ph-hint">
                    <MapPin size={16} /> حدّد موقعك من صفحة أوقات الصلاة لتحسب الإمساكية.
                    <button className="btn btn-gold btn-sm" onClick={() => navigate('/prayer')}>فتح أوقات الصلاة</button>
                </p>
            ) : (
                <>
                    <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => shift(1)} aria-label="الشهر التالي"><ChevronRight size={16} /> التالي</button>
                        <div style={{ fontWeight: 700, fontSize: 18 }}>{model ? `${model.month} / ${model.year}` : ''}{locationName ? ` — ${locationName}` : ''}</div>
                        <button className="btn btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="الشهر السابق">السابق <ChevronLeft size={16} /></button>
                    </div>
                    <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-gold btn-sm" onClick={saveImage}><ImageDown size={16} /> حفظ كصورة</button>
                        <button className="btn btn-gold btn-sm" onClick={savePdf}><FileDown size={16} /> حفظ PDF</button>
                        <button className="btn btn-ghost btn-sm" onClick={copyText}><ClipboardCopy size={16} /> نسخ كنص</button>
                    </div>
                    <div className="card rm-imsakia" style={{ overflowX: 'auto' }}>
                        <table className="imsakiya-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: 13 }}>
                            <thead>
                                <tr>
                                    <th>اليوم</th>
                                    <th>التاريخ</th>
                                    {IMSAKIYA_COLUMNS.map((c) => <th key={c.key}>{c.label}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {(model ? model.rows : []).map((r) => (
                                    <tr key={r.dateStr} style={r.isToday ? { background: 'rgba(201,162,39,0.18)', fontWeight: 700 } : undefined}>
                                        <td>{r.weekday}</td>
                                        <td>{r.day}{r.hijriLabel ? <div style={{ fontSize: 11, opacity: 0.7 }}>{r.hijriLabel}</div> : null}</td>
                                        {IMSAKIYA_COLUMNS.map((c) => <td key={c.key} dir="ltr">{r.cells[c.key] || '—'}</td>)}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
