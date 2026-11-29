/* Rukn 1.1.8 — Seer text reader (verbatim rework).
 * The same shared reader features as the Books PDF reader (lib/reader-state.js
 * + bridge.readerState IPC) — only the rendering differs: a biography's
 * "page" is its section index (1-based), docId is 'seer:<id>'.
 *
 * Features:
 * - Reading position: the section on screen is saved write-through to disk
 *   on every section change (main-process reader-state store); reopening
 *   shows «متابعة من حيث توقفت» to jump back. «احفظ موضعي» sets an
 *   explicit bookmark (the bookmark wins over the last section on resume).
 * - Highlight pen (قلم بني): select text in pen mode → brown/gold
 *   highlight, saved per biography, rendered on load; clicking a highlight
 *   removes it; «تظليلاتي» list jumps to each highlight.
 * - TOC drawer: the biography's sections + the user's manual TOC entries
 *   (from the add-biography form); clicking an entry jumps to its section.
 * - Every bundled section shows its citation line («المصدر: …») with a
 *   «مقتطف حرفي» badge — the text is a verbatim excerpt, never a summary.
 *
 * Props: { person, manualToc } */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Bookmark, Highlighter, List, X, ChevronRight, ChevronLeft, MapPin, Trash2, Quote, Sparkles } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { mergeToc, resumePage, hasSavedPosition } from '../lib/reader-state';
import { formatCitation, splitParagraphs } from '../lib/seer';
import FullscreenButton from './FullscreenButton';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

