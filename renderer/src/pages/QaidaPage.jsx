/* Rukn 1.1.17 — القاعدة النورانية (فجوة 31): 27 درسًا لتعلم القراءة.
 * الدروس 1–17 هي القاعدة المطبوعة الكلاسيكية بترتيبها المعروف،
 * والدروس 18–27 تدريبات وقراءة تطبيقية من المصحف (سور قصيرة).
 * الصوت: النطق المدمج في الجهاز (speechSynthesis، عربي) لكل بطاقة —
 * يعمل دون اتصال على سطح المكتب والهاتف؛ ملفات صوتية خارجية غير
 * مضمّنة لأن المصدر المفتوح الوحيد لها (cdn.islamic.network) يرفض
 * الطلبات من خارج المتصفح. */
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenText, Volume2, Check, ChevronRight, ChevronLeft, Loader2, GraduationCap } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { useEscape } from '../lib/escape';
import { QAIDA_LESSONS, qaidaLesson, toggleLessonDone, qaidaProgressPercent } from '../lib/learning';

const LS_KEY = 'rukn-qaida-done';

function loadDone() {
    try {
        const raw = localStorage.getItem(LS_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.filter((n) => Number.isInteger(n)) : [];
    } catch (_) { return []; }
}

function saveDone(list) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (_) {}
}

function speak(text) {
    try {
        if (!('speechSynthesis' in window)) return false;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(text));
        u.lang = 'ar-SA';
        u.rate = 0.6;
        window.speechSynthesis.speak(u);
        return true;
    } catch (_) { return false; }
}

function LessonDetail({ lesson, done, onToggleDone, onBack, onNext, onPrev }) {
    const { toast } = useToasts();
    const [surahText, setSurahText] = useState('');
    const [loadingSurah, setLoadingSurah] = useState(false);
    const isDone = done.includes(lesson.n);

    useEffect(() => {
        if (!lesson.surah) { setSurahText(''); return; }
        let alive = true;
        setLoadingSurah(true);
        bridge.data('quran').then((q) => {
            if (!alive) return;
            const list = Array.isArray(q) ? q : [];
            const s = list.find((x) => Number(x.Number) === lesson.surah);
            setSurahText(s ? String(s.Surah || '') : '');
            setLoadingSurah(false);
        }).catch(() => { if (alive) setLoadingSurah(false); });
        return () => { alive = false; };
    }, [lesson]);

    const listen = (text) => {
        if (!speak(text)) toast('النطق الصوتي غير متاح على هذا الجهاز', 'err');
    };

    const items = lesson.items || [];
    return (
        <div className="page">
            <div className="row-between mb-16">
                <button className="btn btn-ghost btn-sm" onClick={onBack}><ChevronRight size={14} /> القاعدة النورانية</button>
                <span className="chip">الدرس {lesson.n} من {QAIDA_LESSONS.length}</span>
            </div>
            <div className="card mb-16" style={{ padding: '20px 24px', background: 'linear-gradient(135deg, var(--surface), var(--gold-soft))' }}>
                <h1 style={{ fontSize: 20, fontWeight: 800 }}>{lesson.title}</h1>
                <p className="text-2 mt-8" style={{ fontSize: 14, lineHeight: 1.9 }}>{lesson.goal}</p>
                {lesson.sourceNote ? <p className="text-muted mt-8" style={{ fontSize: 12 }}>{lesson.sourceNote}</p> : null}
            </div>

            {lesson.surah ? (
                <div className="card mb-16" style={{ padding: '22px 26px', textAlign: 'center' }}>
                    {loadingSurah ? <Loader2 size={26} className="spinner" /> : (
                        <>
                            <p style={{ fontFamily: 'var(--font-quran)', fontSize: 24, lineHeight: 2.4 }}>{surahText}</p>
                            <button className="btn btn-primary btn-sm mt-16" onClick={() => listen(surahText)}>
                                <Volume2 size={14} /> استمع للسورة
                            </button>
                        </>
                    )}
                </div>
            ) : (
                <>
                    <p className="text-muted mb-16" style={{ fontSize: 13, lineHeight: 1.9 }}>
                        اضغط أي بطاقة لتسمع نطقها — النطق من محرك النطق المدمج في جهازك (يعمل دون اتصال).
                    </p>
                    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
                        {items.map((it, i) => (
                            <button key={i} className="card fade-in" style={{ padding: '16px 8px', textAlign: 'center', cursor: 'pointer' }} onClick={() => listen(it)}>
                                <span style={{ fontFamily: 'var(--font-quran)', fontSize: 26, lineHeight: 1.6, display: 'block' }}>{it}</span>
                                <span className="text-muted" style={{ fontSize: 11 }}><Volume2 size={12} /> استمع</span>
                            </button>
                        ))}
                    </div>
                </>
            )}

            <div className="row-between mt-16" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" disabled={lesson.n <= 1} onClick={onPrev}>
                    <ChevronRight size={14} /> الدرس السابق
                </button>
                <button className={`btn btn-sm ${isDone ? 'btn-primary' : 'btn-ghost'}`} onClick={() => onToggleDone(lesson.n)}>
                    <Check size={14} /> {isDone ? 'أتقنتُ هذا الدرس' : 'أعلّمه كمُتقَن'}
                </button>
                <button className="btn btn-ghost btn-sm" disabled={lesson.n >= QAIDA_LESSONS.length} onClick={onNext}>
                    الدرس التالي <ChevronLeft size={14} />
                </button>
            </div>
        </div>
    );
}

