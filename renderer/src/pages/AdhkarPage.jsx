import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    Copy, Check, RotateCcw, Search, X,
    ShieldCheck, BookOpen, Repeat,
    ChevronLeft, ChevronRight, Flag, ArrowRight, Maximize2, Minimize2,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { useRoute, navigate } from '../lib/router';
import { copyText } from '../lib/clipboard';
import { fitFontSize, readerBaseFont, swipeDirection, createTapGuard, nextIndex } from '../lib/adhkar-reader';
import EmptyState from '../components/EmptyState';
import { AdhkarHeaderScene } from '../components/AdhkarScenes';
import CustomAdhkarManager,{BackgroundArt} from '../components/CustomAdhkar';
import { mergeCategories, normalizeCustomAdhkar, customStats } from '../lib/custom-adhkar';

/* Hisn al-Muslim chapters surfaced as shortcuts on the adhkar home.
 * Labels come from hisnmuslim.json when loaded (never invented here);
 * until then a generic «باب ١٢٤» placeholder is shown. */
const HISN_SHORTCUTS = [3, 11, 96, 124, 125];

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

const vibrate = (pattern) => { try { navigator.vibrate?.(pattern); } catch (_) { /* unsupported */ } };

/* Flatten the categorized azkar file, keeping each item's index inside its
 * own category so search results can open the reader at the right dhikr. */
function flatten(azkar) {
    const out = [];
    for (const cat of azkar || []) {
        (cat.array || []).forEach((z, index) => {
            out.push({ ...z, _category: cat.category, _key: cat.key, _index: index });
        });
    }
    return out;
}

