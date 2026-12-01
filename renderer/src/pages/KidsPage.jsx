/* Rukn 1.1.17 — قسم الأطفال (فجوة 33): مصحف وقصص وألعاب تعليمية.
 * بسيط وفاخر: لا نصوص جديدة مكتوبة يدويًا — المصحف من بيانات القرآن
 * في التطبيق، والقصص هي سير النبي ﷺ والصحابة الحرفية الموجودة أصلًا
 * في قسم السير، والألعاب مبنية على أسماء السور وأعداد آياتها. */
import React, { useEffect, useMemo, useState } from 'react';
import { Baby, BookOpenCheck, BookOpenText, Puzzle, Shapes, Hand, ChevronRight, Check, RotateCcw, Loader2 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { shortSurahs, buildOrderGame, isOrderCorrect, buildMatchGame } from '../lib/learning';

function SectionTitle({ icon: Icon, title, sub }) {
    return (
        <div className="mb-16">
            <h2 style={{ fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon size={20} color="var(--gold)" /> {title}
            </h2>
            {sub ? <p className="text-muted" style={{ fontSize: 13, marginTop: 4 }}>{sub}</p> : null}
        </div>
    );
}

function OrderGame({ surahs }) {
    const [game, setGame] = useState(() => buildOrderGame(surahs, 5));
    const [picked, setPicked] = useState([]);
    const [result, setResult] = useState(null);
    const byNumber = useMemo(() => {
        const m = {};
        for (const s of surahs) m[s.number] = s;
        return m;
    }, [surahs]);
    const remaining = game.display.filter((s) => !picked.includes(s.number));

    const pick = (n) => {
        if (result || picked.includes(n)) return;
        const next = [...picked, n];
        setPicked(next);
        if (next.length === game.correct.length) {
            setResult(isOrderCorrect(next, game.correct) ? 'win' : 'try');
        }
    };
    const restart = () => {
        setGame(buildOrderGame(surahs, 5));
        setPicked([]);
        setResult(null);
    };
    return (
        <div className="card mb-16" style={{ padding: '20px 22px' }}>
            <h3 style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>رتّب السور</h3>
            <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.8, marginBottom: 12 }}>
                اضغط السور بالترتيب الصحيح كما في المصحف — من أول سورة إلى آخرها.
            </p>
            <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
                {remaining.map((s) => (
                    <button key={s.number} className="btn btn-ghost btn-sm" onClick={() => pick(s.number)}>{s.name}</button>
                ))}
            </div>
            <div className="row wrap" style={{ gap: 8, marginBottom: 12, minHeight: 34 }}>
                {picked.map((n, i) => (
                    <span key={n} className="chip" style={{ borderColor: 'var(--gold)', color: 'var(--gold)' }}>{i + 1}. {byNumber[n] ? byNumber[n].name : n}</span>
                ))}
            </div>
            {result === 'win' ? (
                <p className="text-gold" style={{ fontWeight: 800 }}><Check size={15} /> أحسنت! الترتيب صحيح بالكامل.</p>
            ) : result === 'try' ? (
                <p style={{ fontWeight: 700, color: 'var(--danger)' }}>ليس بعد — الترتيب الصحيح: {game.correct.map((n) => (byNumber[n] ? byNumber[n].name : n)).join('، ')}</p>
            ) : null}
            <button className="btn btn-ghost btn-sm mt-12" onClick={restart}><RotateCcw size={14} /> لعبة جديدة</button>
        </div>
    );
}

function MatchGame({ surahs }) {
    const [game, setGame] = useState(() => buildMatchGame(surahs, 6));
    const [selName, setSelName] = useState(null);
    const [matched, setMatched] = useState([]);
    const [wrong, setWrong] = useState(null);
    const pickCount = (n) => {
        if (!selName || matched.includes(n)) return;
        if (selName === n) {
            setMatched((m) => [...m, n]);
            setSelName(null);
            setWrong(null);
        } else {
            setWrong(n);
            setTimeout(() => setWrong(null), 900);
        }
    };
    const restart = () => {
        setGame(buildMatchGame(surahs, 6));
        setSelName(null);
        setMatched([]);
        setWrong(null);
    };
    const done = matched.length === game.names.length;
    return (
        <div className="card mb-16" style={{ padding: '20px 22px' }}>
            <h3 style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>طابِق: السورة وعدد آياتها</h3>
            <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.8, marginBottom: 12 }}>
                اضغط اسم السورة ثم اضغط عدد آياتها الصحيح. {done ? 'أحسنت — طابقتَها كلها!' : `${matched.length} / ${game.names.length} صحيحة`}
            </p>
            <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
                {game.names.map((s) => (
                    <button key={s.number} className={`btn btn-sm ${matched.includes(s.number) ? 'btn-primary' : selName === s.number ? 'btn-primary' : 'btn-ghost'}`} disabled={matched.includes(s.number)} onClick={() => setSelName(s.number)}>{s.name}</button>
                ))}
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
                {game.counts.map((c) => (
                    <button key={c.number} className="btn btn-ghost btn-sm" disabled={matched.includes(c.number)} style={wrong === c.number ? { borderColor: 'var(--danger)', color: 'var(--danger)' } : undefined} onClick={() => pickCount(c.number)}>{c.verses} {c.verses === 1 ? 'آية' : c.verses === 2 ? 'آيتان' : 'آيات'}</button>
                ))}
            </div>
            <button className="btn btn-ghost btn-sm mt-12" onClick={restart}><RotateCcw size={14} /> لعبة جديدة</button>
        </div>
    );
}

