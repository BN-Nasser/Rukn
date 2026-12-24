import React, { useEffect, useMemo, useState } from 'react';
import {
    ScrollText, BookOpen, Landmark, BrainCircuit,
    BookOpenCheck, BookmarkCheck, Target, Hand, BookOpenText, Radio, Mic2, CreditCard,
    Flame, TrendingUp, TrendingDown, CalendarDays, MapPin, Sunrise, Sunset, MoonStar, Sparkles,
    Pencil, Check, Eye, EyeOff, RotateCcw, GripVertical,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import {
    phaseForTime, toArabicDigits, formatPrayerTimeAr, periodForTime,
    greetingForPeriod, periodOverrideFromHash, simulatedNowForPeriod, PERIOD_KEYS,
} from '../lib/day-phase';
import { formatCountdown, remainingSeconds } from '../lib/prayer-countdown';
import { useSettings } from '../lib/hooks';
import {
    HOME_CARDS, normalizeHomeLayout, homeLayoutReducer,
} from '../lib/home-layout';
import DailyShareCard from '../components/DailyShareCard';
import WirdUndoControl from '../components/WirdUndoControl';
import WirdFirstAyah from '../components/WirdFirstAyah';
import { navigate } from '../lib/router';
import PremiumHeader from '../components/PremiumHeader';
import { normalizeHomeHero } from '../lib/home-hero';
import {
    loadState, saveState, completeWird, undoLastWirdInState, flexibleWird,
    juzOfPage, expectedFinishDate,
} from '../lib/khatmah';
import { createMushaf } from '../lib/mushaf-qcf';
import { buildKhatmaCard, surahNamesFromQuran, ayahTextsFromQuran } from '../lib/khatma-card';
import { loadReaderState } from '../lib/reader-state';

/* «تصفح التطبيق» icon grid: OPT-IN only (Settings ← المظهر ← أقسام
 * الرئيسية), hidden by default at Mohamed's request, and none of the
 * six removed shortcut cards (الورد الحالي/التسبيح/القبلة/حصن
 * المسلم/أوقات الصلاة/الأذكار) is in it. Differentiated icons + a
 * purpose hint per card, every icon gold. */
const QUICK = [
    { to: '/quran', label: 'المصحف', hint: 'تصفح السور والقراءة', icon: BookOpen },
    { to: '/khatmah', label: 'الختمة', hint: 'الخطة والتقدم الكلي', icon: Target },
    { to: '/tafseer', label: 'التفسير الميسر', hint: 'معاني الآيات', icon: BookOpenText },
    { to: '/khutbah', label: 'الخطب', hint: 'خطب مكتوبة', icon: ScrollText },
    { to: '/fatwas', label: 'الفتاوى', hint: 'أسئلة وأجوبة', icon: BookOpenCheck },
    { to: '/history', label: 'التاريخ', hint: 'أحداث وسير', icon: Landmark },
    { to: '/questions', label: 'أسئلة إسلامية', hint: 'اختبر معلوماتك', icon: BrainCircuit },
    { to: '/reciters', label: 'القراء', hint: 'تلاوات صوتية', icon: Mic2 },
    { to: '/quran-cards', label: 'بطاقات القرآن', hint: 'آيات مصممة', icon: CreditCard },
    { to: '/radio', label: 'الراديو', hint: 'إذاعات قرآنية', icon: Radio },
];

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');



/* Khatma progress ring (brief §3.5): gold-gradient arc, Arabic-Indic
 * percent in the middle, pages read / remaining under it. */
function KhatmaRing({ percent, read, remaining }) {
    const r = 56;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    return (
        <div className="khatma-ring" role="img" aria-label={`أنجزت ${fmt(pct)}٪ من الختمة`}>
            <svg viewBox="0 0 132 132" aria-hidden="true">
                <defs>
                    <linearGradient id="kr-grad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" style={{ stopColor: 'var(--gold-2)' }} />
                        <stop offset="55%" style={{ stopColor: 'var(--gold)' }} />
                        <stop offset="100%" style={{ stopColor: 'var(--accent)' }} />
                    </linearGradient>
                </defs>
                <circle className="kr-track" cx="66" cy="66" r={r} />
                <circle
                    className="kr-arc" cx="66" cy="66" r={r}
                    strokeDasharray={c}
                    strokeDashoffset={c - (pct / 100) * c}
                />
            </svg>
            <div className="kr-center">
                <span className="kr-pct">{fmt(pct)}٪</span>
                <span className="kr-cap">من الختمة</span>
            </div>
            <span className="sr-only">قرأت {fmt(read)} صفحة وبقي {fmt(remaining)} صفحة</span>
        </div>
    );
}

/* The whole khatma card opens the detailed khatma tab; inner buttons
 * (read wird, wird details) keep their own destinations. */
const openKhatmah = (e) => {
    if (e.target.closest('button')) return;
    navigate('/khatmah');
};
const khatmahCardProps = {
    onClick: openKhatmah,
    role: 'link',
    tabIndex: 0,
    title: 'افتح صفحة الختمة المفصلة',
    style: { cursor: 'pointer' },
    /* Enter on an inner button (e.g. «تراجع عن آخر ورد» beside the
     * wird details) must activate that button, not open the khatma
     * page — same guard as the click handler. */
    onKeyDown: (e) => {
        if (e.key !== 'Enter' || e.target.closest('button')) return;
        navigate('/khatmah');
    },
};

const PRAYER_NAMES = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const PRAYER_ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/* Next prayer integrated directly into the main hero frame
 * (Mohamed's latest instruction): NO separate card, rectangle or
 * frame around it — «الصلاة التالية» top-start, «كل المواقيت» pill
 * top-end, big next-prayer name + time, «المتبقي» live countdown,
 * then today's five times as outlined pill chips (next chip
 * highlighted), all sitting on the dynamic period scene itself.
 * No side «مواقيت اليوم» list panel, no interval progress bar, no
 * home search bar, no hero picker, no shortcuts. No location yet
 * -> an honest CTA to the prayer page instead of invented times.
 * All numerals Arabic-Indic. */
function NextPrayerPanel({ prayer, loaded, nowBase }) {
    /* nowBase: simulated "now" for the period preview override — the
     * countdown still ticks live from that base. */
    const [tick, setTick] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setTick(Date.now()), 1000);
        return () => clearInterval(id);
    }, []);
    const [mountedAt] = useState(() => Date.now());
    const now = nowBase ? nowBase + (tick - mountedAt) : tick;
    const head = (
        <div className="hnp-head">
            <span className="hnp-label">الصلاة التالية</span>
            <button type="button" className="hnp-all" onClick={() => navigate('/prayer')}>كل المواقيت</button>
        </div>
    );
    if (!loaded) {
        return <div className="home-next-prayer" aria-busy="true">{head}<span className="hnp-wait">جارٍ حساب المواقيت…</span></div>;
    }
    if (!prayer || prayer.error || !prayer.nextPrayerAt) {
        return (
            <div className="home-next-prayer">
                {head}
                <span className="hnp-wait">حدّد موقعك مرة واحدة وستظهر هنا الصلاة التالية والعد التنازلي لها ومواقيت اليوم كاملة</span>
                <button className="btn btn-outline-gold" onClick={() => navigate('/prayer')}>
                    <MapPin size={16} /> تحديد الموقع والمواقيت
                </button>
            </div>
        );
    }
    const rem = remainingSeconds(prayer.nextPrayerAt, now);
    const countdown = rem == null ? '—' : toArabicDigits(formatCountdown(rem).text);
    /* Highlighted chip = next of the five chip prayers. When the next
     * event is sunrise (not a chip), the following prayer (dhuhr) is
     * highlighted, as in the reference; after isha, fajr. */
    const instants = prayer.instants || {};
    const nextChip = PRAYER_ORDER.find((k) => Number(instants[k]) > now)
        || (PRAYER_ORDER.includes(prayer.nextPrayer) ? prayer.nextPrayer : 'fajr');
    return (
        <div className="home-next-prayer">
            {head}
            <div className="hnp-main">
                <span className="hnp-name">{PRAYER_NAMES[prayer.nextPrayer] || '—'}</span>
                <span className="hnp-time">{formatPrayerTimeAr(prayer[prayer.nextPrayer])}</span>
            </div>
            <div className="hnp-count">المتبقي <b dir="ltr">{countdown}</b></div>
            <ul className="hnp-today" aria-label="مواقيت صلوات اليوم">
                {PRAYER_ORDER.map((k) => (
                    <li key={k} className={`hnp-chip${k === nextChip ? ' on' : ''}`}
                        aria-current={k === nextChip ? 'true' : undefined}>
                        <span>{PRAYER_NAMES[k]}</span>
                        <b>{formatPrayerTimeAr(prayer[k])}</b>
                    </li>
                ))}
            </ul>
        </div>
    );
}


