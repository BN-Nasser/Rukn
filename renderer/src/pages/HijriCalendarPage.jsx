/* Full Hijri calendar (التقويم الهجري الكامل) — Rukn 1.1.17.
 * Monthly Hijri calendar + Islamic occasions + disliked prayer times.
 * The Hijri date display already existed (calendar service); this is
 * the full calendar page. Umm al-Qura basis (Intl islamic-umalqura),
 * with a note that the month may differ by a day from moon sighting. */

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, CalendarDays, Clock, Star } from 'lucide-react';
import * as bridge from '../lib/bridge';
import {
    hijriParts, hijriMonthGrid, hijriMonthName, occasionsInMonth,
    shiftHijriMonth, dislikedTimes, formatGregorianAr,
} from '../lib/hijri-calendar';

function fmtClock(ms) {
    if (!Number.isFinite(Number(ms))) return '--:--';
    try {
        return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(Number(ms)));
    } catch (_) {
        return '--:--';
    }
}

export default function HijriCalendarPage() {
    const nowH = useMemo(() => hijriParts(new Date()), []);
    const [ym, setYm] = useState(() => (nowH ? { year: nowH.year, month: nowH.month } : { year: 1448, month: 6 }));
    const [selected, setSelected] = useState(null);
    const [prayer, setPrayer] = useState(null);

    useEffect(() => {
        bridge.prayer().then((d) => { setPrayer(d && d.error ? null : d); }).catch(() => {});
    }, []);

    const grid = useMemo(() => hijriMonthGrid(ym.year, ym.month), [ym]);
    const occasions = useMemo(() => occasionsInMonth(ym.year, ym.month), [ym]);
    const disliked = useMemo(() => (prayer ? dislikedTimes(prayer.instants || {}) : []), [prayer]);
    const selectedCell = useMemo(() => {
        if (!selected) return null;
        for (const w of grid.weeks) for (const c of w) if (c && c.hijriDay === selected) return c;
        return null;
    }, [grid, selected]);

    const go = (delta) => setYm((cur) => shiftHijriMonth(cur.year, cur.month, delta));
    const goToday = () => {
        const h = hijriParts(new Date());
        if (h) setYm({ year: h.year, month: h.month });
        setSelected(h ? h.day : null);
    };

    return (
        <div className="hc-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">التقويم الهجري</h1>
                <p className="page-sub">تقويم شهري هجري كامل مع المناسبات الإسلامية وأوقات الكراهة — حسب تقويم أم القرى، وقد يختلف يوماً عن الرؤية الشرعية</p>
            </div>

            <div className="card hc-nav">
                <button className="btn btn-ghost btn-sm" onClick={() => go(-1)}><ChevronRight size={15} /> الشهر السابق</button>
                <div className="hc-title">
                    <span className="hc-month">{hijriMonthName(ym.month)} {ym.year} هـ</span>
                    <span className="hc-sub">{grid.daysInMonth} يوماً</span>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => go(1)}>الشهر التالي <ChevronLeft size={15} /></button>
                <button className="btn btn-gold btn-sm" onClick={goToday}><CalendarDays size={14} /> اليوم</button>
            </div>

            <div className="card hc-grid-card">
                <div className="hc-weekdays">
                    {['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map((d) => (
                        <span key={d} className={d === 'الجمعة' ? 'hc-friday' : ''}>{d}</span>
                    ))}
                </div>
                {grid.weeks.map((week, wi) => (
                    <div key={wi} className="hc-week">
                        {week.map((cell, ci) => {
                            if (!cell) return <span key={ci} className="hc-cell empty" />;
                            const g = cell.gregorian;
                            return (
                                <button
                                    key={ci}
                                    className={`hc-cell ${cell.isToday ? 'today' : ''} ${selected === cell.hijriDay ? 'selected' : ''} ${cell.occasion ? 'has-occasion' : ''}`}
                                    onClick={() => setSelected(cell.hijriDay)}
                                    title={cell.occasion ? cell.occasion.name : ''}
                                >
                                    <span className="hc-day">{cell.hijriDay}</span>
                                    <span className="hc-greg">{g ? g.getUTCDate() : ''}</span>
                                    {cell.occasion ? <Star size={10} className="hc-star" /> : null}
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div>

            {selectedCell ? (
                <div className="card hc-detail">
                    <div className="ph-list-title">
                        {selectedCell.hijriDay} {hijriMonthName(ym.month)} {ym.year} هـ
                    </div>
                    <p>{selectedCell.gregorian ? formatGregorianAr(new Date(selectedCell.gregorian.getTime() + 12 * 3600000)) : ''}</p>
                    {selectedCell.occasion ? (
                        <p className="hc-occasion"><Star size={14} /> <b>{selectedCell.occasion.name}</b> — {selectedCell.occasion.note}</p>
                    ) : <p className="ph-hint">لا مناسبة في هذا اليوم.</p>}
                </div>
            ) : null}

            <div className="card hc-occasions">
                <div className="ph-list-title"><Star size={15} /> مناسبات هذا الشهر</div>
                {!occasions.length ? <p className="ph-hint">لا مناسبات في هذا الشهر.</p> : occasions.map((o) => (
                    <div key={`${o.month}-${o.day}`} className="hc-occ-row">
                        <span className="hc-occ-day">{o.day} {hijriMonthName(o.month)}</span>
                        <span className="hc-occ-name">{o.name}</span>
                        <span className="hc-occ-note">{o.note}</span>
                    </div>
                ))}
            </div>

            <div className="card hc-disliked">
                <div className="ph-list-title"><Clock size={15} /> أوقات تُكره فيها الصلاة — اليوم</div>
                {!prayer ? (
                    <p className="ph-hint">حدّد موقعك من صفحة أوقات الصلاة لتعرض الأوقات بدقة.</p>
                ) : !disliked.length ? (
                    <p className="ph-hint">لا توجد مواقيت متاحة اليوم.</p>
                ) : disliked.map((w) => (
                    <div key={w.key} className="hc-dis-row">
                        <span className="hc-dis-name">{w.name}</span>
                        <span className="hc-dis-time" dir="ltr">{fmtClock(w.fromMs)} — {fmtClock(w.toMs)}</span>
                        <span className="hc-dis-note">{w.note}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
