import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, Bookmark, BookmarkCheck, ChevronLeft, StickyNote } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { navigate, useRoute, goBack } from '../lib/router';
import EmptyState from '../components/EmptyState';
import { getLastPage, listPageBookmarks, listAyahBookmarks, listNotes, togglePageBookmark, toggleAyahBookmark } from '../lib/mushaf-marks';
import { juzOfAyah } from '../lib/mushaf-hizb';
import { juzOfPage } from '../lib/khatmah';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

/* verses live in Array_Verses as one object { "0": {id,ar,en}, ... } */
function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

function asList(v) {
    return Array.isArray(v) ? v : [];
}

function safeCall(fn) {
    try {
        const v = fn();
        if (v && typeof v.then === 'function') return [];
        return asList(v);
    } catch (_) {
        return [];
    }
}

function noteDate(n) {
    const raw = n.at || n.date || n.updatedAt || n.createdAt || n.time;
    if (!raw) return '';
    const d = new Date(raw);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
}

/* Rukn 1.1.17: المحفوظات — the reader's own saved places.
 * (1) آخر صفحة auto-saved while reading, tap to resume.
 * (2) محفوظات الصفحات, (3) محفوظات الآيات, (4) التعليقات.
 * Every card taps through to the surah (at that page / ayah).
 * Un-saving is a toggle on the card; nothing here deletes app content. */
