/* Rukn 1.1.8 — PDF reader (pdf.js).
 * Shared reader features live here and in lib/reader-state.js; the Seer
 * text reader rework reuses the same store, the same highlight shape,
 * and the same TOC drawer — only the page rendering differs.
 *
 * Features:
 * - Continuous scroll rendering (pages render lazily as they enter view).
 * - Reading position: current page is saved write-through to disk on
 *   every page change (main-process reader-state store); reopening shows
 *   «متابعة من حيث توقفت» to jump back. «احفظ موضعي» sets an explicit
 *   bookmark (the bookmark wins over the last page on resume).
 * - Highlight pen (قلم بني): select text in pen mode → brown/gold
 *   highlight, saved per book, rendered on load; clicking a highlight
 *   removes it; «تظليلاتي» list jumps to each highlight.
 * - TOC drawer: manual entries ({ title, page }) + the PDF's own
 *   outline (when present); clicking an entry jumps to its page.
 *
 * Props: { fileUrl, docId, manualToc, title } */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { TextLayer } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { BookOpen, Bookmark, Highlighter, List, X, ChevronRight, ChevronLeft, MapPin, Trash2 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { mergeToc, resumePage, hasSavedPosition } from '../lib/reader-state';
import FullscreenButton from './FullscreenButton';

pdfjsLib.GlobalWorkerOptions.workerSrc = PdfWorker;

const PAGE_GAP = 16;

export default function PdfReader({ fileUrl, docId, manualToc = [], title = '' }) {
    const { toast } = useToasts();
    const containerRef = useRef(null);
    const pageRefs = useRef(new Map());
    const renderedRef = useRef(new Set());
    const observerRef = useRef(null);
    const saveTimerRef = useRef(null);
    const [doc, setDoc] = useState(null);
    const [numPages, setNumPages] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [savedEntry, setSavedEntry] = useState(null);
    const [resumeDismissed, setResumeDismissed] = useState(false);
    const [penOn, setPenOn] = useState(false);
    const [highlights, setHighlights] = useState([]);
    const [outline, setOutline] = useState([]);
    const [drawer, setDrawer] = useState(null); /* null | 'toc' | 'highlights' */
    const [flashId, setFlashId] = useState(null);
    const [pageInput, setPageInput] = useState('1');

    const toc = mergeToc(manualToc, outline);

    /* ---- load document + saved state ---- */
    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setLoadError('');
        setDoc(null);
        setNumPages(0);
        renderedRef.current = new Set();
        (async () => {
            try {
                const entry = await bridge.readerState.get(docId).catch(() => null);
                if (!cancelled && entry) {
                    setSavedEntry(entry);
                    setHighlights(Array.isArray(entry.highlights) ? entry.highlights : []);
                }
                const res = await fetch(fileUrl);
                if (!res.ok) throw new Error('تعذر تحميل ملف الكتاب');
                const data = new Uint8Array(await res.arrayBuffer());
                /* wasmUrl: the JPX (JPEG 2000) decoder lives in
                 * public/pdfjs/openjpeg.wasm — scanned books (e.g. Riyad
                 * al-Salihin) are JPX images; without it pdf.js renders
                 * their pages blank white. Served from the app origin
                 * (altaqwaa://app in production, the dev server in dev). */
                const wasmUrl = window.location.origin + '/pdfjs/';
                const pdf = await pdfjsLib.getDocument({ data, verbosity: 0, wasmUrl }).promise;
                if (cancelled) return;
                setDoc(pdf);
                setNumPages(pdf.numPages);
                setLoading(false);
                /* outline → pages */
                try {
                    const ol = await pdf.getOutline();
                    const flat = [];
                    const walk = async (items) => {
                        for (const it of items || []) {
                            let page = null;
                            try {
                                if (it.dest) {
                                    const dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
                                    if (dest && dest[0]) page = (await pdf.getPageIndex(dest[0])) + 1;
                                }
                            } catch (_) {}
                            if (page) flat.push({ title: it.title, page });
                            if (it.items) await walk(it.items);
                        }
                    };
                    await walk(ol);
                    if (!cancelled) setOutline(flat);
                } catch (_) { /* no outline — manual TOC only */ }
            } catch (e) {
                if (!cancelled) { setLoadError(e.message || 'تعذر فتح الكتاب'); setLoading(false); }
            }
        })();
        return () => { cancelled = true; };
    }, [fileUrl, docId]);

    /* ---- render one page (canvas + text layer) ----
     * Renders are SERIALIZED through a queue: pdf.js has a single worker,
     * and firing 6 JPX decodes at once makes every page take ~8s; queued,
     * the first visible page appears in ~2s and the rest follow. */
    const renderQueueRef = useRef(Promise.resolve());
    const renderPageNow = useCallback(async (n) => {
        const holder = pageRefs.current.get(n);
        if (!holder) return;
        try {
            const page = await doc.getPage(n);
            /* Width from the scroll container, not the holder: the holder
             * shrink-wraps its (initially 300px-default) canvas, so
             * measuring it rendered every page 300px wide. */
            const containerWidth = (containerRef.current?.clientWidth || 784) - 24;
            const base = page.getViewport({ scale: 1 });
            const scale = containerWidth / base.width;
            const viewport = page.getViewport({ scale });
            const canvas = holder.querySelector('canvas');
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            canvas.style.width = viewport.width + 'px';
            canvas.style.height = viewport.height + 'px';
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            const textLayer = holder.querySelector('.pdf-text-layer');
            if (textLayer) {
                textLayer.innerHTML = '';
                textLayer.style.width = viewport.width + 'px';
                textLayer.style.height = viewport.height + 'px';
                const tl = new TextLayer({
                    textContentSource: page.streamTextContent(),
                    container: textLayer,
                    viewport,
                });
                await tl.render();
            }
        } catch (e) { console.warn('[PdfReader] page ' + n + ' render failed:', e && e.message ? e.message : String(e)); }
    }, [doc]);
    const renderPage = useCallback((n) => {
        if (!doc || renderedRef.current.has(n)) return;
        renderedRef.current.add(n);
        renderQueueRef.current = renderQueueRef.current.then(() => renderPageNow(n)).catch(() => {});
    }, [doc, renderPageNow]);

    /* ---- observe which page is on screen (position tracking) ---- */
    useEffect(() => {
        if (!doc || !numPages) return;
        const root = containerRef.current;
        if (!root) return;
        const obs = new IntersectionObserver((entries) => {
            for (const en of entries) {
                const n = Number(en.target.dataset.page);
                if (en.isIntersecting) {
                    renderPage(n);
                    setCurrentPage((prev) => {
                        if (prev !== n) {
                            /* write-through: save on every page change */
                            clearTimeout(saveTimerRef.current);
                            saveTimerRef.current = setTimeout(() => {
                                bridge.readerState.setPage(docId, n).catch(() => {});
                            }, 150);
                        }
                        return n;
                    });
                }
            }
        }, { root, rootMargin: '400px 0px', threshold: 0.05 });
        observerRef.current = obs;
        pageRefs.current.forEach((el) => obs.observe(el));
        return () => obs.disconnect();
    }, [doc, numPages, renderPage, docId]);

    useEffect(() => () => clearTimeout(saveTimerRef.current), []);

    const scrollToPage = useCallback((n) => {
        const target = Math.min(Math.max(1, Math.floor(Number(n) || 1)), numPages || 1);
        const el = pageRefs.current.get(target);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCurrentPage(target);
        setPageInput(String(target));
        bridge.readerState.setPage(docId, target).catch(() => {});
    }, [numPages, docId]);

    /* ---- highlight pen: selection → highlight ---- */
    const onMouseUp = useCallback(() => {
        if (!penOn) return;
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const text = sel.toString().trim();
        if (!text) return;
        /* find which page the selection belongs to */
        let pageEl = null;
        let node = range.startContainer;
        while (node) {
            if (node.nodeType === 1 && node.dataset && node.dataset.page) { pageEl = node; break; }
            node = node.parentNode;
        }
        if (!pageEl) { sel.removeAllRanges(); return; }
        const pageNum = Number(pageEl.dataset.page);
        const layer = pageEl.querySelector('.pdf-text-layer');
        if (!layer) { sel.removeAllRanges(); return; }
        const layerRect = layer.getBoundingClientRect();
        const rects = [];
        for (const r of range.getClientRects()) {
            if (r.width < 2 || r.height < 2) continue;
            rects.push({
                x: (r.left - layerRect.left) / layerRect.width,
                y: (r.top - layerRect.top) / layerRect.height,
                w: r.width / layerRect.width,
                h: r.height / layerRect.height,
            });
        }
        sel.removeAllRanges();
        if (!rects.length) return;
        bridge.readerState.addHighlight(docId, { page: pageNum, text, rects })
            .then((h) => { setHighlights((prev) => [...prev, h]); toast('تم حفظ التظليل'); })
            .catch(() => toast('تعذر حفظ التظليل', 'err'));
    }, [penOn, docId, toast]);

    const removeHl = useCallback((id) => {
        bridge.readerState.removeHighlight(docId, id)
            .then((ok) => {
                if (ok) { setHighlights((prev) => prev.filter((h) => h.id !== id)); toast('تم إزالة التظليل'); }
            })
            .catch(() => toast('تعذر إزالة التظليل', 'err'));
    }, [docId, toast]);

    const saveBookmark = useCallback(() => {
        bridge.readerState.setBookmark(docId, currentPage)
            .then(() => toast('تم حفظ موضعك — صفحة ' + currentPage))
            .catch(() => toast('تعذر حفظ الموضع', 'err'));
    }, [docId, currentPage, toast]);

    const jumpToHighlight = useCallback((h) => {
        scrollToPage(h.page);
        setFlashId(h.id);
        setTimeout(() => setFlashId(null), 1600);
    }, [scrollToPage]);

    const resumeTarget = savedEntry ? resumePage({ [docId]: savedEntry }, docId) : 1;
    const showResume = savedEntry && hasSavedPosition({ [docId]: savedEntry }, docId) && !resumeDismissed;

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جارٍ فتح الكتاب…</span></div>;
    }
    if (loadError) {
        return <div className="card" style={{ padding: 18, textAlign: 'center' }}><p style={{ fontWeight: 800 }}>{loadError}</p><p className="text-muted" style={{ fontSize: 13 }}>تأكد من اتصالك بالإنترنت إن كان الكتاب غير منزّل، أو أعد تحميله.</p></div>;
    }

    return (
        <div className="pdf-reader">
            {/* toolbar */}
            <div className="pdf-toolbar">
                <button className={`btn btn-sm ${drawer === 'toc' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setDrawer(drawer === 'toc' ? null : 'toc')}>
                    <List size={14} /> الفهرس {toc.length ? `(${toc.length})` : ''}
                </button>
                <button className={`btn btn-sm ${drawer === 'highlights' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setDrawer(drawer === 'highlights' ? null : 'highlights')}>
                    <Highlighter size={14} /> تظليلاتي {highlights.length ? `(${highlights.length})` : ''}
                </button>
                <button className={`btn btn-sm ${penOn ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setPenOn(!penOn)} title="ظلّل نصًا بالقلم البني">
                    <Highlighter size={14} /> {penOn ? 'القلم مفعّل — حدّد نصًا' : 'قلم التظليل'}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={saveBookmark} title="احفظ الصفحة الحالية علامة">
                    <Bookmark size={14} /> احفظ موضعي
                </button>
                {/* Rukn 1.1.12: true focus mode — sidebar + top bars hide */}
                <FullscreenButton />
                <span style={{ flex: 1 }} />
                <button className="btn btn-ghost btn-sm" onClick={() => scrollToPage(currentPage - 1)} disabled={currentPage <= 1}><ChevronRight size={15} /></button>
                <span className="pdf-page-label">
                    <input className="pdf-page-input" value={pageInput} onChange={(e) => setPageInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') scrollToPage(pageInput); }} /> / {numPages}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={() => scrollToPage(currentPage + 1)} disabled={currentPage >= numPages}><ChevronLeft size={15} /></button>
            </div>

            {/* resume banner */}
            {showResume ? (
                <div className="pdf-resume-banner">
                    <MapPin size={16} color="var(--gold)" />
                    <span>توقفت عند صفحة {resumeTarget} من {numPages}</span>
                    <button className="btn btn-gold btn-sm" onClick={() => { scrollToPage(resumeTarget); setResumeDismissed(true); }}>
                        <BookOpen size={14} /> متابعة من حيث توقفت
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setResumeDismissed(true)}><X size={14} /></button>
                </div>
            ) : null}

            <div className="pdf-body">
                {/* drawers */}
                {drawer === 'toc' ? (
                    <aside className="pdf-drawer">
                        <div className="pdf-drawer-head"><span>الفهرس</span><button className="btn btn-ghost btn-sm" onClick={() => setDrawer(null)}><X size={14} /></button></div>
                        {toc.length === 0 ? (
                            <p className="text-muted" style={{ fontSize: 13, padding: 10, lineHeight: 1.8 }}>لا يوجد فهرس لهذا الكتاب بعد — يمكنك إضافة فهرس عند إضافة كتابك الخاص.</p>
                        ) : (
                            <ul className="pdf-toc-list">
                                {toc.map((e, i) => (
                                    <li key={i}>
                                        <button onClick={() => scrollToPage(e.page)}>
                                            <span>{e.title}</span>
                                            <span className="pdf-toc-page">ص {e.page}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </aside>
                ) : null}
                {drawer === 'highlights' ? (
                    <aside className="pdf-drawer">
                        <div className="pdf-drawer-head"><span>تظليلاتي</span><button className="btn btn-ghost btn-sm" onClick={() => setDrawer(null)}><X size={14} /></button></div>
                        {highlights.length === 0 ? (
                            <p className="text-muted" style={{ fontSize: 13, padding: 10, lineHeight: 1.8 }}>لا تظليلات بعد — فعّل «قلم التظليل» وحدّد أي نص في الكتاب.</p>
                        ) : (
                            <ul className="pdf-toc-list">
                                {highlights.map((h) => (
                                    <li key={h.id}>
                                        <button onClick={() => jumpToHighlight(h)}>
                                            <span className="pdf-hl-text">{h.text}</span>
                                            <span className="pdf-toc-page">ص {h.page}</span>
                                        </button>
                                        <button className="btn btn-ghost btn-sm pdf-hl-del" title="إزالة التظليل" onClick={() => removeHl(h.id)}><Trash2 size={13} /></button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </aside>
                ) : null}

                {/* pages */}
                <div className="pdf-pages" ref={containerRef} onMouseUp={onMouseUp}>
                    {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
                        <div key={n} className="pdf-page" data-page={n} ref={(el) => { if (el) { pageRefs.current.set(n, el); if (observerRef.current) observerRef.current.observe(el); } else { pageRefs.current.delete(n); } }}>
                            <canvas />
                            <div className="pdf-text-layer" />
                            <div className="pdf-hl-layer">
                                {highlights.filter((h) => h.page === n).map((h) => (
                                    <span key={h.id}>
                                        {h.rects.map((r, j) => (
                                            <span
                                                key={j}
                                                className={`pdf-highlight${flashId === h.id ? ' pdf-highlight-flash' : ''}`}
                                                style={{ left: (r.x * 100) + '%', top: (r.y * 100) + '%', width: (r.w * 100) + '%', height: (r.h * 100) + '%' }}
                                                title="اضغط لإزالة التظليل"
                                                onClick={(e) => { e.stopPropagation(); removeHl(h.id); }}
                                            />
                                        ))}
                                    </span>
                                ))}
                            </div>
                            <div className="pdf-page-num">صفحة {n}</div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
