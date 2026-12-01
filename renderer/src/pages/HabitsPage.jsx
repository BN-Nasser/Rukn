import React, { useEffect, useMemo, useState } from 'react';
import {
    Target, Flame, Trophy, NotebookPen, Video, Users, Plus, EyeOff, Eye,
    ExternalLink, Play, Pencil, Check, X, Copy, Upload, Clock, Medal,
    BookOpenCheck, CalendarDays, TrendingUp, Sparkles,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import { dispatchDataChanged } from '../lib/sync';
import {
    loadHabits, recordReading, saveGoal, dayTotal, totals, lastNDays,
    lastNDaysTotals, goalProgress, currentStreak, longestStreak, levelFor,
    todayStr, GOAL_TYPES,
} from '../lib/habits';
import {
    loadChallenges, saveChallenges, createChallenge, addMember, removeMember,
    setMemberProgress, setChallengeHidden, listChallenges, listHiddenChallenges,
    targetTotal, leaderboard, challengeStatus, exportChallengeJSON,
    parseChallengeJSON, CHALLENGE_KINDS, CHALLENGE_UNITS,
} from '../lib/challenges';
import { copyText } from '../lib/khatmah';
import {
    addJournalEntry, updateJournalEntry, setJournalHidden,
    listJournal, listHiddenJournal, getNote,
} from '../lib/mushaf-marks';
import { allStreams } from '../lib/haramain';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
const fmtDate = (d) => {
    try {
        return new Date(`${d}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
    } catch (_) { return d; }
};
const unitLabel = (unit) => (GOAL_TYPES.find((g) => g.id === unit) || {}).label || 'صفحات';

const TABS = [
    { id: 'goals', label: 'الأهداف والسلاسل', icon: Target },
    { id: 'journal', label: 'دفتر التدبر', icon: NotebookPen },
    { id: 'challenges', label: 'التحديات واللوحة', icon: Trophy },
    { id: 'live', label: 'البث المباشر', icon: Video },
];

export default function HabitsPage() {
    const [tab, setTab] = useState('goals');
    const [msg, setMsg] = useState('');
    const [habits, setHabits] = useState(() => loadHabits());
    const [challenges, setChallenges] = useState(() => loadChallenges());
    const [journal, setJournal] = useState(() => listJournal());
    const [hiddenJournal, setHiddenJournal] = useState(() => listHiddenJournal());
    const [quran, setQuran] = useState([]);

    const flash = (text) => { setMsg(text); setTimeout(() => setMsg(''), 4500); };

    useEffect(() => {
        bridge.data('quran').then((q) => setQuran(Array.isArray(q) ? q : [])).catch(() => setQuran([]));
    }, []);

    const surahName = (n) => {
        const found = (quran || []).find((s) => s.Number === Number(n));
        return (found && found.Name) || `سورة رقم ${fmt(n)}`;
    };

    const refreshHabits = () => setHabits(loadHabits());
    const refreshChallenges = () => setChallenges(loadChallenges());
    const refreshJournal = () => { setJournal(listJournal()); setHiddenJournal(listHiddenJournal()); };

    const today = todayStr();
    const progress = useMemo(() => goalProgress(habits, today), [habits, today]);
    const streak = useMemo(() => currentStreak(habits.log, today), [habits, today]);
    const best = useMemo(() => longestStreak(habits.log), [habits]);
    const all = useMemo(() => totals(habits.log), [habits]);
    const week = useMemo(() => lastNDaysTotals(habits.log, 7, today), [habits, today]);
    const month = useMemo(() => lastNDaysTotals(habits.log, 30, today), [habits, today]);
    const weekSeries = useMemo(() => lastNDays(habits.log, 7, today), [habits, today]);
    const level = useMemo(() => levelFor(all.ayahs), [all]);
    const todayTotal = useMemo(() => dayTotal(habits.log, today), [habits, today]);
    const weekMaxPages = Math.max(1, ...weekSeries.map((d) => d.pages));

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><Flame size={24} color="var(--accent)" /> العادات والمجتمع</h1>
                <p className="page-sub">هدفك اليومي وسلسلة قراءتك ومستواك، ودفتر تدبرك، وتحدياتك مع أهلك وأصدقائك، والبث المباشر من الحرمين</p>
            </div>

            <div className="seg" style={{ marginBottom: 18, flexWrap: 'wrap' }}>
                {TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                        <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon size={15} /> {t.label}</span>
                        </button>
                    );
                })}
            </div>

            {msg ? (
                <div className="card" style={{ padding: '10px 16px', marginBottom: 16, borderColor: 'var(--accent)', background: 'var(--accent-soft)', fontWeight: 700, fontSize: 13.5 }}>
                    {msg}
                </div>
            ) : null}

            {tab === 'goals' ? (
                <GoalsTab
                    habits={habits} progress={progress} streak={streak} best={best}
                    all={all} week={week} month={month} weekSeries={weekSeries}
                    weekMaxPages={weekMaxPages} level={level} todayTotal={todayTotal}
                    flash={flash} refreshHabits={refreshHabits}
                />
            ) : null}
            {tab === 'journal' ? (
                <JournalTab
                    journal={journal} hiddenJournal={hiddenJournal} quran={quran}
                    surahName={surahName} flash={flash} refreshJournal={refreshJournal}
                />
            ) : null}
            {tab === 'challenges' ? (
                <ChallengesTab
                    challenges={challenges} habits={habits} flash={flash}
                    refreshChallenges={refreshChallenges}
                />
            ) : null}
            {tab === 'live' ? <LiveTab flash={flash} /> : null}
        </div>
    );
}

/* ================= الأهداف والسلاسل ================= */

function GoalsTab({ habits, progress, streak, best, all, week, month, weekSeries, weekMaxPages, level, todayTotal, flash, refreshHabits }) {
    const [logDate, setLogDate] = useState(todayStr());
    const [logPages, setLogPages] = useState('');
    const [logAyahs, setLogAyahs] = useState('');
    const [logMinutes, setLogMinutes] = useState('');
    const [goalType, setGoalType] = useState(habits.goal.type);
    const [goalAmount, setGoalAmount] = useState(String(habits.goal.amount));

    const handleLog = () => {
        const pages = Math.max(0, Math.floor(Number(logPages) || 0));
        const ayahs = Math.max(0, Math.floor(Number(logAyahs) || 0));
        const minutes = Math.max(0, Math.floor(Number(logMinutes) || 0));
        if (!pages && !ayahs && !minutes) { flash('اكتب مقداراً أولاً — صفحات أو آيات أو دقائق'); return; }
        const next = recordReading({ date: logDate, pages, ayahs, minutes });
        if (!next) { flash('تعذّر حفظ القراءة — جرّب مرة أخرى'); return; }
        try { dispatchDataChanged('habits'); } catch (_) {}
        setLogPages(''); setLogAyahs(''); setLogMinutes('');
        refreshHabits();
        flash(`تم تسجيل قراءتك — أحسنت!${logDate === todayStr() ? ' سلسلتك الآن ' + fmt(currentStreak(next.log)) + ' يوم' : ''}`);
    };

    const handleGoal = () => {
        const amount = Math.max(1, Math.floor(Number(goalAmount) || 0));
        if (!amount) { flash('اكتب مقدار الهدف اليومي'); return; }
        const next = saveGoal(goalType, amount);
        if (!next) { flash('تعذّر حفظ الهدف'); return; }
        try { dispatchDataChanged('habits'); } catch (_) {}
        refreshHabits();
        flash(`تم حفظ هدفك اليومي: ${fmt(amount)} ${unitLabel(goalType)} كل يوم`);
    };

    return (
        <div>
            <div className="stat-grid" style={{ marginBottom: 16 }}>
                <div className="stat">
                    <div className="stat-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><Flame size={18} /></div>
                    <div className="stat-num" style={{ color: 'var(--accent)' }}>{fmt(streak)} يوم</div>
                    <div className="stat-label">سلسلتك الحالية — أيام قراءة متتالية</div>
                </div>
                <div className="stat">
                    <div className="stat-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><Medal size={18} /></div>
                    <div className="stat-num">{fmt(best)} يوم</div>
                    <div className="stat-label">أطول سلسلة وصلت إليها</div>
                </div>
                <div className="stat">
                    <div className="stat-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><Sparkles size={18} /></div>
                    <div className="stat-num">المستوى {fmt(level.level)} — {level.name}</div>
                    <div className="stat-label">
                        {level.nextName
                            ? `قرأت ${fmt(all.ayahs)} آية — بقي ${fmt(level.nextMin - all.ayahs)} آية للمستوى التالي (${level.nextName})`
                            : `قرأت ${fmt(all.ayahs)} آية — وصلت لأعلى مستوى`}
                    </div>
                    {level.nextName ? (
                        <div className="progress" style={{ marginTop: 8 }}><div style={{ width: `${Math.round(level.progress * 100)}%` }} /></div>
                    ) : null}
                </div>
                <div className="stat">
                    <div className="stat-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><BookOpenCheck size={18} /></div>
                    <div className="stat-num">{fmt(all.ayahs)} آية</div>
                    <div className="stat-label">إجمالي ما قرأت — {fmt(all.pages)} صفحة · {fmt(all.minutes)} دقيقة · {fmt(all.days)} يوم قراءة</div>
                </div>
            </div>

            <div className="grid grid-2" style={{ marginBottom: 16 }}>
                <div className="card" style={{ padding: '20px 22px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <Target size={18} color="var(--accent)" />
                        <b style={{ fontSize: 15 }}>هدف اليوم — {fmt(progress.target)} {unitLabel(progress.type)}</b>
                        {progress.met ? <span className="badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>أنجزت هدف اليوم</span> : null}
                    </div>
                    <div className="text-muted" style={{ fontSize: 12.5, marginBottom: 12 }}>
                        قرأت اليوم {fmt(todayTotal.pages)} صفحة · {fmt(todayTotal.ayahs)} آية · {fmt(todayTotal.minutes)} دقيقة
                    </div>
                    <div className="progress"><div style={{ width: `${progress.pct}%` }} /></div>
                    <div className="text-muted" style={{ fontSize: 12, marginTop: 8 }}>{fmt(progress.done)} / {fmt(progress.target)} {unitLabel(progress.type)} ({fmt(progress.pct)}٪)</div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap', alignItems: 'end' }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            الهدف اليومي
                            <select className="select" value={goalType} onChange={(e) => setGoalType(e.target.value)} style={{ width: 110 }}>
                                {GOAL_TYPES.map((g) => (<option key={g.id} value={g.id}>{g.label}</option>))}
                            </select>
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            المقدار
                            <input className="input" type="number" min="1" value={goalAmount} onChange={(e) => setGoalAmount(e.target.value)} style={{ width: 90 }} />
                        </label>
                        <button className="btn btn-primary btn-sm" onClick={handleGoal}><Check size={15} /> حفظ الهدف</button>
                    </div>
                    <p className="text-muted" style={{ fontSize: 11.5, marginTop: 12, lineHeight: 1.9 }}>
                        قراءة الورد تُسجَّل هنا تلقائياً عند إتمامه من صفحة الختمة أو الورد الحالي أو المصحف — ويمكنك أيضاً تسجيل أي قراءة يدوياً أدناه.
                    </p>
                </div>

                <div className="card" style={{ padding: '20px 22px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                        <CalendarDays size={18} color="var(--accent)" />
                        <b style={{ fontSize: 15 }}>سجّل قراءة</b>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            التاريخ
                            <input className="input" type="date" value={logDate} max={todayStr()} onChange={(e) => setLogDate(e.target.value)} />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            صفحات
                            <input className="input" type="number" min="0" value={logPages} placeholder="0" onChange={(e) => setLogPages(e.target.value)} style={{ width: 80 }} />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            آيات
                            <input className="input" type="number" min="0" value={logAyahs} placeholder="0" onChange={(e) => setLogAyahs(e.target.value)} style={{ width: 80 }} />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            دقائق
                            <input className="input" type="number" min="0" value={logMinutes} placeholder="0" onChange={(e) => setLogMinutes(e.target.value)} style={{ width: 80 }} />
                        </label>
                        <button className="btn btn-gold btn-sm" onClick={handleLog}><Plus size={15} /> سجّل</button>
                    </div>
                    <p className="text-muted" style={{ fontSize: 11.5, marginTop: 12, lineHeight: 1.9 }}>
                        يمكنك تسجيل قراءة يوم سابق فاتك تسجيله — السلسلة تُحسب من الأيام المسجلة.
                    </p>
                </div>
            </div>

            <div className="card" style={{ padding: '20px 22px', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <TrendingUp size={18} color="var(--accent)" />
                    <b style={{ fontSize: 15 }}>آخر 7 أيام — صفحات كل يوم</b>
                </div>
                <div style={{ display: 'flex', alignItems: 'end', gap: 10, height: 110 }}>
                    {weekSeries.map((d) => (
                        <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 800, color: d.pages ? 'var(--accent)' : 'var(--muted)' }}>{d.pages ? fmt(d.pages) : '—'}</span>
                            <div style={{ width: '100%', maxWidth: 44, height: Math.max(4, Math.round((d.pages / weekMaxPages) * 72)), borderRadius: 6, background: d.pages ? 'linear-gradient(180deg, var(--accent), var(--accent-2))' : 'var(--surface-3)' }} />
                            <span className="text-muted" style={{ fontSize: 11, fontWeight: 700 }}>
                                {new Date(`${d.date}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'short' })}
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            <div className="stat-grid">
                <div className="stat">
                    <div className="stat-num">{fmt(todayTotal.pages)} صفحة</div>
                    <div className="stat-label">اليوم — {fmt(todayTotal.ayahs)} آية · {fmt(todayTotal.minutes)} دقيقة</div>
                </div>
                <div className="stat">
                    <div className="stat-num">{fmt(week.pages)} صفحة</div>
                    <div className="stat-label">آخر 7 أيام — {fmt(week.ayahs)} آية · {fmt(week.days)} يوم قراءة</div>
                </div>
                <div className="stat">
                    <div className="stat-num">{fmt(month.pages)} صفحة</div>
                    <div className="stat-label">آخر 30 يوماً — {fmt(month.ayahs)} آية · {fmt(month.days)} يوم قراءة</div>
                </div>
                <div className="stat">
                    <div className="stat-num">{fmt(all.pages)} صفحة</div>
                    <div className="stat-label">كل الأيام — {fmt(all.ayahs)} آية · {fmt(all.minutes)} دقيقة</div>
                </div>
            </div>
        </div>
    );
}

