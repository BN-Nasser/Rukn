import React, { useEffect, useState } from 'react';
import { Target, Flame, BookOpenCheck } from 'lucide-react';
import { GOAL_CHOICES, loadLog, saveLog, setGoal, computeStats, TOTAL_PAGES } from '../lib/quran-goals.js';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

export default function QuranGoalsPage() {
    const [log, setLog] = useState(() => loadLog());
    useEffect(() => {
        const on = () => setLog(loadLog());
        window.addEventListener('rukn-goals-changed', on);
        return () => window.removeEventListener('rukn-goals-changed', on);
    }, []);
    const s = computeStats(log);
    const pick = (n) => { const next = setGoal(log, n); saveLog(next); setLog(next); };
    const max = Math.max(1, s.goal, ...s.last7.map((d) => d.pages));
    return (
        <div className="page fade-in">
            <h1 className="page-title"><Target size={22} /> أهداف القراءة</h1>
            <p className="text-muted">صفحة تُحتسب مقروءة بعد بقائها مفتوحة لبضع ثوانٍ في المصحف. كل شيء محفوظ على جهازك فقط.</p>
            <div className="card" style={{ padding: 16, marginTop: 12 }}>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>هدفي اليومي</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" className={'chip' + (s.goal === 0 ? ' active' : '')} aria-pressed={s.goal === 0} onClick={() => pick(0)}>بدون هدف</button>
                    {GOAL_CHOICES.map((n) => (
                        <button key={n} type="button" className={'chip' + (s.goal === n ? ' active' : '')} aria-pressed={s.goal === n} onClick={() => pick(n)}>{fmt(n)} {n === 1 ? 'صفحة' : n === 2 ? 'صفحتان' : 'صفحات'}</button>
                    ))}
                </div>
            </div>
            <div className="card" style={{ padding: 16, marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><BookOpenCheck size={18} /> <b>اليوم</b></div>
                <div style={{ fontSize: 28, margin: '6px 0' }}>{fmt(s.today)}{s.goal ? ` / ${fmt(s.goal)}` : ''} <span className="text-muted" style={{ fontSize: 14 }}>صفحة</span></div>
                {s.goal > 0 && (
                    <div style={{ height: 8, borderRadius: 4, background: 'var(--accent-soft)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, Math.round((s.today / s.goal) * 100))}%`, height: '100%', background: 'var(--accent)' }} />
                    </div>
                )}
                {s.goal > 0 && <div className="text-muted" style={{ marginTop: 6 }}>{s.goalDone ? 'أتممت هدف اليوم، بارك الله فيك' : `بقي ${fmt(s.remainingToday)} من هدف اليوم`}</div>}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginTop: 12 }}>
                <div className="card" style={{ padding: 14 }}><Flame size={16} /> <b>{fmt(s.streak)}</b> يوم متتالٍ</div>
                <div className="card" style={{ padding: 14 }}><b>{fmt(s.week)}</b> صفحة هذا الأسبوع</div>
                <div className="card" style={{ padding: 14 }}><b>{fmt(s.month)}</b> صفحة في 30 يومًا</div>
                <div className="card" style={{ padding: 14 }}><b>{fmt(s.distinctPages)}</b> من {fmt(TOTAL_PAGES)} صفحة قرأتها</div>
            </div>
            <div className="card" style={{ padding: 16, marginTop: 12 }}>
                <div style={{ fontWeight: 700, marginBottom: 10 }}>آخر 7 أيام</div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 90 }} role="img" aria-label="الصفحات المقروءة في آخر سبعة أيام">
                    {s.last7.map((d) => (
                        <div key={d.date} style={{ flex: 1, textAlign: 'center' }}>
                            <div style={{ height: Math.max(3, Math.round((d.pages / max) * 70)), background: 'var(--accent)', borderRadius: 4, opacity: d.pages ? 1 : 0.25 }} />
                            <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>{fmt(d.pages)}</div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
