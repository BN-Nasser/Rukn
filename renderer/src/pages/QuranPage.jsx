import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, Search, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, Copy, Check, BookOpenText, Languages, List, Rows3, BookOpen, Maximize, Minimize, TrendingUp, Play, Pause, Volume2, X } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { navigate, useRoute, goBack } from '../lib/router';
import { useEscape } from '../lib/escape';
import EmptyState from '../components/EmptyState';
import {
    TOTAL_JUZ, juzPages, surahOfPage,
    loadState, saveState, todaysWird, completeWird, wirdReadingProgress,
} from '../lib/khatmah';
import { pageOfVerse, flipStepForKey } from '../lib/mushaf-pages';
import { useAudio } from '../lib/audio.jsx';
import {
    buildFillFlow, paginateFillFlow, estimateCharsPerScreen,
    fillPageIndexForAyah, fillAyahIndexForPage, fillReadFraction,
    wirdProgressByAyah, availableTafsirOptions, normalizeTafsirId,
    tafsirOption, indexTafsir, ayahAudioUrl, hasPerAyahAudio,
    nextAyahInSurah, resolveAyahReciterId,
} from '../lib/mushaf-fill';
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

/* Rukn 1.1.16: group a surah's verses by their REAL Madinah mushaf page
 * (lib/mushaf-pages.js — Tanzil page metadata, 604 pages). One screen
 * shows one full Quran page, like a real mushaf page — not the old
 * 950-character chunks. Returns [{ page, chunk }] sorted by page. */
function mushafPagesOfSurah(verses, surahNo) {
    const byPage = new Map();
    for (const v of verses) {
        const p = pageOfVerse(surahNo, v.id);
        if (!byPage.has(p)) byPage.set(p, []);
        byPage.get(p).push(v);
    }
    return [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([page, chunk]) => ({ page, chunk }));
}

/* Rukn 1.1.17: every ayah is tappable — tap to hear the reciter read
 * FROM that ayah (see playAyah in QuranSurah). The ayah being read is
 * highlighted gold; tapping it again pauses. */
function VerseFlow({ verses, fontSize, surahNo, playingAyah, isPlaying, onAyahTap }) {
    return (
        <div className="mushaf-text" style={{ fontSize }}>
            {verses.map((v) => {
                const isCurrent = playingAyah && Number(playingAyah.surah) === Number(surahNo) && Number(playingAyah.ayah) === Number(v.id);
                const cls = `mushaf-ayah-btn${isCurrent ? ' mushaf-ayah-playing' : ''}${isCurrent && isPlaying ? ' mushaf-ayah-playing-now' : ''}`;
                const inner = (
                    <>
                        <span className="mushaf-ayah" lang="ar" dir="rtl">{v.ar}</span>
                        <span className="mushaf-aya-end-wrap">
                            <span className="mushaf-aya-end">۝</span>
                            <span className="mushaf-aya-num">{arabicNum(v.id)}</span>
                        </span>
                        {' '}
                    </>
                );
                return onAyahTap ? (
                    <button key={v.id} type="button" className={cls}
                        title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط للاستماع من هذه الآية'}
                        aria-label={`استمع من الآية ${arabicNum(v.id)}`}
                        onClick={() => onAyahTap(Number(surahNo), Number(v.id))}>{inner}</button>
                ) : (
                    <span key={v.id}>{inner}</span>
                );
            })}
        </div>
    );
}

/* Rukn 1.1.17: fill-mode flow — ayahs stream across Madinah page
 * boundaries; every boundary is a subtle gold marker with the REAL
 * page number (pageOfVerse), so the reader always knows where in the
 * printed mushaf they are. */
