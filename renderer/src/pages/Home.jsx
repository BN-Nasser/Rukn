import React, { useEffect, useMemo, useState } from 'react';
import {
    Search, ScrollText, BookOpen, Landmark, BrainCircuit,
    BookOpenCheck, BookmarkCheck, Target, Hand, ShieldCheck, Clock, BookOpenText, Radio, Mic2, CreditCard,
    Flame, TrendingUp, TrendingDown, CalendarDays, MapPin,
    Pencil, Check, Eye, EyeOff, RotateCcw, GripVertical, Palette,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { greetingForTime, toArabicDigits, formatPrayerTimeAr } from '../lib/day-phase';
import { formatCountdown, remainingSeconds } from '../lib/prayer-countdown';
import { useSettings } from '../lib/hooks';
import {
    HOME_CARDS, normalizeHomeLayout, homeLayoutReducer,
} from '../lib/home-layout';
import DailyShareCard from '../components/DailyShareCard';
import { navigate } from '../lib/router';
import PremiumHeader from '../components/PremiumHeader';
import { HeroBackgroundPicker } from '../components/HeroScenes';
import { normalizeHomeHero } from '../lib/home-hero';
import {
    loadState, saveState, todaysWird, wirdStats, homeProgress,
    percentComplete, remainingPages, surahOfPage,
} from '../lib/khatmah';

/* Differentiated icons + a purpose hint per card (المصحف/الورد/الختمة
 * no longer share one icon), and every icon is gold — purple/blue/
 * orange broke the identity (home critique). */
const QUICK = [
    { to: '/quran', label: 'المصحف', hint: 'تصفح السور والقراءة', icon: BookOpen },
    { to: '/wird', label: 'الورد الحالي', hint: 'ورد اليوم وتقدمه', icon: BookmarkCheck },
    { to: '/khatmah', label: 'الختمة', hint: 'الخطة والتقدم الكلي', icon: Target },
    { to: '/tafseer', label: 'التفسير الميسر', hint: 'معاني الآيات', icon: BookOpenText },
    { to: '/khutbah', label: 'الخطب', hint: 'خطب مكتوبة', icon: ScrollText },
    { to: '/fatwas', label: 'الفتاوى', hint: 'أسئلة وأجوبة', icon: BookOpenCheck },
    { to: '/history', label: 'التاريخ', hint: 'أحداث وسير', icon: Landmark },
    { to: '/questions', label: 'أسئلة إسلامية', hint: 'اختبر معلوماتك', icon: BrainCircuit },
    { to: '/adhkar', label: 'الأذكار', hint: 'صباح ومساء', icon: Hand },
    { to: '/reciters', label: 'القراء', hint: 'تلاوات صوتية', icon: Mic2 },
    { to: '/quran-cards', label: 'بطاقات القرآن', hint: 'آيات مصممة', icon: CreditCard },
    { to: '/radio', label: 'الراديو', hint: 'إذاعات قرآنية', icon: Radio },
    { to: '/hisn', label: 'حصن المسلم', hint: 'أدعية يومية', icon: ShieldCheck },
    { to: '/prayer', label: 'أوقات الصلاة', hint: 'المواقيت والعد التنازلي', icon: Clock },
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
                        <stop offset="0%" stopColor="#f5dd9a" />
                        <stop offset="55%" stopColor="#e7c46a" />
                        <stop offset="100%" stopColor="#a8842c" />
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
    onKeyDown: (e) => { if (e.key === 'Enter') navigate('/khatmah'); },
};

const PRAYER_NAMES = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const PRAYER_ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/* Next prayer inside the top hero card (home critique): name, adhan
 * time and a live remaining countdown fill the hero void; today's five
 * times sit under it, the next one highlighted. No location yet ->
 * an honest CTA to the prayer page instead of invented times.
 * All numerals Arabic-Indic, matching the date line. */
function NextPrayerPanel({ prayer, loaded }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, []);
    if (!loaded) {
        return <div className="home-next-prayer" aria-busy="true"><span className="hnp-label">الصلاة التالية</span><span className="hnp-wait">جارٍ حساب المواقيت…</span></div>;
    }
    if (!prayer || prayer.error || !prayer.nextPrayerAt) {
        return (
            <div className="home-next-prayer">
                <span className="hnp-label">الصلاة التالية</span>
                <span className="hnp-wait">حدّد موقعك مرة واحدة وستظهر هنا الصلاة التالية والعد التنازلي لها ومواقيت اليوم كاملة</span>
                <button className="btn btn-outline-gold" onClick={() => navigate('/prayer')}>
                    <MapPin size={16} /> تحديد الموقع والمواقيت
                </button>
            </div>
        );
    }
    const rem = remainingSeconds(prayer.nextPrayerAt, now);
    const countdown = rem == null ? '—' : toArabicDigits(formatCountdown(rem).text);
    /* Progress through the current prayer interval (previous adhan ->
     * next adhan) so the middle of the hero carries live, useful
     * information instead of empty space. */
    const instants = prayer.instants || {};
    const prevAt = PRAYER_ORDER.map((k) => Number(instants[k]))
        .filter((t) => Number.isFinite(t) && t <= now)
        .sort((a, b) => b - a)[0];
    const span = prevAt && prayer.nextPrayerAt > prevAt ? prayer.nextPrayerAt - prevAt : null;
    const pct = span ? Math.max(0, Math.min(100, Math.round(((now - prevAt) / span) * 100))) : null;
    return (
        <div className="home-next-prayer">
            <div className="hnp-head">
                <span className="hnp-label">الصلاة التالية</span>
                <button className="btn btn-outline-gold btn-sm" onClick={() => navigate('/prayer')}>كل المواقيت</button>
            </div>
            <div className="hnp-main">
                <span className="hnp-name">{PRAYER_NAMES[prayer.nextPrayer] || '—'}</span>
                <span className="hnp-time">{formatPrayerTimeAr(prayer[prayer.nextPrayer])}</span>
            </div>
            <div className="hnp-count">المتبقي على الأذان <b dir="ltr">{countdown}</b></div>
            {pct != null ? (
                <div className="hnp-progress" role="img" aria-label={`انقضى ${toArabicDigits(pct)}٪ من الوقت منذ الصلاة السابقة`}>
                    <div className="hnp-progress-bar"><span style={{ width: `${pct}%` }} /></div>
                    <span className="hnp-progress-cap">انقضى {toArabicDigits(pct)}٪ منذ الصلاة السابقة</span>
                </div>
            ) : null}
        </div>
    );
}

