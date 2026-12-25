/* Voluntary fasting tracker (Stage 5 §5.6) — inside the الصلاة hub.
 * A tap logs today; the month view shows what was logged. Stored in
 * settings.fasting_log (widgets + backup see it). Future days cannot
 * be logged; nothing is ever assumed fasted. */

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, MoonStar, Check, Sunrise, Sunset, ListChecks } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import PremiumHeader from '../components/PremiumHeader';
import {
    dayKey, toggleFastDay, fastingMonth, fastingStats, suggestedDays,
} from '../lib/voluntary-fasting';
import { MONTH_NAMES, arNum } from '../lib/imsakiya';
import * as bridge from '../lib/bridge';
import { useNow } from '../lib/hooks';
import {
    fastingQadaStats, RAMADAN_ITEMS, toggleRamadanItem,
    ramadanDayProgress, suhoorIftarCountdown,
} from '../lib/remaining-features';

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
    const nowMs = useNow(1000);
    const [prayerData, setPrayerData] = useState(null);
    useEffect(() => {
        bridge.prayer().then((d) => setPrayerData(d && !d.error ? d : null)).catch(() => setPrayerData(null));
    }, []);
    const qada = fastingQadaStats(settings?.fasting_qada || {});
    const setQada = (patch) => setSetting('fasting_qada', { owed: qada.owed, done: qada.done, ...patch });
    const ramadan = settings?.ramadan_checklist || {};
    const ramadanProgress = ramadanDayProgress(ramadan, todayK);
    const countdown = prayerData?.instants
        ? suhoorIftarCountdown({ fajrMs: prayerData.instants.fajr, maghribMs: prayerData.instants.maghrib, nowMs })
        : null;
    const fmtCountdown = (sec) => [sec / 3600, (sec % 3600) / 60, sec % 60]
        .map((v) => String(Math.floor(v)).padStart(2, '0')).join(':');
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

            <div className="fasting-extras">
                <section className="card" aria-label="قضاء الصيام">
                    <h3>قضاء الصيام</h3>
                    <p className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>
                        أيام عليك قضاؤها — سجّلها وتابع تقدمك. باقي {arNum(qada.remaining)} من {arNum(qada.owed)} يوم ({arNum(qada.percent)}٪)
                    </p>
                    <div className="progress-line"><i style={{ width: `${qada.percent}%` }} /></div>
                    <div className="qada-fasting-row">
                        <label>عليّ قضاء
                            <input type="number" min="0" value={qada.owed}
                                onChange={(e) => setQada({ owed: Number(e.target.value) })} /> يوم
                        </label>
                    </div>
                    <div className="qada-fasting-row">
                        <button type="button" className="btn btn-gold btn-sm" disabled={qada.remaining === 0}
                            onClick={() => setQada({ done: qada.done + 1 })}>
                            <Check size={14} /> قضيت يومًا ({arNum(qada.done)})
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={qada.done === 0}
                            onClick={() => setQada({ done: qada.done - 1 })}>تراجع</button>
                    </div>
                </section>

                <section className="card" aria-label="قائمة رمضان اليومية">
                    <h3><ListChecks size={17} /> قائمة رمضان اليومية</h3>
                    <p className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>
                        أنجزت {arNum(ramadanProgress.done)} من {arNum(ramadanProgress.total)} اليوم ({arNum(ramadanProgress.percent)}٪)
                    </p>
                    <div className="ramadan-checklist">
                        {RAMADAN_ITEMS.map((item) => {
                            const done = Boolean(ramadan[todayK]?.[item.id]);
                            return (
                                <button key={item.id} type="button" aria-pressed={done}
                                    className={done ? 'done' : ''}
                                    onClick={() => setSetting('ramadan_checklist', toggleRamadanItem(ramadan, todayK, item.id))}>
                                    {done ? <Check size={16} /> : <MoonStar size={16} />} {item.label}
                                </button>
                            );
                        })}
                    </div>
                </section>

                <section className="card" aria-label="عدّاد السحور والإفطار">
                    <h3>{countdown?.phase === 'suhoor'
                        ? <><Sunrise size={17} /> باقي على نهاية السحور (الفجر)</>
                        : countdown?.phase === 'iftar'
                            ? <><Sunset size={17} /> باقي على الإفطار (المغرب)</>
                            : <><MoonStar size={17} /> السحور والإفطار</>}</h3>
                    {countdown && countdown.phase !== 'done' ? (
                        <>
                            <div className="suhoor-iftar-digits">{fmtCountdown(countdown.remainingSec)}</div>
                            <p className="text-muted" style={{ fontSize: 12.5, fontWeight: 700, textAlign: 'center' }}>
                                {countdown.phase === 'suhoor'
                                    ? `الفجر ${prayerData.fajr || ''} — تسحّروا فإن في السحور بركة`
                                    : `المغرب ${prayerData.maghrib || ''} — تقبّل الله صيامكم`}
                            </p>
                        </>
                    ) : (
                        <p className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>
                            {prayerData
                                ? 'انتهى إفطار اليوم — العدّاد يرجع مع سحور الليلة.'
                                : 'حدّد موقعك من صفحة الصلاة عشان العدّاد يتحسب من مواقيتك محليًا.'}
                        </p>
                    )}
                </section>
            </div>
        </div>
    );
}
