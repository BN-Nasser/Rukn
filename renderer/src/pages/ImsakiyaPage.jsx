/* Monthly imsakiya (Stage 5 §5.2) — inside the الصلاة hub, no new
 * main tab. Month table of suhoor/iftar from the prayer service,
 * today marked, Arabic-Indic digits, share image + one-page A4
 * landscape PDF (dependency-free, embedded JPEG). */

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight, ChevronLeft, Share2, FileDown, MapPin } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts } from '../lib/hooks';
import PremiumHeader from '../components/PremiumHeader';
import { buildImsakiya, shiftMonth, arabicTime, arNum, drawImsakiya } from '../lib/imsakiya';
import { makeCanvas, shareOrDownloadPng } from '../lib/share-card';
import { jpegToPdf, canvasJpegBytes, downloadBytes } from '../lib/pdf-export';
import { navigate } from '../lib/router';

export default function ImsakiyaPage() {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const now = new Date();
    const [{ year, month }, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
    const [imsakiya, setImsakiya] = useState(null);
    const [error, setError] = useState('');

    const load = useCallback(() => {
        setError('');
        bridge.prayerMonth(year, month).then((res) => {
            if (!res || res.error) {
                setImsakiya(null);
                setError(res && res.error === 'no_location'
                    ? 'حدِّد موقعك أولاً من صفحة المواقيت لتظهر الإمساكية'
                    : 'تعذّر حساب مواقيت هذا الشهر');
                return;
            }
            setImsakiya(buildImsakiya(res.rows, year, month));
        }).catch(() => { setImsakiya(null); setError('تعذّر حساب مواقيت هذا الشهر'); });
    }, [year, month]);

    useEffect(() => { load(); }, [load]);

    const renderCanvas = () => {
        const canvas = makeCanvas(1754, 1240);
        drawImsakiya(canvas.getContext('2d'), 1754, 1240, imsakiya, {
            location: settings?.prayer_location_name || '',
            method: settings?.Calculation || '',
        });
        return canvas;
    };

    const shareImage = async () => {
        if (!imsakiya) return;
        try {
            await shareOrDownloadPng(renderCanvas(), `imsakiya-${year}-${month + 1}.png`, `إمساكية ${imsakiya.label}`);
            toast('تم إنشاء صورة الإمساكية');
        } catch (_) { toast('تعذّر إنشاء الصورة', 'err'); }
    };

    const exportPdf = async () => {
        if (!imsakiya) return;
        try {
            const canvas = renderCanvas();
            const jpeg = await canvasJpegBytes(canvas);
            const pdf = jpegToPdf(jpeg, canvas.width, canvas.height);
            downloadBytes(pdf, `imsakiya-${year}-${month + 1}.pdf`, 'application/pdf');
            toast('تم تصدير الإمساكية PDF — صفحة واحدة A4');
        } catch (_) { toast('تعذّر تصدير PDF', 'err'); }
    };

    return (
        <div className="page">
            <PremiumHeader title="الإمساكية" subtitle="السحور والإفطار ومواقيت الشهر كاملاً — محسوبة محلياً على جهازك" />
            <div className="card stage5-toolbar">
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <button className="btn btn-ghost btn-sm" aria-label="الشهر السابق"
                        onClick={() => setCursor(shiftMonth(year, month, -1))}><ChevronRight size={16} /></button>
                    <div className="stage5-month-label">{imsakiya ? imsakiya.label : '…'}</div>
                    <button className="btn btn-ghost btn-sm" aria-label="الشهر التالي"
                        onClick={() => setCursor(shiftMonth(year, month, 1))}><ChevronLeft size={16} /></button>
                    <button className="btn btn-ghost btn-sm"
                        onClick={() => setCursor({ year: now.getFullYear(), month: now.getMonth() })}>هذا الشهر</button>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-gold btn-sm" disabled={!imsakiya} onClick={shareImage}>
                        <Share2 size={15} /> مشاركة صورة
                    </button>
                    <button className="btn btn-ghost btn-sm" disabled={!imsakiya} onClick={exportPdf}>
                        <FileDown size={15} /> تصدير PDF
                    </button>
                </div>
            </div>

            {error ? (
                <div className="card stage5-empty">
                    <MapPin size={26} color="var(--accent)" />
                    <p>{error}</p>
                    <button className="btn btn-gold" onClick={() => navigate('/prayer')}>فتح المواقيت</button>
                </div>
            ) : !imsakiya ? (
                <div className="loading-block"><div className="spinner" /><span>جارٍ حساب مواقيت الشهر…</span></div>
            ) : (
                <div className="card imsakiya-card">
                    <div className="imsakiya-scroll">
                        <table className="imsakiya-table">
                            <thead>
                                <tr>
                                    <th>اليوم</th><th>التاريخ</th><th>السحور (الفجر)</th><th>الشروق</th>
                                    <th>الظهر</th><th>العصر</th><th>الإفطار (المغرب)</th><th>العشاء</th>
                                </tr>
                            </thead>
                            <tbody>
                                {imsakiya.rows.map((r) => (
                                    <tr key={r.day} className={r.today ? 'today' : ''}>
                                        <td>{r.weekday}{r.today ? ' · اليوم' : ''}</td>
                                        <td>{arNum(r.day)}</td>
                                        <td className="imsakiya-key">{arabicTime(r.suhoor)}</td>
                                        <td>{arabicTime(r.sunrise)}</td>
                                        <td>{arabicTime(r.dhuhr)}</td>
                                        <td>{arabicTime(r.asr)}</td>
                                        <td className="imsakiya-key">{arabicTime(r.iftar)}</td>
                                        <td>{arabicTime(r.isha)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="text-muted stage5-note">
                        السحور عند أذان الفجر والإفطار عند أذان المغرب · طريقة {settings?.Calculation || 'UmmAlQura'}
                        {settings?.prayer_location_name ? ` · ${settings.prayer_location_name}` : ''}
                    </p>
                </div>
            )}
        </div>
    );
}
