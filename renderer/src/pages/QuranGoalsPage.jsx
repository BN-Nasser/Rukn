/* Quran reading goals & stats (Stage 5 §5.11) — inside the الختمة
 * hub. Daily page goal (off by default), 120-day log, stats today /
 * streak / 7d / 30d / distinct pages. Pages count after ~8s dwell in
 * the reader (hook in QuranPage), stored in rukn-goals-v1. */

import React, { useMemo, useState } from 'react';
import { Target, Flame, BookOpenCheck, CalendarRange, Layers } from 'lucide-react';
import PremiumHeader from '../components/PremiumHeader';
import { loadGoals, saveGoals, goalsStats, goalsSeries } from '../lib/quran-goals';
import { arNum } from '../lib/imsakiya';

const GOAL_CHOICES = [0, 1, 2, 3, 5, 10, 20];

export default function QuranGoalsPage() {
    const [state, setState] = useState(() => loadGoals());
    const stats = useMemo(() => goalsStats(state), [state]);
    const series = useMemo(() => goalsSeries(state, 14), [state]);
    const maxBar = Math.max(1, ...series.map((d) => d.count), stats.goalPages);

    const setGoal = (goalPages) => setState(saveGoals({ ...state, goalPages }));

    return (
        <div className="page">
            <PremiumHeader title="أهداف القراءة" subtitle="هدف يومي بالصفحات وإحصاءات قراءتك — تُحسب الصفحة بعد بقائك عليها نحو ٨ ثوانٍ في المصحف" />

            <div className="card stage5-toolbar">
                <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Target size={20} color="var(--accent)" />
                    <div>
                        <div style={{ fontWeight: 900 }}>الهدف اليومي</div>
                        <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                            {stats.goalOn ? `${arNum(stats.goalPages)} صفحة كل يوم` : 'مُعطَّل — اختر عدد الصفحات لتفعيله'}
                        </div>
                    </div>
                </div>
                <span className="seg" role="group" aria-label="الهدف اليومي بالصفحات">
                    {GOAL_CHOICES.map((g) => (
                        <button key={g} className={stats.goalPages === g ? 'on' : ''} aria-pressed={stats.goalPages === g}
                            onClick={() => setGoal(g)}>
                            {g === 0 ? 'إيقاف' : arNum(g)}
                        </button>
                    ))}
                </span>
            </div>

            <div className="stage5-stats">
                <div className="card stage5-stat">
                    <BookOpenCheck size={20} color="var(--accent)" />
                    <b>{arNum(stats.today)}{stats.goalOn ? ` / ${arNum(stats.goalPages)}` : ''}</b>
                    <span>صفحات اليوم{stats.todayPct != null ? ` · ${arNum(stats.todayPct)}٪` : ''}</span>
                </div>
                <div className="card stage5-stat">
                    <Flame size={20} color="var(--gold)" />
                    <b>{arNum(stats.streak)}</b><span>أيام متتالية{stats.goalOn ? ' على الهدف' : ''}</span>
                </div>
                <div className="card stage5-stat">
                    <CalendarRange size={20} color="var(--accent)" />
                    <b>{arNum(stats.last7)}</b><span>صفحات آخر ٧ أيام</span>
                </div>
                <div className="card stage5-stat">
                    <CalendarRange size={20} color="var(--accent)" />
                    <b>{arNum(stats.last30)}</b><span>صفحات آخر ٣٠ يوماً</span>
                </div>
                <div className="card stage5-stat">
                    <Layers size={20} color="var(--gold)" />
                    <b>{arNum(stats.distinct)}</b><span>صفحة مختلفة قرأتها</span>
                </div>
            </div>

            <div className="card goals-chart-card">
                <div style={{ fontWeight: 900, marginBottom: 4 }}>آخر ١٤ يوماً</div>
                <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 14 }}>
                    يُحتفظ بسجل آخر ١٢٠ يوماً على جهازك فقط، منفصلاً عن خطة الختمة.
                </div>
                <div className="goals-chart" role="img" aria-label={`قرأت اليوم ${stats.today} صفحة`}>
                    {series.map((d) => (
                        <div key={d.key} className="goals-bar-wrap" title={`${d.key}: ${arNum(d.count)} صفحة`}>
                            <span className="goals-bar-count">{d.count ? arNum(d.count) : ''}</span>
                            <div className={`goals-bar ${d.goal && d.count >= d.goal ? 'met' : ''}`}
                                style={{ height: `${Math.max(4, (d.count / maxBar) * 110)}px` }} />
                            <span className="goals-bar-day">{arNum(Number(d.key.slice(8)))}</span>
                        </div>
                    ))}
                </div>
                {stats.daysLogged === 0 ? (
                    <p className="text-muted stage5-note">لا قراءة مسجلة بعد — افتح المصحف واقرأ صفحة على مهل وستظهر هنا.</p>
                ) : null}
            </div>
        </div>
    );
}
