/* Prayer analytics inside the existing الصلاة section: log each
 * prayer as on-time / late / qada, excuse days pause the streak,
 * weekly + monthly views. Stored in settings.prayer_log (same log
 * the widgets use; legacy `true` still reads as prayed) and
 * settings.prayer_excuse_days. Fully local. */
import React, { useMemo, useState } from 'react';
import { Flame, BarChart3 } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import { dayKey } from '../lib/voluntary-fasting';
import {
    PRAYER_KEYS, PRAYER_LABELS, PRAYER_STATES,
    prayerStateOf, setPrayerState, prayerAnalytics,
} from '../lib/remaining-features';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

export default function PrayerAnalytics() {
    const { settings, setSetting } = useSettings();
    const [range, setRange] = useState(7);
    const today = dayKey();
    const log = settings?.prayer_log || {};
    const excuse = settings?.prayer_excuse_days || {};
    const stats = useMemo(
        () => prayerAnalytics(log, excuse, { days: range, today }),
        [log, excuse, range, today],
    );
    const monthStats = useMemo(
        () => prayerAnalytics(log, excuse, { days: 30, today }),
        [log, excuse, today],
    );

    const setState = (prayer, state) => {
        const current = prayerStateOf(log, today, prayer);
        setSetting('prayer_log', setPrayerState(log, today, prayer, current === state ? null : state));
    };
    const toggleExcuse = () => {
        const next = { ...excuse };
        if (next[today]) delete next[today];
        else next[today] = true;
        setSetting('prayer_excuse_days', next);
    };

    return (
        <section className="card prayer-analytics" aria-label="تحليلات الصلاة">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div className="row" style={{ gap: 10 }}>
                    <span className="stage5-card-icon"><BarChart3 size={20} /></span>
                    <div>
                        <div style={{ fontWeight: 900 }}>تحليلات الصلاة — سجّل صلوات اليوم</div>
                        <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                            في وقتها، متأخرة، أو قضاء — والسلسلة لا تنكسر بأيام العذر
                        </div>
                    </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                    <span className="badge ok"><Flame size={13} /> سلسلة {fmt(monthStats.streak)} يوم</span>
                    <button type="button" className="btn btn-ghost btn-sm" aria-pressed={Boolean(excuse[today])}
                        onClick={toggleExcuse}>
                        {excuse[today] ? 'إلغاء عذر اليوم' : 'اليوم عذر'}
                    </button>
                </div>
            </div>

            <div className="prayer-log-grid">
                {PRAYER_KEYS.map((p) => {
                    const current = prayerStateOf(log, today, p);
                    return (
                        <div key={p} className="prayer-log-cell">
                            <b>{PRAYER_LABELS[p]}</b>
                            <div className="prayer-log-states">
                                {PRAYER_STATES.map((s) => (
                                    <button key={s.id} type="button" aria-pressed={current === s.id}
                                        className={current === s.id ? `on-${s.id}` : ''}
                                        onClick={() => setState(p, s.id)}>
                                        {s.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                <b>{range === 7 ? 'آخر أسبوع' : 'آخر شهر'}</b>
                <span className="seg">
                    <button type="button" className={range === 7 ? 'on' : ''} onClick={() => setRange(7)}>أسبوعي</button>
                    <button type="button" className={range === 30 ? 'on' : ''} onClick={() => setRange(30)}>شهري</button>
                </span>
            </div>
            <div className="prayer-analytics-stats">
                <div><b>{fmt(stats.onTimeRate)}٪</b><span>في وقتها من المسجل</span></div>
                <div><b>{fmt(stats.counts.ontime)}</b><span>في وقتها</span></div>
                <div><b>{fmt(stats.counts.late + stats.counts.qada)}</b><span>متأخرة وقضاء</span></div>
                <div><b>{fmt(stats.counts.missed)}</b><span>غير مسجلة (أيام فاتت)</span></div>
            </div>
            <div className="prayer-series" aria-label="رسم أيام الفترة">
                {stats.series.map((d) => (
                    <i key={d.key}
                        className={d.excuse ? 'excuse' : d.done === 0 ? 'empty' : ''}
                        style={{ height: `${Math.max(8, (d.done / 5) * 100)}%` }}
                        title={`${d.key}${d.excuse ? ' — عذر' : ` — ${fmt(d.done)} من ٥`}`} />
                ))}
            </div>
            <p className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                الأعمدة الذهبية: صلوات مسجلة كل يوم · الرمادية: يوم عذر لا يكسر السلسلة ولا يدخل في النسب.
            </p>
        </section>
    );
}
