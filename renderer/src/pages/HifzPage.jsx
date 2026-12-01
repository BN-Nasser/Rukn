import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    BrainCircuit, Eye, EyeOff, Repeat, Mic2, Play, Pause, Square,
    Check, X, CheckCircle2, BookOpenCheck, ChevronRight, ChevronLeft,
    Volume2, ListChecks, GraduationCap, Search, Star,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { useAudio } from '../lib/audio.jsx';
import { navigate, useRoute } from '../lib/router';
import EmptyState from '../components/EmptyState';
import { pageOfVerse } from '../lib/mushaf-pages';
import {
    EVERYAYAH_RECITERS, ayahAudioUrl, resolveAyahReciterId,
} from '../lib/mushaf-fill';
import {
    loadState, saveState, emptyState, createPlan, todaysLesson, markNewLearned,
    applyGrade, buildRepeatQueue, hiddenAyahIndexes, buildQuiz, logError,
    weakSpots, recordSession, heatmap, accuracy, addRecording,
    hideRecording, unhideRecording, findSimilarGroups, differingWords,
    GRADES, HIDE_MODES, arabicNum, refKey, todayStr, refsBetween,
} from '../lib/hifz';
import {
    recordingSupported, preferredMime, saveRecordingBlob, recordingUrl,
} from '../lib/hifz-recordings';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

const TABS = [
    { id: 'today', label: 'درس اليوم', icon: BookOpenCheck },
    { id: 'hide', label: 'وضع الحفظ', icon: EyeOff },
    { id: 'repeat', label: 'التكرار', icon: Repeat },
    { id: 'quiz', label: 'اختبار الحفظ', icon: ListChecks },
    { id: 'similar', label: 'المتشابهات', icon: GraduationCap },
    { id: 'errors', label: 'سجل الأخطاء', icon: Search },
    { id: 'record', label: 'تسجيلي', icon: Mic2 },
];

function SurahSelect({ value, onChange, quran }) {
    return (
        <select className="input" value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ maxWidth: 260 }}>
            {(quran || []).map((s) => (
                <option key={s.Number} value={s.Number}>{s.Number}. {s.Name} ({s.Number_Verses} آية)</option>
            ))}
        </select>
    );
}

function AyahRef({ surah, ayah, quran }) {
    const s = (quran || []).find((x) => x.Number === Number(surah));
    return <span>{s ? s.Name : `سورة ${surah}`} — آية {arabicNum(ayah)}</span>;
}

/* ============================== درس اليوم ============================== */
function TodayTab({ hifz, setHifz, quran, verseCounts, verseText }) {
    const { toast } = useToasts();
    const [newPerDay, setNewPerDay] = useState(5);
    const [startSurah, setStartSurah] = useState(1);
    const lesson = useMemo(() => todaysLesson(hifz, verseCounts), [hifz, verseCounts]);
    const acc = useMemo(() => accuracy(hifz), [hifz]);
    const items = hifz.items || {};
    const mastered = Object.values(items).filter((i) => i.status === 'mastered').length;

    const update = (fn) => setHifz((prev) => { const next = fn(prev); saveState(next); return next; });

    if (!hifz.plan) {
        return (
            <div className="card fade-in" style={{ padding: 22 }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 6 }}>ابدأ خطة الحفظ</h2>
                <p className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
                    درس جديد كل يوم + مراجعة القريب (سَبَق) ثم الأقدم (سَبْقِي) ثم القديم (دَوْر) — وتُجدول كل آية حسب قوة حفظك لها.
                </p>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>آيات جديدة كل يوم
                        <input className="input" type="number" min="1" max="50" value={newPerDay} onChange={(e) => setNewPerDay(Number(e.target.value) || 5)} style={{ width: 90, marginTop: 4 }} />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>ابدأ من سورة
                        <div style={{ marginTop: 4 }}><SurahSelect value={startSurah} onChange={setStartSurah} quran={quran} /></div>
                    </label>
                    <button className="btn btn-gold" onClick={() => {
                        update((s) => ({ ...s, plan: createPlan({ newPerDay, startSurah, startAyah: 1 }) }));
                        toast('بدأت خطة الحفظ — بالتوفيق', 'ok');
                    }}><BrainCircuit size={15} /> ابدأ الحفظ</button>
                </div>
            </div>
        );
    }

    const grade = (key, g) => update((s) => applyGrade(s, key, g));

    const renderDue = (keys, title, sub) => (
        <div className="card fade-in" style={{ padding: 18, marginBottom: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>{title} <span className="chip" style={{ fontSize: 11 }}>{fmt(keys.length)}</span></div>
            <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 10 }}>{sub}</div>
            {keys.length === 0 ? (
                <div className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>لا شيء هنا اليوم — أحسنت!</div>
            ) : keys.slice(0, 30).map((k) => {
                const it = items[k];
                return (
                    <div key={k} className="row-between" style={{ gap: 8, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                        <div style={{ minWidth: 200 }}>
                            <div style={{ fontWeight: 800, fontSize: 14 }}><AyahRef surah={it.surah} ayah={it.ayah} quran={quran} /></div>
                            <div className="ayah-font" style={{ fontSize: 17, lineHeight: 2 }}>{verseText(it.surah, it.ayah)}</div>
                            <div className="text-muted" style={{ fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 2 }}>
                                قوة الحفظ:
                                {Array.from({ length: 5 }, (_, i) => (
                                    <Star key={i} size={12} color="var(--gold)" fill={i < it.strength ? 'var(--gold)' : 'none'} />
                                ))}
                                <span style={{ marginInlineStart: 4 }}>· كررتها {fmt(it.reps)} مرة</span>
                            </div>
                        </div>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            {GRADES.map((g) => (
                                <button key={g.value} className="btn btn-ghost btn-sm" onClick={() => grade(k, g.value)}>{g.label}</button>
                            ))}
                        </div>
                    </div>
                );
            })}
            {keys.length > 30 ? <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>…و {fmt(keys.length - 30)} آية أخرى مستحقة</div> : null}
        </div>
    );

    return (
        <div>
            <div className="grid grid-3 mb-16">
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--gold)' }}>{fmt(Object.keys(items).length)}</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>آية في الحفظ</div>
                </div>
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--gold)' }}>{fmt(mastered)}</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>آية متقنة</div>
                </div>
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--gold)' }}>{fmt(acc.percent)}٪</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>دقة الاختبارات ({fmt(acc.sessions)} اختبار)</div>
                </div>
            </div>

            <div className="card fade-in" style={{ padding: 18, marginBottom: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>الدرس الجديد اليوم <span className="chip" style={{ fontSize: 11 }}>{fmt(lesson.newRefs.length)} آية</span></div>
                {lesson.newRefs.length === 0 ? (
                    <div className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginTop: 8 }}>لا درس جديد — راجع ما عليك أولاً.</div>
                ) : (
                    <>
                        <div className="mushaf-text" style={{ fontSize: 22, marginTop: 10 }}>
                            {lesson.newRefs.map((r) => (
                                <span key={refKey(r.surah, r.ayah)}>
                                    <span className="mushaf-ayah">{verseText(r.surah, r.ayah)}</span>
                                    <span className="mushaf-aya-end-wrap"><span className="mushaf-aya-end">۝</span><span className="mushaf-aya-num">{arabicNum(r.ayah)}</span></span>{' '}
                                </span>
                            ))}
                        </div>
                        <div className="row mt-16" style={{ gap: 8 }}>
                            <button className="btn btn-gold btn-sm" onClick={() => {
                                update((s) => markNewLearned(s, lesson.newRefs, verseCounts));
                                toast('أُضيف الدرس إلى المراجعة — يُراجع غداً', 'ok');
                            }}><Check size={14} /> حفظتها — أضفها للمراجعة</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/quran/' + lesson.newRefs[0].surah)}>اقرأها في المصحف</button>
                        </div>
                    </>
                )}
            </div>

            {renderDue(lesson.sabaq, 'السَّبَق — مراجعة القريب', 'ما حفظته في الأيام السبعة الأخيرة — يُراجع كل يوم حتى يثبت.')}
            {renderDue(lesson.sabqi, 'السَّبْقِي — مراجعة الأقدم', 'ما حفظته قبل أكثر من أسبوع — يُراجع على فترات أطول.')}
            {renderDue(lesson.daur, 'الدَّوْر — مراجعة القديم', 'الآيات المتقنة والقديمة — دورة المراجعة الكبرى حتى لا تُنسى.')}
        </div>
    );
}