const juzLabel = (w) => `الجزء ${fmt(w.juzStart)}${w.juzEnd !== w.juzStart ? ` إلى ${fmt(w.juzEnd)}` : ''}`;
const finishLabel = (plan) => {
    const iso = expectedFinishDate(plan);
    if (!iso) return '';
    const d = new Date(`${iso}T12:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    return toArabicDigits(d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }));
};

/* «كارت الختمة الحالية» (Mohamed, 2026-12-24): the current khatma
 * and today's wird as one premium card in Rukn's charcoal-amber
 * identity (feature tokens, so every theme recolors it — light
 * included). Today's wird range is exact: from surah/ayah/page to
 * surah/ayah/page, from lib/khatma-card over the mushaf page index.
 * «اقرأ الورد» opens the reader at the wird; «أتممت القراءة» wires
 * completeWird with an undo. Behind/ahead, previous/upcoming awrad
 * and tomorrow's start are real plan data, never invented. */
const epLabel = (x) => (x
    ? `${x.surahName ? `سورة ${x.surahName}` : `سورة ${fmt(x.surah)}`}${x.ayah ? ` · الآية ${fmt(x.ayah)}` : ''} · صفحة ${fmt(x.page)}`
    : '—');

function CurrentWirdCard() {
    const [state, setState] = useState(() => loadState());
    const [index, setIndex] = useState(null);
    const [note, setNote] = useState('');
    useEffect(() => { saveState(state); }, [state]);
    useEffect(() => {
        let live = true;
        Promise.all([
            bridge.data('mushaf-qcf').catch(() => null),
            bridge.data('quran').catch(() => []),
        ]).then(([mushafData, quranRows]) => {
            if (live) {
                setIndex({
                    mushaf: mushafData ? createMushaf(mushafData) : null,
                    surahNames: surahNamesFromQuran(quranRows),
                    ayahTexts: ayahTextsFromQuran(quranRows),
                });
            }
        }).catch(() => {});
        return () => { live = false; };
    }, []);
    const plan = state.plan;
    const card = useMemo(
        () => buildKhatmaCard(plan, index || {}),
        [plan, index],
    );

    if (!plan) {
        return (
            <div className="wird-hero mb-24 home-wird-card home-khatma-card" {...khatmahCardProps}>
                <div className="home-wird-head">
                    <div>
                        <div className="hkc-eyebrow">الختمة الحالية</div>
                        <div className="home-wird-title">ابدأ ختمتك الأولى</div>
                        <div className="text-2 home-wird-sub">وسيظهر هنا ورد اليوم من السورة والآية والصفحة، وتقدم ختمتك، وورد بكرة — كل يوم</div>
                    </div>
                    <button className="btn btn-primary" onClick={() => navigate('/khatmah')}>ابدأ ختمة جديدة</button>
                </div>
                <div className="home-plan-grid" aria-label="خطط ختمة جاهزة">
                    {[
                        ['جزء يومياً', 'تختم في ٣٠ يوماً', '٢٠ صفحة كل يوم'],
                        ['حزب يومياً', 'تختم في ٦٠ يوماً', '١٠ صفحات كل يوم'],
                        ['ربع حزب يومياً', 'تختم في ٢٤٠ يوماً', 'صفحتان ونصف كل يوم'],
                    ].map(([name, span, pages]) => (
                        <button key={name} type="button" className="home-plan-card" onClick={() => navigate('/khatmah')}>
                            <b>{name}</b><span>{span}</span><small>{pages}</small>
                        </button>
                    ))}
                </div>
            </div>
        );
    }

    const t = card.today;
    const scheduleLine = card.completed ? null
        : card.schedule === 'ahead'
            ? { cls: 'ahead', icon: <TrendingUp size={16} />, text: `سابق لختمتك بـ ${fmt(card.aheadDays)} يوماً` }
            : card.schedule === 'behind'
                ? { cls: 'behind', icon: <TrendingDown size={16} />, text: `متأخر عن ختمتك بـ ${fmt(card.behindDays)} يوماً` }
                : { cls: 'on-time', icon: <CalendarDays size={16} />, text: 'على موعد ختمتك تماماً' };
    const finish = finishLabel(plan);
    /* Flexible wird: no daily cap — completing offers the next wird
     * immediately, again and again. Undo reverts the last completion
     * (persisted stack in lib/khatmah, so it survives navigation and
     * restarts, and can be pressed repeatedly). */
    const complete = () => {
        if (!plan) return;
        const next = completeWird(plan);
        setState((s) => (s.plan ? { ...s, plan: completeWird(s.plan) } : s));
        const flex = flexibleWird(next);
        setNote(next.completed
            ? 'مبارك! أتممت الختمة كاملة — ولو ضغطت بالغلط، زر التراجع جنب تفاصيل الورد.'
            : flex.doneToday >= 2
                ? `أحسنت! ده الورد رقم ${fmt(flex.doneToday)} النهارده — سابق وردك بـ ${fmt(flex.extraToday)} يوم. الورد اللي بعده جاهز، كمّل براحتك من غير حد.`
                : 'أتممت ورد اليوم — تقبّل الله. تقدر تقرأ ورد بكرة دلوقتي وتكمل أي عدد من الأوراد النهارده.');
    };
    const undo = () => {
        setState((s) => undoLastWirdInState(s));
        setNote('رجعنا آخر ورد — بقى غير مكتمل زي ما كان. لو غلطت في أكتر من ورد، اضغط زر التراجع جنب تفاصيل الورد تاني.');
    };

    return (
        <div className="wird-hero mb-24 home-wird-card home-khatma-card" {...khatmahCardProps}>
            <div className="home-wird-head">
                <div>
                    <div className="hkc-eyebrow">الختمة الحالية</div>
                    <div className="home-wird-title">
                        {card.completed ? 'مبارك! أتممت الختمة كاملة' : card.planName}
                    </div>
                    <div className="text-2 home-wird-sub">
                        {card.completed
                            ? 'تقبّل الله منك — ابدأ ختمة جديدة لتواصل رحلتك'
                            : 'وردك اليوم وما يبدأ غداً — وتقدر تكمل أي عدد من الأوراد النهارده، من غير حد'}
                    </div>
                </div>
                <div className="hkc-head-chips">
                    {scheduleLine ? (
                        <span className={`chip active home-schedule-chip hkc-schedule ${scheduleLine.cls}`}>
                            {scheduleLine.icon} {scheduleLine.text}
                        </span>
                    ) : null}
                    <span className="chip hkc-streak">
                        <Flame size={15} /> متتالية {fmt(card.streak)} يوم
                    </span>
                </div>
            </div>

            {note ? (
                <div className="hkc-done-note" role="status">
                    <Check size={16} /> {note}
                </div>
            ) : null}

            <div className="hkc-grid">
                <section className="home-wird-panel hkc-wird-panel" aria-label="ورد اليوم">
                    <div className="hkc-wird-head">
                        <div className="home-panel-label"><BookOpenCheck size={16} /> {card.doneToday >= 1 && !card.completed ? 'الورد التالي — كمّل براحتك' : 'ورد اليوم'}</div>
                        <WirdUndoControl undoable={card.undoable} onUndo={undo} />
                    </div>
                    {card.completed || !t ? (
                        <>
                            <div className="home-panel-big">الختمة مكتملة</div>
                            <p className="home-panel-text">أتممت {fmt(card.total)} صفحة. ابدأ ختمة جديدة وسيظهر وردك هنا من جديد.</p>
                            <div className="hkc-actions">
                                <button className="btn btn-primary" onClick={() => navigate('/khatmah')}>ابدأ ختمة جديدة</button>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="hkc-range">
                                <span className="hkc-range-from">من {epLabel(t.from)}</span>
                                <span className="hkc-range-to">إلى {epLabel(t.to)}</span>
                            </div>
                            <WirdFirstAyah firstAyah={t.firstAyah} maxChars={170} variant="home" />
                            <div className="home-panel-chips">
                                <span className="chip active">{juzLabel(t)}</span>
                                <span className="chip">{fmt(t.count)} صفحة في هذا الورد</span>
                                {card.doneToday >= 1 ? (
                                    <span className="chip active">أنجزت اليوم {fmt(card.doneToday)} ورد · {fmt(card.pagesToday)} صفحة</span>
                                ) : (
                                    <span className="chip">{t.leftToday ? `بقي ${fmt(t.leftToday)} صفحة` : 'أتممت ورد اليوم'}</span>
                                )}
                                {card.extraToday >= 1 ? (
                                    <span className="chip active">سابق وردك بـ {fmt(card.extraToday)} يوم</span>
                                ) : null}
                            </div>
                            {card.doneToday >= 1 ? (
                                <div className="hkc-wird-dots" aria-label={`أنجزت ${fmt(card.doneToday)} ورد اليوم، والورد التالي جاهز`}>
                                    {Array.from({ length: Math.min(card.doneToday, 12) }, (_, i) => (
                                        <span key={i} className="hkc-dot done" />
                                    ))}
                                    {card.doneToday > 12 ? <span className="hkc-dot-more">+{fmt(card.doneToday - 12)}</span> : null}
                                    <span className="hkc-dot next" />
                                    <span className="hkc-dots-label">الورد التالي جاهز — من غير حد يومي</span>
                                </div>
                            ) : (
                                <div className="wird-progress" aria-hidden="true">
                                    <div style={{ width: `${t.count ? Math.round((Math.min(t.readToday, t.count) / t.count) * 100) : 0}%` }} />
                                </div>
                            )}
                            <p className="home-panel-text">
                                {card.doneToday >= 1
                                    ? `ده وردك التالي بعد ما أنجزت ${fmt(card.doneToday)} ورد النهارده — اقراه دلوقتي لو حابب، وكل ورد تخلصه هيظهر اللي بعده على طول.`
                                    : `قرأت اليوم ${fmt(Math.min(t.readToday, t.count))} من ${fmt(t.count)} صفحة من وردك${card.schedule === 'behind' ? ' — والورد موسّع قليلاً لتعويض التأخر حتى تعود لموعدك' : ''}`}
                            </p>
                            <div className="hkc-actions">
                                <button className="btn btn-primary btn-lg"
                                    onClick={() => navigate(`/quran/${t.from.surah}?wird=1`)}>
                                    <BookOpenCheck size={17} /> {card.doneToday >= 1 ? 'اقرأ الورد التالي' : 'اقرأ الورد'}
                                </button>
                                <button className="btn btn-outline-gold btn-lg" onClick={complete}>
                                    <Check size={17} /> {card.doneToday >= 1 ? 'أتممت هذا الورد كمان' : 'أتممت القراءة'}
                                </button>
                            </div>
                        </>
                    )}
                </section>

                <section className="home-wird-panel home-khatma-panel" aria-label="تقدم الختمة">
                    <KhatmaRing percent={card.percent} read={card.read} remaining={card.remaining} />
                    <div className="home-khatma-meta">
                        <b>تقدم الختمة {fmt(card.percent)}٪</b>
                        <span>قرأت {fmt(card.read)} من {fmt(card.total)} صفحة — بقي {fmt(card.remaining)} صفحة</span>
                        <div className="wird-progress home-khatma-bar" aria-hidden="true"><div style={{ width: `${card.percent}%` }} /></div>
                        <span className="home-panel-chips">
                            <span className="chip">الأوراد السابقة {fmt(card.previousAwrad)}</span>
                            <span className="chip">القادمة {fmt(card.futureAwrad)}</span>
                            <span className="chip">متتالية {fmt(card.streak)} يوم</span>
                        </span>
                        <span>{finish ? `الانتهاء المتوقع: ${finish}` : 'واصل وردك اليومي لتصل إلى الختمة'}</span>
                    </div>
                </section>
            </div>

            <div className="hkc-foot">
                <span className="hkc-tomorrow">
                    <Sunrise size={16} />
                    {card.tomorrow && card.doneToday >= 1 ? (
                        <>الورد اللي بعد التالي — يبدأ من {epLabel(card.tomorrow.from)} ({juzLabel(card.tomorrow)} · {fmt(card.tomorrow.count)} صفحة)، وتقدر توصله النهارده برضه</>
                    ) : card.tomorrow ? (
                        <>ورد بكرة — يبدأ غداً من {epLabel(card.tomorrow.from)} ({juzLabel(card.tomorrow)} · {fmt(card.tomorrow.count)} صفحة) — أو اقراه النهارده بعد ورد اليوم</>
                    ) : card.completed ? (
                        <>ورد بكرة — يبدأ غداً مع ختمتك الجديدة بإذن الله</>
                    ) : (
                        <>ورد بكرة — يبدأ غداً بعد إتمام الختمة اليوم بإذن الله</>
                    )}
                </span>
                <span className="hkc-foot-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/wird')}>تفاصيل الورد</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/khatmah')}>صفحة الختمة</button>
                </span>
            </div>
        </div>
    );
}

/* Adhkar of the time: morning after fajr, evening from maghrib,
 * sleeping late at night — tied to the prayer instants when a
 * location is set (phaseForTime), hour fallback otherwise. Counts
 * come from the bundled azkar dataset, never invented. */
const ADHKAR_TIME = {
    morning: { key: 'morning', label: 'أذكار الصباح', icon: Sunrise, hint: 'وقت أذكار الصباح — ابدأ يومك بها' },
    evening: { key: 'evening', label: 'أذكار المساء', icon: Sunset, hint: 'وقت أذكار المساء — اختم يومك بها' },
    sleeping: { key: 'sleeping', label: 'أذكار النوم', icon: MoonStar, hint: 'وقت أذكار النوم قبل أن تنام' },
};
function adhkarTimeFor(nowMs, instants) {
    const phase = phaseForTime(nowMs, instants);
    const hour = new Date(nowMs).getHours();
    if (phase === 'fajr') return ADHKAR_TIME.morning;
    if (phase === 'duha') return hour < 12 ? ADHKAR_TIME.morning : ADHKAR_TIME.evening;
    if (phase === 'maghrib') return ADHKAR_TIME.evening;
    return hour >= 22 || hour < 3 ? ADHKAR_TIME.sleeping : ADHKAR_TIME.evening;
}

function TodayRow({ prayer }) {
    const [azkar, setAzkar] = useState(null);
    useEffect(() => {
        let live = true;
        bridge.data('azkar').then((a) => { if (live) setAzkar(Array.isArray(a) ? a : []); }).catch(() => { if (live) setAzkar([]); });
        return () => { live = false; };
    }, []);
    const now = adhkarTimeFor(Date.now(), prayer && prayer.instants);
    const NowIcon = now.icon;
    const catOf = (key) => (azkar || []).find((c) => c.key === key);
    const nowCat = catOf(now.key);
    const nowCount = nowCat && Array.isArray(nowCat.array) ? nowCat.array.length : null;
    const reader = loadReaderState();
    const readerPct = Math.max(0, Math.min(100, Math.round((reader.page / 604) * 100)));

    return (
        <div className="home-today-grid">
            <section className="card home-today-card" aria-label="أذكار الوقت">
                <div className="home-panel-label"><Sparkles size={16} /> أذكار الوقت</div>
                <div className="home-panel-big"><NowIcon size={24} color="var(--gold)" /> {now.label}</div>
                <p className="home-panel-text">
                    {now.hint}{nowCount != null ? ` — ${fmt(nowCount)} ذكراً في هذه المجموعة` : ''}.
                </p>
                <div className="home-panel-chips">
                    {['morning', 'evening', 'sleeping', 'prayer'].map((key) => {
                        const cat = catOf(key);
                        if (!cat) return null;
                        return (
                            <button key={key} type="button" className={`chip home-adhkar-chip${key === now.key ? ' active' : ''}`}
                                onClick={() => navigate(`/adhkar?cat=${key}`)}>
                                {cat.category} · {fmt((cat.array || []).length)}
                            </button>
                        );
                    })}
                </div>
                <button className="btn btn-outline-gold home-panel-cta" onClick={() => navigate(`/adhkar?cat=${now.key}`)}>
                    <Hand size={16} /> ابدأ {now.label}
                </button>
            </section>

            <section className="card home-today-card" aria-label="متابعة القراءة">
                <div className="home-panel-label"><BookOpen size={16} /> متابعة القراءة</div>
                <div className="home-panel-big">آخر موضع: صفحة {fmt(reader.page)}</div>
                <p className="home-panel-text">
                    الجزء {fmt(juzOfPage(reader.page))} من المصحف — أكمل من حيث توقفت،
                    فقد وصلت إلى {fmt(readerPct)}٪ من صفحات المصحف.
                </p>
                <div className="wird-progress home-reader-bar" aria-hidden="true"><div style={{ width: `${readerPct}%` }} /></div>
                <div className="row home-continue-actions">
                    <button className="btn btn-outline-gold home-panel-cta" onClick={() => navigate(`/quran/${reader.surah}`)}>
                        <BookOpenCheck size={16} /> أكمل من صفحة {fmt(reader.page)}
                    </button>
                    <button className="btn btn-ghost" onClick={() => navigate('/quran')}>فهرس السور</button>
                </div>
            </section>
        </div>
    );
}

export default function Home() {
    const { settings, setSetting } = useSettings();
    const [editing, setEditing] = useState(false);
    const [prayer, setPrayer] = useState(null);
    const [prayerLoaded, setPrayerLoaded] = useState(false);
    useEffect(() => {
        let live = true;
        bridge.prayer()
            .then((d) => { if (live) { setPrayer(d && !d.error ? d : null); setPrayerLoaded(true); } })
            .catch(() => { if (live) setPrayerLoaded(true); });
        return () => { live = false; };
    }, []);
    const [dragId, setDragId] = useState(null);
    const layout = normalizeHomeLayout(settings && settings.home_layout);

    /* Dynamic hero: the prayer period (fajr/sunrise/dhuhr/asr/
     * maghrib/isha) drives the hero sky, greeting and pill, tied to
     * the computed instants; re-checked every 30s so the hero turns
     * over as each prayer time enters, without a reload.
     * `#/?period=fajr` pins one period for preview/screenshots. */
    const [clock, setClock] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setClock(Date.now()), 30000);
        return () => clearInterval(id);
    }, []);
    const instants = prayer && prayer.instants;
    const override = periodOverrideFromHash(window.location.hash);
    const period = override || periodForTime(clock, instants);
    const simNow = override ? simulatedNowForPeriod(override, instants) : null;
    /* With the preview override the next-prayer block follows the
     * simulated moment too (next event after the period starts), so
     * greeting, scene, block and countdown all agree. */
    const heroPrayer = (() => {
        if (!simNow || !prayer) return prayer;
        const idx = PERIOD_KEYS.indexOf(override);
        const nextKey = PERIOD_KEYS[(idx + 1) % PERIOD_KEYS.length];
        const nextAt = nextKey === 'fajr'
            ? Number(instants.fajr) + 24 * 3600 * 1000
            : Number(instants[nextKey]);
        return { ...prayer, nextPrayer: nextKey, nextPrayerAt: nextAt };
    })();

    const applyLayout = (action) => setSetting('home_layout', homeLayoutReducer(layout, action));

    /* Default home = purposeful daily sections only. «تصفح التطبيق»
     * renders solely when the user switches it on in Settings
     * (home_layout opt-in, hidden by default). */
    const cardBodies = {
        wird: <CurrentWirdCard />,
        today: <TodayRow prayer={prayer} />,
        day: (
            <div className="card mb-24 home-day-card">
                <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontWeight: 900, fontSize: 16 }}>بطاقة اليوم</div>
                    <div className="text-2" style={{ fontSize: 14, fontWeight: 700, marginTop: 3, lineHeight: 1.8 }}>
                        صلاتك التالية وأذكارك ووردك في صورة واحدة أنيقة للمشاركة
                    </div>
                </div>
                <div className="home-plan-chips" aria-label="محتويات بطاقة اليوم">
                    <span className="chip">الصلاة التالية</span>
                    <span className="chip">أذكار الصباح والمساء</span>
                    <span className="chip">ورد الختمة</span>
                    <span className="chip">التاريخ الهجري</span>
                </div>
                <DailyShareCard className="btn btn-outline-gold" />
            </div>
        ),
        browse: (
            <div className="mb-24">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>تصفح التطبيق</h2>
                <div className="grid home-quick-grid">
                    {QUICK.map((it) => {
                        const Icon = it.icon;
                        return (
                            <button key={it.to} className="card card-hover home-quick-card" onClick={() => navigate(it.to)}>
                                <div className="home-quick-ico">
                                    <Icon size={21} />
                                </div>
                                <span style={{ fontWeight: 800, fontSize: 15 }}>{it.label}</span>
                                <span className="home-quick-hint">{it.hint}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        ),
    };

    return (
        <div className="page">
            <PremiumHeader
                title={greetingForPeriod(period)}
                period={period}
                subtitle="رُكنك اليومي للقرآن والذكر والصلاة"
                heroBg={normalizeHomeHero(settings && settings.home_hero_bg)}
                heroLight={Boolean(settings && ['light', 'sand', 'ivory-mushaf', 'desert-terracotta'].includes(settings.theme_name))}
                mainExtra={(
                    <div className="ph-quick">
                        <button type="button" className="btn btn-outline-gold btn-sm" onClick={() => navigate('/adhkar')}>
                            <Hand size={15} /> أذكار اليوم
                        </button>
                        <button type="button" className="btn btn-outline-gold btn-sm" onClick={() => navigate('/wird')}>
                            <BookmarkCheck size={15} /> ورد اليوم
                        </button>
                    </div>
                )}
            >
                <NextPrayerPanel prayer={heroPrayer} loaded={prayerLoaded} nowBase={simNow} />
            </PremiumHeader>
            <div className="row-between home-edit-bar">
                <span className="text-muted" style={{ fontSize: 13.5, fontWeight: 800 }}>
                    {editing ? 'اسحب الأقسام لترتيبها، أو أخفِ ما لا تريده — التصفح يُفعَّل من الإعدادات' : 'صلاتك ووردك وأذكار وقتك — رتّب الرئيسية كما تحب'}
                </span>
                <div className="row" style={{ gap: 8 }}>
                    {editing ? (
                        <button className="btn btn-ghost btn-sm" onClick={() => applyLayout({ type: 'reset' })}>
                            <RotateCcw size={14} /> إعادة الافتراضي
                        </button>
                    ) : null}
                    <button className={`btn btn-sm ${editing ? 'btn-outline-gold' : 'btn-ghost'}`}
                        aria-pressed={editing} onClick={() => setEditing((e) => !e)}>
                        {editing ? <Check size={14} /> : <Pencil size={14} />}
                        {editing ? 'تم' : 'تخصيص الرئيسية'}
                    </button>
                </div>
            </div>

            {layout.order.map((id) => {
                const hidden = layout.hidden.includes(id);
                if (hidden && !editing) return null;
                const label = (HOME_CARDS.find((c) => c.id === id) || {}).label || id;
                return (
                    <div key={id}
                        className={`home-card-wrap ${editing ? 'editing' : ''} ${hidden ? 'is-hidden' : ''} ${dragId === id ? 'dragging' : ''}`}
                        draggable={editing}
                        onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = 'move'; }}
                        onDragEnd={() => setDragId(null)}
                        onDragOver={(e) => { if (editing && dragId && dragId !== id) e.preventDefault(); }}
                        onDrop={(e) => {
                            e.preventDefault();
                            if (dragId && dragId !== id) {
                                applyLayout({ type: 'move', id: dragId, toIndex: layout.order.indexOf(id) });
                            }
                            setDragId(null);
                        }}>
                        {editing ? (
                            <div className="home-card-tools">
                                <span className="row" style={{ gap: 6, fontWeight: 900, fontSize: 13 }}>
                                    <GripVertical size={16} color="var(--accent)" /> {label}
                                    {hidden ? <span className="badge off">مخفية</span> : null}
                                </span>
                                <div className="row" style={{ gap: 6 }}>
                                    <button className="btn btn-ghost btn-sm" aria-label={`تحريك ${label} لأعلى`}
                                        onClick={() => applyLayout({ type: 'moveBy', id, delta: -1 })}>↑</button>
                                    <button className="btn btn-ghost btn-sm" aria-label={`تحريك ${label} لأسفل`}
                                        onClick={() => applyLayout({ type: 'moveBy', id, delta: 1 })}>↓</button>
                                    <button className="btn btn-ghost btn-sm" aria-pressed={hidden}
                                        onClick={() => applyLayout({ type: 'toggleHidden', id })}>
                                        {hidden ? <Eye size={14} /> : <EyeOff size={14} />}
                                        {hidden ? 'إظهار' : 'إخفاء'}
                                    </button>
                                </div>
                            </div>
                        ) : null}
                        {hidden
                            ? <div className="card home-hidden-note">قسم «{label}» مخفي — أظهره من هنا أو من الإعدادات ← المظهر ← أقسام الرئيسية</div>
                            : cardBodies[id]}
                    </div>
                );
            })}
        </div>
    );
}
