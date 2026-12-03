/* Rukn 1.1.17 — WidgetView: renders ANY of the 20 widget templates.
 *
 * DESIGN SOURCE: ~/workspace/rukn/feature-requests/WIDGET-DESIGNS-2026-12-01.md
 * Shared by the Widget Studio (live preview), the desktop widget
 * windows (shell-less route #/widget/:type/:template) and the mobile
 * in-app preview — one renderer, so desktop + mobile always agree.
 * Purely presentational: all data arrives via props; the parent loads
 * prayer times, calendar, ayah of the day, khatmah state, etc.
 * Icons are lucide-react (SVG) only — no emoji anywhere. */

import React, { useState } from 'react';
import {
    Clock, Sunrise, Sun, SunDim, Sunset, Moon, MoonStar, BookOpen, BookOpenCheck,
    Hand, Compass, CalendarDays, Flame, CheckCircle2, ChevronLeft, Play,
    Sparkles, Target, Eye, EyeOff, Star, Gift,
} from 'lucide-react';
import { useNow } from '../lib/hooks';
import { PRAYER_NAMES_AR, PRAYER_ORDER, formatHMS, remainingSecUntil } from '../lib/prayer-time';
import {
    normalizeWidgetConfig, normalizeIqamaMinutes, iqamaAtMs, formatClock,
    formatDigits, widgetSurfaceClass, widgetOpacity, khatmahWidgetProgress,
    livingSkySegment, resolveSmartWidget, getHijriParts, moonPhaseLabel,
    nextOccasion, ramadanStatus, lastThirdStartMs, trackerWeek, trackerStreak,
    todayStrLocal, TRACKED_PRAYERS, resolveAyah,
} from '../lib/widgets';
import { calText } from '../lib/cal-text';

const PRAYER_ICONS = { fajr: Sunrise, sunrise: Sun, dhuhr: Sun, asr: SunDim, maghrib: Sunset, isha: Moon };
const PRAYER_ROWS = [
    { key: 'fajr', name: 'الفجر' },
    { key: 'sunrise', name: 'الشروق' },
    { key: 'dhuhr', name: 'الظهر' },
    { key: 'asr', name: 'العصر' },
    { key: 'maghrib', name: 'المغرب' },
    { key: 'isha', name: 'العشاء' },
];
const SUNNAH_NOTES = {
    fajr: 'ركعتا الفجر قبل الفرض',
    dhuhr: 'ركعتان بعد الفرض',
    asr: '',
    maghrib: 'ركعتان بعد الفرض',
    isha: 'ركعتان بعد الفرض',
};

function Countdown({ atMs, big, digits }) {
    const now = useNow(1000);
    const t = formatHMS(remainingSecUntil(atMs, now));
    const s = formatDigits(`${t.h}:${t.m}:${t.s}`, digits);
    return <span className={big ? 'wv-countdown-big' : 'wv-countdown'} dir="ltr">{s}</span>;
}

function PrayerRow({ rowKey, prayer, iqama, showIqama, highlight, config, sunnah }) {
    const Icon = PRAYER_ICONS[rowKey] || Clock;
    const name = PRAYER_NAMES_AR[rowKey] || rowKey;
    const adhan = prayer && prayer.instants && prayer.instants[rowKey] != null
        ? formatClock(prayer.instants[rowKey], { hour12: config.hour12, digits: config.digits })
        : (prayer ? prayer[rowKey] || '--:--' : '--:--');
    const iqamaStr = showIqama && iqama != null
        ? formatClock(iqama, { hour12: config.hour12, digits: config.digits }) : '';
    return (
        <div className={`wv-prow${highlight ? ' wv-next' : ''}`}>
            <span className="wv-prow-name"><Icon size={14} /> {name}</span>
            <span className="wv-prow-times">
                <span className="wv-prow-adhan">{adhan}</span>
                {iqamaStr ? <span className="wv-prow-iqama">الإقامة {iqamaStr}</span> : null}
                {sunnah ? <span className="wv-prow-iqama">{sunnah}</span> : null}
            </span>
        </div>
    );
}