/* ============================== وضع الحفظ ============================== */
function HideTab({ quran, verseCounts, goRepeat }) {
    const [surahNo, setSurahNo] = useState(1);
    const [page, setPage] = useState(0);
    const [mode, setMode] = useState('all');
    const [hidden, setHidden] = useState(true);
    const [revealed, setRevealed] = useState(new Set());

    const surah = (quran || []).find((s) => s.Number === surahNo);
    const verses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const pages = useMemo(() => {
        const byPage = new Map();
        for (const v of verses) {
            const p = pageOfVerse(surahNo, v.id);
            if (!byPage.has(p)) byPage.set(p, []);
            byPage.get(p).push(v);
        }
        return [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([pg, chunk]) => ({ page: pg, chunk }));
    }, [verses, surahNo]);
    const current = pages[Math.min(page, Math.max(0, pages.length - 1))] || null;
    const chunk = current ? current.chunk : [];
    const hiddenIdx = useMemo(() => new Set(hiddenAyahIndexes(mode, chunk.length)), [mode, chunk.length]);

    useEffect(() => { setPage(0); setRevealed(new Set()); setHidden(true); }, [surahNo]);

    const revealNext = () => {
        for (let i = 0; i < chunk.length; i++) {
            if (hiddenIdx.has(i) && !revealed.has(i)) {
                setRevealed((prev) => new Set([...prev, i]));
                return;
            }
        }
    };
    const isHidden = (i) => hidden && hiddenIdx.has(i) && !revealed.has(i);
    const firstWordHidden = (text) => {
        const words = String(text).split(/\s+/);
        if (words.length < 2) return text;
        return `… ${words.slice(1).join(' ')}`;
    };

    return (
        <div>
            <div className="card fade-in" style={{ padding: 16, marginBottom: 14 }}>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>السورة
                        <div style={{ marginTop: 4 }}><SurahSelect value={surahNo} onChange={setSurahNo} quran={quran} /></div>
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>الصفحة
                        <select className="input" value={Math.min(page, Math.max(0, pages.length - 1))} onChange={(e) => { setPage(Number(e.target.value)); setRevealed(new Set()); }} style={{ marginTop: 4, minWidth: 130 }}>
                            {pages.map((p, i) => <option key={p.page} value={i}>صفحة {fmt(p.page)}</option>)}
                        </select>
                    </label>
                    <span className="seg" role="group" aria-label="وضع الإخفاء">
                        {HIDE_MODES.map((m) => (
                            <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => { setMode(m.id); setRevealed(new Set()); }}>{m.label}</button>
                        ))}
                    </span>
                </div>
                <div className="row mt-16" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-gold" onClick={() => setHidden((v) => !v)}>
                        {hidden ? <Eye size={15} /> : <EyeOff size={15} />} {hidden ? 'أظهر الآيات' : 'أخفِ الآيات'}
                    </button>
                    <button className="btn btn-ghost" onClick={revealNext} disabled={!hidden}>أظهر آية واحدة</button>
                    <button className="btn btn-ghost" onClick={() => setRevealed(new Set())}>أعد الإخفاء</button>
                    {current ? (
                        <button className="btn btn-ghost" onClick={() => goRepeat(surahNo, chunk[0].id, chunk[chunk.length - 1].id)}>
                            <Repeat size={14} /> كرّر هذه الصفحة
                        </button>
                    ) : null}
                </div>
            </div>

            {current ? (
                <div className="mushaf-card fade-in">
                    <div className="mushaf-text" style={{ fontSize: 28 }}>
                        {chunk.map((v, i) => (
                            <span key={v.id}>
                                {isHidden(i) ? (
                                    <span className="hifz-hidden-ayah" title="آية مخفية — احفظها من ذاكرتك ثم أظهرها">
                                        <span className="hifz-hidden-mark">؟</span>
                                        <span className="hifz-hidden-num">{arabicNum(v.id)}</span>
                                    </span>
                                ) : (
                                    <span className="mushaf-ayah">{mode === 'first-word' && hidden ? firstWordHidden(v.ar) : v.ar}</span>
                                )}
                                <span className="mushaf-aya-end-wrap"><span className="mushaf-aya-end">۝</span><span className="mushaf-aya-num">{arabicNum(v.id)}</span></span>{' '}
                            </span>
                        ))}
                    </div>
                    <div className="mushaf-page-num">صفحة {fmt(current.page)} من المصحف</div>
                </div>
            ) : (
                <EmptyState icon="search" title="لا توجد آيات في هذه الصفحة" />
            )}
            <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                <button className="btn btn-ghost" disabled={page <= 0} onClick={() => { setPage(page - 1); setRevealed(new Set()); }}><ChevronRight size={15} /> الصفحة السابقة</button>
                <button className="btn btn-ghost" disabled={page >= pages.length - 1} onClick={() => { setPage(page + 1); setRevealed(new Set()); }}>الصفحة التالية <ChevronLeft size={15} /></button>
            </div>
        </div>
    );
}

