import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Hand, Hash, Copy, Check, RotateCcw, Search, Sun, Moon, BedDouble, UtensilsCrossed, Landmark, CircleDot, Sparkles, ChevronRight, Shuffle, ArrowRight, CheckCircle2, ChevronLeft, BookOpen, ShieldCheck, Play, Pause, Flame, Heart, Compass, Cloud, Users, MapPin, ScrollText, BellRing } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { safeMedia } from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { useRoute, navigate } from '../lib/router';
import { copyText } from '../lib/clipboard';
import EmptyState from '../components/EmptyState';
import FullscreenButton from '../components/FullscreenButton';
import ViewModeSwitch from '../components/ViewModeSwitch';
import { getViewMode, viewModeClass } from '../lib/view-modes';
import MyAdhkarPage from './MyAdhkarPage';
import TasbihPage from './TasbihPage';
import { useAudio } from '../lib/audio.jsx';
import { dedupeHisnChapters } from '../lib/adhkar-merge';
import {
    createReaderState, restartReader, tapReader, readerProgress, currentRepetition,
    normalizeCountInputs, isCountInputEnabled, arabicRepeatWord,
} from '../lib/adhkar-counter';
import { mergeCustomAdhkar, countCustomByCategory } from '../lib/custom-content';
import { visibleCustomItems } from '../lib/hidden';
import { markAdhkarDone } from '../lib/adhkar-done';
import { queueSyncOp } from '../lib/account';
import { useEscape } from '../lib/escape';
/* Rukn 1.1.17: آية اليوم وحديث اليوم + أدعية المناسبات — the daily
 * cards render the SHARED daily source (lib/daily.js), the same one
 * the Home card and the daily notification read. */
import DailyCards from '../components/DailyCard';
import { getDailyPair, groupHisnByOccasion } from '../lib/daily';

const ICONS = { Sun, Moon, Bed: BedDouble, BedDouble, UtensilsCrossed, Landmark, CircleDot, Sparkles };
/* Occasion icons (lib/daily.js OCCASIONS[].icon — lucide names). */
const OCCASION_ICONS = { Sparkles, Hand, Moon, Landmark, UtensilsCrossed, Flame, Heart, Compass, Cloud, Users, ScrollText, MapPin };

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/* Flatten the categorized azkar file: [{id,key,category,icon,array:[{id,title,adhkar,description,source,repetition}]}] */
function flatten(azkar) {
    const out = [];
    for (const cat of azkar || []) {
        for (const z of cat.array || []) {
            out.push({ ...z, _category: cat.category, _key: cat.key, _icon: cat.icon });
        }
    }
    return out;
}

/* Rukn 1.1.16 — map a Hisn chapter to a reader category so it opens in
 * the SAME full-screen single-dhikr reader as the adhkar categories
 * (same look, same counter, same focus mode). Ids are prefixed so a
 * Hisn completion never collides with an adhkar id. */
function hisnReaderCat(ch) {
    return {
        key: 'hisn-' + ch.id,
        category: ch.category,
        array: (ch.array || []).map((v) => ({ id: 'hisn-' + v.id, title: '', adhkar: v.text, description: '', source: 'حصن المسلم', repetition: 1 })),
        _hisnAudio: ch.audio,
        _hisnId: ch.id,
    };
}

