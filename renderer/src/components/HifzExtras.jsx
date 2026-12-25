/* Hifz extras inside the existing الحفظ section: المتشابهات,
 * دفتر الأخطاء, and the advanced tests. All computed locally from
 * the bundled mushaf text; ayah text is displayed verbatim. */
import React, { useMemo, useRef, useState } from 'react';
import { Play, Plus, Trash2, Check, Download, Trophy, Volume2, RotateCcw } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts } from '../lib/hooks';
import { quizScore, dayKey } from '../lib/hifz';
import {
    flattenAyahs, findSimilarAyahs, wordDiff, mutashabihatQuiz,
    ERROR_TYPES, errorTypeLabel, createErrorEntry, errorStats,
    errorReviewQueue, exportErrorsText, loadErrors, saveErrors,
    ADVANCED_TESTS, buildAdvancedQuiz, advancedReport,
} from '../lib/remaining-features';
import { ayahReciterById, ayahLocalKey, ayahAudioUrl, normalizeAudioSettings } from '../lib/mushaf-audio';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
const refOf = (a) => `سورة ${a.surahName} — الآية ${fmt(a.ayah)}`;

function DiffText({ parts }) {
    return (
        <p className="hifz-diff-text" dir="rtl">
            {parts.map((p, i) => (
                <span key={i} className={p.common ? '' : 'diff-word'}>{p.word} </span>
            ))}
        </p>
    );
}