/* Today's five times as their own hero column (the next one
 * highlighted) — the third balanced zone of the hero, replacing the
 * old chip row that left the hero middle empty. */
function TodayTimesPanel({ prayer, loaded }) {
    if (!loaded || !prayer || prayer.error || !prayer.nextPrayerAt) {
        return (
            <div className="home-today-times" aria-hidden={!loaded}>
                <span className="htt-title">مواقيت اليوم</span>
                <span className="hnp-wait">{loaded ? 'ستظهر هنا بعد تحديد الموقع' : 'جارٍ حساب المواقيت…'}</span>
            </div>
        );
    }
    return (
        <div className="home-today-times">
            <span className="htt-title">مواقيت اليوم</span>
            <ul className="htt-list" aria-label="مواقيت اليوم">
                {PRAYER_ORDER.map((k) => (
                    <li key={k} className={`htt-row${k === prayer.nextPrayer ? ' on' : ''}`}>
                        <span>{PRAYER_NAMES[k]}</span>
                        <b>{formatPrayerTimeAr(prayer[k])}</b>
                    </li>
                ))}
            </ul>
        </div>
    );
}


function CurrentWirdCard() {
    const [state, setState] = useState(() => loadState());
    useEffect(() => { saveState(state); }, [state]);
    const plan = state.plan;
    const wird = useMemo(() => todaysWird(plan), [plan]);
    const stats = useMemo(() => wirdStats(plan), [plan]);

    if (!plan) {
        return (
            <div className="wird-hero mb-24" {...khatmahCardProps}>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                        <div style={{ fontSize: 17, fontWeight: 900 }}>الورد الحالي</div>
                        <div className="text-2" style={{ fontSize: 14, marginTop: 4 }}>ابدأ ختمتك الأولى — اختر من أين تبدأ وكم تقرأ كل يوم</div>
                    </div>
                    <div className="home-plan-chips" aria-label="خطط ختمة جاهزة">
                        <span className="chip">جزء يومياً · تختم في ٣٠ يوماً</span>
                        <span className="chip">حزب يومياً · تختم في ٦٠ يوماً</span>
                        <span className="chip">ربع حزب · تختم في ٢٤٠ يوماً</span>
                    </div>
                    <button className="btn btn-primary" onClick={() => navigate('/khatmah')}>ابدأ ختمة جديدة</button>
                </div>
            </div>
        );
    }

    if (wird.done) {
        const hp = homeProgress(plan);
        return (
            <div className="wird-hero mb-24" {...khatmahCardProps}>
                <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--gold)' }}>مبارك! أتممت الختمة كاملة</div>
                <div className="text-2" style={{ fontSize: 14, marginTop: 4 }}>تقبّل الله منك — ابدأ ختمة جديدة لتواصل رحلتك</div>
                {hp ? (
                    <div style={{ marginTop: 16 }}>
                        <div className="row-between" style={{ marginBottom: 8 }}>
                            <span style={{ fontWeight: 800, fontSize: 14 }}>مقياس التقدم — الختمة مكتملة</span>
                            <span style={{ fontWeight: 900, fontSize: 15, color: 'var(--gold)' }}>{fmt(hp.percent)}٪</span>
                        </div>
                        <div className="wird-progress" style={{ height: 10 }}>
                            <div style={{ width: `${hp.percent}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, var(--gold), var(--gold-2), var(--accent))' }} />
                        </div>
                        <div className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginTop: 8 }}>
                            {fmt(hp.read)} / {fmt(hp.total)} صفحة
                        </div>
                    </div>
                ) : null}
                <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => navigate('/khatmah')}>ابدأ ختمة جديدة</button>
            </div>
        );
    }

    const readToday = Math.min(plan.pagesReadToday || 0, wird.count);
    const leftToday = Math.max(0, wird.count - readToday);
    const pct = percentComplete(plan);
    const hp = homeProgress(plan);
    const scheduleLine = hp
        ? hp.schedule === 'ahead'
            ? { icon: <TrendingUp size={16} color="var(--success)" />, text: `أنت سابق لختمتك بـ ${fmt(hp.aheadDays)} يوماً` }
            : hp.schedule === 'behind'
                ? { icon: <TrendingDown size={16} color="var(--danger)" />, text: `أنت متأخر عن ختمتك بـ ${fmt(hp.behindDays)} يوماً` }
                : { icon: <CalendarDays size={16} color="var(--accent)" />, text: 'أنت على موعد ختمتك تماماً' }
        : null;

    return (
        <div className="wird-hero mb-24" {...khatmahCardProps}>
            <div className="khatma-ring-wrap" style={{ marginBottom: 16 }}>
                <KhatmaRing percent={hp ? hp.percent : pct} read={hp ? hp.read : 0} remaining={hp ? hp.remaining : remainingPages(plan)} />
                <div className="khatma-ring-side">
                    <div style={{ fontSize: 15, fontWeight: 900 }}>حلقة الختمة — {plan.name}</div>
                    <div className="text-2" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 6, lineHeight: 1.9 }}>
                        قرأت {fmt(hp ? hp.read : 0)} صفحة · بقي {fmt(hp ? hp.remaining : remainingPages(plan))} صفحة
                        {scheduleLine ? <> · {scheduleLine.text}</> : null}
                    </div>
                </div>
            </div>
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 17, fontWeight: 900 }}>الورد الحالي — {plan.name}</div>
                <span className="chip active">الجزء {fmt(wird.juzStart)}{wird.juzEnd !== wird.juzStart ? ` إلى ${fmt(wird.juzEnd)}` : ''}</span>
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 10, lineHeight: 1.9 }}>
                من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)}
                <span className="text-muted" style={{ fontSize: 13 }}> — بقي من ورد اليوم {fmt(leftToday)} صفحة من أصل {fmt(wird.count)}</span>
            </div>
            <div className="wird-progress" style={{ marginTop: 12 }}>
                <div style={{ width: `${Math.round(((wird.count - leftToday) / wird.count) * 100)}%` }} />
            </div>
            {/* Khatmah progress measure (1.1.1): same data as the Wird page —
                percent, pages read / remaining, previous & future awrad,
                ahead/behind schedule — so progress is visible on Home. */}
            {hp ? (
                <div className="home-progress" style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                    <div className="row-between" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                        <span style={{ fontWeight: 800, fontSize: 14 }}>مقياس التقدم — {plan.name}</span>
                        <span style={{ fontWeight: 900, fontSize: 16, color: 'var(--gold)' }}>{fmt(hp.percent)}٪</span>
                    </div>
                    <div className="wird-progress" style={{ height: 10 }}>
                        <div style={{ width: `${hp.percent}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, var(--gold), var(--gold-2), var(--accent))' }} />
                    </div>
                    <div className="row-between" style={{ marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
                        <span style={{ fontWeight: 800, fontSize: 13 }}>
                            قرأت {fmt(hp.read)} من {fmt(hp.total)} صفحة — بقي {fmt(hp.remaining)} صفحة
                        </span>
                        <span className="text-muted" style={{ fontWeight: 700, fontSize: 13 }}>
                            الأوراد السابقة: {fmt(hp.previousAwrad)} · الأوراد القادمة: {fmt(hp.futureAwrad)}
                        </span>
                    </div>
                    {scheduleLine ? (
                        <div className="row" style={{ gap: 6, marginTop: 8, fontWeight: 800, fontSize: 13 }}>
                            {scheduleLine.icon} {scheduleLine.text}
                        </div>
                    ) : null}
                </div>
            ) : null}
            <div className="row" style={{ gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                <button
                    className="btn btn-primary btn-lg"
                    style={{ flex: 1, minWidth: 180 }}
                    onClick={() => navigate(`/quran/${surahOfPage(wird.start)}?wird=1`)}
                >
                    <BookOpenCheck size={17} /> استكمال الورد
                </button>
                <button className="btn btn-ghost" onClick={() => navigate('/wird')}>تفاصيل الورد</button>
                <button className="btn btn-ghost" onClick={() => navigate('/khatmah')}>صفحة الختمة</button>
            </div>
            <div className="wird-counter">
                <Flame size={15} color="var(--gold)" />
                <span>
                    قرأت اليوم {fmt(readToday)} صفحة · متتالية {fmt(plan.streak || 0)} يوم · بقي {fmt(remainingPages(plan))} صفحة في الختمة ({fmt(pct)}٪)
                    {stats.aheadDays > 0 ? ` · سابق لختمتك بـ ${fmt(stats.aheadDays)} يوماً` : stats.behindDays > 0 ? ` · متأخر ${fmt(stats.behindDays)} يوماً` : ''}
                </span>
            </div>
        </div>
    );
}

export default function Home() {
    const [q, setQ] = useState('');
    const { settings, setSetting } = useSettings();
    const [editing, setEditing] = useState(false);
    const [heroPickerOpen, setHeroPickerOpen] = useState(false);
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

    const submit = () => {
        const t = q.trim();
        if (!t) return;
        navigate('/search?q=' + encodeURIComponent(t));
    };

    const applyLayout = (action) => setSetting('home_layout', homeLayoutReducer(layout, action));

    const cardBodies = {
        wird: <CurrentWirdCard />,
        day: (
            <div className="card mb-24 home-day-card">
                <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontWeight: 900, fontSize: 16 }}>بطاقة اليوم</div>
                    <div className="text-2" style={{ fontSize: 14, fontWeight: 700, marginTop: 3, lineHeight: 1.8 }}>
                        مواقيت اليوم وأذكارك ووردك في صورة واحدة أنيقة للمشاركة
                    </div>
                </div>
                <div className="home-plan-chips" aria-label="محتويات بطاقة اليوم">
                    <span className="chip">مواقيت الصلاة</span>
                    <span className="chip">أذكار الصباح والمساء</span>
                    <span className="chip">ورد الختمة</span>
                    <span className="chip">التاريخ الهجري</span>
                </div>
                <DailyShareCard className="btn btn-outline-gold" />
            </div>
        ),
        browse: (
            <>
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
            </>
        ),
    };

    return (
        <div className="page">
            <PremiumHeader
                title={greetingForTime(Date.now(), prayer && prayer.instants)}
                subtitle="رُكنك اليومي للقرآن والذكر والصلاة"
                heroBg={normalizeHomeHero(settings && settings.home_hero_bg)}
                heroLight={Boolean(settings && ['light', 'sand'].includes(settings.theme_name))}
                mainExtra={(
                    <div className="ph-quick">
                        <button type="button" className="btn btn-outline-gold btn-sm" onClick={() => navigate('/adhkar')}>
                            <Hand size={15} /> أذكار اليوم
                        </button>
                        <button type="button" className="btn btn-outline-gold btn-sm" onClick={() => navigate('/wird')}>
                            <BookmarkCheck size={15} /> ورد اليوم
                        </button>
                        <button type="button" className="btn btn-outline-gold btn-sm"
                            aria-expanded={heroPickerOpen}
                            onClick={() => setHeroPickerOpen((o) => !o)}>
                            <Palette size={15} /> خلفية الهيرو
                        </button>
                    </div>
                )}
            >
                <NextPrayerPanel prayer={prayer} loaded={prayerLoaded} />
                <TodayTimesPanel prayer={prayer} loaded={prayerLoaded} />
            </PremiumHeader>
            {heroPickerOpen ? (
                <div className="card hero-picker-card mb-24">
                    <div className="row-between" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        <span style={{ fontWeight: 900, fontSize: 15 }}>خلفية هيرو الرئيسية</span>
                        <span className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>
                            اختر تصميماً — يُحفظ تلقائياً ويتكيّف مع السمة الفاتحة والداكنة، وموجود أيضاً في الإعدادات ← المظهر
                        </span>
                    </div>
                    <HeroBackgroundPicker
                        value={settings && settings.home_hero_bg}
                        light={Boolean(settings && ['light', 'sand'].includes(settings.theme_name))}
                        onPick={(key) => setSetting('home_hero_bg', key)}
                    />
                </div>
            ) : null}

            <div className="search-shell mb-24">
                <Search size={19} className="search-icon" />
                <input
                    className="input"
                    style={{ padding: '15px 52px', fontSize: 17, borderRadius: 18 }}
                    placeholder="ابحث في أكثر من ٣٥٬٠٠٠ خطبة وفتوى وحدث وسؤال…"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                />
            </div>

            <div className="row-between home-edit-bar">
                <span className="text-muted" style={{ fontSize: 13.5, fontWeight: 800 }}>
                    {editing ? 'اسحب البطاقات لترتيبها، أو أخفِ ما لا تريده — يُحفظ ترتيبك تلقائياً' : 'وردك وبطاقة يومك — رتّبها كما تحب'}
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
                        {cardBodies[id]}
                    </div>
                );
            })}
        </div>
    );
}
