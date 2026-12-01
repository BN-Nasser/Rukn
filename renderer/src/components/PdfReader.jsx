/* Rukn 1.1.18 — PDF reader, Edge-style (pdf.js).
 * Rebuilt to look and feel like Microsoft Edge's PDF viewer: one dark
 * premium toolbar with gold accents, crisp rendering, page fills the
 * screen, dark surround, top toolbar always present in fullscreen.
 *
 * Kept from the old reader (1.1.8): continuous scroll rendering (pages
 * render lazily as they enter view), reading position saved
 * write-through to disk, «متابعة من حيث توقفت», «احفظ موضعي» bookmark,
 * highlight pen (قلم بني), TOC drawer (manual + PDF outline),
 * «تظليلاتي» list. Shared reader features live in lib/reader-state.js;
 * the Seer text reader reuses the same store — only page rendering
 * differs.
 *
 * New in 1.1.18:
 * - Crisp rendering: pages render at devicePixelRatio (up to 2.5x), so
 *   scanned books (e.g. الأربعون النووية) stop looking blurry.
 * - Zoom: Edge-style steps 25–400%, «ملاءمة العرض» / «ملاءمة الصفحة»,
 *   Ctrl + / − / 0, percentage menu.
 * - Rotate: 90° steps, re-renders the visible pages.
 * - Search (Ctrl+F): scans the whole book (Arabic-diacritic
 *   insensitive), jumps between matches, marks them gold in the text
 *   layer, shows «3 من 12».
 * - Draw pen: freehand ink on any page (gold/red/blue/green + eraser),
 *   saved on the device per book, survives zoom and rotation.
 * - Print (current page) and Save/Download (the PDF file itself).
 * - Fullscreen: the page fits the screen (fit-page) with the dark
 *   surround and the toolbar on top — exactly like Edge.
 *
 * 1.1.19 — display fixes (MOHAMED, 2026-12-01: the reader opened a
 * scanned book at 256% — giant blurry text, no way to zoom out, the
 * top frame stayed in focus mode, the whole page never showed):
 * - Default fit is now 'page' (whole page on open). The old default
 *   'width' + a resize-observer race applied fit-width on mount, which
 *   on a narrow scanned page meant ~256%.
 * - Ctrl+- / Ctrl+= now work on an Arabic keyboard too: zoom arrives
 *   via the global `rukn:shortcut` system (matched by physical key),
 *   and the local handler reads e.code with a defaultPrevented guard
 *   so one press never zooms twice.
 * - Focus mode: the top chrome auto-hides while reading (mouse to the
 *   top edge brings it back) + a floating exit button.
 * - Two flip modes: continuous scroll, or one page (arrows / arrow
 *   keys), saved globally.
 * - Scanned pages get a zoom ceiling at their native resolution, so
 *   zooming in past the scan's own pixels stops instead of blurring.
 *
 * Props: { fileUrl, docId, manualToc, title } */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { TextLayer } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
    BookOpen, Bookmark, Highlighter, List, X, ChevronRight, ChevronLeft,
    MapPin, Trash2, ZoomIn, ZoomOut, RotateCw, Search, Printer, Download,
    PenLine, Eraser, ChevronDown, ChevronUp, Check, Scroll, Minimize2,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { mergeToc, resumePage, hasSavedPosition } from '../lib/reader-state';
import { useReaderFullscreen } from '../lib/fullscreen';
import { shortcutActionFromEvent } from '../lib/keyboard-shortcuts';
import FullscreenButton from './FullscreenButton';
import {
    PDF_POINT_PX, clampZoomPct, nextZoomPct, rotateDeg, fitScale,
    scaleToZoomPct, findMatchesInText, buildPageText, nextMatchIndex,
    DRAW_COLORS, normalizeStroke, drawStorageKey, pointSegDistance,
    normalizeFlipMode, flipModeStorageKey, scanZoomCapPct,
} from '../lib/pdf-reader-utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = PdfWorker;

const PAGE_GAP = 16;

function loadDrawings(docId) {
    try {
        const raw = localStorage.getItem(drawStorageKey(docId));
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return {};
        const out = {};
        for (const [page, strokes] of Object.entries(parsed)) {
            if (!Array.isArray(strokes)) continue;
            const clean = strokes
                .map((s) => {
                    const pts = normalizeStroke(s && s.points);
                    if (!pts) return null;
                    return {
                        id: String(s.id || ('d-' + Date.now() + '-' + Math.random().toString(36).slice(2))),
                        color: DRAW_COLORS.includes(s.color) ? s.color : DRAW_COLORS[0],
                        width: Number.isFinite(Number(s.width)) ? Number(s.width) : 0.004,
                        points: pts,
                    };
                })
                .filter(Boolean);
            if (clean.length) out[page] = clean;
        }
        return out;
    } catch (_) { return {}; }
}

