/* Prayer home screen (الرئيسية — الصلاة) — Rukn 1.1.17.
 * The premium prayer home from MOHAMED's reference picture (another app
 * also called «رُكن» — we take its DESIGN/FEATURES, not its branding;
 * our Rukn keeps its gold identity):
 * next prayer + LIVE countdown + iqama time, a day-arc showing prayer
 * positions, the full prayer list with iqama times + post-prayer
 * sunnah notes, Hijri + Gregorian date, an آية اليوم card (the ONE
 * shared daily-ayah source — lib/daily.js getDailyAyah over the
 * repo's quran.json; widgets.js ayahOfDay only adapts its shape, so
 * the home screen, the Adhkar daily section and the widgets all show
 * the same ayah), and quick
 * links: أذكار الصباح (with completion state), متابعة التلاوة (page),
 * اتجاه القبلة (degrees), الملاحظات. The reference's bottom nav
 * (المصحف، التقويم، الرئيسية، الأذكار، الإعدادات) is rendered as an
 * in-page quick-nav row — Rukn's own navigation is the sidebar, which
 * collapses to icons on mobile.
 * Also on this page: iqama-time editing, the three app theme modes
 * (نهاري/ليلي/زجاج سائل — app-themes.js) and the desktop-widget
 * settings (shape / opacity / iqama — widgets.js). */