/* ============================== التكرار ============================== */
function RepeatTab({ quran, verseCounts, initial, onConsumed }) {
    const { toast } = useToasts();
    const { settings, setSetting } = useSettings();
    const { play, close } = useAudio();
    const [surahNo, setSurahNo] = useState(initial?.surah || 1);
    const [from, setFrom] = useState(initial?.from || 1);
    const [to, setTo] = useState(initial?.to || 1);
    const [count, setCount] = useState(3);
    const [pauseSec, setPauseSec] = useState(2);
    const [reciterId, setReciterId] = useState(() => resolveAyahReciterId(settings?.mushaf_reciter, EVERYAYAH_RECITERS));
    const [running, setRunning] = useState(false);
    const [step, setStep] = useState(-1);
    const [queue, setQueue] = useState([]);
    const timerRef = useRef(null);
    const runRef = useRef(false);

    useEffect(() => {
        if (initial) {
            setSurahNo(initial.surah); setFrom(initial.from); setTo(initial.to);
            if (onConsumed) onConsumed();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initial && initial.key]);

    useEffect(() => () => { runRef.current = false; if (timerRef.current) clearTimeout(timerRef.current); }, []);

    const surah = (quran || []).find((s) => s.Number === surahNo);
    const maxAyah = surah ? (surah.Number_Verses || 1) : 1;

    const playStep = (q, i) => {
        if (!runRef.current || i >= q.length) {
            runRef.current = false; setRunning(false); setStep(-1);
            if (i >= q.length && q.length) toast('انتهى التكرار — أحسنت', 'ok');
            return;
        }
        setStep(i);
        const item = q[i];
        const url = ayahAudioUrl(reciterId, item.surah, item.ayah);
        if (!url) { toast('هذا القارئ لا يدعم التكرار آيةً آية', 'err'); runRef.current = false; setRunning(false); return; }
        play({
            src: url,
            title: `تكرار — ${surah ? surah.Name : ''} آية ${arabicNum(item.ayah)}`,
            sub: `التكرار ${arabicNum(item.rep)} من ${arabicNum(item.of)}`,
            key: `hifz-repeat-${item.surah}-${item.ayah}-${item.rep}`,
            onEnded: () => {
                if (!runRef.current) return;
                timerRef.current = setTimeout(() => playStep(q, i + 1), Math.max(0, pauseSec) * 1000);
            },
        });
    };

    const start = () => {
        const f = Math.min(Math.max(1, Number(from) || 1), maxAyah);
        const t = Math.min(Math.max(f, Number(to) || f), maxAyah);
        const refs = refsBetween({ surah: surahNo, ayah: f }, { surah: surahNo, ayah: t }, verseCounts);
        const q = buildRepeatQueue(refs, count);
        if (!q.length) { toast('حدد مدى آيات صحيحاً', 'err'); return; }
        setQueue(q);
        runRef.current = true;
        setRunning(true);
        setSetting('mushaf_reciter', reciterId);
        playStep(q, 0);
    };

    const stop = () => {
        runRef.current = false;
        if (timerRef.current) clearTimeout(timerRef.current);
        try { close(); } catch (_) {}
        setRunning(false); setStep(-1);
    };

    const cur = step >= 0 && queue[step] ? queue[step] : null;
    return (
        <div>
            <div className="card fade-in" style={{ padding: 18 }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>تكرار الآية مع فاصل</h2>
                <p className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
                    يقرأ القارئ كل آية عدد المرات الذي تحدده، مع وقفة بين كل تكرار — أداة الحفظ الكلاسيكية.
                </p>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>السورة
                        <div style={{ marginTop: 4 }}><SurahSelect value={surahNo} onChange={(v) => { setSurahNo(v); setFrom(1); setTo(1); }} quran={quran} /></div>
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>من آية
                        <input className="input" type="number" min="1" max={maxAyah} value={from} onChange={(e) => setFrom(Number(e.target.value) || 1)} style={{ width: 80, marginTop: 4 }} />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>إلى آية
                        <input className="input" type="number" min="1" max={maxAyah} value={to} onChange={(e) => setTo(Number(e.target.value) || 1)} style={{ width: 80, marginTop: 4 }} />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>عدد التكرارات
                        <input className="input" type="number" min="1" max="20" value={count} onChange={(e) => setCount(Number(e.target.value) || 3)} style={{ width: 80, marginTop: 4 }} />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>الوقفة (ثوانٍ)
                        <input className="input" type="number" min="0" max="10" value={pauseSec} onChange={(e) => setPauseSec(Number(e.target.value) || 0)} style={{ width: 80, marginTop: 4 }} />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>القارئ
                        <select className="input" value={reciterId} onChange={(e) => setReciterId(Number(e.target.value))} style={{ marginTop: 4, minWidth: 180 }}>
                            {EVERYAYAH_RECITERS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                    </label>
                    {!running ? (
                        <button className="btn btn-gold" onClick={start}><Play size={15} /> ابدأ التكرار</button>
                    ) : (
                        <button className="btn btn-ghost" onClick={stop}><Square size={15} /> إيقاف</button>
                    )}
                </div>
                {running && cur ? (
                    <div className="mt-16">
                        <div style={{ fontWeight: 800, fontSize: 14 }}>
                            سورة {surah ? surah.Name : ''} — آية {arabicNum(cur.ayah)} · التكرار {arabicNum(cur.rep)} من {arabicNum(cur.of)}
                        </div>
                        <div className="wird-progress" style={{ marginTop: 8 }}><div style={{ width: `${Math.round(((step + 1) / queue.length) * 100)}%` }} /></div>
                        <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 6 }}>
                            الخطوة {fmt(step + 1)} من {fmt(queue.length)} — الوقفة بين التكرارات {fmt(pauseSec)} ثانية
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );
}

/* ============================== الاختبار ============================== */
function QuizTab({ hifz, setHifz, quran, allVerses, similarGroups }) {
    const { toast } = useToasts();
    const [surahNo, setSurahNo] = useState(1);
    const [count, setCount] = useState(5);
    const [questions, setQuestions] = useState(null);
    const [idx, setIdx] = useState(0);
    const [picked, setPicked] = useState(null);
    const [orderPicked, setOrderPicked] = useState([]);
    const [score, setScore] = useState(0);
    const [done, setDone] = useState(false);

    const surah = (quran || []).find((s) => s.Number === surahNo);
    const verses = useMemo(() => (surah ? versesOf(surah).map((v) => ({ id: v.id, ar: v.ar })) : []), [surah]);

    const startQuiz = () => {
        const qs = buildQuiz({ surah: surahNo, surahVerses: verses, allVerses, similarGroups, count, seed: Date.now() % 100000 });
        if (!qs.length) { toast('هذه السورة قصيرة جداً للاختبار — اختر سورة أطول', 'err'); return; }
        setQuestions(qs); setIdx(0); setPicked(null); setOrderPicked([]); setScore(0); setDone(false);
    };

    const update = (fn) => setHifz((prev) => { const next = fn(prev); saveState(next); return next; });

    const finish = (finalScore) => {
        setDone(true);
        update((s) => recordSession(s, { type: 'quiz', date: todayStr(), surah: surahNo, correct: finalScore, total: questions.length }));
    };

    const answer = (key) => {
        if (picked) return;
        const q = questions[idx];
        const ok = key === q.answerKey;
        setPicked(key);
        if (ok) setScore((s) => s + 1);
        else update((s) => logError(s, { surah: q.surah, ayah: q.ayah, kind: 'quiz' }));
    };

    // 'finish' needs the score including the just-answered question:
    // score state already includes it (set in answer()).
    const nextOrFinish = () => {
        if (idx + 1 >= questions.length) finish(score);
        else { setIdx(idx + 1); setPicked(null); setOrderPicked([]); }
    };

    if (!questions) {
        return (
            <div className="card fade-in" style={{ padding: 18 }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>اختبار الحفظ</h2>
                <p className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
                    أكمل الآية، ما قبلها وما بعدها، رتّب الآيات، آية مفقودة، وميّز بين المتشابهات — كل الأسئلة من نص المصحف نفسه.
                </p>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>السورة
                        <div style={{ marginTop: 4 }}><SurahSelect value={surahNo} onChange={setSurahNo} quran={quran} /></div>
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>عدد الأسئلة
                        <select className="input" value={count} onChange={(e) => setCount(Number(e.target.value))} style={{ marginTop: 4 }}>
                            {[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                    </label>
                    <button className="btn btn-gold" onClick={startQuiz}><ListChecks size={15} /> ابدأ الاختبار</button>
                </div>
            </div>
        );
    }

    if (done) {
        const pct = questions.length ? Math.round((score / questions.length) * 100) : 0;
        return (
            <div className="card fade-in" style={{ padding: 24, textAlign: 'center' }}>
                <CheckCircle2 size={40} color="var(--gold)" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontSize: 20, fontWeight: 800 }}>نتيجتك: {fmt(score)} من {fmt(questions.length)} ({fmt(pct)}٪)</div>
                <p className="text-muted" style={{ fontWeight: 700, marginTop: 6 }}>
                    {pct >= 80 ? 'ممتاز — حفظك ثابت، واصل!' : pct >= 50 ? 'جيد — راجع الآيات التي أخطأت فيها من سجل الأخطاء.' : 'لا بأس — كرر المقطع ثم أعد الاختبار.'}
                </p>
                <div className="row mt-16" style={{ justifyContent: 'center', gap: 8 }}>
                    <button className="btn btn-gold" onClick={startQuiz}>اختبار جديد</button>
                    <button className="btn btn-ghost" onClick={() => { setQuestions(null); setDone(false); }}>اختر سورة أخرى</button>
                </div>
            </div>
        );
    }

    const q = questions[idx];
    const typeLabel = { complete: 'أكمل الآية', next: 'ما بعدها', prev: 'ما قبلها', missing: 'الآية المفقودة', order: 'رتّب الآيات', similar: 'ميّز بين المتشابهات' }[q.type] || q.type;
    const orderDone = q.type === 'order' && orderPicked.length === q.options.length;
    const orderOk = orderDone && orderPicked.join(',') === q.answerKey;

    return (
        <div className="card fade-in" style={{ padding: 20 }}>
            <div className="row-between mb-16">
                <span className="chip">{typeLabel}</span>
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 800 }}>السؤال {fmt(idx + 1)} من {fmt(questions.length)} · النقاط {fmt(score)}</span>
            </div>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>{q.prompt}</div>
            {q.promptAyah ? <div className="ayah-font hifz-quiz-prompt">{q.promptAyah}</div> : null}
            <div className="hifz-quiz-options">
                {q.options.map((o) => {
                    const isAnswer = o.key === q.answerKey;
                    const isPicked = q.type === 'order' ? orderPicked.includes(o.key) : picked === o.key;
                    let cls = 'hifz-quiz-opt';
                    if (q.type !== 'order' && picked) {
                        if (isAnswer) cls += ' correct';
                        else if (isPicked) cls += ' wrong';
                    }
                    if (q.type === 'order' && picked) {
                        if (orderOk) cls += ' correct';
                        else if (isPicked) cls += ' wrong';
                    }
                    return (
                        <button
                            key={o.key}
                            className={cls}
                            disabled={q.type !== 'order' ? Boolean(picked) : orderDone}
                            onClick={() => {
                                if (q.type === 'order') {
                                    if (orderPicked.includes(o.key)) return;
                                    const nextPicked = [...orderPicked, o.key];
                                    setOrderPicked(nextPicked);
                                    if (nextPicked.length === q.options.length) {
                                        const ok = nextPicked.join(',') === q.answerKey;
                                        setPicked(ok ? 'a' : 'x');
                                        if (ok) setScore((s) => s + 1);
                                        else update((s) => logError(s, { surah: q.surah, ayah: q.ayah, kind: 'quiz' }));
                                    }
                                } else answer(o.key);
                            }}
                        >
                            <span className="ayah-font" style={{ fontSize: 18, lineHeight: 2 }}>{o.text}</span>
                            {q.type === 'order' && orderPicked.includes(o.key) ? (
                                <span className="chip" style={{ fontSize: 11, marginInlineStart: 8 }}>{arabicNum(orderPicked.indexOf(o.key) + 1)}</span>
                            ) : null}
                        </button>
                    );
                })}
            </div>
            {picked ? (
                <div className="mt-16">
                    {q.type === 'similar' && q.hint ? <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 10 }}>{q.hint}</div> : null}
                    <div style={{ fontWeight: 800, fontSize: 14, color: picked === q.answerKey || (q.type === 'order' && orderOk) ? 'var(--success)' : 'var(--danger)' }}>
                        {picked === q.answerKey || (q.type === 'order' && orderOk) ? 'إجابة صحيحة — أحسنت!' : 'إجابة خاطئة — سُجلت في سجل الأخطاء لتراجعها.'}
                    </div>
                    <button className="btn btn-gold mt-16" onClick={nextOrFinish}>
                        {idx + 1 >= questions.length ? 'عرض النتيجة' : 'السؤال التالي'} <ChevronLeft size={14} />
                    </button>
                </div>
            ) : null}
            <button className="btn btn-ghost btn-sm mt-16" onClick={() => { setQuestions(null); }}>إنهاء الاختبار</button>
        </div>
    );
}