export default function PdfReader({ fileUrl, docId, manualToc = [], title = '' }) {
    const { toast } = useToasts();
    const containerRef = useRef(null);
    const pageRefs = useRef(new Map());
    const renderedRef = useRef(new Set());
    const observerRef = useRef(null);
    const saveTimerRef = useRef(null);
    const searchInputRef = useRef(null);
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

    /* ---- 1.1.18 Edge-style view state ---- */
    const { isFullscreen, exitFullscreen } = useReaderFullscreen();
    /* 1.1.19: default fit is 'page' — the whole page shows on open.
     * 'width' on a narrow scanned page used to open at ~256% (only the
     * top of a giant blurry page visible). */
    const [fit, setFit] = useState('page'); /* 'width' | 'page' | 'custom' */
    const [zoomPct, setZoomPct] = useState(100);
    /* 1.1.19: two ways to turn pages — continuous scroll (default) or
     * one page at a time (arrows / arrow keys). Saved globally. */
    const [flipMode, setFlipMode] = useState(() => {
        try { return normalizeFlipMode(localStorage.getItem(flipModeStorageKey())); } catch (_) { return 'scroll'; }
    });
    /* 1.1.19 focus mode: the top chrome auto-hides while reading;
     * moving the mouse to the top edge brings it back. */
    const [chromeVisible, setChromeVisible] = useState(true);
    const chromeTimerRef = useRef(null);
    const chromeBlockersRef = useRef({ menu: false, search: false, drawer: false });
    /* 1.1.19 scanned pages: page -> max useful zoom % (or null = no cap). */
    const scanCapsRef = useRef(new Map());
    const capToastRef = useRef(new Set()); /* pages already warned about the scan cap */
    const flipModeRef = useRef(flipMode);
    flipModeRef.current = flipMode;
    const isFullscreenRef = useRef(false);
    isFullscreenRef.current = isFullscreen;
    const [rotation, setRotation] = useState(0);
    const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]); /* [{page, index, length, globalIdx}] */
    const [searchCurrent, setSearchCurrent] = useState(-1);
    const [searchStatus, setSearchStatus] = useState('idle'); /* idle | searching | done */
    const [drawOn, setDrawOn] = useState(false);
    const [drawColor, setDrawColor] = useState(DRAW_COLORS[0]);
    const [drawEraser, setDrawEraser] = useState(false);
    const [drawings, setDrawings] = useState(() => loadDrawings(docId));

    /* Refs mirror the view state for the render queue (no stale closures). */
    const viewRef = useRef({ fit, zoomPct, rotation });
    viewRef.current = { fit, zoomPct, rotation };
    chromeBlockersRef.current = { menu: zoomMenuOpen, search: searchOpen, drawer: drawer != null };
    const pageSizeRef = useRef(null); /* {w, h} of page 1 at scale 1, unrotated */
    const searchTokenRef = useRef(0);
    const searchResultsRef = useRef([]);
    const searchPageTextRef = useRef(new Map()); /* page -> {text, starts} */
    const searchScrollRef = useRef(false);
    const activeStrokeRef = useRef(null); /* {page, points, erasing} */
    const prevFitRef = useRef(null);
    const printFrameRef = useRef(null);

    const toc = mergeToc(manualToc, outline);

    /* ---- load document + saved state ---- */
    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        /* 1.1.19: every book opens fit-page (whole page visible). */
        setFit('page');
        setLoadError('');
        setDoc(null);
        setNumPages(0);
        renderedRef.current = new Set();
        searchResultsRef.current = [];
        setSearchResults([]);
        setSearchCurrent(-1);
        setSearchStatus('idle');
        setSearchQuery('');
        setDrawings(loadDrawings(docId));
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
                try {
                    const p1 = await pdf.getPage(1);
                    const v1 = p1.getViewport({ scale: 1 });
                    pageSizeRef.current = { w: v1.width, h: v1.height };
                } catch (_) { pageSizeRef.current = null; }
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

    /* ---- fit / zoom helpers ---- */
    const computeFitZoom = useCallback((mode) => {
        const ps = pageSizeRef.current;
        if (!ps || !containerRef.current) return null;
        /* Page width comes from the scroll container itself. */
        const containerW = Math.max(1, containerRef.current?.clientWidth - 24);
        const containerH = Math.max(1, containerRef.current?.clientHeight - 24);
        const scale = fitScale({
            pageW: ps.w, pageH: ps.h,
            containerW, containerH,
            mode, rotation: viewRef.current.rotation,
        });
        return scaleToZoomPct(scale);
    }, []);

    const applyFit = useCallback((mode) => {
        setFit(mode);
        const z = computeFitZoom(mode);
        if (z != null) setZoomPct(z);
        setZoomMenuOpen(false);
    }, [computeFitZoom]);

    /* 1.1.19: clamp a manual zoom to the current page's scan ceiling
     * (null = text page / unknown — no cap). Fit modes are exempt: the
     * whole page must stay visible even when the scan is low-res. */
    const clampToScanCap = useCallback((pct) => {
        const cap = scanCapsRef.current.get(currentPageRef.current);
        if (cap == null) return clampZoomPct(pct);
        return Math.min(clampZoomPct(pct), cap);
    }, []);

    const zoomStep = useCallback((dir) => {
        const cur = viewRef.current.zoomPct;
        let next = nextZoomPct(cur, dir);
        if (dir > 0) {
            const cap = scanCapsRef.current.get(currentPageRef.current);
            if (cap != null && next > cap) {
                next = cap;
                if (!capToastRef.current.has(currentPageRef.current)) {
                    capToastRef.current.add(currentPageRef.current);
                    toast('هذه الصفحة ممسوحة ضوئيًا — التكبير فوق ' + cap + '% مش هيزود الوضوح');
                }
            }
        }
        setFit('custom');
        setZoomPct(next);
    }, [toast]);

    /* ---- 1.1.19: a scanned page's native resolution. The largest image
     * XObject on the page gives (scan px, displayed width in points);
     * the zoom where canvas pixels equal scan pixels is the ceiling.
     * Fire-and-forget + cached per page; any failure means no cap. ---- */
    const scanCapForPage = useCallback(async (page, n) => {
        if (scanCapsRef.current.has(n)) return scanCapsRef.current.get(n);
        let cap = null;
        try {
            const ops = await page.getOperatorList();
            const OPS = pdfjsLib.OPS;
            let best = null;
            let lastTransform = null;
            for (let i = 0; i < ops.fnArray.length; i += 1) {
                const fn = ops.fnArray[i];
                const args = ops.argsArray[i];
                if (fn === OPS.transform) { lastTransform = args; continue; }
                if (fn !== OPS.paintImageXObject || !lastTransform || !args || !args[0]) continue;
                const dispW = Math.hypot(lastTransform[0] || 0, lastTransform[1] || 0);
                if (!(dispW > 0)) continue;
                const img = await new Promise((resolve) => {
                    let done = false;
                    const to = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 1200);
                    try {
                        page.objs.get(args[0], (o) => { if (!done) { done = true; clearTimeout(to); resolve(o || null); } });
                    } catch (_) { if (!done) { done = true; clearTimeout(to); resolve(null); } }
                });
                const imgW = img && Number(img.width);
                if (imgW > 0 && (!best || imgW * dispW > best.imgW * best.dispW)) best = { imgW, dispW };
            }
            if (best) {
                const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
                cap = scanZoomCapPct({ imgW: best.imgW, displayedWpt: best.dispW, dpr });
            }
        } catch (_) { cap = null; }
        scanCapsRef.current.set(n, cap);
        return cap;
    }, []);

    const applyRotation = useCallback(() => {
        setRotation((prev) => rotateDeg(prev + 90));
    }, []);

    /* ---- 1.1.19: apply the fit deterministically once the document is
     * in. The old code only applied it opportunistically when the
     * container happened to resize, so the opening zoom depended on a
     * layout race (fit-width landing at ~256% on narrow scans). ---- */
    useEffect(() => {
        if (!doc || loading) return undefined;
        const raf = requestAnimationFrame(() => {
            if (viewRef.current.fit === 'page' || viewRef.current.fit === 'width') {
                applyFit(viewRef.current.fit);
            }
        });
        return () => cancelAnimationFrame(raf);
    }, [doc, loading, applyFit]);

    /* ---- 1.1.19: persist the flip mode (global, all books). ---- */
    useEffect(() => {
        try { localStorage.setItem(flipModeStorageKey(), flipMode); } catch (_) {}
    }, [flipMode]);

    /* ---- 1.1.19: focus mode — hide the top chrome while reading.
     * Mouse to the top edge brings it back; menus/search/drawer keep
     * it visible while open. ---- */
    const armChromeHide = useCallback((delayMs = 2200) => {
        clearTimeout(chromeTimerRef.current);
        chromeTimerRef.current = setTimeout(() => {
            if (!isFullscreenRef.current) return;
            const b = chromeBlockersRef.current;
            if (b.menu || b.search || b.drawer) { armChromeHide(2200); return; }
            setChromeVisible(false);
        }, delayMs);
    }, []);
    useEffect(() => () => clearTimeout(chromeTimerRef.current), []);
    useEffect(() => {
        if (isFullscreen) {
            setChromeVisible(true);
            armChromeHide(2500);
        } else {
            clearTimeout(chromeTimerRef.current);
            setChromeVisible(true);
        }
    }, [isFullscreen, armChromeHide]);

    const onReaderMouseMove = useCallback((e) => {
        if (!isFullscreenRef.current) return;
        if (e.clientY <= 64) {
            setChromeVisible(true);
            armChromeHide(2500);
        } else {
            armChromeHide(1200);
        }
    }, [armChromeHide]);

    /* ---- crisp render: canvas at devicePixelRatio, CSS size on screen ---- */
    const drawOverlay = useCallback((n) => {
        const holder = pageRefs.current.get(n);
        if (!holder) return;
        const overlay = holder.querySelector('.pdf-draw-layer');
        if (!overlay) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const ctx = overlay.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, overlay.width, overlay.height);
        const cssW = overlay.clientWidth || 1;
        const strokes = drawings[n] || [];
        const temp = activeStrokeRef.current && activeStrokeRef.current.page === n
            ? [{ color: drawColor, width: 0.004, points: activeStrokeRef.current.points }]
            : [];
        for (const s of [...strokes, ...temp]) {
            if (!s.points || s.points.length < 2) continue;
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.strokeStyle = s.color;
            ctx.lineWidth = Math.max(2, cssW * (s.width || 0.004));
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(s.points[0].x * cssW, s.points[0].y * (overlay.clientHeight || 1));
            for (let i = 1; i < s.points.length; i += 1) {
                ctx.lineTo(s.points[i].x * cssW, s.points[i].y * (overlay.clientHeight || 1));
            }
            ctx.stroke();
            ctx.restore();
        }
    }, [drawings, drawColor]);

    const searchCurrentRef = useRef(-1);
    searchCurrentRef.current = searchCurrent;

    const applySearchMarks = useCallback((holder, n) => {        const pageData = searchPageTextRef.current.get(n);
        const layer = holder.querySelector('.pdf-text-layer');
        if (!pageData || !layer) return;
        const spans = Array.from(layer.children);
        if (spans.length !== pageData.starts.length) return; /* item order mismatch — skip marks */
        const { text, starts } = pageData;
        const matches = searchResultsRef.current.filter((m) => m.page === n);
        spans.forEach((span, i) => {
            const start = starts[i] || 0;
            const end = starts[i + 1] != null ? starts[i + 1] : text.length;
            const itemText = text.slice(start, end);
            span.textContent = itemText;
            const local = matches
                .filter((m) => m.index < end && m.index + m.length > start)
                .map((m) => ({
                    s: Math.max(0, m.index - start),
                    e: Math.min(itemText.length, m.index + m.length - start),
                    globalIdx: m.globalIdx,
                }))
                .sort((a, b) => a.s - b.s);
            if (!local.length) return;
            span.textContent = '';
            let pos = 0;
            for (const m of local) {
                if (m.s > pos) span.appendChild(document.createTextNode(itemText.slice(pos, m.s)));
                const mark = document.createElement('mark');
                mark.className = 'pdf-search-hit' + (m.globalIdx === searchCurrentRef.current ? ' pdf-search-current' : '');
                mark.textContent = itemText.slice(m.s, m.e);
                span.appendChild(mark);
                pos = m.e;
            }
            if (pos < itemText.length) span.appendChild(document.createTextNode(itemText.slice(pos)));
        });
        if (searchScrollRef.current) {
            searchScrollRef.current = false;
            const current = layer.querySelector('.pdf-search-current');
            if (current) current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, []);

    const renderQueueRef = useRef(Promise.resolve());
    const renderPageNow = useCallback(async (n) => {
        const holder = pageRefs.current.get(n);
        if (!holder) return;
        try {
            const page = await doc.getPage(n);
            /* 1.1.19: learn this page's scan ceiling (cached, fire-and-forget). */
            scanCapForPage(page, n).catch(() => {});
            const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            const { zoomPct, rotation } = viewRef.current;
            const scale = (clampZoomPct(zoomPct) / 100) * PDF_POINT_PX;
            const cssViewport = page.getViewport({ scale, rotation });
            const pxViewport = page.getViewport({ scale: scale * dpr, rotation });
            const canvas = holder.querySelector('canvas.pdf-page-canvas');
            canvas.width = Math.floor(pxViewport.width);
            canvas.height = Math.floor(pxViewport.height);
            canvas.style.width = cssViewport.width + 'px';
            canvas.style.height = cssViewport.height + 'px';
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: pxViewport }).promise;
            const textLayer = holder.querySelector('.pdf-text-layer');
            if (textLayer) {
                textLayer.innerHTML = '';
                textLayer.style.width = cssViewport.width + 'px';
                textLayer.style.height = cssViewport.height + 'px';
                const tl = new TextLayer({
                    textContentSource: page.streamTextContent(),
                    container: textLayer,
                    viewport: cssViewport,
                });
                await tl.render();
                applySearchMarks(holder, n);
            }
            const overlay = holder.querySelector('.pdf-draw-layer');
            if (overlay) {
                overlay.width = Math.floor(cssViewport.width * dpr);
                overlay.height = Math.floor(cssViewport.height * dpr);
                overlay.style.width = cssViewport.width + 'px';
                overlay.style.height = cssViewport.height + 'px';
                drawOverlay(n);
            }
        } catch (e) { console.warn('[PdfReader] page ' + n + ' render failed:', e && e.message ? e.message : String(e)); }
    }, [doc, applySearchMarks, drawOverlay, scanCapForPage]);
    /* Stable render entry point: renderPageNow changes identity whenever
     * the drawings change (drawOverlay dep) — routing through a ref
     * keeps renderPage stable, so the re-render / observer effects do
     * not re-fire (and wipe all rendered pages) on every stroke. */
    const renderPageNowRef = useRef(null);
    renderPageNowRef.current = renderPageNow;
    const renderPage = useCallback((n) => {
        if (!doc || renderedRef.current.has(n)) return;
        renderedRef.current.add(n);
        renderQueueRef.current = renderQueueRef.current.then(() => renderPageNowRef.current(n)).catch(() => {});
    }, [doc]);

    const currentPageRef = useRef(1);
    currentPageRef.current = currentPage;
    /* ---- re-render visible pages when zoom / fit / rotation change ---- */
    useEffect(() => {
        if (!doc || !numPages) return;
        renderedRef.current = new Set();
        const root = containerRef.current;
        const visible = [];
        if (root) {
            const r = root.getBoundingClientRect();
            pageRefs.current.forEach((el, n) => {
                const b = el.getBoundingClientRect();
                if (b.bottom >= r.top - 400 && b.top <= r.bottom + 400) visible.push(n);
            });
        }
        if (!visible.length) visible.push(currentPageRef.current);
        visible.forEach((n) => renderPage(n));
    }, [fit, zoomPct, rotation, doc, numPages, renderPage]);

    /* ---- container resize: keep the fit honest ---- */
    useEffect(() => {
        const root = containerRef.current;
        if (!root || typeof ResizeObserver === 'undefined') return undefined;
        let lastW = root.clientWidth;
        let timer = null;
        const obs = new ResizeObserver(() => {
            const w = root.clientWidth;
            if (Math.abs(w - lastW) < 2) return;
            lastW = w;
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (viewRef.current.fit === 'width' || viewRef.current.fit === 'page') {
                    const z = computeFitZoom(viewRef.current.fit);
                    if (z != null) setZoomPct(z);
                }
                renderedRef.current = new Set();
                renderPage(currentPageRef.current);
            }, 150);
        });
        obs.observe(root);
        return () => { obs.disconnect(); clearTimeout(timer); };
    }, [doc, computeFitZoom, renderPage]);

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

    /* ---- fullscreen: Edge-style — whole page visible on enter, restore on exit.
     * 1.1.19: save the zoom too — restoring a 'custom' fit used to
     * re-fit to width (applyFit('custom') falls through to width),
     * snapping the reader to a huge zoom on exit. ---- */
    useEffect(() => {
        if (isFullscreen) {
            if (prevFitRef.current == null) prevFitRef.current = { fit: viewRef.current.fit, zoomPct: viewRef.current.zoomPct };
            if (viewRef.current.fit !== 'page') applyFit('page');
        } else if (prevFitRef.current != null) {
            const back = prevFitRef.current;
            prevFitRef.current = null;
            if (back.fit === 'custom') { setFit('custom'); setZoomPct(back.zoomPct); }
            else if (back.fit !== 'page') applyFit(back.fit);
        }
    }, [isFullscreen, applyFit]);

    /* ---- 1.1.19: switching flip modes remounts the page list — redraw
     * the current page so it never shows blank. ---- */
    useEffect(() => {
        if (!doc) return;
        renderedRef.current = new Set();
        renderPage(currentPageRef.current);
    }, [flipMode, doc, renderPage]);

    /* ---- persist drawings (device-only) ---- */
    useEffect(() => {
        const t = setTimeout(() => {
            try { localStorage.setItem(drawStorageKey(docId), JSON.stringify(drawings)); } catch (_) {}
        }, 300);
        return () => clearTimeout(t);
    }, [drawings, docId]);

    /* ---- repaint ink when drawings change ---- */
    useEffect(() => {
        renderedRef.current.forEach((n) => drawOverlay(n));
    }, [drawings, drawOverlay]);

    /* ---- re-apply search marks when results / current match change ---- */
    useEffect(() => {
        searchResultsRef.current = searchResults;
        renderedRef.current.forEach((n) => {
            const holder = pageRefs.current.get(n);
            if (holder) applySearchMarks(holder, n);
        });
    }, [searchResults, searchCurrent, applySearchMarks]);

    const scrollToPage = useCallback((n) => {
        const target = Math.min(Math.max(1, Math.floor(Number(n) || 1)), numPages || 1);
        const el = pageRefs.current.get(target);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCurrentPage(target);
        setPageInput(String(target));
        /* 1.1.19 single-page mode: the holder remounts blank — clear its
         * render flag so the observer redraws it when it mounts. */
        if (flipModeRef.current === 'single') renderedRef.current.delete(target);
        bridge.readerState.setPage(docId, target).catch(() => {});
    }, [numPages, docId]);

    /* ---- search (Ctrl+F): scan the whole book, diacritic-insensitive ---- */
    const runSearch = useCallback((query) => {
        const q = String(query || '').trim();
        searchTokenRef.current += 1;
        const token = searchTokenRef.current;
        searchResultsRef.current = [];
        setSearchResults([]);
        setSearchCurrent(-1);
        if (q.length < 2 || !doc) { setSearchStatus('idle'); return; }
        setSearchStatus('searching');
        (async () => {
            const found = [];
            for (let n = 1; n <= doc.numPages; n += 1) {
                if (token !== searchTokenRef.current) return; /* superseded */
                try {
                    const page = await doc.getPage(n);
                    const tc = await page.getTextContent();
                    const { text, starts } = buildPageText(tc.items);
                    searchPageTextRef.current.set(n, { text, starts });
                    for (const m of findMatchesInText(text, q)) {
                        found.push({ page: n, index: m.index, length: m.length, globalIdx: found.length });
                    }
                    searchResultsRef.current = found;
                    setSearchResults([...found]);
                } catch (_) { /* unreadable page — skip it */ }
            }
            if (token !== searchTokenRef.current) return;
            setSearchStatus('done');
            if (found.length) {
                setSearchCurrent(0);
                searchScrollRef.current = true;
                scrollToPage(found[0].page);
            }
        })();
    }, [doc, scrollToPage]);

    useEffect(() => {
        if (!searchOpen) return undefined;
        const t = setTimeout(() => runSearch(searchQuery), 350);
        return () => clearTimeout(t);
    }, [searchQuery, searchOpen, runSearch]);

    const jumpToMatch = useCallback((dir) => {
        const total = searchResultsRef.current.length;
        if (!total) return;
        const next = nextMatchIndex(total, searchCurrentRef.current, dir);
        setSearchCurrent(next);
        const m = searchResultsRef.current[next];
        if (!m) return;
        searchScrollRef.current = true;
        renderPage(m.page);
        scrollToPage(m.page);
    }, [renderPage, scrollToPage]);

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

    /* ---- draw pen: freehand ink ---- */
    const drawPoint = useCallback((e, overlay) => {
        const r = overlay.getBoundingClientRect();
        return {
            x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
            y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
        };
    }, []);

    const eraseAt = useCallback((pageNum, pt) => {
        setDrawings((prev) => {
            const strokes = prev[pageNum] || [];
            const kept = strokes.filter((s) => {
                for (let i = 1; i < s.points.length; i += 1) {
                    if (pointSegDistance(pt, s.points[i - 1], s.points[i]) < 0.02) return false;
                }
                return true;
            });
            if (kept.length === strokes.length) return prev;
            const next = { ...prev };
            if (kept.length) next[pageNum] = kept; else delete next[pageNum];
            return next;
        });
    }, []);

    const onDrawPointerDown = useCallback((e, pageNum) => {
        if (!drawOn) return;
        const overlay = e.currentTarget;
        overlay.setPointerCapture(e.pointerId);
        const pt = drawPoint(e, overlay);
        if (drawEraser) {
            eraseAt(pageNum, pt);
            activeStrokeRef.current = { page: pageNum, points: [pt], erasing: true };
        } else {
            activeStrokeRef.current = { page: pageNum, points: [pt], erasing: false };
        }
        e.preventDefault();
    }, [drawOn, drawEraser, drawPoint, eraseAt]);

    const onDrawPointerMove = useCallback((e, pageNum) => {
        const active = activeStrokeRef.current;
        if (!active || active.page !== pageNum) return;
        const pt = drawPoint(e, e.currentTarget);
        if (active.erasing) { eraseAt(pageNum, pt); return; }
        active.points.push(pt);
        drawOverlay(pageNum);
    }, [drawPoint, eraseAt, drawOverlay]);

    const onDrawPointerUp = useCallback((e, pageNum) => {
        const active = activeStrokeRef.current;
        activeStrokeRef.current = null;
        if (!active || active.erasing || active.page !== pageNum) return;
        const pts = normalizeStroke(active.points);
        if (!pts) { drawOverlay(pageNum); return; }
        const stroke = {
            id: 'd-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36),
            color: drawColor, width: 0.004, points: pts,
        };
        setDrawings((prev) => ({ ...prev, [pageNum]: [...(prev[pageNum] || []), stroke] }));
    }, [drawColor, drawOverlay]);

    const clearPageDrawings = useCallback(() => {
        setDrawings((prev) => {
            if (!prev[currentPage]) return prev;
            const next = { ...prev };
            delete next[currentPage];
            return next;
        });
        toast('تم مسح رسوم هذه الصفحة');
    }, [currentPage, toast]);

    /* ---- print (current page) / save ---- */
    const printCurrentPage = useCallback(() => {
        const holder = pageRefs.current.get(currentPage);
        const canvas = holder && holder.querySelector('canvas.pdf-page-canvas');
        if (!canvas) { toast('الصفحة لسه ما اترسمتش — استنى لحظة وجرّب تاني', 'err'); return; }
        try {
            const url = canvas.toDataURL('image/png');
            let frame = printFrameRef.current;
            if (!frame) {
                frame = document.createElement('iframe');
                frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden;';
                document.body.appendChild(frame);
                printFrameRef.current = frame;
            }
            const fdoc = frame.contentDocument;
            fdoc.open();
            fdoc.write('<!doctype html><html><head><title>' + title + ' — صفحة ' + currentPage + '</title>'
                + '<style>@page{margin:0}body{margin:0}img{width:100%;display:block}</style></head>'
                + '<body><img src="' + url + '"></body></html>');
            fdoc.close();
            const img = fdoc.querySelector('img');
            const go = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (_) {} };
            if (img && img.complete) go(); else if (img) img.onload = go;
        } catch (_) { toast('تعذّرت الطباعة', 'err'); }
    }, [currentPage, title, toast]);

    const savePdf = useCallback(async () => {
        try {
            const res = await fetch(fileUrl);
            if (!res.ok) throw new Error('download failed');
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = String(title || 'book').replace(/[\\/:*?"<>|]/g, '-').trim() + '.pdf';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            toast('تم حفظ نسخة من الكتاب');
        } catch (_) { toast('تعذّر حفظ الكتاب', 'err'); }
    }, [fileUrl, title, toast]);

    /* ---- keyboard shortcuts: Ctrl+F search, Ctrl+0 fit-page, Esc close,
     * arrows flip pages in single-page mode. Ctrl+= / Ctrl+- zoom is
     * handled via the global `rukn:shortcut` system below (matched by
     * physical key position): the old handler read e.key, which on an
     * Arabic keyboard is not '-' — so Ctrl+- did nothing at all.
     * The local fallback below only fires when the global system did
     * not already handle the key (e.defaultPrevented), so one press
     * never zooms twice. ---- */
    useEffect(() => {
        const onKey = (e) => {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            const code = e.code || '';
            if ((e.ctrlKey || e.metaKey) && (code === 'KeyF' || e.key === 'f' || e.key === 'F')) {
                e.preventDefault();
                setSearchOpen(true);
                setTimeout(() => searchInputRef.current && searchInputRef.current.focus(), 0);
            } else if ((e.ctrlKey || e.metaKey) && (code === 'Equal' || e.key === '=' || e.key === '+')) {
                if (!e.defaultPrevented) { e.preventDefault(); zoomStep(1); }
            } else if ((e.ctrlKey || e.metaKey) && (code === 'Minus' || e.key === '-')) {
                if (!e.defaultPrevented) { e.preventDefault(); zoomStep(-1); }
            } else if ((e.ctrlKey || e.metaKey) && (code === 'Digit0' || e.key === '0')) {
                e.preventDefault(); applyFit('page');
            } else if (e.key === 'Escape') {
                setSearchOpen(false);
                setZoomMenuOpen(false);
                setDrawer(null);
            } else if (flipModeRef.current === 'single' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                /* RTL: ← = next page, → = previous page. */
                if (e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); scrollToPage(currentPageRef.current + 1); }
                else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); scrollToPage(currentPageRef.current - 1); }
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [zoomStep, applyFit, scrollToPage]);

    /* ---- 1.1.18 global shortcuts (Settings → الاختصارات): zoom and
     * page-flip actions arrive as `rukn:shortcut` events, matched by
     * physical key position — this is what makes Ctrl+- work on an
     * Arabic keyboard, and it follows the user's own rebindings. ---- */
    useEffect(() => {
        const onShortcut = (e) => {
            const action = shortcutActionFromEvent(e);
            if (action === 'zoom-in') zoomStep(1);
            else if (action === 'zoom-out') zoomStep(-1);
            else if (action === 'next-page' && flipModeRef.current === 'single') scrollToPage(currentPageRef.current + 1);
            else if (action === 'prev-page' && flipModeRef.current === 'single') scrollToPage(currentPageRef.current - 1);
        };
        window.addEventListener('rukn:shortcut', onShortcut);
        return () => window.removeEventListener('rukn:shortcut', onShortcut);
    }, [zoomStep, scrollToPage]);

    const resumeTarget = savedEntry ? resumePage({ [docId]: savedEntry }, docId) : 1;
    const showResume = savedEntry && hasSavedPosition({ [docId]: savedEntry }, docId) && !resumeDismissed;
    const matchCount = searchResults.length;
    const drawnOnPage = (drawings[currentPage] || []).length > 0;

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جارٍ فتح الكتاب…</span></div>;
    }
    if (loadError) {
        return <div className="card" style={{ padding: 18, textAlign: 'center' }}><p style={{ fontWeight: 800 }}>{loadError}</p><p className="text-muted" style={{ fontSize: 13 }}>تأكد من اتصالك بالإنترنت إن كان الكتاب غير منزّل، أو أعد تحميله.</p></div>;
    }

    return (
        <div className={`pdf-reader${isFullscreen ? ' pdf-reader-fullscreen pdf-focus' : ''}${isFullscreen && !chromeVisible ? ' pdf-chrome-hidden' : ''}`} onMouseMove={onReaderMouseMove}>
            {/* Edge-style toolbar: one dark bar, gold active states */}
            <div className="pdf-edge-toolbar">
                <button type="button" className={`pdf-edge-btn${drawer === 'toc' ? ' on' : ''}`} onClick={() => setDrawer(drawer === 'toc' ? null : 'toc')} title="الفهرس" aria-label="الفهرس">
                    <List size={17} />
                </button>
                <span className="pdf-edge-title" title={title}>{title}</span>
                <span style={{ flex: 1 }} />
                <div className="pdf-edge-nav" role="group" aria-label="التنقل بين الصفحات">
                    <button type="button" className="pdf-edge-btn" onClick={() => scrollToPage(currentPage - 1)} disabled={currentPage <= 1} title="الصفحة السابقة"><ChevronRight size={17} /></button>
                    <input
                        className="pdf-edge-page-input" value={pageInput}
                        onChange={(e) => setPageInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') scrollToPage(pageInput); }}
                        aria-label="رقم الصفحة"
                    />
                    <span className="pdf-edge-of">/ {numPages}</span>
                    <button type="button" className="pdf-edge-btn" onClick={() => scrollToPage(currentPage + 1)} disabled={currentPage >= numPages} title="الصفحة التالية"><ChevronLeft size={17} /></button>
                </div>
                <span className="pdf-edge-sep" />
                {/* 1.1.19: two ways to turn pages — continuous scroll, or one page (arrows) */}
                <div className="pdf-edge-flip" role="group" aria-label="طريقة التقليب">
                    <button type="button" className={`pdf-edge-btn${flipMode === 'scroll' ? ' on' : ''}`} onClick={() => setFlipMode('scroll')} title="تمرير مستمر — مرّر لتحت للصفحة التالية"><Scroll size={17} /></button>
                    <button type="button" className={`pdf-edge-btn${flipMode === 'single' ? ' on' : ''}`} onClick={() => setFlipMode('single')} title="صفحة واحدة — قلّب بالأسهم يمين وشمال"><BookOpen size={17} /></button>
                </div>
                <span className="pdf-edge-sep" />
                <div className="pdf-edge-zoom" role="group" aria-label="التكبير">
                    <button type="button" className="pdf-edge-btn" onClick={() => zoomStep(-1)} disabled={zoomPct <= 25} title="تصغير (Ctrl+-)"><ZoomOut size={17} /></button>
                    <button type="button" className="pdf-edge-zoom-label" onClick={() => setZoomMenuOpen(!zoomMenuOpen)} title="خيارات العرض والتكبير" aria-haspopup="true" aria-expanded={zoomMenuOpen}>
                        {zoomPct}% <ChevronDown size={13} />
                    </button>
                    <button type="button" className="pdf-edge-btn" onClick={() => zoomStep(1)} disabled={zoomPct >= 400} title="تكبير (Ctrl++)"><ZoomIn size={17} /></button>
                    {zoomMenuOpen ? (
                        <>
                            <button type="button" className="pdf-edge-menu-backdrop" onClick={() => setZoomMenuOpen(false)} aria-label="إغلاق القائمة" tabIndex={-1} />
                            <div className="pdf-edge-menu" role="menu">
                            <button type="button" onClick={() => applyFit('width')}>ملاءمة العرض {fit === 'width' ? <Check size={13} /> : null}</button>
                            <button type="button" onClick={() => applyFit('page')}>ملاءمة الصفحة {fit === 'page' ? <Check size={13} /> : null}</button>
                            <div className="pdf-edge-menu-sep" />
                            {[50, 75, 100, 125, 150, 200].map((p) => (
                                <button type="button" key={p} onClick={() => { setFit('custom'); setZoomPct(clampToScanCap(p)); setZoomMenuOpen(false); }}>{p}% {zoomPct === p && fit === 'custom' ? <Check size={13} /> : null}</button>
                            ))}
                            </div>
                        </>
                    ) : null}
                </div>
                <button type="button" className="pdf-edge-btn" onClick={applyRotation} title="تدوير الصفحة 90°"><RotateCw size={17} /></button>
                <button type="button" className={`pdf-edge-btn${searchOpen ? ' on' : ''}`} onClick={() => { setSearchOpen(!searchOpen); setTimeout(() => searchInputRef.current && searchInputRef.current.focus(), 0); }} title="بحث في الكتاب (Ctrl+F)"><Search size={17} /></button>
                <span className="pdf-edge-sep" />
                <button type="button" className={`pdf-edge-btn${drawOn ? ' on' : ''}`} onClick={() => { setDrawOn(!drawOn); if (!drawOn) { setPenOn(false); setDrawEraser(false); } }} title="قلم رسم حر على الصفحة"><PenLine size={17} /></button>
                <button type="button" className={`pdf-edge-btn${penOn ? ' on' : ''}`} onClick={() => { setPenOn(!penOn); if (!penOn) setDrawOn(false); }} title="قلم التظليل — حدّد نصًا لتظليله"><Highlighter size={17} /></button>
                <button type="button" className="pdf-edge-btn" onClick={saveBookmark} title="احفظ موضعي — علامة على هذه الصفحة"><Bookmark size={17} /></button>
                <button type="button" className="pdf-edge-btn" onClick={printCurrentPage} title="طباعة الصفحة الحالية"><Printer size={17} /></button>
                <button type="button" className="pdf-edge-btn" onClick={savePdf} title="حفظ نسخة من الكتاب (PDF)"><Download size={17} /></button>
                <FullscreenButton className="pdf-edge-btn" />
            </div>

            {/* 1.1.19 focus mode: minimal floating exit while the chrome is hidden */}
            {isFullscreen && !chromeVisible ? (
                <button type="button" className="pdf-focus-exit" onClick={() => exitFullscreen().catch(() => {})} title="خروج من ملء الشاشة (Esc)">
                    <Minimize2 size={16} />
                </button>
            ) : null}

            {/* find bar (Edge-style, under the toolbar) */}
            {searchOpen ? (
                <div className="pdf-edge-findbar">
                    <Search size={15} color="var(--gold)" />
                    <input
                        ref={searchInputRef}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') jumpToMatch(e.shiftKey ? -1 : 1); }}
                        placeholder="ابحث في الكتاب…"
                        aria-label="بحث في الكتاب"
                    />
                    <span className="pdf-edge-find-count">
                        {searchStatus === 'searching' ? 'جارٍ البحث…' : matchCount ? `${searchCurrent + 1} من ${matchCount}` : (searchQuery.trim().length >= 2 ? 'لا نتائج' : '')}
                    </span>
                    <button type="button" className="pdf-edge-btn" onClick={() => jumpToMatch(-1)} disabled={!matchCount} title="النتيجة السابقة (Shift+Enter)"><ChevronUp size={16} /></button>
                    <button type="button" className="pdf-edge-btn" onClick={() => jumpToMatch(1)} disabled={!matchCount} title="النتيجة التالية (Enter)"><ChevronDown size={16} /></button>
                    <button type="button" className="pdf-edge-btn" onClick={() => { setSearchOpen(false); searchTokenRef.current += 1; setSearchResults([]); setSearchCurrent(-1); setSearchStatus('idle'); }} title="إغلاق البحث"><X size={16} /></button>
                </div>
            ) : null}

            {/* draw pen bar */}
            {drawOn ? (
                <div className="pdf-edge-drawbar">
                    <PenLine size={15} color="var(--gold)" />
                    <span>ارسم على الصفحة</span>
                    <span className="pdf-edge-colors" role="group" aria-label="لون القلم">
                        {DRAW_COLORS.map((c) => (
                            <button
                                key={c} type="button" className={`pdf-edge-color${drawColor === c && !drawEraser ? ' on' : ''}`}
                                style={{ background: c }} onClick={() => { setDrawColor(c); setDrawEraser(false); }}
                                title="لون القلم" aria-label="لون القلم"
                            />
                        ))}
                    </span>
                    <button type="button" className={`pdf-edge-btn${drawEraser ? ' on' : ''}`} onClick={() => setDrawEraser(!drawEraser)} title="ممحاة — امسح أي خط تلمسه"><Eraser size={16} /></button>
                    <button type="button" className="pdf-edge-btn" onClick={clearPageDrawings} disabled={!drawnOnPage} title="مسح رسوم هذه الصفحة"><Trash2 size={16} /></button>
                    <span className="text-muted" style={{ fontSize: 12 }}>الرسوم تُحفظ على جهازك لهذا الكتاب</span>
                </div>
            ) : null}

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

                {/* pages — 1.1.19: single-page mode shows only the current page */}
                <div className={`pdf-pages${flipMode === 'single' ? ' pdf-flip-single' : ''}`} ref={containerRef} onMouseUp={onMouseUp}>
                    {(flipMode === 'single' ? [currentPage] : Array.from({ length: numPages }, (_, i) => i + 1)).map((n) => (
                        <div key={n} className="pdf-page" data-page={n} ref={(el) => { if (el) { pageRefs.current.set(n, el); if (observerRef.current) observerRef.current.observe(el); } else { pageRefs.current.delete(n); } }}>
                            <canvas className="pdf-page-canvas" />
                            <div className="pdf-text-layer" />
                            <canvas
                                className="pdf-draw-layer"
                                style={{ pointerEvents: drawOn ? 'auto' : 'none', touchAction: 'none', cursor: drawOn ? 'crosshair' : 'default' }}
                                onPointerDown={(e) => onDrawPointerDown(e, n)}
                                onPointerMove={(e) => onDrawPointerMove(e, n)}
                                onPointerUp={(e) => onDrawPointerUp(e, n)}
                                onPointerLeave={(e) => onDrawPointerUp(e, n)}
                            />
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
