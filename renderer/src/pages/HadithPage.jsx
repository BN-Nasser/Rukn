/* Rukn 1.1.17 — قسم الحديث المخصص (فجوة 30): الكتب الستة + مسند أحمد.
 * بحث نصي، درجة الحديث، فلترة الصحيح/الحسن/الضعيف، تخريج.
 * النصوص حرفية من مصادرها: الأربعون النووية مضمّنة في
 * resources/data/hadith.json؛ الكتب الستة تُنزَّل عند الطلب من مجموعة
 * بيانات hadith-api المفتوحة وتُحفظ دون اتصال (IndexedDB)؛ مسند أحمد
 * بلا نسخة رقمية مفتوحة في ذلك المصدر — نصوصه على sunnah.com فقط،
 * وتُذكر هذه الحقيقة صراحة بدلًا من اختلاق نصوص. */
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Search, Download, ExternalLink, Copy, Check, Loader2, ChevronRight, Trash2, LibraryBig } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { useEscape } from '../lib/escape';
import EmptyState from '../components/EmptyState';
import Pagination from '../components/Pagination';
import {
    classifyGrade, GRADE_LABELS, hadithGradeClasses, hadithPrimaryGrade,
    matchesGradeFilter, searchHadiths, formatTakhrij, hadithSunnahUrl, gradeCounts,
} from '../lib/learning';
import { getCachedEdition, fetchEdition, removeEdition } from '../lib/hadith-store';

const perPage = 10;

function GradeBadge({ cls }) {
    const color = cls === 'sahih' ? 'var(--success)' : cls === 'hasan' ? 'var(--accent)' : cls === 'daif' ? 'var(--danger)' : 'var(--muted)';
    return <span className="chip" style={{ color, borderColor: color }}>{GRADE_LABELS[cls] || cls}</span>;
}

function HadithCard({ book, hadith }) {
    const { toast } = useToasts();
    const [copied, setCopied] = useState(false);
    const grades = Array.isArray(hadith.grades) ? hadith.grades : [];
    const primary = hadithPrimaryGrade(hadith, book.gradingProfile);
    const copy = async () => {
        const ok = await copyText(`${hadith.text}\n\n${formatTakhrij(book, hadith)}`);
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1400); }
        else toast('تعذر النسخ', 'err');
    };
    return (
        <article className="card mb-16 fade-in" style={{ padding: '18px 22px' }}>
            <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
                <GradeBadge cls={primary} />
                {grades.map((g, i) => (
                    <span key={i} className="chip" style={{ fontSize: 11 }}>
                        {g.name}: {GRADE_LABELS[classifyGrade(g.grade)] || g.grade}
                    </span>
                ))}
                {grades.length === 0 && book.gradingProfile === 'sahih-only' ? (
                    <span className="chip" style={{ fontSize: 11 }}>صحيح — بشرط الكتاب</span>
                ) : null}
            </div>
            <p style={{ fontSize: 16, lineHeight: 2.2, whiteSpace: 'pre-wrap' }}>{hadith.text}</p>
            <div className="row-between mt-16" style={{ flexWrap: 'wrap', gap: 8 }}>
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>{formatTakhrij(book, hadith)}</span>
                <div className="row" style={{ gap: 8 }}>
                    <button className="btn btn-ghost btn-sm" onClick={copy}>
                        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'نُسخ' : 'نسخ'}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(hadithSunnahUrl(book, hadith))}>
                        <ExternalLink size={14} /> sunnah.com
                    </button>
                </div>
            </div>
        </article>
    );
}

