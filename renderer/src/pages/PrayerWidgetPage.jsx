/* Desktop prayer mini widget view — Rukn 1.1.5.
 * Rendered shell-less at #/prayer-widget inside the small frameless widget
 * window (see electron/window/prayer-widget.mjs): next prayer + live
 * countdown + today's times, compactly. The × button closes the widget
 * itself (the main app keeps running in the tray).
 *
 * Rukn 1.1.17: the widget follows its settings (widgets.js): shape
 * (حبر / ورق / شفاف / زجاج سائل / يتبع الجهاز), background opacity and
 * whether the iqama time shows with each prayer. Settings are edited
 * from the prayer home screen (#/prayer-home). */

import React, { useEffect, useMemo, useState } from 'react';
import { Clock, X, Sun, SunDim, Sunset, Sunrise, Moon } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useNow, useSettings } from '../lib/hooks';
import { PRAYER_NAMES_AR, formatHMS, remainingSecUntil } from '../lib/prayer-time';
import {
    normalizeWidgetConfig, widgetSurfaceClass, widgetOpacity,
    normalizeIqamaMinutes, iqamaAtMs,
} from '../lib/widgets';
import { normalizeAppThemeMode } from '../lib/app-themes';

const ICONS = { Fajr: Sunrise, Sunrise: Sun, Dhuhr: Sun, Asr: SunDim, Maghrib: Sunset, Isha: Moon };
const ROWS = [
    { key: 'fajr', name: 'الفجر' },
    { key: 'sunrise', name: 'الشروق' },
    { key: 'dhuhr', name: 'الظهر' },
    { key: 'asr', name: 'العصر' },
    { key: 'maghrib', name: 'المغرب' },
    { key: 'isha', name: 'العشاء' },
];

/* Short clock time in the same style as the prayer service ("5:02 AM"). */
function fmtClock(ms) {
    if (!Number.isFinite(Number(ms))) return '--:--';
    try {
        return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(Number(ms)));
    } catch (_) {
        return '--:--';
    }
}

export default function PrayerWidgetPage() {
    const { settings } = useSettings();
    const [data, setData] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const now = useNow(1000);

    useEffect(() => {
        let alive = true;
        const fetchTimes = () => {
            bridge.prayer()
                .then((d) => { if (alive) { setData(d && d.error ? null : d); setLoaded(true); } })
                .catch(() => { if (alive) setLoaded(true); });
        };
        fetchTimes();
        const t = setInterval(fetchTimes, 60000);
        return () => { alive = false; clearInterval(t); };
    }, []);

    /* Widget settings (shape / opacity / iqama), from the shared source. */
    const widgetCfg = useMemo(
        () => normalizeWidgetConfig((settings?.widgets || {})['prayer-hero']),
        [settings?.widgets],
    );
    const appMode = normalizeAppThemeMode(settings?.app_theme_mode);
    const iqama = useMemo(() => normalizeIqamaMinutes(settings?.iqama_minutes), [settings?.iqama_minutes]);

    const nextAt = data && data.nextPrayerAt;
    const remaining = nextAt ? remainingSecUntil(nextAt, now) : null;
    const nextKey = String(data?.nextPrayer || 'fajr').toLowerCase();
    const nextName = PRAYER_NAMES_AR[nextKey] || PRAYER_NAMES_AR.fajr;
    const t = formatHMS(remaining || 0);
    const nextIqama = nextKey && iqama[nextKey] != null && data?.instants?.[nextKey] != null
        ? iqamaAtMs(data.instants[nextKey], iqama[nextKey]) : null;

    return (
        <div
            className={`prayer-widget ${widgetSurfaceClass(widgetCfg, appMode)}`}
            style={{ opacity: widgetOpacity(widgetCfg) }}
        >
            <div className="widget-drag">
                <span className="widget-brand">رُكن · الصلاة</span>
                <button className="widget-close" title="إغلاق المصغّر" onClick={() => bridge.widget.close().catch(() => {})}>
                    <X size={15} />
                </button>
            </div>
            {!loaded ? (
                <div className="widget-empty">جارٍ تحميل المواقيت…</div>
            ) : !data ? (
                <div className="widget-empty">
                    حدِّد موقعك أولاً من صفحة أوقات الصلاة
                    <button className="btn btn-gold btn-sm" style={{ marginTop: 10 }} onClick={() => bridge.widget.close().catch(() => {})}>حسناً</button>
                </div>
            ) : (
                <>
                    <div className="widget-hero">
                        <div className="widget-next-label">باقي على أذان {nextName}</div>
                        <div className="widget-countdown" dir="ltr">{t.h}:{t.m}:{t.s}</div>
                        <div className="widget-next-time">
                            {data[nextKey] || ''}
                            {widgetCfg.showIqama && nextIqama ? ` · الإقامة ${fmtClock(nextIqama)}` : ''}
                        </div>
                    </div>
                    <div className="widget-rows">
                        {ROWS.map((r) => {
                            const Icon = ICONS[r.key === 'fajr' ? 'Fajr' : r.key === 'sunrise' ? 'Sunrise' : r.key === 'dhuhr' ? 'Dhuhr' : r.key === 'asr' ? 'Asr' : r.key === 'maghrib' ? 'Maghrib' : 'Isha'] || Clock;
                            const isNext = r.key === nextKey;
                            const ms = data.instants && data.instants[r.key];
                            const iq = widgetCfg.showIqama && r.key !== 'sunrise' && ms != null && iqama[r.key] != null
                                ? iqamaAtMs(ms, iqama[r.key]) : null;
                            return (
                                <div key={r.key} className={`widget-row ${isNext ? 'next' : ''}`}>
                                    <span className="widget-row-name"><Icon size={13} /> {r.name}</span>
                                    <span className="widget-row-time">
                                        {data[r.key] || '--:--'}
                                        {iq ? <span className="widget-row-iqama"> · الإقامة {fmtClock(iq)}</span> : null}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
}