/** Tasbih tap counter with a goal ring (local state). */
function TasbihCounter({ target = 33, dhikrName }) {
    const [count, setCount] = useState(0);
    const done = count >= target;
    const pct = Math.round((count / target) * 100);
    const r = 34;
    const c = 2 * Math.PI * r;
    return (
        <button className="wv-tasbih" onClick={() => setCount((v) => (v + 1 >= target ? 0 : v + 1))} title="اضغط للتسبيح">
            <span className="wv-tasbih-ring">
                <svg viewBox="0 0 84 84" width="84" height="84">
                    <circle cx="42" cy="42" r={r} fill="none" stroke="var(--border)" strokeWidth="7" />
                    <circle cx="42" cy="42" r={r} fill="none" stroke="var(--accent)" strokeWidth="7"
                        strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c}
                        transform="rotate(-90 42 42)" />
                </svg>
                <span className="wv-tasbih-count">{done ? (
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
                ) : count}</span>
            </span>
            <span className="wv-tasbih-label">{dhikrName || 'سُبْحَانَ اللهِ'} · {count}/{target}</span>
            {done ? <span className="wv-tasbih-label">تقبّل الله — ابدأ من جديد</span> : null}
        </button>
    );
}

/** Ring (SVG circle) showing a percent. */
function Ring({ percent, size = 110, label, sub }) {
    const r = 44;
    const c = 2 * Math.PI * r;
    const off = c - (Math.max(0, Math.min(100, percent)) / 100) * c;
    return (
        <div className="wv-ring" style={{ width: size, height: size }}>
            <svg viewBox="0 0 110 110" width={size} height={size}>
                <circle cx="55" cy="55" r={r} fill="none" stroke="var(--border)" strokeWidth="8" />
                <circle cx="55" cy="55" r={r} fill="none" stroke="var(--accent)" strokeWidth="8"
                    strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off}
                    transform="rotate(-90 55 55)" />
            </svg>
            <div className="wv-ring-label"><b>{label}</b>{sub ? <span>{sub}</span> : null}</div>
        </div>
    );
}

