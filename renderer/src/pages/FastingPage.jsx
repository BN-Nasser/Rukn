/* Voluntary fasting tracker (صيام التطوع) — Rukn 1.1.22.
 * Sunnah fasting days (Mondays/Thursdays, the white days, Tasu'a and
 * Ashura, Arafah, the six of Shawwal) on a month grid; tap a day to mark
 * it fasted. Fully offline, storage via voluntary-fasting.js. */

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Moon } from 'lucide-react';
import { useToasts } from '../lib/hooks';
import {
    fastingSuggestion, loadFasting, saveFasting, markFastingDay,
    fastingSummary, nextFastingDay,
} from '../lib/voluntary-fasting';
import { WEEKDAYS_AR } from '../lib/hijri-calendar';

function monthDateStrs(year, month) {
    const out = [];
    const days = new Date(year, month, 0).getDate();
    for (let d = 1; d <= days; d += 1) {
        out.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    return out;
}

export default function FastingPage() {
    const { toast } = useToasts();
    const now = new Date();
    const [ym, setYm] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
    const [state, setState] = useState(() => loadFasting());

    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const dateStrs = useMemo(() => monthDateStrs(ym.year, ym.month), [ym]);
    const summary = useMemo(() => fastingSummary(state, dateStrs), [state, dateStrs]);
    const upcoming = useMemo(() => nextFastingDay(now), [todayStr]);
    const todaySugg = useMemo(() => fastingSuggestion(now), [todayStr]);

    const persist = (next) => {
        setState(next);
        saveFasting(next);
    };

    const shift = (delta) => setYm((cur) => {
        const m = cur.month + delta;
        if (m < 1) return { year: cur.year - 1, month: 12 };
        if (m > 12) return { year: cur.year + 1, month: 1 };
        return { year: cur.year, month: m };
    });

    /* grid cells: leading blanks so the 1st lands on its weekday (Sunday first) */
    const firstWeekday = new Date(ym.year, ym.month - 1, 1).getDay();
    const cells = [...Array(firstWeekday).fill(null), ...dateStrs];

    return (
        <div className="page fasting-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">صيام التطوع</h1>
                <p className="page-sub">الاثنين والخميس، الأيام البيض، عاشوراء، عرفة، والست من شوال</p>
            </div>

            <div className="card" style={{ marginBottom: 12 }}>
                {todaySugg.prohibited ? (
                    <div style={{ fontWeight: 700 }}>اليوم {todaySugg.reasons.join('، ')}</div>
                ) : todaySugg.fast ? (
                    <div>
                        <div style={{ fontWeight: 700 }}>اليوم يوم صيام مستحب: {todaySugg.reasons.join('، ')}</div>
                        <button
                            className={`btn btn-sm ${state.days[todayStr] ? 'btn-ghost' : 'btn-gold'}`}
                            style={{ marginTop: 8 }}
                            onClick={() => {
                                persist(markFastingDay(state, todayStr, !state.days[todayStr]));
                                toast(state.days[todayStr] ? 'أُلغي تسجيل اليوم' : 'سُجّل صيام اليوم — تقبّل الله');
                            }}
                        >
                            {state.days[todayStr] ? 'إلغاء تسجيل اليوم' : 'سجّل أني صمتُ اليوم'}
                        </button>
                    </div>
                ) : upcoming ? (
                    <div style={{ fontWeight: 700 }}>
                        أقرب يوم صيام مستحب: {upcoming.date.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })} — {upcoming.reasons.join('، ')}
                    </div>
                ) : null}
            </div>

            <div className="stat-grid rm-stats" style={{ marginBottom: 12 }}>
                <div className="stat"><div className="pt-stat-num">{summary.fastedTotal}</div><div className="pt-stat-label">يوم صمتَها</div></div>
                <div className="stat"><div className="pt-stat-num">{summary.fastedSuggested}</div><div className="pt-stat-label">من أيام السنة هذا الشهر</div></div>
                <div className="stat"><div className="pt-stat-num">{summary.suggested}</div><div className="pt-stat-label">أيام مستحبة هذا الشهر</div></div>
            </div>

            <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => shift(1)} aria-label="الشهر التالي"><ChevronRight size={16} /> التالي</button>
                <div style={{ fontWeight: 700, fontSize: 17 }}>{ym.month} / {ym.year}</div>
                <button className="btn btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="الشهر السابق">السابق <ChevronLeft size={16} /></button>
            </div>

            <div className="card" style={{ marginTop: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, textAlign: 'center', fontSize: 12 }}>
                    {WEEKDAYS_AR.map((w) => <div key={w} style={{ fontWeight: 700, opacity: 0.7, padding: 4 }}>{w.slice(0, 5)}</div>)}
                    {cells.map((ds, i) => {
                        if (!ds) return <div key={'x' + i} />;
                        const d = new Date(ds + 'T12:00:00');
                        const s = fastingSuggestion(d);
                        const fasted = state.days[ds] === 'fasted';
                        const isToday = ds === todayStr;
                        return (
                            <button
                                key={ds}
                                onClick={() => persist(markFastingDay(state, ds, !fasted))}
                                title={s.reasons.join('، ') || ''}
                                style={{
                                    borderRadius: 8,
                                    padding: '6px 2px',
                                    border: isToday ? '1.5px solid #c9a227' : '1px solid transparent',
                                    background: fasted ? 'rgba(201,162,39,0.85)' : s.fast ? 'rgba(201,162,39,0.15)' : 'transparent',
                                    color: fasted ? '#10251c' : 'inherit',
                                    fontWeight: s.fast || isToday ? 700 : 400,
                                    cursor: 'pointer',
                                    fontSize: 13,
                                }}
                            >
                                {d.getDate()}
                                {s.fast && !fasted ? <Moon size={8} style={{ display: 'block', margin: '0 auto', opacity: 0.8 }} /> : null}
                            </button>
                        );
                    })}
                </div>
                <p className="ph-hint" style={{ marginTop: 10 }}>اضغط أي يوم لتسجيل صيامه. الأيام المميزة بالذهبي أيام سنة مستحبة.</p>
            </div>
        </div>
    );
}
