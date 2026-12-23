/* Voluntary fasting tracker (Stage 5 §5.6) — inside the الصلاة hub.
 * A tap logs today; the month view shows what was logged. Stored in
 * settings.fasting_log (widgets + backup see it). Future days cannot
 * be logged; nothing is ever assumed fasted. */

import React, { useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, MoonStar, Check } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import PremiumHeader from '../components/PremiumHeader';
import {
    dayKey, toggleFastDay, fastingMonth, fastingStats, suggestedDays,
} from '../lib/voluntary-fasting';
import { MONTH_NAMES, arNum } from '../lib/imsakiya';

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export default function FastingPage() {
    const { settings, setSetting } = useSettings();
    const now = new Date();
    const [{ year, month }, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
    const log = (settings && settings.fasting_log) || {};
    const stats = useMemo(() => fastingStats(log), [log]);
    const grid = useMemo(() => fastingMonth(log, year, month), [log, year, month]);
    const suggested = useMemo(() => new Set(suggestedDays(year, month)), [year, month]);
    const todayK = dayKey();

    const toggle = (key) => setSetting('fasting_log', toggleFastDay(log, key));
    const shift = (delta) => {
        const d = new Date(year, month + delta, 1);
        setCursor({ year: d.getFullYear(), month: d.getMonth() });
    };

    return (
        <div className="page">
            <PremiumHeader title="صيام التطوع" subtitle="سجّل أيام صيامك بنقرة — محفوظة في إعداداتك وتظهر في الويدجتات والنسخة الاحتياطية" />
            <div className="stage5-stats">
                <button type="button" className={`card fasting-today ${stats.today ? 'on' : ''}`}
                    aria-pressed={stats.today} onClick={() => toggle(todayK)}>
                    <MoonStar size={26} />
                    <span className="fasting-today-title">{stats.today ? 'صائم اليوم ✓ تقبّل الله' : 'سجّل صيام اليوم'}</span>
                    <span className="text-muted">{now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                </button>
                <div className="card stage5-stat"><b>{arNum(stats.thisMonth)}</b><span>أيام هذا الشهر</span></div>
                <div className="card stage5-stat"><b>{arNum(stats.thisYear)}</b><span>أيام هذه السنة</span></div>
                <div className="card stage5-stat"><b>{arNum(stats.total)}</b><span>المجموع الكلي</span></div>
            </div>

            <div className="card stage5-toolbar">
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <button className="btn btn-ghost btn-sm" aria-label="الشهر السابق" onClick={() => shift(-1)}><ChevronRight size={16} /></button>
                    <div className="stage5-month-label">{MONTH_NAMES[month]} {arNum(year)}</div>
                    <button className="btn btn-ghost btn-sm" aria-label="الشهر التالي" onClick={() => shift(1)}><ChevronLeft size={16} /></button>
                </div>
                <span className="chip">{arNum(grid.count)} يوم صيام في هذا الشهر</span>
            </div>

            <div className="card fasting-card">
                <div className="fasting-weekdays">
                    {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
                </div>
                <div className="fasting-grid">
                    {grid.weeks.flat().map((cell, i) => (cell ? (
                        <button key={cell.key} type="button" disabled={cell.future}
                            className={`fasting-cell ${cell.fasted ? 'fasted' : ''} ${cell.today ? 'today' : ''} ${suggested.has(cell.key) && !cell.fasted ? 'suggested' : ''}`}
                            aria-pressed={cell.fasted}
                            aria-label={`${cell.day} ${MONTH_NAMES[month]}${cell.fasted ? ' — صيام مسجل' : ''}${cell.future ? ' — يوم قادم لا يُسجَّل' : ''}`}
                            title={cell.future ? 'لا يمكن تسجيل يوم قادم' : suggested.has(cell.key) ? 'الاثنين/الخميس — من أيام صيام التطوع' : ''}
                            onClick={() => toggle(cell.key)}>
                            <span>{arNum(cell.day)}</span>
                            {cell.fasted ? <Check size={14} /> : null}
                        </button>
                    ) : <span key={`pad-${i}`} className="fasting-cell pad" />))}
                </div>
                <p className="text-muted stage5-note">
                    النقاط الذهبية: الاثنين والخميس. لا يُسجَّل أي يوم تلقائياً، ولا يمكن تسجيل يوم قادم.
                </p>
            </div>
        </div>
    );
}