export default function AdhkarPage({ initialSection, initialChapter }) {
    const route = useRoute();
    /* Rukn 1.1.16 — ONE unified tab: الأذكار + حصن المسلم + أذكاري
     * وأدعيتي + التسبيح. The old /my-adhkar, /hisn and /tasbih
     * routes land here with initialSection set (App.jsx). */
    const [section, setSection] = useState(initialSection || route.query.section || 'adhkar');
    const [hisnChapterId, setHisnChapterId] = useState(initialChapter || (route.query.chapter ? Number(route.query.chapter) : null));
    const { settings, setSetting } = useSettings();
    const viewMode = getViewMode(settings, 'adhkar');
    const { toast } = useToasts();
    const [azkarRaw, setAzkarRaw] = useState(null);
    const [hisnRaw, setHisnRaw] = useState(null);
    const [customItems, setCustomItems] = useState([]);
    const [hiddenState, setHiddenState] = useState({ adhkar: [] });
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('');
    const [copied, setCopied] = useState(-1);
    /* Rukn 1.1.5: full-screen single-dhikr reader — { cat, state } or null */
    const [readerCat, setReaderCat] = useState(null);
    const [readerState, setReaderState] = useState(null);
    /* Hisn chapter audio (play/pause in the reader top bar). */
    const { play, toggle, playing, track } = useAudio();

    /* Rukn 1.1.16: Esc closes the single-dhikr reader, then leaves the
     * sub-section back to الأذكار. Rukn 1.1.17: Esc also steps back
     * from an open occasion chapter, then from an occasion, first. */
    useEscape(() => {
        if (readerCat) { setReaderCat(null); setReaderState(null); setHisnChapterId(null); return; }
        if (openChapterId) { setOpenChapterId(null); return; }
        if (occasionId) { setOccasionId(null); return; }
        if (section !== 'adhkar') setSection('adhkar');
    });
    const [counts, setCounts] = useState({});

    /* Rukn 1.1.17: آية اليوم وحديث اليوم + أدعية المناسبات. */
    const [quranData, setQuranData] = useState(null);
    const [hadithData, setHadithData] = useState(null);
    const [occasionId, setOccasionId] = useState(null);
    const [openChapterId, setOpenChapterId] = useState(null);
    const [occasionCopied, setOccasionCopied] = useState('');

    useEffect(() => {
        bridge.data('azkar')
            .then((a) => { setAzkarRaw(a); setLoading(false); })
            .catch(() => { setLoading(false); });
        bridge.data('hisnmuslim')
            .then((h) => setHisnRaw(h))
            .catch(() => setHisnRaw([]));
        /* Rukn 1.1.6: the user's own adhkar merge into their categories.
         * Rukn 1.1.11: hidden ones are filtered out (NO-DELETE RULE). */
        bridge.customContent.list().then(setCustomItems).catch(() => setCustomItems([]));
        bridge.hidden.get().then((h) => setHiddenState(h || { adhkar: [] })).catch(() => setHiddenState({ adhkar: [] }));
    }, []);

    const visibleCustom = useMemo(() => visibleCustomItems(hiddenState, 'adhkar', customItems), [customItems, hiddenState]);

    /* Bundled categories + the user's own adhkar (counts, search, reader
     * and deep-links all see the merged list). */
    const azkar = useMemo(() => (azkarRaw ? mergeCustomAdhkar(azkarRaw, visibleCustom) : null), [azkarRaw, visibleCustom]);
    const customByCat = useMemo(() => countCustomByCategory(visibleCustom), [visibleCustom]);

    /* Open a specific category (morning/evening) when navigated from a
     * notification click: /adhkar?cat=morning — opens the reader at its
     * first dhikr so the user can start counting right away. */
    const catParam = route.query.cat;
    useEffect(() => {
        if (!catParam || !azkar) return;
        const cat = azkar.find((c) => c.key === catParam);
        if (!cat) return;
        setSection('adhkar');
        const at = Math.max(0, Number(route.query.at) || 0);
        setReaderCat(cat);
        setReaderState({ index: Math.min(at, (cat.array || []).length - 1), count: 0, done: false });
        setFilter('');
    }, [catParam, azkar]);

    const all = useMemo(() => (azkar ? flatten(azkar) : []), [azkar]);

    /* Rukn 1.1.16 — حصن المسلم, deduplicated against الأذكار: chapters
     * whose items already exist in الأذكار are trimmed (or dropped when
     * fully duplicated). The content still exists once in الأذكار —
     * nothing unique is lost. */
    const hisn = useMemo(() => {
        if (!hisnRaw) return null;
        return dedupeHisnChapters(hisnRaw, all);
    }, [hisnRaw, all]);

    /* Rukn 1.1.17: load the Quran text + daily hadiths only when the
     * daily section opens (quran.json is large — no need to pay for
     * it on every visit to الأذكار). */
    useEffect(() => {
        if (section !== 'daily') return;
        if (!quranData) bridge.data('quran').then(setQuranData).catch(() => setQuranData([]));
        if (!hadithData) bridge.data('daily-hadith').then(setHadithData).catch(() => setHadithData({ hadiths: [] }));
    }, [section, quranData, hadithData]);

    /* Today's pair from the SHARED daily source (lib/daily.js) — the
     * same ayah + hadith the Home card and the notification show. */
    const dailyPair = useMemo(
        () => (quranData && hadithData ? getDailyPair(quranData, hadithData, new Date()) : null),
        [quranData, hadithData],
    );
    /* Hisn chapters grouped by occasion (lib/daily.js OCCASIONS). */
    const occasionGroups = useMemo(() => (hisn ? groupHisnByOccasion(hisn.chapters) : null), [hisn]);
    const activeOccasion = useMemo(
        () => (occasionGroups || []).find((g) => g.id === occasionId) || null,
        [occasionGroups, occasionId],
    );

    const searching = filter.trim().length > 0;

    const searchResults = useMemo(() => {
        const f = filter.trim();
        if (!f) return [];
        return all.filter((z) => z.adhkar.includes(f) || (z.source || '').includes(f) || (z.description || '').includes(f) || (z.title || '').includes(f));
    }, [all, filter]);

    const countInputs = normalizeCountInputs(settings?.count_inputs);

    const openReader = useCallback((cat, startIndex = 0) => {
        if (!cat) return;
        setReaderCat(cat);
        setReaderState({ index: Math.min(Math.max(0, startIndex), (cat.array || []).length - 1), count: 0, done: false });
        setFilter('');
    }, []);

    const closeReader = useCallback(() => {
        setReaderCat(null);
        setReaderState(null);
        setHisnChapterId(null);
    }, []);

    /* Rukn 1.1.16: deep-link to a Hisn chapter (/hisn/:id) — open it in
     * the same reader once the deduplicated chapters are ready. */
    useEffect(() => {
        if (section !== 'hisn' || !hisn || !hisnChapterId) return;
        const ch = hisn.chapters.find((c) => c.id === hisnChapterId);
        if (ch) openReader(hisnReaderCat(ch));
    }, [section, hisn, hisnChapterId, openReader]);

    const readerItems = readerCat ? (readerCat.array || []) : [];
    const current = readerState && readerItems.length ? readerItems[Math.min(readerState.index, readerItems.length - 1)] : null;
    const currentRep = currentRepetition(readerState, readerItems);
    const prog = readerProgress(readerState, readerItems);
    const pct = prog.total ? Math.round((((readerState && readerState.done) ? prog.total : (readerState?.index || 0)) + (readerState && !readerState.done ? (readerState.count || 0) / Math.max(1, currentRep) : 0)) / prog.total * 100) : 0;

    /* One count tap: counts once; on completing the repeat count the
     * reader auto-advances (pure machine in adhkar-counter.js). */
    const tap = useCallback(() => {
        if (!readerCat || !readerState || readerState.done) return;
        const items = readerCat.array || [];
        const prevIndex = readerState.index;
        const next = tapReader(readerState, items);
        setReaderState(next);
        /* mark the just-finished dhikr complete so the category grid
         * progress reflects it */
        if (next.index !== prevIndex || next.done) {
            const finished = items[prevIndex];
            if (finished) {
                setCounts((prev) => ({ ...prev, [finished.id]: 0 }));
                /* Rukn 1.1.13: persist the completion (per day) so it can
                 * sync — 1.1.4 kept it in memory only and the snapshot
                 * section stayed empty on every device. */
                try { markAdhkarDone(finished.id); queueSyncOp('adhkar'); } catch (_) {}
            }
        }
    }, [readerCat, readerState]);

    const tapMouse = useCallback(() => {
        if (!isCountInputEnabled(countInputs, 'mouse')) return;
        tap();
    }, [countInputs, tap]);

    /* Keyboard counting — Space / Enter, only when the user enabled them.
     * Buttons handle their own keys, so ignore key events that target a
     * control (otherwise one press would count twice). */
    useEffect(() => {
        if (!readerCat || !readerState || readerState.done) return;
        const onKey = (e) => {
            const tag = e.target && e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
            if (e.key === ' ' && isCountInputEnabled(countInputs, 'space')) {
                e.preventDefault();
                tap();
            } else if (e.key === 'Enter' && isCountInputEnabled(countInputs, 'enter')) {
                e.preventDefault();
                tap();
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [readerCat, readerState, countInputs, tap]);

    const goPrev = () => {
        if (!readerState || readerState.index <= 0) return;
        setReaderState({ index: readerState.index - 1, count: 0, done: false });
    };

    const restart = () => {
        if (!readerCat) return;
        setReaderState(restartReader(readerCat.array || []));
    };

    const copy = async (z) => {
        if (!z) return;
        const ok = await copyText(z.adhkar + '\n\n' + (z.source || '') + (z.repetition > 1 ? `\nالتكرار: ${z.repetition}` : ''));
        if (ok) { setCopied(z.id); setTimeout(() => setCopied(-1), 1400); }
        else toast('تعذر النسخ', 'err');
    };

    const pickRandom = () => {
        if (!all.length) return;
        const z = all[Math.floor(Math.random() * all.length)];
        const cat = azkar.find((c) => c.key === z._key);
        if (!cat) return;
        const idx = (cat.array || []).findIndex((x) => x.id === z.id);
        openReader(cat, Math.max(0, idx));
    };

    const fontSize = settings?.font_size_adhkar || 20;
    const readerFontSize = Math.min(40, Math.max(26, fontSize + 6));

    /* Premium progress: how many azkar of a category are fully repeated. */
    const isDone = (z) => z.repetition > 1 && (counts[z.id] ?? z.repetition) <= 0;
    const doneCount = (items) => items.filter(isDone).length;
    const doneAll = doneCount(all);
    const donePct = all.length ? Math.round((doneAll / all.length) * 100) : 0;

    /* Rukn 1.1.12 — dhikr of the day: deterministic pick by day-of-year,
     * so the whole page stays full and the user gets a fresh dhikr daily. */
    const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000);
    const dailyDhikr = useMemo(() => (all.length ? all[dayOfYear % all.length] : null), [all, dayOfYear]);
    const openDailyDhikr = useCallback(() => {
        if (!dailyDhikr) return;
        const cat = azkar.find((c) => c.key === dailyDhikr._key);
        if (!cat) return;
        const idx = (cat.array || []).findIndex((x) => x.id === dailyDhikr.id);
        openReader(cat, Math.max(0, idx));
    }, [dailyDhikr, azkar, openReader]);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل الأذكار…</span></div>;
    }

    if (!azkar || !azkar.length) {
        /* The empty gate only applies to the الأذكار section — the
         * حصن المسلم and أذكاري sections work on their own data. */
        if (section === 'adhkar') {
            return <div className="page"><EmptyState icon="search" title="لا توجد أذكار متاحة" /></div>;
        }
    }

    /* ---------- full-screen single-dhikr reader ---------- */
    if (readerCat && readerState) {
        if (readerState.done) {
            return (
                <div className="page">
                    <div className="adhkar-reader fade-in">
                        <div className="reader-top">
                            <button className="btn btn-ghost btn-sm" onClick={closeReader}><ChevronRight size={14} /> {readerCat._hisnId ? 'كل الأبواب' : 'كل الفئات'}</button>
                            <span className="reader-cat-name">{readerCat.category}</span>
                        </div>
                        <div className="reader-done">
                            <CheckCircle2 size={64} color="var(--success)" />
                            <h2>تقبّل الله منك</h2>
                            <p>أتممت أذكار {readerCat.category} — {arabicNum(readerItems.length)} ذكراً</p>
                            <div className="row" style={{ gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                                <button className="btn btn-primary btn-lg" onClick={restart}><RotateCcw size={16} /> إعادة من البداية</button>
                                <button className="btn btn-ghost btn-lg" onClick={closeReader}>{readerCat._hisnId ? 'كل الأبواب' : 'كل الفئات'}</button>
                            </div>
                        </div>
                    </div>
                </div>
            );
        }
        return (
            <div className="page">
                <div className="adhkar-reader fade-in">
                    <div className="reader-top">
                        <button className="btn btn-ghost btn-sm" onClick={closeReader}><ChevronRight size={14} /> {readerCat._hisnId ? 'كل الأبواب' : 'كل الفئات'}</button>
                        <span className="reader-cat-name">{readerCat.category}</span>
                        {readerCat._hisnAudio ? (
                            <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                    const key = 'hisn-' + readerCat._hisnId;
                                    if (playing && track?.key === key) { toggle(); return; }
                                    play({ src: safeMedia(readerCat._hisnAudio), title: `${readerCat.category} — تلاوة`, local: false, key });
                                }}
                                title="تلاوة صوتية"
                            >
                                {playing && track?.key === 'hisn-' + readerCat._hisnId ? <Pause size={14} /> : <Play size={14} />}
                            </button>
                        ) : null}
                        <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => copy(current)}
                            title="نسخ الذكر"
                        >
                            {copied === current?.id ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
                        </button>
                        {/* Rukn 1.1.12: true focus mode — sidebar + top bars hide */}
                        <FullscreenButton />
                    </div>

                    <div className="reader-progress-wrap">
                        <div className="reader-progress-label">
                            <span>{arabicNum(prog.current)} / {arabicNum(prog.total)}</span>
                            <span>{pct}٪</span>
                        </div>
                        <div className="adhkar-progress reader-progress">
                            <div style={{ width: `${pct}%` }} />
                        </div>
                    </div>

                    {/* the dhikr itself — big, readable, tappable to count */}
                    <div
                        className={`reader-text-wrap ${countInputs.mouse ? 'tappable' : ''}`}
                        role={countInputs.mouse ? 'button' : undefined}
                        tabIndex={countInputs.mouse ? 0 : -1}
                        onClick={tapMouse}
                        onKeyDown={(e) => { if (e.key === 'Enter' && countInputs.mouse) tapMouse(); }}
                        title={countInputs.mouse ? 'اضغط للعدّ' : undefined}
                    >
                        {current?.title ? <div className="reader-title">{current.title}</div> : null}
                        {current?._custom ? <span className="badge badge-custom">من إضافاتك</span> : null}
                        <p className="ayah-font reader-text" style={{ fontSize: readerFontSize }}>{current?.adhkar}</p>
                        {current?.description ? <p className="reader-fadl">{current.description}</p> : null}
                        {current?.source ? <p className="reader-source">{current.source}</p> : null}
                    </div>

                    {/* the counter */}
                    <div className="reader-counter-zone">
                        <span className="reader-repeat-label">{arabicRepeatWord(currentRep)}</span>
                        <button
                            className="reader-counter"
                            onClick={tapMouse}
                            disabled={!countInputs.mouse}
                            title={countInputs.mouse ? 'اضغط للعدّ' : 'النقر بالماوس متوقف من الإعدادات'}
                            aria-label={`العدّ: ${readerState.count} من ${currentRep}`}
                        >
                            {/* Big count in plain ASCII digits: Vazirmatn draws the
                             * Arabic-Indic zero (٠) as a tiny diamond dot, which
                             * looks like a missing glyph in the large circle. */}
                            <span className="reader-count-num">{readerState.count}</span>
                            <span className="reader-count-of">من {arabicNum(currentRep)}</span>
                        </button>
                        <div className="reader-hints">
                            {countInputs.mouse ? <span>انقر للعدّ</span> : null}
                            {countInputs.space ? <span>مسطرة للعدّ</span> : null}
                            {countInputs.enter ? <span>Enter للعدّ</span> : null}
                            {!countInputs.mouse && !countInputs.space && !countInputs.enter ? <span>فعّل طريقة عدّ من الإعدادات</span> : null}
                        </div>
                        <button className="btn btn-primary btn-lg reader-count-btn" onClick={tapMouse} disabled={!countInputs.mouse}>
                            {readerState.count === 0 ? 'ابدأ العدّ' : `عدّ (${arabicNum(readerState.count)} / ${arabicNum(currentRep)})`}
                        </button>
                    </div>

                    <div className="reader-nav">
                        <button className="btn btn-ghost btn-sm" onClick={goPrev} disabled={readerState.index <= 0}>
                            <ChevronLeft size={14} /> السابق
                        </button>
                        <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                            {readerState.index + 1 < readerItems.length ? `التالي: ${readerItems[readerState.index + 1]?.title || 'الذكر التالي'}` : 'هذا آخر ذكر في الفئة'}
                        </span>
                        <button className="btn btn-ghost btn-sm" onClick={restart}><RotateCcw size={13} /> إعادة</button>
                    </div>
                </div>
            </div>
        );
    }

    /* ---------- category grid ---------- */
    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">{section === 'hisn' ? <ShieldCheck size={24} color="var(--accent)" /> : section === 'my' ? <Sparkles size={24} color="var(--accent)" /> : section === 'tasbih' ? <Hash size={24} color="var(--accent)" /> : section === 'daily' ? <BookOpen size={24} color="var(--accent)" /> : section === 'occasions' ? <Compass size={24} color="var(--accent)" /> : <Hand size={24} color="var(--accent)" />} {section === 'hisn' ? 'حصن المسلم' : section === 'my' ? 'أذكاري وأدعيتي' : section === 'tasbih' ? 'التسبيح' : section === 'daily' ? 'آية اليوم وحديث اليوم' : section === 'occasions' ? 'أدعية المناسبات' : 'الأذكار'}</h1>
                <p className="page-sub">{section === 'hisn' ? `${hisn ? hisn.chapters.length.toLocaleString('ar-EG') : '…'} باباً من أذكار اليوم والليلة مع تلاوة صوتية لكل باب` : section === 'my' ? 'أضف أذكارك وأدعيتك الخاصة — تظهر مع الأذكار الأصلية، وفي قارئ الأذكار، وفي الرسائل المنبثقة' : section === 'tasbih' ? 'اضغط المساحة أو انقر على الدائرة للعدّ' : section === 'daily' ? 'آية وحديث جديدان كل يوم — مع تنبيه ومشاركة' : section === 'occasions' ? 'أدعية كل مناسبة من حصن المسلم — بالصوت والمرجع' : `${all.length.toLocaleString('ar-EG')} ذكراً ودعاءً من الكتاب والسنة — ${(azkar || []).length.toLocaleString('ar-EG')} فئات`}</p>
            </div>

            {/* Rukn 1.1.16 — one unified tab: switch between الأذكار /
             * حصن المسلم / أذكاري وأدعيتي / التسبيح without leaving the page. */}
            <div className="row mb-16" style={{ gap: 10 }}>
                <span className="seg" role="group" aria-label="أقسام الأذكار">
                    <button className={section === 'adhkar' ? 'on' : ''} onClick={() => setSection('adhkar')}><Hand size={13} /> الأذكار</button>
                    <button className={section === 'hisn' ? 'on' : ''} onClick={() => setSection('hisn')}><ShieldCheck size={13} /> حصن المسلم</button>
                    <button className={section === 'my' ? 'on' : ''} onClick={() => setSection('my')}><Sparkles size={13} /> أذكاري وأدعيتي</button>
                    <button className={section === 'tasbih' ? 'on' : ''} onClick={() => setSection('tasbih')}><Hash size={13} /> التسبيح</button>
                    <button className={section === 'daily' ? 'on' : ''} onClick={() => setSection('daily')}><BookOpen size={13} /> آية وحديث اليوم</button>
                    <button className={section === 'occasions' ? 'on' : ''} onClick={() => setSection('occasions')}><Compass size={13} /> أدعية المناسبات</button>
                </span>
            </div>

            {section === 'tasbih' ? (
                <TasbihPage embedded />
            ) : section === 'my' ? (
                <MyAdhkarPage embedded />
            ) : section === 'hisn' ? (
                <>
                    {!hisn ? (
                        <div className="loading-block"><div className="spinner" /><span>جاري تحميل الحصن…</span></div>
                    ) : !hisn.chapters.length ? (
                        <EmptyState icon="search" title="لا توجد أبواب متاحة" />
                    ) : (
                        <>
                            <div className="adhkar-hero">
                                <div className="adhkar-hero-stat">
                                    <span className="adhkar-hero-num">{hisn.chapters.length.toLocaleString('ar-EG')}</span>
                                    <span className="adhkar-hero-label">باباً</span>
                                </div>
                                <div className="adhkar-hero-stat">
                                    <span className="adhkar-hero-num">{hisn.keptItems.toLocaleString('ar-EG')}</span>
                                    <span className="adhkar-hero-label">ذكراً ودعاءً</span>
                                </div>
                                <div className="adhkar-hero-verse ayah-font">﴿ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ ﴾</div>
                            </div>
                            {hisn.removedItems > 0 ? (
                                <p className="text-muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 12 }}>
                                    {hisn.removedItems.toLocaleString('ar-EG')} أذكار مكررة من حصن المسلم تظهر في «الأذكار» — لم تُحذف، بل تظهر مرة واحدة
                                </p>
                            ) : null}
                            {/* Same .adhkar-cat-grad cards as the الأذكار
                             * categories — one uniform premium look. */}
                            <div className="adhkar-cat-grid">
                                {hisn.chapters.map((ch) => (
                                    <button key={ch.id} className="adhkar-cat-grad" onClick={() => { setHisnChapterId(ch.id); openReader(hisnReaderCat(ch)); }}>
                                        <span className="adhkar-cat-grad-icon"><ShieldCheck size={30} /></span>
                                        <span className="adhkar-cat-grad-name">{ch.category}</span>
                                        <span className="adhkar-cat-grad-meta">{(ch.array || []).length.toLocaleString('ar-EG')} أذكار{ch.audio ? ' · مع تلاوة صوتية' : ''}</span>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                </>
            ) : section === 'daily' ? (
                <>
                    {!dailyPair ? (
                        <div className="loading-block"><div className="spinner" /><span>جاري تحميل آية اليوم وحديث اليوم…</span></div>
                    ) : (
                        <>
                            <p className="text-muted" style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
                                {new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                            </p>
                            <DailyCards
                                ayah={dailyPair.ayah}
                                hadith={dailyPair.hadith}
                                onOpenAyah={(a) => navigate('#/quran/' + a.surah)}
                            />
                            {/* Rukn 1.1.17: the daily reminder switch + time —
                             * same settings the notification service and the
                             * background helper read (Settings has them too). */}
                            <div className="adhkar-daily-card" style={{ marginTop: 14 }}>
                                <span className="adhkar-daily-label"><BellRing size={14} /> التذكير اليومي</span>
                                <span className="adhkar-daily-meta">تنبيه كل يوم يذكّرك بآية اليوم وحديث اليوم — يصلك حتى والبرنامج في علبة النظام أو مغلقاً</span>
                                <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                    <button
                                        className={`btn btn-sm ${settings?.daily_reminder !== false ? 'btn-gold' : 'btn-ghost'}`}
                                        onClick={() => setSetting && setSetting('daily_reminder', settings?.daily_reminder === false ? true : false)}
                                    >
                                        {settings?.daily_reminder !== false ? 'التنبيه مفعّل' : 'التنبيه متوقف'}
                                    </button>
                                    <label className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>وقت التنبيه</label>
                                    <input
                                        type="time"
                                        className="input"
                                        style={{ width: 120, textAlign: 'center' }}
                                        defaultValue={settings?.daily_reminder_time ? settings.daily_reminder_time.slice(0, 5) : '08:00'}
                                        onChange={(e) => { const v = e.target.value; if (v && setSetting) setSetting('daily_reminder_time', v.slice(0, 5)); }}
                                    />
                                </div>
                            </div>
                        </>
                    )}
                </>
            ) : section === 'occasions' ? (
                <>
                    {!occasionGroups ? (
                        <div className="loading-block"><div className="spinner" /><span>جاري تحميل أدعية المناسبات…</span></div>
                    ) : !activeOccasion ? (
                        <>
                            <div className="adhkar-hero">
                                <div className="adhkar-hero-stat">
                                    <span className="adhkar-hero-num">{occasionGroups.length.toLocaleString('ar-EG')}</span>
                                    <span className="adhkar-hero-label">مناسبة</span>
                                </div>
                                <div className="adhkar-hero-stat">
                                    <span className="adhkar-hero-num">{occasionGroups.reduce((n, g) => n + g.chapters.length, 0).toLocaleString('ar-EG')}</span>
                                    <span className="adhkar-hero-label">باباً من حصن المسلم</span>
                                </div>
                                <div className="adhkar-hero-verse ayah-font">﴿ وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ ﴾</div>
                            </div>
                            <div className="adhkar-cat-grid">
                                {occasionGroups.map((g) => {
                                    const Icon = OCCASION_ICONS[g.icon] || Sparkles;
                                    const duas = g.chapters.reduce((n, c) => n + (c.array || []).length, 0);
                                    return (
                                        <button key={g.id} className="adhkar-cat-grad" onClick={() => setOccasionId(g.id)}>
                                            <span className="adhkar-cat-grad-icon"><Icon size={30} /></span>
                                            <span className="adhkar-cat-grad-name">{g.title}</span>
                                            <span className="adhkar-cat-grad-meta">{g.chapters.length.toLocaleString('ar-EG')} أبواب · {duas.toLocaleString('ar-EG')} أدعية · بالصوت</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="row mb-16" style={{ gap: 10, alignItems: 'center' }}>
                                <button className="btn btn-ghost btn-sm" onClick={() => setOccasionId(null)}><ChevronRight size={14} /> كل المناسبات</button>
                                <span className="reader-cat-name">{activeOccasion.title}</span>
                            </div>
                            <div className="grid grid-1" style={{ gap: 10 }}>
                                {activeOccasion.chapters.map((ch) => {
                                    const open = openChapterId === ch.id;
                                    const items = ch.array || [];
                                    const chKey = 'occasion-ch-' + ch.id;
                                    const chPlaying = playing && track?.key === chKey;
                                    return (
                                        <div key={ch.id} className="card">
                                            <div className="occasion-chapter-head">
                                                <button className="occasion-chapter-title" onClick={() => setOpenChapterId(open ? null : ch.id)}>
                                                    <ShieldCheck size={18} color="var(--accent)" />
                                                    <span>{ch.category}</span>
                                                    <span className="chip" style={{ fontSize: 11 }}>{items.length.toLocaleString('ar-EG')} أدعية</span>
                                                </button>
                                                <span className="row" style={{ gap: 6 }}>
                                                    {ch.audio ? (
                                                        <button
                                                            className="btn btn-ghost btn-sm"
                                                            onClick={() => {
                                                                if (chPlaying) { toggle(); return; }
                                                                play({ src: safeMedia(ch.audio), title: `${ch.category} — تلاوة`, local: false, key: chKey });
                                                            }}
                                                            title="تلاوة الباب كاملاً"
                                                        >
                                                            {chPlaying ? <Pause size={14} /> : <Play size={14} />} تلاوة الباب
                                                        </button>
                                                    ) : null}
                                                    <button className="btn btn-ghost btn-sm" onClick={() => { setHisnChapterId(ch.id); openReader(hisnReaderCat(ch)); }} title="افتح في قارئ الأذكار مع العدّاد">
                                                        <BookOpen size={14} /> القارئ
                                                    </button>
                                                </span>
                                            </div>
                                            {open ? (
                                                <div>
                                                    {items.map((it) => {
                                                        const key = `occasion-${ch.id}-${it.id}`;
                                                        const isPlaying = playing && track?.key === key;
                                                        return (
                                                            <div key={it.id} className="occasion-dua">
                                                                <p className="ayah-font occasion-dua-text" style={{ fontSize }}>{it.text}</p>
                                                                <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                                                    {it.audio ? (
                                                                        <button
                                                                            className="btn btn-ghost btn-sm"
                                                                            onClick={() => {
                                                                                if (isPlaying) { toggle(); return; }
                                                                                play({ src: safeMedia(it.audio), title: `${ch.category} — دعاء`, local: false, key });
                                                                            }}
                                                                            title="استمع للدعاء"
                                                                        >
                                                                            {isPlaying ? <Pause size={14} /> : <Play size={14} />} استمع
                                                                        </button>
                                                                    ) : null}
                                                                    <button
                                                                        className="btn btn-ghost btn-sm"
                                                                        onClick={async () => {
                                                                            const ok = await copyText(`${it.text}\n\nحصن المسلم — ${ch.category}`);
                                                                            if (ok) { setOccasionCopied(key); setTimeout(() => setOccasionCopied(''), 1400); }
                                                                            else toast('تعذر النسخ', 'err');
                                                                        }}
                                                                        title="نسخ الدعاء"
                                                                    >
                                                                        {occasionCopied === key ? <Check size={14} color="var(--success)" /> : <Copy size={14} />} {occasionCopied === key ? 'تم النسخ' : 'نسخ'}
                                                                    </button>
                                                                    <span className="text-muted" style={{ fontSize: 11, fontWeight: 700 }}>حصن المسلم — {ch.category}</span>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </>
            ) : (
                <>

            <div className="adhkar-hero">
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{all.length.toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">ذكراً ودعاءً</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{azkar.length.toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">فئات</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{doneCount(all).toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">أذكار أتممت تكرارها</span>
                </div>
                <div className="adhkar-hero-verse ayah-font">﴿ فَاذْكُرُونِي أَذْكُرْكُمْ ﴾</div>
            </div>

            <div className="row mb-16" style={{ gap: 10 }}>
                <div className="search-shell grow">
                    <Search size={16} className="search-icon" />
                    <input className="input" placeholder="ابحث في الأذكار…" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </div>
                <button className="btn btn-primary" onClick={pickRandom}><Shuffle size={15} /> ذكر عشوائي</button>
            </div>

            {searching ? (
                searchResults.length ? (
                    <div className="grid grid-1" style={{ gap: 10 }}>
                        {searchResults.map((z) => (
                            <button key={z.id} className="card card-hover adhkar-search-row" onClick={() => {
                                const cat = azkar.find((c) => c.key === z._key);
                                const idx = cat ? (cat.array || []).findIndex((x) => x.id === z.id) : -1;
                                if (cat) openReader(cat, Math.max(0, idx));
                            }}>
                                <span className="chip" style={{ fontSize: 11 }}>{z._category}</span>
                                <span className="adhkar-search-text">{String(z.adhkar).slice(0, 120)}{String(z.adhkar).length > 120 ? '…' : ''}</span>
                                {z.repetition > 1 ? <span className="chip" style={{ fontSize: 11 }}>×{z.repetition}</span> : null}
                            </button>
                        ))}
                    </div>
                ) : (
                    <EmptyState icon="search" title="لا يوجد ذكر مطابق" />
                )
            ) : (
                <>
                    {/* Rukn 1.1.18: view mode (grid / list / compact), saved per section. */}
                    <div className="row mb-16" style={{ gap: 8, alignItems: 'center' }}>
                        <span className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>طريقة العرض:</span>
                        <ViewModeSwitch section="adhkar" />
                    </div>
                    <div className={`adhkar-cat-grid ${viewModeClass(viewMode)}`}>
                        {azkar.map((cat) => {
                            const Icon = ICONS[cat.icon] || Hand;
                            const catItems = all.filter((z) => z._key === cat.key);
                            const count = catItems.length;
                            const done = doneCount(catItems);
                            const pctCat = count ? Math.round((done / count) * 100) : 0;
                            return (
                                <button key={cat.key} data-cat={cat.key} className="adhkar-cat-grad" onClick={() => openReader(cat, 0)}>
                                    <span className="adhkar-cat-grad-icon"><Icon size={30} /></span>
                                    <span className="adhkar-cat-grad-name">{cat.category}</span>
                                    <span className="adhkar-cat-grad-meta">{count.toLocaleString('ar-EG')} أذكار{done ? ` · أتممت ${done.toLocaleString('ar-EG')}` : ''}{customByCat[cat.key] ? ` · منها ${customByCat[cat.key].toLocaleString('ar-EG')} من إضافاتك` : ''}</span>
                                    <span className="adhkar-cat-grad-bar"><span style={{ width: `${pctCat}%` }} /></span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Rukn 1.1.12 — fills the page below the grid: dhikr of
                      * the day + today's progress, so there is no dead space. */}
                    <div className="adhkar-daily-grid">
                        {dailyDhikr ? (
                            <div className="adhkar-daily-card">
                                <span className="adhkar-daily-label"><Sparkles size={14} /> ذكر اليوم</span>
                                <p className="adhkar-daily-text ayah-font">{String(dailyDhikr.adhkar).slice(0, 220)}{String(dailyDhikr.adhkar).length > 220 ? '…' : ''}</p>
                                <span className="adhkar-daily-meta">{dailyDhikr._category}{dailyDhikr.source ? ` · ${dailyDhikr.source}` : ''}{dailyDhikr.repetition > 1 ? ` · يُقال ${dailyDhikr.repetition} مرات` : ''}</span>
                                <div><button className="btn btn-gold btn-sm" onClick={openDailyDhikr}><BookOpen size={13} /> افتح الذكر وابدأ العدّ</button></div>
                            </div>
                        ) : null}
                        <div className="adhkar-daily-card">
                            <span className="adhkar-daily-label"><CheckCircle2 size={14} /> تقدّمك اليوم</span>
                            <span style={{ fontSize: 26, fontWeight: 900, color: 'var(--gold)' }}>{arabicNum(doneAll)} <span style={{ fontSize: 14, color: 'var(--text-2)' }}>/ {arabicNum(all.length)} ذكراً أتممت تكرارها</span></span>
                            <span className="adhkar-daily-bar"><span style={{ width: `${donePct}%` }} /></span>
                            <span className="adhkar-daily-meta">{donePct}٪ من الأذكار مكتملة — افتح أي فئة وتابع العدّ لتزيدها</span>
                            <div><button className="btn btn-ghost btn-sm" onClick={pickRandom}><Shuffle size={13} /> ذكر عشوائي</button></div>
                        </div>
                    </div>
                </>
            )}
                </>
            )}
        </div>
    );
}
