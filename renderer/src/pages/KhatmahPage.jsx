import React, { useEffect, useMemo, useState } from 'react';
import {
    BookOpenCheck, Check, Clock, Users, Copy, Upload, Plus, Minus, X, RotateCcw,
    CalendarDays, Flame, Trash2, ChevronLeft, Target, History, Gauge,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import WirdUndoControl from '../components/WirdUndoControl';
import WirdFirstAyah from '../components/WirdFirstAyah';
import { createMushaf } from '../lib/mushaf-qcf';
import { ayahTextsFromQuran, firstAyahFor, surahNamesFromQuran } from '../lib/khatma-card';
import {
    TOTAL_PAGES, TOTAL_JUZ, DURATIONS, DAILY_AMOUNTS, SURAH_START_PAGES,
    createPlan, dailyTarget, effectiveDailyTarget, daysLeft, surahOfPage,
    pagesRead, percentComplete, remainingPages, remainingDays, planSpan,
    todaysWird, completeWird, flexibleWird, undoLastWirdInState,
    rolloverDay, setReminder, juzOfPage, juzPages,
    dailyAmountById, amountForDuration,
    expectedFinishDate, currentStreak, lastNDays, juzProgress, pacePreview, setPace,
    withArchivedCompletion,
    createGroup, juzStatus, assignJuz, unassignJuz, markJuzDone, markJuzUndone,
    groupPercent, groupDoneCount, memberOfJuz,
    exportGroupJSON, parseGroupJSON, copyText,
    loadState, saveState, todayStr,
} from '../lib/khatmah';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
const fmtDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
const fmtDateShort = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
};

/* Illustrated scene for the khatma hero, drawn as layered SVG in code
 * (same art direction as the adhkar scene cards: rich sky, crescent,
 * mosque silhouette with lit windows, dune layers) with the subject of
 * this page in the foreground: an open mushaf on its rehal stand.
 * Page lines are abstract rules, never Quranic text. */
const KH_STARS = [
    [70, 40, 1.7], [180, 96, 1.2], [300, 34, 1.9], [420, 78, 1.2], [540, 30, 1.6],
    [650, 88, 1.1], [760, 42, 1.8], [870, 96, 1.2], [980, 36, 1.5], [1090, 84, 1.2],
    [120, 140, 1], [470, 128, 1], [700, 140, 1.1], [1010, 132, 1], [600, 58, 1],
];
function KhatmaScene() {
    return (
        <svg className="kh-scene-svg" viewBox="0 0 1200 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
            <defs>
                <linearGradient id="kh-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#04160f" />
                    <stop offset="45%" stopColor="#07301f" />
                    <stop offset="78%" stopColor="#0b3d2e" />
                    <stop offset="100%" stopColor="#12503a" />
                </linearGradient>
                <linearGradient id="kh-page" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fbf3dc" />
                    <stop offset="100%" stopColor="#efdfba" />
                </linearGradient>
                <radialGradient id="kh-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#ffe9a8" stopOpacity=".5" />
                    <stop offset="100%" stopColor="#ffe9a8" stopOpacity="0" />
                </radialGradient>
                <mask id="kh-crescent">
                    <rect x="330" y="0" width="180" height="180" fill="black" />
                    <circle cx="420" cy="82" r="38" fill="white" />
                    <circle cx="437" cy="70" r="33" fill="black" />
                </mask>
            </defs>
            <rect width="1200" height="340" fill="url(#kh-sky)" />
            <g fill="#fff6d8">
                {KH_STARS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} opacity=".9" />)}
                {KH_STARS.slice(0, 6).map(([x, y], i) => (
                    <path key={`s${i}`} d={`M${x} ${y - 8} l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z`} opacity=".75" />
                ))}
            </g>
            <circle cx="420" cy="82" r="72" fill="#f6d98b" opacity=".14" />
            <circle cx="420" cy="82" r="38" fill="#f6d98b" mask="url(#kh-crescent)" />
            {/* distant mosque silhouette, lit windows */}
            <g transform="translate(655 296) scale(.78)" fill="#03100b">
                <path d="M-118 0 v-118 h10 v118z M-123 -118 h20 l-10 -34z" />
                <path d="M108 0 v-118 h10 v118z M103 -118 h20 l-10 -34z" />
                <rect x="-126" y="-96" width="26" height="7" rx="3" />
                <rect x="100" y="-96" width="26" height="7" rx="3" />
                <circle cx="-113" cy="-158" r="4" /><circle cx="113" cy="-158" r="4" />
                <rect x="-92" y="-62" width="184" height="62" />
                <path d="M-62 -62 C-62 -108 -30 -122 0 -146 C30 -122 62 -108 62 -62 Z" />
                <rect x="-2.5" y="-172" width="5" height="28" />
                <circle cx="0" cy="-178" r="6" />
                <g fill="#ffc978">
                    {[-72, -44, -16, 12, 40, 68].map((wx) => (
                        <path key={wx} d={`M${wx} -8 v-26 a7 9 0 0 1 14 0 v26z`} opacity=".92" />
                    ))}
                    <path d="M-11 0 v-40 a11 14 0 0 1 22 0 v40z" />
                </g>
            </g>
            {/* dune layers */}
            <path d="M0 252 C220 218 420 272 640 246 C860 222 1020 258 1200 238 L1200 340 L0 340Z" fill="#06231b" opacity=".75" />
            <path d="M0 296 C260 266 520 312 780 290 C960 276 1080 300 1200 288 L1200 340 L0 340Z" fill="#04160f" />
            {/* open mushaf on its rehal, foreground */}
            <ellipse cx="252" cy="238" rx="240" ry="105" fill="url(#kh-glow)" />
            <g>
                <path d="M120 336 L332 290 L332 308 L152 340Z" fill="#5d3a1e" />
                <path d="M384 336 L172 290 L172 308 L352 340Z" fill="#472b14" />
                <path d="M252 198 C202 172 130 165 82 178 L82 286 C130 274 202 281 252 306 C302 281 374 274 422 286 L422 178 C374 165 302 172 252 198Z"
                    fill="#0b3d2e" stroke="#e7c46a" strokeWidth="2.5" />
                <path d="M252 192 C207 170 142 164 94 176 L94 274 C142 263 207 269 252 292Z" fill="url(#kh-page)" />
                <path d="M252 192 C297 170 362 164 410 176 L410 274 C362 263 297 269 252 292Z" fill="url(#kh-page)" />
                <path d="M252 192 L252 292" stroke="#c9a85c" strokeWidth="2" />
                <g stroke="#b89b5e" strokeWidth="3" strokeLinecap="round" opacity=".55" fill="none">
                    {[0, 1, 2, 3, 4].map((i) => (
                        <path key={`l${i}`} d={`M112 ${196 + i * 16} C160 ${186 + i * 16} 205 ${190 + i * 16} 238 ${202 + i * 16}`} />
                    ))}
                    {[0, 1, 2, 3, 4].map((i) => (
                        <path key={`r${i}`} d={`M392 ${196 + i * 16} C344 ${186 + i * 16} 299 ${190 + i * 16} 266 ${202 + i * 16}`} />
                    ))}
                </g>
                <path d="M252 176 l9 11 -9 11 -9 -11z" fill="#e7c46a" />
            </g>
        </svg>
    );
}

