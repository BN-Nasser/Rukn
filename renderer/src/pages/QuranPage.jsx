import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    BookOpenCheck, Search, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, Copy, Check,
    BookOpenText, Languages, List, Rows3, BookOpen, Play, Bookmark, NotebookPen,
    Share2, X, Settings2, ArrowRight, Trash2, Save, Maximize, Minimize, TrendingUp,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { navigate, useRoute } from '../lib/router';
import { useAudio } from '../lib/audio.jsx';
import EmptyState from '../components/EmptyState';
import {
    TOTAL_JUZ, juzPages, surahOfPage, SURAH_START_PAGES,
    loadState, saveState, todaysWird, completeWird, wirdReadingProgress,
} from '../lib/khatmah';
import {
    createMushaf, normalizeMushafColor, normalizeMushafHeader,
    swipeToPageDelta, clampPage, nextPage,
} from '../lib/mushaf-qcf';
import { listNotes, getNote, setNote, deleteNote } from '../lib/ayah-notes';
import { loadReaderState, rememberPage } from '../lib/reader-state';
import { enterFullscreen, exitFullscreen, consumeFullscreenRequest } from '../lib/fullscreen';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
const AR_DIGITS = /^[٠-٩]+$/;

/* verses live in Array_Verses as one object { "0": {id,ar,en}, ... } */
function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

function ayahText(quran, s, a) {
    const surah = quran.find((x) => x.Number === s);
    if (!surah) return '';
    const v = versesOf(surah).find((x) => x.id === a);
    return v ? v.ar : '';
}
function surahName(quran, s) {
    const surah = quran.find((x) => x.Number === s);
    return surah ? surah.Name : `سورة ${fmt(s)}`;
}
const ayahRef = (quran, s, a) => `سورة ${surahName(quran, s)} — الآية ${fmt(a)}`;

/* Surah header image (madani): desktop serves resources/images through
 * rukn://images, mobile copies them into the renderer bundle. A load
 * failure falls back to the drawn gold header, never an empty box. */
function headerSrc(n) {
    return window.__RUKN_MOBILE__
        ? `./images/surah-headers/${n}.png`
        : `rukn://images/surah-headers/${n}.png`;
}

function MushafSurahHeader({ surahNo, name, style }) {
    const [imgOk, setImgOk] = useState(true);
    if (style === 'minimal') {
        return <div className="mushaf-surah-head"><div className="mushaf-head-minimal">سورة {name}</div></div>;
    }
    if (style === 'madani' && imgOk) {
        return (
            <div className="mushaf-surah-head">
                <img src={headerSrc(surahNo)} alt={`سورة ${name}`} draggable={false} onError={() => setImgOk(false)} />
            </div>
        );
    }
    return <div className="mushaf-surah-head"><div className="mushaf-head-gold">سورة {name}</div></div>;
}