export default function SeerReader({ person, manualToc = [] }) {
    const { toast } = useToasts();
    const containerRef = useRef(null);
    const sectionRefs = useRef(new Map());
    const observerRef = useRef(null);
    const saveTimerRef = useRef(null);
    const [savedEntry, setSavedEntry] = useState(null);
    const [resumeDismissed, setResumeDismissed] = useState(false);
    const [penOn, setPenOn] = useState(false);
    const [highlights, setHighlights] = useState([]);
    const [drawer, setDrawer] = useState(null); /* null | 'toc' | 'highlights' */
    const [flashId, setFlashId] = useState(null);
    const [flashSection, setFlashSection] = useState(null);
    const [currentSection, setCurrentSection] = useState(1);

    const docId = 'seer:' + person.id;
    const numSections = person.sections.length;
    const toc = mergeToc(
        manualToc,
        person.sections.map((s, i) => ({ title: s.heading, page: i + 1 })),
    );

    /* ---- load saved state ---- */
    useEffect(() => {
        let cancelled = false;
        setSavedEntry(null);
        setHighlights([]);
        setResumeDismissed(false);
        setCurrentSection(1);
        (async () => {
            const entry = await bridge.readerState.get(docId).catch(() => null);
            if (!cancelled && entry) {
                setSavedEntry(entry);
                setHighlights(Array.isArray(entry.highlights) ? entry.highlights : []);
            }
        })();
        return () => { cancelled = true; };
    }, [docId]);

    /* ---- observe which section is on screen (position tracking) ---- */
    useEffect(() => {
        const root = containerRef.current;
        if (!root || !numSections) return;
        const obs = new IntersectionObserver((entries) => {
            const visible = entries.filter((en) => en.isIntersecting);
            if (!visible.length) return;
            /* The section on screen is the TOPMOST visible one — several
             * sections can intersect at once (rootMargin), and taking the
             * last callback entry would report a section still below
             * the fold (e.g. «مقطع ٤» while reading section 1). */
            visible.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            const n = Number(visible[0].target.dataset.section);
            setCurrentSection((prev) => {
                if (prev !== n) {
                    /* write-through: save on every section change */
                    clearTimeout(saveTimerRef.current);
                    saveTimerRef.current = setTimeout(() => {
                        bridge.readerState.setPage(docId, n).catch(() => {});
                    }, 150);
                }
                return n;
            });
        }, { root, rootMargin: '200px 0px', threshold: 0.05 });
        observerRef.current = obs;
        sectionRefs.current.forEach((el) => obs.observe(el));
        return () => obs.disconnect();
    }, [numSections, docId]);

    useEffect(() => () => clearTimeout(saveTimerRef.current), []);

    const scrollToSection = useCallback((n) => {
        const target = Math.min(Math.max(1, Math.floor(Number(n) || 1)), numSections || 1);
        const el = sectionRefs.current.get(target);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCurrentSection(target);
        setFlashSection(target);
        setTimeout(() => setFlashSection(null), 1600);
        bridge.readerState.setPage(docId, target).catch(() => {});
    }, [numSections, docId]);

    /* ---- highlight pen: selection → highlight ---- */
    const onMouseUp = useCallback(() => {
        if (!penOn) return;
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const text = sel.toString().trim();
        if (!text) return;
        /* find which section the selection belongs to */
        let sectionEl = null;
        let node = range.startContainer;
        while (node) {
            if (node.nodeType === 1 && node.dataset && node.dataset.section) { sectionEl = node; break; }
            node = node.parentNode;
        }
        if (!sectionEl) { sel.removeAllRanges(); return; }
        const sectionNum = Number(sectionEl.dataset.section);
        const sectionRect = sectionEl.getBoundingClientRect();
        const rects = [];
        for (const r of range.getClientRects()) {
            if (r.width < 2 || r.height < 2) continue;
            rects.push({
                x: (r.left - sectionRect.left) / sectionRect.width,
                y: (r.top - sectionRect.top) / sectionRect.height,
                w: r.width / sectionRect.width,
                h: r.height / sectionRect.height,
            });
        }
        sel.removeAllRanges();
        if (!rects.length) return;
        bridge.readerState.addHighlight(docId, { page: sectionNum, text, rects })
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
        bridge.readerState.setBookmark(docId, currentSection)
            .then(() => toast('تم حفظ موضعك — مقطع ' + currentSection))
            .catch(() => toast('تعذر حفظ الموضع', 'err'));
    }, [docId, currentSection, toast]);

    const jumpToHighlight = useCallback((h) => {
        scrollToSection(h.page);
        setFlashId(h.id);
        setTimeout(() => setFlashId(null), 1600);
    }, [scrollToSection]);

    const resumeTarget = savedEntry ? resumePage({ [docId]: savedEntry }, docId) : 1;
    const showResume = savedEntry && hasSavedPosition({ [docId]: savedEntry }, docId) && !resumeDismissed;
    const resumeHeading = person.sections[Math.min(Math.max(resumeTarget, 1), numSections) - 1]?.heading || '';

    return (
        <div className="seer-reader">
            {/* toolbar */}
            <div className="pdf-toolbar">
                <button className={`btn btn-sm ${drawer === 'toc' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setDrawer(drawer === 'toc' ? null : 'toc')}>
                    <List size={14} /> الفهرس {toc.length ? `(${arabicNum(toc.length)})` : ''}
                </button>
                <button className={`btn btn-sm ${drawer === 'highlights' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setDrawer(drawer === 'highlights' ? null : 'highlights')}>
                    <Highlighter size={14} /> تظليلاتي {highlights.length ? `(${arabicNum(highlights.length)})` : ''}
                </button>
                <button className={`btn btn-sm ${penOn ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setPenOn(!penOn)} title="ظلّل نصًا بالقلم البني">
                    <Highlighter size={14} /> {penOn ? 'القلم مفعّل — حدّد نصًا' : 'قلم التظليل'}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={saveBookmark} title="احفظ المقطع الحالي علامة">
                    <Bookmark size={14} /> احفظ موضعي
                </button>
                {/* Rukn 1.1.12: true focus mode — sidebar + top bars hide */}
                <FullscreenButton />
                <span style={{ flex: 1 }} />
                <button className="btn btn-ghost btn-sm" onClick={() => scrollToSection(currentSection - 1)} disabled={currentSection <= 1}><ChevronRight size={15} /></button>
                <span className="pdf-page-label">مقطع {arabicNum(currentSection)} / {arabicNum(numSections)}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => scrollToSection(currentSection + 1)} disabled={currentSection >= numSections}><ChevronLeft size={15} /></button>
            </div>

            {/* resume banner */}
            {showResume ? (
                <div className="pdf-resume-banner">
                    <MapPin size={16} color="var(--gold)" />
                    <span>توقفت عند مقطع {arabicNum(resumeTarget)}{resumeHeading ? ` — ${resumeHeading}` : ''}</span>
                    <button className="btn btn-gold btn-sm" onClick={() => { scrollToSection(resumeTarget); setResumeDismissed(true); }}>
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
                            <p className="text-muted" style={{ fontSize: 13, padding: 10, lineHeight: 1.8 }}>لا يوجد فهرس لهذه السيرة بعد.</p>
                        ) : (
                            <ul className="pdf-toc-list">
                                {toc.map((e, i) => (
                                    <li key={i}>
                                        <button onClick={() => scrollToSection(e.page)}>
                                            <span>{e.title}</span>
                                            <span className="pdf-toc-page">مقطع {arabicNum(e.page)}</span>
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
                            <p className="text-muted" style={{ fontSize: 13, padding: 10, lineHeight: 1.8 }}>لا تظليلات بعد — فعّل «قلم التظليل» وحدّد أي نص في السيرة.</p>
                        ) : (
                            <ul className="pdf-toc-list">
                                {highlights.map((h) => (
                                    <li key={h.id}>
                                        <button onClick={() => jumpToHighlight(h)}>
                                            <span className="pdf-hl-text">{h.text}</span>
                                            <span className="pdf-toc-page">مقطع {arabicNum(h.page)}</span>
                                        </button>
                                        <button className="btn btn-ghost btn-sm pdf-hl-del" title="إزالة التظليل" onClick={() => removeHl(h.id)}><Trash2 size={13} /></button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </aside>
                ) : null}

                {/* sections */}
                <div className="seer-pages" ref={containerRef} onMouseUp={onMouseUp}>
                    {person.sections.map((s, i) => (
                        <section
                            key={i}
                            className={`seer-section${flashSection === i + 1 ? ' seer-section-flash' : ''}`}
                            data-section={i + 1}
                            ref={(el) => { if (el) { sectionRefs.current.set(i + 1, el); if (observerRef.current) observerRef.current.observe(el); } else { sectionRefs.current.delete(i + 1); } }}
                        >
                            <h2 className="seer-section-title">{s.heading}</h2>
                            {splitParagraphs(s.text).map((para, j) => (
                                <p key={j} className="seer-para">{para}</p>
                            ))}
                            {s.citation ? (
                                <p className="seer-citation">
                                    <span className="seer-verbatim-badge"><Quote size={11} /> مقتطف حرفي</span>
                                    <span>المصدر: {formatCitation(s.citation)}{s.citation.edition ? ` (${s.citation.edition})` : ''}</span>
                                </p>
                            ) : null}
                            <div className="pdf-hl-layer">
                                {highlights.filter((h) => h.page === i + 1).map((h) => (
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
                        </section>
                    ))}
                    {person.virtues ? (
                        <div className="seer-virtues">
                            <div className="seer-virtues-title"><Sparkles size={15} color="var(--gold)" /> من فضائله</div>
                            <p className="seer-para" style={{ margin: 0 }}>{person.virtues}</p>
                        </div>
                    ) : null}
                    <p className="text-muted seer-source">المصدر: {person.source}</p>
                </div>
            </div>
        </div>
    );
}
