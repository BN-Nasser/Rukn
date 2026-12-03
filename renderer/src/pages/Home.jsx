import React, { useEffect, useMemo, useState } from 'react';
import {
    Search, ScrollText, BookOpen, Landmark, BrainCircuit,
    BookOpenCheck, Hand, ShieldCheck, Clock, BookOpenText, Radio, Mic2, CreditCard,
    Flame, TrendingUp, TrendingDown, CalendarDays, Sun, Moon, RefreshCw, Sparkles,
    BookMarked, GraduationCap, Users, Brain, Compass, CircleDot, Download, Bookmark, Settings,
} from 'lucide-react';
import { navigate } from '../lib/router';
import * as bridge from '../lib/bridge';
import { useSettings } from '../lib/hooks';
import { requestFullscreenOnNextReader } from '../lib/fullscreen';
import {
    effectiveNow, shouldShowKahfCard, shouldShowMulkCard, surahReaderRoute,
} from '../lib/surah-reminders';
import NextPrayerCard from '../components/NextPrayerCard';
import {
    loadState, saveState, todaysWird, wirdStats, homeProgress,
    percentComplete, remainingPages, surahOfPage,
} from '../lib/khatmah';
import { calText } from '../lib/cal-text';
import { applyLayout, moveCard, toggleHidden, normalizeLayout, PINNED_ROUTES } from '../lib/home-layout.js';