/* One printed Madinah page: exact qcf-lines line breaks, justified. */
function MushafPageView({ page, lines, starts, quran, tint, headerStyle, basmala, selected, onSelectAyah, juz }) {
    const startSet = useMemo(() => new Set(starts), [starts]);
    const seenStart = useRef(new Set());
    seenStart.current = new Set();
    const firstSurah = lines.flat()[0]?.s || 1;
    return (
        <div className="mushaf-page" data-mushaf={tint} dir="rtl" aria-label={`صفحة ${fmt(page)} من المصحف`}>
            <span className="mushaf-corner tl" /><span className="mushaf-corner tr" />
            <span className="mushaf-corner bl" /><span className="mushaf-corner br" />
            <div className="mushaf-page-head">
                <span>سورة {surahName(quran, firstSurah)}</span>
                <span>الجزء {fmt(juz)}</span>
            </div>
            <div className={`mushaf-lines${lines.length <= 7 ? ' few' : ''}`}>
                {lines.map((line, li) => {
                    const heads = [];
                    for (const t of line) {
                        if (t.a === 1 && startSet.has(t.s) && !seenStart.current.has(t.s)) {
                            seenStart.current.add(t.s);
                            heads.push(t.s);
                        }
                    }
                    const centered = page === 1 || line.length <= 3;
                    return (
                        <React.Fragment key={li}>
                            {heads.map((s) => (
                                <React.Fragment key={`h${s}`}>
                                    <MushafSurahHeader surahNo={s} name={surahName(quran, s)} style={headerStyle} />
                                    {s !== 1 && s !== 9 ? <div className="mushaf-basmala">{basmala}</div> : null}
                                </React.Fragment>
                            ))}
                            <div className={`mushaf-line${centered ? ' centered' : ''}`}>
                                {line.map((t, ti) => {
                                    const sel = selected && selected.s === t.s && selected.a === t.a;
                                    if (AR_DIGITS.test(t.t)) {
                                        return (
                                            <span key={ti} className={`mushaf-end${sel ? ' sel' : ''}`} role="button"
                                                aria-label={`نهاية الآية ${fmt(t.a)}`}
                                                onClick={(e) => { e.stopPropagation(); onSelectAyah(t.s, t.a); }}>
                                                ۝<i>{arabicNum(t.a)}</i>
                                            </span>
                                        );
                                    }
                                    return (
                                        <span key={ti} className={`mushaf-word${sel ? ' sel' : ''}`}
                                            onClick={(e) => { e.stopPropagation(); onSelectAyah(t.s, t.a); }}>
                                            {t.t}
                                        </span>
                                    );
                                })}
                            </div>
                        </React.Fragment>
                    );
                })}
            </div>
            <div className="mushaf-page-foot">
                <span className="orn">۞</span><span>{fmt(page)}</span><span className="orn">۞</span>
            </div>
        </div>
    );
}

/* Wird position strip: منحنى تقدم الورد — live position inside today's
 * wird, driven by the real mushaf page the reader is on. */
function WirdProgressStrip({ progress, wird }) {
    if (!progress || !wird) return null;
    const pct = progress.percent;
    return (
        <div className="wird-progress-strip" role="status" aria-label={`تقدم الورد: ${pct} بالمئة`}
            style={{ position: 'absolute', top: 64, insetInline: 0, zIndex: 15, marginInline: 'auto', width: 'min(680px, 94vw)' }}>
            <TrendingUp size={15} color="var(--gold)" />
            <span style={{ fontWeight: 800 }}>منحنى تقدم الورد</span>
            <div className="wird-progress" style={{ flex: 1 }}><div style={{ width: `${pct}%` }} /></div>
            <span>{fmt(progress.read)} / {fmt(wird.count)} صفحة · {arabicNum(pct)}٪</span>
        </div>
    );
}