/* Progress ring: gold-gradient arc, percent in the middle. */
function KhatmaRing({ percent, read, total }) {
    const r = 62;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    return (
        <div className="kh-ring" role="img" aria-label={`أنجزت ${fmt(pct)}٪ من الختمة، قرأت ${fmt(read)} من ${fmt(total)} صفحة`}>
            <svg viewBox="0 0 148 148" aria-hidden="true">
                <defs>
                    <linearGradient id="kh-ring-grad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#f5dd9a" />
                        <stop offset="55%" stopColor="#e7c46a" />
                        <stop offset="100%" stopColor="#a8842c" />
                    </linearGradient>
                </defs>
                <circle className="kh-ring-track" cx="74" cy="74" r={r} />
                <circle className="kh-ring-arc" cx="74" cy="74" r={r}
                    strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} />
            </svg>
            <div className="kh-ring-center">
                <span className="kh-ring-pct">{fmt(pct)}٪</span>
                <span className="kh-ring-cap">من الختمة</span>
            </div>
        </div>
    );
}

const PACE_PRESETS = ['rub', 'hizb', 'juz', 'juz-hizb', 'juz2'];
const WEEKDAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

export default function KhatmahPage() {
    const [state, setState] = useState(() => loadState());
    const [surahNames, setSurahNames] = useState([]);
    const [quranRows, setQuranRows] = useState([]);
    const [mushaf, setMushaf] = useState(null);
    // --- two-step creation wizard ---
    const [step, setStep] = useState(1);
    const [showNew, setShowNew] = useState(false);
    const [startChoice, setStartChoice] = useState('begin'); // 'begin' | 'juz' | 'surah' | 'page'
    const [startJuz, setStartJuz] = useState(1);
    const [startSurah, setStartSurah] = useState(1);
    const [startPageInput, setStartPageInput] = useState(1);
    const [wizardMode, setWizardMode] = useState('duration'); // 'duration' | 'amount'
    const [wizardDays, setWizardDays] = useState(30);
    const [amountUnit, setAmountUnit] = useState('juz'); // 'rub' | 'hizb' | 'juz'
    const [amountCount, setAmountCount] = useState(1);
    const [amountPreset, setAmountPreset] = useState(''); // preset id from DAILY_AMOUNTS, or ''
    const [planName, setPlanName] = useState('ختمتي');
    const [customPace, setCustomPace] = useState(10);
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
    const completedKhatmas = state.completedKhatmas || [];

    useEffect(() => { saveState(state); }, [state]);
    useEffect(() => {
        bridge.data('quran')
            .then((q) => { setSurahNames((q || []).map((s) => s.Name)); setQuranRows(q || []); })
            .catch(() => { setSurahNames([]); setQuranRows([]); });
        bridge.data('mushaf-qcf')
            .then((d) => setMushaf(d ? createMushaf(d) : null))
            .catch(() => setMushaf(null));
    }, []);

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
            setCustomPace(dailyTarget(plan) || 10);
        }
    }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    // --- wizard calculations (live, two-way) ---
    const wizardStartPage = startChoice === 'juz' ? juzPages(startJuz).start
        : startChoice === 'surah' ? SURAH_START_PAGES[startSurah - 1]
            : startChoice === 'page' ? Math.min(TOTAL_PAGES, Math.max(1, Number(startPageInput) || 1))
                : 1;
    const wizardSpan = TOTAL_PAGES - wizardStartPage + 1;
    const UNIT_RUB = { rub: 1, hizb: 4, juz: 8 };
    const UNIT_LABEL = { rub: 'ربع', hizb: 'حزب', juz: 'جزء' };
    const wizardRubUnits = amountPreset
        ? (dailyAmountById(amountPreset)?.rubUnits || 0)
        : (UNIT_RUB[amountUnit] || 8) * amountCount;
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
    const wizardCalc = useMemo(() => {
        if (wizardMode === 'duration') {
            const days = Math.min(365, Math.max(1, wizardDays));
            const pagesPerDay = Math.ceil(wizardSpan / days);
            return { days, pagesPerDay, amount: amountForDuration(days, wizardSpan).amount, finishDays: days };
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
    const streak = currentStreak(plan);
    const finishDate = expectedFinishDate(plan);
    // Calendar: 4 full weeks + the current partial week (week starts Saturday).
    const calendar = useMemo(() => {
        const offset = (new Date().getDay() + 1) % 7;
        return lastNDays(plan, 28 + offset + 1);
    }, [plan]);
    const hasInferredDays = calendar.some((d) => d.read && !d.recorded);
    const juzMap = useMemo(() => juzProgress(plan), [plan]);
    const surahName = (n) => surahNames[n - 1] || `السورة ${fmt(n)}`;
    /* first ayah of the current wird, verbatim from the bundled
     * dataset via the exact mushaf page index (excerpted at a
     * space by WirdFirstAyah when long) */
    const firstAyah = useMemo(() => {
        const pair = mushaf && plan && !wird.done ? mushaf.pageRange(wird.start)?.first : null;
        if (!pair) return null;
        return firstAyahFor(
            { surah: pair[0], ayah: pair[1], surahName: surahNamesFromQuran(quranRows)[pair[0]] || '' },
            ayahTextsFromQuran(quranRows),
        );
    }, [mushaf, quranRows, plan, wird.start, wird.done]);

    const flash = (text) => {
        setMsg(text);
        setTimeout(() => setMsg(''), 3500);
    };

    // Archive a just-completed plan immediately, whichever action finished it.
    const updatePlan = (next) => setState((s) => withArchivedCompletion({ ...s, plan: next }));
    const updateGroup = (next) => setState((s) => ({
        ...s,
        groups: s.groups.map((g) => (g.id === next.id ? next : g)),
    }));

    const handleCreatePlan = () => {
        if (plan && !plan.completed) {
            const ok = window.confirm(
                `لديك ختمة حالية «${plan.name}» أنجزت منها ${fmt(percentComplete(plan))}٪. `
                + 'بدء ختمة جديدة سيستبدلها ويضيع تقدمها الحالي. هل تريد الاستبدال؟',
            );
            if (!ok) return;
        }
        const start = startChoice === 'juz' ? { startJuz }
            : startChoice === 'surah' ? { startSurah }
                : startChoice === 'page' ? { startPage: wizardStartPage }
                    : {};
        const next = wizardMode === 'amount' && wizardCalc.amount
            ? createPlan({ dailyAmount: wizardCalc.amount.id, name: planName, ...start })
            : createPlan({ durationDays: wizardCalc.days, name: planName, ...start });
        if (!next || dailyTarget(next) <= 0) { flash('تعذّر إنشاء الختمة — جرّب مرة أخرى'); return; }
        updatePlan(next);
        setStep(1);
        setShowNew(false);
        flash(`تم إنشاء الختمة — وردك اليومي ${fmt(dailyTarget(next))} صفحة، وتنتهي خلال ${fmt(next.durationDays)} يوماً`);
    };

    /* Flexible wird: completing has no daily cap — the next wird is
     * offered immediately, any number of times a day — and undo
     * reverts the last completion back to not-completed. */
    const flex = flexibleWird(plan);
    const handleDoneToday = () => {
        if (!plan || wird.done || wird.count <= 0) return;
        const next = completeWird(plan);
        updatePlan(next);
        const f = flexibleWird(next);
        flash(next.completed
            ? 'مبارك! أتممت الختمة — ولو ضغطت بالغلط، زر التراجع موجود'
            : f.doneToday >= 2
                ? `أحسنت! ده الورد رقم ${fmt(f.doneToday)} النهارده — سابق وردك بـ ${fmt(f.extraToday)} يوم، واللي بعده جاهز`
                : `أحسنت! أنجزت ورد اليوم (${fmt(wird.count)} صفحة) — تقدر تكمل ورد بكرة دلوقتي من غير حد`);
    };
    const handleUndoWird = () => {
        setState((st) => undoLastWirdInState(st));
        flash('رجعنا آخر ورد — بقى غير مكتمل زي ما كان');
    };

    const handleResetPlan = () => {
        if (!window.confirm('هل تريد حذف الختمة الحالية والبدء من جديد؟')) return;
        updatePlan(null);
        setStep(1);
        setShowNew(false);
        flash('تم حذف الختمة');
    };

    const handlePace = (choice) => {
        if (!plan || plan.completed) return;
        const next = setPace(plan, choice);
        if (next === plan) return;
        updatePlan(next);
        const preview = pacePreview(plan, choice);
        flash(`تم تعديل الورد إلى ${fmt(dailyTarget(next))} صفحة يومياً — تنتهي خلال ${fmt(preview.days)} يوماً (${fmtDateShort(preview.finishDate)})`);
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

    const wizard = (
        <>
            <div className="wizard-steps">
                <div className={`wizard-step ${step === 1 ? 'on' : 'done'}`}>
                    <span className="step-dot">{step > 1 ? '✓' : '1'}</span> من أين تبدأ؟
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
                    <div className="seg" style={{ marginBottom: 14 }} role="tablist" aria-label="نقطة بداية الختمة">
                        <button className={startChoice === 'begin' ? 'on' : ''} onClick={() => setStartChoice('begin')}>بداية المصحف</button>
                        <button className={startChoice === 'juz' ? 'on' : ''} onClick={() => setStartChoice('juz')}>من جزء</button>
                        <button className={startChoice === 'surah' ? 'on' : ''} onClick={() => setStartChoice('surah')}>من سورة</button>
                        <button className={startChoice === 'page' ? 'on' : ''} onClick={() => setStartChoice('page')}>من صفحة</button>
                    </div>
                    <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                        {startChoice === 'juz' ? (
                            <select className="select" style={{ minWidth: 240 }} value={startJuz}
                                onChange={(e) => setStartJuz(Number(e.target.value))} aria-label="جزء البداية">
                                {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                                    <option key={j} value={j}>الجزء {fmt(j)} — من صفحة {fmt(juzPages(j).start)}</option>
                                ))}
                            </select>
                        ) : null}
                        {startChoice === 'surah' ? (
                            <select className="select" style={{ minWidth: 240 }} value={startSurah}
                                onChange={(e) => setStartSurah(Number(e.target.value))} aria-label="سورة البداية">
                                {Array.from({ length: 114 }, (_, i) => i + 1).map((n) => (
                                    <option key={n} value={n}>سورة {surahName(n)} — من صفحة {fmt(SURAH_START_PAGES[n - 1])}</option>
                                ))}
                            </select>
                        ) : null}
                        {startChoice === 'page' ? (
                            <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                                <label style={{ fontWeight: 800, fontSize: 14 }}>صفحة البداية:</label>
                                <input className="input" type="number" min="1" max={TOTAL_PAGES} style={{ width: 110 }}
                                    value={startPageInput}
                                    onChange={(e) => setStartPageInput(e.target.value)} aria-label="صفحة البداية" />
                            </span>
                        ) : null}
                    </div>
                    <p className="text-muted" style={{ fontSize: 13 }}>
                        {startChoice === 'begin'
                            ? `ستبدأ من أول المصحف — ${fmt(TOTAL_PAGES)} صفحة كاملة في ختمتك.`
                            : `ستبدأ من صفحة ${fmt(wizardStartPage)} وتقرأ حتى نهاية المصحف — ${fmt(wizardSpan)} صفحة في ختمتك.`}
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
                                        {fmt(d)} يوم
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
                                    ستنتهي من الختمة خلال {fmt(wizardCalc.days)} يوماً — من صفحة {fmt(wizardStartPage)} حتى نهاية المصحف
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="big">ستختم خلال {fmt(wizardCalc.finishDays)} يوماً</div>
                                <div className="text-2" style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                                    وردك اليومي: {amountLabel} (≈ {fmt(wizardCalc.pagesPerDay)} صفحة في اليوم) — من صفحة {fmt(wizardStartPage)} حتى نهاية المصحف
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
    );

    return (
        <div className="page kh-page">
            {/* Scene header: illustrated mushaf on rehal, plan state over it */}
            <header className="kh-hero">
                <KhatmaScene />
                <div className="kh-hero-shade" aria-hidden="true" />
                <div className="kh-hero-body">
                    <div className="kh-hero-eyebrow">الختمة</div>
                    <h1 className="kh-hero-title">
                        {plan ? plan.name : 'ابدأ ختمتك'}
                        {plan?.completed ? <span className="kh-hero-done">مكتملة — تقبّل الله</span> : null}
                    </h1>
                    <p className="kh-hero-sub">
                        {plan
                            ? `وردك اليومي ${fmt(dailyTarget(plan))} صفحة${plan.dailyAmount ? ` (${dailyAmountById(plan.dailyAmount)?.label || ''})` : ''} · بدأت ${fmtDateShort(plan.startDate)}${finishDate && !plan.completed ? ` · الانتهاء المتوقع ${fmtDateShort(finishDate)}` : ''}`
                            : 'اختر من أين تبدأ وكم تقرأ كل يوم، وتابع وردك وتقدمك حتى تختم المصحف'}
                    </p>
                    <div className="kh-hero-chips">
                        {plan ? (
                            <>
                                <span className="kh-hero-chip"><Flame size={14} /> {fmt(streak)} يوم متتالٍ</span>
                                <span className="kh-hero-chip"><BookOpenCheck size={14} /> قرأت {fmt(pagesRead(plan))} من {fmt(planSpan(plan))} صفحة</span>
                                <span className="kh-hero-chip"><Target size={14} /> بقي {fmt(remainingPages(plan))} صفحة · {fmt(remainingDays(plan))} يوم</span>
                            </>
                        ) : (
                            <span className="kh-hero-chip"><BookOpenCheck size={14} /> {fmt(TOTAL_PAGES)} صفحة · {fmt(TOTAL_JUZ)} جزءاً</span>
                        )}
                        {completedKhatmas.length ? (
                            <span className="kh-hero-chip"><History size={14} /> ختمات مكتملة: {fmt(completedKhatmas.length)}</span>
                        ) : null}
                    </div>
                    {plan && !wird.done ? (
                        <div className="kh-hero-actions">
                            <button className="btn btn-gold btn-lg" onClick={() => navigate(`/quran/${surahOfPage(wird.start)}?wird=1`)}>
                                <BookOpenCheck size={17} /> اقرأ ورد اليوم
                            </button>
                            <button className="kh-hero-link" onClick={() => navigate('/wird')}>تفاصيل الورد الحالي</button>
                        </div>
                    ) : null}
                </div>
            </header>

            {msg ? <div className="card kh-msg">{msg}</div> : null}

            {reminderBanner && plan && !wird.done ? (
                <div className="card kh-banner">
                    <div className="row" style={{ gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800 }}><Clock size={16} color="var(--gold)" /> حان وقت ورد اليوم — من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)}</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => setReminderBanner(false)}>إغلاق</button>
                    </div>
                </div>
            ) : null}

            {isFriday ? (
                <div className="card kh-banner">
                    <div className="row" style={{ gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800 }}>اليوم الجمعة — لا تنسَ قراءة سورة الكهف</span>
                        <button className="btn btn-primary btn-sm" onClick={() => navigate('/quran/18')}>
                            <BookOpenCheck size={14} /> اقرأ سورة الكهف
                        </button>
                    </div>
                </div>
            ) : null}

            {plan ? (
                <>
                    {/* Progress + today's wird */}
                    <div className="kh-grid kh-grid-main">
                        <section className="card kh-card" aria-label="تقدم الختمة">
                            <h2 className="kh-card-title"><Target size={17} color="var(--accent)" /> تقدم الختمة</h2>
                            <div className="kh-progress-top">
                                <KhatmaRing percent={percentComplete(plan)} read={pagesRead(plan)} total={planSpan(plan)} />
                                <div className="kh-progress-side">
                                    <div className="kh-stat-rows">
                                        <div><span>صفحة مقروءة</span><b>{fmt(pagesRead(plan))} / {fmt(planSpan(plan))}</b></div>
                                        <div><span>المتبقي</span><b>{fmt(remainingPages(plan))} صفحة</b></div>
                                        <div><span>أيام متبقية بهذا الورد</span><b>{fmt(remainingDays(plan))} يوم</b></div>
                                        <div><span>الانتهاء المتوقع</span><b>{plan.completed ? fmtDateShort(finishDate) : fmtDate(finishDate)}</b></div>
                                        <div><span>موضعك الآن</span><b>صفحة {fmt(plan.currentPage)} · الجزء {fmt(juzOfPage(plan.currentPage))}</b></div>
                                        <div><span>قرأت اليوم</span><b>{fmt(plan.pagesReadToday || 0)} صفحة</b></div>
                                    </div>
                                </div>
                            </div>
                            <div className="progress kh-progress-bar" role="progressbar" aria-valuenow={percentComplete(plan)} aria-valuemin={0} aria-valuemax={100}>
                                <div style={{ width: `${percentComplete(plan)}%` }} />
                            </div>
                            <div className="kh-progress-foot">
                                <span>بدأت {fmtDateShort(plan.startDate)}{plan.startPage > 1 ? ` من صفحة ${fmt(plan.startPage)}` : ' من بداية المصحف'}</span>
                                <span>{fmt(percentComplete(plan))}٪</span>
                            </div>
                        </section>

                        <section className="card kh-card" aria-label="ورد اليوم">
                            <div className="kh-wird-head">
                                <h2 className="kh-card-title"><CalendarDays size={17} color="var(--accent)" /> {flex.doneToday >= 1 && !wird.done ? 'الورد التالي — كمّل براحتك' : 'ورد اليوم'}</h2>
                                <WirdUndoControl undoable={flex.undoable} onUndo={handleUndoWird} />
                            </div>
                            {wird.done ? (
                                <>
                                    <p className="kh-wird-done">مبارك! أتممت الختمة كاملة ({fmt(planSpan(plan))} صفحة)</p>
                                    <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                                        ختمتك محفوظة في سجل الختمات المكتملة بالأسفل — ابدأ ختمة جديدة لتواصل رحلتك.
                                    </p>
                                    <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                                        <button className="btn btn-primary" onClick={() => { setShowNew(true); setStep(1); }}>
                                            <Plus size={15} /> ابدأ ختمة جديدة
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="kh-wird-range">
                                        من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)}
                                    </div>
                                    <div className="kh-wird-meta">
                                        <span className="chip active">{fmt(wird.count)} صفحة</span>
                                        <span className="chip">الجزء {fmt(wird.juzStart)}{wird.juzEnd !== wird.juzStart ? ` إلى ${fmt(wird.juzEnd)}` : ''}</span>
                                        <span className="chip">سورة {surahName(surahOfPage(wird.start))}{surahOfPage(wird.end) !== surahOfPage(wird.start) ? ` إلى سورة ${surahName(surahOfPage(wird.end))}` : ''}</span>
                                        {flex.doneToday >= 1 ? <span className="chip active">أنجزت اليوم {fmt(flex.doneToday)} ورد · {fmt(flex.pagesToday)} صفحة</span> : null}
                                        {flex.extraToday >= 1 ? <span className="chip active">سابق وردك بـ {fmt(flex.extraToday)} يوم</span> : null}
                                    </div>
                                    <WirdFirstAyah firstAyah={firstAyah} maxChars={150} variant="khatma" />
                                    {effectiveDailyTarget(plan) > dailyTarget(plan) ? (
                                        <p className="kh-wird-note">
                                            لديك أيام فائتة — وُزّعت الصفحات المتبقية على الأيام الباقية ({fmt(daysLeft(plan))} يوم) حتى لا تتأخر عن خطتك.
                                        </p>
                                    ) : (
                                        <p className="kh-wird-note muted">حدود الأجزاء هنا تقريبية (كل جزء ≈ ٢٠ صفحة) — موضعك الدقيق بالصفحة.</p>
                                    )}
                                    <div className="kh-wird-actions">
                                        <button className="btn btn-primary btn-lg" onClick={() => navigate(`/quran/${surahOfPage(wird.start)}?wird=1`)}>
                                            <BookOpenCheck size={16} /> اقرأ ورد اليوم
                                        </button>
                                        <button className="btn btn-gold" onClick={handleDoneToday}>
                                            <Check size={15} /> {flex.doneToday >= 1 ? 'أنجزت هذا الورد كمان' : 'أنجزت الورد اليوم'}
                                        </button>
                                        <button className="btn btn-ghost" onClick={handleShareWird}>
                                            <Copy size={15} /> مشاركة الورد
                                        </button>
                                        <button className="btn btn-ghost" onClick={() => navigate('/wird')}>تفاصيل الورد</button>
                                    </div>
                                </>
                            )}
                        </section>
                    </div>

                    {/* Streak calendar + juz map + pace */}
                    <div className="kh-grid kh-grid-3">
                        <section className="card kh-card" aria-label="أيام القراءة">
                            <h2 className="kh-card-title">
                                <Flame size={17} color="var(--gold)" /> سلسلة القراءة
                                <span className="kh-card-title-side">{fmt(streak)} يوم متتالٍ</span>
                            </h2>
                            <div className="kh-cal-head" aria-hidden="true">
                                {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
                            </div>
                            <div className="kh-cal">
                                {calendar.map((d) => (
                                    <span
                                        key={d.date}
                                        className={`kh-cal-day${d.read ? ' read' : ''}${d.isToday ? ' today' : ''}`}
                                        title={d.read
                                            ? `${fmtDateShort(d.date)} — ${d.pages != null ? `قرأت ${fmt(d.pages)} صفحة` : 'يوم قراءة ضمن سلسلتك المتتالية'}`
                                            : fmtDateShort(d.date)}
                                    >
                                        {fmt(Number(d.date.slice(8)))}
                                    </span>
                                ))}
                            </div>
                            <div className="kh-legend">
                                <span><i className="kh-dot read" /> يوم قراءة</span>
                                <span><i className="kh-dot today" /> اليوم</span>
                            </div>
                            <div className="kh-stat-rows" style={{ marginTop: 14 }}>
                                <div><span>أيام قراءة في هذه الفترة</span><b>{fmt(calendar.filter((d) => d.read).length)} يوم</b></div>
                                <div><span>صفحات مسجلة في الفترة</span><b>{fmt(calendar.reduce((sum, d) => sum + (d.pages || 0), 0))} صفحة</b></div>
                                <div><span>آخر يوم قراءة</span><b>{plan.lastReadDate ? fmtDateShort(plan.lastReadDate) : '—'}</b></div>
                            </div>
                            {hasInferredDays ? (
                                <p className="kh-note">الأيام الذهبية بلا عدد صفحات هي أيام سلسلتك المتتالية قبل بدء التسجيل اليومي — من الآن يُحفظ عدد صفحات كل يوم.</p>
                            ) : null}
                            {streak === 0 && !plan.completed ? (
                                <p className="kh-note">لا سلسلة نشطة الآن — اقرأ ورد اليوم لتبدأ سلسلة جديدة.</p>
                            ) : null}
                        </section>

                        <section className="card kh-card" aria-label="خريطة الأجزاء">
                            <h2 className="kh-card-title">
                                <BookOpenCheck size={17} color="var(--accent)" /> خريطة الأجزاء
                                <span className="kh-card-title-side">{fmt(juzMap.filter((j) => j.status === 'done').length)} من {fmt(TOTAL_JUZ)} مكتمل</span>
                            </h2>
                            <div className="kh-juz-map">
                                {juzMap.map((j) => (
                                    <button
                                        key={j.juz}
                                        className={`kh-juz ${j.status}`}
                                        title={`الجزء ${fmt(j.juz)} — ${juzRange(j.juz)}${j.status === 'done' ? ' — مكتمل' : j.status === 'current' ? ' — موضعك الآن' : ''}`}
                                        onClick={() => navigate(`/quran?page=${j.start}`)}
                                    >
                                        {fmt(j.juz)}
                                    </button>
                                ))}
                            </div>
                            <div className="kh-legend">
                                <span><i className="kh-dot done" /> مكتمل</span>
                                <span><i className="kh-dot current" /> موضعك الآن</span>
                                <span><i className="kh-dot upcoming" /> قادم</span>
                            </div>
                            <div className="kh-stat-rows" style={{ marginTop: 14 }}>
                                <div><span>أجزاء مكتملة</span><b>{fmt(juzMap.filter((j) => j.status === 'done').length)} من {fmt(TOTAL_JUZ)}</b></div>
                                <div><span>الجزء الحالي</span><b>{plan.completed ? '—' : `الجزء ${fmt(juzOfPage(plan.currentPage))}`}</b></div>
                                <div><span>أجزاء متبقية</span><b>{fmt(juzMap.filter((j) => j.status !== 'done').length)} جزءاً</b></div>
                            </div>
                            <p className="kh-note">اضغط أي جزء لفتحه في المصحف.</p>
                        </section>

                        <section className="card kh-card" aria-label="سرعة الختمة">
                            <h2 className="kh-card-title">
                                <Gauge size={17} color="var(--accent)" /> سرعة الختمة
                                <span className="kh-card-title-side">{fmt(dailyTarget(plan))} صفحة يومياً</span>
                            </h2>
                            {plan.completed ? (
                                <p className="kh-note">الختمة مكتملة — السرعة تُضبط عند بدء ختمة جديدة.</p>
                            ) : (
                                <>
                                    <div className="kh-pace-list">
                                        {PACE_PRESETS.map((id) => {
                                            const amount = dailyAmountById(id);
                                            const preview = pacePreview(plan, { dailyAmount: id });
                                            const on = plan.dailyAmount === id;
                                            return (
                                                <button key={id} className={`kh-pace${on ? ' on' : ''}`} aria-pressed={on}
                                                    onClick={() => handlePace({ dailyAmount: id })}>
                                                    <b>{amount.label}</b>
                                                    <span>≈ {fmt(preview.pagesPerDay)} صفحة/يوم · {fmt(preview.days)} يوماً</span>
                                                    <span className="kh-pace-date">{fmtDateShort(preview.finishDate)}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="kh-pace-custom">
                                        <span style={{ fontWeight: 800, fontSize: 13 }}>عدد صفحات مخصص:</span>
                                        <span className="stepper">
                                            <button type="button" aria-label="تقليل الصفحات" onClick={() => setCustomPace((n) => Math.max(1, n - 1))}><Minus size={15} /></button>
                                            <span className="stepper-val">{fmt(customPace)} صفحة</span>
                                            <button type="button" aria-label="زيادة الصفحات" onClick={() => setCustomPace((n) => Math.min(TOTAL_PAGES, n + 1))}><Plus size={15} /></button>
                                        </span>
                                        <button className="btn btn-primary btn-sm" onClick={() => handlePace({ dailyPages: customPace })}>تطبيق</button>
                                    </div>
                                    {pacePreview(plan, { dailyPages: customPace }) ? (
                                        <p className="kh-note">
                                            بـ {fmt(customPace)} صفحة يومياً تنتهي خلال {fmt(pacePreview(plan, { dailyPages: customPace }).days)} يوماً — {fmtDateShort(pacePreview(plan, { dailyPages: customPace }).finishDate)}.
                                        </p>
                                    ) : null}
                                </>
                            )}
                        </section>
                    </div>

                    {/* New khatma + reminder + completed history */}
                    <div className="kh-grid kh-grid-3">
                        <section className={`card kh-card${showNew ? ' kh-span-all' : ''}`} aria-label="ختمة جديدة">
                            <h2 className="kh-card-title"><Plus size={17} color="var(--accent)" /> ختمة جديدة</h2>
                            {showNew ? (
                                <>
                                    {plan && !plan.completed ? (
                                        <p className="kh-note warn">
                                            تنبيه: بدء ختمة جديدة يستبدل «{plan.name}» الحالية ({fmt(percentComplete(plan))}٪) بعد تأكيدك.
                                        </p>
                                    ) : null}
                                    {wizard}
                                    <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => { setShowNew(false); setStep(1); }}>
                                        إلغاء
                                    </button>
                                </>
                            ) : (
                                <>
                                    <div className="kh-stat-rows">
                                        <div><span>الختمة الحالية</span><b>{plan.name}</b></div>
                                        <div><span>المدة المخططة</span><b>{fmt(plan.durationDays)} يوماً</b></div>
                                        <div><span>الورد اليومي</span><b>{fmt(dailyTarget(plan))} صفحة{plan.dailyAmount ? ` (${dailyAmountById(plan.dailyAmount)?.label || ''})` : ''}</b></div>
                                        <div><span>الانتهاء المتوقع</span><b>{fmtDateShort(finishDate)}</b></div>
                                    </div>
                                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                                        <button className="btn btn-primary" onClick={() => { setShowNew(true); setStep(1); }}>
                                            <Plus size={15} /> بدء ختمة جديدة
                                        </button>
                                        <button className="btn btn-ghost" onClick={handleResetPlan}>
                                            <RotateCcw size={14} /> حذف الحالية
                                        </button>
                                    </div>
                                </>
                            )}
                        </section>

                        <section className="card kh-card" aria-label="تذكير الورد اليومي">
                            <h2 className="kh-card-title"><Clock size={17} color="var(--accent)" /> تذكير الورد اليومي</h2>
                            <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                                <input
                                    className="input" type="time" dir="ltr" style={{ width: 130 }}
                                    value={reminderTime} onChange={(e) => setReminderTime(e.target.value)}
                                    aria-label="وقت التذكير"
                                />
                                <label className="row" style={{ gap: 6, alignItems: 'center', fontSize: 14, fontWeight: 700 }}>
                                    <input type="checkbox" checked={reminderEnabled} onChange={(e) => setReminderEnabled(e.target.checked)} />
                                    تفعيل التذكير
                                </label>
                                <button className="btn btn-primary btn-sm" onClick={handleSaveReminder}>حفظ التذكير</button>
                            </div>
                            <p className="kh-note" style={{ marginTop: 12 }}>
                                التذكير يظهر كإشعار داخل التطبيق عند فتحه في الوقت المحدد — لا توجد إشعارات نظام خارج التطبيق.
                                {plan.reminderEnabled && plan.reminderTime ? ` التذكير الحالي: الساعة ${plan.reminderTime}` : ''}
                            </p>
                        </section>

                        <section className="card kh-card" aria-label="الختمات المكتملة">
                            <h2 className="kh-card-title">
                                <History size={17} color="var(--gold)" /> الختمات المكتملة
                                <span className="kh-card-title-side">{fmt(completedKhatmas.length)}</span>
                            </h2>
                            {completedKhatmas.length ? (
                                <>
                                    <div className="kh-history">
                                        {[...completedKhatmas].reverse().map((k) => (
                                            <div key={k.id} className="kh-history-row">
                                                <span className="kh-history-mark"><Check size={14} /></span>
                                                <div className="grow">
                                                    <b>{k.name}</b>
                                                    <span>{fmtDateShort(k.startDate)} ← {fmtDateShort(k.finishedDate)} · {fmt(k.pages)} صفحة</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="kh-stat-rows" style={{ marginTop: 14 }}>
                                        <div><span>مجموع صفحات الختمات المكتملة</span><b>{fmt(completedKhatmas.reduce((sum, k) => sum + (Number(k.pages) || 0), 0))} صفحة</b></div>
                                    </div>
                                </>
                            ) : (
                                <p className="kh-note">
                                    لا ختمات مكتملة بعد — عند إتمام ختمتك الحالية تُحفظ هنا بتاريخ بدايتها ونهايتها، وتبقى حتى بعد بدء ختمة جديدة.
                                </p>
                            )}
                        </section>
                    </div>
                </>
            ) : (
                <div className="kh-grid kh-grid-main">
                    <section className="card kh-card" aria-label="بدء ختمة">
                        <h2 className="kh-card-title"><Plus size={17} color="var(--accent)" /> ختمتي الشخصية</h2>
                        {wizard}
                    </section>
                    <section className="card kh-card" aria-label="الختمات المكتملة">
                        <h2 className="kh-card-title">
                            <History size={17} color="var(--gold)" /> الختمات المكتملة
                            <span className="kh-card-title-side">{fmt(completedKhatmas.length)}</span>
                        </h2>
                        {completedKhatmas.length ? (
                            <div className="kh-history">
                                {[...completedKhatmas].reverse().map((k) => (
                                    <div key={k.id} className="kh-history-row">
                                        <span className="kh-history-mark"><Check size={14} /></span>
                                        <div className="grow">
                                            <b>{k.name}</b>
                                            <span>{fmtDateShort(k.startDate)} ← {fmtDateShort(k.finishedDate)} · {fmt(k.pages)} صفحة</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="kh-note">لا ختمات مكتملة بعد — ختمتك الأولى تبدأ من هنا، وعند إتمامها تُحفظ في هذا السجل.</p>
                        )}
                        <div className="kh-stat-rows" style={{ marginTop: 14 }}>
                            <div><span>جزء يومياً</span><b>تختم في {fmt(30)} يوماً</b></div>
                            <div><span>حزب يومياً</span><b>تختم في {fmt(60)} يوماً</b></div>
                            <div><span>ربع يومياً</span><b>تختم في {fmt(240)} يوماً</b></div>
                        </div>
                    </section>
                </div>
            )}

            {/* Group khatmah (local only — no accounts, no sync) */}
            <section className="card kh-card kh-group" aria-label="الختمة الجماعية">
                <h2 className="kh-card-title"><Users size={17} color="var(--accent)" /> الختمة الجماعية</h2>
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
                    <button className="btn btn-ghost" onClick={() => setShowImport((v) => !v)}>
                        <Upload size={14} /> استيراد ختمة
                    </button>
                </div>

                {showImport && !activeGroup ? (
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

                        <div className="kh-group-grid">
                            {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => {
                                const status = juzStatus(activeGroup, j);
                                const member = memberOfJuz(activeGroup, j);
                                return (
                                    <div key={j} className={`kh-group-juz ${status}`}>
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
                                            {status === 'available' ? (
                                                <button className="btn btn-ghost btn-sm" onClick={() => { setMemberJuz(j); flash(`اخترت الجزء ${fmt(j)} — اكتب اسم العضو بالأعلى ثم «حجز الجزء»`); }}>
                                                    <Plus size={13} /> حجز هذا الجزء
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
            </section>
        </div>
    );
}