export default function AdhkarPage() {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const route = useRoute();
    const [azkar, setAzkar] = useState(null);
    const [hisn, setHisn] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('');
    /* Reader state: { key: categoryKey, index } | null (closed). */
    const [reader, setReader] = useState(null);
    /* Reader opens windowed (not fullscreen); maximize is opt-in. */
    const [readerMax, setReaderMax] = useState(false);
    /* Remaining repetitions, keyed `catKey:index` (ids repeat across cats). */
    const [counts, setCounts] = useState({});
    /* repetition===1 items the user tapped to mark done, same keying. */
    const [doneOnce, setDoneOnce] = useState({});
    const [copied, setCopied] = useState(false);
    const [box, setBox] = useState({ width: 0, height: 0 });
    const hisnSectionRef = useRef(null);
    const readerBodyRef = useRef(null);
    const pointerRef = useRef(null);

    useEffect(() => {
        bridge.data('azkar')
            .then((a) => { setAzkar(a); setLoading(false); })
            .catch(() => { setLoading(false); });
        bridge.data('hisnmuslim')
            .then((h) => setHisn(Array.isArray(h) ? h : []))
            .catch(() => setHisn([]));
    }, []);

    const customAdhkar=useMemo(()=>normalizeCustomAdhkar(settings?.custom_adhkar),[settings?.custom_adhkar]);
    const categories=useMemo(()=>azkar?mergeCategories(azkar,customAdhkar):[],[azkar,customAdhkar]);
    const all = useMemo(() => flatten(categories), [categories]);
    const searching = filter.trim().length > 0;

    const results = useMemo(() => {
        const f = filter.trim();
        if (!f) return [];
        return all.filter((z) => z.adhkar.includes(f) || (z.source || '').includes(f) || (z.description || '').includes(f));
    }, [all, filter]);

    const openReader = useCallback((key, index = 0) => {
        setCopied(false);
        setReaderMax(false);
        setReader({ key, index });
    }, []);

    /* /adhkar?cat=morning (e.g. from a notification) opens that reader. */
    const catParam = route.query.cat;
    useEffect(() => {
        if (!catParam || !azkar) return;
        if (categories.some((c) => c.key === catParam)) openReader(catParam, 0);
    }, [catParam, categories, openReader]);

    /* /adhkar?section=hisn highlights + scrolls to the Hisn shortcuts. */
    const sectionParam = route.query.section;
    useEffect(() => {
        if (sectionParam !== 'hisn' || loading) return;
        hisnSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [sectionParam, loading]);

    /* ---- reader derived state ---- */
    const readerCat = reader ? categories.find((c) => c.key === reader.key) : null;
    const items = readerCat?.array || [];
    const index = reader ? nextIndex(reader.index, 0, items.length) : 0;
    const item = items[index] || null;
    const itemKey = reader ? `${reader.key}:${index}` : '';
    const remaining = item ? (counts[itemKey] ?? item.repetition) : 0;
    const completed = item
        ? (item.repetition > 1 ? remaining <= 0 : Boolean(doneOnce[itemKey]))
        : false;
    const isLast = items.length > 0 && index === items.length - 1;

    const isItemDone = useCallback((key, z, i) => {
        const k = `${key}:${i}`;
        return z.repetition > 1 ? (counts[k] ?? z.repetition) <= 0 : Boolean(doneOnce[k]);
    }, [counts, doneOnce]);

    const doneInCat = useCallback((cat) => (cat.array || []).filter((z, i) => isItemDone(cat.key, z, i)).length, [isItemDone]);
    const readerDone = readerCat ? doneInCat(readerCat) : 0;
    const readerRemaining = items.length - readerDone;

    const goTo = useCallback((delta) => {
        setReader((r) => (r ? { ...r, index: nextIndex(r.index, delta, items.length) } : r));
        setCopied(false);
    }, [items.length]);

    const closeReader = useCallback(() => { setReader(null); setReaderMax(false); }, []);

    /* Tap anywhere / Space / Enter: count one repetition; once this dhikr
     * is completed the same gesture moves to the next dhikr. */
    const tapCount = useCallback(() => {
        if (!item) return;
        if (completed) { if (!isLast) goTo(1); return; }
        vibrate(10);
        if (item.repetition > 1) {
            setCounts((prev) => {
                const cur = prev[itemKey] ?? item.repetition;
                const next = Math.max(0, cur - 1);
                if (next === 0) vibrate([10, 40, 10]);
                return { ...prev, [itemKey]: next };
            });
        } else {
            setDoneOnce((prev) => ({ ...prev, [itemKey]: true }));
        }
    }, [item, itemKey, completed, isLast, goTo]);

    const restartItem = useCallback(() => {
        if (!item) return;
        setCounts((prev) => ({ ...prev, [itemKey]: item.repetition }));
        setDoneOnce((prev) => ({ ...prev, [itemKey]: false }));
    }, [item, itemKey]);

    const copyItem = useCallback(async () => {
        if (!item) return;
        const ok = await copyText(item.adhkar + (item.source ? `\n\n${item.source}` : '') + (item.repetition > 1 ? `\nالتكرار: ${item.repetition}` : ''));
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1400); }
        else toast('تعذر النسخ', 'err');
    }, [item, toast]);

    /* Keyboard: ArrowLeft = next, ArrowRight = previous (RTL reading
     * direction), Space/Enter count a repetition (or advance when done),
     * Escape closes. */
    useEffect(() => {
        if (!reader) return undefined;
        const onKey = (e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(-1); }
            else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tapCount(); }
            else if (e.key === 'Escape') closeReader();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [reader, goTo, closeReader, tapCount]);

    /* Measure the reader BODY (the real available space), never the text
     * box: the text box shrink-wraps its content, so fitting against its
     * own height collapsed the font toward the floor. */
    useEffect(() => {
        const el = readerBodyRef.current;
        if (!reader || !el || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect;
            if (rect) setBox({ width: rect.width, height: rect.height });
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [reader]);

    const baseFont = settings?.font_size_adhkar || 20;
    const readerFont = item
        ? fitFontSize(item.adhkar, {
            base: readerBaseFont(item.adhkar, baseFont),
            /* body height minus counter/description/source meta below */
            availableHeight: Math.max(0, box.height - 200),
            availableWidth: Math.min(box.width || 1100, 1100),
        })
        : baseFont;

    /* Pointer handling anywhere in the reader: a swipe navigates and NEVER counts;
     * only a guarded tap (no meaningful movement) counts a repetition. */
    const onPointerDown = (e) => {
        if (e.target.closest('button')) { pointerRef.current = null; return; }
        const guard = createTapGuard(28); /* fast 100x tapping drifts a few px */
        guard.start(e.clientX, e.clientY);
        pointerRef.current = { guard, x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e) => { pointerRef.current?.guard.move(e.clientX, e.clientY); };
    const onPointerUp = (e) => {
        const p = pointerRef.current;
        pointerRef.current = null;
        if (!p) return;
        const dir = swipeDirection(e.clientX - p.x, e.clientY - p.y);
        if (dir === 'next') { goTo(1); return; }
        if (dir === 'prev') { goTo(-1); return; }
        if (p.guard.end(e.clientX, e.clientY)) tapCount();
    };
    const onPointerCancel = () => { pointerRef.current?.guard.reset(); pointerRef.current = null; };

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل الأذكار…</span></div>;
    }

    if (!azkar || !azkar.length) {
        return <div className="page"><EmptyState icon="search" title="لا توجد أذكار متاحة" /></div>;
    }

    const hisnLabel = (id) => hisn.find((h) => h.id === id)?.category || `باب ${arabicNum(id)}`;

    return (
        <div className="page adhkar-page">
            <div className="adhkar-hero">
                <AdhkarHeaderScene />
                <div className="adhkar-hero-text">
                    <h1>الأذكار</h1>
                    <p>{all.length.toLocaleString('ar-EG')} ذكراً — {categories.length.toLocaleString('ar-EG')} فئات ومجموعات · أذكارك {customStats(customAdhkar).items.toLocaleString('ar-EG')}</p>
                </div>
            </div>

            <div className="adhkar-section-links" role="navigation" aria-label="أقسام الأذكار">
                <button className="adhkar-section-link" onClick={() => navigate('/hisn')}>
                    <ShieldCheck size={17} /> حصن المسلم
                </button>
                <button className="adhkar-section-link" onClick={() => navigate('/tasbih')}>
                    <Repeat size={17} /> التسبيح
                </button>
                <button className="adhkar-section-link" onClick={() => navigate('/duas')}>
                    <BookOpen size={17} /> أدعية قرآنية
                </button>
            </div>

            <div className="row mb-16" style={{ gap: 10 }}>
                <div className="search-shell grow">
                    <Search size={16} className="search-icon" />
                    <input
                        className="input"
                        placeholder="ابحث في الأذكار…"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        aria-label="البحث في الأذكار"
                    />
                </div>
                {searching ? (
                    <button className="btn btn-ghost" onClick={() => setFilter('')} aria-label="مسح البحث">
                        <X size={16} /> مسح
                    </button>
                ) : null}
            </div>

            {searching ? (
                results.length ? (
                    <div className="adhkar-search-results">
                        {results.map((z) => (
                            <button
                                key={`${z._key}:${z._index}`}
                                className="card card-hover adhkar-search-result"
                                onClick={() => openReader(z._key, z._index)}
                            >
                                <span className="adhkar-search-result-head">
                                    <span className="chip adhkar-search-result-cat">{z._category}</span>
                                    {z.repetition > 1 ? <span className="chip">×{arabicNum(z.repetition)}</span> : null}
                                </span>
                                <span className="ayah-font adhkar-search-result-text">{z.adhkar}</span>
                                {z.source ? <span className="adhkar-search-result-source">{z.source}</span> : null}
                            </button>
                        ))}
                    </div>
                ) : <EmptyState icon="search" title="لا يوجد ذكر مطابق" />
            ) : (
                <>
                    <div className="adhkar-cat-grid">
                        {categories.map((cat) => {
                            const count = (cat.array || []).length;
                            const done = doneInCat(cat);
                            const pct = count ? Math.round((done / count) * 100) : 0;
                            return (
                                <button
                                    key={cat.key}
                                    className="adhkar-cat-card"
                                    onClick={() => cat.array.length?openReader(cat.key,0):document.querySelector('.custom-adhkar')?.scrollIntoView({behavior:'smooth'})}
                                    aria-label={`${cat.category} — ${count} ذكرًا`}
                                >
                                    <BackgroundArt background={cat.background} kind={cat.scene||cat.key} />
                                    <span className="adhkar-cat-text">
                                        <span className="adhkar-cat-name">{cat.category}</span>
                                        <span className="adhkar-cat-count">
                                            {arabicNum(count)} ذكرًا{done ? ` · أتممت ${arabicNum(done)}` : ''}
                                        </span>
                                    </span>
                                    {done ? (
                                        <span className="adhkar-progress adhkar-cat-progress">
                                            <span style={{ width: `${pct}%` }} />
                                        </span>
                                    ) : null}
                                </button>
                            );
                        })}
                    </div>

                    <CustomAdhkarManager categories={categories} customRaw={customAdhkar} toast={toast} onChange={(next)=>setSetting('custom_adhkar',next)} />
                    <section
                        ref={hisnSectionRef}
                        className={`adhkar-hisn-shortcuts${sectionParam === 'hisn' ? ' is-highlighted' : ''}`}
                        aria-label="أبواب مختارة من حصن المسلم"
                    >
                        <h2 className="adhkar-hisn-title"><ShieldCheck size={18} /> حصن المسلم — أبواب مختارة</h2>
                        <div className="adhkar-hisn-row">
                            {HISN_SHORTCUTS.map((id) => (
                                <button key={id} className="adhkar-hisn-chip" onClick={() => navigate(`/hisn/${id}`)}>
                                    {hisnLabel(id)}
                                </button>
                            ))}
                            <button className="adhkar-hisn-chip adhkar-hisn-chip-all" onClick={() => navigate('/hisn')}>
                                <BookOpen size={15} /> حصن المسلم كاملًا
                            </button>
                        </div>
                    </section>
                </>
            )}

            {reader && readerCat && item ? createPortal(
                <div className={`adhkar-reader${completed ? ' is-completed' : ''}${readerMax ? ' is-maximized' : ''}`} role="dialog" aria-modal="true" aria-label={readerCat.category}
                    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
                    <div className="adhkar-reader-bg"><BackgroundArt background={item.background||readerCat.background} kind={readerCat.scene||readerCat.key}/></div>
                    <div className="adhkar-reader-head">
                        <button type="button" className="adhkar-reader-exit" onClick={closeReader} aria-label="خروج من الأذكار" title="خروج">
                            <ArrowRight size={17} /> خروج
                        </button>
                        <div className="adhkar-reader-title">
                            <span className="adhkar-reader-cat">{readerCat.category}</span>
                            <span className="adhkar-reader-position">الذكر {arabicNum(index + 1)} من {arabicNum(items.length)}</span>
                        </div>
                        <div className="adhkar-reader-actions">
                            <button className="btn btn-ghost btn-sm adhkar-reader-action" onClick={restartItem} aria-label="إعادة هذا الذكر" title="إعادة">
                                <RotateCcw size={16} />
                            </button>
                            <button className="btn btn-ghost btn-sm adhkar-reader-action" onClick={copyItem} aria-label="نسخ الذكر" title="نسخ">
                                {copied ? <Check size={16} color="var(--success)" /> : <Copy size={16} />}
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm adhkar-reader-action adhkar-reader-max" onClick={() => setReaderMax((m) => !m)} aria-label={readerMax ? 'تصغير القارئ' : 'تكبير القارئ'} title={readerMax ? 'تصغير' : 'تكبير'}>
                                {readerMax ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm adhkar-reader-action adhkar-reader-close" onClick={closeReader} aria-label="إغلاق القارئ" title="إغلاق">
                                <X size={18} />
                            </button>
                        </div>
                    </div>

                    <div className="adhkar-progress adhkar-reader-progress" aria-label={`تقدم الفئة: ${readerDone} من ${items.length}`}>
                        <div style={{ width: `${items.length ? Math.round((readerDone / items.length) * 100) : 0}%` }} />
                    </div>

                    <div className="adhkar-reader-body" ref={readerBodyRef}>
                        <div
                            className="adhkar-reader-textbox"
                            role="button"
                            tabIndex={0}
                            aria-label={item.repetition > 1 ? 'اضغط في أي مكان لحساب تكرار' : 'اضغط في أي مكان لتعليم الذكر كمُتم'}
                        >
                            <p className="ayah-font adhkar-reader-text" style={{ fontSize: readerFont, lineHeight: 2.1 }}>
                                {item.adhkar}
                            </p>
                        </div>

                        <div className="adhkar-reader-meta">
                            <button type="button" className={`adhkar-reader-count${completed ? ' is-done' : ''}`} aria-live="polite" onClick={tapCount} aria-label="عدّ تكرار">
                                {completed
                                    ? <><Check size={15} /> أتممت هذا الذكر</>
                                    : item.repetition > 1
                                        ? <>المتبقي {arabicNum(remaining)} من {arabicNum(item.repetition)}</>
                                        : 'ذكر واحد — اضغط في أي مكان عند إتمامه'}
                            </button>
                            {item.description ? <p className="adhkar-reader-desc">{item.description}</p> : null}
                            {item.source ? <p className="adhkar-reader-source">{item.source}</p> : null}
                        </div>
                    </div>

                    <div className="adhkar-reader-foot">
                        <button className="btn btn-ghost adhkar-reader-nav adhkar-reader-prev" onClick={() => goTo(-1)} disabled={index === 0}>
                            <ChevronRight size={17} /> السابق
                        </button>
                        <div className="adhkar-reader-foot-mid">
                            <span className="adhkar-reader-remaining">
                                المتبقي من الأذكار: {arabicNum(readerRemaining)} من {arabicNum(items.length)}
                            </span>
                            <span className="adhkar-reader-hint">اضغط في أي مكان أو مسافة للتكرار · ← التالي · → السابق</span>
                        </div>
                        {isLast && completed ? (
                            <button className="btn btn-primary adhkar-reader-finish" onClick={closeReader}>
                                <Flag size={16} /> إنهاء
                            </button>
                        ) : (
                            <button className="btn btn-primary adhkar-reader-nav adhkar-reader-next" onClick={() => goTo(1)} disabled={isLast}>
                                التالي <ChevronLeft size={17} />
                            </button>
                        )}
                    </div>
                </div>, document.body) : null}
        </div>
    );
}