export default function QaidaPage() {
    const [done, setDone] = useState(loadDone);
    const [sel, setSel] = useState(null);
    useEscape(() => { if (sel) setSel(null); });

    const toggle = (n) => {
        setDone((d) => {
            const next = toggleLessonDone(d, n);
            saveDone(next);
            return next;
        });
    };

    const pct = qaidaProgressPercent(done);
    const lesson = sel ? qaidaLesson(sel) : null;
    if (lesson) {
        return (
            <LessonDetail
                lesson={lesson}
                done={done}
                onToggleDone={toggle}
                onBack={() => setSel(null)}
                onNext={() => setSel(lesson.n + 1)}
                onPrev={() => setSel(lesson.n - 1)}
            />
        );
    }

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><GraduationCap size={24} color="var(--accent)" /> القاعدة النورانية</h1>
                <p className="page-sub">27 درسًا لتعلم قراءة القرآن — من الحروف إلى القراءة من المصحف</p>
            </div>
            <div className="card mb-16" style={{ padding: '16px 20px' }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                    <span style={{ fontWeight: 800, fontSize: 14 }}>تقدمك في القاعدة</span>
                    <span className="text-gold" style={{ fontWeight: 800 }}>{done.length} / {QAIDA_LESSONS.length} · {pct}٪</span>
                </div>
                <div style={{ height: 10, borderRadius: 6, background: 'var(--surface-muted)', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: 'var(--gold)', borderRadius: 6 }} />
                </div>
                <p className="text-muted mt-8" style={{ fontSize: 12, lineHeight: 1.8 }}>
                    الدروس 1–17 هي القاعدة المطبوعة الكلاسيكية بترتيبها المعروف، والدروس 18–27 تدريبات على الأحكام وقراءة تطبيقية.
                </p>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                {QAIDA_LESSONS.map((l) => {
                    const isDone = done.includes(l.n);
                    return (
                        <button key={l.n} className="card fade-in" style={{ padding: '18px 20px', textAlign: 'right', cursor: 'pointer', borderColor: isDone ? 'var(--gold)' : undefined }} onClick={() => setSel(l.n)}>
                            <div className="row-between">
                                <span className="chip">الدرس {l.n}</span>
                                {isDone ? <span className="text-gold" style={{ fontWeight: 800, fontSize: 12 }}><Check size={13} /> مُتقَن</span> : <span className="text-muted" style={{ fontSize: 12 }}>{l.kind === 'rule' ? 'قاعدة' : l.kind === 'drill' ? 'تدريب' : 'قراءة تطبيقية'}</span>}
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 16, marginTop: 10 }}>{l.title}</div>
                            <div className="text-muted" style={{ fontSize: 13, lineHeight: 1.8, marginTop: 6 }}>{l.goal}</div>
                        </button>
                    );
                })}
            </div>
            <p className="text-muted mt-16" style={{ fontSize: 12, lineHeight: 1.9 }}>
                <BookOpenText size={13} /> أمثلة القراءة التطبيقية (الدروس 25–27) من المصحف كما في التطبيق؛
                وكلمات التدريب الأخرى كلمات عربية عامة أو من سورة الفاتحة كما هو موضح في كل درس.
            </p>
        </div>
    );
}
