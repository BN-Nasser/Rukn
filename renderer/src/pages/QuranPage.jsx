import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Search, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, Copy, Check, BookOpenText, Languages, List, Rows3, BookOpen, Maximize, Minimize, TrendingUp } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { navigate, useRoute } from '../lib/router';
import EmptyState from '../components/EmptyState';
import {
    TOTAL_JUZ, juzPages, surahOfPage,
    loadState, saveState, todaysWird, completeWird, wirdReadingProgress,
} from '../lib/khatmah';
import { enterFullscreen, exitFullscreen, consumeFullscreenRequest, dispatchFullscreen } from '../lib/fullscreen';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

/* verses live in Array_Verses as one object { "0": {id,ar,en}, ... } */
function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

const BASMALAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

/* Split a surah's verses into flip-mode "pages" of roughly equal text. */
function chunkVerses(verses, maxChars = 950) {
    const pages = [];
    let cur = [];
    let len = 0;
    for (const v of verses) {
        const l = (v.ar || '').length;
        if (cur.length && len + l > maxChars) { pages.push(cur); cur = []; len = 0; }
        cur.push(v);
        len += l;
    }
    if (cur.length) pages.push(cur);
    return pages.length ? pages : [[]];
}

function VerseFlow({ verses, fontSize }) {
    return (
        <div className="mushaf-text" style={{ fontSize }}>
            {verses.map((v) => (
                <span key={v.id}>
                    <span className="mushaf-ayah" lang="ar" dir="rtl">{v.ar}</span>
                    <span className="mushaf-aya-end-wrap">
                        <span className="mushaf-aya-end">۝</span>
                        <span className="mushaf-aya-num">{arabicNum(v.id)}</span>
                    </span>
                    {' '}
                </span>
            ))}
        </div>
    );
}

/* Rukn 1.1.2: live wird position inside the reader — a premium strip
 * with a progress curve (منحنى تقدم): the reader's position inside
 * today's wird (pages read / total, pages remaining, percent). It moves
 * as the user flips or scrolls; it is a position, not a completion log. */
function WirdProgressStrip({ progress, wird }) {
    if (!progress || !wird) return null;
    const pct = progress.percent;
    const arcLen = 113; // half-circumference, r = 36
    return (
        <div className="wird-progress-strip fade-in" role="status" aria-label={`تقدم الورد: ${pct} بالمئة`}>
            <svg className="wird-curve" width="86" height="50" viewBox="0 0 86 50" aria-hidden="true">
                <path d="M7 45 A36 36 0 0 1 79 45" fill="none" stroke="var(--surface-3)" strokeWidth="7" strokeLinecap="round" />
                <path d="M7 45 A36 36 0 0 1 79 45" fill="none" stroke="var(--gold)" strokeWidth="7" strokeLinecap="round"
                    strokeDasharray={`${Math.max(0, Math.min(arcLen, (pct / 100) * arcLen))} ${arcLen}`} />
            </svg>
            <div className="wird-curve-num">{arabicNum(pct)}٪</div>
            <div className="grow">
                <div className="wird-progress-title"><TrendingUp size={15} color="var(--gold)" /> منحنى تقدم الورد — موضعك في ورد اليوم</div>
                <div className="wird-progress">
                    <div style={{ width: `${pct}%` }} />
                </div>
                <div className="wird-progress-text">
                    قرأت {fmt(progress.read)} من {fmt(wird.count)} صفحة — بقي {fmt(progress.remaining)} صفحة
                    <span className="text-muted"> · أنت الآن في صفحة {fmt(progress.currentPage)} من ورد اليوم (من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)})</span>
                </div>
            </div>
        </div>
    );
}