export default function WidgetView(props) {
    const {
        templateId, config: rawConfig, appMode, prayer, calendar, ayah,
        dhikr, asma, hadith, myAyah, surahs, khatmahPlan, lastPage,
        qibla, tracker, onTogglePrayer, onWirdDone, onNavigate, onPlayAyah,
        adhkarProgress, smartRules,
    } = props;
    const config = normalizeWidgetConfig(rawConfig);
    const iqama = normalizeIqamaMinutes(props.iqamaMinutes);
    const nextKey = String((prayer && prayer.nextPrayer) || 'fajr').toLowerCase();
    const nextName = PRAYER_NAMES_AR[nextKey] || PRAYER_NAMES_AR.fajr;
    const nextAt = prayer ? prayer.nextPrayerAt : null;
    const nextIqama = nextAt && iqama[nextKey] != null ? iqamaAtMs(nextAt, iqama[nextKey]) : null;
    const progress = khatmahWidgetProgress(khatmahPlan);
    const sky = livingSkySegment(prayer);
    const digits = config.digits;

    const go = (to) => { if (typeof onNavigate === 'function') onNavigate(to); };
    const cls = widgetSurfaceClass(config, appMode);
    const style = { '--wop': widgetOpacity(config) };
    const skyCls = ` livingsky-${sky}`;
    const nextTime = nextAt ? formatClock(nextAt, { hour12: config.hour12, digits }) : '';

    /* ---- 1. prayer-next: next prayer + live countdown + iqama ---- */
    if (templateId === 'prayer-next') {
        return (
            <div className={cls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label">الصلاة القادمة</div>
                <div className="wv-hero-name">{nextName}</div>
                <Countdown atMs={nextAt} big digits={digits} />
                <div className="wv-sub">
                    الأذان {nextTime}{config.showIqama && nextIqama ? ` · الإقامة ${formatClock(nextIqama, { hour12: config.hour12, digits })}` : ''}
                </div>
                {ayah && config.showAyah ? <div className="wv-ayah-mini">{ayah.text}</div> : null}
            </div>
        );
    }

    /* ---- 2. prayer-arc: sun arc + Living Sky ---- */
    if (templateId === 'prayer-arc') {
        const idx = Math.max(0, PRAYER_ORDER.indexOf(nextKey));
        const inst = prayer ? prayer.instants : null;
        let sunPct = 50;
        if (inst && inst.fajr && inst.isha) {
            sunPct = Math.max(0, Math.min(100, Math.round(((Date.now() - inst.fajr) / (inst.isha - inst.fajr)) * 100)));
        }
        return (
            <div className={cls + skyCls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label">قوس اليوم — {nextName} بعد <Countdown atMs={nextAt} digits={digits} /></div>
                <div className="wv-arc">
                    {PRAYER_ORDER.map((k, i) => {
                        const Icon = PRAYER_ICONS[k] || Clock;
                        return (
                            <span key={k} className={`wv-arc-dot${i === idx ? ' wv-now' : ''}${i < idx ? ' wv-past' : ''}`} title={PRAYER_NAMES_AR[k]}>
                                <Icon size={14} />
                            </span>
                        );
                    })}
                    <span className="wv-arc-sun" style={{ insetInlineStart: `calc(${sunPct}% - 11px)` }}><Sun size={16} /></span>
                    <span className="wv-arc-line" />
                </div>
                <div className="wv-arc-times">
                    {PRAYER_ORDER.map((k) => (
                        <span key={k}>{PRAYER_NAMES_AR[k]} {inst && inst[k] != null ? formatClock(inst[k], { hour12: config.hour12, digits }) : (prayer ? prayer[k] || '' : '')}</span>
                    ))}
                </div>
            </div>
        );
    }

    /* ---- 3. prayer-schedule: full day table + iqama + sunnah ---- */
    if (templateId === 'prayer-schedule') {
        return (
            <div className={cls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label">مواقيت اليوم</div>
                {PRAYER_ROWS.map((r) => (
                    <PrayerRow key={r.key} rowKey={r.key} prayer={prayer} config={config}
                        iqama={prayer && prayer.instants ? iqamaAtMs(prayer.instants[r.key], iqama[r.key]) : null}
                        showIqama={config.showIqama} highlight={r.key === nextKey}
                        sunnah={config.showSunnah ? SUNNAH_NOTES[r.key] || '' : ''} />
                ))}
                {config.showSunnahPrayers && prayer && prayer.instants && prayer.instants.sunrise ? (
                    <div className="wv-prow">
                        <span className="wv-prow-name"><Sun size={14} /> الضحى</span>
                        <span className="wv-prow-times">
                            <span className="wv-prow-adhan">{formatClock(prayer.instants.sunrise + 20 * 60000, { hour12: config.hour12, digits })}</span>
                            <span className="wv-prow-iqama">بعد الشروق بعشرين دقيقة</span>
                        </span>
                    </div>
                ) : null}
                {config.showSunnahPrayers && prayer && prayer.instants && prayer.instants.maghrib && nextKey === 'fajr' && nextAt ? (
                    <div className="wv-prow">
                        <span className="wv-prow-name"><MoonStar size={14} /> التهجد</span>
                        <span className="wv-prow-times">
                            <span className="wv-prow-adhan">{formatClock(lastThirdStartMs(prayer.instants.maghrib, nextAt), { hour12: config.hour12, digits })}</span>
                            <span className="wv-prow-iqama">الثلث الأخير من الليل</span>
                        </span>
                    </div>
                ) : null}
                <div className="wv-sub">باقي على {nextName} <Countdown atMs={nextAt} digits={digits} /></div>
            </div>
        );
    }

    /* ---- 4. prayer-now-next: current + next ---- */
    if (templateId === 'prayer-now-next') {
        const curKey = String((prayer && prayer.currentPrayer) || 'none').toLowerCase();
        const curName = PRAYER_NAMES_AR[curKey] || '—';
        return (
            <div className={cls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-row-between">
                    <div>
                        <div className="wv-label">الآن</div>
                        <div className="wv-hero-name" style={{ fontSize: 22 }}>{curName}</div>
                        <div className="wv-sub">متبقٍ من وقتها <Countdown atMs={nextAt} digits={digits} /></div>
                    </div>
                    <div style={{ textAlign: 'end' }}>
                        <div className="wv-label">القادمة</div>
                        <div className="wv-hero-name" style={{ fontSize: 22 }}>{nextName}</div>
                        <div className="wv-sub">{nextTime}</div>
                    </div>
                </div>
            </div>
        );
    }

    /* ---- 5. prayer-tracker: tap to mark + week grid + streak ---- */
    if (templateId === 'prayer-tracker') {
        const today = todayStrLocal(new Date());
        const doneToday = (tracker && tracker.days && tracker.days[today]) || [];
        const week = trackerWeek(tracker || { days: {} });
        const streak = trackerStreak(tracker || { days: {} });
        return (
            <div className={cls} style={style}>
                <div className="wv-label"><CheckCircle2 size={14} /> متتبع الصلوات — اليوم</div>
                <div className="wv-tracker-dots">
                    {TRACKED_PRAYERS.map((k) => {
                        const done = doneToday.includes(k);
                        const Icon = PRAYER_ICONS[k] || Clock;
                        return (
                            <button key={k} className={`wv-tracker-dot${done ? ' wv-done' : ''}`}
                                onClick={(e) => { e.stopPropagation(); if (onTogglePrayer) onTogglePrayer(today, k); }}
                                title={PRAYER_NAMES_AR[k]}>
                                <Icon size={15} />
                                <span>{PRAYER_NAMES_AR[k]}</span>
                            </button>
                        );
                    })}
                </div>
                <div className="wv-week-grid">
                    {week.map((d, i) => (
                        <span key={d.dateStr} className={`wv-week-cell${d.done >= 5 ? ' wv-full' : ''}${i === 6 ? ' wv-today' : ''}`}
                            title={`${d.dateStr}: ${formatDigits(d.done, digits)}/${formatDigits(d.total, digits)}`}>
                            {formatDigits(d.done, digits)}
                        </span>
                    ))}
                </div>
                <div className="wv-sub"><Flame size={13} /> سلسلة الأيام: {formatDigits(streak, digits)} يوم</div>
            </div>
        );
    }

    /* ---- 6. qibla: compass + degrees + distance ---- */
    if (templateId === 'qibla') {
        const deg = qibla && qibla.degrees != null ? qibla.degrees : null;
        return (
            <div className={cls} style={style} onClick={() => go('/qibla')}>
                <div className="wv-label"><Compass size={14} /> اتجاه القبلة</div>
                <div className="wv-qibla">
                    <span className="wv-qibla-dial">
                        <Compass size={54} />
                        {deg != null ? <span className="wv-qibla-needle" style={{ transform: `rotate(${deg}deg)` }}>▲</span> : null}
                    </span>
                    <span className="wv-qibla-deg">{deg != null ? `${formatDigits(deg, digits)}°` : '—'}</span>
                </div>
                <div className="wv-sub">
                    {qibla && qibla.distanceKm != null ? `المسافة إلى الكعبة ${formatDigits(qibla.distanceKm, digits)} كم` : 'حدّد موقعك أولاً من صفحة القبلة'}
                </div>
            </div>
        );
    }

    /* ---- 7. ayah-day: ayah + listen ---- */
    if (templateId === 'ayah-day') {
        return (
            <div className={cls} style={style} onClick={() => go('/quran')}>
                <div className="wv-label"><BookOpen size={14} /> آية اليوم</div>
                {ayah ? (
                    <>
                        <div className="wv-ayah-text">{ayah.text}</div>
                        <div className="wv-sub">{ayah.ref}</div>
                        {onPlayAyah ? (
                            <button className="btn btn-gold btn-sm wv-wird-btn" onClick={(e) => { e.stopPropagation(); onPlayAyah(ayah); }}>
                                <Play size={14} /> استماع
                            </button>
                        ) : null}
                    </>
                ) : (
                    <div className="wv-sub">افتح المصحف لعرض آية اليوم</div>
                )}
            </div>
        );
    }

    /* ---- 8. tasbih ---- */
    if (templateId === 'tasbih') {
        return (
            <div className={cls} style={style}>
                <div className="wv-label"><Sparkles size={14} /> مسبحة</div>
                <TasbihCounter target={33} dhikrName="سُبْحَانَ اللهِ" />
            </div>
        );
    }

    /* ---- 9. asma-day: one of the 99 names + meaning ---- */
    if (templateId === 'asma-day') {
        return (
            <div className={cls} style={style} onClick={() => go('/adhkar')}>
                <div className="wv-label"><Star size={14} /> أسماء الله الحسنى</div>
                {asma ? (
                    <>
                        <div className="wv-hero-name" style={{ fontFamily: 'var(--font-quran, serif)' }}>{asma.name}</div>
                        <div className="wv-sub">{asma.transliteration}{asma.number ? ` · ${formatDigits(asma.number, digits)}/99` : ''}</div>
                        {asma.meaning_en ? <div className="wv-sub" dir="ltr" style={{ textAlign: 'start' }}>{asma.meaning_en}</div> : null}
                    </>
                ) : (
                    <div className="wv-sub">افتح التطبيق لعرض اسم اليوم</div>
                )}
            </div>
        );
    }

    /* ---- 10. hadith-day ---- */
    if (templateId === 'hadith-day') {
        return (
            <div className={cls} style={style} onClick={() => go('/books')}>
                <div className="wv-label"><BookOpenCheck size={14} /> حديث اليوم</div>
                {hadith ? (
                    <>
                        <div className="wv-hadith-text">{hadith.text}</div>
                        <div className="wv-sub">الأربعون النووية — الحديث {formatDigits(hadith.number, digits)} · {hadith.source}</div>
                    </>
                ) : (
                    <div className="wv-sub">افتح التطبيق لعرض حديث اليوم</div>
                )}
            </div>
        );
    }

    /* ---- 11. adhkar-progress: current dhikr + repeat + group bar ---- */
    if (templateId === 'adhkar-progress') {
        const ap = adhkarProgress || null;
        const pct = ap && ap.total ? Math.round((ap.done / ap.total) * 100) : 0;
        return (
            <div className={cls} style={style} onClick={() => go('/adhkar')}>
                <div className="wv-label"><Hand size={14} /> {ap ? ap.category || 'أذكار الصباح' : 'أذكار الصباح'}</div>
                {ap && ap.current ? (
                    <>
                        <div className="wv-dhikr-text">{ap.current.text}</div>
                        <div className="wv-sub">{ap.current.title || ''}</div>
                        <div className="wv-bar"><span style={{ width: `${pct}%` }} /></div>
                        <div className="wv-sub">{formatDigits(ap.done, digits)}/{formatDigits(ap.total, digits)} ذكر</div>
                    </>
                ) : (
                    <div className="wv-sub">افتح الأذكار لبدء أذكار اليوم</div>
                )}
            </div>
        );
    }

    /* ---- 12. ayah-memorize: hidden ayah, tap to reveal ---- */
    if (templateId === 'ayah-memorize') {
        return <MemorizeWidget ayah={ayah} surahs={surahs} config={config} cls={cls} style={style} go={go} digits={digits} />;
    }

    /* ---- 13. khatmah-progress: ring + wird + days left ---- */
    if (templateId === 'khatmah-progress') {
        return (
            <div className={cls} style={style} onClick={() => go('/khatmah')}>
                {progress ? (
                    <>
                        <Ring percent={progress.percent} label={`${formatDigits(progress.percent, digits)}٪`} sub="من الختمة" />
                        <div className="wv-sub">الصفحة {formatDigits(progress.currentPage, digits)} · متبقٍ {formatDigits(progress.pagesLeft, digits)} صفحة{progress.durationDays ? ` · ${formatDigits(progress.durationDays, digits)} يوم` : ''}</div>
                        <button className="btn btn-gold btn-sm wv-wird-btn" onClick={(e) => { e.stopPropagation(); if (onWirdDone) onWirdDone(); }}>
                            <CheckCircle2 size={14} /> أنجزت الورد
                        </button>
                    </>
                ) : (
                    <>
                        <div className="wv-label"><Target size={14} /> الختمة</div>
                        <div className="wv-sub">لا توجد خطة ختمة بعد — ابدأ واحدة من صفحة الختمة</div>
                    </>
                )}
            </div>
        );
    }

    /* ---- 14. recitation-continue: last page, tap to resume ---- */
    if (templateId === 'recitation-continue') {
        return (
            <div className={cls} style={style} onClick={() => go('/quran')}>
                <div className="wv-label"><BookOpenCheck size={14} /> أكمل من هنا</div>
                {lastPage ? (
                    <>
                        <div className="wv-hero-name" style={{ fontSize: 22 }}>{lastPage.surahName || 'المصحف'}</div>
                        <div className="wv-sub">صفحة {formatDigits(lastPage.page, digits)}{lastPage.juz ? ` · الجزء ${formatDigits(lastPage.juz, digits)}` : ''}</div>
                    </>
                ) : (
                    <div className="wv-sub">ابدأ القراءة من المصحف</div>
                )}
            </div>
        );
    }

    /* ---- 15. my-ayahs: an ayah from the user's saved ayahs ---- */
    if (templateId === 'my-ayahs') {
        return (
            <div className={cls} style={style} onClick={() => go('/quran')}>
                <div className="wv-label"><Star size={14} /> آياتي المحفوظة</div>
                {myAyah ? (
                    <>
                        <div className="wv-ayah-text">{myAyah.text}</div>
                        <div className="wv-sub">{myAyah.ref}</div>
                    </>
                ) : (
                    <div className="wv-sub">احفظ آيات من المصحف (زر «حفظ» في شريط الآية) لتظهر هنا كل يوم</div>
                )}
            </div>
        );
    }

    /* ---- 16. hijri-date: Hijri date + moon phase ---- */
    if (templateId === 'hijri-date') {
        const h = getHijriParts(new Date());
        return (
            <div className={cls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label"><CalendarDays size={14} /> التاريخ الهجري</div>
                <div className="wv-hero-name" style={{ fontSize: 22 }}>{calendar ? calText(calendar.hijri) || calText(calendar.gregorian) : ''}</div>
                <div className="wv-sub">{calendar ? `${calText(calendar.weekday)} · ${calText(calendar.gregorian)}` : ''}</div>
                <div className="wv-sub"><MoonStar size={13} /> {h ? moonPhaseLabel(h.day) : ''}</div>
            </div>
        );
    }

    /* ---- 17. ramadan-countdown ---- */
    if (templateId === 'ramadan-countdown') {
        return <RamadanWidget prayer={prayer} config={config} cls={cls} style={style} go={go} digits={digits} />;
    }

    /* ---- 18. occasion-countdown ---- */
    if (templateId === 'occasion-countdown') {
        const occ = nextOccasion(new Date());
        return (
            <div className={cls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label"><Gift size={14} /> المناسبة القادمة</div>
                {occ ? (
                    <>
                        <div className="wv-hero-name" style={{ fontSize: 22 }}>{occ.label}</div>
                        <div className="wv-sub">بعد {formatDigits(occ.daysLeft, digits)} {occ.daysLeft === 1 ? 'يوم' : 'يومًا'}</div>
                    </>
                ) : (
                    <div className="wv-sub">تعذّر حساب المناسبات</div>
                )}
            </div>
        );
    }

    /* ---- 19. last-third: tahajjud start + countdown to Fajr ---- */
    if (templateId === 'last-third') {
        const inst = prayer ? prayer.instants : null;
        const maghrib = inst ? inst.maghrib : null;
        const fajrMs = nextKey === 'fajr' ? nextAt : null;
        const start = lastThirdStartMs(maghrib, fajrMs);
        return (
            <div className={`${cls} livingsky-isha`} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label"><MoonStar size={14} /> الثلث الأخير من الليل</div>
                {start ? (
                    <>
                        <div className="wv-sub">يبدأ التهجد {formatClock(start, { hour12: config.hour12, digits })}</div>
                        <div className="wv-sub">الفجر بعد <Countdown atMs={fajrMs} digits={digits} /></div>
                    </>
                ) : (
                    <div className="wv-sub">يبدأ بعد العشاء — الفجر بعد <Countdown atMs={nextAt} digits={digits} /></div>
                )}
            </div>
        );
    }

    /* ---- 20. smart-widget: rotates through the day + Living Sky ---- */
    if (templateId === 'smart-widget') {
        return <SmartWidget {...props} config={config} cls={cls + skyCls} style={style} sky={sky} digits={digits} />;
    }

    /* Unknown template — never render a void. */
    return (
        <div className={cls} style={style}>
            <div className="wv-label">ويدجت رُكن</div>
            <div className="wv-sub">{nextName} بعد <Countdown atMs={nextAt} digits={digits} /></div>
        </div>
    );
}

/* ---------- memorize widget (stateful: reveal + next ayah) ---------- */
function MemorizeWidget({ ayah, surahs, config, cls, style, go, digits }) {
    const [revealed, setRevealed] = useState(false);
    const [offset, setOffset] = useState(0);
    const base = ayah;
    let current = base;
    if (base && surahs && offset > 0) {
        const next = resolveAyah(surahs, base.surahNumber, base.ayahNumber + offset);
        if (next) current = next;
    }
    if (!current) {
        return (
            <div className={cls} style={style}>
                <div className="wv-label"><EyeOff size={14} /> آية الحفظ</div>
                <div className="wv-sub">افتح المصحف لعرض آية الحفظ</div>
            </div>
        );
    }
    return (
        <div className={cls} style={style}>
            <div className="wv-label"><EyeOff size={14} /> آية الحفظ — {current.ref}</div>
            {revealed ? (
                <div className="wv-ayah-text">{current.text}</div>
            ) : (
                <button className="wv-hidden-ayah" onClick={() => setRevealed(true)}>
                    <Eye size={18} /> المس لإظهار الآية
                </button>
            )}
            <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => { setRevealed(false); setOffset((o) => o + 1); }}>
                    التالية <ChevronLeft size={14} />
                </button>
                {revealed ? (
                    <button className="btn btn-ghost btn-sm" onClick={() => setRevealed(false)}>
                        <EyeOff size={14} /> إخفاؤها
                    </button>
                ) : null}
            </div>
        </div>
    );
}

/* ---------- ramadan widget ---------- */
function RamadanWidget({ prayer, config, cls, style, go, digits }) {
    const st = ramadanStatus(new Date());
    const inst = prayer ? prayer.instants : null;
    const now = useNow(1000);
    if (!st.inRamadan) {
        return (
            <div className={cls} style={style} onClick={() => go('/prayer')}>
                <div className="wv-label"><Moon size={14} /> عدّاد رمضان</div>
                <div className="wv-hero-name">{formatDigits(st.daysUntilRamadan, digits)} يوم</div>
                <div className="wv-sub">متبقٍ على شهر رمضان المبارك</div>
            </div>
        );
    }
    const fajr = inst ? inst.fajr : null;
    const maghrib = inst ? inst.maghrib : null;
    let label = 'الإفطار';
    let target = maghrib;
    if (fajr && now < fajr) { label = 'السحور'; target = fajr; }
    else if (maghrib && now >= maghrib) { label = 'السحور'; target = prayer ? prayer.nextPrayerAt : null; }
    const fastHours = fajr && maghrib ? ((maghrib - fajr) / 3600000) : null;
    return (
        <div className={cls} style={style} onClick={() => go('/prayer')}>
            <div className="wv-label"><Moon size={14} /> رمضان — اليوم {formatDigits(st.fastingDay, digits)}</div>
            <div className="wv-sub">العدّ التنازلي لـ{label}</div>
            <Countdown atMs={target} big digits={digits} />
            {fastHours ? <div className="wv-sub">مدة الصيام اليوم {formatDigits(Math.round(fastHours * 10) / 10, digits)} ساعة</div> : null}
        </div>
    );
}

/* ---------- smart widget: inner content by resolved kind ---------- */
function SmartWidget(props) {
    const { prayer, calendar, ayah, asma, dhikr, khatmahPlan, config, cls, style, digits, go, smartRules, onWirdDone } = props;
    const h = getHijriParts(new Date());
    const { kind, segment } = resolveSmartWidget({ now: new Date(), prayer, hijriMonth: h ? h.month : 0, rules: smartRules });
    const label = { 'adhkar-morning': 'أذكار الصباح', 'adhkar-evening': 'أذكار المساء', 'ayah-day': 'آية اليوم', 'asma-day': 'اسم اليوم', kahf: 'تذكير الجمعة', 'ramadan-countdown': 'عدّاد رمضان', 'khatmah-progress': 'متابعة الختمة' }[kind] || 'رُكن';
    const progress = khatmahWidgetProgress(khatmahPlan);
    return (
        <div className={cls} style={style} onClick={() => go('/prayer')}>
            <div className="wv-label"><Sparkles size={14} /> الويدجت الذكي — {label}</div>
            {kind === 'ayah-day' && ayah ? <div className="wv-ayah-text">{ayah.text}</div> : null}
            {kind === 'ayah-day' && ayah ? <div className="wv-sub">{ayah.ref}</div> : null}
            {(kind === 'adhkar-morning' || kind === 'adhkar-evening') && dhikr ? (
                <>
                    <div className="wv-dhikr-text">{dhikr.text}</div>
                    <div className="wv-sub">{dhikr.title || ''}</div>
                </>
            ) : null}
            {kind === 'asma-day' && asma ? (
                <>
                    <div className="wv-hero-name" style={{ fontFamily: 'var(--font-quran, serif)' }}>{asma.name}</div>
                    <div className="wv-sub">{asma.transliteration}</div>
                </>
            ) : null}
            {kind === 'kahf' ? (
                <>
                    <div className="wv-hero-name" style={{ fontSize: 20 }}>سورة الكهف</div>
                    <div className="wv-sub">اليوم جمعة — لا تنسَ قراءة سورة الكهف</div>
                </>
            ) : null}
            {kind === 'ramadan-countdown' ? <RamadanWidget prayer={prayer} config={config} cls="" style={{}} go={go} digits={digits} /> : null}
            {kind === 'khatmah-progress' && progress ? (
                <>
                    <Ring percent={progress.percent} label={`${formatDigits(progress.percent, digits)}٪`} sub="من الختمة" />
                    <div className="wv-sub">الصفحة {formatDigits(progress.currentPage, digits)} · متبقٍ {formatDigits(progress.pagesLeft, digits)} صفحة</div>
                </>
            ) : null}
            {kind === 'khatmah-progress' && !progress ? <div className="wv-sub">لا توجد خطة ختمة بعد</div> : null}
            <div className="wv-sub" style={{ marginTop: 8 }}>الفترة الحالية: {segment === 'ramadan' ? 'رمضان' : segment === 'friday' ? 'صباح الجمعة' : segment}</div>
        </div>
    );
}