const QUICK = [
    { to: '/quran', label: 'المصحف', icon: BookOpenCheck, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/wird', label: 'الورد الحالي', icon: BookOpenCheck, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/khatmah', label: 'الختمة', icon: BookOpenCheck, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/tafseer', label: 'التفسير الميسر', icon: BookOpenText, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/khutbah', label: 'الخطب', icon: ScrollText, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/fatwas', label: 'الفتاوى', icon: BookOpen, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/history', label: 'التاريخ', icon: Landmark, color: '#8b5cf6', bg: 'rgba(124,58,237,.1)' },
    { to: '/questions', label: 'أسئلة إسلامية', icon: BrainCircuit, color: '#ea580c', bg: 'rgba(234,88,12,.1)' },
    { to: '/adhkar', label: 'الأذكار', icon: Hand, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/reciters', label: 'القراء', icon: Mic2, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/quran-cards', label: 'بطاقات القرآن', icon: CreditCard, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/radio', label: 'الراديو', icon: Radio, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/hisn', label: 'حصن المسلم', icon: ShieldCheck, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/prayer', label: 'أوقات الصلاة', icon: Clock, color: '#3b82f6', bg: 'rgba(37,99,235,.1)' },
    /* Rukn 1.1.18: important sections that were missing from the home
     * grid — same premium card, SVG icon only (lucide), each opening
     * its real route. التسبيح has its own route (/tasbih) into the
     * unified Adhkar tab, so it gets its own card too. */
    { to: '/books', label: 'المكتبة', icon: BookMarked, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/courses', label: 'الدورات', icon: GraduationCap, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/seer', label: 'السير', icon: Users, color: '#8b5cf6', bg: 'rgba(124,58,237,.1)' },
    { to: '/hifz', label: 'الحفظ', icon: Brain, color: '#0ea5e9', bg: 'rgba(14,165,233,.1)' },
    { to: '/tadabbur', label: 'التدبّر', icon: Compass, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/tasbih', label: 'التسبيح', icon: CircleDot, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/downloads', label: 'التنزيلات', icon: Download, color: 'var(--accent)', bg: 'var(--accent-soft)' },
    { to: '/quran/bookmarks', label: 'المحفوظات', icon: Bookmark, color: 'var(--gold)', bg: 'var(--gold-soft)' },
    { to: '/settings', label: 'الإعدادات', icon: Settings, color: 'var(--muted)', bg: 'var(--surface-2)' },
];

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

function greeting() {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'صباح الخير';
    if (h >= 12 && h < 17) return 'طابت أوقاتك';
    if (h >= 17 && h < 21) return 'مساء الخير';
    return 'طاب مساؤك';
}

function CurrentWirdCard() {
    const [state, setState] = useState(() => loadState());
    useEffect(() => { saveState(state); }, [state]);
    const plan = state.plan;
    const wird = useMemo(() => todaysWird(plan), [plan]);
    const stats = useMemo(() => wirdStats(plan), [plan]);

    if (!plan) {
        return (
            <div className="wird-hero mb-24">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div>
                        <div style={{ fontSize: 17, fontWeight: 900 }}>الورد الحالي</div>
                        <div className="text-2" style={{ fontSize: 13, marginTop: 4 }}>ابدأ ختمتك الأولى — اختر من أين تبدأ وكم تقرأ كل يوم</div>
                    </div>
                    <button className="btn btn-primary" onClick={() => navigate('/khatmah')}>ابدأ ختمة جديدة</button>
                </div>
            </div>
        );
    }

    if (wird.done) {
        const hp = homeProgress(plan);
        return (
            <div className="wird-hero mb-24">
                <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--gold)' }}>مبارك! أتممت الختمة كاملة</div>
                <div className="text-2" style={{ fontSize: 13, marginTop: 4 }}>تقبّل الله منك — ابدأ ختمة جديدة لتواصل رحلتك</div>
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
        <div className="wird-hero mb-24">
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
    const [cal, setCal] = useState(null);
    const [dayZekr, setDayZekr] = useState(null);
    const { settings, setSetting } = useSettings();
    const [editCards, setEditCards] = useState(false);
    const homeLayout = normalizeLayout(settings && settings.home_layout);
    /* Rukn 1.1.6: surah reminder cards re-check the clock every minute
     * (Kahf appears on Fridays, Mulk in the evening/night). */
    const [now, setNow] = useState(() => effectiveNow());
    useEffect(() => {
        const t = setInterval(() => setNow(effectiveNow()), 60_000);
        return () => clearInterval(t);
    }, []);

    const surahCards = [];
    if (settings && shouldShowKahfCard(settings, now)) {
        surahCards.push({ key: 'kahf', surah: 18, title: 'سورة الكهف', sub: 'سُنّة يوم الجمعة', cta: 'اقرأها الآن', Icon: BookOpen });
    }
    if (settings && shouldShowMulkCard(settings, now)) {
        surahCards.push({ key: 'mulk', surah: 67, title: 'سورة الملك', sub: 'اقرأها قبل النوم', cta: 'اقرأها الآن', Icon: Moon });
    }

    useEffect(() => { bridge.calendar().then(setCal).catch(() => {}); }, []);

    /* ذكر اليوم — ذكر عشوائي حقيقي من ملف الأذكار، مع زر لتبديله */
    const pickDayZekr = () => {
        bridge.data('azkar').then((cats) => {
            const flat = [];
            for (const c of cats || []) for (const z of c.array || []) flat.push({ ...z, _key: c.key, _cat: c.category });
            if (!flat.length) return;
            setDayZekr(flat[Math.floor(Math.random() * flat.length)]);
        }).catch(() => {});
    };
    useEffect(() => { pickDayZekr(); }, []);

    const submit = () => {
        const t = q.trim();
        if (!t) return;
        navigate('/search?q=' + encodeURIComponent(t));
    };

    const hour = new Date().getHours();
    const timeCat = hour < 12 ? { key: 'morning', name: 'أذكار الصباح', Icon: Sun } : { key: 'evening', name: 'أذكار المساء', Icon: Moon };
    const plan = loadState().plan;

    return (
        <div className="page home-page">
            {/* Premium hero strip: greeting + Hijri date + next-prayer countdown */}
            <div className="home-hero fade-in">
                <div className="home-hero-greet">
                    <h1 className="home-hero-title">{greeting()}</h1>
                    <div className="home-hero-date">
                        <CalendarDays size={15} />
                        <span>{cal ? `${calText(cal.weekday)}، ${calText(cal.gregorian)}` : ''}</span>
                        {cal ? <span className="home-hero-hijri">{calText(cal.hijri)} هـ</span> : null}
                    </div>
                    <div className="home-hero-verse ayah-font">﴿ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا ﴾</div>
                </div>
                <NextPrayerCard />
            </div>

            {/* Rukn 1.1.6: surah reminder cards — Kahf on Fridays, Mulk at
                night. Clicking opens the reader at the surah in fullscreen. */}
            {surahCards.length ? (
                <div className="surah-reminder-row">
                    {surahCards.map((c) => {
                        const Icon = c.Icon;
                        return (
                            <button
                                key={c.key}
                                className="card card-hover surah-reminder-card"
                                onClick={() => { requestFullscreenOnNextReader(); navigate(surahReaderRoute(c.surah)); }}
                            >
                                <span className="surah-reminder-icon"><Icon size={26} /></span>
                                <span className="surah-reminder-text">
                                    <span className="surah-reminder-title">{c.title}</span>
                                    <span className="surah-reminder-sub">{c.sub}</span>
                                </span>
                                <span className="surah-reminder-cta">{c.cta}</span>
                            </button>
                        );
                    })}
                </div>
            ) : null}

            <div className="search-shell mb-16">
                <Search size={19} className="search-icon" />
                <input
                    className="input"
                    style={{ padding: '15px 52px', fontSize: 17, borderRadius: 18 }}
                    placeholder="ابحث في 35,000+ خطبة وفتوى وحدث وسؤال…"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                />
            </div>

            <CurrentWirdCard />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>تصفح التطبيق</h2>
                <span style={{ display: 'flex', gap: 8 }}>
                    {editCards && (
                        <button className="btn ghost btn-sm" onClick={() => setSetting('home_layout', { order: [], hidden: [] })}>الترتيب الافتراضي</button>
                    )}
                    <button className="btn ghost btn-sm" aria-pressed={editCards} onClick={() => setEditCards((v) => !v)}>{editCards ? 'تم' : 'تخصيص'}</button>
                </span>
            </div>
            <div className="grid grid-4 home-browse mb-16">
                {applyLayout(QUICK, homeLayout, editCards).map((it) => {
                    const Icon = it.icon;
                    const hidden = homeLayout.hidden.includes(it.to);
                    if (editCards) {
                        return (
                            <div key={it.to} className="card home-browse-card" style={{ opacity: hidden ? 0.45 : 1 }}>
                                <div style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', color: it.color, background: it.bg }}>
                                    <Icon size={21} />
                                </div>
                                <span style={{ fontWeight: 800, fontSize: 15 }}>{it.label}</span>
                                <span style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                                    <button className="btn ghost btn-sm" aria-label="تقديم" onClick={() => setSetting('home_layout', moveCard(QUICK, homeLayout, it.to, -1))}>◀</button>
                                    <button className="btn ghost btn-sm" aria-label="تأخير" onClick={() => setSetting('home_layout', moveCard(QUICK, homeLayout, it.to, 1))}>▶</button>
                                    {!PINNED_ROUTES.includes(it.to) && (
                                        <button className="btn ghost btn-sm" onClick={() => setSetting('home_layout', toggleHidden(homeLayout, it.to))}>{hidden ? 'إظهار' : 'إخفاء'}</button>
                                    )}
                                </span>
                            </div>
                        );
                    }
                    return (
                        <button key={it.to} className="card card-hover home-browse-card" onClick={() => navigate(it.to)}>
                            <div style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', color: it.color, background: it.bg }}>
                                <Icon size={21} />
                            </div>
                            <span style={{ fontWeight: 800, fontSize: 15 }}>{it.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Live row — purposeful content under the grid, no empty bands */}
            <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>اليوم</h2>
            <div className="home-live-row">
                <div className="card home-live-card">
                    <div className="home-live-head"><Flame size={16} color="var(--gold)" /><span>ورد اليوم</span></div>
                    {plan ? (
                        <>
                            <div className="home-live-big">{todaysWird(plan).done ? 'أتممت ورد اليوم' : `${remainingPages(plan)} صفحة متبقية في الختمة`}</div>
                            <div className="wird-progress" style={{ marginTop: 8 }}>
                                <div style={{ width: `${percentComplete(plan)}%` }} />
                            </div>
                            <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                                {percentComplete(plan)}٪ من الختمة · متتالية {plan.streak || 0} يوم
                            </div>
                            <button className="btn btn-gold btn-sm" style={{ marginTop: 10 }} onClick={() => navigate('/wird')}>تفاصيل الورد</button>
                        </>
                    ) : (
                        <>
                            <div className="home-live-big">ابدأ ختمتك الأولى</div>
                            <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 6 }}>اختر من أين تبدأ وكم تقرأ كل يوم</div>
                            <button className="btn btn-gold btn-sm" style={{ marginTop: 10 }} onClick={() => navigate('/khatmah')}>ابدأ ختمة جديدة</button>
                        </>
                    )}
                </div>

                <div className="card home-live-card">
                    <div className="home-live-head"><Sparkles size={16} color="var(--accent)" /><span>ذكر اليوم</span></div>
                    {dayZekr ? (
                        <>
                            <p className="ayah-font home-live-zekr">{String(dayZekr.adhkar).slice(0, 140)}{String(dayZekr.adhkar).length > 140 ? '…' : ''}</p>
                            <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>{dayZekr._cat}{dayZekr.source ? ` · ${dayZekr.source}` : ''}</div>
                            <div className="row" style={{ gap: 8, marginTop: 10 }}>
                                <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/adhkar?cat=${dayZekr._key}`)}>فتح في الأذكار</button>
                                <button className="btn btn-ghost btn-sm" onClick={pickDayZekr}><RefreshCw size={13} /> ذكر آخر</button>
                            </div>
                        </>
                    ) : (
                        <div className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>جارٍ تحميل ذكر اليوم…</div>
                    )}
                </div>

                <div className="card home-live-card">
                    <div className="home-live-head"><timeCat.Icon size={16} color="var(--accent)" /><span>{timeCat.name}</span></div>
                    <div className="home-live-big">{hour < 12 ? 'ابدأ يومك بالأذكار' : 'اختم يومك بالأذكار'}</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 6 }}>
                        {timeCat.key === 'morning' ? 'أذكار الصباح — اقرأها ذكراً ذكراً مع العدّاد' : 'أذكار المساء — اقرأها ذكراً ذكراً مع العدّاد'}
                    </div>
                    <button className="btn btn-gold btn-sm" style={{ marginTop: 10 }} onClick={() => navigate(`/adhkar?cat=${timeCat.key}`)}>فتح {timeCat.name}</button>
                </div>
            </div>
        </div>
    );
}

