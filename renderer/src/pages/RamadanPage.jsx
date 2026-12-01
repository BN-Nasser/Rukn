/* Ramadan mode (وضع رمضان) — Rukn 1.1.17.
 * Suhoor/iftar countdown + monthly imsakia + fasting tracking.
 * The imsakia is computed in the renderer (prayer-times-calc.js, same
 * adhan package and method as the main service) so no new bridge
 * channel was needed. Imsak = Fajr − 10 minutes; iftar = Maghrib. */

import React, { useEffect, useMemo, useState } from 'react';
import { Moon, Sunrise, Sunset, Check, X, HeartHandshake } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useNow, useSettings, useToasts } from '../lib/hooks';
import { formatHMS } from '../lib/prayer-time';
import { hijriParts, hijriMonthName } from '../lib/hijri-calendar';
import {
    imsakMs, iftarMs, ramadanInfo, nextRamadan, ramadanDays,
    markFast, fastingStats, loadRamadan, saveRamadan, todayStr, FAST_STATUS_KEYS,
} from '../lib/ramadan';
import { dayTimes } from '../lib/prayer-times-calc';
import { addMissedFast, loadQada, saveQada } from '../lib/qada';
import { navigate } from '../lib/router';

const QADA_SYNC_KEY = 'rukn-ramadan-qada-synced-v1';

function fmtClock(ms) {
    if (!Number.isFinite(Number(ms))) return '--:--';
    try {
        return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(Number(ms)));
    } catch (_) {
        return '--:--';
    }
}