function FillPageFlow({ ayahs, fontSize, surahNo, playingAyah, isPlaying, onAyahTap }) {
    let lastPage = null;
    return (
        <div className="mushaf-text" style={{ fontSize }}>
            {ayahs.map((a) => {
                const marker = a.page !== lastPage ? (
                    <span key={`m-${a.page}`} className="mushaf-fill-marker" aria-label={`صفحة ${arabicNum(a.page)} من المصحف`}>
                        <i /> صفحة {arabicNum(a.page)} <i />
                    </span>
                ) : null;
                lastPage = a.page;
                const isCurrent = playingAyah && Number(playingAyah.surah) === Number(surahNo) && Number(playingAyah.ayah) === Number(a.ayah);
                const cls = `mushaf-ayah-btn${isCurrent ? ' mushaf-ayah-playing' : ''}${isCurrent && isPlaying ? ' mushaf-ayah-playing-now' : ''}`;
                return (
                    <span key={a.ayah}>
                        {marker}
                        <button type="button" className={cls}
                            title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط للاستماع من هذه الآية'}
                            aria-label={`استمع من الآية ${arabicNum(a.ayah)}`}
                            onClick={() => onAyahTap(Number(surahNo), Number(a.ayah))}>
                            <span className="mushaf-ayah" lang="ar" dir="rtl">{a.text}</span>
                            <span className="mushaf-aya-end-wrap">
                                <span className="mushaf-aya-end">۝</span>
                                <span className="mushaf-aya-num">{arabicNum(a.ayah)}</span>
                            </span>
                            {' '}
                        </button>
                    </span>
                );
            })}
        </div>
    );
}

/* Rukn 1.1.17: tafsir panel — the chosen tafsir for the visible ayahs,
 * ayah text + verbatim tafsir, with exact source attribution. */