/* ---------------- immersive flip reader ---------------- */
function MushafReader({ quran, initialPage, wirdMode, onExit }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const { play } = useAudio();
    const [lines, setLines] = useState(null);
    const [mushaf, setMushaf] = useState(null);
    const [loadError, setLoadError] = useState(false);
    const [page, setPage] = useState(() => clampPage(initialPage || loadReaderState().page || 1));
    const [chrome, setChrome] = useState(false);
    const [selected, setSelected] = useState(null); // {s,a}
    const [sheet, setSheet] = useState(null); // tafsir|note|notes|share|settings|index
    const [tafseer, setTafseer] = useState(null);
    const [noteDraft, setNoteDraft] = useState('');
    const [notesTick, setNotesTick] = useState(0);
    const [bookmarks, setBookmarks] = useState([]);
    const [jumpValue, setJumpValue] = useState('');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const pointer = useRef(null);
    const tint = normalizeMushafColor(settings?.mushaf_color);
    const headerStyle = normalizeMushafHeader(settings?.mushaf_header);
    const basmala = useMemo(() => ayahText(quran, 1, 1), [quran]);

    const [wird, setWird] = useState(() => {
        const st = loadState();
        return st.plan ? todaysWird(st.plan) : null;
    });

    useEffect(() => {
        let alive = true;
        Promise.all([bridge.data('qcf-lines'), bridge.data('mushaf-qcf')])
            .then(([l, m]) => { if (alive) { setLines(l); setMushaf(createMushaf(m)); } })
            .catch(() => { if (alive) setLoadError(true); });
        bridge.bookmarks.get().then((b) => { if (alive) setBookmarks(Array.isArray(b) ? b : []); }).catch(() => {});
        return () => { alive = false; };
    }, []);

    /* immersive shell: body classes hide the player; the reader overlay
     * covers titlebar/sidebar/bottom bar. Mobile also hides system bars. */
    useEffect(() => {
        document.body.classList.add('rukn-imm');
        if (window.__RUKN_MOBILE__) bridge.win.setFullscreen(true).catch(() => {});
        if (consumeFullscreenRequest()) enterFullscreen().then((ok) => { if (ok) setIsFullscreen(true); }).catch(() => {});
        return () => {
            document.body.classList.remove('rukn-imm', 'rukn-imm-hide');
            if (window.__RUKN_MOBILE__) bridge.win.setFullscreen(false).catch(() => {});
        };
    }, []);
    useEffect(() => {
        document.body.classList.toggle('rukn-imm-hide', !chrome);
    }, [chrome]);

    const goPage = useCallback((p) => {
        const next = clampPage(p);
        setPage(next);
        setSelected(null);
    }, []);
    const turn = useCallback((delta) => {
        setPage((p) => nextPage(p, delta));
        setSelected(null);
    }, []);

    const toggleFullscreen = useCallback(async () => {
        if (isFullscreen) { await exitFullscreen(); setIsFullscreen(false); }
        else { const ok = await enterFullscreen(); if (ok) setIsFullscreen(true); }
    }, [isFullscreen]);

    useEffect(() => {
        if (!mushaf) return;
        const first = mushaf.ayatOnPage(page)[0];
        rememberPage(page, first ? first[0] : undefined, first ? first[1] : undefined);
    }, [page, mushaf]);

    useEffect(() => {
        const onKey = (e) => {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.key === 'Escape') {
                e.preventDefault();
                if (sheet) setSheet(null);
                else if (selected) setSelected(null);
                else if (isFullscreen) toggleFullscreen();
                else onExit();
            } else if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); }
            else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleFullscreen(); }
            else if (e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); turn(1); }
            else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); turn(-1); }
            else if (e.key === 'Home') goPage(1);
            else if (e.key === 'End') goPage(604);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [turn, goPage, sheet, selected, onExit, toggleFullscreen, isFullscreen]);

    /* swipe (RTL: swipe right = next page) vs tap (toggle chrome);
     * a swipe never counts as a tap, control taps never toggle. */
    const onPointerDown = (e) => { pointer.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
    const onPointerUp = (e) => {
        const start = pointer.current;
        pointer.current = null;
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            turn(swipeToPageDelta(dx > 0 ? 'right' : 'left'));
            return;
        }
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - start.t < 400) {
            if (selected) setSelected(null);
            else setChrome((c) => !c);
        }
    };

    const selectAyah = (s, a) => { setSelected({ s, a }); setChrome(true); };
    const selText = selected ? ayahText(quran, selected.s, selected.a) : '';
    const selRef = selected ? ayahRef(quran, selected.s, selected.a) : '';
    const bookmarkId = selected ? `ayah:${selected.s}:${selected.a}` : '';
    const isBookmarked = bookmarkId ? bookmarks.includes(bookmarkId) : false;

    const playAyah = async () => {
        if (!selected) return;
        try {
            const reciters = await bridge.data('mp3quran');
            const list = Array.isArray(reciters) ? reciters : (reciters?.reciters || []);
            const reciter = list.find((r) => String(r.suras || '').split(',').map(Number).includes(selected.s)) || list[0];
            if (!reciter) throw new Error('no reciter');
            const r = await bridge.audio.resolve({ reciter, surah: selected.s });
            if (!r || !r.url) { toast('التلاوة غير متاحة دون اتصال', 'err'); return; }
            play({
                src: bridge.safeMedia(r.url),
                title: reciter.name,
                sub: `${selRef}`,
                local: r.source === 'local',
                key: `ayah-${reciter.id}-${selected.s}-${selected.a}`,
            });
            toast('بدأت تلاوة السورة من القارئ المختار');
        } catch (_) { toast('تعذر تشغيل التلاوة', 'err'); }
    };

    const openTafsir = async () => {
        setSheet('tafsir');
        if (!tafseer) {
            try { setTafseer(await bridge.data('tafseerMouaser')); }
            catch (_) { setTafseer([]); }
        }
    };
    const tafsirEntry = (tafseer && selected)
        ? tafseer.find((t) => Number(t.sura_no) === selected.s && Number(t.aya_no) === selected.a)
        : null;

    const toggleBookmark = async () => {
        if (!selected) return;
        try {
            const on = await bridge.bookmarks.toggle(bookmarkId);
            setBookmarks((b) => (on ? [bookmarkId, ...b.filter((x) => x !== bookmarkId)] : b.filter((x) => x !== bookmarkId)));
            toast(on ? 'أُضيفت العلامة' : 'أُزيلت العلامة');
        } catch (_) { toast('تعذر حفظ العلامة', 'err'); }
    };

    const copyAyah = async () => {
        const ok = await copyText(`${selText}\n${selRef}`);
        toast(ok ? 'نُسخت الآية' : 'تعذر النسخ', ok ? 'ok' : 'err');
    };
    const shareAyah = async () => {
        const text = `${selText}\n${selRef}`;
        if (navigator.share) {
            try { await navigator.share({ text }); return; } catch (_) { /* fall through */ }
        }
        setSheet('share');
    };

    const finishWird = () => {
        const st = loadState();
        if (!st.plan) { onExit(); return; }
        saveState({ ...st, plan: completeWird(st.plan) });
        setWird(null);
        toast('أحسنت! تم ورد اليوم');
        setTimeout(onExit, 500);
    };

    if (loadError) {
        return (
            <div className="page">
                <EmptyState icon="search" title="بيانات صفحات المصحف غير متوفرة" />
                <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                    <button className="btn btn-gold" onClick={() => { setSetting('reading_mode', 'scroll'); onExit(); }}>القراءة بالتمرير</button>
                    <button className="btn btn-ghost" onClick={onExit}>عودة</button>
                </div>
            </div>
        );
    }
    if (!lines || !mushaf) {
        return <div className="loading-block"><div className="spinner" /><span>جاري فتح المصحف…</span></div>;
    }

    const pageLines = lines[String(page)] || [];
    const starts = mushaf.surahStartsOnPage(page);
    const firstAyah = mushaf.ayatOnPage(page)[0];
    const headSurah = firstAyah ? firstAyah[0] : surahOfPage(page);
    const notes = listNotes();
    const surahStart = mushaf.surahStartPage(headSurah) || 1;
    const surahEnd = headSurah < 114 ? (mushaf.surahStartPage(headSurah + 1) || 605) - 1 : 604;
    const surahFraction = surahEnd > surahStart ? (page - surahStart) / (surahEnd - surahStart) : 0;
    const wirdProgress = (wirdMode && wird && !wird.done)
        ? wirdReadingProgress(wird, headSurah, surahFraction)
        : null;
    void notesTick;

    return (
        <div className={`mushaf-reader${chrome ? '' : ' chrome-hidden'}`} dir="rtl">
            <div className={`mushaf-chrome top${isFullscreen ? ' reader-fs-bar' : ''}`}>
                <button className="mc-btn" onClick={onExit}><ArrowRight size={14} /> خروج</button>
                <div>
                    <div className="mc-title">سورة {surahName(quran, headSurah)}</div>
                    <div className="mc-sub">صفحة {fmt(page)} من {fmt(604)} · الجزء {fmt(mushaf.divisionsOnPage(page).juz)}</div>
                </div>
                <span style={{ flex: 1 }} />
                {wirdMode && wird && !wird.done ? (
                    <button className="mc-btn on" onClick={finishWird}><Check size={14} /> تم الورد (ص {fmt(wird.start)}–{fmt(wird.end)})</button>
                ) : null}
                <button className="mc-btn" onClick={() => setSheet('index')}><List size={14} /> الفهرس</button>
                <button className="mc-btn" onClick={() => setSheet('notes')}><NotebookPen size={14} /> ملاحظاتي{notes.length ? ` (${fmt(notes.length)})` : ''}</button>
                <button className="mc-btn" onClick={toggleFullscreen} title="ملء الشاشة (F11 أو F — للخروج Esc)">
                    {isFullscreen ? <><Minimize size={14} /> خروج من ملء الشاشة</> : <><Maximize size={14} /> ملء الشاشة</>}
                </button>
                <button className="mc-btn icon-only" title="إعدادات القراءة" onClick={() => setSheet('settings')}><Settings2 size={16} /></button>
            </div>

            {chrome && wirdProgress ? <WirdProgressStrip progress={wirdProgress} wird={wird} /> : null}
            <div className="mushaf-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
                <MushafPageView
                    page={page} lines={pageLines} starts={starts} quran={quran}
                    tint={tint} headerStyle={headerStyle} basmala={basmala}
                    selected={selected} onSelectAyah={selectAyah} juz={mushaf.divisionsOnPage(page).juz}
                />
            </div>

            {selected ? (
                <div className="ayah-pill" role="toolbar" aria-label="أدوات الآية">
                    <div className="ayah-pill-inner">
                        <span className="pill-ref">{selRef}</span>
                        <button title="استماع" aria-label="استماع" onClick={playAyah}><Play size={19} /></button>
                        <button title="التفسير" aria-label="التفسير" onClick={openTafsir}><BookOpenText size={19} /></button>
                        <button title="علامة" aria-label="علامة" className={isBookmarked ? 'on' : ''} onClick={toggleBookmark}><Bookmark size={19} /></button>
                        <button title="ملاحظة" aria-label="ملاحظة" onClick={() => { setNoteDraft(getNote(selected.s, selected.a)?.text || ''); setSheet('note'); }}><NotebookPen size={19} /></button>
                        <button title="نسخ" aria-label="نسخ" onClick={copyAyah}><Copy size={19} /></button>
                        <button title="مشاركة" aria-label="مشاركة" onClick={shareAyah}><Share2 size={19} /></button>
                        <span className="pill-sep" />
                        <button title="إغلاق" aria-label="إغلاق" onClick={() => setSelected(null)}><X size={17} /></button>
                    </div>
                </div>
            ) : null}

            <div className="mushaf-chrome bottom">
                <button className="mc-btn" disabled={page <= 1} onClick={() => turn(-1)}><ChevronRight size={15} /> السابقة</button>
                <input className="mushaf-page-range" type="range" min="1" max="604" value={page} dir="ltr"
                    aria-label="التنقل بين الصفحات" onChange={(e) => goPage(Number(e.target.value))} />
                <span className="mc-sub">{fmt(page)} / {fmt(604)}</span>
                <button className="mc-btn" disabled={page >= 604} onClick={() => turn(1)}>التالية <ChevronLeft size={15} /></button>
            </div>

            {sheet ? (
                <div className="mushaf-sheet-wrap" onClick={() => setSheet(null)}>
                    <div className="mushaf-sheet" onClick={(e) => e.stopPropagation()}>
                        {sheet === 'tafsir' && selected ? (
                            <>
                                <div className="row-between"><h3>التفسير الميسر — {selRef}</h3>
                                    <button className="mc-btn icon-only" onClick={() => setSheet(null)}><X size={15} /></button></div>
                                <p className="sheet-ayah">{selText}</p>
                                {tafseer === null
                                    ? <p className="sheet-text">جاري تحميل التفسير…</p>
                                    : tafsirEntry
                                        ? <p className="sheet-text">{tafsirEntry.aya_tafseer}</p>
                                        : <p className="sheet-text">لا يوجد تفسير متاح لهذه الآية في البيانات المدمجة.</p>}
                            </>
                        ) : null}
                        {sheet === 'note' && selected ? (
                            <>
                                <div className="row-between"><h3>ملاحظة خاصة — {selRef}</h3>
                                    <button className="mc-btn icon-only" onClick={() => setSheet(null)}><X size={15} /></button></div>
                                <p className="sheet-ayah">{selText}</p>
                                <textarea rows={4} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
                                    placeholder="اكتب ملاحظتك… تبقى على جهازك فقط" />
                                <div className="row mt-16" style={{ gap: 8, justifyContent: 'flex-end' }}>
                                    {getNote(selected.s, selected.a) ? (
                                        <button className="mc-btn" onClick={() => { deleteNote(selected.s, selected.a); setNotesTick((t) => t + 1); setSheet(null); toast('حُذفت الملاحظة'); }}>
                                            <Trash2 size={14} /> حذف
                                        </button>
                                    ) : null}
                                    <button className="mc-btn on" onClick={() => { setNote(selected.s, selected.a, noteDraft); setNotesTick((t) => t + 1); setSheet(null); toast('حُفظت الملاحظة'); }}>
                                        <Save size={14} /> حفظ
                                    </button>
                                </div>
                            </>
                        ) : null}
                        {sheet === 'notes' ? (
                            <>
                                <div className="row-between"><h3>ملاحظاتي على الآيات</h3>
                                    <button className="mc-btn icon-only" onClick={() => setSheet(null)}><X size={15} /></button></div>
                                {notes.length === 0
                                    ? <p className="sheet-text">لا ملاحظات بعد. اضغط أي آية ثم أيقونة الملاحظة.</p>
                                    : notes.map((n) => (
                                        <div key={`${n.surah}:${n.ayah}`} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid rgba(231,196,106,.18)', gap: 10 }}>
                                            <button className="mc-btn" onClick={() => { goPage(mushaf.pageOfAyah(n.surah, n.ayah) || 1); setSelected({ s: n.surah, a: n.ayah }); setSheet(null); }}>
                                                {ayahRef(quran, n.surah, n.ayah)}
                                            </button>
                                            <span className="sheet-text" style={{ flex: 1 }}>{n.text}</span>
                                            <button className="mc-btn icon-only" title="حذف" onClick={() => { deleteNote(n.surah, n.ayah); setNotesTick((t) => t + 1); }}><Trash2 size={14} /></button>
                                        </div>
                                    ))}
                            </>
                        ) : null}
                        {sheet === 'share' && selected ? (
                            <>
                                <div className="row-between"><h3>مشاركة الآية</h3>
                                    <button className="mc-btn icon-only" onClick={() => setSheet(null)}><X size={15} /></button></div>
                                <p className="sheet-ayah">{selText}</p>
                                <p className="sheet-text" style={{ textAlign: 'center' }}>{selRef}</p>
                                <div className="row mt-16" style={{ justifyContent: 'center' }}>
                                    <button className="mc-btn on" onClick={async () => { await copyAyah(); setSheet(null); }}><Copy size={14} /> نسخ النص للمشاركة</button>
                                </div>
                            </>
                        ) : null}
                        {sheet === 'settings' ? (
                            <>
                                <div className="row-between"><h3>إعدادات قراءة المصحف</h3>
                                    <button className="mc-btn icon-only" onClick={() => setSheet(null)}><X size={15} /></button></div>
                                <p className="sheet-text" style={{ fontWeight: 900 }}>لون الصفحة</p>
                                <div className="swatch-row">
                                    {[['dark', 'داكن'], ['sepia', 'سيبيا'], ['white', 'أبيض'], ['olive', 'زيتوني']].map(([v, label]) => (
                                        <button key={v} className={`swatch ${v}${tint === v ? ' on' : ''}`}
                                            onClick={() => setSetting('mushaf_color', v)}>{label}</button>
                                    ))}
                                </div>
                                <p className="sheet-text" style={{ fontWeight: 900, marginTop: 16 }}>عنوان السورة</p>
                                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                                    {[['madani', 'المدني المطبوع'], ['gold', 'إطار ذهبي'], ['minimal', 'بسيط']].map(([v, label]) => (
                                        <button key={v} className={`mc-btn${headerStyle === v ? ' on' : ''}`}
                                            onClick={() => setSetting('mushaf_header', v)}>{label}</button>
                                    ))}
                                </div>
                                <p className="sheet-text" style={{ fontWeight: 900, marginTop: 16 }}>طريقة القراءة</p>
                                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                                    <button className="mc-btn on"><BookOpen size={14} /> تقليب بالأسهم الجانبية — صفحة واحدة</button>
                                    <button className="mc-btn" onClick={() => { setSetting('reading_mode', 'scroll'); setSheet(null); onExit(); }}>
                                        <Rows3 size={14} /> تمرير للأسفل
                                    </button>
                                </div>
                                <p className="sheet-text" style={{ marginTop: 14, fontSize: 12.5, opacity: .8 }}>
                                    الأسهم للتقليب، والمسح يمينًا للصفحة التالية، واضغط الصفحة لإخفاء الأدوات أو إظهارها، وEsc للخروج.
                                </p>
                            </>
                        ) : null}
                        {sheet === 'index' ? (
                            <>
                                <div className="row-between"><h3>فهرس المصحف</h3>
                                    <button className="mc-btn icon-only" onClick={() => setSheet(null)}><X size={15} /></button></div>
                                <div className="row mt-16" style={{ gap: 8 }}>
                                    <input type="number" min="1" max="604" value={jumpValue} placeholder="رقم الصفحة (١–٦٠٤)"
                                        onChange={(e) => setJumpValue(e.target.value)} style={{ maxWidth: 220 }} />
                                    <button className="mc-btn on" onClick={() => { const p = clampPage(Number(jumpValue) || page); goPage(p); setSheet(null); }}>اذهب</button>
                                </div>
                                <p className="sheet-text" style={{ fontWeight: 900, marginTop: 16 }}>السور</p>
                                <div className="mushaf-index-grid">
                                    {quran.map((s) => (
                                        <button key={s.Number} className={`chip${s.Number === headSurah ? ' active' : ''}`}
                                            onClick={() => { goPage(mushaf.surahStartPage(s.Number) || SURAH_START_PAGES[s.Number - 1]); setSheet(null); }}>
                                            {fmt(s.Number)}. {s.Name} · ص {fmt(mushaf.surahStartPage(s.Number) || SURAH_START_PAGES[s.Number - 1])}
                                        </button>
                                    ))}
                                </div>
                                <p className="sheet-text" style={{ fontWeight: 900, marginTop: 16 }}>الأجزاء</p>
                                <div className="mushaf-index-grid">
                                    {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                                        <button key={j} className="chip"
                                            onClick={() => { goPage(mushaf.juzStartPage(j) || juzPages(j).start); setSheet(null); }}>
                                            الجزء {fmt(j)} · ص {fmt(mushaf.juzStartPage(j) || juzPages(j).start)}
                                        </button>
                                    ))}
                                </div>
                            </>
                        ) : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}

/* ---------------- scroll mode (option / fallback) ---------------- */
function QuranSurahScroll({ surahNo, quran }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const [showEn, setShowEn] = useState(false);
    const [copied, setCopied] = useState(false);
    const surah = quran.find((s) => s.Number === surahNo);
    const verses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const fontSize = Number(settings?.font_size_quran) || 30;
    if (!surah || !verses.length) {
        return <div className="page"><EmptyState icon="search" title="السورة غير متوفرة" /></div>;
    }
    const showBasmalah = surah.Number !== 1 && surah.Number !== 9;
    const basmala = ayahText(quran, 1, 1);
    const copySurah = async () => {
        const text = `${surah.Name}\n${showBasmalah ? basmala + '\n' : ''}${verses.map((v) => `${v.ar} ۝${arabicNum(v.id)}`).join('\n')}`;
        const ok = await copyText(text);
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
        else toast('تعذر النسخ', 'err');
    };
    const zoom = (d) => setSetting('font_size_quran', Math.min(64, Math.max(18, fontSize + d)));
    const prev = surah.Number > 1 ? quran.find((s) => s.Number === surah.Number - 1) : null;
    const next = surah.Number < 114 ? quran.find((s) => s.Number === surah.Number + 1) : null;
    return (
        <div className="page">
            <div className="row-between mb-16" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/quran')}><ChevronRight size={14} /> السور</button>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={14} /> تقليب الصفحات</button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    <button className={`btn btn-ghost btn-sm ${showEn ? 'text-gold' : ''}`} onClick={() => setShowEn(!showEn)}><Languages size={14} /> ترجمة</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tafseer/' + surah.Number)}><BookOpenText size={14} /> التفسير</button>
                    <button className={`btn btn-ghost btn-sm ${copied ? 'text-gold' : ''}`} onClick={copySurah}>
                        {copied ? <Check size={14} /> : <Copy size={14} />} نسخ
                    </button>
                </div>
            </div>
            <div className="mushaf-header fade-in">
                <div className="mushaf-title ayah-font">{surah.Name}</div>
                <div className="mushaf-title-en">{surah.Name_Translation}</div>
                <div className="row wrap mt-8" style={{ justifyContent: 'center', gap: 6 }}>
                    <span className="chip" style={{ fontSize: 11 }}>ترتيبها {arabicNum(surah.Number)}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{surah.Descent}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{arabicNum(surah.Number_Verses || 0)} آية</span>
                </div>
            </div>
            <div className="mushaf-card fade-in">
                {showBasmalah ? <div className="mushaf-basmalah ayah-font">{basmala}</div> : null}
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
            <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                {prev ? <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number - 1))}><ChevronRight size={15} /> {prev.Name}</button> : null}
                {next ? <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number + 1))}>{next.Name} <ChevronLeft size={15} /></button> : null}
            </div>
        </div>
    );
}

