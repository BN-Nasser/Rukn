import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Check, CalendarDays, TrendingUp, TrendingDown, Plus, ChevronLeft, Maximize } from 'lucide-react';
import * as bridge from '../lib/bridge';
import WirdUndoControl from '../components/WirdUndoControl';
import WirdFirstAyah from '../components/WirdFirstAyah';
import { createMushaf } from '../lib/mushaf-qcf';
import { ayahTextsFromQuran, firstAyahFor, surahNamesFromQuran } from '../lib/khatma-card';
import { requestFullscreenOnNextReader } from '../lib/fullscreen';
import {
    TOTAL_PAGES, planSpan, todaysWird, completeWird, wirdStats,
    pagesRead, percentComplete, remainingPages, surahOfPage,
    flexibleWird, undoLastWirdInState,
    loadState, saveState,
} from '../lib/khatmah';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
const ARABIC_ORDINALS = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
    'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
    'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];
const juzName = (j) => `الجزء ${ARABIC_ORDINALS[j] || j}`;

/* The wird's exact first ayah: the mushaf page index gives the
 * surah/ayah the wird starts at, and the bundled quran dataset
 * (the reader's source) gives its verbatim text — excerpted at a
 * space by WirdFirstAyah when long, never rewritten. */

export default function CurrentWirdPage() {
    const [state, setState] = useState(() => loadState());
    const [quran, setQuran] = useState(null);
    const [mushaf, setMushaf] = useState(null);
    const [msg, setMsg] = useState('');
    const plan = state.plan;

    useEffect(() => { saveState(state); }, [state]);
    useEffect(() => { bridge.data('quran').then(setQuran).catch(() => setQuran([])); }, []);
    useEffect(() => {
        bridge.data('mushaf-qcf')
            .then((d) => setMushaf(d ? createMushaf(d) : null))
            .catch(() => setMushaf(null));
    }, []);

    const wird = useMemo(() => todaysWird(plan), [plan]);
    const stats = useMemo(() => wirdStats(plan), [plan]);
    const startSurah = surahOfPage(wird.start);
    const endSurah = surahOfPage(wird.end);
    const startName = (quran || []).find((s) => s.Number === startSurah)?.Name || '';
    const endName = (quran || []).find((s) => s.Number === endSurah)?.Name || '';
    const firstAyah = useMemo(() => {
        const pair = mushaf && !wird.done ? mushaf.pageRange(wird.start)?.first : null;
        if (!pair) return null;
        const names = surahNamesFromQuran(quran || []);
        return firstAyahFor(
            { surah: pair[0], ayah: pair[1], surahName: names[pair[0]] || '' },
            ayahTextsFromQuran(quran || []),
        );
    }, [mushaf, quran, wird.start, wird.done]);
    const endPair = mushaf && !wird.done ? mushaf.pageRange(wird.end)?.last : null;
    /* exact endpoint surahs (a surah can start mid-page, so the
     * page's first/last ayah may belong to the neighbouring surah) */
    const startLabel = firstAyah?.surahName || startName;
    const endLabel = (endPair && surahNamesFromQuran(quran || [])[endPair[0]]) || endName;

    const flash = (text) => { setMsg(text); setTimeout(() => setMsg(''), 4000); };

    const flex = flexibleWird(plan);
    /* Flexible wird: no daily cap — after each completion the next
     * wird is offered at once; undo reverts the last completion
     * (repeatedly) back to not-completed. */
    const handleComplete = () => {
        if (!plan || wird.done || wird.count <= 0) return;
        const next = completeWird(plan);
        setState((s) => ({ ...s, plan: next }));
        const f = flexibleWird(next);
        flash(next.completed
            ? 'مبارك! أتممت الختمة كاملة — ولو ضغطت بالغلط، زر التراجع موجود'
            : f.doneToday >= 2
                ? `أحسنت! ده الورد رقم ${fmt(f.doneToday)} النهارده — سابق وردك بـ ${fmt(f.extraToday)} يوم، والورد اللي بعده جاهز تحت`
                : `أحسنت! أتممت ورد اليوم — تقدر تقرأ ورد بكرة دلوقتي وتكمل أي عدد من الأوراد، بقي ${fmt(remainingPages(next))} صفحة في ختمتك`);
    };
    const handleUndo = () => {
        setState((s) => undoLastWirdInState(s));
        flash('رجعنا آخر ورد — بقى غير مكتمل زي ما كان. اضغط تراجع تاني لو عايز ترجع ورد قبله');
    };

    if (!plan) {
        return (
            <div className="page">
                <div className="page-header page-header-premium">
                    <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> الورد الحالي</h1>
                    <p className="page-sub">وردك اليومي من ختمتك — اقرأه، ثم علّمه مكتملاً لينتقل الورد إلى اليوم التالي</p>
                </div>
                <div className="card" style={{ padding: '34px 26px', textAlign: 'center' }}>
                    <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 8 }}>لا توجد ختمة نشطة بعد</div>
                    <p className="text-muted" style={{ lineHeight: 2, marginBottom: 18 }}>
                        ابدأ ختمة جديدة: اختر من أين تبدأ، ثم اختر مدة الختمة أو كمية وردك اليومي،
                        وسيحسب لك التطبيق موعد الانتهاء تلقائياً.
                    </p>
                    <button className="btn btn-primary btn-lg" onClick={() => { window.location.hash = '#/khatmah'; }}>
                        <Plus size={17} /> ابدأ ختمة جديدة
                    </button>
                </div>
            </div>
        );
    }

    const pct = percentComplete(plan);
    const scheduleLine = stats.aheadDays > 0
        ? { icon: <TrendingUp size={17} color="var(--success)" />, text: `أنت سابق لختمتك بـ ${fmt(stats.aheadDays)} يوماً` }
        : stats.behindDays > 0
            ? { icon: <TrendingDown size={17} color="var(--danger)" />, text: `أنت متأخر عن ختمتك بـ ${fmt(stats.behindDays)} يوماً` }
            : { icon: <CalendarDays size={17} color="var(--accent)" />, text: 'أنت على موعد ختمتك تماماً' };

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> الورد الحالي</h1>
                <p className="page-sub">{plan.name} — وردك اليومي من الختمة</p>
            </div>

            {msg ? <div className="card" style={{ padding: '10px 16px', marginBottom: 16, borderColor: 'var(--accent-border)' }}>{msg}</div> : null}

            {wird.done ? (
                <div className="wird-hero" style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--gold)' }}>مبارك! أتممت الختمة كاملة ({fmt(planSpan(plan))} صفحة)</div>
                    <p className="text-muted" style={{ marginTop: 8 }}>ابدأ ختمة جديدة من صفحة الختمة لتستمر رحلتك مع القرآن</p>
                    <div className="row" style={{ gap: 10, marginTop: 14, justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button className="btn btn-primary" onClick={() => { window.location.hash = '#/khatmah'; }}>
                            ابدأ ختمة جديدة <ChevronLeft size={15} />
                        </button>
                        <WirdUndoControl undoable={flex.undoable} onUndo={handleUndo} />
                    </div>
                </div>
            ) : (
                <>
                    <div className="wird-hero">
                        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                            <span style={{ fontWeight: 800, fontSize: 14 }}>{flex.doneToday >= 1 ? 'الورد التالي — كمّل براحتك، من قوله تعالى' : 'من قوله تعالى'}</span>
                            <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                {flex.doneToday >= 1 ? <span className="chip active">أنجزت اليوم {fmt(flex.doneToday)} ورد · {fmt(flex.pagesToday)} صفحة</span> : null}
                                {flex.extraToday >= 1 ? <span className="chip active">سابق وردك بـ {fmt(flex.extraToday)} يوم</span> : null}
                                <span className="chip active">{juzName(wird.juzStart)}{wird.juzEnd !== wird.juzStart ? ` إلى ${juzName(wird.juzEnd)}` : ''}</span>
                            </span>
                            <WirdUndoControl undoable={flex.undoable} onUndo={handleUndo} />
                        </div>

                        <WirdFirstAyah firstAyah={firstAyah} maxChars={240} variant="page" />

                        <div style={{ display: 'grid', gap: 6, marginBottom: 16, marginTop: 12 }}>
                            <div className="row-between" style={{ flexWrap: 'wrap' }}>
                                <span className="wird-range">من سورة {startLabel}{firstAyah ? <span className="text-muted" style={{ fontSize: 14 }}> · الآية {fmt(firstAyah.ayah)}</span> : null} <span className="text-muted" style={{ fontSize: 14 }}>— صفحة {fmt(wird.start)}</span></span>
                                <span className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>صفحة {fmt(wird.start)}</span>
                            </div>
                            <div className="row-between" style={{ flexWrap: 'wrap' }}>
                                <span className="wird-range">إلى سورة {endLabel}{endPair ? <span className="text-muted" style={{ fontSize: 14 }}> · الآية {fmt(endPair[1])}</span> : null} <span className="text-muted" style={{ fontSize: 14 }}>— حتى صفحة {fmt(wird.end)}</span></span>
                                <span className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>صفحة {fmt(wird.end)}</span>
                            </div>
                            <div className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>
                                {fmt(wird.count)} صفحة اليوم — بقي {fmt(remainingPages(plan))} صفحة في الختمة
                            </div>
                        </div>

                        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                            <button className="btn btn-primary btn-lg" style={{ flex: 1, minWidth: 170 }} onClick={() => { window.location.hash = `#/quran/${startSurah}?wird=1`; }}>
                                <BookOpenCheck size={17} /> اقرأ الورد
                            </button>
                            <button className="btn btn-gold btn-lg" style={{ flex: 1, minWidth: 170 }} onClick={() => { requestFullscreenOnNextReader(); window.location.hash = `#/quran/${startSurah}?wird=1`; }} title="قراءة الورد بملء الشاشة — مع منحنى تقدم الورد أثناء القراءة">
                                <Maximize size={17} /> اقرأ الورد بملء الشاشة
                            </button>
                            <button className="btn btn-gold btn-lg" style={{ flex: 1, minWidth: 170 }} onClick={handleComplete}>
                                <Check size={17} /> {flex.doneToday >= 1 ? 'أتممت هذا الورد كمان' : 'أتممت القراءة'}
                            </button>
                        </div>
                        <p className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 10, textAlign: 'center' }}>
                            في وضع ملء الشاشة يظهر منحنى تقدم الورد أثناء القراءة — كم صفحة قرأت وكم بقي من ورد اليوم
                        </p>
                    </div>

                    <div className="card" style={{ padding: '20px 22px', marginTop: 16 }}>
                        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                            <h2 style={{ fontSize: 17, fontWeight: 800 }}>الختمة الحالية</h2>
                            <span className="row" style={{ gap: 6, fontWeight: 800, fontSize: 14 }}>
                                {scheduleLine.icon} {scheduleLine.text}
                            </span>
                        </div>
                        <div className="wird-progress" style={{ height: 10, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, var(--gold), var(--gold-2), var(--accent))' }} />
                        </div>
                        <div className="row-between" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
                            <span style={{ fontWeight: 800, fontSize: 14 }}>الأوراد السابقة: {fmt(stats.previousAwrad)}</span>
                            <span style={{ fontWeight: 800, fontSize: 14 }}>الأوراد القادمة: {fmt(stats.futureAwrad)}</span>
                            <span className="text-muted" style={{ fontWeight: 700, fontSize: 13 }}>
                                {fmt(pagesRead(plan))} / {fmt(planSpan(plan))} صفحة — {fmt(pct)}٪
                            </span>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