function TafsirPanel({ ayahs, surahNo, tafseer, option, onClose, onOpenFull }) {
    return (
        <div className="tafsir-panel fade-in" role="region" aria-label={`تفسير — ${option.name}`}>
            <div className="tafsir-panel-head">
                <span className="tafsir-panel-title"><BookOpenText size={15} color="var(--gold)" /> {option.name}</span>
                <span className="tafsir-panel-source">{option.source}</span>
                <span className="row" style={{ gap: 6 }}>
                    <button className="btn btn-ghost btn-sm" onClick={onOpenFull}>التفسير الكامل</button>
                    <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق التفسير"><X size={15} /></button>
                </span>
            </div>
            {ayahs.map((v) => {
                const ayaNo = Number(v.id ?? v.ayah);
                const text = tafseer ? tafseer.get(`${surahNo}:${ayaNo}`) : undefined;
                return (
                    <div key={ayaNo} className="tafsir-row">
                        <div className="tafsir-row-ayah ayah-font">{v.ar ?? v.text} <span className="tafsir-row-num">﴿{arabicNum(ayaNo)}﴾</span></div>
                        <p className="tafsir-row-text">{text || 'لا يوجد تفسير لهذه الآية في هذا المصدر.'}</p>
                    </div>
                );
            })}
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
    /* Rukn 1.1.16: Esc closes the surah index, then leaves the surah. */
    useEscape(() => {
        if (showIndex) { setShowIndex(false); return; }
        goBack();
    });
    const [flipPage, setFlipPage] = useState(() => (route.query.page === 'last' ? Number.MAX_SAFE_INTEGER : 0));
    const [wirdDone, setWirdDone] = useState(false);
    /* Rukn 1.1.2: fullscreen reading — true Electron fullscreen
     * (BrowserWindow.setFullScreen, Windows + Linux), session toggle
     * only, never forced at launch. F11 / F toggles, Esc exits. */
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [scrollFraction, setScrollFraction] = useState(0);
    /* Rukn 1.1.17: fill mode (إكمال الصفحة) — DYNAMIC pagination sized
     * to the live viewport + font size. Default OFF (classic 604-page
     * Madinah mode is the default). The anchor shared by both modes is
     * the AYAH: fillAnchorAyah always holds the ayah the reader is on. */
    const fillMode = settings?.mushaf_fill_page === true;
    const [fillAnchorAyah, setFillAnchorAyah] = useState(1);
    const [fillPage, setFillPage] = useState(0);
    const [viewport, setViewport] = useState(() => ({ w: typeof window !== 'undefined' ? window.innerWidth : 900, h: typeof window !== 'undefined' ? window.innerHeight : 800 }));
    useEffect(() => {
        const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    /* Rukn 1.1.17: tafsir selector — only per-ayah datasets the app
     * ships (الميسر + الجلالين). The panel shows the chosen tafsir for
     * the visible ayahs. */
    const tafsirId = normalizeTafsirId(settings?.mushaf_tafsir);
    const tafsirOpt = tafsirOption(tafsirId);
    const [tafseer, setTafseer] = useState(null);
    const [showTafsir, setShowTafsir] = useState(false);
    useEffect(() => {
        let alive = true;
        setTafseer(null);
        bridge.data(tafsirOpt.dataset)
            .then((d) => { if (alive) setTafseer(indexTafsir(d)); })
            .catch(() => { if (alive) setTafseer(new Map()); });
        return () => { alive = false; };
    }, [tafsirOpt.dataset]);
    /* Rukn 1.1.17: tap-an-ayah audio — one global player (audio.jsx).
     * Reciter: the saved mushaf_reciter setting, else the default
     * (مشاري العفاسي, id 131 — per-ayah capable). */
    const { play, toggle, playing, track, error: audioError } = useAudio();
    const [reciters, setReciters] = useState([]);
    const [playingAyah, setPlayingAyah] = useState(null);
    useEffect(() => {
        let alive = true;
        bridge.data('mp3quran').then((r) => { if (alive) setReciters(Array.isArray(r) ? r : []); }).catch(() => {});
        return () => { alive = false; };
    }, []);
    const ayahReciterId = resolveAyahReciterId(settings?.mushaf_reciter, reciters);
    const ayahReciter = reciters.find((r) => Number(r.id) === ayahReciterId) || null;
    /* When another track takes over the global player, the ayah
     * highlight in this surah clears. */
    useEffect(() => {
        if (track && !(track.key || '').startsWith('ayah-')) setPlayingAyah(null);
    }, [track && track.key]);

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
            else if (fillMode && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                e.preventDefault();
                goFillPage(fillStepForKey(e.key));
            }
            else if (readingMode === 'flip' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                /* Rukn 1.1.16: arrow keys flip pages (RTL: left = next
                 * page, right = previous). At a surah edge the flip
                 * continues into the neighbouring surah, like a mushaf. */
                e.preventDefault();
                goSpread(flipStepForKey(e.key));
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    });

    const surah = quran.find((s) => s.Number === surahNo);
    const verses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const fontSize = Number(settings?.font_size_quran) || 30;
    const readingMode = settings?.reading_mode === 'flip' ? 'flip' : 'scroll';
    /* Rukn 1.1.16: one page or two pages side by side (mushaf_pages
     * setting, default one page). A "page" is one real mushaf page. */
    const mushafPages = settings?.mushaf_pages === '2' ? '2' : '1';
    const perSpread = mushafPages === '2' ? 2 : 1;
    const pages = useMemo(() => (readingMode === 'flip' ? mushafPagesOfSurah(verses, surahNo) : []), [verses, readingMode, surahNo]);
    const spreadCount = Math.max(1, Math.ceil(pages.length / perSpread));
    const spreadIdx = Math.min(flipPage, spreadCount - 1);
    const visiblePages = pages.slice(spreadIdx * perSpread, spreadIdx * perSpread + perSpread);
    const flipCount = spreadCount;
    const flipIdx = spreadIdx;

    /* Flip one spread (or into the neighbouring surah at the edge —
     * backwards into its last page, forwards into its first). */
    const goSpread = (delta) => {
        const nextIdx = spreadIdx + delta;
        if (nextIdx < 0) {
            if (prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
        } else if (nextIdx >= spreadCount) {
            if (next) navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
        } else {
            setFlipPage(nextIdx);
        }
    };

    /* Rukn 1.1.17: fill-mode dynamic pages — recomputed live from the
     * viewport + font size, so the count changes as they change. The
     * flow is built from the same verses, each tagged with its real
     * Madinah page; nothing about the 604-page model is touched. */
    const fillFlow = useMemo(() => buildFillFlow(verses, surahNo), [verses, surahNo]);
    const charsPerScreen = useMemo(
        () => estimateCharsPerScreen({ viewportHeight: viewport.h, viewportWidth: viewport.w, fontSize }),
        [viewport, fontSize],
    );
    const fillPages = useMemo(() => paginateFillFlow(fillFlow, charsPerScreen), [fillFlow, charsPerScreen]);
    const fillIdx = Math.min(fillPage, Math.max(0, fillPages.length - 1));
    const fillAnchorIndex = Math.max(0, fillFlow.findIndex((a) => a.ayah === fillAnchorAyah));
    /* When the viewport/font changes the dynamic pages, keep the reader
     * on the same AYAH (re-anchor the page index, never the ayah). */
    useEffect(() => {
        if (!fillMode || !fillPages.length) return;
        const idx = fillPageIndexForAyah(fillPages, fillAnchorIndex);
        if (idx !== fillPage) setFillPage(idx);
    }, [fillPages, fillMode]); // eslint-disable-line react-hooks/exhaustive-deps

    const goFillPage = (delta) => {
        const nextIdx = fillIdx + delta;
        if (nextIdx < 0) {
            if (prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
        } else if (nextIdx >= fillPages.length) {
            if (next) navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
        } else {
            setFillPage(nextIdx);
            setFillAnchorAyah(fillPages[nextIdx].ayahs[0].ayah);
        }
    };

    /* Classic → fill: land on the same ayah (first ayah of the visible
     * classic page). Fill → classic: return to that ayah's real Madinah
     * page (pageOfVerse) — the classic flip index is restored, so the
     * reader is exactly where they left off. */
    const enableFill = () => {
        const firstAyah = (visiblePages[0] && visiblePages[0].chunk[0] && visiblePages[0].chunk[0].id) || (verses[0] && verses[0].id) || 1;
        setFillAnchorAyah(Number(firstAyah));
        setFillPage(fillPageIndexForAyah(fillPages, fillFlow.findIndex((a) => a.ayah === Number(firstAyah))));
        setSetting('mushaf_fill_page', true);
    };
    const disableFill = () => {
        const page = pageOfVerse(surahNo, fillAnchorAyah);
        const idx = pages.findIndex((pg) => pg.page === page);
        if (idx >= 0) setFlipPage(Math.floor(idx / perSpread));
        setSetting('mushaf_fill_page', false);
    };
    const toggleFill = () => { if (fillMode) disableFill(); else enableFill(); };

    /* Rukn 1.1.17: tap an ayah → the reciter reads FROM that ayah and
     * continues to the following ayahs (onEnded chain). Tapping the
     * playing ayah pauses/resumes. Per-ayah MP3s come from everyayah.com
     * for the verified reciters; any other reciter falls back to the
     * whole-surah MP3 (local file when downloaded — works offline —
     * otherwise streamed), and the reader is told it starts from the
     * beginning of the surah. */
    const playAyahRef = useRef(null);
    const playAyah = (sNo, aNo) => {
        const key = `ayah-${sNo}-${aNo}`;
        if (playingAyah && Number(playingAyah.surah) === Number(sNo) && Number(playingAyah.ayah) === Number(aNo) && track && track.key === key) {
            toggle();
            return;
        }
        if (!ayahReciter) { toast('جاري تحميل قائمة القراء…', 'info'); return; }
        const url = ayahAudioUrl(ayahReciter.id, sNo, aNo);
        if (!url) {
            /* No per-ayah files for this reciter: whole surah instead. */
            bridge.audio.resolve({ reciter: ayahReciter, surah: sNo }).then((r) => {
                if (!r.url) { toast('الصوت غير متوفر لهذا القارئ — حمّل السورة محلياً أو اختر قارئاً آخر', 'err'); return; }
                setPlayingAyah(null);
                play({ src: r.url, title: ayahReciter.name, sub: `سورة ${surah.Name} كاملة`, local: r.source === 'local', key: `rec-${ayahReciter.id}-${sNo}` });
                toast('هذا القارئ يقرأ السورة كاملة من بدايتها — للقراءة من آية محددة اختر قارئاً بعلامة ♪', 'info');
            }).catch(() => toast('تعذر تشغيل الصوت', 'err'));
            return;
        }
        setPlayingAyah({ surah: Number(sNo), ayah: Number(aNo) });
        play({
            src: url, title: ayahReciter.name,
            sub: `سورة ${surah.Name} — من الآية ${arabicNum(aNo)}`,
            local: false, key,
            onEnded: () => {
                const nxt = nextAyahInSurah(fillFlow, aNo);
                if (nxt && playAyahRef.current) playAyahRef.current(nxt.surah, nxt.ayah);
                else setPlayingAyah(null);
            },
        });
    };
    playAyahRef.current = playAyah;
    /* If the global player errors (e.g. offline while streaming a
     * per-ayah file), clear the highlight and say so once. */
    const audioErrorToasted = useRef(false);
    useEffect(() => {
        if (audioError && playingAyah && !audioErrorToasted.current) {
            audioErrorToasted.current = true;
            toast('تعذر تشغيل الصوت — تحقق من الاتصال بالإنترنت، أو حمّل السورة محلياً من صفحة القراء', 'err');
            setPlayingAyah(null);
        } else if (!audioError) {
            audioErrorToasted.current = false;
        }
    }, [audioError, playingAyah]); // eslint-disable-line react-hooks/exhaustive-deps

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

    /* Reading fraction inside this surah (0..1) → live wird position.
     * Fill mode: the fraction is the AYAH position inside the surah
     * (ayah index / ayah count) and the current page is the exact
     * Madinah page of the current ayah — never a fixed page number. */
    const readFraction = fillMode
        ? fillReadFraction(verses.length, fillAyahIndexForPage(fillPages, fillIdx))
        : readingMode === 'flip'
            ? (flipCount > 1 ? flipIdx / (flipCount - 1) : 0)
            : scrollFraction;
    const wirdProgress = (wirdMode && wird && !wird.done && surah)
        ? (fillMode
            ? wirdProgressByAyah(wird, surah.Number, fillFlow[fillAyahIndexForPage(fillPages, fillIdx)]?.ayah || 1, verses.length)
            : wirdReadingProgress(wird, surah.Number, readFraction))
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

    return (
        <div className={`page${isFullscreen ? ' reader-fullscreen-page' : ''}${readingMode === 'flip' ? ' mushaf-reader-page' : ''}`}>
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
                    {/* Rukn 1.1.16: one page or two pages side by side. */}
                    <span className="seg" role="group" aria-label="عدد صفحات المصحف في الشاشة">
                        <button className={mushafPages === '1' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '1')}>صفحة واحدة</button>
                        <button className={mushafPages === '2' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '2')}>صفحتان</button>
                    </span>
                    {/* Rukn 1.1.17: fill mode + tafsir picker, in the fullscreen bar too. */}
                    <button className={`btn btn-ghost btn-sm ${fillMode ? 'text-gold' : ''}`} onClick={toggleFill} title="إكمال الصفحة — صفحات ديناميكية تملأ الشاشة وتتكيف مع حجمها والخط">
                        <BookOpen size={14} /> إكمال الصفحة
                    </button>
                    <select className="tafsir-select" value={tafsirId} onChange={(e) => setSetting('mushaf_tafsir', e.target.value)} title="اختر التفسير" aria-label="اختر التفسير">
                        {availableTafsirOptions().map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showTafsir ? 'text-gold' : ''}`} onClick={() => setShowTafsir((v) => !v)} title="تفسير آيات الصفحة الحالية">
                        <BookOpenText size={14} /> التفسير
                    </button>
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
                    {/* Rukn 1.1.17: tafsir picker (per-ayah datasets only) + panel toggle. */}
                    <select className="tafsir-select" value={tafsirId} onChange={(e) => setSetting('mushaf_tafsir', e.target.value)} title="اختر التفسير" aria-label="اختر التفسير">
                        {availableTafsirOptions().map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showTafsir ? 'text-gold' : ''}`} onClick={() => setShowTafsir((v) => !v)} title="تفسير آيات الصفحة الحالية">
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

            {/* Reading settings: flip or scroll, one page or two pages —
             * one real mushaf page fills the screen (Rukn 1.1.16). */}
            {!isFullscreen ? (
            <div className="card mb-16" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 800, fontSize: 13 }}>إعدادات القراءة:</span>
                <span className="seg" role="group" aria-label="طريقة القراءة">
                    <button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')}><Rows3 size={13} /> تمرير للأسفل</button>
                    <button className={readingMode === 'flip' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={13} /> تقليب بالأسهم الجانبية</button>
                </span>
                <span className="seg" role="group" aria-label="عدد صفحات المصحف في الشاشة">
                    <button className={mushafPages === '1' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '1')}>صفحة واحدة</button>
                    <button className={mushafPages === '2' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '2')}>صفحتان</button>
                </span>
                <span className="seg" role="group" aria-label="إكمال الصفحة">
                    <button className={!fillMode ? 'on' : ''} onClick={disableFill}>صفحات المصحف (٦٠٤)</button>
                    <button className={fillMode ? 'on' : ''} onClick={enableFill}>إكمال الصفحة</button>
                </span>
                {fillMode ? (
                    <span className="chip" style={{ fontSize: 12 }}>صفحات ديناميكية: {fmt(fillPages.length)} صفحة — تتكيف مع حجم الشاشة والخط</span>
                ) : (
                    <span className="chip" style={{ fontSize: 12 }}>{mushafPages === '2' ? 'صفحتان جنباً إلى جنب' : 'صفحة واحدة تملأ الشاشة'}</span>
                )}
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>ملء الشاشة: F11 أو F — للخروج Esc · تقليب الصفحات: الأسهم ← →</span>
            </div>
            ) : null}

            {track && (track.key || '').startsWith('ayah-') && ayahReciter ? (
                <div className="ayah-player-strip fade-in" role="status" aria-label="التلاوة الجارية">
                    <Volume2 size={15} color="var(--gold)" />
                    <span style={{ fontWeight: 800, fontSize: 13 }}>
                        {playing ? 'يقرأ الآن' : 'متوقف مؤقتاً'} — {ayahReciter.name}
                        {playingAyah ? ` · من الآية ${arabicNum(playingAyah.ayah)}` : ''}
                    </span>
                    <select className="tafsir-select" value={String(ayahReciterId)}
                        onChange={(e) => {
                            const id = Number(e.target.value);
                            setSetting('mushaf_reciter', id);
                            if (playingAyah) playAyah(playingAyah.surah, playingAyah.ayah);
                        }}
                        title="اختر القارئ — علامة ♪ تعني أنه يقرأ من آية محددة" aria-label="اختر القارئ">
                        {reciters.map((r) => (
                            <option key={r.id} value={String(r.id)}>{r.name}{hasPerAyahAudio(r.id) ? ' ♪' : ''}</option>
                        ))}
                    </select>
                    <button className="btn btn-icon btn-ghost" onClick={toggle} title={playing ? 'إيقاف مؤقت' : 'متابعة'} aria-label={playing ? 'إيقاف مؤقت' : 'متابعة'}>
                        {playing ? <Pause size={15} /> : <Play size={15} />}
                    </button>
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
                <div className="surah-ornament" aria-hidden="true">❖</div>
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

            {fillMode ? (
                <>
                    <div className="reader-flip fade-in">
                        <button className="flip-arrow" disabled={fillIdx <= 0 && !prev} aria-label="الصفحة السابقة" onClick={() => goFillPage(-1)}>
                            <ChevronRight size={20} />
                        </button>
                        <div className="reader-pages">
                            <div className="mushaf-card mushaf-card-fill">
                                {fillIdx === 0 && showBasmalah ? (
                                    <div className="mushaf-basmalah ayah-font">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>
                                ) : null}
                                <FillPageFlow ayahs={(fillPages[fillIdx] && fillPages[fillIdx].ayahs) || []} fontSize={fontSize} surahNo={surah.Number} playingAyah={playingAyah} isPlaying={playing} onAyahTap={playAyah} />
                                <div className="mushaf-page-num">
                                    <span className="mushaf-page-ornament" aria-hidden="true">❖</span>
                                    {fillPages[fillIdx] && fillPages[fillIdx].firstPage === fillPages[fillIdx].lastPage
                                        ? `صفحة ${fmt(fillPages[fillIdx].firstPage)} من المصحف`
                                        : `صفحات ${fmt(fillPages[fillIdx] ? fillPages[fillIdx].firstPage : 0)}–${fmt(fillPages[fillIdx] ? fillPages[fillIdx].lastPage : 0)} من المصحف`}
                                    {' · '}{`صفحة ${fmt(fillIdx + 1)} من ${fmt(fillPages.length)} (ديناميكية)`}
                                </div>
                            </div>
                        </div>
                        <button className="flip-arrow" disabled={fillIdx >= fillPages.length - 1 && !next} aria-label="الصفحة التالية" onClick={() => goFillPage(1)}>
                            <ChevronLeft size={20} />
                        </button>
                    </div>
                    <div className="text-muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                        {`صفحة ${fmt(fillIdx + 1)} من ${fmt(fillPages.length)} — إكمال الصفحة: تتغير مع حجم الشاشة والخط · موضعك آية ${arabicNum(fillFlow[fillAyahIndexForPage(fillPages, fillIdx)] ? fillFlow[fillAyahIndexForPage(fillPages, fillIdx)].ayah : 1)}`}
                    </div>
                    {showEn ? (
                        <div className="mushaf-card fade-in" style={{ marginTop: 16 }}>
                            <div className="mushaf-en" style={{ fontSize: Math.max(13, fontSize * 0.55), borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                                {((fillPages[fillIdx] && fillPages[fillIdx].ayahs) || []).map((a) => {
                                    const v = verses.find((x) => x.id === a.ayah);
                                    return v ? (
                                        <p key={a.ayah} style={{ marginBottom: 8 }}>
                                            <span className="text-gold" style={{ fontWeight: 800, fontSize: '0.85em' }}>{arabicNum(a.ayah)}.</span> {v.en}
                                        </p>
                                    ) : null;
                                })}
                            </div>
                        </div>
                    ) : null}
                </>
            ) : readingMode === 'flip' ? (
                <>
                    <div className="reader-flip fade-in">
                        <button className="flip-arrow" disabled={spreadIdx <= 0 && !prev} aria-label="الصفحة السابقة" onClick={() => goSpread(-1)}>
                            <ChevronRight size={20} />
                        </button>
                        {/* Rukn 1.1.16: one real mushaf page per card (or two
                         * side by side); the card shows its real page
                         * number, like a printed mushaf. */}
                        <div className={`reader-pages${perSpread === 2 ? ' reader-pages-two' : ''}`}>
                            {visiblePages.map((pg, i) => (
                                <div key={pg.page} className="mushaf-card">
                                    {spreadIdx === 0 && i === 0 && showBasmalah ? (
                                        <div className="mushaf-basmalah ayah-font">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>
                                    ) : null}
                                    <VerseFlow verses={pg.chunk} fontSize={fontSize} surahNo={surah.Number} playingAyah={playingAyah} isPlaying={playing} onAyahTap={playAyah} />
                                    <div className="mushaf-page-num">صفحة {fmt(pg.page)} من المصحف</div>
                                </div>
                            ))}
                        </div>
                        <button className="flip-arrow" disabled={spreadIdx >= spreadCount - 1 && !next} aria-label="الصفحة التالية" onClick={() => goSpread(1)}>
                            <ChevronLeft size={20} />
                        </button>
                    </div>
                    <div className="flip-dots" aria-label={`صفحة ${spreadIdx + 1} من ${spreadCount}`}>
                        {Array.from({ length: spreadCount }, (_, i) => (
                            <i key={i} className={i === spreadIdx ? 'on' : ''} onClick={() => setFlipPage(i)} style={{ cursor: 'pointer' }} />
                        ))}
                    </div>
                    <div className="text-muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                        {visiblePages.length > 1
                            ? `صفحتا ${fmt(visiblePages[0].page)} و ${fmt(visiblePages[visiblePages.length - 1].page)} من المصحف`
                            : `صفحة ${fmt(visiblePages[0] ? visiblePages[0].page : 0)} من المصحف`}
                        {` — ${fmt(spreadIdx + 1)} من ${fmt(spreadCount)}`}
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

                    <VerseFlow verses={verses} fontSize={fontSize} surahNo={surah.Number} playingAyah={playingAyah} isPlaying={playing} onAyahTap={playAyah} />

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

            {showTafsir ? (
                <TafsirPanel
                    ayahs={fillMode
                        ? ((fillPages[fillIdx] && fillPages[fillIdx].ayahs) || [])
                        : readingMode === 'flip'
                            ? visiblePages.flatMap((pg) => pg.chunk)
                            : verses}
                    surahNo={surah.Number}
                    tafseer={tafseer}
                    option={tafsirOpt}
                    onClose={() => setShowTafsir(false)}
                    onOpenFull={() => navigate('/tafseer/' + surah.Number)}
                />
            ) : null}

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
