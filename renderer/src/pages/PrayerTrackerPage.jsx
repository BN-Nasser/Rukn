/* Prayer tracking + streaks (تتبّع الصلوات) — Rukn 1.1.17.
 * Record the five daily prayers, day streaks, weekly/monthly stats.
 * Tap a prayer to cycle: not marked → prayed → prayed late → missed.
 * Builds on the existing prayer times + adhan (those tell WHEN). */

import React, { useMemo, useState } from 'react';
import { Flame, Check, Clock, X, CalendarDays, TrendingUp, Award } from 'lucide-react';
import {
    loadTracker, saveTracker, markPrayer, markDayDone, daySummary,
    currentStreak, bestStreak, weekStats, monthStats, totalPrayed, totalMissed,
    PRAYERS, PRAYER_LABELS, todayStr,
} from '../lib/prayer-tracker';

const STATUS_CYCLE = [null, 'done', 'late', 'missed'];
const STATUS_META = {
    done: { label: 'صليتها', icon: Check, cls: 'done' },
    late: { label: 'متأخرة', icon: Clock, cls: 'late' },
    missed: { label: 'فاتتني', icon: X, cls: 'missed' },
};

function shiftDay(dateStr, delta) {
    const t = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(t.getTime())) return dateStr;
    t.setDate(t.getDate() + delta);
    return todayStr(t);
}

function dayLabel(dateStr, today) {
    const d = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    const weekday = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][d.getDay()];
    const label = `${weekday} ${d.getDate()}/${d.getMonth() + 1}`;
    if (dateStr === today) return `اليوم — ${label}`;
    if (dateStr === shiftDay(today, -1)) return `أمس — ${label}`;
    return label;
}

export default function PrayerTrackerPage() {
    const [state, setState] = useState(() => loadTracker());
    const today = todayStr();

    const persist = (next) => {
        setState(next);
        saveTracker(next);
    };

    const cycle = (dateStr, prayer) => {
        const cur = (state.days[dateStr] || {})[prayer] || null;
        const idx = STATUS_CYCLE.indexOf(cur);
        const nextStatus = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
        persist(markPrayer(state, dateStr, prayer, nextStatus));
    };

    const stats = useMemo(() => ({
        streak: currentStreak(state, today),
        best: bestStreak(state),
        week: weekStats(state, today),
        month: monthStats(state, today),
        total: totalPrayed(state),
        missed: totalMissed(state),
    }), [state, today]);

    const lastDays = useMemo(() => {
        const out = [];
        for (let i = 0; i < 14; i++) out.push(shiftDay(today, -i));
        return out;
    }, [today]);

    const todayDay = state.days[today] || {};
    const todaySummary = daySummary(todayDay);

    return (
        <div className="pt-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">تتبّع الصلوات</h1>
                <p className="page-sub">سجّل صلواتك كل يوم، وحافظ على سلسلة أيامك — اضغط الصلاة لتبديل حالتها</p>
            </div>

            <div className="stat-grid pt-stats">
                <div className="stat">
                    <Flame size={20} className="pt-flame" />
                    <div className="pt-stat-num">{stats.streak}</div>
                    <div className="pt-stat-label">يوماً متتالياً</div>
                </div>
                <div className="stat">
                    <Award size={20} />
                    <div className="pt-stat-num">{stats.best}</div>
                    <div className="pt-stat-label">أفضل سلسلة</div>
                </div>
                <div className="stat">
                    <TrendingUp size={20} />
                    <div className="pt-stat-num">{stats.week.percent}٪</div>
                    <div className="pt-stat-label">هذا الأسبوع ({stats.week.prayed}/{stats.week.total})</div>
                </div>
                <div className="stat">
                    <CalendarDays size={20} />
                    <div className="pt-stat-num">{stats.month.percent}٪</div>
                    <div className="pt-stat-label">هذا الشهر ({stats.month.prayed}/{stats.month.total})</div>
                </div>
            </div>

            <div className="card pt-today">
                <div className="ph-list-title">صلاة اليوم {todaySummary.complete ? <span className="chip">يوم كامل</span> : null}</div>
                <div className="pt-today-row">
                    {PRAYERS.map((p) => {
                        const v = todayDay[p] || null;
                        const meta = v ? STATUS_META[v] : null;
                        const Icon = meta ? meta.icon : null;
                        return (
                            <button
                                key={p}
                                className={`pt-prayer-btn ${v ? `st-${meta.cls}` : 'st-none'}`}
                                onClick={() => cycle(today, p)}
                                title="اضغط لتبديل الحالة"
                            >
                                <span className="pt-prayer-name">{PRAYER_LABELS[p]}</span>
                                {Icon ? <Icon size={18} /> : <span className="pt-prayer-empty">—</span>}
                                <span className="pt-prayer-status">{meta ? meta.label : 'لم تُسجَّل'}</span>
                            </button>
                        );
                    })}
                </div>
                <button className="btn btn-gold btn-sm" onClick={() => persist(markDayDone(state, today))}>
                    <Check size={14} /> سجّلت كل صلوات اليوم
                </button>
            </div>

            <div className="card pt-history">
                <div className="ph-list-title">آخر 14 يوماً</div>
                {lastDays.map((d) => {
                    const s = daySummary(state.days[d]);
                    return (
                        <div key={d} className="pt-day">
                            <span className="pt-day-label">{dayLabel(d, today)}</span>
                            <span className="pt-day-dots">
                                {PRAYERS.map((p) => {
                                    const v = (state.days[d] || {})[p] || null;
                                    return (
                                        <button
                                            key={p}
                                            className={`pt-dot ${v ? `st-${v}` : 'st-none'}`}
                                            title={`${PRAYER_LABELS[p]}: ${v ? STATUS_META[v].label : 'لم تُسجَّل'}`}
                                            onClick={() => cycle(d, p)}
                                        >
                                            {v === 'done' ? <Check size={11} /> : v === 'late' ? <Clock size={11} /> : v === 'missed' ? <X size={11} /> : null}
                                        </button>
                                    );
                                })}
                            </span>
                            <span className="pt-day-count">{s.prayed}/5{s.complete ? ' — كامل' : ''}</span>
                        </div>
                    );
                })}
            </div>

            <p className="ph-hint pt-foot">مجموع ما صليته على السجل: {stats.total} صلاة · وما فاتك: {stats.missed} — الفائت يُقضى من صفحة «القضاء».</p>
        </div>
    );
}
