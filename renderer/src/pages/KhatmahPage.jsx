import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Check, Clock, Users, Copy, Upload, Plus, Minus, X, RotateCcw, CalendarDays, Flame, Trash2, ChevronLeft } from 'lucide-react';
import {
    TOTAL_PAGES, TOTAL_JUZ, DURATIONS, DAILY_AMOUNTS,
    createPlan, dailyTarget, effectiveDailyTarget, daysLeft, surahOfPage,
    pagesRead, percentComplete, remainingPages, remainingDays,
    todaysWird, markPagesRead, rolloverDay, setReminder, juzOfPage, juzPages,
    dailyAmountById, amountForDuration,
    createGroup, juzStatus, assignJuz, unassignJuz, markJuzDone, markJuzUndone,
    groupPercent, groupDoneCount, memberOfJuz,
    exportGroupJSON, parseGroupJSON, copyText,
    loadState, saveState, todayStr,
} from '../lib/khatmah';
import * as bridge from '../lib/bridge';
import { dispatchDataChanged } from '../lib/sync';
import { recordWirdDone } from '../lib/habits';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

export default function KhatmahPage() {
    const [state, setState] = useState(() => loadState());
    // --- two-step creation wizard (Rukn 1.1) ---
    const [step, setStep] = useState(1);
    const [startChoice, setStartChoice] = useState('begin'); // 'begin' | 'juz'
    const [startJuz, setStartJuz] = useState(1);
    const [wizardMode, setWizardMode] = useState('duration'); // 'duration' | 'amount'
    const [wizardDays, setWizardDays] = useState(30);
    const [amountUnit, setAmountUnit] = useState('juz'); // 'rub' | 'hizb' | 'juz'
    const [amountCount, setAmountCount] = useState(1);
    const [amountPreset, setAmountPreset] = useState(''); // preset id from DAILY_AMOUNTS, or ''
    const [planName, setPlanName] = useState('ختمتي');
    const [msg, setMsg] = useState('');
    const [groupName, setGroupName] = useState('');
    const [memberName, setMemberName] = useState('');
    const [memberJuz, setMemberJuz] = useState(1);
    const [importText, setImportText] = useState('');
    const [showImport, setShowImport] = useState(false);
    const [reminderTime, setReminderTime] = useState('');
    const [reminderEnabled, setReminderEnabled] = useState(false);
    const [reminderBanner, setReminderBanner] = useState(false);
    const [reminderFiredFor, setReminderFiredFor] = useState('');
    const isFriday = new Date().getDay() === 5;

    const plan = state.plan;

    useEffect(() => { saveState(state); try { dispatchDataChanged('khatmah'); } catch (_) {} }, [state]);
    /* Rukn 1.1.13: mirror the plan to disk whenever it is saved, so the
     * background schedule can remind about today's wird even when the
     * app is closed. Best-effort: the bridge is absent in plain-browser
     * dev, and the in-app banner still works without it. */
    useEffect(() => {
        try {
            const p = bridge.khatmah && bridge.khatmah.mirror
                ? bridge.khatmah.mirror(state.plan)
                : null;
            if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) { /* mirror is best-effort */ }
        /* Rukn 1.1.13: also report the reminder to the main process so
         * its tray-mode timer is armed (the mirror alone only feeds the
         * fully-closed helper schedule). Same source data, both paths. */
        try {
            const pl = state.plan;
            if (bridge.wird && bridge.wird.reportReminder) {
                const r = bridge.wird.reportReminder({
                    enabled: Boolean(pl && pl.reminderEnabled),
                    time: (pl && pl.reminderTime) || '',
                    doneToday: Boolean(pl && (pl.pagesReadToday || 0) > 0 && pl.lastReadDate === todayStr()),
                    date: todayStr(),
                });
                if (r && typeof r.catch === 'function') r.catch(() => {});
            }
        } catch (_) { /* best-effort */ }
    }, [state]);

    // Wird reminder that fires in-app: when the clock reaches the chosen
    // reminder time and today's wird is not done yet, show a banner.
    useEffect(() => {
        if (!plan || !plan.reminderEnabled || !plan.reminderTime) return undefined;
        const check = () => {
            const now = new Date();
            const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
            const key = `${todayStr()}:${plan.reminderTime}`;
            if (hhmm === plan.reminderTime && (plan.pagesReadToday || 0) <= 0 && reminderFiredFor !== key) {
                setReminderFiredFor(key);
                setReminderBanner(true);
            }
        };
        check();
        const id = setInterval(check, 30000);
        return () => clearInterval(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [plan?.id, plan?.reminderEnabled, plan?.reminderTime, plan?.pagesReadToday, reminderFiredFor]);

    // New day: reset today's counter when the page opens on a new date.
    useEffect(() => {
        setState((s) => (s.plan ? { ...s, plan: rolloverDay(s.plan) } : s));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (plan) {
            setReminderTime(plan.reminderTime || '');
            setReminderEnabled(Boolean(plan.reminderEnabled));
        }
    }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    // --- wizard calculations (live, two-way) ---
    // Pages this khatmah will cover, from the chosen start point to the end.
    const wizardSpan = startChoice === 'juz' ? TOTAL_PAGES - juzPages(startJuz).start + 1 : TOTAL_PAGES;
    // Rub' units of the chosen daily amount: a preset (جزء وحزب…) wins,
    // otherwise unit × count (e.g. جزء × 1, حزب × 2, ربع × 3).
    const UNIT_RUB = { rub: 1, hizb: 4, juz: 8 };
    const UNIT_LABEL = { rub: 'ربع', hizb: 'حزب', juz: 'جزء' };
    const wizardRubUnits = amountPreset
        ? (dailyAmountById(amountPreset)?.rubUnits || 0)
        : (UNIT_RUB[amountUnit] || 8) * amountCount;
    // The named amount matching the choice (preset wins; otherwise the
    // preset whose rub' count matches, preferring the chosen unit's name).
    // Null for combos with no preset name (e.g. 3 أرباع) — the plan is
    // still created from the computed finish days.
    const wizardAmount = useMemo(() => {
        if (amountPreset) return dailyAmountById(amountPreset);
        const byRub = DAILY_AMOUNTS.filter((a) => a.rubUnits === wizardRubUnits);
        if (!byRub.length) return null;
        const prefer = { rub: 'rub', hizb: amountCount === 2 ? 'hizb2' : 'hizb', juz: amountCount === 2 ? 'juz2' : 'juz' }[amountUnit];
        return byRub.find((a) => a.id === prefer) || byRub[0];
    }, [amountPreset, wizardRubUnits, amountUnit, amountCount]);
    const amountLabel = wizardAmount
        ? wizardAmount.label
        : `${UNIT_LABEL[amountUnit]} × ${fmt(amountCount)}`;
    // Duration mode: days chosen -> daily pages + nearest named amount.
    // Amount mode: amount chosen -> finish days (auto) + daily pages.
    const wizardCalc = useMemo(() => {
        if (wizardMode === 'duration') {
            const days = Math.min(365, Math.max(1, wizardDays));
            const pagesPerDay = Math.ceil(wizardSpan / days);
            return {
                days, pagesPerDay,
                amount: amountForDuration(days, wizardSpan).amount,
                finishDays: days,
            };
        }
        const days = Math.max(1, Math.ceil(240 / Math.max(1, wizardRubUnits)));
        return {
            days, pagesPerDay: Math.ceil(wizardSpan / days),
            amount: dailyAmountById(amountPreset) || wizardAmount,
            finishDays: days,
        };
    }, [wizardMode, wizardDays, wizardSpan, wizardRubUnits, amountPreset, wizardAmount]);


    const wird = useMemo(() => todaysWird(plan), [plan]);
    const activeGroup = useMemo(
        () => (state.groups || []).find((g) => g.id === state.activeGroupId) || null,
        [state.groups, state.activeGroupId],
    );

    const flash = (text) => {
        setMsg(text);
        setTimeout(() => setMsg(''), 3500);
    };

    const updatePlan = (next) => setState((s) => ({ ...s, plan: next }));
    const updateGroup = (next) => setState((s) => ({
        ...s,
        groups: s.groups.map((g) => (g.id === next.id ? next : g)),
    }));

    const handleCreatePlan = () => {
        const start = startChoice === 'juz' ? { startJuz } : {};
        const next = wizardMode === 'amount' && wizardCalc.amount
            ? createPlan({ dailyAmount: wizardCalc.amount.id, name: planName, ...start })
            : createPlan({ durationDays: wizardCalc.days, name: planName, ...start });
        if (!next || dailyTarget(next) <= 0) { flash('تعذّر إنشاء الختمة — جرّب مرة أخرى'); return; }
        updatePlan(next);
        setStep(1);
        flash(`تم إنشاء الختمة — وردك اليومي ${fmt(dailyTarget(next))} صفحة، وتنتهي خلال ${fmt(next.durationDays)} يوماً`);
    };

    const handleDoneToday = () => {
        if (!plan || wird.done || wird.count <= 0) return;
        updatePlan(markPagesRead(plan, wird.count));
        /* Rukn 1.1.17: a completed wird also counts toward the daily
         * reading goal / streak (habits log). */
        try { recordWirdDone(wird.count); dispatchDataChanged('habits'); } catch (_) {}
        flash(plan.completed || plan.currentPage + wird.count > TOTAL_PAGES
            ? 'مبارك! أتممت الختمة'
            : `أحسنت! أنجزت ${fmt(wird.count)} صفحة اليوم`);
    };

    const handleResetPlan = () => {
        if (!window.confirm('هل تريد حذف الختمة الحالية والبدء من جديد؟')) return;
        updatePlan(null);
        setStep(1);
        flash('تم حذف الختمة');
    };

    const handleSaveReminder = () => {
        if (!plan) return;
        updatePlan(setReminder(plan, { time: reminderTime, enabled: reminderEnabled }));
        flash(reminderEnabled && reminderTime ? `تم حفظ التذكير الساعة ${reminderTime}` : 'تم حفظ إعداد التذكير');
    };

    const handleCreateGroup = () => {
        const name = groupName.trim();
        if (!name) { flash('اكتب اسم الختمة الجماعية'); return; }
        const g = createGroup(name);
        setState((s) => ({ ...s, groups: [...(s.groups || []), g], activeGroupId: g.id }));
        setGroupName('');
        flash('تم إنشاء الختمة الجماعية');
    };

    const handleAssign = () => {
        if (!activeGroup) return;
        const { group, error } = assignJuz(activeGroup, memberJuz, memberName);
        if (error) { flash(error); return; }
        updateGroup(group);
        setMemberName('');
        flash(`تم حجز الجزء ${memberJuz} باسم ${memberName.trim()}`);
    };

    const handleShareWird = async () => {
        if (!plan || wird.done) return;
        const juzPart = wird.juzEnd !== wird.juzStart
            ? `الجزء ${fmt(wird.juzStart)} إلى الجزء ${fmt(wird.juzEnd)}`
            : `الجزء ${fmt(wird.juzStart)}`;
        const text = `وردي اليوم من تطبيق رُكن\nمن صفحة ${fmt(wird.start)} إلى صفحة ${fmt(wird.end)} — ${juzPart} (${fmt(wird.count)} صفحة)`;
        const ok = await copyText(text);
        flash(ok ? 'تم نسخ الورد — شاركه مع من تحب' : 'تعذر النسخ، جرّب مرة أخرى');
    };

    const handleExportGroup = async () => {
        if (!activeGroup) return;
        const ok = await copyText(exportGroupJSON(activeGroup));
        flash(ok ? 'تم نسخ الختمة — أرسلها لأعضاء المجموعة' : 'تعذر النسخ، جرّب مرة أخرى');
    };

    const handleImportGroup = () => {
        const { group, error } = parseGroupJSON(importText);
        if (error || !group) { flash(error || 'تعذر الاستيراد'); return; }
        setState((s) => {
            const exists = (s.groups || []).some((g) => g.id === group.id);
            const groups = exists
                ? s.groups.map((g) => (g.id === group.id ? group : g))
                : [...(s.groups || []), group];
            return { ...s, groups, activeGroupId: group.id };
        });
        setImportText('');
        setShowImport(false);
        flash('تم استيراد الختمة الجماعية');
    };

    const juzRange = (juz) => {
        const r = juzPages(juz);
        return `ص ${fmt(r.start)} - ${fmt(r.end)}`;
    };

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> الختمة</h1>
                <p className="page-sub">اختر مدة الختمة، واقرأ وردك اليومي، وتابع تقدمك — وشارك ختمة جماعية مع أهلك وأصدقائك</p>
            </div>

            {msg ? <div className="card" style={{ padding: '10px 16px', marginBottom: 16, borderColor: 'var(--accent-border)' }}>{msg}</div> : null}

            {reminderBanner && plan && !wird.done ? (
                <div className="card" style={{ padding: '14px 18px', marginBottom: 16, borderColor: 'var(--gold)', background: 'var(--gold-soft)' }}>
                    <div className="row" style={{ gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800 }}><Clock size={16} color="var(--gold)" /> حان وقت ورد اليوم — من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)}</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => setReminderBanner(false)}>إغلاق</button>
                    </div>
                </div>
            ) : null}

            {isFriday ? (
                <div className="card" style={{ padding: '14px 18px', marginBottom: 16 }}>
                    <div className="row" style={{ gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800 }}>اليوم الجمعة — لا تنسَ قراءة سورة الكهف</span>
                        <button className="btn btn-primary btn-sm" onClick={() => { window.location.hash = '#/quran/18'; }}>
                            <BookOpenCheck size={14} /> اقرأ سورة الكهف
                        </button>
                    </div>
                </div>
            ) : null}

            {/* (1) Create / choose personal khatmah — two-step wizard (Rukn 1.1) */}
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>ختمتي الشخصية</h2>
                {!plan ? (
                    <>
                        <div className="wizard-steps">
                            <div className={`wizard-step ${step === 1 ? 'on' : 'done'}`}>
                                <span className="step-dot">{step > 1 ? <Check size={13} /> : '1'}</span> من أين تبدأ؟
                            </div>
                            <div className={`wizard-line ${step > 1 ? 'done' : ''}`} />
                            <div className={`wizard-step ${step === 2 ? 'on' : ''}`}>
                                <span className="step-dot">2</span> المدة أو الورد اليومي
                            </div>
                        </div>

                        {step === 1 ? (
                            <>
                                <p className="page-sub" style={{ marginBottom: 14, fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
                                    الرجاء تحديد المكان أو الجزء الذي تريد أن تبدأ منه الختمة
                                </p>
                                <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                                    <label style={{ fontWeight: 800, fontSize: 14 }}>البدء من:</label>
                                    <select
                                        className="select" style={{ minWidth: 220 }}
                                        value={startChoice === 'juz' ? `juz-${startJuz}` : 'begin'}
                                        onChange={(e) => {
                                            const v = e.target.value;
                                            if (v === 'begin') setStartChoice('begin');
                                            else { setStartChoice('juz'); setStartJuz(Number(v.replace('juz-', ''))); }
                                        }}
                                    >
                                        <option value="begin">بداية المصحف</option>
                                        {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                                            <option key={j} value={`juz-${j}`}>الجزء {fmt(j)} — من صفحة {fmt(juzPages(j).start)}</option>
                                        ))}
                                    </select>
                                </div>
                                <p className="text-muted" style={{ fontSize: 13 }}>
                                    {startChoice === 'juz'
                                        ? `ستبدأ من الجزء ${fmt(startJuz)} (صفحة ${fmt(juzPages(startJuz).start)}) وتقرأ حتى نهاية المصحف — ${fmt(wizardSpan)} صفحة في ختمتك.`
                                        : `ستبدأ من أول المصحف — ${fmt(TOTAL_PAGES)} صفحة كاملة في ختمتك.`}
                                </p>
                                <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                                    <button className="btn btn-primary btn-lg" onClick={() => setStep(2)}>
                                        الاستمرار <ChevronLeft size={16} />
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="page-sub" style={{ marginBottom: 14, fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
                                    الرجاء تحديد المدة التي تريد أن تختم فيها أو كمية الورد اليومي الذي تود قراءته
                                </p>
                                <div className="seg" style={{ marginBottom: 16 }} role="tablist" aria-label="طريقة تحديد الختمة">
                                    <button className={wizardMode === 'duration' ? 'on' : ''} onClick={() => setWizardMode('duration')}>مدة الختمة</button>
                                    <button className={wizardMode === 'amount' ? 'on' : ''} onClick={() => setWizardMode('amount')}>كمية الورد اليومي</button>
                                </div>

                                {wizardMode === 'duration' ? (
                                    <>
                                        <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                                            <label style={{ fontWeight: 800, fontSize: 14 }}>مدة الختمة:</label>
                                            <span className="stepper">
                                                <button type="button" aria-label="تقليل المدة" onClick={() => setWizardDays((d) => Math.max(1, d - 1))}><Minus size={16} /></button>
                                                <span className="stepper-val">{fmt(wizardDays)} يوماً</span>
                                                <button type="button" aria-label="زيادة المدة" onClick={() => setWizardDays((d) => Math.min(365, d + 1))}><Plus size={16} /></button>
                                            </span>
                                        </div>
                                        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                                            {DURATIONS.map((d) => (
                                                <button key={d} className={`chip ${wizardDays === d ? 'active' : ''}`} onClick={() => setWizardDays(d)}>
                                                    {d} يوم
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                                            <label style={{ fontWeight: 800, fontSize: 14 }}>كمية الورد:</label>
                                            <select className="select" value={amountUnit} onChange={(e) => { setAmountUnit(e.target.value); setAmountPreset(''); }}>
                                                <option value="rub">ربع</option>
                                                <option value="hizb">حزب</option>
                                                <option value="juz">جزء</option>
                                            </select>
                                            <select className="select" value={amountCount} onChange={(e) => { setAmountCount(Number(e.target.value)); setAmountPreset(''); }}>
                                                {[1, 2, 3].map((n) => (
                                                    <option key={n} value={n}>{n === 1 ? 'واحد' : n === 2 ? 'اثنان' : 'ثلاثة'}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                                            <span className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}>أو اختر مباشرة:</span>
                                            {['hizb2', 'juz-rub', 'juz-hizb'].map((id) => (
                                                <button
                                                    key={id}
                                                    className={`chip ${amountPreset === id ? 'active' : ''}`}
                                                    onClick={() => setAmountPreset(amountPreset === id ? '' : id)}
                                                >
                                                    {dailyAmountById(id).label} يومياً
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}

                                <div className="wizard-result">
                                    {wizardMode === 'duration' ? (
                                        <>
                                            <div className="big">وردك اليومي: {amountLabel} <span className="text-muted" style={{ fontSize: 15 }}>(≈ {fmt(wizardCalc.pagesPerDay)} صفحة في اليوم)</span></div>
                                            <div className="text-2" style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                                                ستنتهي من الختمة خلال {fmt(wizardCalc.days)} يوماً — من {startChoice === 'juz' ? `الجزء ${fmt(startJuz)}` : 'بداية المصحف'} حتى نهاية المصحف
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div className="big">ستختم خلال {fmt(wizardCalc.finishDays)} يوماً</div>
                                            <div className="text-2" style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                                                وردك اليومي: {amountLabel} (≈ {fmt(wizardCalc.pagesPerDay)} صفحة في اليوم) — من {startChoice === 'juz' ? `الجزء ${fmt(startJuz)}` : 'بداية المصحف'} حتى نهاية المصحف
                                            </div>
                                        </>
                                    )}
                                </div>

                                <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 16 }}>
                                    <input
                                        className="input" style={{ maxWidth: 220 }} maxLength={60}
                                        value={planName} onChange={(e) => setPlanName(e.target.value)}
                                        placeholder="اسم الختمة (مثال: ختمتي)"
                                    />
                                    <button className="btn btn-ghost" onClick={() => setStep(1)}>السابق</button>
                                    <button className="btn btn-primary btn-lg" onClick={handleCreatePlan}>
                                        <Plus size={16} /> ابدأ الختمة
                                    </button>
                                </div>
                            </>
                        )}
                    </>
                ) : (
                    <>
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span className="chip active">{plan.name}</span>
                            <span className="chip">{plan.durationDays} يوم — {fmt(dailyTarget(plan))} صفحة يومياً</span>
                            {plan.dailyAmount ? <span className="chip">وردك: {dailyAmountById(plan.dailyAmount)?.label || ''} يومياً</span> : null}
                            {plan.startPage > 1 ? <span className="chip">من الجزء {fmt(plan.startJuz || 1)}</span> : <span className="chip">من بداية المصحف</span>}
                            <span className="chip">بدأت {plan.startDate}</span>
                            {plan.completed ? <span className="chip" style={{ color: 'var(--gold)' }}>مكتملة</span> : null}
                            <button className="btn btn-ghost btn-sm" onClick={handleResetPlan}><RotateCcw size={13} /> ختمة جديدة</button>
                        </div>
                        <p className="text-muted" style={{ fontSize: 13, marginTop: 10 }}>
                            بقي {fmt(remainingPages(plan))} صفحة — حوالي {fmt(remainingDays(plan))} يوم على هذا الورد
                        </p>
                    </>
                )}
            </div>

            {/* (2) Today's wird + (3) progress */}
            {plan ? (
                <>
                    <div className="card" style={{ padding: 18, marginBottom: 16 }}>
                        <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}><CalendarDays size={17} color="var(--accent)" /> ورد اليوم</h2>
                        {wird.done ? (
                            <p style={{ fontWeight: 700, color: 'var(--gold)' }}>مبارك! أتممت الختمة كاملة ({fmt(TOTAL_PAGES)} صفحة)</p>
                        ) : (
                            <>
                                <p style={{ fontSize: 18, fontWeight: 800 }}>
                                    من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)}
                                    <span className="text-muted" style={{ fontSize: 13, fontWeight: 700 }}> — {fmt(wird.count)} صفحة — الجزء {fmt(wird.juzStart)}{wird.juzEnd !== wird.juzStart ? ` إلى ${fmt(wird.juzEnd)}` : ''}</span>
                                </p>
                                <p className="text-muted" style={{ fontSize: 12 }}>أنت الآن في الجزء {fmt(juzOfPage(plan.currentPage))} من 30 — حدود الأجزاء هنا تقريبية (كل جزء ≈ 20 صفحة)</p>
                                {effectiveDailyTarget(plan) > dailyTarget(plan) ? (
                                    <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', marginTop: 6 }}>
                                        لديك أيام فائتة — تم توزيع الصفحات المتبقية على الأيام الباقية ({fmt(daysLeft(plan))} يوم) حتى لا تتأخر عن خطتك.
                                    </p>
                                ) : null}
                                <div className="row" style={{ gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                                    <button className="btn btn-primary" onClick={() => { window.location.hash = `#/quran/${surahOfPage(wird.start)}?wird=1`; }}>
                                        <BookOpenCheck size={15} /> اقرأ الورد
                                    </button>
                                    <button className="btn btn-gold" onClick={handleDoneToday}>
                                        <Check size={15} /> أنجزت الورد اليوم
                                    </button>
                                    <button className="btn btn-ghost" onClick={handleShareWird}>
                                        <Copy size={15} /> مشاركة الورد
                                    </button>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="card" style={{ padding: 18, marginBottom: 16 }}>
                        <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 12 }}>تقدمي</h2>
                        <div className="stat-grid" style={{ marginBottom: 14 }}>
                            <div className="stat">
                                <div className="stat-num">{fmt(percentComplete(plan))}٪</div>
                                <div className="stat-label">نسبة الإنجاز</div>
                            </div>
                            <div className="stat">
                                <div className="stat-num">{fmt(pagesRead(plan))} / {fmt(TOTAL_PAGES)}</div>
                                <div className="stat-label">صفحة مقروءة</div>
                            </div>
                            <div className="stat">
                                <div className="stat-num"><Flame size={18} color="var(--gold)" /> {fmt(plan.streak || 0)}</div>
                                <div className="stat-label">يوم متتالٍ</div>
                            </div>
                            <div className="stat">
                                <div className="stat-num">{fmt(plan.pagesReadToday || 0)}</div>
                                <div className="stat-label">صفحة اليوم</div>
                            </div>
                        </div>
                        <div className="progress" role="progressbar" aria-valuenow={percentComplete(plan)} aria-valuemin={0} aria-valuemax={100}>
                            <div style={{ width: `${percentComplete(plan)}%` }} />
                        </div>
                    </div>

                    {/* (4) Reminder */}
                    <div className="card" style={{ padding: 18, marginBottom: 16 }}>
                        <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}><Clock size={17} color="var(--accent)" /> تذكير الورد اليومي</h2>
                        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                            <input
                                className="input" type="time" dir="ltr" style={{ width: 130 }}
                                value={reminderTime} onChange={(e) => setReminderTime(e.target.value)}
                            />
                            <label className="row" style={{ gap: 6, alignItems: 'center', fontSize: 14, fontWeight: 700 }}>
                                <input type="checkbox" checked={reminderEnabled} onChange={(e) => setReminderEnabled(e.target.checked)} />
                                تفعيل التذكير
                            </label>
                            <button className="btn btn-primary btn-sm" onClick={handleSaveReminder}>حفظ التذكير</button>
                        </div>
                        <p className="text-muted" style={{ fontSize: 12, marginTop: 10 }}>
                            التذكير يظهر كإشعار داخل التطبيق عند فتحه في الوقت المحدد — لا توجد إشعارات نظام خارج التطبيق.
                            {plan.reminderEnabled && plan.reminderTime ? ` التذكير الحالي: الساعة ${plan.reminderTime}` : ''}
                        </p>
                    </div>
                </>
            ) : null}

            {/* (5) Group khatmah */}
            <div className="card" style={{ padding: 18, marginBottom: 16 }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}><Users size={17} color="var(--accent)" /> الختمة الجماعية</h2>
                <p className="page-sub" style={{ marginBottom: 14 }}>قسّموا المصحف: كل عضو يقرأ جزءاً (30 جزءاً) — تُحفظ محلياً على جهازك فقط، وتُشارك بنسخ نص الختمة وإرساله</p>

                <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    <input
                        className="input" style={{ maxWidth: 260 }} maxLength={80}
                        value={groupName} onChange={(e) => setGroupName(e.target.value)}
                        placeholder="اسم الختمة الجماعية (مثال: ختمة العائلة)"
                    />
                    <button className="btn btn-primary" onClick={handleCreateGroup} disabled={!groupName.trim()}>
                        <Plus size={15} /> إنشاء ختمة جماعية
                    </button>
                </div>

                {(state.groups || []).length > 0 ? (
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                        {(state.groups || []).map((g) => (
                            <button
                                key={g.id}
                                className={`chip ${activeGroup?.id === g.id ? 'active' : ''}`}
                                onClick={() => setState((s) => ({ ...s, activeGroupId: g.id }))}
                            >
                                {g.name} ({fmt(groupDoneCount(g))}/30)
                            </button>
                        ))}
                    </div>
                ) : null}

                {activeGroup ? (
                    <>
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                            <span className="chip active">{activeGroup.name}</span>
                            <span className="chip">مكتمل: {fmt(groupDoneCount(activeGroup))} من 30 جزءاً ({fmt(groupPercent(activeGroup))}٪)</span>
                            <button className="btn btn-ghost btn-sm" onClick={handleExportGroup}><Copy size={13} /> نسخ الختمة للمشاركة</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setShowImport((v) => !v)}><Upload size={13} /> استيراد ختمة</button>
                            <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                    if (!window.confirm(`حذف الختمة الجماعية «${activeGroup.name}»؟`)) return;
                                    setState((s) => ({
                                        ...s,
                                        groups: s.groups.filter((g) => g.id !== activeGroup.id),
                                        activeGroupId: null,
                                    }));
                                }}
                            >
                                <Trash2 size={13} /> حذف
                            </button>
                        </div>
                        <div className="progress" style={{ marginBottom: 14 }}>
                            <div style={{ width: `${groupPercent(activeGroup)}%` }} />
                        </div>

                        {showImport ? (
                            <div style={{ marginBottom: 14 }}>
                                <textarea
                                    className="input" rows={4} style={{ width: '100%', resize: 'vertical' }}
                                    value={importText} onChange={(e) => setImportText(e.target.value)}
                                    placeholder="الصق هنا نص الختمة الجماعية (JSON) الذي أرسله لك أحد الأعضاء…"
                                />
                                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                                    <button className="btn btn-primary btn-sm" onClick={handleImportGroup} disabled={!importText.trim()}>استيراد</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => setShowImport(false)}>إلغاء</button>
                                </div>
                            </div>
                        ) : null}

                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                            <input
                                className="input" style={{ maxWidth: 200 }} maxLength={60}
                                value={memberName} onChange={(e) => setMemberName(e.target.value)}
                                placeholder="اسم العضو"
                            />
                            <select className="select" value={memberJuz} onChange={(e) => setMemberJuz(Number(e.target.value))}>
                                {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                                    <option key={j} value={j} disabled={juzStatus(activeGroup, j) !== 'available'}>
                                        الجزء {j}{juzStatus(activeGroup, j) !== 'available' ? ' (محجوز)' : ''}
                                    </option>
                                ))}
                            </select>
                            <button className="btn btn-primary btn-sm" onClick={handleAssign} disabled={!memberName.trim()}>
                                <Plus size={13} /> حجز الجزء
                            </button>
                        </div>

                        <div className="grid grid-3">
                            {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => {
                                const status = juzStatus(activeGroup, j);
                                const member = memberOfJuz(activeGroup, j);
                                return (
                                    <div key={j} className="card" style={{ padding: '10px 12px' }}>
                                        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                                            <b>الجزء {fmt(j)}</b>
                                            <span className="chip" style={status === 'done' ? { color: 'var(--success)' } : status === 'assigned' ? { color: 'var(--accent)' } : {}}>
                                                {status === 'done' ? 'مكتمل' : status === 'assigned' ? 'محجوز' : 'متاح'}
                                            </span>
                                        </div>
                                        <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>{juzRange(j)}</div>
                                        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>{member ? member.name : '—'}</div>
                                        <div className="row" style={{ gap: 6, marginTop: 8 }}>
                                            {status === 'assigned' ? (
                                                <>
                                                    <button className="btn btn-gold btn-sm" onClick={() => updateGroup(markJuzDone(activeGroup, j))}>
                                                        <Check size={13} /> تمت قراءته
                                                    </button>
                                                    <button className="btn btn-ghost btn-sm" onClick={() => updateGroup(unassignJuz(activeGroup, j))}>
                                                        <X size={13} /> إلغاء الحجز
                                                    </button>
                                                </>
                                            ) : null}
                                            {status === 'done' ? (
                                                <button className="btn btn-ghost btn-sm" onClick={() => updateGroup(markJuzUndone(activeGroup, j))}>
                                                    تراجع عن الإكمال
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                ) : (
                    <p className="text-muted" style={{ fontSize: 13 }}>لا توجد ختمة جماعية بعد — أنشئ واحدة بالأعلى، أو استورد ختمة أرسلها لك أحد الأعضاء.</p>
                )}
            </div>
        </div>
    );
}