/* ---------------- index + routing ---------------- */
export default function QuranPage({ surah }) {
    const { settings } = useSettings();
    const route = useRoute();
    const [quran, setQuran] = useState(null);
    const [q, setQ] = useState('');
    const [indexTab, setIndexTab] = useState('surah');
    const [loading, setLoading] = useState(true);
    const [jump, setJump] = useState('');

    useEffect(() => {
        bridge.data('quran')
            .then((d) => { setQuran(d); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل المصحف…</span></div>;
    }
    if (!quran) return <div className="page"><EmptyState icon="search" title="المصحف غير متوفر" /></div>;

    const readingMode = settings?.reading_mode === 'scroll' ? 'scroll' : 'flip';
    const wirdMode = route.query?.wird === '1';
    const pageParam = route.query?.page ? clampPage(Number(route.query.page)) : null;

    if (readingMode === 'flip' && (surah || pageParam || wirdMode)) {
        let initial = pageParam;
        if (!initial && wirdMode) {
            const st = loadState();
            const w = st.plan ? todaysWird(st.plan) : null;
            initial = w && !w.done ? w.start : loadReaderState().page;
        }
        if (!initial && surah) initial = SURAH_START_PAGES[surah - 1] || 1;
        return (
            <MushafReader
                key={`${surah || ''}-${pageParam || ''}-${wirdMode ? 'wird' : ''}`}
                quran={quran} initialPage={initial || 1} wirdMode={wirdMode}
                onExit={() => navigate('/quran')}
            />
        );
    }
    if (surah) return <QuranSurahScroll surahNo={surah} quran={quran} />;

    const f = q.trim();
    const list = quran.filter((s) => !f || s.Name.includes(f) || (s.Name_Translation || '').toLowerCase().includes(f.toLowerCase()));
    const last = loadReaderState();

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> المصحف الشريف</h1>
                <p className="page-sub">مصحف المدينة النبوية — ٦٠٤ صفحات كما في المطبوع، بالرسم العثماني</p>
            </div>

            <div className="card card-hover mb-16" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <BookOpen size={22} color="var(--gold)" />
                <div className="grow">
                    <div style={{ fontWeight: 900 }}>متابعة القراءة</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                        آخر موضع: سورة {surahName(quran, last.surah || 1)} · صفحة {fmt(last.page || 1)}
                    </div>
                </div>
                <button className="btn btn-gold" onClick={() => navigate(`/quran?page=${clampPage(last.page || 1)}`)}>افتح المصحف</button>
                <button className="btn btn-ghost" onClick={() => navigate('/quran?page=1')}>من البداية</button>
            </div>

            <div className="row mb-16" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="seg" role="tablist" aria-label="فهرس المصحف">
                    <button className={indexTab === 'surah' ? 'on' : ''} onClick={() => setIndexTab('surah')}>السور (114)</button>
                    <button className={indexTab === 'juz' ? 'on' : ''} onClick={() => setIndexTab('juz')}>الأجزاء (30)</button>
                </span>
                <span className="row" style={{ gap: 6 }}>
                    <input className="input" type="number" min="1" max="604" value={jump} placeholder="صفحة…"
                        style={{ width: 110 }} onChange={(e) => setJump(e.target.value)} />
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/quran?page=${clampPage(Number(jump) || 1)}`)}>اذهب لصفحة</button>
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
                                        {s.Name_Translation} · {s.Descent} · {s.Number_Verses} آية · ص {fmt(SURAH_START_PAGES[s.Number - 1])}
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
                            <button key={j} className="card card-hover" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate(`/quran?page=${r.start}`)}>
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