function BookSearch({ book, onBack }) {
    const { toast } = useToasts();
    const [edition, setEdition] = useState(null);
    const [status, setStatus] = useState('checking'); // checking | missing | downloading | ready | error
    const [progress, setProgress] = useState(0);
    const [q, setQ] = useState('');
    const [grade, setGrade] = useState('all');
    const [page, setPage] = useState(1);

    useEffect(() => {
        let alive = true;
        setStatus('checking');
        getCachedEdition(book.edition).then((cached) => {
            if (!alive) return;
            if (cached && cached.data && Array.isArray(cached.data.hadiths)) {
                setEdition(cached.data);
                setStatus('ready');
            } else setStatus('missing');
        });
        return () => { alive = false; };
    }, [book]);

    const download = async () => {
        setStatus('downloading');
        setProgress(0);
        try {
            const data = await fetchEdition(book, setProgress);
            setEdition(data);
            setStatus('ready');
            toast('تم تنزيل الكتاب — يعمل الآن دون اتصال');
        } catch (e) {
            setStatus('error');
            toast('تعذر التنزيل — تحقق من الاتصال بالإنترنت', 'err');
        }
    };

    const clearCache = async () => {
        try { await removeEdition(book.edition); } catch (_) {}
        setEdition(null);
        setStatus('missing');
        toast('حُذفت النسخة المحمّلة — الكتاب ما زال في القائمة ويمكن إعادة تنزيله');
    };

    const hadiths = useMemo(() => {
        if (!edition) return [];
        let list = edition.hadiths || [];
        if (q.trim()) list = searchHadiths(list, q);
        if (grade !== 'all') list = list.filter((h) => matchesGradeFilter(h, grade, book.gradingProfile));
        return list;
    }, [edition, q, grade, book]);

    const counts = useMemo(() => gradeCounts(edition ? edition.hadiths || [] : [], book.gradingProfile), [edition, book]);
    const shown = useMemo(() => hadiths.slice((page - 1) * perPage, page * perPage), [hadiths, page]);
    useEffect(() => { setPage(1); }, [q, grade]);

    return (
        <div className="page">
            <div className="row-between mb-16">
                <button className="btn btn-ghost btn-sm" onClick={onBack}><ChevronRight size={14} /> قسم الحديث</button>
                <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(book.sunnahUrl)}>
                    <ExternalLink size={14} /> sunnah.com
                </button>
            </div>
            <div className="card mb-16" style={{ padding: '20px 24px', background: 'linear-gradient(135deg, var(--surface), var(--gold-soft))' }}>
                <h1 style={{ fontSize: 20, fontWeight: 800 }}>{book.title}</h1>
                <p className="text-2 mt-8" style={{ fontSize: 14, lineHeight: 1.9 }}>{book.author} ({book.dates}) · {book.hadithCount.toLocaleString('ar-EG')} حديث</p>
                <p className="text-muted mt-8" style={{ fontSize: 13, lineHeight: 1.9 }}>{book.gradingNote}</p>
            </div>

            {status === 'checking' ? (
                <div className="loading-block"><Loader2 size={30} className="spinner" /></div>
            ) : status === 'missing' || status === 'error' ? (
                <div className="card" style={{ padding: '26px', textAlign: 'center' }}>
                    <Download size={30} color="var(--gold)" />
                    <h2 style={{ fontSize: 17, fontWeight: 800, margin: '12px 0 8px' }}>نصوص الكتاب تُنزَّل مرة واحدة</h2>
                    <p className="text-muted" style={{ fontSize: 14, lineHeight: 2 }}>
                        الكتب الستة كبيرة (نحو 5–9 ميغابايت لكل كتاب) فلا تُضمَّن في التطبيق،
                        بل تُنزَّل من مجموعة بيانات hadith-api المفتوحة وتُحفظ على جهازك للبحث دون اتصال.
                    </p>
                    <button className="btn btn-primary mt-16" onClick={download}>
                        <Download size={15} /> تنزيل {book.title} للبحث دون اتصال
                    </button>
                    {status === 'error' ? <p className="text-muted mt-12" style={{ fontSize: 12 }}>تعذر التنزيل — تحقق من الاتصال ثم أعد المحاولة.</p> : null}
                </div>
            ) : status === 'downloading' ? (
                <div className="card" style={{ padding: '26px', textAlign: 'center' }}>
                    <Loader2 size={30} className="spinner" color="var(--gold)" />
                    <p className="mt-16" style={{ fontWeight: 700 }}>جارٍ تنزيل {book.title}… {progress}%</p>
                </div>
            ) : (
                <>
                    <div className="row wrap mb-16" style={{ gap: 8 }}>
                        <div className="search-shell" style={{ flex: 1, minWidth: 220 }}>
                            <Search size={16} />
                            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في نصوص الحديث…" />
                        </div>
                        <button className="btn btn-ghost btn-sm" onClick={clearCache} title="حذف النسخة المحمّلة فقط">
                            <Trash2 size={14} /> إخلاء مساحة
                        </button>
                    </div>
                    <div className="row wrap mb-16" style={{ gap: 8 }}>
                        {[['all', `الكل (${counts.all.toLocaleString('ar-EG')})`], ['sahih', `صحيح (${counts.sahih.toLocaleString('ar-EG')})`], ['hasan', `حسن (${counts.hasan.toLocaleString('ar-EG')})`], ['daif', `ضعيف (${counts.daif.toLocaleString('ar-EG')})`]].map(([key, label]) => (
                            <button key={key} className={`btn btn-sm ${grade === key ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setGrade(key)}>{label}</button>
                        ))}
                    </div>
                    <p className="text-muted mb-16" style={{ fontSize: 12, lineHeight: 1.9 }}>
                        الفلترة تطابق أي درجة قال بها أحد المحققين؛ والدرجة المعروضة أولًا هي أقوى درجة،
                        وكل درجات المحققين تظهر مع الحديث فلا يُخفى خلاف.
                    </p>
                    {shown.length === 0 ? (
                        <EmptyState title="لا نتائج" text="جرّب كلمة أخرى أو غيّر فلتر الدرجة." />
                    ) : shown.map((h) => <HadithCard key={h.hadithnumber} book={book} hadith={h} />)}
                    <Pagination page={page} perPage={perPage} total={hadiths.length} onChange={setPage} />
                </>
            )}
        </div>
    );
}

function NawawiView() {
    const [items, setItems] = useState([]);
    const [q, setQ] = useState('');
    const [page, setPage] = useState(1);
    useEffect(() => {
        bridge.data('hadith').then((d) => setItems((d && d.nawawi && d.nawawi.items) || [])).catch(() => setItems([]));
    }, []);
    const filtered = useMemo(() => (q.trim() ? searchHadiths(items, q) : items), [items, q]);
    const shown = filtered.slice((page - 1) * perPage, page * perPage);
    useEffect(() => { setPage(1); }, [q]);
    return (
        <div>
            <div className="search-shell mb-16" style={{ maxWidth: 520 }}>
                <Search size={16} />
                <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في الأربعين النووية…" />
            </div>
            <p className="text-muted mb-16" style={{ fontSize: 12, lineHeight: 1.9 }}>
                النصوص حرفية من مجموعة بيانات hadith-api (ara-nawawi) — والتخريج بعد كل حديث كما ورد في المصدر.
                تعمل دون اتصال، ودون تنزيل.
            </p>
            {shown.length === 0 ? <EmptyState title="لا نتائج" text="جرّب كلمة أخرى." /> : shown.map((h) => (
                <article key={h.n} className="card mb-16 fade-in" style={{ padding: '18px 22px' }}>
                    <div className="text-gold mb-8" style={{ fontWeight: 800, fontSize: 13 }}>الحديث {h.n} من 42</div>
                    <p style={{ fontSize: 16, lineHeight: 2.2, whiteSpace: 'pre-wrap' }}>{h.text}</p>
                </article>
            ))}
            <Pagination page={page} perPage={perPage} total={filtered.length} onChange={setPage} />
        </div>
    );
}

export default function HadithPage() {
    const [data, setData] = useState(null);
    const [tab, setTab] = useState('books');
    const [selected, setSelected] = useState(null);
    useEscape(() => { if (selected) setSelected(null); });

    useEffect(() => {
        bridge.data('hadith').then(setData).catch(() => setData(null));
    }, []);

    if (!data) return <div className="page"><div className="loading-block"><Loader2 size={30} className="spinner" /></div></div>;
    if (selected) return <BookSearch book={selected} onBack={() => setSelected(null)} />;

    const books = data.books || [];
    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><LibraryBig size={24} color="var(--accent)" /> قسم الحديث</h1>
                <p className="page-sub">الكتب الستة + مسند أحمد — بحث نصي، درجة الحديث، وتخريج</p>
            </div>
            <div className="row mb-16" style={{ gap: 8 }}>
                <button className={`btn btn-sm ${tab === 'books' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('books')}>الكتب السبعة</button>
                <button className={`btn btn-sm ${tab === 'nawawi' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('nawawi')}>الأربعون النووية</button>
            </div>

            {tab === 'nawawi' ? <NawawiView /> : (
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
                    {books.map((b) => (
                        <article key={b.id} className="card fade-in" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div className="row" style={{ gap: 10 }}>
                                <BookOpen size={20} color="var(--gold)" />
                                <h2 style={{ fontSize: 17, fontWeight: 800 }}>{b.title}</h2>
                            </div>
                            <p className="text-2" style={{ fontSize: 13 }}>{b.author} ({b.dates})</p>
                            <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9, flex: 1 }}>{b.description}</p>
                            <div className="row wrap" style={{ gap: 6 }}>
                                <span className="chip">{b.hadithCount.toLocaleString('ar-EG')} حديث</span>
                                <span className="chip">{b.gradingProfile === 'sahih-only' ? 'كلها صحيحة' : b.gradingProfile === 'graded' ? 'درجات المحققين' : 'جامع — فيه الصحيح وغيره'}</span>
                            </div>
                            <div className="row wrap" style={{ gap: 8 }}>
                                {b.downloadable ? (
                                    <button className="btn btn-primary btn-sm" onClick={() => setSelected(b)}>
                                        <Search size={14} /> بحث في الكتاب
                                    </button>
                                ) : (
                                    <span className="text-muted" style={{ fontSize: 12, lineHeight: 1.8 }}>
                                        بلا نسخة رقمية مفتوحة للتنزيل — النص الكامل على sunnah.com
                                    </span>
                                )}
                                <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(b.sunnahUrl)}>
                                    <ExternalLink size={14} /> sunnah.com
                                </button>
                                {b.libraryBookId ? (
                                    <button className="btn btn-ghost btn-sm" onClick={() => { window.location.hash = '#/books/' + b.libraryBookId; }}>
                                        <BookOpen size={14} /> الكتاب PDF في المكتبة
                                    </button>
                                ) : null}
                            </div>
                        </article>
                    ))}
                </div>
            )}
            <p className="text-muted mt-16" style={{ fontSize: 12, lineHeight: 1.9 }}>
                المصدر: مجموعة بيانات hadith-api المفتوحة (fawazahmed0/hadith-api) — أعداد الأحاديث كما فُحصت 2026-12-01،
                والدرجات من تحقيقات العلماء كما وردت في المصدر. عدد مسند أحمد نحو 27,647 حسب ترقيم sunnah.com
                (يختلف باختلاف الطبعة).
            </p>
        </div>
    );
}