export default function BookmarksPage() {
    const route = useRoute();
    const { toast } = useToasts();
    const [quran, setQuran] = useState(null);
    const [loading, setLoading] = useState(true);
    const [version, setVersion] = useState(0);
    const lastRef = useRef(null);
    const pagesRef = useRef(null);
    const ayahsRef = useRef(null);
    const notesRef = useRef(null);

    useEffect(() => {
        bridge.data('quran')
            .then((d) => { setQuran(d); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    const lastPage = useMemo(() => {
        try {
            const v = getLastPage();
            if (v && typeof v.then === 'function') return null;
            return v || null;
        } catch (_) { return null; }
    }, [version]);
    const pageMarks = useMemo(() => safeCall(listPageBookmarks), [version]);
    const ayahMarks = useMemo(() => safeCall(listAyahBookmarks), [version]);
    const notes = useMemo(() => safeCall(listNotes), [version]);

    const surahByNo = useMemo(() => {
        const m = new Map();
        (quran || []).forEach((s) => m.set(s.Number, s));
        return m;
    }, [quran]);

    const ayahText = (surahNo, ayahNo) => {
        const s = surahByNo.get(Number(surahNo));
        if (!s) return '';
        const v = versesOf(s).find((x) => x.id === Number(ayahNo));
        return v ? v.ar : '';
    };

    const scrollTo = (ref) => { if (ref.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    useEffect(() => {
        if (route.query?.tab === 'notes' && !loading) scrollTo(notesRef);
    }, [route.query?.tab, loading]); // eslint-disable-line react-hooks/exhaustive-deps

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل المحفوظات…</span></div>;
    }
    if (!quran) return <div className="page"><EmptyState icon="search" title="المصحف غير متوفر" /></div>;

    const unsavePage = (page, surahNo) => {
        togglePageBookmark(page, surahNo);
        setVersion((v) => v + 1);
        toast('تمت الإزالة من محفوظات الصفحات');
    };
    const unsaveAyah = (surahNo, ayah) => {
        toggleAyahBookmark(surahNo, ayah);
        setVersion((v) => v + 1);
        toast('تمت الإزالة من محفوظات الآيات');
    };

    const lastSurah = lastPage ? surahByNo.get(Number(lastPage.surah)) : null;
    const lastJuz = lastPage
        ? (lastPage.ayah ? juzOfAyah(Number(lastPage.surah), Number(lastPage.ayah)) : juzOfPage(Number(lastPage.page)))
        : null;

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><Bookmark size={24} color="var(--accent)" /> المحفوظات</h1>
                <p className="page-sub">صفحاتك وآياتك وتعليقاتك المحفوظة — كلها هنا، واضغط أي بطاقة للعودة إليها</p>
            </div>

            <div className="row mb-16" style={{ gap: 10, flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => goBack()}><ChevronLeft size={14} /> رجوع</button>
                <span className="seg" role="group" aria-label="أقسام المحفوظات">
                    <button onClick={() => scrollTo(lastRef)}>آخر صفحة</button>
                    <button onClick={() => scrollTo(pagesRef)}>الصفحات</button>
                    <button onClick={() => scrollTo(ayahsRef)}>الآيات</button>
                    <button onClick={() => scrollTo(notesRef)}>التعليقات</button>
                </span>
            </div>

            <section className="bookmarks-section" ref={lastRef} aria-label="آخر صفحة">
                <div className="bookmarks-section-title"><BookOpenCheck size={16} color="var(--gold)" /> آخر صفحة</div>
                {lastPage && lastSurah ? (
                    <button className="card card-hover bookmarks-card" onClick={() => navigate('/quran/' + lastPage.surah + '?page=' + lastPage.page)}>
                        <span style={{ width: 38, height: 38, flex: '0 0 auto', display: 'grid', placeItems: 'center', borderRadius: 12, background: 'var(--gold-soft)', color: 'var(--gold)', fontWeight: 800, fontSize: 12 }}>
                            {fmt(lastPage.page)}
                        </span>
                        <span className="bookmarks-card-main">
                            {/* Rukn 1.1.18: the page number was here in the
                             * mushaf font (ayah-font) — at card size the "٣"
                             * looked broken — AND the same number already
                             * sits in the gold circle on the side. The
                             * number is gone from the title; the circle
                             * keeps it. */}
                            <span className="bookmarks-card-title">سورة {lastSurah.Name} — صفحة</span>
                            <span className="bookmarks-card-sub">الجزء {lastJuz ? arabicNum(lastJuz) : '—'}{lastPage.ayah ? ` · الآية ${arabicNum(lastPage.ayah)}` : ''} · اضغط للمتابعة من هنا</span>
                        </span>
                        <ChevronLeft size={14} className="text-muted" />
                    </button>
                ) : (
                    <p className="bookmarks-empty">لا محفوظات بعد — ابدأ القراءة وستُحفظ صفحتك هنا</p>
                )}
            </section>

            <section className="bookmarks-section" ref={pagesRef} aria-label="محفوظات الصفحات">
                <div className="bookmarks-section-title"><Bookmark size={16} color="var(--gold)" /> محفوظات الصفحات</div>
                {pageMarks.length ? pageMarks.map((b, i) => {
                    const s = surahByNo.get(Number(b.surah ?? b.surahNo));
                    const pg = Number(b.page ?? b.pageNumber);
                    if (!s || !pg) return null;
                    const jz = juzOfPage(pg);
                    return (
                        <div key={`${pg}-${b.surah}-${i}`} className="card bookmarks-card">
                            <button className="bookmarks-card-main" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'start', color: 'inherit' }} onClick={() => navigate('/quran/' + s.Number + '?page=' + pg)}>
                                {/* Rukn 1.1.18: same broken-glyph fix — the
                                 * number stays here (no circle on these
                                 * cards) but in the normal font, not
                                 * ayah-font. */}
                                <span className="bookmarks-card-title">سورة {s.Name} — صفحة {arabicNum(pg)}</span>
                                <span className="bookmarks-card-sub">الجزء {arabicNum(jz)}</span>
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => unsavePage(pg, s.Number)} title="إلغاء حفظ هذه الصفحة">
                                <BookmarkCheck size={14} /> إلغاء الحفظ
                            </button>
                        </div>
                    );
                }) : (
                    <p className="bookmarks-empty">لا محفوظات</p>
                )}
            </section>

            <section className="bookmarks-section" ref={ayahsRef} aria-label="محفوظات الآيات">
                <div className="bookmarks-section-title"><Bookmark size={16} color="var(--gold)" /> محفوظات الآيات</div>
                {ayahMarks.length ? ayahMarks.map((b, i) => {
                    const s = surahByNo.get(Number(b.surah ?? b.surahNo));
                    const ay = Number(b.ayah ?? b.ayahNo);
                    if (!s || !ay) return null;
                    const text = ayahText(s.Number, ay);
                    return (
                        <div key={`${s.Number}-${ay}-${i}`} className="card bookmarks-card">
                            <button className="bookmarks-card-main" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'start', color: 'inherit' }} onClick={() => navigate('/quran/' + s.Number + '?ayah=' + ay)}>
                                <span className="bookmarks-card-title">سورة {s.Name} · الآية {arabicNum(ay)}</span>
                                {text ? <span className="bookmarks-ayah-snippet">{text.length > 90 ? text.slice(0, 90) + '…' : text}</span> : null}
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => unsaveAyah(s.Number, ay)} title="إلغاء حفظ هذه الآية">
                                <BookmarkCheck size={14} /> إلغاء الحفظ
                            </button>
                        </div>
                    );
                }) : (
                    <p className="bookmarks-empty">لا محفوظات</p>
                )}
            </section>

            <section className="bookmarks-section" ref={notesRef} aria-label="التعليقات">
                <div className="bookmarks-section-title"><StickyNote size={16} color="var(--gold)" /> التعليقات</div>
                {notes.length ? notes.map((n, i) => {
                    const s = surahByNo.get(Number(n.surah ?? n.surahNo));
                    const ay = Number(n.ayah ?? n.ayahNo);
                    if (!s || !ay) return null;
                    const text = n.text ?? n.note ?? '';
                    const d = noteDate(n);
                    return (
                        <div key={`${s.Number}-${ay}-${i}`} className="card bookmarks-card">
                            <button className="bookmarks-card-main" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'start', color: 'inherit' }} onClick={() => navigate('/quran/' + s.Number + '?ayah=' + ay)}>
                                <span className="bookmarks-card-title">سورة {s.Name} · الآية {arabicNum(ay)}</span>
                                <span className="bookmarks-note-text">{text}</span>
                                {d ? <span className="bookmarks-card-sub">{d}</span> : null}
                            </button>
                            <ChevronLeft size={14} className="text-muted" />
                        </div>
                    );
                }) : (
                    <p className="bookmarks-empty">لا تعليقات بعد</p>
                )}
            </section>
        </div>
    );
}