function loadQadaSync() {
    try {
        const raw = localStorage.getItem(QADA_SYNC_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (_) {
        return {};
    }
}

export default function RamadanPage() {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const now = useNow(1000);
    const [prayer, setPrayer] = useState(null);
    const [state, setState] = useState(() => loadRamadan());
    const [synced, setSynced] = useState(() => loadQadaSync());

    useEffect(() => {
        bridge.prayer().then((d) => { setPrayer(d && d.error ? null : d); }).catch(() => {});
        const t = setInterval(() => {
            bridge.prayer().then((d) => { setPrayer(d && d.error ? null : d); }).catch(() => {});
        }, 60000);
        return () => clearInterval(t);
    }, []);

    const info = useMemo(() => ramadanInfo(new Date()), []);
    const next = useMemo(() => nextRamadan(new Date()), []);
    const year = info.inRamadan ? info.hijriYear : next.hijriYear;
    const days = useMemo(() => (year ? ramadanDays(year) : []), [year]);
    const stats = useMemo(() => (year ? fastingStats(state, year) : null), [state, year]);

    const lat = Number(settings?.prayer_lat);
    const lon = Number(settings?.prayer_lon);
    const hasLoc = Number.isFinite(lat) && Number.isFinite(lon);
    const method = settings?.Calculation || 'UmmAlQura';

    /* Imsakia: imsak/fajr/maghrib for every Ramadan day (renderer calc). */
    const imsakia = useMemo(() => {
        if (!hasLoc || !days.length) return [];
        return days.map((d) => {
            const t = dayTimes({ lat, lon, method, date: d.dateStr });
            return { ...d, imsak: t ? imsakMs(t.fajr) : null, fajr: t ? t.fajr : null, maghrib: t ? t.maghrib : null };
        });
    }, [hasLoc, days, lat, lon, method]);

    const persist = (nextState) => {
        setState(nextState);
        saveRamadan(nextState);
    };

    const cycleFast = (dateStr) => {
        const logged = ((state.years[String(year)] || {}).days || {})[dateStr] || null;
        const idx = FAST_STATUS_KEYS.indexOf(logged);
        const nextStatus = idx < 0 ? 'fasted' : idx === 0 ? 'missed' : idx === 1 ? 'exempt' : null;
        persist(markFast(state, year, dateStr, nextStatus));
    };

    const syncMissedToQada = () => {
        if (!stats || !stats.missed) { toast('لا أيام فائتة لإضافتها', 'info'); return; }
        const already = Number((synced && synced[String(year)]) || 0);
        const toAdd = stats.missed - already;
        if (toAdd <= 0) { toast('أيام الصيام الفائتة مضافة إلى القضاء بالفعل', 'info'); return; }
        try {
            const r = addMissedFast(loadQada(), toAdd);
            if (r.applied > 0) {
                saveQada(r.state);
                const nextSynced = { ...synced, [String(year)]: stats.missed };
                localStorage.setItem(QADA_SYNC_KEY, JSON.stringify(nextSynced));
                setSynced(nextSynced);
                toast(`أُضيف ${r.applied} ${r.applied === 1 ? 'يوم' : 'أيام'} إلى القضاء`);
            }
        } catch (_) {
            toast('تعذّرت الإضافة إلى القضاء', 'err');
        }
    };

    /* Countdowns for today (only meaningful inside Ramadan). */
    const instants = prayer?.instants || {};
    const imsakToday = imsakMs(instants.fajr);
    const iftarToday = iftarMs(instants.maghrib);
    const fastingNow = info.inRamadan && imsakToday != null && iftarToday != null && now >= imsakToday && now < iftarToday;
    const countdownTarget = fastingNow ? iftarToday : (info.inRamadan && now < imsakToday ? imsakToday : null);
    const countdownLabel = fastingNow ? 'المتبقي على الإفطار' : 'المتبقي على الإمساك';
    const countdown = countdownTarget ? formatHMS(Math.max(0, Math.floor((countdownTarget - now) / 1000))) : null;

    const todayStrNow = todayStr();
    const todayStatus = ((state.years[String(year)] || {}).days || {})[todayStrNow] || null;

    return (
        <div className="rm-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">رمضان</h1>
                <p className="page-sub">
                    {info.inRamadan
                        ? `رمضان ${info.hijriYear} هـ — اليوم ${info.hijriDay} من الشهر الكريم`
                        : next.hijriYear
                            ? `رمضان ${next.hijriYear} هـ يبدأ بعد ${next.daysLeft} يوماً إن شاء الله`
                            : 'وضع رمضان'}
                </p>
            </div>

            {!info.inRamadan ? (
                <div className="card rm-countdown">
                    <Moon size={26} />
                    <div className="rm-count-num">{next.daysLeft}</div>
                    <div className="rm-count-label">يوماً على رمضان {next.hijriYear} هـ</div>
                    {next.startGregorian ? <div className="ph-hint">يبدأ بإذن الله {next.startGregorian.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })}</div> : null}
                    <p className="ph-hint">ستظهر هنا الإمساكية وعدّاد السحور والإفطار وتتبع الصيام عند دخول الشهر.</p>
                </div>
            ) : (
                <>
                    <div className="card rm-hero">
                        <div className="rm-hero-row">
                            <span><Sunrise size={18} /> الإمساك {fmtClock(imsakToday)}</span>
                            <span><Sunset size={18} /> الإفطار {fmtClock(iftarToday)}</span>
                        </div>
                        {countdown ? (
                            <div className="rm-countdown-live">
                                <div className="ph-next-label">{countdownLabel}</div>
                                <div className="ph-countdown" dir="ltr">{countdown.h}:{countdown.m}:{countdown.s}</div>
                            </div>
                        ) : (
                            <p className="ph-hint">انتهى يوم الصيام — تقبّل الله.</p>
                        )}
                        <div className="rm-today-status">
                            <span>صيام اليوم:</span>
                            {['fasted', 'missed', 'exempt'].map((k) => (
                                <button
                                    key={k}
                                    className={`btn btn-sm ${todayStatus === k ? 'btn-gold' : 'btn-ghost'}`}
                                    onClick={() => persist(markFast(state, year, todayStrNow, todayStatus === k ? null : k))}
                                >
                                    {k === 'fasted' ? 'صمتُه' : k === 'missed' ? 'أفطرتُه' : 'معذور'}
                                </button>
                            ))}
                        </div>
                    </div>

                    {stats ? (
                        <div className="stat-grid rm-stats">
                            <div className="stat"><div className="pt-stat-num">{stats.fasted}</div><div className="pt-stat-label">أيام صمتَها</div></div>
                            <div className="stat"><div className="pt-stat-num">{stats.missed}</div><div className="pt-stat-label">أيام فائتة</div></div>
                            <div className="stat"><div className="pt-stat-num">{stats.exempt}</div><div className="pt-stat-label">أيام معذورة</div></div>
                            <div className="stat"><div className="pt-stat-num">{stats.percent}٪</div><div className="pt-stat-label">نسبة الصيام</div></div>
                        </div>
                    ) : null}
                </>
            )}

            <div className="card rm-imsakia">
                <div className="ph-list-title">إمساكية رمضان {year} هـ</div>
                {!hasLoc ? (
                    <p className="ph-hint">
                        حدّد موقعك من صفحة أوقات الصلاة لتعرض الإمساكية.
                        <button className="btn btn-gold btn-sm" onClick={() => navigate('/prayer')}>فتح أوقات الصلاة</button>
                    </p>
                ) : !imsakia.length ? (
                    <p className="ph-hint">جارٍ حساب الإمساكية…</p>
                ) : (
                    <div className="rm-table">
                        <div className="rm-tr rm-head">
                            <span>اليوم</span><span>التاريخ</span><span>الإمساك</span><span>الفجر</span><span>المغرب</span><span>صيامي</span>
                        </div>
                        {imsakia.map((d) => {
                            const st = ((state.years[String(year)] || {}).days || {})[d.dateStr] || null;
                            const isToday = d.dateStr === todayStrNow;
                            return (
                                <div key={d.dateStr} className={`rm-tr ${isToday ? 'today' : ''}`}>
                                    <span>{d.hijriDay} {hijriMonthName(9)}</span>
                                    <span>{new Date(d.dateStr + 'T12:00:00Z').toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })}</span>
                                    <span dir="ltr">{fmtClock(d.imsak)}</span>
                                    <span dir="ltr">{fmtClock(d.fajr)}</span>
                                    <span dir="ltr">{fmtClock(d.maghrib)}</span>
                                    <span>
                                        <button
                                            className={`btn btn-sm ${st === 'fasted' ? 'btn-gold' : st === 'missed' ? 'btn-warn' : st === 'exempt' ? 'btn-ghost' : 'btn-ghost'}`}
                                            onClick={() => cycleFast(d.dateStr)}
                                            title="اضغط لتبديل حالة الصيام"
                                        >
                                            {st === 'fasted' ? <Check size={13} /> : st === 'missed' ? <X size={13} /> : st === 'exempt' ? <HeartHandshake size={13} /> : '—'}
                                            {st === 'fasted' ? ' صمتُه' : st === 'missed' ? ' أفطرتُه' : st === 'exempt' ? ' معذور' : ' سجّل'}
                                        </button>
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {stats && stats.missed > 0 ? (
                <div className="card rm-qada">
                    <p>لديك {stats.missed} {stats.missed === 1 ? 'يوم صيام فائت' : 'أيام صيام فائتة'} في رمضان {year} هـ.</p>
                    <button className="btn btn-gold btn-sm" onClick={syncMissedToQada}>أضفها إلى القضاء</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/qada')}>فتح صفحة القضاء</button>
                </div>
            ) : null}
        </div>
    );
}
