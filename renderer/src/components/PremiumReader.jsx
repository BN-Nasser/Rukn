import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    BookOpen, Bookmark, ChevronLeft, ChevronRight, Clock, Eraser, Highlighter, List,
    Minus, NotebookPen, PenLine, Plus, RotateCcw, ScrollText, Search, Settings2,
    StickyNote, Trash2, Undo2, X,
} from 'lucide-react';
import {
    READER_THEMES, addNote, addStroke, buildChapters, clearPageStrokes, fitBlocks,
    loadPrefs, loadReaderState, pageBudget, pageFromScrollRatio, pageOfBlock,
    paginate, parseBlocks, pdfFragment, scrollRatioForPage,
    readingMinutes, savePrefs, saveReaderState, searchBlocks,
    toggleBookmark, undoStroke, wordCount,
} from '../lib/reader-core';

const THEME_LABELS = { emerald: 'زمردي', sepia: 'كريمي', paper: 'ورقي', midnight: 'ليلي' };
const PEN_COLORS = ['#e7c46a', '#e4572e', '#2e9e6b', '#3a7bd5', '#c94f7c'];
const HL_COLORS = ['#e7c46a', '#8fd694', '#8ec5ff', '#ffb3c7', '#d3b8ff'];

export default function PremiumReader({ id, title, subtitle, text, pdfUrl, onClose, embedded = false, cover = null }) {
    const rawBlocks = useMemo(() => (pdfUrl ? [] : parseBlocks(text)), [text, pdfUrl]);
    const [prefs, setPrefs] = useState(loadPrefs);
    /* Embedded (seerah/article/history/fatwa/khutbah) the sheet fills
     * the page width instead of floating in a void; the user's own
     * wider setting still wins. */
    const effWidth = embedded ? Math.max(prefs.width, 1040) : prefs.width;
    const [stage, setStage] = useState({ w: 0, h: 0 });
    const stageRef = useRef(null);
    useEffect(() => {
        const el = stageRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(([e]) => {
            const { width, height } = e.contentRect;
            setStage((prev) => (Math.abs(prev.w - width) > 24 || Math.abs(prev.h - height) > 24
                ? { w: width, h: height } : prev));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    /* Measure the real average glyph width of this book's text so a
     * page is filled yet never cut (Arabic glyphs are far narrower
     * than a Latin-based estimate). */
    const [fontsReady, setFontsReady] = useState(false);
    useEffect(() => { document.fonts?.ready.then(() => setFontsReady(true)); }, []);
    const charWidth = useMemo(() => {
        try {
            const sample = rawBlocks.slice(0, 40).map((b) => b.text).join(' ').slice(0, 3000);
            if (sample.length < 80) return 0;
            const ctx = document.createElement('canvas').getContext('2d');
            const family = getComputedStyle(document.documentElement)
                .getPropertyValue('--font-quran').trim()
                || '"Quran Uthmani", "Noto Naskh Arabic", serif';
            ctx.font = `${prefs.fontSize}px ${family}`;
            return ctx.measureText(sample).width / sample.length;
        } catch (_) { return 0; }
    }, [rawBlocks, prefs.fontSize, fontsReady]);
    const budget = useMemo(() => pageBudget({
        stageW: stage.w, stageH: stage.h, fontSize: prefs.fontSize,
        lineHeight: prefs.lineHeight, width: effWidth, margin: prefs.margin, charWidth,
    }), [stage, prefs.fontSize, prefs.lineHeight, effWidth, prefs.margin, charWidth]);
    /* No block may be bigger than a page: classical seerah/history
     * walls (thousands of chars, no punctuation) are re-split at word
     * boundaries — text untouched — so a page can never overflow and
     * get clipped. */
    const blocks = useMemo(
        () => fitBlocks(rawBlocks, Math.floor(budget * 0.9), Math.floor(budget * 0.45)),
        [rawBlocks, budget],
    );
    const chapters = useMemo(() => buildChapters(blocks), [blocks]);
    const pages = useMemo(
        /* first page also carries the title block */
        () => paginate(blocks, budget, Math.floor(budget * 0.45)),
        [blocks, budget],
    );
    const [state, setState] = useState(() => loadReaderState(id));
    const [page, setPage] = useState(() => Math.min(loadReaderState(id).page, 9999));
    const [panel, setPanel] = useState(null); /* toc|search|marks|notes|settings */
    const [query, setQuery] = useState('');
    const [noteDraft, setNoteDraft] = useState('');
    const [pen, setPen] = useState(false);
    const [penColor, setPenColor] = useState(PEN_COLORS[0]);
    const [hlColor, setHlColor] = useState(HL_COLORS[0]);
    const [jump, setJump] = useState('');
    const [penWidth, setPenWidth] = useState(3);
    const [pdfPage, setPdfPage] = useState(() => loadReaderState(id).page + 1);
    const [pdfZoom, setPdfZoom] = useState(null); /* null = fit whole page / fit width */
    const scrollRef = useRef(null);
    const canvasRef = useRef(null);
    const drawing = useRef(null);
    const total = pdfUrl ? 0 : pages.length;
    const cur = pdfUrl ? pdfPage - 1 : Math.min(page, Math.max(0, total - 1));
    const progress = total > 1 ? Math.round((cur / (total - 1)) * 100) : 100;
    const results = useMemo(() => searchBlocks(blocks, query), [blocks, query]);
    const chapterTitle = useMemo(() => {
        if (pdfUrl || !pages[cur]) return '';
        const first = pages[cur][0];
        let name = chapters[0]?.title || '';
        for (const c of chapters) if (c.blockIndex <= first) name = c.title;
        return name;
    }, [chapters, pages, cur, pdfUrl]);

    const persist = useCallback((next) => {
        setState(next);
        saveReaderState(id, next);
    }, [id]);

    /* Resume: clamp saved page once pagination is known, then keep the
     * saved position in lock-step so closing anywhere reopens here. */
    useEffect(() => { if (!pdfUrl && page > total - 1) setPage(Math.max(0, total - 1)); }, [total]); // eslint-disable-line
    useEffect(() => {
        saveReaderState(id, { ...state, page: cur });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cur, id]);
    useEffect(() => { savePrefs(prefs); }, [prefs]);
    useEffect(() => {
        if (prefs.mode === 'scroll' && scrollRef.current && state.scrollRatio > 0) {
            const el = scrollRef.current;
            el.scrollTop = state.scrollRatio * (el.scrollHeight - el.clientHeight);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [prefs.mode]);

    const go = useCallback((p) => {
        if (pdfUrl) { setPdfPage(Math.max(1, p + 1)); return; }
        const target = Math.min(total - 1, Math.max(0, p));
        setPage(target);
        const el = scrollRef.current;
        if (!el) return;
        if (prefs.mode === 'scroll') {
            el.scrollTo({ top: scrollRatioForPage(target, total) * (el.scrollHeight - el.clientHeight), behavior: 'smooth' });
        } else el.scrollTo({ top: 0 });
    }, [pdfUrl, total, prefs.mode]);

    /* Switch navigation keeping the reading position: the current page
     * becomes the scroll offset and vice versa. Persisted via prefs. */
    const setMode = useCallback((mode) => {
        if (mode === prefs.mode) return;
        setPrefs((prev) => ({ ...prev, mode }));
        if (pdfUrl) return;
        requestAnimationFrame(() => {
            const el = scrollRef.current;
            if (!el) return;
            el.scrollTop = mode === 'scroll'
                ? scrollRatioForPage(cur, total) * (el.scrollHeight - el.clientHeight)
                : 0;
        });
    }, [prefs.mode, pdfUrl, cur, total]);

    const scrollByViewport = useCallback((dir) => {
        const el = scrollRef.current;
        if (el) el.scrollBy({ top: dir * el.clientHeight * 0.85, behavior: 'smooth' });
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
            if (prefs.mode === 'scroll' && !pdfUrl) {
                if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); scrollByViewport(1); }
                if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); scrollByViewport(-1); }
            } else {
                if (e.key === 'ArrowLeft' || e.key === 'PageDown') go(cur + 1);
                if (e.key === 'ArrowRight' || e.key === 'PageUp') go(cur - 1);
            }
            if (e.key === 'Escape') { if (panel) setPanel(null); else if (pen) setPen(false); else onClose?.(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [cur, go, panel, pen, onClose, prefs.mode, pdfUrl, scrollByViewport]);

    /* ---- pen annotation canvas (normalized coords, per page) ---- */
    const drawStrokes = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const s of state.strokes[cur] || []) {
            ctx.strokeStyle = s.color; ctx.lineWidth = s.width;
            ctx.beginPath();
            s.points.forEach(([x, y], i) => {
                const px = x * rect.width; const py = y * rect.height;
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            });
            ctx.stroke();
        }
    }, [state.strokes, cur]);
    useEffect(() => { drawStrokes(); const t = setTimeout(drawStrokes, 60); return () => clearTimeout(t); }, [drawStrokes, prefs, panel, pen]);
    useEffect(() => {
        window.addEventListener('resize', drawStrokes);
        return () => window.removeEventListener('resize', drawStrokes);
    }, [drawStrokes]);

    const penPoint = (e) => {
        const rect = canvasRef.current.getBoundingClientRect();
        return [
            Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
            Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
        ];
    };
    const penDown = (e) => {
        if (!pen) return;
        e.preventDefault();
        try { canvasRef.current.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ }
        drawing.current = { id: `s${Date.now()}`, color: penColor, width: penWidth, points: [penPoint(e)] };
    };
    const penMove = (e) => {
        if (!pen || !drawing.current) return;
        drawing.current.points.push(penPoint(e));
        const canvas = canvasRef.current; const rect = canvas.getBoundingClientRect();
        const ctx = canvas.getContext('2d');
        const pts = drawing.current.points;
        const [x1, y1] = pts[pts.length - 2]; const [x2, y2] = pts[pts.length - 1];
        ctx.strokeStyle = penColor; ctx.lineWidth = penWidth; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1 * rect.width, y1 * rect.height);
        ctx.lineTo(x2 * rect.width, y2 * rect.height); ctx.stroke();
    };
    const penUp = () => {
        if (!drawing.current) return;
        persist(addStroke(state, cur, drawing.current));
        drawing.current = null;
    };

    const highlightSelection = () => {
        const sel = String(window.getSelection?.() || '').trim();
        if (!sel) return;
        persist({
            ...state,
            highlights: [{ id: `h${Date.now()}`, page: cur, text: sel.slice(0, 500), color: hlColor }, ...state.highlights],
        });
        setPanel('marks');
    };

    const toolBtn = (key, Icon, label, badge) => (
        <button type="button" title={label} aria-label={label}
            className={`pr-tool${panel === key ? ' on' : ''}`}
            onClick={() => setPanel(panel === key ? null : key)}>
            <Icon size={18} />
            {badge ? <i className="pr-badge">{badge}</i> : null}
        </button>
    );

    const pageBlocks = pdfUrl ? [] : (prefs.mode === 'scroll'
        ? blocks.map((_, i) => i)
        : (pages[cur] || []));

    return (
        <div className={`premium-reader theme-${prefs.theme} mode-${prefs.mode}${embedded ? ' embedded' : ''}`}
            role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : 'true'} aria-label={title}>
            <div className="pr-progress"><i style={{ width: `${progress}%` }} /></div>
            <header className="pr-top">
                {cover}
                <div className="pr-heading">
                    <b>{title}</b>
                    <span>{subtitle || chapterTitle}{chapterTitle && subtitle ? ` · ${chapterTitle}` : ''}</span>
                </div>
                {!pdfUrl ? (
                    <span className="pr-meta"><Clock size={14} /> {readingMinutes(blocks)} دقيقة · {wordCount(blocks).toLocaleString('ar-EG')} كلمة</span>
                ) : null}
                <div className="pr-navmode" role="group" aria-label="طريقة التنقل في الكتاب">
                    <button type="button" aria-pressed={prefs.mode === 'page'}
                        className={prefs.mode === 'page' ? 'on' : ''}
                        title="تقليب الصفحات يمين وشمال — الصفحة كاملة قدامك"
                        onClick={() => setMode('page')}><BookOpen size={16} /> تقليب صفحات</button>
                    <button type="button" aria-pressed={prefs.mode === 'scroll'}
                        className={prefs.mode === 'scroll' ? 'on' : ''}
                        title="تمرير عمودي متواصل لتحت"
                        onClick={() => setMode('scroll')}><ScrollText size={16} /> تمرير لتحت</button>
                </div>
                <nav className="pr-tools">
                    {!pdfUrl ? toolBtn('toc', List, 'الفهرس') : null}
                    {!pdfUrl ? toolBtn('search', Search, 'بحث داخل الكتاب') : null}
                    <button type="button" title="علامة في الصفحة" aria-label="علامة في الصفحة"
                        className={`pr-tool${state.bookmarks.includes(cur) ? ' on' : ''}`}
                        onClick={() => persist(toggleBookmark(state, cur))}><Bookmark size={18} /></button>
                    {!pdfUrl ? (
                        <button type="button" title="تظليل النص المحدد" aria-label="تظليل النص المحدد"
                            className="pr-tool" onClick={highlightSelection}><Highlighter size={18} /></button>
                    ) : null}
                    <button type="button" title="قلم التعليق والرسم" aria-label="قلم التعليق والرسم"
                        className={`pr-tool${pen ? ' on' : ''}`} onClick={() => setPen(!pen)}><PenLine size={18} /></button>
                    {toolBtn('notes', StickyNote, 'ملاحظاتي', state.notes.length || null)}
                    {toolBtn('marks', NotebookPen, 'العلامات والتظليل',
                        (state.bookmarks.length + state.highlights.length) || null)}
                    {toolBtn('settings', Settings2, 'المظهر والخط')}
                    {onClose ? (
                        <button type="button" title="اقفل" aria-label="اقفل" className="pr-tool" onClick={onClose}>
                            <X size={19} />
                        </button>
                    ) : null}
                </nav>
            </header>

            {pen ? (
                <div className="pr-penbar">
                    <span>القلم</span>
                    {PEN_COLORS.map((c) => (
                        <button key={c} type="button" aria-label={`لون ${c}`}
                            className={`pr-pen-color${penColor === c ? ' on' : ''}`}
                            style={{ background: c }} onClick={() => setPenColor(c)} />
                    ))}
                    <button type="button" className="pr-tool" title="أرفع"
                        onClick={() => setPenWidth(Math.max(1, penWidth - 1))}><Minus size={15} /></button>
                    <b>{penWidth}</b>
                    <button type="button" className="pr-tool" title="أتخن"
                        onClick={() => setPenWidth(Math.min(10, penWidth + 1))}><Plus size={15} /></button>
                    <button type="button" className="pr-pen-act" onClick={() => persist(undoStroke(state, cur))}>
                        <Undo2 size={15} /> تراجع
                    </button>
                    <button type="button" className="pr-pen-act" onClick={() => persist(clearPageStrokes(state, cur))}>
                        <Eraser size={15} /> مسح الصفحة
                    </button>
                    <button type="button" className="pr-pen-act done" onClick={() => setPen(false)}>تم</button>
                </div>
            ) : null}

            <div className="pr-stage">
                <div className="pr-sheet-wrap" ref={stageRef}>
                    {pdfUrl ? (
                        <iframe className="pr-pdf" title={title}
                            key={`${prefs.mode}-${pdfPage}-${pdfZoom ?? 'fit'}`}
                            src={`${pdfUrl}${pdfFragment(prefs.mode, pdfPage, pdfZoom)}`} />
                    ) : (
                        <div className="pr-scroll" ref={scrollRef}
                            onScroll={(e) => {
                                if (prefs.mode !== 'scroll') return;
                                const el = e.currentTarget;
                                const ratio = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
                                const at = pageFromScrollRatio(ratio, total);
                                if (at !== cur) setPage(at);
                                saveReaderState(id, { ...state, page: at, scrollRatio: ratio });
                            }}>
                            <article className="pr-sheet" key={prefs.mode === 'page' ? cur : 'scroll'}
                                style={{
                                    maxWidth: effWidth, fontSize: prefs.fontSize, paddingInline: prefs.margin,
                                    lineHeight: prefs.lineHeight,
                                }}>
                                {cur === 0 && prefs.mode === 'page' ? (
                                    <div className="pr-titlepage">
                                        <span className="pr-ornament">✦</span>
                                        <h1>{title}</h1>
                                        {subtitle ? <p>{subtitle}</p> : null}
                                    </div>
                                ) : null}
                                {pageBlocks.map((bi) => {
                                    const b = blocks[bi];
                                    if (b.type === 'h') return <h2 key={b.id} className="pr-h">{b.text}</h2>;
                                    let parts = [{ t: b.text, c: null }];
                                    for (const h of state.highlights) {
                                        if (!h.text || !b.text.includes(h.text)) continue;
                                        parts = parts.flatMap((part) => {
                                            if (part.c || !part.t.includes(h.text)) return [part];
                                            const at = part.t.indexOf(h.text);
                                            return [
                                                { t: part.t.slice(0, at), c: null },
                                                { t: h.text, c: h.color || '#e7c46a' },
                                                { t: part.t.slice(at + h.text.length), c: null },
                                            ].filter((x) => x.t);
                                        });
                                    }
                                    return (
                                        <p key={b.id} className="pr-p">
                                            {parts.map((part, i) => (part.c
                                                ? <mark key={i} className="pr-mark" style={{ background: part.c }}>{part.t}</mark>
                                                : <React.Fragment key={i}>{part.t}</React.Fragment>))}
                                        </p>
                                    );
                                })}
                            </article>
                        </div>
                    )}
                    {prefs.mode === 'page' && !pen ? (
                        <>
                            <button type="button" className="pr-turn next" aria-label="الصفحة التالية"
                                disabled={!pdfUrl && cur >= total - 1} onClick={() => go(cur + 1)}>
                                <ChevronLeft size={26} /></button>
                            <button type="button" className="pr-turn prev" aria-label="الصفحة السابقة"
                                disabled={cur <= 0} onClick={() => go(cur - 1)}>
                                <ChevronRight size={26} /></button>
                        </>
                    ) : null}
                    <canvas ref={canvasRef} className={`pr-canvas${pen ? ' active' : ''}`}
                        onPointerDown={penDown} onPointerMove={penMove}
                        onPointerUp={penUp} onPointerCancel={penUp} />
                </div>

                {panel ? (
                    <aside className="pr-panel">
                        <div className="pr-panel-head">
                            <b>{{
                                toc: 'الفهرس', search: 'بحث داخل الكتاب', notes: 'ملاحظاتي',
                                marks: 'العلامات والتظليل', settings: 'المظهر والخط',
                            }[panel]}</b>
                            <button type="button" className="pr-tool" aria-label="اقفل اللوحة"
                                onClick={() => setPanel(null)}><X size={16} /></button>
                        </div>

                        {panel === 'toc' ? (
                            <>
                                <form className="pr-jump" onSubmit={(e) => {
                                    e.preventDefault();
                                    const p = Math.min(total, Math.max(1, +jump || 1));
                                    go(p - 1); setPanel(null);
                                }}>
                                    <input className="input" type="number" min={1} max={total} value={jump}
                                        placeholder={`اقفز لصفحة (1–${total})`}
                                        onChange={(e) => setJump(e.target.value)} />
                                    <button type="submit" className="btn btn-primary btn-sm">اذهب</button>
                                </form>
                                {chapters.map((c) => {
                            const p = pageOfBlock(pages, c.blockIndex);
                            return (
                                <button key={`${c.title}-${c.blockIndex}`} type="button"
                                    className={`pr-row${p === cur ? ' on' : ''}`}
                                    onClick={() => { go(p); setPanel(null); }}>
                                    <span>{c.title}</span><i>صفحة {p + 1}</i>
                                </button>
                            );
                                })}
                            </>
                        ) : null}

                        {panel === 'search' ? (
                            <>
                                <input className="input pr-search" autoFocus value={query}
                                    placeholder="ابحث عن كلمة أو عبارة…"
                                    onChange={(e) => setQuery(e.target.value)} />
                                {query.trim().length >= 2 && !results.length
                                    ? <p className="pr-empty">مفيش نتائج لـ«{query}»</p> : null}
                                {results.map((r) => (
                                    <button key={r.blockIndex} type="button" className="pr-row"
                                        onClick={() => { go(pageOfBlock(pages, r.blockIndex)); setPanel(null); }}>
                                        <span>{r.snippet}</span>
                                        <i>صفحة {pageOfBlock(pages, r.blockIndex) + 1}</i>
                                    </button>
                                ))}
                            </>
                        ) : null}

                        {panel === 'notes' ? (
                            <>
                                <textarea className="input pr-note-input" rows={3} value={noteDraft}
                                    placeholder={`ملاحظة على صفحة ${cur + 1}…`}
                                    onChange={(e) => setNoteDraft(e.target.value)} />
                                <button type="button" className="btn btn-primary btn-sm pr-note-add"
                                    disabled={!noteDraft.trim()}
                                    onClick={() => { persist(addNote(state, cur, noteDraft)); setNoteDraft(''); }}>
                                    <Plus size={15} /> أضف الملاحظة
                                </button>
                                {!state.notes.length
                                    ? <p className="pr-empty">لسه مفيش ملاحظات. اكتب أول ملاحظة على الصفحة دي.</p> : null}
                                {state.notes.map((n) => (
                                    <div key={n.id} className="pr-note">
                                        <button type="button" className="pr-note-jump" onClick={() => go(n.page)}>
                                            <i>صفحة {n.page + 1}</i><span>{n.text}</span>
                                        </button>
                                        <button type="button" className="pr-tool" aria-label="حذف الملاحظة"
                                            onClick={() => persist({ ...state, notes: state.notes.filter((x) => x.id !== n.id) })}>
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                ))}
                            </>
                        ) : null}

                        {panel === 'marks' ? (
                            <>
                                <span className="label">لون التظليل — حدّد نصًا ثم اضغط أيقونة التظليل</span>
                                <div className="pr-hl-row">
                                    {HL_COLORS.map((c) => (
                                        <button key={c} type="button" aria-label={`لون تظليل ${c}`}
                                            className={`pr-pen-color${hlColor === c ? ' on' : ''}`}
                                            style={{ background: c }} onClick={() => setHlColor(c)} />
                                    ))}
                                </div>
                                {!state.bookmarks.length && !state.highlights.length
                                    ? <p className="pr-empty">لسه مفيش علامات. حط علامة من الشريط العلوي أو ظلّل نصًا محددًا.</p> : null}
                                {state.bookmarks.map((p) => (
                                    <button key={p} type="button" className="pr-row" onClick={() => go(p)}>
                                        <span><Bookmark size={14} /> علامة</span><i>صفحة {p + 1}</i>
                                    </button>
                                ))}
                                {state.highlights.map((h) => (
                                    <div key={h.id} className="pr-note">
                                        <button type="button" className="pr-note-jump" onClick={() => go(h.page)}>
                                            <i>صفحة {h.page + 1}</i><span>«{h.text}»</span>
                                        </button>
                                        <button type="button" className="pr-tool" aria-label="حذف التظليل"
                                            onClick={() => persist({ ...state, highlights: state.highlights.filter((x) => x.id !== h.id) })}>
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                ))}
                            </>
                        ) : null}

                        {panel === 'settings' ? (
                            <div className="pr-settings">
                                <span className="label">لون الصفحة</span>
                                <div className="pr-theme-row">
                                    {READER_THEMES.map((t) => (
                                        <button key={t} type="button"
                                            className={`pr-theme-chip theme-${t}${prefs.theme === t ? ' on' : ''}`}
                                            onClick={() => setPrefs({ ...prefs, theme: t })}>
                                            <i /><span>{THEME_LABELS[t]}</span>
                                        </button>
                                    ))}
                                </div>
                                {[
                                    ['fontSize', 'حجم الخط', 16, 30, 1],
                                    ['lineHeight', 'مسافة السطور', 1.6, 2.6, 0.05],
                                    ['width', 'عرض الصفحة', 620, 1040, 20],
                                    ['margin', 'هوامش الصفحة', 24, 110, 2],
                                ].map(([key, label, lo, hi, step]) => (
                                    <label key={key} className="pr-range">
                                        <span>{label}</span>
                                        <input type="range" min={lo} max={hi} step={step} value={prefs[key]}
                                            onChange={(e) => setPrefs({ ...prefs, [key]: +e.target.value })} />
                                    </label>
                                ))}
                                <span className="label">طريقة القراءة</span>
                                <div className="pr-mode-row">
                                    <button type="button" className={prefs.mode === 'page' ? 'on' : ''}
                                        onClick={() => setMode('page')}><BookOpen size={15} /> تقليب يمين وشمال</button>
                                    <button type="button" className={prefs.mode === 'scroll' ? 'on' : ''}
                                        onClick={() => setMode('scroll')}><ScrollText size={15} /> تمرير لتحت</button>
                                </div>
                                <button type="button" className="pr-pen-act"
                                    onClick={() => setPrefs({ theme: 'emerald', fontSize: 21, lineHeight: 2.05, width: 820, margin: 64, mode: 'page' })}>
                                    <RotateCcw size={14} /> رجوع للافتراضي
                                </button>
                            </div>
                        ) : null}
                    </aside>
                ) : null}
            </div>

            <footer className="pr-bottom">
                <button type="button" className="pr-nav" disabled={!pdfUrl && prefs.mode === 'page' && cur >= total - 1}
                    onClick={() => (prefs.mode === 'scroll' && !pdfUrl ? scrollByViewport(1) : go(cur + 1))}>
                    {prefs.mode === 'scroll' && !pdfUrl ? 'انزل لتحت' : 'التالية'} <ChevronLeft size={17} />
                </button>
                {pdfUrl ? (
                    <span className="pr-pageinfo">
                        صفحة
                        <input className="input pr-page-input" type="number" min={1} value={pdfPage}
                            onChange={(e) => setPdfPage(Math.max(1, +e.target.value || 1))} />
                        <button type="button" className="pr-tool" title="تصغير"
                            onClick={() => setPdfZoom(Math.max(50, (pdfZoom ?? 110) - 10))}><Minus size={15} /></button>
                        <button type="button" className="pr-zoomfit" title="ملاءمة الصفحة"
                            onClick={() => setPdfZoom(null)}>{pdfZoom ? `${pdfZoom}٪` : 'ملاءمة'}</button>
                        <button type="button" className="pr-tool" title="تكبير"
                            onClick={() => setPdfZoom(Math.min(250, (pdfZoom ?? 110) + 10))}><Plus size={15} /></button>
                    </span>
                ) : (
                    <span className="pr-pageinfo">
                        صفحة {cur + 1} من {total} · {progress}٪
                        <input className="pr-scrub" type="range" min={0} max={Math.max(0, total - 1)}
                            value={cur} onChange={(e) => go(+e.target.value)} aria-label="التنقل بين الصفحات" />
                    </span>
                )}
                <button type="button" className="pr-nav" disabled={prefs.mode === 'page' && cur <= 0}
                    onClick={() => (prefs.mode === 'scroll' && !pdfUrl ? scrollByViewport(-1) : go(cur - 1))}>
                    <ChevronRight size={17} /> {prefs.mode === 'scroll' && !pdfUrl ? 'اطلع لفوق' : 'السابقة'}
                </button>
            </footer>
        </div>
    );
}