export function MutashabihatPanel({ quran }) {
    const ayahs = useMemo(() => flattenAyahs(quran), [quran]);
    const [surahNo, setSurahNo] = useState(2);
    const [ayahNo, setAyahNo] = useState(255);
    const [quiz, setQuiz] = useState(null);
    const target = ayahs.find((a) => a.surah === surahNo && a.ayah === ayahNo)
        || ayahs.find((a) => a.surah === surahNo);
    const similar = useMemo(
        () => (target && ayahs.length ? findSimilarAyahs(ayahs, target, { limit: 4 }) : []),
        [ayahs, target],
    );
    const surahVerses = ayahs.filter((a) => a.surah === surahNo);

    const startQuiz = () => {
        const questions = mutashabihatQuiz(ayahs, { seed: Date.now() % 100000, count: 5 });
        setQuiz({ questions, index: 0, answers: [], started: Date.now() });
    };
    const answer = (option) => {
        const q = quiz.questions[quiz.index];
        const answers = [...quiz.answers, {
            correct: `${option.surah}:${option.ayah}` === q.answerKey,
            promptRef: refOf(q.target),
        }];
        if (quiz.index + 1 >= quiz.questions.length) {
            setQuiz({ ...quiz, answers, result: advancedReport(answers, Math.round((Date.now() - quiz.started) / 1000)) });
        } else setQuiz({ ...quiz, answers, index: quiz.index + 1 });
    };

    if (!ayahs.length) return <div className="fh-card"><p className="hifz-meta">جاري تحميل المصحف…</p></div>;
    return (
        <div className="fh-grid">
            <div className="fh-card fh-span2">
                <h3>المتشابهات — آيات تتشابه لفظًا</h3>
                <p className="hifz-meta">اختر آية وهنعرض أقرب الآيات شبهًا بها من المصحف كله، والكلمات المختلفة مظللة. الحساب محلي بالكامل.</p>
                <div className="hifz-session-head">
                    <select value={surahNo} onChange={(e) => { setSurahNo(Number(e.target.value)); setAyahNo(1); }} aria-label="السورة">
                        {quran.map((s) => <option key={s.Number} value={s.Number}>سورة {s.Name}</option>)}
                    </select>
                    <select value={target?.ayah || 1} onChange={(e) => setAyahNo(Number(e.target.value))} aria-label="الآية">
                        {surahVerses.map((a) => <option key={a.ayah} value={a.ayah}>الآية {fmt(a.ayah)}</option>)}
                    </select>
                    <button className="btn" onClick={startQuiz}><Trophy size={15} /> اختبار: فرّق بين المتشابهين</button>
                </div>
                {target && (
                    <div className="mutashabih-target">
                        <b>{refOf(target)}</b>
                        <p className="hifz-diff-text" dir="rtl">{target.text}</p>
                    </div>
                )}
                {similar.length === 0 && <p className="hifz-meta">لا توجد آيات قريبة الشبه بهذه الآية بدرجة كافية.</p>}
                {similar.map((s) => {
                    const diff = wordDiff(target.text, s.text);
                    return (
                        <div key={`${s.surah}:${s.ayah}`} className="mutashabih-pair">
                            <div>
                                <b>{refOf(target)}</b>
                                <DiffText parts={diff.a} />
                            </div>
                            <div>
                                <b>{refOf(s)} · تشابه {fmt(Math.round(s.score * 100))}٪</b>
                                <DiffText parts={diff.b} />
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="fh-card">
                <h3>فرّق بين المتشابهين</h3>
                {!quiz && <><p className="hifz-meta">آيتان متشابهتان من سورتين مختلفتين — اختر اللي من السورة المطلوبة.</p>
                    <button className="btn primary" onClick={startQuiz}><Play size={15} /> ابدأ الاختبار</button></>}
                {quiz && !quiz.result && quiz.questions[quiz.index] && (
                    <>
                        <p className="hifz-meta">سؤال {fmt(quiz.index + 1)} من {fmt(quiz.questions.length)}</p>
                        <p><b>{quiz.questions[quiz.index].prompt}</b></p>
                        {quiz.questions[quiz.index].options.map((o) => (
                            <button key={`${o.surah}:${o.ayah}`} className="hifz-option" onClick={() => answer(o)}>{o.text}</button>
                        ))}
                    </>
                )}
                {quiz?.result && (
                    <div className="hifz-result">
                        <Trophy size={38} color="var(--gold)" />
                        <h3>{fmt(quiz.result.percent)}٪ — صح {fmt(quiz.result.correct)} من {fmt(quiz.result.total)}</h3>
                        {quiz.result.wrongRefs.length > 0 && (
                            <p className="hifz-meta">راجع: {quiz.result.wrongRefs.join(' · ')}</p>
                        )}
                        <button className="btn" onClick={startQuiz}><RotateCcw size={15} /> اختبار جديد</button>
                    </div>
                )}
            </div>
        </div>
    );
}

export function ErrorNotebookPanel({ quran }) {
    const { toast } = useToasts();
    const [errors, setErrors] = useState(loadErrors);
    const [form, setForm] = useState({ surah: 2, ayah: 255, word: '', type: 'forget', note: '' });
    const [filter, setFilter] = useState('open');
    const stats = errorStats(errors);
    const queue = errorReviewQueue(errors, 5);
    const surahNameOf = (n) => `سورة ${quran.find((s) => s.Number === n)?.Name || fmt(n)}`;

    const update = (next) => { setErrors(next); saveErrors(next); };
    const add = () => {
        update([createErrorEntry(form), ...errors]);
        setForm({ ...form, word: '', note: '' });
        toast('اتسجل الخطأ في دفترك');
    };
    const patch = (id, changes) => update(errors.map((e) => (e.id === id ? { ...e, ...changes } : e)));
    const exportText = () => {
        const blob = new Blob([exportErrorsText(errors, surahNameOf)], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'rukn-error-notebook.txt'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast('اتصدّر دفتر الأخطاء');
    };
    const visible = errors.filter((e) => (filter === 'all' ? true : filter === 'open' ? !e.resolved : e.type === filter));

    return (
        <div className="fh-grid">
            <div className="fh-card fh-span2">
                <h3>دفتر الأخطاء — سجّل مواضع تعثرك وراجعها بتركيز</h3>
                <div className="hifz-form">
                    <label>السورة
                        <select value={form.surah} onChange={(e) => setForm({ ...form, surah: Number(e.target.value) })}>
                            {quran.map((s) => <option key={s.Number} value={s.Number}>سورة {s.Name}</option>)}
                        </select>
                    </label>
                    <label>الآية
                        <input type="number" min="1" value={form.ayah}
                            onChange={(e) => setForm({ ...form, ayah: Number(e.target.value) })} />
                    </label>
                    <label>نوع الخطأ
                        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                            {ERROR_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                    </label>
                    <label>الكلمة (اختياري)
                        <input value={form.word} onChange={(e) => setForm({ ...form, word: e.target.value })} placeholder="الكلمة اللي وقفت عندها" />
                    </label>
                    <label>ملاحظة (اختياري)
                        <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="إيه اللي بيتلخبط؟" />
                    </label>
                    <label>&nbsp;
                        <button className="btn primary" onClick={add}><Plus size={15} /> سجّل الخطأ</button>
                    </label>
                </div>
                <div className="hifz-filters" style={{ marginTop: 14 }}>
                    {[['open', `المفتوحة (${fmt(stats.open)})`], ['all', `الكل (${fmt(stats.total)})`],
                      ...ERROR_TYPES.map((t) => [t.id, `${t.label} (${fmt(stats.byType[t.id] || 0)})`])].map(([id, label]) => (
                        <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>
                    ))}
                    <button onClick={exportText} disabled={!errors.length}><Download size={14} /> تصدير</button>
                </div>
                {visible.length === 0 && <p className="hifz-meta">مفيش أخطاء مسجلة هنا — سجّل أول موضع تعثر من النموذج فوق.</p>}
                {visible.map((e) => (
                    <div key={e.id} className="hifz-unit">
                        <span><b>{surahNameOf(e.surah)} · الآية {fmt(e.ayah)}</b>
                            {e.word ? ` — «${e.word}»` : ''}{e.note ? ` — ${e.note}` : ''}</span>
                        <span className="badge">{errorTypeLabel(e.type)}</span>
                        <span className="hifz-meta">مراجعات {fmt(e.reviews)}{e.resolved ? ' · أتقنتها ✓' : ''}</span>
                        <span className="hifz-grades">
                            {!e.resolved && <button onClick={() => patch(e.id, { reviews: e.reviews + 1, lastReviewKey: dayKey() })}>راجعتها</button>}
                            <button onClick={() => patch(e.id, { resolved: !e.resolved })}>
                                <Check size={13} /> {e.resolved ? 'افتحها تاني' : 'أتقنتها'}
                            </button>
                            <button aria-label="حذف" onClick={() => update(errors.filter((x) => x.id !== e.id))}><Trash2 size={14} /></button>
                        </span>
                    </div>
                ))}
            </div>
            <div className="fh-card">
                <h3>مراجعة مركزة اليوم</h3>
                {queue.length === 0
                    ? <p className="hifz-meta">لا أخطاء مفتوحة — أحسنت، واصل التسميع.</p>
                    : queue.map((e) => (
                        <p key={e.id} className="hifz-meta" style={{ margin: '8px 0' }}>
                            <b style={{ color: 'var(--text)' }}>{surahNameOf(e.surah)} · {fmt(e.ayah)}</b>
                            {' '}— {errorTypeLabel(e.type)}{e.word ? ` — «${e.word}»` : ''}
                        </p>
                    ))}
                <p className="hifz-meta">الأقل مراجعة والأقدم يظهر أولًا. أتقنت {fmt(stats.resolved)} من {fmt(stats.total)}.</p>
            </div>
        </div>
    );
}

export function AdvancedQuizPanel({ quran, units, onResult }) {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const [type, setType] = useState('complete');
    const [quiz, setQuiz] = useState(null);
    const audioRef = useRef(null);

    const pool = useMemo(() => {
        const all = flattenAyahs(quran);
        if (units?.length) {
            const inUnits = all.filter((a) => units.some(
                (u) => u.surah === a.surah && a.ayah >= u.fromAyah && a.ayah <= u.toAyah,
            ));
            if (inUnits.length >= 8) return inUnits;
        }
        return all.filter((a) => [1, 78, 112, 113, 114].includes(a.surah));
    }, [quran, units]);

    const playAyah = async ({ surah, ayah }) => {
        const cfg = normalizeAudioSettings(settings || {});
        const reciter = ayahReciterById(cfg.reciterId);
        try {
            const resolved = await bridge.audio.ayahResolve({
                key: ayahLocalKey(reciter, cfg.bitrate), surah, ayah,
            });
            const url = resolved?.url || ayahAudioUrl(reciter, cfg.bitrate, surah, ayah);
            if (!audioRef.current) audioRef.current = new Audio();
            audioRef.current.src = url;
            await audioRef.current.play();
        } catch { toast('الصوت غير متاح — نزّل تلاوة الآيات من المصحف أو اتصل بالإنترنت'); }
    };

    const start = (t = type) => {
        const questions = buildAdvancedQuiz(pool, t, { seed: Date.now() % 100000, count: 5 });
        if (!questions.length) { toast('محتاج مقاطع حفظ أكثر عشان الاختبار يتبني'); return; }
        setQuiz({ type: t, questions, index: 0, answers: [], started: Date.now() });
        if (t === 'audio-only') playAyah(questions[0].audioRef);
    };
    const answer = (option) => {
        const q = quiz.questions[quiz.index];
        const answers = [...quiz.answers, { correct: option.key === q.answerKey, promptRef: q.promptRef }];
        if (quiz.index + 1 >= quiz.questions.length) {
            const seconds = Math.round((Date.now() - quiz.started) / 1000);
            const report = advancedReport(answers, seconds);
            const score = quizScore(answers, seconds);
            setQuiz({ ...quiz, answers, result: { ...report, points: score.points } });
            onResult?.(score.points);
        } else {
            const next = quiz.questions[quiz.index + 1];
            setQuiz({ ...quiz, answers, index: quiz.index + 1 });
            if (quiz.type === 'audio-only') playAyah(next.audioRef);
        }
    };

    return (
        <div className="fh-card hifz-quiz">
            <h3><Trophy size={17} /> اختبارات الحفظ المتقدمة</h3>
            <div className="hifz-filters">
                {ADVANCED_TESTS.map((t) => (
                    <button key={t.id} className={type === t.id ? 'active' : ''}
                        onClick={() => { setType(t.id); setQuiz(null); }}>{t.label}</button>
                ))}
            </div>
            {!quiz && (
                <>
                    <p className="hifz-meta">
                        {units?.length ? 'الأسئلة من مقاطع حفظك.' : 'الأسئلة من سور قصيرة لحد ما تضيف مقاطع حفظك.'}
                        {type === 'audio-only' ? ' الصوت من تلاوة الآيات المحملة على جهازك، أو بث مباشر لو متصل.' : ' كل الاختبارات تعمل دون اتصال.'}
                    </p>
                    <button className="btn primary" onClick={() => start()}><Play size={15} /> ابدأ الاختبار</button>
                </>
            )}
            {quiz && !quiz.result && quiz.questions[quiz.index] && (
                <>
                    <p className="hifz-meta">
                        {quiz.type === 'audio-only' ? 'اختبار سمعي' : quiz.questions[quiz.index].promptRef}
                        {' '}· سؤال {fmt(quiz.index + 1)} من {fmt(quiz.questions.length)}
                    </p>
                    {quiz.questions[quiz.index].prompt
                        ? <p className="hifz-prompt">{quiz.questions[quiz.index].prompt}</p>
                        : <button className="btn" onClick={() => playAyah(quiz.questions[quiz.index].audioRef)}>
                            <Volume2 size={16} /> اسمع الآية تاني
                        </button>}
                    <p><b>{quiz.questions[quiz.index].ask}</b></p>
                    {quiz.questions[quiz.index].options.map((o) => (
                        <button key={o.key} className="hifz-option" onClick={() => answer(o)}>{o.text}</button>
                    ))}
                </>
            )}
            {quiz?.result && (
                <div className="hifz-result">
                    <Trophy size={44} color="var(--gold)" />
                    <h3>أحسنت! +{fmt(quiz.result.points)} نقطة · {fmt(quiz.result.percent)}٪</h3>
                    <p>صح {fmt(quiz.result.correct)} · غلط {fmt(quiz.result.wrong)} · {fmt(quiz.result.seconds)} ثانية</p>
                    {quiz.result.wrongRefs.length > 0 && (
                        <p className="hifz-meta">مواضع تراجعها: {quiz.result.wrongRefs.join(' · ')}</p>
                    )}
                    <button className="btn" onClick={() => start(quiz.type)}><RotateCcw size={15} /> اختبار جديد</button>
                </div>
            )}
        </div>
    );
}