function QuranSurah({ surahNo, quran }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const route = useRoute();
    const wirdMode = route.query?.wird === '1';
    const [showEn, setShowEn] = useState(false);
    const [copied, setCopied] = useState(false);
    const [showIndex, setShowIndex] = useState(false);
    const [flipPage, setFlipPage] = useState(0);
    const [wirdDone, setWirdDone] = useState(false);
    /* Rukn 1.1.2: fullscreen reading — true Electron fullscreen
     * (BrowserWindow.setFullScreen, Windows + Linux), session toggle
     * only, never forced at launch. F11 / F toggles, Esc exits. */
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [scrollFraction, setScrollFraction] = useState(0);

    useEffect(() => {
        let off = null;
        try { off = bridge.win.onFullscreenChange((on) => { setIsFullscreen(on); dispatchFullscreen(on); }); } catch (_) { /* bridge absent */ }
        return () => { try { off && off(); } catch (_) {} };
    }, []);
    useEffect(() => {
        if (consumeFullscreenRequest()) { enterFullscreen().then((ok) => { if (ok) setIsFullscreen(true); }); }
        return undefined;
    }, []);
    const toggleFullscreen = async () => {
        if (isFullscreen) { await exitFullscreen(); setIsFullscreen(false); }
        else { const ok = await enterFullscreen(); if (ok) setIsFullscreen(true); }
    };
    useEffect(() => {
        const onKey = (e) => {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); }
            else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleFullscreen(); }
            else if (e.key === 'Escape' && isFullscreen) { e.preventDefault(); exitFullscreen().then(() => setIsFullscreen(false)); }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    });

    const surah = quran.find((s) => s.Number === surahNo);
    const verses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const fontSize = Number(settings?.font_size_quran) || 30;
    const readingMode = settings?.reading_mode === 'flip' ? 'flip' : 'scroll';
    /* Rukn 1.1.1: single page only — no two-page view. The reader shows
     * one page at a time; the user flips it with the side arrows or
     * scrolls down continuously (reading_mode). */
    const pages = useMemo(() => (readingMode === 'flip' ? chunkVerses(verses) : []), [verses, readingMode]);
    const flipCount = pages.length;
    const flipIdx = Math.min(flipPage, Math.max(0, flipCount - 1));

    const [wird, setWird] = useState(() => {
        const st = loadState();
        return st.plan ? todaysWird(st.plan) : null;
    });

    /* Scroll-mode reading fraction: how far down the surah the user has
     * scrolled (0..1), from the .content scroll container. Reset when
     * the surah changes. */
    useEffect(() => { setScrollFraction(0); }, [surahNo]);
    useEffect(() => {
        if (readingMode !== 'scroll') return undefined;
        const el = document.querySelector('.content');
        if (!el) return undefined;
        const onScroll = () => {
            const max = el.scrollHeight - el.clientHeight;
            setScrollFraction(max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0);
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        return () => el.removeEventListener('scroll', onScroll);
    }, [readingMode, surahNo]);

    /* Reading fraction inside this surah (0..1) → live wird position. */
    const readFraction = readingMode === 'flip'
        ? (flipCount > 1 ? flipIdx / (flipCount - 1) : 0)
        : scrollFraction;
    const wirdProgress = (wirdMode && wird && !wird.done && surah)
        ? wirdReadingProgress(wird, surah.Number, readFraction)
        : null;

    if (!surah || !verses.length) {
        return <div className="page"><EmptyState icon="search" title="السورة غير متوفرة" /></div>;
    }

    const showBasmalah = surah.Number !== 1 && surah.Number !== 9;

    const copySurah = async () => {
        const text = `${surah.Name}\n${showBasmalah ? BASMALAH + '\n' : ''}${verses.map((v) => `${v.ar} ۝${arabicNum(v.id)}`).join('\n')}`;
        const ok = await copyText(text);
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
        else toast('تعذر النسخ', 'err');
    };

    const zoom = (d) => {
        const next = Math.min(64, Math.max(18, fontSize + d));
        setSetting('font_size_quran', next);
    };

    const prev = surah.Number > 1 ? quran.find((s) => s.Number === surah.Number - 1) : null;
    const next = surah.Number < 114 ? quran.find((s) => s.Number === surah.Number + 1) : null;

    const finishWird = () => {
        const st = loadState();
        if (!st.plan) { navigate('/'); return; }
        const nextPlan = completeWird(st.plan);
        saveState({ ...st, plan: nextPlan });
        setWirdDone(true);
        setTimeout(() => navigate('/'), 600);
    };

    const flipChunks = readingMode === 'flip' && pages[flipIdx] ? [pages[flipIdx]] : [];

    return (
        <div className={`page${isFullscreen ? ' reader-fullscreen-page' : ''}`}>
            {isFullscreen ? (
                /* Fullscreen bar: only the reading content, flip/scroll
                 * controls, the index button and the exit control remain. */
                <div className="reader-fs-bar fade-in">
                    <span className="reader-fs-title ayah-font">{surah.Name}</span>
                    <button className={`btn btn-ghost btn-sm ${showIndex ? 'text-gold' : ''}`} onClick={() => setShowIndex((v) => !v)} title="فهرس السور والأجزاء">
                        <List size={14} /> الفهرس
                    </button>
                    <span className="seg" role="group" aria-label="طريقة القراءة">
                        <button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')}><Rows3 size={13} /> تمرير للأسفل</button>
                        <button className={readingMode === 'flip' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={13} /> تقليب بالأسهم الجانبية</button>
                    </span>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    <button className={`btn btn-ghost btn-sm ${showEn ? 'text-gold' : ''}`} onClick={() => setShowEn(!showEn)} title="إظهار الترجمة">
                        <Languages size={14} /> ترجمة
                    </button>
                    <button className="btn btn-gold btn-sm reader-fs-exit" onClick={toggleFullscreen} title="الخروج من ملء الشاشة (Esc)">
                        <Minimize size={14} /> خروج من ملء الشاشة
                    </button>
                </div>
            ) : (
            <div className="row-between mb-16" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/quran')}><ChevronRight size={14} /> السور</button>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button className={`btn btn-ghost btn-sm ${showIndex ? 'text-gold' : ''}`} onClick={() => setShowIndex((v) => !v)} title="فهرس السور والأجزاء">
                        <List size={14} /> الفهرس
                    </button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    <button className={`btn btn-ghost btn-sm ${showEn ? 'text-gold' : ''}`} onClick={() => setShowEn(!showEn)} title="إظهار الترجمة">
                        <Languages size={14} /> ترجمة
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tafseer/' + surah.Number)} title="التفسير الميسر">
                        <BookOpenText size={14} /> التفسير
                    </button>
                    <button className={`btn btn-ghost btn-sm ${copied ? 'text-gold' : ''}`} onClick={copySurah}>
                        {copied ? <Check size={14} /> : <Copy size={14} />} نسخ
                    </button>
                    <button className="btn btn-gold btn-sm" onClick={toggleFullscreen} title="ملء الشاشة (F11 أو F — للخروج Esc)">
                        <Maximize size={14} /> ملء الشاشة
                    </button>
                </div>
            </div>
            )}

            {/* Reading settings: flip or scroll — single page only, persisted in settings */}
            {!isFullscreen ? (
            <div className="card mb-16" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 800, fontSize: 13 }}>إعدادات القراءة:</span>
                <span className="seg" role="group" aria-label="طريقة القراءة">
                    <button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')}><Rows3 size={13} /> تمرير للأسفل</button>
                    <button className={readingMode === 'flip' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={13} /> تقليب بالأسهم الجانبية</button>
                </span>
                <span className="chip" style={{ fontSize: 12 }}>صفحة واحدة</span>
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>ملء الشاشة: F11 أو F — للخروج Esc</span>
            </div>
            ) : null}

            {wirdMode && wird && !wird.done ? (
                <>
                    <WirdProgressStrip progress={wirdProgress} wird={wird} />
                    {!wirdProgress ? (
                        <div className="wird-banner">
                            <BookOpenCheck size={18} color="var(--gold)" />
                            <span style={{ fontWeight: 800, flex: 1, minWidth: 180 }}>
                                ورد اليوم — من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)} ({fmt(wird.count)} صفحة)
                            </span>
                            <button className="btn btn-gold btn-sm" onClick={finishWird}>
                                <Check size={14} /> تم الورد
                            </button>
                        </div>
                    ) : (
                        <div className="row mb-16" style={{ justifyContent: 'center' }}>
                            <button className="btn btn-gold btn-sm" onClick={finishWird}>
                                <Check size={14} /> تم الورد
                            </button>
                        </div>
                    )}
                </>
            ) : null}
            {wirdMode && wirdDone ? (
                <div className="card" style={{ padding: '12px 16px', marginBottom: 16, borderColor: 'var(--accent-border)', textAlign: 'center', fontWeight: 800, color: 'var(--gold)' }}>
                    أحسنت! تم الورد — نعود بك إلى الرئيسية…
                </div>
            ) : null}

            {showIndex ? (
                <div className="card mb-16" style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>فهرس السور</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                        {quran.map((s) => (
                            <button
                                key={s.Number}
                                className={`chip ${s.Number === surah.Number ? 'active' : ''}`}
                                onClick={() => navigate('/quran/' + s.Number + (wirdMode ? '?wird=1' : ''))}
                            >
                                {s.Number}. {s.Name}
                            </button>
                        ))}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 14, margin: '14px 0 10px' }}>فهرس الأجزاء</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                            <button
                                key={j}
                                className="chip"
                                onClick={() => navigate('/quran/' + surahOfPage(juzPages(j).start) + (wirdMode ? '?wird=1' : ''))}
                            >
                                الجزء {fmt(j)} — ص {fmt(juzPages(j).start)}
                            </button>
                        ))}
                    </div>
                </div>
            ) : null}

            <div className="mushaf-header fade-in">
                <div className="mushaf-title ayah-font">{surah.Name}</div>
                <div className="mushaf-title-en">{surah.Name_Translation}</div>
                <div className="row wrap mt-8" style={{ justifyContent: 'center', gap: 6 }}>
                    <span className="chip" style={{ fontSize: 11 }}>ترتيبها {arabicNum(surah.Number)}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{surah.Descent}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{arabicNum(surah.Number_Verses || 0)} آية</span>
                    <span className="chip" style={{ fontSize: 11 }}>{(surah.Number_Words || 0).toLocaleString('ar-EG')} كلمة</span>
                    <span className="chip" style={{ fontSize: 11 }}>{(surah.Number_Letters || 0).toLocaleString('ar-EG')} حرفاً</span>
                </div>
            </div>

            {readingMode === 'flip' ? (
                <>
                    <div className="reader-flip fade-in">
                        <button className="flip-arrow" disabled={flipIdx <= 0} aria-label="الصفحة السابقة" onClick={() => setFlipPage((p) => Math.max(0, p - 1))}>
                            <ChevronRight size={20} />
                        </button>
                        <div className="reader-pages">
                            {flipChunks.map((chunk, i) => (
                                <div key={flipIdx + i} className="mushaf-card">
                                    {i === 0 && showBasmalah ? (
                                        <div className="mushaf-basmalah ayah-font">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>
                                    ) : null}
                                    <VerseFlow verses={chunk} fontSize={fontSize} />
                                </div>
                            ))}
                        </div>
                        <button className="flip-arrow" disabled={flipIdx >= flipCount - 1} aria-label="الصفحة التالية" onClick={() => setFlipPage((p) => Math.min(flipCount - 1, p + 1))}>
                            <ChevronLeft size={20} />
                        </button>
                    </div>
                    <div className="flip-dots" aria-label={`صفحة ${flipIdx + 1} من ${flipCount}`}>
                        {Array.from({ length: flipCount }, (_, i) => (
                            <i key={i} className={i === flipIdx ? 'on' : ''} onClick={() => setFlipPage(i)} style={{ cursor: 'pointer' }} />
                        ))}
                    </div>
                    <div className="text-muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                        صفحة {fmt(flipIdx + 1)} من {fmt(flipCount)} — صفحة واحدة
                    </div>
                    {showEn ? (
                        <div className="mushaf-card fade-in" style={{ marginTop: 16 }}>
                            <div className="mushaf-en" style={{ fontSize: Math.max(13, fontSize * 0.55), borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                                {verses.map((v) => (
                                    <p key={v.id} style={{ marginBottom: 8 }}>
                                        <span className="text-gold" style={{ fontWeight: 800, fontSize: '0.85em' }}>{arabicNum(v.id)}.</span> {v.en}
                                    </p>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </>
            ) : (
                <div className="mushaf-card fade-in">
                    {showBasmalah ? (
                        <div className="mushaf-basmalah ayah-font">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>
                    ) : null}

                    <div className="mushaf-text" style={{ fontSize }}>
                        {verses.map((v) => (
                            <span key={v.id}>
                                <span className="mushaf-ayah" lang="ar" dir="rtl">{v.ar}</span>
                                <span className="mushaf-aya-end-wrap">
                                    <span className="mushaf-aya-end">۝</span>
                                    <span className="mushaf-aya-num">{arabicNum(v.id)}</span>
                                </span>
                                {' '}
                            </span>
                        ))}
                    </div>

                    {showEn ? (
                        <div className="mushaf-en" style={{ fontSize: Math.max(13, fontSize * 0.55) }}>
                            {verses.map((v) => (
                                <p key={v.id} style={{ marginBottom: 8 }}>
                                    <span className="text-gold" style={{ fontWeight: 800, fontSize: '0.85em' }}>{arabicNum(v.id)}.</span> {v.en}
                                </p>
                            ))}
                        </div>
                    ) : null}
                </div>
            )}

            {wirdMode && wird && !wird.done && !isFullscreen ? (
                <div className="row mt-16" style={{ justifyContent: 'center' }}>
                    <button className="btn btn-gold btn-lg" onClick={finishWird}>
                        <Check size={16} /> تم الورد — عودة إلى الرئيسية
                    </button>
                </div>
            ) : null}

            {!isFullscreen ? (
            <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                {prev ? (
                    <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1' : ''))}>
                        <ChevronRight size={15} /> {prev.Name}
                    </button>
                ) : null}
                {next ? (
                    <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''))}>
                        {next.Name} <ChevronLeft size={15} />
                    </button>
                ) : null}
            </div>
            ) : null}
        </div>
    );
}

export default function QuranPage({ surah }) {
    const [quran, setQuran] = useState(null);
    const [q, setQ] = useState('');
    const [indexTab, setIndexTab] = useState('surah'); // 'surah' | 'juz'
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        bridge.data('quran')
            .then((d) => { setQuran(d); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل المصحف…</span></div>;
    }
    if (!quran) return <div className="page"><EmptyState icon="search" title="المصحف غير متوفر" /></div>;

    if (surah) return <QuranSurah surahNo={surah} quran={quran} />;

    const f = q.trim();
    const list = quran.filter((s) => !f || s.Name.includes(f) || (s.Name_Translation || '').toLowerCase().includes(f.toLowerCase()));

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> المصحف الشريف</h1>
                <p className="page-sub">مصحف المدينة النبوية — الرسم العثماني بخط مجمع الملك فهد</p>
            </div>

            <div className="row mb-16" style={{ gap: 10, flexWrap: 'wrap' }}>
                <span className="seg" role="tablist" aria-label="فهرس المصحف">
                    <button className={indexTab === 'surah' ? 'on' : ''} onClick={() => setIndexTab('surah')}>السور (114)</button>
                    <button className={indexTab === 'juz' ? 'on' : ''} onClick={() => setIndexTab('juz')}>الأجزاء (30)</button>
                </span>
            </div>

            {indexTab === 'surah' ? (
                <>
                    <div className="search-shell mb-16">
                        <Search size={16} className="search-icon" />
                        <input className="input" placeholder="ابحث عن سورة…" value={q} onChange={(e) => setQ(e.target.value)} />
                    </div>

                    <div className="grid grid-3">
                        {list.map((s) => (
                            <button key={s.Number} className="card card-hover" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate('/quran/' + s.Number)}>
                                <span style={{ width: 38, height: 38, flex: '0 0 auto', display: 'grid', placeItems: 'center', borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 800, fontSize: 12 }}>
                                    {s.Number}
                                </span>
                                <div className="grow">
                                    <div className="ayah-font" style={{ fontSize: 16, fontWeight: 700 }}>{s.Name}</div>
                                    <div className="text-muted" style={{ fontSize: 10.5, fontWeight: 600 }}>
                                        {s.Name_Translation} · {s.Descent} · {s.Number_Verses} آية
                                    </div>
                                </div>
                                <ChevronLeft size={14} className="text-muted" />
                            </button>
                        ))}
                    </div>
                </>
            ) : (
                <div className="grid grid-3">
                    {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => {
                        const r = juzPages(j);
                        const startSurah = quran.find((s) => s.Number === surahOfPage(r.start));
                        return (
                            <button key={j} className="card card-hover" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate('/quran/' + surahOfPage(r.start))}>
                                <span style={{ width: 38, height: 38, flex: '0 0 auto', display: 'grid', placeItems: 'center', borderRadius: 12, background: 'var(--gold-soft)', color: 'var(--gold)', fontWeight: 800, fontSize: 12 }}>
                                    {fmt(j)}
                                </span>
                                <div className="grow">
                                    <div style={{ fontSize: 15, fontWeight: 800 }}>الجزء {fmt(j)}</div>
                                    <div className="text-muted" style={{ fontSize: 11, fontWeight: 600 }}>
                                        يبدأ من {startSurah ? `سورة ${startSurah.Name}` : ''} · ص {fmt(r.start)} - {fmt(r.end)}
                                    </div>
                                </div>
                                <ChevronLeft size={14} className="text-muted" />
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
