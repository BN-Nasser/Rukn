/* Next-prayer countdown card — Rukn 1.1.5.
 * Shared by the Home hero and (in compact form) the desktop widget.
 * Ticks every second from the absolute `nextPrayerAt` instant returned by
 * the prayer service, so it never drifts from the Prayer tab.
 * When no location is set it becomes a gentle prompt to set one. */

import React, { useEffect, useState } from 'react';
import { Clock, MapPin } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useNow } from '../lib/hooks';
import { PRAYER_NAMES_AR, formatHMS, remainingSecUntil } from '../lib/prayer-time';
import { navigate } from '../lib/router';

export default function NextPrayerCard({ compact = false }) {
    const [data, setData] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const now = useNow(1000);

    useEffect(() => {
        let alive = true;
        bridge.prayer()
            .then((d) => { if (alive) { setData(d && d.error ? null : d); setLoaded(true); } })
            .catch(() => { if (alive) setLoaded(true); });
        return () => { alive = false; };
    }, []);

    /* refetch when the countdown reaches zero (next prayer rolled over) */
    const nextAt = data && data.nextPrayerAt;
    const remaining = nextAt ? remainingSecUntil(nextAt, now) : null;
    useEffect(() => {
        if (remaining === 0) {
            bridge.prayer().then((d) => setData(d && d.error ? null : d)).catch(() => {});
        }
    }, [remaining]);

    if (!loaded) {
        return (
            <div className={`next-prayer-card ${compact ? 'compact' : ''}`}>
                <div className="npc-icon"><Clock size={20} /></div>
                <div className="npc-body">
                    <div className="npc-label">الصلاة القادمة</div>
                    <div className="npc-time">جارٍ التحميل…</div>
                </div>
            </div>
        );
    }

    if (!data) {
        return (
            <button className={`next-prayer-card npc-empty ${compact ? 'compact' : ''}`} onClick={() => navigate('/prayer')}>
                <div className="npc-icon"><MapPin size={20} /></div>
                <div className="npc-body">
                    <div className="npc-label">أوقات الصلاة</div>
                    <div className="npc-time">حدِّد موقعك لعرض مواقيت الصلاة</div>
                </div>
                <span className="npc-cta">تحديد الموقع ←</span>
            </button>
        );
    }

    const key = String(data.nextPrayer || 'fajr').toLowerCase();
    const name = PRAYER_NAMES_AR[key] || PRAYER_NAMES_AR.fajr;
    const t = formatHMS(remaining || 0);
    const timeStr = data[key] || '';

    return (
        <button className={`next-prayer-card ${compact ? 'compact' : ''}`} onClick={() => navigate('/prayer')} title="عرض أوقات الصلاة">
            <div className="npc-icon"><Clock size={20} /></div>
            <div className="npc-body">
                <div className="npc-label">باقي على أذان {name}{timeStr ? ` · ${timeStr}` : ''}</div>
                <div className="npc-time" dir="ltr">{t.h}:{t.m}:{t.s}</div>
            </div>
            <span className="npc-cta">المواقيت ←</span>
        </button>
    );
}