function TasbihGame() {
    const { toast } = useToasts();
    const [count, setCount] = useState(0);
    const target = 33;
    return (
        <div className="card mb-16" style={{ padding: '20px 22px', textAlign: 'center' }}>
            <h3 style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>لعبة التسبيح</h3>
            <p className="text-muted" style={{ fontSize: 13, marginBottom: 12 }}>اضغط الزر وسبّح مع العدّاد — سبحان الله، حتى تصل إلى {target}.</p>
            <div style={{ fontSize: 44, fontWeight: 900, color: 'var(--gold)' }}>{count}</div>
            <div style={{ height: 10, borderRadius: 6, background: 'var(--surface-muted)', overflow: 'hidden', margin: '10px 0 14px' }}>
                <div style={{ width: `${Math.min(100, (count / target) * 100)}%`, height: '100%', background: 'var(--gold)' }} />
            </div>
            <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
                <button className="btn btn-primary" onClick={() => {
                    const next = count + 1;
                    setCount(next);
                    if (next === target) toast('ما شاء الله! أكملت 33 تسبيحة');
                }}>
                    <Hand size={16} /> سبحان الله
                </button>
                <button className="btn btn-ghost" onClick={() => setCount(0)}>من جديد</button>
            </div>
        </div>
    );
}

export default function KidsPage() {
    const [quran, setQuran] = useState(null);
    const [seer, setSeer] = useState(null);
    useEffect(() => {
        bridge.data('quran').then(setQuran).catch(() => setQuran([]));
        bridge.data('seer').then(setSeer).catch(() => setSeer(null));
    }, []);

    const shorts = useMemo(() => shortSurahs(quran || []), [quran]);
    const people = useMemo(() => {
        if (!seer) return [];
        const list = Array.isArray(seer) ? seer : (seer.people || seer.entries || []);
        return list.filter((p) => p && p.id && p.name).slice(0, 8);
    }, [seer]);

    if (!quran) return <div className="page"><div className="loading-block"><Loader2 size={30} className="spinner" /></div></div>;

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><Baby size={24} color="var(--accent)" /> قسم الأطفال</h1>
                <p className="page-sub">مصحف صغير وقصص وألعاب — بسيط وجميل لصغارنا</p>
            </div>

            <SectionTitle icon={BookOpenCheck} title="مصحف الأطفال — جزء عمّ" sub="سور قصيرة سهلة الحفظ، اضغط أي سورة لتقرأها في المصحف." />
            <div className="grid mb-16" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
                {shorts.map((s) => (
                    <button key={s.number} className="card fade-in" style={{ padding: '14px', textAlign: 'center', cursor: 'pointer' }} onClick={() => { window.location.hash = '#/quran/' + s.number; }}>
                        <div style={{ fontWeight: 800, fontSize: 15 }}>{s.name}</div>
                        <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>{s.verses} {s.verses === 1 ? 'آية' : s.verses === 2 ? 'آيتان' : 'آيات'}</div>
                    </button>
                ))}
            </div>

            <SectionTitle icon={BookOpenText} title="قصص" sub="قصص النبي ﷺ والصحابة من قسم السير — نصوص موثوقة كما هي في التطبيق." />
            <div className="grid mb-16" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                {people.map((p) => (
                    <button key={p.id} className="card fade-in" style={{ padding: '16px 18px', textAlign: 'right', cursor: 'pointer' }} onClick={() => { window.location.hash = '#/seer/' + encodeURIComponent(p.id); }}>
                        <div style={{ fontWeight: 800, fontSize: 15 }}>{p.name}</div>
                        {p.title ? <div className="text-muted" style={{ fontSize: 13, marginTop: 4 }}>{p.title}</div> : null}
                        <div className="text-gold" style={{ fontSize: 12, marginTop: 8, fontWeight: 700 }}>اقرأ القصة <ChevronRight size={12} /></div>
                    </button>
                ))}
            </div>

            <SectionTitle icon={Puzzle} title="ألعاب تعليمية" sub="العب وتعلّم أسماء السور وعدد آياتها." />
            <OrderGame surahs={shorts} />
            <MatchGame surahs={shorts} />
            <TasbihGame />
            <p className="text-muted mt-16" style={{ fontSize: 12, lineHeight: 1.9 }}>
                <Shapes size={13} /> كل الألعاب تعمل دون اتصال وتستخدم أسماء السور وأعداد آياتها من المصحف في التطبيق.
            </p>
        </div>
    );
}