/* ================= دفتر التدبر ================= */

function JournalTab({ journal, hiddenJournal, quran, surahName, flash, refreshJournal }) {
    const [surah, setSurah] = useState(2);
    const [ayah, setAyah] = useState(255);
    const [text, setText] = useState('');
    const [editingId, setEditingId] = useState('');
    const [editText, setEditText] = useState('');
    const [showHidden, setShowHidden] = useState(false);

    const note = getNote(surah, ayah);

    const handleAdd = () => {
        const n = Math.max(1, Math.min(286, Math.floor(Number(ayah) || 0)));
        if (!n) { flash('اكتب رقم الآية'); return; }
        if (!text.trim()) { flash('اكتب تأملك أولاً'); return; }
        const entry = addJournalEntry(surah, n, text.trim());
        if (!entry) { flash('تعذّر حفظ التأمل — جرّب مرة أخرى'); return; }
        setText('');
        refreshJournal();
        flash(`تم حفظ تأملك على ${surahName(surah)} — آية ${fmt(n)}`);
    };

    const startEdit = (entry) => { setEditingId(entry.id); setEditText(entry.text); };
    const saveEdit = (entry) => {
        if (!editText.trim()) { flash('التأمل لا يكون فارغاً — أخفِه بدلاً من مسحه'); return; }
        if (!updateJournalEntry(entry.id, editText.trim())) { flash('تعذّر حفظ التعديل'); return; }
        setEditingId('');
        refreshJournal();
        flash('تم حفظ التعديل');
    };

    return (
        <div>
            <div className="card" style={{ padding: '20px 22px', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <NotebookPen size={18} color="var(--accent)" />
                    <b style={{ fontSize: 15 }}>اكتب تأملاً بعد قراءتك</b>
                </div>
                <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.9, marginBottom: 14 }}>
                    التأمل مرتبط بالآية التي قرأتها — يُحفظ مع ملاحظاتك على الآيات في نفس المكان، في جهازك فقط.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end', marginBottom: 10 }}>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        السورة
                        {quran.length ? (
                            <select className="select" value={surah} onChange={(e) => setSurah(Number(e.target.value))} style={{ width: 190 }}>
                                {quran.map((s) => (<option key={s.Number} value={s.Number}>{s.Number} — {s.Name}</option>))}
                            </select>
                        ) : (
                            <input className="input" type="number" min="1" max="114" value={surah} onChange={(e) => setSurah(Number(e.target.value))} style={{ width: 90 }} />
                        )}
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        رقم الآية
                        <input className="input" type="number" min="1" max="286" value={ayah} onChange={(e) => setAyah(e.target.value)} style={{ width: 90 }} />
                    </label>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/quran/${surah}`)}>
                        <BookOpenCheck size={15} /> افتح في المصحف
                    </button>
                </div>
                {note ? (
                    <div style={{ fontSize: 12.5, background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 14px', marginBottom: 10, lineHeight: 1.9 }}>
                        <b>ملاحظتك على هذه الآية:</b> {note}
                    </div>
                ) : null}
                <textarea
                    className="input"
                    rows={4}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="ماذا فهمت من هذه الآية؟ ماذا غيّرت فيك؟ اكتب تأملك هنا…"
                    style={{ width: '100%', resize: 'vertical', lineHeight: 2 }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                    <span className="text-muted" style={{ fontSize: 11.5 }}>{fmt(text.length)} / 5000 حرف</span>
                    <button className="btn btn-primary" onClick={handleAdd}><Plus size={16} /> احفظ التأمل</button>
                </div>
            </div>

            {journal.length === 0 ? (
                <div className="card" style={{ padding: '34px 26px', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>لا تأملات بعد</div>
                    <p className="text-muted" style={{ lineHeight: 2 }}>اقرأ وردك، ثم اكتب أول تأمل — سيظهر هنا مرتباً بالأحدث.</p>
                </div>
            ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                    {journal.map((entry) => (
                        <div key={entry.id} className="card" style={{ padding: '16px 20px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <b style={{ fontSize: 14 }}>{surahName(entry.surah)} — آية {fmt(entry.ayah)}</b>
                                    <span className="text-muted" style={{ fontSize: 11.5, fontWeight: 700 }}>{fmtDate(new Date(entry.at).toISOString().slice(0, 10))}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <button className="btn btn-ghost btn-sm" title="افتح الآية في المصحف" onClick={() => navigate(`/quran/${entry.surah}`)}>
                                        <BookOpenCheck size={14} /> المصحف
                                    </button>
                                    {editingId === entry.id ? (
                                        <>
                                            <button className="btn btn-primary btn-sm" onClick={() => saveEdit(entry)}><Check size={14} /> حفظ</button>
                                            <button className="btn btn-ghost btn-sm" onClick={() => setEditingId('')}><X size={14} /> إلغاء</button>
                                        </>
                                    ) : (
                                        <button className="btn btn-ghost btn-sm" title="تعديل" onClick={() => startEdit(entry)}><Pencil size={14} /> تعديل</button>
                                    )}
                                    <button className="btn btn-ghost btn-sm" title="إخفاء (يظهر في «مخفية» ويمكن استعادته)" onClick={() => { setJournalHidden(entry.id, true); refreshJournal(); flash('تم إخفاء التأمل — تجده في «مخفية» بالأسفل'); }}>
                                        <EyeOff size={14} /> إخفاء
                                    </button>
                                </div>
                            </div>
                            {editingId === entry.id ? (
                                <textarea className="input" rows={4} value={editText} onChange={(e) => setEditText(e.target.value)} style={{ width: '100%', resize: 'vertical', lineHeight: 2 }} />
                            ) : (
                                <div style={{ lineHeight: 2.1, fontSize: 14, whiteSpace: 'pre-wrap' }}>{entry.text}</div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {hiddenJournal.length > 0 ? (
                <div style={{ marginTop: 18 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setShowHidden((v) => !v)}>
                        <EyeOff size={14} /> تأملات مخفية ({fmt(hiddenJournal.length)}) {showHidden ? '— إخفاء' : '— عرض'}
                    </button>
                    {showHidden ? (
                        <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                            {hiddenJournal.map((entry) => (
                                <div key={entry.id} className="card" style={{ padding: '14px 18px', opacity: 0.75 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                        <b style={{ fontSize: 13.5 }}>{surahName(entry.surah)} — آية {fmt(entry.ayah)}</b>
                                        <button className="btn btn-ghost btn-sm" onClick={() => { setJournalHidden(entry.id, false); refreshJournal(); flash('تمت استعادة التأمل'); }}>
                                            <Eye size={14} /> استعادة
                                        </button>
                                    </div>
                                    <div style={{ lineHeight: 2, fontSize: 13.5, marginTop: 6 }}>{entry.text}</div>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

/* ================= التحديات واللوحة الخاصة ================= */

function ChallengesTab({ challenges, habits, flash, refreshChallenges }) {
    const [name, setName] = useState('');
    const [kind, setKind] = useState('daily');
    const [unit, setUnit] = useState('pages');
    const [amount, setAmount] = useState('10');
    const [duration, setDuration] = useState('7');
    const [startDate, setStartDate] = useState(todayStr());
    const [memberNames, setMemberNames] = useState({});
    const [progressInputs, setProgressInputs] = useState({});
    const [importText, setImportText] = useState('');
    const [showImport, setShowImport] = useState(false);
    const [showHidden, setShowHidden] = useState(false);
    const [copiedId, setCopiedId] = useState('');

    const active = listChallenges(challenges);
    const hidden = listHiddenChallenges(challenges);

    const save = (next) => {
        if (!saveChallenges(next)) { flash('تعذّر حفظ التحديات'); return false; }
        try { dispatchDataChanged('challenges'); } catch (_) {}
        refreshChallenges();
        return true;
    };

    const handleCreate = () => {
        if (!name.trim()) { flash('اكتب اسماً للتحدي — مثلاً: تحدي العائلة في رمضان'); return; }
        const next = createChallenge(challenges, {
            name: name.trim(), kind, unit,
            amount: Math.max(1, Math.floor(Number(amount) || 0)),
            durationDays: Math.max(1, Math.min(365, Math.floor(Number(duration) || 7))),
            startDate,
        });
        if (!save(next)) return;
        setName(''); setAmount('10'); setDuration('7');
        flash(`تم إنشاء التحدي «${name.trim()}» — أضف أهلك وأصدقاءك بالاسم وسيظهر ترتيبكم في اللوحة`);
    };

    const handleImport = () => {
        const { challenge, error } = parseChallengeJSON(importText);
        if (error || !challenge) { flash(error || 'تعذّر استيراد التحدي'); return; }
        if (challenges.challenges.some((c) => c.id === challenge.id)) { flash('هذا التحدي موجود لديك بالفعل'); return; }
        const next = { ...challenges, challenges: [challenge, ...challenges.challenges], updatedAt: Date.now() };
        if (!save(next)) return;
        setImportText(''); setShowImport(false);
        flash(`تم استيراد التحدي «${challenge.name}»`);
    };

    const copyChallenge = async (challenge) => {
        const ok = await copyText(exportChallengeJSON(challenge));
        if (ok) { setCopiedId(challenge.id); setTimeout(() => setCopiedId(''), 1500); flash('تم نسخ نص التحدي — أرسله لمن تريد مشاركته معه'); }
        else flash('تعذّر النسخ');
    };

    return (
        <div>
            <div className="card" style={{ padding: '20px 22px', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <Trophy size={18} color="var(--accent)" />
                    <b style={{ fontSize: 15 }}>أنشئ تحدي قراءة</b>
                </div>
                <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.9, marginBottom: 14 }}>
                    تحدٍّ جماعي مع أهلك وأصدقائك — لوحة خاصة بكم وحدكم، لا تُنشر في أي مكان عام.
                    تقدّمك أنت يُحسب تلقائياً من سجل قراءتك، وتقدّم الآخرين تسجّله أنت (أو يستوردونه هم بنفس الطريقة).
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        اسم التحدي
                        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="تحدي العائلة" style={{ width: 180 }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        النوع
                        <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                            {CHALLENGE_KINDS.map((k) => (<option key={k.id} value={k.id}>{k.id === 'daily' ? 'يومي — مقدار كل يوم' : 'إجمالي — مقدار حتى النهاية'}</option>))}
                        </select>
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        الوحدة
                        <select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}>
                            {CHALLENGE_UNITS.map((u) => (<option key={u.id} value={u.id}>{u.label}</option>))}
                        </select>
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        المقدار
                        <input className="input" type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 80 }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        المدة (أيام)
                        <input className="input" type="number" min="1" max="365" value={duration} onChange={(e) => setDuration(e.target.value)} style={{ width: 80 }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        يبدأ في
                        <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                    </label>
                    <button className="btn btn-primary" onClick={handleCreate}><Plus size={16} /> إنشاء التحدي</button>
                    <button className="btn btn-ghost" onClick={() => setShowImport((v) => !v)}><Upload size={15} /> استيراد تحدي</button>
                </div>
                {showImport ? (
                    <div style={{ marginTop: 14 }}>
                        <textarea className="input" rows={4} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="الصق هنا نص التحدي (JSON) الذي أرسله لك أحد أفراد عائلتك…" style={{ width: '100%', resize: 'vertical' }} />
                        <div style={{ marginTop: 8 }}>
                            <button className="btn btn-gold btn-sm" onClick={handleImport}><Check size={15} /> استيراد</button>
                        </div>
                    </div>
                ) : null}
            </div>

            {active.length === 0 ? (
                <div className="card" style={{ padding: '34px 26px', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>لا تحديات بعد</div>
                    <p className="text-muted" style={{ lineHeight: 2 }}>أنشئ أول تحدي مع عائلتك — مثلاً: حزب كل يوم لمدة أسبوع.</p>
                </div>
            ) : (
                <div style={{ display: 'grid', gap: 14 }}>
                    {active.map((challenge) => {
                        const board = leaderboard(challenge, habits.log);
                        const status = challengeStatus(challenge);
                        const target = targetTotal(challenge);
                        const statusLabel = status === 'active' ? 'جارٍ الآن' : status === 'upcoming' ? `يبدأ ${fmtDate(challenge.startDate)}` : 'انتهى';
                        return (
                            <div key={challenge.id} className="card" style={{ padding: '20px 22px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
                                    <div>
                                        <b style={{ fontSize: 15.5 }}>{challenge.name}</b>
                                        <span className="badge" style={{ marginInlineStart: 8, background: status === 'active' ? 'var(--accent-soft)' : 'var(--surface-2)', color: status === 'active' ? 'var(--accent)' : 'var(--muted)' }}>{statusLabel}</span>
                                    </div>
                                    <div style={{ display: 'flex', gap: 6 }}>
                                        <button className="btn btn-ghost btn-sm" onClick={() => copyChallenge(challenge)}>
                                            <Copy size={14} /> {copiedId === challenge.id ? 'تم النسخ' : 'نسخ للمشاركة'}
                                        </button>
                                        <button className="btn btn-ghost btn-sm" onClick={() => { if (save(setChallengeHidden(challenges, challenge.id, true))) flash('تم إخفاء التحدي — تجده في «مخفية» بالأسفل'); }}>
                                            <EyeOff size={14} /> إخفاء
                                        </button>
                                    </div>
                                </div>
                                <p className="text-muted" style={{ fontSize: 12.5, marginBottom: 14 }}>
                                    {challenge.kind === 'daily' ? `${fmt(challenge.amount)} ${unitLabel(challenge.unit)} كل يوم` : `${fmt(challenge.amount)} ${unitLabel(challenge.unit)} إجمالاً`}
                                    {' · '}{fmt(challenge.durationDays)} يوم · من {fmtDate(challenge.startDate)} إلى {fmtDate(challenge.endDate)}
                                    {' · '}الهدف الكلي لكل مشارك: {fmt(target)} {unitLabel(challenge.unit)}
                                </p>

                                <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                                    {board.map((row) => (
                                        <div key={row.member.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: row.isMe ? 'var(--accent-soft)' : 'var(--surface-2)', border: row.isMe ? '1px solid var(--accent)' : '1px solid var(--border)' }}>
                                            <span style={{ width: 26, textAlign: 'center', fontWeight: 900, fontSize: 15, color: row.rank === 1 ? 'var(--accent)' : 'var(--muted)' }}>
                                                {row.rank === 1 ? <Medal size={17} color="var(--accent)" /> : fmt(row.rank)}
                                            </span>
                                            <span style={{ fontWeight: 800, fontSize: 13.5, minWidth: 70 }}>{row.member.name}{row.isMe ? ' (أنت)' : ''}</span>
                                            <span className="text-muted" style={{ fontSize: 11.5, fontWeight: 700 }}>{row.auto ? 'يُحسب تلقائياً من سجل قراءتك' : 'تقدّم مسجَّل'}</span>
                                            <div className="grow" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <div className="progress" style={{ flex: 1 }}><div style={{ width: `${row.pct}%` }} /></div>
                                                <b style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{fmt(row.total)} / {fmt(row.target)} ({fmt(row.pct)}٪)</b>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
                                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                                        أضف فرداً من العائلة / صديقاً
                                        <span style={{ display: 'flex', gap: 6 }}>
                                            <input
                                                className="input"
                                                value={memberNames[challenge.id] || ''}
                                                onChange={(e) => setMemberNames((m) => ({ ...m, [challenge.id]: e.target.value }))}
                                                placeholder="الاسم"
                                                style={{ width: 140 }}
                                            />
                                            <button
                                                className="btn btn-ghost btn-sm"
                                                onClick={() => {
                                                    const n = (memberNames[challenge.id] || '').trim();
                                                    if (!n) { flash('اكتب اسم العضو أولاً'); return; }
                                                    if (save(addMember(challenges, challenge.id, n))) {
                                                        setMemberNames((m) => ({ ...m, [challenge.id]: '' }));
                                                        flash(`تمت إضافة ${n} إلى التحدي`);
                                                    }
                                                }}
                                            >
                                                <Plus size={14} /> إضافة
                                            </button>
                                        </span>
                                    </label>
                                </div>

                                {challenge.members.filter((m) => !m.isMe).length > 0 ? (
                                    <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                                        {challenge.members.filter((m) => !m.isMe).map((m) => {
                                            const key = `${challenge.id}:${m.id}`;
                                            const current = (challenge.progress[m.id] && challenge.progress[m.id][challenge.unit]) || 0;
                                            return (
                                                <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
                                                    <Users size={14} color="var(--muted)" />
                                                    <b>{m.name}</b>
                                                    <span className="text-muted">تقدّمه حتى الآن: {fmt(current)} {unitLabel(challenge.unit)}</span>
                                                    <input
                                                        className="input"
                                                        type="number" min="0"
                                                        value={progressInputs[key] ?? String(current)}
                                                        onChange={(e) => setProgressInputs((p) => ({ ...p, [key]: e.target.value }))}
                                                        style={{ width: 90 }}
                                                    />
                                                    <button
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={() => {
                                                            const v = Math.max(0, Math.floor(Number(progressInputs[key] ?? current) || 0));
                                                            const patch = { pages: 0, ayahs: 0, minutes: 0, [challenge.unit]: v };
                                                            if (save(setMemberProgress(challenges, challenge.id, m.id, patch))) flash(`تم تحديث تقدّم ${m.name}: ${fmt(v)} ${unitLabel(challenge.unit)}`);
                                                        }}
                                                    >
                                                        <Check size={14} /> حفظ التقدّم
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-sm"
                                                        title="إزالة العضو من التحدي"
                                                        onClick={() => { if (save(removeMember(challenges, challenge.id, m.id))) flash(`تمت إزالة ${m.name} من التحدي`); }}
                                                    >
                                                        <X size={14} /> إزالة
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            )}

            {hidden.length > 0 ? (
                <div style={{ marginTop: 18 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setShowHidden((v) => !v)}>
                        <EyeOff size={14} /> تحديات مخفية ({fmt(hidden.length)}) {showHidden ? '— إخفاء' : '— عرض'}
                    </button>
                    {showHidden ? (
                        <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                            {hidden.map((c) => (
                                <div key={c.id} className="card" style={{ padding: '14px 18px', opacity: 0.75, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <b style={{ fontSize: 13.5 }}>{c.name}</b>
                                    <button className="btn btn-ghost btn-sm" onClick={() => { if (save(setChallengeHidden(challenges, c.id, false))) flash('تمت استعادة التحدي'); }}>
                                        <Eye size={14} /> استعادة
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}

            <p className="text-muted" style={{ fontSize: 12, marginTop: 18, lineHeight: 2, textAlign: 'center' }}>
                <Users size={13} style={{ verticalAlign: -2 }} /> اللوحة خاصة بعائلتك وأصدقائك فقط — لا يراها أحد غير من تشاركهم نص التحدي بنفسك.
            </p>
        </div>
    );
}

/* ================= البث المباشر من الحرمين ================= */

function LiveTab({ flash }) {
    const [loaded, setLoaded] = useState({});
    const streams = allStreams();

    return (
        <div>
            <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 2, marginBottom: 16 }}>
                بث حي من الحرمين الشريفين على مدار الساعة — من القناتين الرسميتين لهيئة الإذاعة والتلفزيون السعودية.
                يحتاج اتصالاً بالإنترنت أثناء المشاهدة. اضغط على أي بث لتشغيله؛ وإن لم يعمل المشغّل المضمّن، استخدم زر «شاهد على يوتيوب».
            </p>
            <div className="grid grid-2">
                {streams.map((s) => (
                    <div key={s.id} className="card" style={{ padding: '16px 18px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#e5484d', display: 'inline-block' }} />
                            <b style={{ fontSize: 15 }}>{s.name} — {s.place}</b>
                        </div>
                        <div className="text-muted" style={{ fontSize: 12, marginBottom: 12 }}>
                            {s.channel} · {s.source}
                        </div>
                        {loaded[s.id] ? (
                            <iframe
                                key={s.embedUrl}
                                src={s.embedUrl}
                                title={`بث مباشر — ${s.name}`}
                                style={{ width: '100%', aspectRatio: '16 / 9', border: 0, borderRadius: 12, background: '#000' }}
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                            />
                        ) : (
                            <button
                                onClick={() => setLoaded((l) => ({ ...l, [s.id]: true }))}
                                style={{ width: '100%', aspectRatio: '16 / 9', border: '1px solid var(--border)', borderRadius: 12, background: 'linear-gradient(160deg, var(--surface-2), var(--surface))', cursor: 'pointer', display: 'grid', placeItems: 'center', gap: 0 }}
                                aria-label={`تشغيل بث ${s.name}`}
                            >
                                <span style={{ display: 'grid', placeItems: 'center', gap: 8, color: 'var(--accent)' }}>
                                    <span style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--accent-soft)', display: 'grid', placeItems: 'center', border: '1.5px solid var(--accent)' }}>
                                        <Play size={26} style={{ marginInlineStart: 3 }} />
                                    </span>
                                    <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>اضغط لتشغيل البث المباشر</span>
                                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>بث حي · {s.channel}</span>
                                </span>
                            </button>
                        )}
                        <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(s.watchUrl)}>
                                <ExternalLink size={14} /> شاهد على يوتيوب
                            </button>
                            {loaded[s.id] ? (
                                <button className="btn btn-ghost btn-sm" onClick={() => setLoaded((l) => ({ ...l, [s.id]: false }))}>
                                    <X size={14} /> إيقاف البث
                                </button>
                            ) : null}
                            <span className="text-muted" style={{ fontSize: 11.5, marginInlineStart: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Clock size={12} /> مباشر 24/7
                            </span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
