/* Shareable day card (Stage 5 §5.13): one tap produces a premium PNG
 * — date, prayers, adhkar done, wird progress — previewed in a modal,
 * shared through the system sheet or downloaded. */

import React, { useEffect, useRef, useState } from 'react';
import { Share2, Download, X } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings } from '../lib/hooks';
import { drawDayCard, makeCanvas, shareOrDownloadPng } from '../lib/share-card';
import { loadState, todaysWird } from '../lib/khatmah';
import { todayKey } from '../lib/widgets';

const NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };

export async function buildDayCardData(settings) {
    const [prayer, calendar] = await Promise.all([
        bridge.prayer().catch(() => null),
        bridge.calendar().catch(() => null),
    ]);
    const now = new Date();
    const key = todayKey(now);
    const adhkarDone = (settings && settings.adhkar_done) || {};
    const state = loadState();
    let wird = null;
    if (state && state.plan) {
        const w = todaysWird(state.plan);
        const donePages = Math.min(state.plan.pagesReadToday || 0, w.count);
        wird = {
            donePages,
            totalPages: w.count,
            percent: w.count ? Math.round((donePages / w.count) * 100) : 0,
        };
    }
    return {
        title: 'يومي في رُكن',
        weekday: calendar ? calendar.weekday : now.toLocaleDateString('ar-EG', { weekday: 'long' }),
        gregorian: now.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
        hijri: calendar ? `${calendar.hijri}هـ` : '',
        location: (settings && settings.prayer_location_name) || '',
        prayers: Object.keys(NAMES).map((k) => ({
            name: NAMES[k],
            time: prayer && !prayer.error ? prayer[k] : '—',
            next: prayer && prayer.nextPrayer === k,
        })),
        adhkar: {
            morning: Boolean(adhkarDone[`${key}:morning`] || adhkarDone[key]?.morning),
            evening: Boolean(adhkarDone[`${key}:evening`] || adhkarDone[key]?.evening),
        },
        fasting: Boolean(settings && settings.fasting_log && settings.fasting_log[key]),
        wird,
    };
}

export default function DailyShareCard({ className = 'btn btn-gold' }) {
    const { settings } = useSettings();
    const [open, setOpen] = useState(false);
    const [imgUrl, setImgUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const canvasRef = useRef(null);

    const generate = async () => {
        setBusy(true);
        try {
            const data = await buildDayCardData(settings);
            const canvas = makeCanvas(1200, 800);
            drawDayCard(canvas.getContext('2d'), 1200, 800, data);
            canvasRef.current = canvas;
            setImgUrl(canvas.toDataURL('image/png')); /* data: allowed by CSP, blob: is not */
            setOpen(true);
        } finally {
            setBusy(false);
        }
    };


    return (
        <>
            <button type="button" className={className} onClick={generate} disabled={busy}>
                <Share2 size={16} /> {busy ? 'جارٍ الإنشاء…' : 'بطاقة اليوم'}
            </button>
            {open ? (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
                    <div className="modal share-card-modal" role="dialog" aria-modal="true" aria-label="بطاقة اليوم">
                        <div className="modal-head">
                            <h2>بطاقة اليوم</h2>
                            <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="إغلاق"><X size={16} /></button>
                        </div>
                        {imgUrl ? <img className="share-card-img" src={imgUrl} alt="بطاقة اليوم: المواقيت والأذكار والورد" /> : null}
                        <div className="modal-actions">
                            <button className="btn btn-ghost" onClick={() => setOpen(false)}>إغلاق</button>
                            <button className="btn btn-gold" onClick={() => canvasRef.current && shareOrDownloadPng(canvasRef.current, 'rukn-day-card.png', 'بطاقة اليوم — رُكن')}>
                                <Download size={15} /> مشاركة / تنزيل PNG
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </>
    );
}