/* ============================== المتشابهات ============================== */
function SimilarTab({ quran, allVerses, similarGroups }) {
    const [active, setActive] = useState(null);
    const [picked, setPicked] = useState(null);
    const [revealedDiff, setRevealedDiff] = useState(false);

    const groups = useMemo(() => (similarGroups || []).slice(0, 40), [similarGroups]);
    const activeGroup = active != null ? groups[active] : null;

    const train = (g) => {
        setActive(groups.indexOf(g));
        setPicked(null);
        setRevealedDiff(false);
    };

    if (!activeGroup) {
        return (
            <div>
                <div className="card fade-in" style={{ padding: 18, marginBottom: 14 }}>
                    <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>الآيات المتشابهة</h2>
                    <p className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>
                        مجموعات الآيات شبه المتطابقة في المصحف — مستخرجة من نص المصحف نفسه. اضغط أي مجموعة لتتدرّب على التفريق بينها.
                        وُجدت {fmt(similarGroups.length)} مجموعة متشابهة.
                    </p>
                </div>
                {groups.length === 0 ? (
                    <EmptyState icon="search" title="لا توجد مجموعات متشابهة" />
                ) : groups.map((g, i) => (
                    <button key={i} className="card card-hover fade-in" style={{ width: '100%', padding: 16, marginBottom: 10, textAlign: 'start' }} onClick={() => train(g)}>
                        <div className="row-between">
                            <span style={{ fontWeight: 800, fontSize: 14 }}>{fmt(g.length)} آيات متشابهة</span>
                            <span className="chip" style={{ fontSize: 11 }}>تدرّب عليها</span>
                        </div>
                        <div className="ayah-font" style={{ fontSize: 18, lineHeight: 2, marginTop: 8 }}>{g[0].text}</div>
                        <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginTop: 6 }}>
                            {g.map((v) => { const s = (quran || []).find((x) => x.Number === v.surah); return `${s ? s.Name : ''} ${arabicNum(v.ayah)}`; }).join(' · ')}
                        </div>
                    </button>
                ))}
            </div>
        );
    }

    const first = activeGroup[0];
    const twins = activeGroup.slice(1);
    const distractPool = (allVerses || []).filter((v) => !activeGroup.some((g) => g.surah === v.surah && g.ayah === v.ayah));
    const options = useMemo(() => {
        const opts = twins.map((t) => ({ key: `${t.surah}:${t.ayah}`, text: t.text, twin: true }));
        const shuffled = [...distractPool].sort(() => 0.5 - Math.random()).slice(0, Math.max(0, 3 - twins.length));
        return [...opts, ...shuffled.map((d) => ({ key: `${d.surah}:${d.ayah}`, text: d.text, twin: false }))].sort(() => 0.5 - Math.random());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active]);

    return (
        <div>
            <button className="btn btn-ghost btn-sm mb-16" onClick={() => setActive(null)}><ChevronRight size={14} /> كل المجموعات</button>
            <div className="card fade-in" style={{ padding: 20 }}>
                <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>أي آية تشبه هذه الآية؟</div>
                <div className="ayah-font hifz-quiz-prompt">{first.text}</div>
                <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 12 }}>
                    {(quran || []).find((x) => x.Number === first.surah)?.Name} — آية {arabicNum(first.ayah)}
                </div>
                <div className="hifz-quiz-options">
                    {options.map((o) => (
                        <button
                            key={o.key}
                            className={`hifz-quiz-opt${picked ? (o.twin ? ' correct' : picked === o.key ? ' wrong' : '') : ''}`}
                            disabled={Boolean(picked)}
                            onClick={() => setPicked(o.key)}
                        >
                            <span className="ayah-font" style={{ fontSize: 18, lineHeight: 2 }}>{o.text}</span>
                        </button>
                    ))}
                </div>
                {picked ? (
                    <div className="mt-16">
                        <div style={{ fontWeight: 800, color: options.find((o) => o.key === picked)?.twin ? 'var(--success)' : 'var(--danger)' }}>
                            {options.find((o) => o.key === picked)?.twin ? 'صحيح — هذه آية مشابهة!' : 'ليست مشابهة — راجع المجموعة كاملة أدناه.'}
                        </div>
                        <button className="btn btn-ghost btn-sm mt-16" onClick={() => setRevealedDiff((v) => !v)}>
                            {revealedDiff ? 'إخفاء الفروق' : 'أظهر الفروق بين الآيات'}
                        </button>
                        {revealedDiff ? (
                            <div className="mt-16">
                                {twins.map((t) => (
                                    <div key={`${t.surah}:${t.ayah}`} style={{ marginBottom: 10, fontSize: 13, fontWeight: 700 }}>
                                        <div><AyahRef surah={t.surah} ayah={t.ayah} quran={quran} /></div>
                                        <div className="text-muted">الكلمات المختلفة عن الأولى: {differingWords(first.text, t.text).map((d) => `${d.a || '—'} ← ${d.b || '—'}`).join(' ، ') || 'لا فرق في الكلمات — الترتيب أو السياق فقط'}</div>
                                    </div>
                                ))}
                            </div>
                        ) : null}
                        <div className="row mt-16" style={{ gap: 8 }}>
                            <button className="btn btn-gold btn-sm" onClick={() => { setPicked(null); setRevealedDiff(false); }}>تدرّب مرة أخرى</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setActive(null)}>مجموعة أخرى</button>
                        </div>
                    </div>
                ) : null}
            </div>
            <div className="card fade-in mt-16" style={{ padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>كل آيات هذه المجموعة</div>
                {activeGroup.map((v) => (
                    <div key={`${v.surah}:${v.ayah}`} style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                        <div className="ayah-font" style={{ fontSize: 19, lineHeight: 2 }}>{v.text}</div>
                        <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}><AyahRef surah={v.surah} ayah={v.ayah} quran={quran} /></div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ============================== سجل الأخطاء ============================== */
function ErrorsTab({ hifz, quran }) {
    const weak = useMemo(() => weakSpots(hifz, 10), [hifz]);
    const hm = useMemo(() => heatmap(hifz, 84), [hifz]);
    const acc = useMemo(() => accuracy(hifz), [hifz]);
    const maxDay = Math.max(1, ...hm.map((d) => d.sessions + d.errors));

    return (
        <div>
            <div className="grid grid-3 mb-16">
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--gold)' }}>{fmt(hifz.errors.length)}</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>خطأ مسجل</div>
                </div>
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--gold)' }}>{fmt(acc.percent)}٪</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>دقة الاختبارات</div>
                </div>
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--gold)' }}>{fmt(hm.filter((d) => d.sessions > 0).length)}</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>يوم نشاط في آخر 12 أسبوعاً</div>
                </div>
            </div>

            <div className="card fade-in" style={{ padding: 18, marginBottom: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>خريطة التقدم — آخر 12 أسبوعاً</div>
                <div className="hifz-heatmap" role="img" aria-label="خريطة نشاط الحفظ">
                    {hm.map((d) => {
                        const v = d.sessions + d.errors;
                        const level = v === 0 ? 0 : v <= 1 ? 1 : v <= 3 ? 2 : v <= 6 ? 3 : 4;
                        return <span key={d.date} className={`hifz-heat-cell l${level}`} title={`${d.date}: ${fmt(d.sessions)} جلسة، ${fmt(d.errors)} خطأ`} />;
                    })}
                </div>
                <div className="text-muted" style={{ fontSize: 11, fontWeight: 700, marginTop: 8 }}>الأغمق = نشاط أكثر (جلسات + أخطاء مسجلة)</div>
            </div>

            <div className="card fade-in" style={{ padding: 18, marginBottom: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>أضعف الآيات — تحتاج مراجعة</div>
                {weak.ayahs.length === 0 ? (
                    <div className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>لا أخطاء مسجلة بعد — اختبر حفظك وستظهر هنا نقاط ضعفك.</div>
                ) : weak.ayahs.map((w) => (
                    <div key={`${w.surah}:${w.ayah}`} className="row-between" style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}><AyahRef surah={w.surah} ayah={w.ayah} quran={quran} /></span>
                        <span className="chip">{fmt(w.count)} أخطاء</span>
                    </div>
                ))}
            </div>

            <div className="card fade-in" style={{ padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>السور الأضعف</div>
                {weak.surahs.length === 0 ? (
                    <div className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>لا أخطاء مسجلة بعد.</div>
                ) : weak.surahs.map((w) => (
                    <div key={w.surah} className="row-between" style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>{(quran || []).find((x) => x.Number === w.surah)?.Name || `سورة ${w.surah}`}</span>
                        <span className="chip">{fmt(w.count)} أخطاء</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ============================== تسجيلي ============================== */
function RecordTab({ hifz, setHifz, quran }) {
    const { toast } = useToasts();
    const { settings } = useSettings();
    const [surahNo, setSurahNo] = useState(1);
    const [ayahNo, setAyahNo] = useState(1);
    const [recording, setRecording] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [urls, setUrls] = useState({});
    const [showHidden, setShowHidden] = useState(false);
    const recRef = useRef(null);
    const streamRef = useRef(null);
    const chunksRef = useRef([]);
    const timerRef = useRef(null);
    const startRef = useRef(0);

    const supported = recordingSupported();
    const surah = (quran || []).find((s) => s.Number === surahNo);
    const maxAyah = surah ? (surah.Number_Verses || 1) : 1;
    const reciterId = resolveAyahReciterId(settings?.mushaf_reciter, EVERYAYAH_RECITERS);
    const reciterUrl = ayahAudioUrl(reciterId, surahNo, ayahNo);

    useEffect(() => () => {
        if (timerRef.current) clearInterval(timerRef.current);
        try { streamRef.current && streamRef.current.getTracks().forEach((t) => t.stop()); } catch (_) {}
    }, []);

    const update = (fn) => setHifz((prev) => { const next = fn(prev); saveState(next); return next; });

    const startRecording = async () => {
        if (!supported) { toast('التسجيل غير مدعوم على هذا الجهاز', 'err'); return; }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;
            const mime = preferredMime();
            const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
            chunksRef.current = [];
            rec.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
            rec.onstop = async () => {
                const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' });
                const id = `rec-${Date.now().toString(36)}`;
                try {
                    await saveRecordingBlob(id, blob);
                    update((s) => addRecording(s, { id, surah: surahNo, ayah: ayahNo, durationMs: Date.now() - startRef.current, mime: blob.type }));
                    toast('حُفظ تسجيلك — استمع إليه وقارنه بالقارئ', 'ok');
                } catch (_) { toast('تعذر حفظ التسجيل', 'err'); }
                try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
            };
            recRef.current = rec;
            startRef.current = Date.now();
            rec.start(250);
            setRecording(true);
            setElapsed(0);
            timerRef.current = setInterval(() => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 500);
        } catch (_) {
            toast('تعذر الوصول إلى الميكروفون — اسمح للتطبيق باستخدامه', 'err');
        }
    };

    const stopRecording = () => {
        if (timerRef.current) clearInterval(timerRef.current);
        setRecording(false);
        try { recRef.current && recRef.current.state !== 'inactive' && recRef.current.stop(); } catch (_) {}
    };

    const playMine = async (id) => {
        if (urls[id]) return;
        const url = await recordingUrl(id).catch(() => null);
        if (!url) { toast('تعذر تشغيل التسجيل', 'err'); return; }
        setUrls((u) => ({ ...u, [id]: url }));
    };

    const visible = (hifz.recordings || []).filter((r) => !r.hidden);
    const hiddenList = (hifz.recordings || []).filter((r) => r.hidden);
    const reciter = EVERYAYAH_RECITERS.find((r) => r.id === reciterId);

    return (
        <div>
            <div className="card fade-in" style={{ padding: 18, marginBottom: 14 }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>سجّل تلاوتك وقيّم نفسك</h2>
                <p className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
                    سجّل صوتك وأنت ترتّل الآية، ثم استمع إلى تسجيلك جنباً إلى جنب مع القارئ — أنت من يقيّم نفسه،
                    بلا ذكاء اصطناعي وبلا تصحيح آلي. التسجيلات تبقى على جهازك فقط.
                </p>
                {!supported ? (
                    <div className="card" style={{ padding: 12, borderColor: 'var(--danger-soft)', color: 'var(--danger)', fontWeight: 800, fontSize: 13 }}>
                        التسجيل الصوتي غير متاح في هذه البيئة (يحتاج ميكروفوناً ومتصفحاً يدعم MediaRecorder).
                    </div>
                ) : (
                    <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                        <label style={{ fontSize: 12, fontWeight: 800 }}>السورة
                            <div style={{ marginTop: 4 }}><SurahSelect value={surahNo} onChange={(v) => { setSurahNo(v); setAyahNo(1); }} quran={quran} /></div>
                        </label>
                        <label style={{ fontSize: 12, fontWeight: 800 }}>الآية
                            <input className="input" type="number" min="1" max={maxAyah} value={ayahNo} onChange={(e) => setAyahNo(Number(e.target.value) || 1)} style={{ width: 80, marginTop: 4 }} />
                        </label>
                        {!recording ? (
                            <button className="btn btn-gold" onClick={startRecording}><Mic2 size={15} /> ابدأ التسجيل</button>
                        ) : (
                            <button className="btn btn-ghost" onClick={stopRecording}><Square size={15} /> إيقاف وحفظ ({fmt(elapsed)} ث)</button>
                        )}
                        {reciterUrl ? (
                            <a className="btn btn-ghost btn-sm" href={reciterUrl} target="_blank" rel="noreferrer">
                                <Volume2 size={14} /> استمع للقارئ ({reciter ? reciter.name : ''})
                            </a>
                        ) : null}
                    </div>
                )}
            </div>

            <div className="card fade-in" style={{ padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>تسجيلاتي ({fmt(visible.length)})</div>
                {visible.length === 0 ? (
                    <div className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>لا تسجيلات بعد — سجّل أول آية.</div>
                ) : visible.map((r) => (
                    <div key={r.id} style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
                        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                            <span style={{ fontWeight: 800, fontSize: 14 }}><AyahRef surah={r.surah} ayah={r.ayah} quran={quran} /></span>
                            <span className="text-muted" style={{ fontSize: 11, fontWeight: 700 }}>
                                {new Date(r.createdAt).toLocaleDateString('ar-EG')} · {fmt(Math.round((r.durationMs || 0) / 1000))} ث
                            </span>
                        </div>
                        <div className="row mt-8" style={{ gap: 8, flexWrap: 'wrap' }}>
                            {urls[r.id] ? (
                                <audio controls src={urls[r.id]} style={{ maxWidth: 320, height: 36 }} />
                            ) : (
                                <button className="btn btn-gold btn-sm" onClick={() => playMine(r.id)}><Play size={14} /> تشغيل تسجيلي</button>
                            )}
                            {ayahAudioUrl(reciterId, r.surah, r.ayah) ? (
                                <a className="btn btn-ghost btn-sm" href={ayahAudioUrl(reciterId, r.surah, r.ayah)} target="_blank" rel="noreferrer">
                                    <Volume2 size={14} /> القارئ لنفس الآية
                                </a>
                            ) : null}
                            <button className="btn btn-ghost btn-sm" onClick={() => update((s) => hideRecording(s, r.id))}><EyeOff size={13} /> إخفاء</button>
                        </div>
                    </div>
                ))}
            </div>

            {hiddenList.length > 0 ? (
                <div className="card fade-in mt-16" style={{ padding: 18 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setShowHidden((v) => !v)}>
                        <EyeOff size={13} /> التسجيلات المخفية ({fmt(hiddenList.length)}) {showHidden ? '— إخفاء' : '— عرض'}
                    </button>
                    {showHidden ? hiddenList.map((r) => (
                        <div key={r.id} className="row-between" style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                            <span style={{ fontWeight: 700, fontSize: 14 }}><AyahRef surah={r.surah} ayah={r.ayah} quran={quran} /></span>
                            <button className="btn btn-ghost btn-sm" onClick={() => update((s) => unhideRecording(s, r.id))}><Eye size={13} /> استعادة</button>
                        </div>
                    )) : null}
                </div>
            ) : null}
        </div>
    );
}

/* ============================== الصفحة ============================== */
export default function HifzPage() {
    const route = useRoute();
    const [quran, setQuran] = useState(null);
    const [loading, setLoading] = useState(true);
    const [hifz, setHifz] = useState(() => loadState());
    const [tab, setTab] = useState(() => {
        const t = route.query?.tab;
        return TABS.some((x) => x.id === t) ? t : 'today';
    });
    const [repeatInitial, setRepeatInitial] = useState(null);

    useEffect(() => {
        bridge.data('quran')
            .then((d) => { setQuran(d); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    const verseCounts = useMemo(() => {
        const m = {};
        for (const s of quran || []) m[s.Number] = Number(s.Number_Verses) || 0;
        return m;
    }, [quran]);

    const verseText = useMemo(() => {
        const map = new Map();
        for (const s of quran || []) {
            for (const v of versesOf(s)) map.set(refKey(s.Number, v.id), v.ar);
        }
        return (surah, ayah) => map.get(refKey(surah, ayah)) || '';
    }, [quran]);

    const allVerses = useMemo(() => {
        const out = [];
        for (const s of quran || []) {
            for (const v of versesOf(s)) out.push({ surah: s.Number, ayah: v.id, text: v.ar });
        }
        return out;
    }, [quran]);

    const similarGroups = useMemo(() => {
        if (!allVerses.length) return [];
        try { return findSimilarGroups(allVerses); } catch (_) { return []; }
    }, [allVerses]);

    const goRepeat = (surah, from, to) => {
        setRepeatInitial({ surah, from, to, key: Date.now() });
        setTab('repeat');
    };

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل المصحف…</span></div>;
    }
    if (!quran) return <div className="page"><EmptyState icon="search" title="المصحف غير متوفر" /></div>;

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BrainCircuit size={24} color="var(--accent)" /> الحفظ</h1>
                <p className="page-sub">احفظ القرآن آيةً آية — إخفاء وتكرار واختبار ومراجعة متباعدة، وسجّل صوتك لتقيّم نفسك</p>
            </div>

            <div className="row mb-16" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="seg" role="tablist" aria-label="أقسام الحفظ">
                    {TABS.map((t) => {
                        const Icon = t.icon;
                        return (
                            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
                                <Icon size={13} /> {t.label}
                            </button>
                        );
                    })}
                </span>
            </div>

            {tab === 'today' ? <TodayTab hifz={hifz} setHifz={setHifz} quran={quran} verseCounts={verseCounts} verseText={verseText} /> : null}
            {tab === 'hide' ? <HideTab quran={quran} verseCounts={verseCounts} goRepeat={goRepeat} /> : null}
            {tab === 'repeat' ? <RepeatTab quran={quran} verseCounts={verseCounts} initial={repeatInitial} onConsumed={() => setRepeatInitial(null)} /> : null}
            {tab === 'quiz' ? <QuizTab hifz={hifz} setHifz={setHifz} quran={quran} allVerses={allVerses} similarGroups={similarGroups} /> : null}
            {tab === 'similar' ? <SimilarTab quran={quran} allVerses={allVerses} similarGroups={similarGroups} /> : null}
            {tab === 'errors' ? <ErrorsTab hifz={hifz} quran={quran} /> : null}
            {tab === 'record' ? <RecordTab hifz={hifz} setHifz={setHifz} quran={quran} /> : null}
        </div>
    );
}