import React, { useEffect, useMemo, useState } from 'react';
import {
    Sunrise, Sun, SunDim, Sunset, Moon, Clock, BookOpen, Compass, StickyNote,
    Hand, CalendarDays, Settings, Home, Copy, Check, Play, ChevronLeft,
    Flame, Navigation, MoonStar, Palette, Eye, EyeOff, Share2,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import DailyShareCard from '../components/DailyShareCard';
import { useNow, useSettings, useToasts } from '../lib/hooks';
import { PRAYER_NAMES_AR, formatHMS } from '../lib/prayer-time';
import {
    ayahOfDay, normalizeIqamaMinutes, iqamaAtMs, DEFAULT_IQAMA_MINUTES,
    normalizeWidgetConfig,
} from '../lib/widgets';
import { APP_THEME_MODES, normalizeAppThemeMode } from '../lib/app-themes';
import { loadKhatmah } from '../lib/khatmah';
import { loadAdhkarDone } from '../lib/adhkar-done';
import { loadMarks } from '../lib/mushaf-marks';
import { qiblaBearing, compassPoint } from '../lib/qibla';
import { PRAYER_RAKAHS } from '../lib/wudu-guide';
import { copyText } from '../lib/clipboard';
import { navigate } from '../lib/router';
import { calText } from '../lib/cal-text';

const PRAYER_ROWS = [
    { key: 'fajr', icon: Sunrise },
    { key: 'sunrise', icon: Sun },
    { key: 'dhuhr', icon: Sun },
    { key: 'asr', icon: SunDim },
    { key: 'maghrib', icon: Sunset },
    { key: 'isha', icon: Moon },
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

/* Day arc: semicircle from Fajr (left) to Isha (right), dots per prayer,
 * a gold sun marker at "now". Pure SVG, no emoji. */
function DayArc({ instants, nowMs, nextKey }) {
    const W = 340;
    const H = 150;
    const cx = W / 2;
    const cy = 132;
    const r = 118;
    const fajr = Number(instants.fajr);
    const isha = Number(instants.isha);
    const span = isha - fajr;
    const point = (ms) => {
        const f = span > 0 ? Math.max(0, Math.min(1, (Number(ms) - fajr) / span)) : 0;
        const a = Math.PI * (1 - f);
        return { x: cx + r * Math.cos(a), y: cy - r * Math.sin(a), f };
    };
    const nowP = point(nowMs);
    const arcPath = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
    return (
        <svg className="ph-arc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="قوس اليوم">
            <path d={arcPath} fill="none" stroke="var(--border)" strokeWidth="2" strokeDasharray="3 6" />
            <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="var(--border)" strokeWidth="1.5" />
            {PRAYER_ROWS.map((row) => {
                const ms = Number(instants[row.key]);
                if (!Number.isFinite(ms)) return null;
                const p = point(ms);
                const isNext = row.key === nextKey;
                return (
                    <g key={row.key}>
                        <circle cx={p.x} cy={p.y} r={isNext ? 8 : 5.5} fill={isNext ? 'var(--gold)' : 'var(--surface-3)'} stroke="var(--gold)" strokeWidth="1.5" />
                        {isNext ? <circle cx={p.x} cy={p.y} r="13" fill="none" stroke="var(--gold)" strokeWidth="1" opacity="0.5" /> : null}
                    </g>
                );
            })}
            {/* sun marker = now */}
            <g transform={`translate(${nowP.x} ${nowP.y})`}>
                <circle r="10" fill="var(--gold)" opacity="0.25" />
                <circle r="5" fill="var(--gold)" />
            </g>
        </svg>
    );
}

export default function PrayerHomePage() {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const now = useNow(1000);
    const [data, setData] = useState(null);
    const [cal, setCal] = useState(null);
    const [ayah, setAyah] = useState(null);
    const [morning, setMorning] = useState({ done: 0, total: 0 });
    const [copied, setCopied] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [notesOpen, setNotesOpen] = useState(false);

    const iqama = useMemo(() => normalizeIqamaMinutes(settings?.iqama_minutes), [settings?.iqama_minutes]);
    const widgetCfg = useMemo(() => normalizeWidgetConfig((settings?.widgets || {})['prayer-hero']), [settings?.widgets]);
    const appMode = normalizeAppThemeMode(settings?.app_theme_mode);

    useEffect(() => {
        let alive = true;
        bridge.prayer().then((d) => { if (alive) setData(d && d.error ? null : d); }).catch(() => {});
        bridge.calendar().then((c) => { if (alive) setCal(c || null); }).catch(() => {});
        bridge.data('quran').then((q) => { if (alive) setAyah(ayahOfDay(q, new Date())); }).catch(() => {});
        bridge.data('azkar').then((az) => {
            if (!alive) return;
            const cat = Array.isArray(az) ? az.find((c) => c.key === 'morning') : null;
            const total = cat && Array.isArray(cat.array) ? cat.array.length : 0;
            const doneIds = loadAdhkarDone().ids || [];
            const done = cat && Array.isArray(cat.array)
                ? cat.array.filter((z) => doneIds.includes(z.id)).length : 0;
            setMorning({ done, total });
        }).catch(() => {});
        const t = setInterval(() => {
            bridge.prayer().then((d) => { if (alive) setData(d && d.error ? null : d); }).catch(() => {});
        }, 60000);
        return () => { alive = false; clearInterval(t); };
    }, []);

    const khatmah = useMemo(() => { try { return loadKhatmah(); } catch (_) { return null; } }, []);
    const plan = khatmah && khatmah.plan;
    const notes = useMemo(() => { try { return loadMarks().notes || []; } catch (_) { return []; } }, [notesOpen]);
    const bearing = useMemo(() => {
        const lat = Number(settings?.prayer_lat);
        const lon = Number(settings?.prayer_lon);
        return qiblaBearing(lat, lon);
    }, [settings?.prayer_lat, settings?.prayer_lon]);

    const nextKey = String(data?.nextPrayer || 'fajr').toLowerCase();
    const nextName = PRAYER_NAMES_AR[nextKey] || PRAYER_NAMES_AR.fajr;
    const nextAt = data && data.nextPrayerAt;
    const remaining = nextAt ? Math.max(0, Math.floor((nextAt - now) / 1000)) : 0;
    const t = formatHMS(remaining);
    const nextIqama = nextKey && iqama[nextKey] != null && data?.instants?.[nextKey] != null
        ? iqamaAtMs(data.instants[nextKey], iqama[nextKey]) : null;

    const sunnahOf = (key) => {
        if (key === 'sunrise') return 'وقت الشروق — يُكره التنفل حتى ترتفع الشمس';
        const row = PRAYER_RAKAHS.find((p) => p.key === key);
        return row ? row.sunnah : '';
    };

    const saveIqama = (key, minutes) => {
        const next = { ...iqama, [key]: Math.max(0, Math.min(60, Math.round(Number(minutes) || 0))) };
        setSetting('iqama_minutes', next);
    };

    const saveWidget = (patch) => {
        const widgets = { ...(settings?.widgets || {}) };
        widgets['prayer-hero'] = { ...widgetCfg, ...patch };
        setSetting('widgets', widgets);
    };

    const copyAyah = async () => {
        if (!ayah) return;
        const ok = await copyText(`${ayah.text}\n— ${ayah.ref}`);
        if (ok) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } else {
            toast('تعذّر النسخ', 'err');
        }
    };

    return (
        <div className="ph-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">الرئيسية</h1>
                <p className="page-sub">
                    {cal ? `${calText(cal.weekday)} · ${calText(cal.hijri)} هـ · ${calText(cal.gregorian)}` : 'مواقيت الصلاة بدقة'}
                </p>
            </div>

            {!data ? (
                <div className="card ph-empty">
                    حدِّد موقعك أولاً من صفحة أوقات الصلاة لتعرض المواقيت هنا.
                    <button className="btn btn-gold btn-sm" onClick={() => navigate('/prayer')}>فتح أوقات الصلاة</button>
                </div>
            ) : (
                <>
                    {/* Next prayer hero */}
                    <div className="card ph-hero">
                        <div className="ph-hero-top">
                            <div>
                                <div className="ph-next-label">الصلاة القادمة</div>
                                <div className="ph-next-name">{nextName}</div>
                                <div className="ph-next-iqama">
                                    <Clock size={14} /> الإقامة {nextIqama ? fmtClock(nextIqama) : '—'}
                                </div>
                            </div>
                            <div className="ph-countdown" dir="ltr">{t.h}:{t.m}:{t.s}</div>
                        </div>
                        <DayArc instants={data.instants || {}} nowMs={now} nextKey={nextKey} />
                        <div className="ph-arc-legend">
                            <span>الفجر {data.fajr || ''}</span>
                            <span>العشاء {data.isha || ''}</span>
                        </div>
                    </div>

                    {/* Full prayer list with iqama + sunnah notes */}
                    <div className="card ph-list">
                        <div className="ph-list-title">مواقيت اليوم</div>
                        {PRAYER_ROWS.map((row) => {
                            const Icon = row.icon;
                            const ms = data.instants && data.instants[row.key];
                            const iq = row.key !== 'sunrise' && ms != null ? iqamaAtMs(ms, iqama[row.key]) : null;
                            const isNext = row.key === nextKey;
                            return (
                                <div key={row.key} className={`ph-row ${isNext ? 'next' : ''}`}>
                                    <span className="ph-row-name"><Icon size={16} /> {PRAYER_NAMES_AR[row.key]}</span>
                                    <span className="ph-row-sunnah">{sunnahOf(row.key)}</span>
                                    <span className="ph-row-times">
                                        <span className="ph-row-adhan">{data[row.key] || '--:--'}</span>
                                        {iq ? <span className="ph-row-iqama">الإقامة {fmtClock(iq)}</span> : null}
                                    </span>
                                </div>
                            );
                        })}
                    </div>

                    {/* Ayah of the day — the shared widgets.js source */}
                    {ayah ? (
                        <div className="card ph-ayah">
                            <div className="ph-ayah-head">
                                <span><MoonStar size={15} /> آية اليوم</span>
                                <span className="ph-ayah-actions">
                                    <button className="btn btn-ghost btn-sm" onClick={copyAyah}>
                                        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'تم النسخ' : 'نسخ'}
                                    </button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => setShareOpen(true)} disabled={!data}>
                                        <Share2 size={14} /> بطاقة اليوم
                                    </button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/quran/${ayah.surahNumber}`)}>
                                        افتح السورة <ChevronLeft size={14} />
                                    </button>
                                </span>
                            </div>
                            <p className="ph-ayah-text">{ayah.text}</p>
                            <div className="ph-ayah-ref">{ayah.ref}</div>
                        </div>
                    ) : null}

                    {shareOpen && data ? (
                        <DailyShareCard
                            times={data}
                            ayah={ayah}
                            hijriText={cal ? `${calText(cal.hijri)} هـ` : ''}
                            dateText={cal ? calText(cal.gregorian) : ''}
                            onClose={() => setShareOpen(false)}
                        />
                    ) : null}

                    {/* Quick links */}
                    <div className="ph-quick">
                        <button className="card ph-quick-card" onClick={() => navigate('/adhkar?cat=morning')}>
                            <Hand size={20} />
                            <span className="ph-quick-name">أذكار الصباح</span>
                            <span className="ph-quick-meta">
                                {morning.total ? (morning.done >= morning.total ? 'أكملتها اليوم' : `أكملت ${morning.done} من ${morning.total} — لم تكمل اليوم`) : 'لم تكمل اليوم'}
                            </span>
                        </button>
                        <button className="card ph-quick-card" onClick={() => navigate(plan ? '/wird' : '/khatmah')}>
                            <BookOpen size={20} />
                            <span className="ph-quick-name">متابعة التلاوة</span>
                            <span className="ph-quick-meta">{plan ? `صفحة ${plan.currentPage || 1}` : 'ابدأ ختمتك'}</span>
                        </button>
                        <button className="card ph-quick-card" onClick={() => navigate('/qibla')}>
                            <Compass size={20} />
                            <span className="ph-quick-name">اتجاه القبلة</span>
                            <span className="ph-quick-meta">
                                {bearing != null ? `${Math.round(bearing)}° — ${compassPoint(bearing) || ''}` : 'حدّد موقعك أولاً'}
                            </span>
                        </button>
                        <button className="card ph-quick-card" onClick={() => setNotesOpen((v) => !v)}>
                            <StickyNote size={20} />
                            <span className="ph-quick-name">الملاحظات</span>
                            <span className="ph-quick-meta">{notes.length ? `${notes.length} ملاحظة` : 'لا ملاحظات بعد'}</span>
                        </button>
                    </div>

                    {/* Notes drawer (ayah notes from the mushaf marks store) */}
                    {notesOpen ? (
                        <div className="card ph-notes">
                            <div className="ph-list-title">ملاحظاتك على الآيات</div>
                            {!notes.length ? (
                                <p className="ph-notes-empty">لا ملاحظات بعد — اضغط أي آية في المصحف ثم «ملاحظات» لتكتب أول ملاحظة.</p>
                            ) : notes.slice(0, 10).map((n) => (
                                <button key={`${n.surah}:${n.ayah}`} className="ph-note" onClick={() => navigate(`/quran/${n.surah}`)}>
                                    <span className="ph-note-ref">سورة {n.surah} — الآية {n.ayah}</span>
                                    <span className="ph-note-text">{n.text}</span>
                                </button>
                            ))}
                        </div>
                    ) : null}

                    {/* Iqama times */}
                    <div className="card ph-iqama">
                        <div className="ph-list-title">أوقات الإقامة <span className="ph-hint">(بالدقائق بعد الأذان)</span></div>
                        <div className="ph-iqama-grid">
                            {Object.keys(DEFAULT_IQAMA_MINUTES).map((key) => (
                                <label key={key} className="ph-iqama-item">
                                    <span>{PRAYER_NAMES_AR[key]}</span>
                                    <input
                                        className="input ph-iqama-input"
                                        type="number" min="0" max="60" dir="ltr"
                                        value={iqama[key]}
                                        onChange={(e) => saveIqama(key, e.target.value)}
                                    />
                                </label>
                            ))}
                        </div>
                    </div>

                    {/* Theme modes (day / night / liquid glass) */}
                    <div className="card ph-modes">
                        <div className="ph-list-title"><Palette size={15} /> نمط التطبيق</div>
                        <div className="ph-modes-row">
                            {APP_THEME_MODES.map((m) => (
                                <button
                                    key={m.key}
                                    className={`btn btn-sm ${appMode === m.key ? 'btn-gold' : 'btn-ghost'}`}
                                    onClick={() => setSetting('app_theme_mode', m.key)}
                                    title={m.desc}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>
                        <p className="ph-hint">النمط يغيّر مظهر التطبيق كله — نهاري فاتح، ليلي ذهبي داكن، وزجاج سائل بألواح شفافة.</p>
                    </div>

                    {/* Desktop widget settings */}
                    <div className="card ph-widget">
                        <div className="ph-list-title"><Eye size={15} /> إعدادات الويدجت</div>
                        <div className="ph-widget-row">
                            <span>الشكل</span>
                            <span className="ph-widget-shapes">
                                {[
                                    { key: 'ink', label: 'حبر' },
                                    { key: 'paper', label: 'ورق' },
                                    { key: 'transparent', label: 'شفاف' },
                                    { key: 'glass', label: 'زجاج سائل' },
                                    { key: 'device', label: 'يتبع الجهاز' },
                                ].map((s) => (
                                    <button
                                        key={s.key}
                                        className={`btn btn-sm ${widgetCfg.shape === s.key ? 'btn-gold' : 'btn-ghost'}`}
                                        onClick={() => saveWidget({ shape: s.key })}
                                    >
                                        {s.label}
                                    </button>
                                ))}
                            </span>
                        </div>
                        <div className="ph-widget-row">
                            <span>شفافية الخلفية</span>
                            <input
                                type="range" min="10" max="100" step="5" dir="ltr"
                                value={widgetCfg.opacity}
                                onChange={(e) => saveWidget({ opacity: Number(e.target.value) })}
                            />
                            <span className="ph-widget-val">{widgetCfg.opacity}٪</span>
                        </div>
                        <div className="ph-widget-row">
                            <span>ألوان الويدجت تتبع التطبيق</span>
                            <button className="btn btn-sm btn-ghost" onClick={() => saveWidget({ followAppColors: !widgetCfg.followAppColors })}>
                                {widgetCfg.followAppColors ? <Eye size={14} /> : <EyeOff size={14} />} {widgetCfg.followAppColors ? 'مفعّل' : 'ثابت ذهبي'}
                            </button>
                        </div>
                        <div className="ph-widget-row">
                            <span>إظهار وقت الإقامة في الويدجت</span>
                            <button className="btn btn-sm btn-ghost" onClick={() => saveWidget({ showIqama: !widgetCfg.showIqama })}>
                                {widgetCfg.showIqama ? 'يُظهر الإقامة' : 'بدون إقامة'}
                            </button>
                        </div>
                        <button className="btn btn-gold btn-sm" onClick={() => bridge.widget.open().catch(() => toast('تعذّر فتح الويدجت', 'err'))}>
                            <Play size={14} /> فتح ويدجت الصلاة على سطح المكتب
                        </button>
                    </div>

                    {/* In-page quick nav (the reference bottom nav, in Rukn's idiom) */}
                    <div className="ph-nav">
                        <button onClick={() => navigate('/quran')}><BookOpen size={17} /> المصحف</button>
                        <button onClick={() => navigate('/hijri-calendar')}><CalendarDays size={17} /> التقويم</button>
                        <button className="active" onClick={() => navigate('/prayer-home')}><Home size={17} /> الرئيسية</button>
                        <button onClick={() => navigate('/adhkar')}><Hand size={17} /> الأذكار</button>
                        <button onClick={() => navigate('/settings')}><Settings size={17} /> الإعدادات</button>
                    </div>
                </>
            )}
            <div className="ph-foot">
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/prayer')}>
                    <Clock size={14} /> أوقات الصلاة والإعدادات <ChevronLeft size={14} />
                </button>
                <Flame size={14} className="ph-foot-flame" />
            </div>
        </div>
    );
}

