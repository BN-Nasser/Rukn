/* الحفظ والتسميع — dashboard + flexible plan + hide/reveal session
 * with recording + quiz. Recordings: device-only by default, user's
 * own Drive if he chooses in plan settings, NEVER Supabase/sync. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    BookOpenCheck, Flame, Play, Mic, Square, Plus, Minus, Trophy,
    RotateCcw, Share2, Settings2, Eye, EyeOff, Timer, Target, Check,
} from 'lucide-react';
import PremiumHeader from '../components/PremiumHeader';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { navigate } from '../lib/router';
import {
    PLAN_PRESETS, STRENGTH_LABELS, loadHifz, saveHifz, normalizePlan,
    planEstimate, createUnit, gradeUnit, hifzStats, todaysSession,
    streakOf, seededShuffle, quizScore, clampReveal, dayKey,
} from '../lib/hifz';
import { TAJWEED_RULES } from '../lib/tajweed';
import { dailyDivision, memorizedSurahUnits } from '../lib/remaining-features';
import { MutashabihatPanel, ErrorNotebookPanel, AdvancedQuizPanel } from '../components/HifzExtras';
import '../styles/features-hub.css';
import '../styles/hifz.css';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
function versesOf(surah) {
    const holder = Array.isArray(surah?.Array_Verses) ? surah.Array_Verses[0] : surah?.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

export default function HifzPage() {
    const { toast } = useToasts();
    const [state, setState] = useState(loadHifz);
    const [quran, setQuran] = useState([]);
    const [tab, setTab] = useState('dash');
    const [filter, setFilter] = useState('all');
    const [surahNo, setSurahNo] = useState(78);
    const [reveal, setReveal] = useState(0);
    const [recording, setRecording] = useState(false);
    const [recUrl, setRecUrl] = useState('');
    const [quiz, setQuiz] = useState(null);
    const [memorizedPick, setMemorizedPick] = useState([]);
    const recorderRef = useRef(null);
    const chunksRef = useRef([]);
    const quizStartRef = useRef(0);

    useEffect(() => { bridge.data('quran').then((q) => setQuran(Array.isArray(q) ? q : [])).catch(() => setQuran([])); }, []);
    const update = (next) => { setState(next); saveHifz(next); };
    const stats = useMemo(() => hifzStats(state.units), [state.units]);
    const session = useMemo(() => todaysSession(state), [state]);
    const estimate = useMemo(() => planEstimate(state.plan, stats.ayahs / 15), [state.plan, stats.ayahs]);
    const streak = streakOf(state.log);
    const division = useMemo(() => dailyDivision(state), [state]);
    const surah = quran.find((s) => s.Number === surahNo);
    const verses = useMemo(() => versesOf(surah), [surah]);

    const setPlan = (patch) => update({ ...state, plan: normalizePlan({ ...state.plan, ...patch }) });
    const applyPreset = (preset) => setPlan({ ...preset, preset: preset.id });

    const addUnit = () => {
        if (!verses.length) return;
        const unit = createUnit({ surah: surahNo, fromAyah: 1, toAyah: Math.min(10, verses.length), page: state.plan.startPage });
        if (state.units.some((u) => u.id === unit.id)) { toast('المقطع ده موجود في خطتك'); return; }
        update({ ...state, units: [...state.units, unit] });
        toast('اتضاف مقطع الحفظ');
    };
    const grade = (unit, g) => {
        const today = dayKey();
        update({
            ...state,
            units: state.units.map((u) => (u.id === unit.id ? gradeUnit(u, g, today) : u)),
            log: { ...state.log, [today]: true },
        });
        toast('اتسجلت المراجعة، أحسنت');
    };

    const toggleRecord = async () => {
        if (state.plan.recordingStorage === 'off') { toast('التسجيل مقفول من إعدادات الخطة'); return; }
        if (recording) { recorderRef.current?.stop(); return; }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const rec = new MediaRecorder(stream);
            chunksRef.current = [];
            rec.ondataavailable = (e) => chunksRef.current.push(e.data);
            rec.onstop = () => {
                stream.getTracks().forEach((t) => t.stop());
                const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
                setRecUrl(URL.createObjectURL(blob));
                setRecording(false);
                const meta = { id: Date.now(), surah: surahNo, at: new Date().toISOString(),
                    storage: state.plan.recordingStorage, bytes: blob.size };
                update({ ...state, recordings: [meta, ...state.recordings].slice(0, 50) });
                toast(state.plan.recordingStorage === 'drive'
                    ? 'اتسجل — هيترفع على Drive بتاعك من إعدادات المزامنة'
                    : 'اتسجل على جهازك بس، مش بيروح أي سيرفر');
            };
            recorderRef.current = rec;
            rec.start();
            setRecording(true);
        } catch { toast('مش قادر أوصل للميكروفون'); }
    };

    const startQuiz = () => {
        const pool = state.units.length
            ? state.units.map((u) => ({ surah: u.surah, ayah: u.fromAyah }))
            : [{ surah: 78, ayah: 1 }, { surah: 112, ayah: 1 }, { surah: 1, ayah: 2 }];
        const questions = seededShuffle(pool, Date.now() % 100000).slice(0, 5).map((q) => {
            const s = quran.find((x) => x.Number === q.surah);
            const vs = versesOf(s);
            const idx = vs.findIndex((v) => v.id === q.ayah);
            const answer = vs[idx + 1] || vs[idx];
            const distractors = seededShuffle(vs.filter((v) => v.id !== answer?.id), q.surah * 7 + q.ayah).slice(0, 3);
            return { prompt: vs[idx]?.ar || '', surahName: s?.Name || '', answerId: answer?.id,
                options: seededShuffle([answer, ...distractors].filter(Boolean), q.ayah * 13) };
        }).filter((q) => q.prompt && q.options.length > 1);
        quizStartRef.current = Date.now();
        setQuiz({ questions, index: 0, answers: [] });
        setTab('quiz');
    };
    const answerQuiz = (option) => {
        const q = quiz.questions[quiz.index];
        const answers = [...quiz.answers, { correct: option.id === q.answerId, question: quiz.index }];
        if (quiz.index + 1 >= quiz.questions.length) {
            const result = quizScore(answers, Math.round((Date.now() - quizStartRef.current) / 1000));
            update({ ...state, quizBest: Math.max(state.quizBest, result.points),
                log: { ...state.log, [dayKey()]: true } });
            setQuiz({ ...quiz, answers, result });
        } else setQuiz({ ...quiz, answers, index: quiz.index + 1 });
    };

    const visibleUnits = state.units.filter((u) =>
        filter === 'all' ? true : filter === 'due' ? u.dueKey <= dayKey() : u.strength === 'weak');

    return (
        <div className="fh-page hifz-page">
            <PremiumHeader title="الحفظ والتسميع" subtitle="خطة مرنة تعدلها براحتك، مراجعة ذكية، وتسميع بإخفاء الآيات" />
            <div className="fh-tabs">
                {[['dash', 'تقدمي'], ['plan', 'خطتي'], ['session', 'التسميع'], ['quiz', 'الاختبار'],
                  ['mutashabihat', 'المتشابهات'], ['errors', 'دفتر الأخطاء']].map(([id, label]) => (
                    <button key={id} className={`fh-tab${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>{label}</button>
                ))}
            </div>

            {tab === 'dash' && (
                <div className="fh-grid">
                    <div className="fh-card hifz-hero">
                        <div className="hifz-ring" style={{ '--p': stats.percent }}>
                            <b>{fmt(stats.percent)}٪</b><span>تم حفظه</span>
                        </div>
                        <ul className="hifz-strengths">
                            {Object.entries(stats.counts).map(([k, v]) => (
                                <li key={k}><i className={`dot ${k}`} />{STRENGTH_LABELS[k]}<b>{fmt(v)}</b></li>
                            ))}
                        </ul>
                        <p className="hifz-meta">آيات {fmt(stats.ayahs)} · سور {fmt(stats.surahs)} · أفضل اختبار {fmt(state.quizBest)} نقطة</p>
                    </div>
                    <div className="fh-card fh-span2">
                        <h3><Flame size={17} /> مراجعة اليوم {streak ? `· سلسلة ${fmt(streak)} يوم` : ''}</h3>
                        <p>{session.isRest ? 'يوم راحة — مراجعة خفيفة بس' :
                            `${fmt(session.totalPages)} صفحة تقريبًا · حوالي ${fmt(session.estMinutes)} دقيقة`}</p>
                        <div className="hifz-session-grid">
                            <div><span>الدرس الجديد</span><b>{fmt(session.newPages)} صفحة</b></div>
                            <div><span>مراجعة قريبة</span><b>{fmt(session.recentPages)} صفحة · {fmt(session.recent.length)} مقطع</b></div>
                            <div><span>مراجعة بعيدة</span><b>{fmt(session.oldPages)} صفحة · {fmt(session.old.length)} مقطع</b></div>
                        </div>
                        <button className="btn primary" onClick={() => setTab('session')}><Play size={16} /> ابدأ المراجعة</button>
                        <button className="btn" onClick={startQuiz}><Trophy size={16} /> اختبار سريع</button>
                    </div>
                    <div className="fh-card" style={{ gridColumn: '1 / -1' }}>
                        <h3>تقسيمة اليوم — سبق وسبقي ومنزل</h3>
                        <div className="hifz-session-grid">
                            <div><span>السبق — الدرس الجديد</span>
                                <b>{division.isRest ? 'يوم راحة' : `${fmt(division.sabq.pages)} صفحة من ص ${fmt(division.sabq.startPage)}`}</b></div>
                            <div><span>السبقي — مراجعة آخر أسبوع</span>
                                <b>{fmt(division.sabqi.pages)} صفحة · {fmt(division.sabqi.units.length)} مقطع</b>
                                <small>{division.sabqi.units.map((u) => `${quran.find((x) => x.Number === u.surah)?.Name || fmt(u.surah)} ${fmt(u.fromAyah)}–${fmt(u.toAyah)}`).join(' · ') || 'لسه مفيش مقاطع جديدة الأسبوع ده'}</small></div>
                            <div><span>المنزل — مراجعة القديم بالتناوب</span>
                                <b>{fmt(division.manzil.pages)} صفحة · {fmt(division.manzil.units.length)} مقطع</b>
                                <small>{division.manzil.units.map((u) => `${quran.find((x) => x.Number === u.surah)?.Name || fmt(u.surah)} ${fmt(u.fromAyah)}–${fmt(u.toAyah)}`).join(' · ')
                                    || 'ضيف اللي حافظه قبل كده من تبويب خطتي'}
                                    {division.manzil.cycleDays ? ` · دورة كاملة كل ${fmt(division.manzil.cycleDays)} يوم` : ''}</small></div>
                        </div>
                    </div>
                    <div className="fh-card" style={{ gridColumn: '1 / -1' }}>
                        <h3>سوري ومقاطعي</h3>
                        <div className="hifz-filters">
                            {[['all', 'الكل'], ['due', 'المستحق'], ['weak', 'الضعيف']].map(([id, label]) => (
                                <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>
                            ))}
                        </div>
                        {visibleUnits.length === 0 && <p className="hifz-meta">لسه مفيش مقاطع — اختار سورة من التسميع وضيف أول مقطع.</p>}
                        {visibleUnits.map((u) => (
                            <div key={u.id} className="hifz-unit">
                                <span>سورة {quran.find((s) => s.Number === u.surah)?.Name || fmt(u.surah)} · آيات {fmt(u.fromAyah)}–{fmt(u.toAyah)}</span>
                                <span className={`badge ${u.strength}`}>{STRENGTH_LABELS[u.strength]}</span>
                                <span>{u.dueKey <= dayKey() ? 'مستحق اليوم' : `المراجعة ${u.dueKey}`}</span>
                                <span className="hifz-grades">
                                    {[['again', 'نسيت'], ['hard', 'صعب'], ['good', 'كويس'], ['easy', 'سهل']].map(([g, label]) => (
                                        <button key={g} onClick={() => grade(u, g)}>{label}</button>
                                    ))}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {tab === 'plan' && (
                <div className="fh-grid">
                    <div className="fh-card fh-span2">
                        <h3><Settings2 size={17} /> خطة الحفظ — عدّل أي حاجة</h3>
                        <div className="hifz-presets">
                            {PLAN_PRESETS.map((p) => (
                                <button key={p.id} className={state.plan.preset === p.id ? 'active' : ''} onClick={() => applyPreset(p)}>
                                    {p.label}<small>{fmt(p.newPages)} صفحة/يوم</small>
                                </button>
                            ))}
                        </div>
                        <div className="hifz-form">
                            {[['startPage', 'صفحة البداية', 1, 604, 1], ['newPages', 'جديد يوميًا (صفحة)', 0.1, 10, 0.25],
                              ['recentPages', 'مراجعة قريبة (صفحة)', 0, 20, 0.5], ['oldPages', 'مراجعة بعيدة (صفحة)', 0, 40, 0.5],
                              ['daysPerWeek', 'أيام الحفظ أسبوعيًا', 1, 7, 1], ['repeatCount', 'تكرار المقطع', 1, 99, 1]].map(([key, label, lo, hi, step]) => (
                                <label key={key}>{label}
                                    <input type="number" min={lo} max={hi} step={step} value={state.plan[key]}
                                        onChange={(e) => setPlan({ [key]: Number(e.target.value) })} />
                                </label>
                            ))}
                            <label>يوم الراحة
                                <select value={state.plan.restWeekday} onChange={(e) => setPlan({ restWeekday: Number(e.target.value) })}>
                                    {['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map((d, i) => <option key={d} value={i}>{d}</option>)}
                                </select>
                            </label>
                            <label>تاريخ هدف (اختياري)
                                <input type="date" value={state.plan.targetDate} onChange={(e) => setPlan({ targetDate: e.target.value })} />
                            </label>
                            <label>حفظ تسجيلات التسميع
                                <select value={state.plan.recordingStorage} onChange={(e) => setPlan({ recordingStorage: e.target.value })}>
                                    <option value="local">على جهازي بس</option>
                                    <option value="drive">على Google Drive بتاعي</option>
                                    <option value="off">بدون تسجيل</option>
                                </select>
                            </label>
                        </div>
                        <p className="hifz-meta">التسجيلات عمرها ما بتروح Supabase ولا المزامنة الخفيفة.</p>
                    </div>
                    <div className="fh-card">
                        <h3><Target size={17} /> التقدير</h3>
                        <p>باقي {fmt(estimate.remainingPages)} صفحة · {fmt(estimate.studyDays)} يوم حفظ</p>
                        <p>الإتمام المتوقع: <b>{estimate.finishKey}</b></p>
                        <h3 style={{ marginTop: 16 }}>حافظ قبل كده؟</h3>
                        <p className="hifz-meta">علّم على السور اللي حافظها أصلًا وهنضيفها لمنزل المراجعة.</p>
                        <div style={{ maxHeight: 180, overflowY: 'auto', display: 'grid', gap: 4, margin: '8px 0' }}>
                            {quran.map((s) => (
                                <label key={s.Number} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}>
                                    <input type="checkbox" checked={memorizedPick.includes(s.Number)}
                                        disabled={state.units.some((u) => u.surah === s.Number && u.fromAyah === 1)}
                                        onChange={(e) => setMemorizedPick(e.target.checked
                                            ? [...memorizedPick, s.Number]
                                            : memorizedPick.filter((n) => n !== s.Number))} />
                                    سورة {s.Name}
                                </label>
                            ))}
                        </div>
                        <button className="btn primary" disabled={!memorizedPick.length} onClick={() => {
                            const fresh = memorizedSurahUnits(memorizedPick, quran)
                                .filter((u) => !state.units.some((x) => x.id === u.id));
                            update({ ...state, units: [...state.units, ...fresh] });
                            setMemorizedPick([]);
                            toast(`اتضافت ${fmt(fresh.length)} سورة لمنزل المراجعة`);
                        }}>ضيف المحفوظ لمنزلي</button>
                        <button className="btn" onClick={() => navigate('/khatmah')}>خطة الختمة</button>
                        <button className="btn" onClick={() => navigate('/radio')}>إذاعة القرآن</button>
                    </div>
                </div>
            )}

            {tab === 'session' && (
                <div className="fh-card hifz-session">
                    <div className="hifz-session-head">
                        <select value={surahNo} onChange={(e) => { setSurahNo(Number(e.target.value)); setReveal(0); }}>
                            {quran.map((s) => <option key={s.Number} value={s.Number}>سورة {s.Name}</option>)}
                        </select>
                        <button className="btn" onClick={addUnit}><Plus size={15} /> ضيف أول ١٠ آيات لخطتي</button>
                        <span className="hifz-meta">ألوان التجويد: {TAJWEED_RULES.map((r) => (
                            <i key={r.id} className="taj-dot" style={{ background: r.color }} title={`${r.label} — ${r.hint}`} />))}</span>
                    </div>
                    <div className="hifz-ayahs" dir="rtl">
                        {verses.slice(0, 30).map((v, i) => (
                            <p key={v.id} className={i < reveal ? 'shown' : 'hidden-ayah'}>
                                {i < reveal ? <>{v.ar} <span className="ayah-no">۝{fmt(v.id)}</span></>
                                    : <><span className="dash-line" /><span className="ayah-no">{fmt(v.id)}</span></>}
                            </p>
                        ))}
                        {!verses.length && <p>جاري تحميل السورة…</p>}
                    </div>
                    <div className="hifz-controls">
                        <button onClick={() => setReveal((r) => clampReveal(r - 1, verses.length))}><Minus /></button>
                        <button onClick={() => setReveal((r) => clampReveal(r + 1, verses.length))}><Plus /></button>
                        <button onClick={() => setReveal((r) => clampReveal(r + 1, verses.length))}><Eye /> كشف تدريجي</button>
                        <button onClick={() => setReveal(verses.length)}><Eye /> كشف الكل مرة واحدة</button>
                        <button onClick={() => setReveal(0)}><EyeOff /> إخفاء الكل</button>
                        <button className={recording ? 'recording' : ''} onClick={toggleRecord}>
                            {recording ? <Square /> : <Mic />} {recording ? 'إيقاف' : 'سجّل تسميعك'}
                        </button>
                        <button onClick={() => navigate('/quran')}><BookOpenCheck /> افتح المصحف</button>
                    </div>
                    {recUrl && <audio controls src={recUrl} style={{ width: '100%' }} />}
                    {state.recordings.length > 0 && (
                        <p className="hifz-meta">تسجيلاتك: {fmt(state.recordings.length)} · آخرها سورة {fmt(state.recordings[0].surah)} ({state.recordings[0].storage === 'drive' ? 'Drive' : 'على الجهاز'})</p>
                    )}
                </div>
            )}

            {tab === 'quiz' && (<>
                <AdvancedQuizPanel quran={quran} units={state.units}
                    onResult={(points) => update({ ...state, quizBest: Math.max(state.quizBest, points),
                        log: { ...state.log, [dayKey()]: true } })} />
                <div className="fh-card hifz-quiz" style={{ marginTop: 14 }}>
                    {!quiz && <><h3><Trophy size={17} /> اختبار الحفظ</h3>
                        <p>أكمل الآية التالية من مقاطعك.</p>
                        <button className="btn primary" onClick={startQuiz}>ابدأ</button></>}
                    {quiz && !quiz.result && quiz.questions[quiz.index] && (
                        <>
                            <p className="hifz-meta">سورة {quiz.questions[quiz.index].surahName} · سؤال {fmt(quiz.index + 1)} من {fmt(quiz.questions.length)}</p>
                            <p className="hifz-prompt">{quiz.questions[quiz.index].prompt}</p>
                            <p>الآية اللي بعدها؟</p>
                            {quiz.questions[quiz.index].options.map((o) => (
                                <button key={o.id} className="hifz-option" onClick={() => answerQuiz(o)}>{o.ar}</button>
                            ))}
                        </>
                    )}
                    {quiz?.result && (
                        <div className="hifz-result">
                            <Trophy size={44} color="var(--gold)" />
                            <h3>أحسنت! +{fmt(quiz.result.points)} نقطة</h3>
                            <p>صح {fmt(quiz.result.correct)} · غلط {fmt(quiz.result.wrong)} · <Timer size={14} /> {fmt(quiz.result.seconds)} ثانية · {fmt(quiz.result.percent)}٪</p>
                            <button className="btn" onClick={startQuiz}><RotateCcw size={15} /> إعادة الغلط</button>
                            <button className="btn" onClick={() => navigator.clipboard?.writeText(`نتيجتي في اختبار الحفظ برُكن: ${quiz.result.points} نقطة`)}>
                                <Share2 size={15} /> مشاركة</button>
                            <button className="btn primary" onClick={() => setTab('dash')}><Check size={15} /> تقدمي</button>
                        </div>
                    )}
                </div>
            </>)}
            {tab === 'mutashabihat' && <MutashabihatPanel quran={quran} />}
            {tab === 'errors' && <ErrorNotebookPanel quran={quran} />}
        </div>
    );
}
