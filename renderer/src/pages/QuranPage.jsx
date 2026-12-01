import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, Search, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, Copy, Check, BookOpenText, Languages, List, Rows3, BookOpen, Maximize, Minimize, TrendingUp, Play, Pause, Volume2, X, Bookmark, StickyNote, Highlighter, Share2, MoreVertical, Palette, Sparkles, Info, ImagePlus, Mic2 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { navigate, useRoute, goBack } from '../lib/router';
import { useEscape } from '../lib/escape';
import EmptyState from '../components/EmptyState';
import {
    TOTAL_JUZ, juzPages, surahOfPage,
    loadState, saveState, todaysWird, completeWird, wirdReadingProgress,
} from '../lib/khatmah';
import { pageOfVerse, flipStepForKey } from '../lib/mushaf-pages';
import { hizbLabel, juzOfAyah, juzStartPage, JUZ_STARTS } from '../lib/mushaf-hizb';
import {
    recordLastPage, isPageBookmarked, togglePageBookmark,
    isAyahBookmarked, toggleAyahBookmark,
    setNote, getNote, hasNote,
    HIGHLIGHT_COLORS, setHighlight, getHighlight,
} from '../lib/mushaf-marks';
import { useAudio } from '../lib/audio.jsx';
import { recordWirdDone } from '../lib/habits';
import {
    buildFillFlow, paginateFillFlow, estimateCharsPerScreen,
    fillPageIndexForAyah, fillAyahIndexForPage, fillReadFraction,
    wirdProgressByAyah, availableTafsirOptions, normalizeTafsirId,
    tafsirOption, indexTafsir, ayahAudioUrl, hasPerAyahAudio,
    nextAyahInSurah, resolveAyahReciterId, EVERYAYAH_RECITERS,
} from '../lib/mushaf-fill';
import { shortcutActionFromEvent } from '../lib/keyboard-shortcuts';
import { enterFullscreen, exitFullscreen, consumeFullscreenRequest, dispatchFullscreen } from '../lib/fullscreen';
/* Rukn 1.1.17 (tadabbur): word-by-word, tajweed colors, i'rab, asbab,
 * surah info, topics/roots, translations, Warsh, ayah image cards,
 * sleep timer + speed, audio translation. */
import {
    wordRecord, splitAyahWords,
    WORD_COUNT_MISMATCH, normalizeTranslationId, translationOption,
    translationAudioUrl, TRANSLATION_AUDIO, SLEEP_OPTIONS, PLAYBACK_SPEEDS,
    formatSleepRemaining, warshPagesOfSurah, warshHafsNo,
} from '../lib/tadabbur';
import TadabburPanel, { TadabburWordFallback } from '../components/TadabburPanel';
import TajweedText, { TajweedLegend } from '../components/TajweedLegend';
import SurahInfoDrawer from '../components/SurahInfoDrawer';
import AyahImageCard from '../components/AyahImageCard';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

/* verses live in Array_Verses as one object { "0": {id,ar,en}, ... } */
function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

const BASMALAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

/* Rukn 1.1.16: group a surah's verses by their REAL Madinah mushaf page
 * (lib/mushaf-pages.js — Tanzil page metadata, 604 pages). One screen
 * shows one full Quran page, like a real mushaf page — not the old
 * 950-character chunks. Returns [{ page, chunk }] sorted by page. */
function mushafPagesOfSurah(verses, surahNo) {
    const byPage = new Map();
    for (const v of verses) {
        const p = pageOfVerse(surahNo, v.id);
        if (!byPage.has(p)) byPage.set(p, []);
        byPage.get(p).push(v);
    }
    return [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([page, chunk]) => ({ page, chunk }));
}

/* Rukn 1.1.17: every ayah is tappable — tap to hear the reciter read
 * FROM that ayah (see playAyah in QuranSurah). The ayah being read is
 * highlighted gold; tapping it again pauses. */
/* Rukn 1.1.17: is this ayah inside the current selection? */
function isSelected(selection, surahNo, ayah) {
    if (!selection) return false;
    return Number(selection.surah) === Number(surahNo)
        && Number(ayah) >= Number(selection.from) && Number(ayah) <= Number(selection.to);
}

/* Rukn 1.1.17: background colour of a highlight id (HIGHLIGHT_COLORS
 * comes from lib/mushaf-marks.js); null when the ayah is not highlighted. */
function highlightBg(colorId) {
    const c = (HIGHLIGHT_COLORS || []).find((x) => x.id === colorId);
    return c ? c.bg : null;
}

/* Rukn 1.1.17 (tadabbur): the ayah's inner text — plain, word-by-word
 * (each word a tappable span that opens the word panel), or
 * tajweed-colored. Word spans stop the click and the pointer-down so
 * tapping a word never starts playback or a long-press selection. */
function AyahInnerText({ text, surahNo, ayahNo, mode, runs, onWordTap, warsh }) {
    if (mode === 'words' && onWordTap) {
        const words = splitAyahWords(text);
        return (
            <span className={`mushaf-ayah${warsh ? ' warsh-font' : ''}`} lang="ar" dir="rtl">
                {words.map((w, i) => (
                    <React.Fragment key={i}>
                        <span role="button" tabIndex={0} className="mushaf-word-btn"
                            title="اضغط لترى معنى الكلمة وجذرها"
                            onClick={(e) => { e.stopPropagation(); onWordTap(surahNo, ayahNo, i); }}
                            onPointerDown={(e) => { e.stopPropagation(); }}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onWordTap(surahNo, ayahNo, i); } }}>
                            {w}
                        </span>
                        {i < words.length - 1 ? ' ' : ''}
                    </React.Fragment>
                ))}
            </span>
        );
    }
    if (mode === 'tajweed') {
        return <TajweedText text={text} runs={runs} className={`mushaf-ayah${warsh ? ' warsh-font' : ''}`} />;
    }
    return <span className={`mushaf-ayah${warsh ? ' warsh-font' : ''}`} lang="ar" dir="rtl">{text}</span>;
}

function VerseFlow({ verses, fontSize, surahNo, playingAyah, isPlaying, onAyahTap, selection, onAyahPressStart, onAyahPressEnd, onAyahContext, tadabburMode, tajweedRuns, onWordTap, warsh }) {
    return (
        <div className="mushaf-text" style={{ fontSize }}>
            {verses.map((v) => {
                const isCurrent = playingAyah && Number(playingAyah.surah) === Number(surahNo) && Number(playingAyah.ayah) === Number(v.id);
                const sel = isSelected(selection, surahNo, v.id);
                const cls = `mushaf-ayah-btn${isCurrent ? ' mushaf-ayah-playing' : ''}${isCurrent && isPlaying ? ' mushaf-ayah-playing-now' : ''}${sel ? ' mushaf-ayah-selected' : ''}`;
                const hl = getHighlight(Number(surahNo), Number(v.id));
                const hlBg = hl ? highlightBg(hl) : null;
                const saved = isAyahBookmarked(Number(surahNo), Number(v.id));
                const noted = hasNote(Number(surahNo), Number(v.id));
                const inner = (
                    <>
                        <AyahInnerText text={v.ar} surahNo={surahNo} ayahNo={Number(v.id)} mode={tadabburMode} runs={tajweedRuns ? tajweedRuns[String(v.id)] : null} onWordTap={onWordTap} warsh={warsh} />
                        <span className="mushaf-aya-end-wrap">
                            <span className="mushaf-aya-end">۝</span>
                            <span className="mushaf-aya-num">{arabicNum(v.id)}</span>
                        </span>
                        {saved || noted ? <span className="mushaf-ayah-mark" title={saved ? 'آية محفوظة' : 'لها تعليق'} /> : null}
                    </>
                );
                /* Rukn 1.1.18: the ayah is a <span> (a <button> may not
                 * contain the interactive word spans), and the space
                 * after each ayah sits OUTSIDE the element — a space
                 * inside the padded element made every ayah look like
                 * a separate block (the "disconnected verses"
                 * complaint); now verses flow like the printed mushaf. */
                return onAyahTap ? (
                    <React.Fragment key={v.id}>
                        <span role="button" tabIndex={0} className={cls} data-ayah={v.id}
                            style={hlBg && !sel ? { backgroundColor: hlBg } : undefined}
                            title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط للاستماع من هذه الآية'}
                            aria-label={`استمع من الآية ${arabicNum(v.id)}`}
                            onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; if (onAyahPressStart) onAyahPressStart(Number(surahNo), Number(v.id)); }}
                            onPointerUp={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                            onPointerLeave={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                            onPointerCancel={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                            onContextMenu={(e) => { if (onAyahContext) onAyahContext(e, Number(surahNo), Number(v.id)); }}
                            onClick={() => onAyahTap(Number(surahNo), Number(v.id))}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAyahTap(Number(surahNo), Number(v.id)); } }}>{inner}</span>{' '}
                    </React.Fragment>
                ) : (
                    <React.Fragment key={v.id}><span>{inner}</span>{' '}</React.Fragment>
                );
            })}
        </div>
    );
}

/* Rukn 1.1.17: fill-mode flow — ayahs stream across Madinah page
 * boundaries; every boundary is a subtle gold marker with the REAL
 * page number (pageOfVerse), so the reader always knows where in the
 * printed mushaf they are. */
function FillPageFlow({ ayahs, fontSize, surahNo, playingAyah, isPlaying, onAyahTap, selection, onAyahPressStart, onAyahPressEnd, onAyahContext, tadabburMode, tajweedRuns, onWordTap }) {
    let lastPage = null;
    return (
        <div className="mushaf-text" style={{ fontSize }}>
            {ayahs.map((a) => {
                const marker = a.page !== lastPage ? (
                    <span key={`m-${a.page}`} className="mushaf-fill-marker" aria-label={`صفحة ${arabicNum(a.page)} من المصحف`}>
                        <i /> صفحة {arabicNum(a.page)} <i />
                    </span>
                ) : null;
                lastPage = a.page;
                const isCurrent = playingAyah && Number(playingAyah.surah) === Number(surahNo) && Number(playingAyah.ayah) === Number(a.ayah);
                const sel = isSelected(selection, surahNo, a.ayah);
                const cls = `mushaf-ayah-btn${isCurrent ? ' mushaf-ayah-playing' : ''}${isCurrent && isPlaying ? ' mushaf-ayah-playing-now' : ''}${sel ? ' mushaf-ayah-selected' : ''}`;
                const hl = getHighlight(Number(surahNo), Number(a.ayah));
                const hlBg = hl ? highlightBg(hl) : null;
                const saved = isAyahBookmarked(Number(surahNo), Number(a.ayah));
                const noted = hasNote(Number(surahNo), Number(a.ayah));
                return (
                    <span key={a.ayah}>
                        {marker}
                        <span role="button" tabIndex={0} className={cls} data-ayah={a.ayah}
                            style={hlBg && !sel ? { backgroundColor: hlBg } : undefined}
                            title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط للاستماع من هذه الآية'}
                            aria-label={`استمع من الآية ${arabicNum(a.ayah)}`}
                            onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; if (onAyahPressStart) onAyahPressStart(Number(surahNo), Number(a.ayah)); }}
                            onPointerUp={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                            onPointerLeave={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                            onPointerCancel={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                            onContextMenu={(e) => { if (onAyahContext) onAyahContext(e, Number(surahNo), Number(a.ayah)); }}
                            onClick={() => onAyahTap(Number(surahNo), Number(a.ayah))}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAyahTap(Number(surahNo), Number(a.ayah)); } }}>
                            <AyahInnerText text={a.text} surahNo={surahNo} ayahNo={Number(a.ayah)} mode={tadabburMode} runs={tajweedRuns ? tajweedRuns[String(a.ayah)] : null} onWordTap={onWordTap} />
                            <span className="mushaf-aya-end-wrap">
                                <span className="mushaf-aya-end">۝</span>
                                <span className="mushaf-aya-num">{arabicNum(a.ayah)}</span>
                            </span>
                            {saved || noted ? <span className="mushaf-ayah-mark" title={saved ? 'آية محفوظة' : 'لها تعليق'} /> : null}
                        </span>{' '}
                    </span>
                );
            })}
        </div>
    );
}

/* Rukn 1.1.18: verse-by-verse reading — one ayah at a time, large,
 * with its tafsir below and prev/next navigation (across surahs at
 * the edges). The calmest way to read with understanding. */
function VerseByVerse({ verses, verseIdx, onVerse, fontSize, surahNo, tafseer, tafsirName, playingAyah, isPlaying, onAyahTap, hasPrevSurah, hasNextSurah }) {
    const v = verses[Math.min(verseIdx, Math.max(0, verses.length - 1))];
    if (!v) return null;
    const ayahNo = Number(v.hafs || v.id);
    const tafsirText = tafseer ? tafseer.get(`${surahNo}:${ayahNo}`) : undefined;
    const isCurrent = playingAyah && Number(playingAyah.surah) === Number(surahNo) && Number(playingAyah.ayah) === ayahNo;
    return (
        <div className="verse-mode fade-in">
            <div className="mushaf-card verse-mode-card">
                <div className="verse-mode-head">
                    <span className="chip" style={{ fontSize: 12 }}>الآية {arabicNum(ayahNo)} من {arabicNum(verses.length)}</span>
                    <button
                        type="button"
                        className={`btn btn-sm ${isCurrent ? 'btn-warn' : 'btn-gold'}`}
                        onClick={() => onAyahTap(Number(surahNo), ayahNo)}
                        title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط للاستماع من هذه الآية'}
                    >
                        {isCurrent && isPlaying ? <Pause size={14} /> : <Play size={14} />} {isCurrent && isPlaying ? 'إيقاف مؤقت' : 'استمع للآية'}
                    </button>
                </div>
                <p className="ayah-font verse-mode-ayah" style={{ fontSize: Math.max(fontSize + 8, 34) }}>{v.ar} <span className="mushaf-aya-end-wrap"><span className="mushaf-aya-end">۝</span><span className="mushaf-aya-num">{arabicNum(ayahNo)}</span></span></p>
                <div className="divider" style={{ margin: '18px 0' }} />
                <div className="verse-mode-tafsir">
                    <div className="text-gold mb-8" style={{ fontWeight: 800, fontSize: 13 }}><BookOpenText size={14} /> {tafsirName || 'التفسير'}</div>
                    <p className="text-2" style={{ fontSize: 15.5, lineHeight: 2.2 }}>{tafsirText || 'لا يوجد تفسير لهذه الآية في هذا المصدر.'}</p>
                </div>
            </div>
            <div className="verse-mode-nav">
                <button type="button" className="btn btn-ghost" disabled={verseIdx <= 0 && !hasPrevSurah} onClick={() => onVerse(-1)}><ChevronRight size={16} /> الآية السابقة</button>
                <span className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>{arabicNum(Math.min(verseIdx, verses.length - 1) + 1)} / {arabicNum(verses.length)}</span>
                <button type="button" className="btn btn-ghost" disabled={verseIdx >= verses.length - 1 && !hasNextSurah} onClick={() => onVerse(1)}>الآية التالية <ChevronLeft size={16} /></button>
            </div>
        </div>
    );
}

/* Rukn 1.1.17: tafsir panel — the chosen tafsir for the visible ayahs,
 * ayah text + verbatim tafsir, with exact source attribution. */
function TafsirPanel({ ayahs, surahNo, tafseer, option, onClose, onOpenFull }) {
    return (
        <div className="tafsir-panel fade-in" role="region" aria-label={`تفسير — ${option.name}`}>
            <div className="tafsir-panel-head">
                <span className="tafsir-panel-title"><BookOpenText size={15} color="var(--gold)" /> {option.name}</span>
                <span className="tafsir-panel-source">{option.source}</span>
                <span className="row" style={{ gap: 6 }}>
                    <button className="btn btn-ghost btn-sm" onClick={onOpenFull}>التفسير الكامل</button>
                    <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق التفسير"><X size={15} /></button>
                </span>
            </div>
            {ayahs.map((v) => {
                const ayaNo = Number(v.id ?? v.ayah);
                const text = tafseer ? tafseer.get(`${surahNo}:${ayaNo}`) : undefined;
                return (
                    <div key={ayaNo} className="tafsir-row">
                        <div className="tafsir-row-ayah ayah-font">{v.ar ?? v.text} <span className="tafsir-row-num">﴿{arabicNum(ayaNo)}﴾</span></div>
                        <p className="tafsir-row-text">{text || 'لا يوجد تفسير لهذه الآية في هذا المصدر.'}</p>
                    </div>
                );
            })}
        </div>
    );
}

/* Rukn 1.1.17: juz names (ordinal words) for the navigation drawer. */
const JUZZ_NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
    'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
    'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];

/* Rukn 1.1.17: mushaf colour themes — mini page-mock previews. */
const MUSHAF_COLORS = [
    { id: 'dark', label: 'داكن', bg: '#232227', text: '#f3ead3' },
    { id: 'light', label: 'فاتح', bg: '#ffffff', text: '#1a1a1a' },
    { id: 'cream', label: 'كريمي', bg: '#f7f1e3', text: '#221d12' },
    { id: 'blue', label: 'أزرق', bg: '#e8f1f2', text: '#12303a' },
];

/* Rukn 1.1.17: 8-point star ornament (two overlapping squares, like
 * the rub el hizb ۞) with the surah number inside — SVG only. */
function StarOrnament({ num }) {
    return (
        <svg className="drawer-star" viewBox="0 0 40 40" aria-hidden="true">
            <rect x="9" y="9" width="22" height="22" />
            <rect x="9" y="9" width="22" height="22" transform="rotate(45 20 20)" />
            <text x="20" y="24.5" textAnchor="middle">{arabicNum(num)}</text>
        </svg>
    );
}

/* Rukn 1.1.17: navigation drawer — replaces the old index card.
 * Overlay + side panel (RTL), works in normal and fullscreen reading.
 * Top: المحفوظات / التعليقات. Tabs: سور (grouped under juz headings)
 * and أجزاء (30 juz cards). Tapping a surah or juz opens it. */
function MushafDrawer({ quran, currentSurah, wirdMode, onClose }) {
    const [tab, setTab] = useState('surah');
    const surahsByJuz = useMemo(() => {
        const map = new Map();
        for (let j = 1; j <= TOTAL_JUZ; j++) map.set(j, []);
        for (const s of quran) {
            const j = juzOfAyah(s.Number, 1);
            if (map.has(j)) map.get(j).push(s);
        }
        return map;
    }, [quran]);
    const goSurah = (n, extra) => {
        onClose();
        const q = new URLSearchParams();
        if (wirdMode) q.set('wird', '1');
        if (extra) for (const [k, v] of Object.entries(extra)) q.set(k, String(v));
        const qs = q.toString();
        navigate('/quran/' + n + (qs ? '?' + qs : ''));
    };
    return (
        <div className="mushaf-drawer-overlay fade-in" onClick={onClose} role="presentation">
            <aside className="mushaf-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="فهرس المصحف">
                <div className="mushaf-drawer-head">
                    <span className="mushaf-drawer-title"><List size={16} color="var(--gold)" /> فهرس المصحف</span>
                    <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق الفهرس"><X size={16} /></button>
                </div>
                <div className="mushaf-drawer-top">
                    <button className="btn btn-gold btn-sm" onClick={() => { onClose(); navigate('/quran/bookmarks'); }}><Bookmark size={14} /> المحفوظات</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => { onClose(); navigate('/quran/bookmarks?tab=notes'); }}><StickyNote size={14} /> التعليقات</button>
                </div>
                <span className="seg mushaf-drawer-tabs" role="tablist" aria-label="فهرس المصحف">
                    <button className={tab === 'surah' ? 'on' : ''} onClick={() => setTab('surah')}>السور</button>
                    <button className={tab === 'juz' ? 'on' : ''} onClick={() => setTab('juz')}>الأجزاء</button>
                </span>
                <div className="mushaf-drawer-body">
                    {tab === 'surah' ? (
                        Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                            <div key={j}>
                                <div className="mushaf-drawer-juz">الجزء {JUZZ_NAMES[j - 1]} — ص {arabicNum(juzStartPage(j))}</div>
                                {(surahsByJuz.get(j) || []).map((s) => (
                                    <button key={s.Number} className={`mushaf-drawer-surah ${s.Number === currentSurah ? 'active' : ''}`} onClick={() => goSurah(s.Number)}>
                                        <StarOrnament num={s.Number} />
                                        <span className="grow">
                                            <span className="ayah-font mushaf-drawer-surah-name">{s.Name}</span>
                                            <span className="mushaf-drawer-surah-meta">{arabicNum(s.Number_Verses || 0)} آية</span>
                                        </span>
                                        <ChevronLeft size={14} className="text-muted" />
                                    </button>
                                ))}
                            </div>
                        ))
                    ) : (
                        Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => {
                            const start = JUZ_STARTS[j - 1];
                            const startSurah = start ? quran.find((s) => s.Number === start[0]) : null;
                            const page = juzStartPage(j);
                            return (
                                <button key={j} className="mushaf-drawer-juzcard" onClick={() => startSurah && goSurah(startSurah.Number, { page })}>
                                    <span className="mushaf-drawer-juznum">{arabicNum(j)}</span>
                                    <span className="grow">
                                        <span className="mushaf-drawer-juzcard-title">الجزء {JUZZ_NAMES[j - 1]}</span>
                                        <span className="mushaf-drawer-surah-meta">يبدأ من {startSurah ? `سورة ${startSurah.Name}` : ''} · ص {arabicNum(page)}</span>
                                    </span>
                                    <ChevronLeft size={14} className="text-muted" />
                                </button>
                            );
                        })
                    )}
                </div>
            </aside>
        </div>
    );
}

/* Rukn 1.1.17: floating ayah-selection toolbar — fixed bottom-center
 * gold pill. تشغيل plays from the first selected ayah and stops after
 * the last; ملاحظات / حفظ / تظليل / نسخ / مشاركة act on the range;
 * ⋮ opens the tafsir panel + a jump to المحفوظات. */
function AyahSelectionToolbar({ selection, onPlay, onNote, onSave, onHighlight, onCopy, onShare, onTafsir, onGoBookmarks, onClear }) {
    const [showColors, setShowColors] = useState(false);
    const [showMore, setShowMore] = useState(false);
    if (!selection) return null;
    const count = selection.to - selection.from + 1;
    return (
        <div className="ayah-selection-toolbar fade-in" role="toolbar" aria-label="خيارات الآيات المحددة">
            <span className="ayah-selection-count">{count === 1 ? `الآية ${arabicNum(selection.from)}` : `الآيات ${arabicNum(selection.from)} – ${arabicNum(selection.to)}`}</span>
            <button type="button" onClick={onPlay}><Play size={15} /> تشغيل</button>
            <button type="button" onClick={onNote}><StickyNote size={15} /> ملاحظات</button>
            <button type="button" onClick={onSave}><Bookmark size={15} /> حفظ</button>
            <button type="button" className={showColors ? 'on' : ''} onClick={() => { setShowColors((v) => !v); setShowMore(false); }}><Highlighter size={15} /> تظليل</button>
            <button type="button" onClick={onCopy}><Copy size={15} /> نسخ</button>
            <button type="button" onClick={onShare}><Share2 size={15} /> مشاركة</button>
            <button type="button" className="ayah-selection-more" onClick={() => { setShowMore((v) => !v); setShowColors(false); }} aria-label="خيارات إضافية"><MoreVertical size={15} /></button>
            <button type="button" className="ayah-selection-close" onClick={onClear} aria-label="إلغاء التحديد"><X size={15} /></button>
            {showColors ? (
                <span className="ayah-selection-colors">
                    {HIGHLIGHT_COLORS.map((c) => (
                        <button key={c.id} type="button" className="ayah-highlight-swatch" style={{ background: c.bg }} title={c.label} aria-label={`تظليل بلون ${c.label}`} onClick={() => onHighlight(c.id)} />
                    ))}
                    <button type="button" className="ayah-highlight-clear" onClick={() => onHighlight(null)}>بدون تظليل</button>
                </span>
            ) : null}
            {showMore ? (
                <span className="ayah-selection-more-menu">
                    <button type="button" onClick={onTafsir}><BookOpenText size={14} /> التفسير</button>
                    <button type="button" onClick={onGoBookmarks}><Bookmark size={14} /> الانتقال إلى المحفوظات</button>
                </span>
            ) : null}
        </div>
    );
}

/* Rukn 1.1.17: note editor modal — write a note on one ayah (opened
 * from the selection toolbar); saving an empty note clears it. */
/* Rukn 1.1.18: right-click / long-press menu on an ayah in the mushaf.
 * The mushaf is flowing TEXT (not images), so the ayah under the cursor
 * is known exactly — the menu offers the same actions as the bottom
 * toolbar plus "listen with a specific reciter" (one ayah only). */
function AyahContextMenu({ menu, onClose, onPlay, onNote, onSave, onHighlight, onCopy, onShare, onTafsir, onPlayWithReciter }) {
    const [showReciters, setShowReciters] = useState(false);
    if (!menu) return null;
    const x = Math.max(8, Math.min(menu.x, (typeof window !== 'undefined' ? window.innerWidth : 900) - 280));
    const y = Math.max(8, Math.min(menu.y, (typeof window !== 'undefined' ? window.innerHeight : 700) - 380));
    return (
        <div className="ayah-context-menu fade-in" style={{ top: y, left: x }} role="menu" aria-label="خيارات الآية">
            <div className="ayah-context-title">الآية {arabicNum(menu.ayah)}</div>
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); onPlay(); }}><Play size={16} /> تشغيل الآية</button>
            <button type="button" className="ayah-context-item" onClick={() => setShowReciters((v) => !v)}>
                <Mic2 size={16} /> استماع لقارئ معيّن <span className="ayah-context-caret">{showReciters ? '▲' : '▼'}</span>
            </button>
            {showReciters ? (
                <div className="ayah-context-reciters">
                    {EVERYAYAH_RECITERS.map((r) => (
                        <button key={r.id} type="button" className="ayah-context-item ayah-context-reciter" onClick={() => { onClose(); onPlayWithReciter(r.id); }}>
                            <Volume2 size={15} /> {r.name}
                            <span className="ayah-context-note">آية واحدة</span>
                        </button>
                    ))}
                    <div className="ayah-context-hint">يُنزَّل صوت الآية فقط (إن لم يكن موجودًا) ثم يُشغَّل — لا السورة كاملة.</div>
                </div>
            ) : null}
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); onNote(); }}><StickyNote size={16} /> ملاحظات</button>
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); onSave(); }}><Bookmark size={16} /> حفظ</button>
            <div className="ayah-context-row">
                <span className="ayah-context-label"><Highlighter size={16} /> تظليل</span>
                <span className="ayah-context-swatches">
                    {HIGHLIGHT_COLORS.map((c) => (
                        <button key={c} type="button" className="ayah-context-swatch" style={{ background: c }} aria-label="لون تظليل" onClick={() => { onClose(); onHighlight(c); }} />
                    ))}
                </span>
            </div>
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); onCopy(); }}><Copy size={16} /> نسخ</button>
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); onShare(); }}><Share2 size={16} /> مشاركة</button>
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); onTafsir(); }}><BookOpenText size={16} /> التفسير</button>
        </div>
    );
}

function NoteEditorModal({ surah, ayah, surahName, initial, onSave, onClose }) {
    const [text, setText] = useState(initial || '');
    return (
        <div className="note-editor-overlay" onClick={onClose}>
            <div className="note-editor-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="تعليق على الآية">
                <div className="note-editor-head">
                    <span><StickyNote size={16} color="var(--gold)" /> تعليق — {surahName} · الآية {arabicNum(ayah)}</span>
                    <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق"><X size={15} /></button>
                </div>
                <textarea className="input note-editor-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب تعليقك على هذه الآية…" rows={5} autoFocus />
                <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                    <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                    <button className="btn btn-gold" onClick={() => onSave(text)}>حفظ التعليق</button>
                </div>
            </div>
        </div>
    );
}

/* Rukn 1.1.17: mushaf colour picker — 4 mini page mocks, one tap
 * saves the choice (setting mushaf_color) and re-skins the reader. */
function MushafColorPicker({ current, onPick, onClose }) {
    return (
        <div className="card mushaf-color-picker fade-in">
            <div className="mushaf-color-picker-head">
                <Palette size={15} color="var(--gold)" /> لون المصحف
                <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق"><X size={14} /></button>
            </div>
            <div className="mushaf-color-options">
                {MUSHAF_COLORS.map((c) => (
                    <button key={c.id} className={`mushaf-color-option ${current === c.id ? 'active' : ''}`} onClick={() => onPick(c.id)}>
                        <span className="mushaf-color-preview" style={{ background: c.bg, color: c.text }}>
                            <span className="mushaf-color-preview-line" />
                            <span className="mushaf-color-preview-line short" />
                            <span className="mushaf-color-preview-num">۝</span>
                        </span>
                        <span>{c.label}</span>
                        {current === c.id ? <Check size={13} color="var(--gold)" /> : null}
                    </button>
                ))}
            </div>
        </div>
    );
}

/* Rukn 1.1.2: live wird position inside the reader — a premium strip
 * with a progress curve (منحنى تقدم): the reader's position inside
 * today's wird (pages read / total, pages remaining, percent). It moves
 * as the user flips or scrolls; it is a position, not a completion log. */
function WirdProgressStrip({ progress, wird }) {
    if (!progress || !wird) return null;
    const pct = progress.percent;
    const arcLen = 113; // half-circumference, r = 36
    return (
        <div className="wird-progress-strip fade-in" role="status" aria-label={`تقدم الورد: ${pct} بالمئة`}>
            <svg className="wird-curve" width="86" height="50" viewBox="0 0 86 50" aria-hidden="true">
                <path d="M7 45 A36 36 0 0 1 79 45" fill="none" stroke="var(--surface-3)" strokeWidth="7" strokeLinecap="round" />
                <path d="M7 45 A36 36 0 0 1 79 45" fill="none" stroke="var(--gold)" strokeWidth="7" strokeLinecap="round"
                    strokeDasharray={`${Math.max(0, Math.min(arcLen, (pct / 100) * arcLen))} ${arcLen}`} />
            </svg>
            <div className="wird-curve-num">{arabicNum(pct)}٪</div>
            <div className="grow">
                <div className="wird-progress-title"><TrendingUp size={15} color="var(--gold)" /> منحنى تقدم الورد — موضعك في ورد اليوم</div>
                <div className="wird-progress">
                    <div style={{ width: `${pct}%` }} />
                </div>
                <div className="wird-progress-text">
                    قرأت {fmt(progress.read)} من {fmt(wird.count)} صفحة — بقي {fmt(progress.remaining)} صفحة
                    <span className="text-muted"> · أنت الآن في صفحة {fmt(progress.currentPage)} من ورد اليوم (من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)})</span>
                </div>
            </div>
        </div>
    );
}

function QuranSurah({ surahNo, quran }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const route = useRoute();
    const wirdMode = route.query?.wird === '1';
    /* Rukn 1.1.17 (tadabbur): reading modes + opt-in translation.
     * Arabic is always first; translations are opt-in per ayah
     * (settings.mushaf_translation: 'none' | 'en' | 'ur'). */
    const tadabburMode = (settings?.mushaf_tadabbur_mode === 'words' || settings?.mushaf_tadabbur_mode === 'tajweed')
        ? settings.mushaf_tadabbur_mode : 'off';
    const riwaya = settings?.mushaf_riwaya === 'warsh' ? 'warsh' : 'hafs';
    const trLang = normalizeTranslationId(settings?.mushaf_translation);
    const trAudioOn = settings?.mushaf_translation_audio === true;
    const [selectedWord, setSelectedWord] = useState(null); // {surah, ayah, wordIndex, word}
    const [showSurahInfo, setShowSurahInfo] = useState(false);
    const [cardAyah, setCardAyah] = useState(null); // {surah, ayah, text}
    const [wordsData, setWordsData] = useState(null);
    const [irabData, setIrabData] = useState(null);
    const [tajweedData, setTajweedData] = useState(null);
    const [asbabData, setAsbabData] = useState(null);
    const [surahInfoData, setSurahInfoData] = useState(null);
    const [urTrData, setUrTrData] = useState(null);
    const [warshData, setWarshData] = useState(null);
    const [copied, setCopied] = useState(false);
    const [showDrawer, setShowDrawer] = useState(false);
    /* Rukn 1.1.17: selection + marks state (drawer, toolbar, colour picker, note editor). Marks live in lib/mushaf-marks.js. */
    const [selection, setSelection] = useState(null); // { surah, anchor, from, to }
    /* Rukn 1.1.18: right-click / long-press menu at the cursor
     * { x, y, surah, ayah } — replaces relying on the distant bottom bar. */
    const [ctxMenu, setCtxMenu] = useState(null);
    /* Rukn 1.1.18: display-layout settings — where each reader panel
     * appears (below the ayah or in a side panel), and the page number. */
    const tafsirPosition = settings?.tafsir_position === 'side' ? 'side' : 'below';
    const translationPosition = settings?.translation_position === 'side' ? 'side' : 'below';
    const tadabburPosition = settings?.tadabbur_position === 'side' ? 'side' : 'below';
    const pageNumTop = settings?.page_number_position === 'top';
    const [marksVersion, setMarksVersion] = useState(0);
    const [showColorPicker, setShowColorPicker] = useState(false);
    const [noteAyah, setNoteAyah] = useState(null);
    const pressTimer = useRef(null);
    const pressFired = useRef(false);
    /* Rukn 1.1.16: Esc closes one level at a time — note editor, * colour picker, ayah selection, drawer — then leaves the surah. */
    useEscape(() => {
        if (noteAyah != null) { setNoteAyah(null); return; }
        if (showColorPicker) { setShowColorPicker(false); return; }
        if (selection) { setSelection(null); return; }
        if (showDrawer) { setShowDrawer(false); return; }
        goBack();
    });
    const [flipPage, setFlipPage] = useState(() => (route.query.page === 'last' ? Number.MAX_SAFE_INTEGER : 0));
    const [wirdDone, setWirdDone] = useState(false);
    /* Rukn 1.1.2: fullscreen reading — true Electron fullscreen
     * (BrowserWindow.setFullScreen, Windows + Linux), session toggle
     * only, never forced at launch. F11 / F toggles, Esc exits. */
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [scrollFraction, setScrollFraction] = useState(0);
    /* Rukn 1.1.17: fill mode (إكمال الصفحة) — DYNAMIC pagination sized
     * to the live viewport + font size. Default OFF (classic 604-page
     * Madinah mode is the default). The anchor shared by both modes is
     * the AYAH: fillAnchorAyah always holds the ayah the reader is on. */
    const fillMode = settings?.mushaf_fill_page === true;
    const [fillAnchorAyah, setFillAnchorAyah] = useState(1);
    const [fillPage, setFillPage] = useState(0);
    const [viewport, setViewport] = useState(() => ({ w: typeof window !== 'undefined' ? window.innerWidth : 900, h: typeof window !== 'undefined' ? window.innerHeight : 800 }));
    useEffect(() => {
        const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    /* Rukn 1.1.17: tafsir selector — only per-ayah datasets the app
     * ships (الميسر + الجلالين). The panel shows the chosen tafsir for
     * the visible ayahs. */
    const tafsirId = normalizeTafsirId(settings?.mushaf_tafsir);
    const tafsirOpt = tafsirOption(tafsirId);
    const [tafseer, setTafseer] = useState(null);
    const [showTafsir, setShowTafsir] = useState(false);
    useEffect(() => {
        let alive = true;
        setTafseer(null);
        bridge.data(tafsirOpt.dataset)
            .then((d) => { if (alive) setTafseer(indexTafsir(d)); })
            .catch(() => { if (alive) setTafseer(new Map()); });
        return () => { alive = false; };
    }, [tafsirOpt.dataset]);
    /* Rukn 1.1.17 (tadabbur): lazy per-surah datasets — words + i'rab +
     * tajweed load only for the open surah and only when their mode is
     * on; asbab / surah-info / Urdu / Warsh load once, on first use. */
    const pad3 = (n) => String(n).padStart(3, '0');
    useEffect(() => {
        let alive = true;
        setWordsData(null); setIrabData(null); setTajweedData(null);
        if (tadabburMode === 'words') {
            bridge.data(`tadabbur/words/${pad3(surahNo)}`).then((d) => { if (alive) setWordsData(d); }).catch(() => {});
            bridge.data(`tadabbur/irab/${pad3(surahNo)}`).then((d) => { if (alive) setIrabData(d); }).catch(() => {});
        }
        if (tadabburMode === 'tajweed') {
            bridge.data(`tadabbur/tajweed/${pad3(surahNo)}`).then((d) => { if (alive) setTajweedData(d); }).catch(() => {});
        }
        return () => { alive = false; };
    }, [surahNo, tadabburMode]);
    useEffect(() => {
        if (trLang !== 'ur' || urTrData) return undefined;
        let alive = true;
        bridge.data('tadabbur-translation-ur').then((d) => { if (alive) setUrTrData(d); }).catch(() => {});
        return () => { alive = false; };
    }, [trLang]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (riwaya !== 'warsh' || warshData) return undefined;
        let alive = true;
        bridge.data('tadabbur-warsh').then((d) => { if (alive) setWarshData(d); }).catch(() => {});
        return () => { alive = false; };
    }, [riwaya]); // eslint-disable-line react-hooks/exhaustive-deps
    /* Rukn 1.1.17: tap-an-ayah audio — one global player (audio.jsx).
     * Reciter: the saved mushaf_reciter setting, else the default
     * (مشاري العفاسي, id 131 — per-ayah capable). */
    const { play, toggle, playing, track, error: audioError, playbackRate, setPlaybackRate, sleepLeftMs, setSleepMinutes } = useAudio();
    const [reciters, setReciters] = useState([]);
    const [playingAyah, setPlayingAyah] = useState(null);
    useEffect(() => {
        let alive = true;
        bridge.data('mp3quran').then((r) => { if (alive) setReciters(Array.isArray(r) ? r : []); }).catch(() => {});
        return () => { alive = false; };
    }, []);
    const ayahReciterId = resolveAyahReciterId(settings?.mushaf_reciter, reciters);
    const ayahReciter = reciters.find((r) => Number(r.id) === ayahReciterId) || null;
    /* When another track takes over the global player, the ayah
     * highlight in this surah clears — except the translation-audio
     * track ('tr-…'), which is part of the same ayah chain. */
    useEffect(() => {
        if (track && !(track.key || '').startsWith('ayah-') && !(track.key || '').startsWith('tr-')) setPlayingAyah(null);
    }, [track && track.key]);

    useEffect(() => {
        let off = null;
        try { off = bridge.win.onFullscreenChange((on) => { setIsFullscreen(on); dispatchFullscreen(on); }); } catch (_) { /* bridge absent */ }
        return () => { try { off && off(); } catch (_) {} };
    }, []);
    useEffect(() => {
        if (consumeFullscreenRequest()) { enterFullscreen().then((ok) => { if (ok) setIsFullscreen(true); }); }
        return undefined;
    }, []);
    const toggleFullscreen = async () => {
        if (isFullscreen) { await exitFullscreen(); setIsFullscreen(false); }
        else { const ok = await enterFullscreen(); if (ok) setIsFullscreen(true); }
    };
    useEffect(() => {
        const onKey = (e) => {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            /* Rukn 1.1.18: fullscreen is owned by the user's customizable
             * shortcut now (Settings → الاختصارات، الافتراضي F11 — handled
             * globally in App.jsx). The old hardcoded F11 / 'f' branches
             * were removed so a reassigned shortcut never double-toggles. */
            if (e.key === 'Escape' && isFullscreen) { e.preventDefault(); exitFullscreen().then(() => setIsFullscreen(false)); }
            else if (effectiveFillMode && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                e.preventDefault();
                goFillPage(fillStepForKey(e.key));
            }
            else if (readingMode === 'flip' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                /* Rukn 1.1.16: arrow keys flip pages (RTL: left = next
                 * page, right = previous). At a surah edge the flip
                 * continues into the neighbouring surah, like a mushaf. */
                e.preventDefault();
                goSpread(flipStepForKey(e.key));
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    });

    /* Rukn 1.1.18: user-customizable shortcuts — reading actions arrive
     * as `rukn:shortcut` events dispatched by App.jsx (Settings →
     * الاختصارات). No dep array, like the keydown effect above, so the
     * closures always see the current page/ayah. Play/pause: when a
     * track is already loaded, GlobalPlayer owns the toggle (it skips
     * Quran pages); here it only starts playback when nothing is loaded. */
    useEffect(() => {
        const onShortcut = (e) => {
            const action = shortcutActionFromEvent(e);
            if (!action) return;
            if (action === 'next-page' || action === 'prev-page') {
                const d = action === 'next-page' ? 1 : -1;
                if (effectiveFillMode) goFillPage(d);
                else if (readingMode === 'flip') goSpread(d);
                else {
                    const c = document.querySelector('.content');
                    if (c) c.scrollBy({ top: d * c.clientHeight * 0.9, behavior: 'smooth' });
                }
            } else if (action === 'next-ayah' || action === 'prev-ayah') {
                const ids = verses.map((v) => Number(v.id));
                if (!ids.length) return;
                const cur = playingAyah ? Number(playingAyah.ayah) : (selection ? Number(selection.to) : 0);
                let idx = ids.indexOf(cur);
                if (idx < 0) idx = action === 'next-ayah' ? -1 : ids.length;
                const target = ids[action === 'next-ayah' ? idx + 1 : idx - 1];
                if (target) playAyah(surahNo, target);
            } else if (action === 'play-pause') {
                /* A loaded track toggles here (this also covers reader
                 * fullscreen, where GlobalPlayer is unmounted);
                 * GlobalPlayer only handles play-pause off Quran pages. */
                if (track) { toggle(); return; }
                const first = playingAyah
                    ? Number(playingAyah.ayah)
                    : (verses[0] && Number(verses[0].id));
                if (first) playAyah(surahNo, first);
            } else if (action === 'toggle-tafsir') {
                setShowTafsir((v) => !v);
            } else if (action === 'zoom-in' || action === 'zoom-out') {
                const next = Math.min(44, Math.max(20, fontSize + (action === 'zoom-in' ? 2 : -2)));
                setSetting('font_size_quran', next);
            }
        };
        window.addEventListener('rukn:shortcut', onShortcut);
        return () => window.removeEventListener('rukn:shortcut', onShortcut);
    });

    const surah = quran.find((s) => s.Number === surahNo);
    /* Rukn 1.1.17 (tadabbur): Warsh reading — the displayed verses
     * come from the Warsh mushaf (own text, own numbering, own 604
     * pages). Tafsir/audio use the Hafs number of each Warsh ayah
     * (kept in `hafs`). Word-by-word + tajweed data is Hafs-based, so
     * those modes stay off in Warsh; fill mode is Hafs-only too. */
    const warshSurah = riwaya === 'warsh' && warshData
        ? (warshData.surahs || [])[surahNo - 1] || null : null;
    const verses = useMemo(() => {
        if (warshSurah) return (warshSurah.a || []).map(([no, hafs, _page, text]) => ({ id: no, ar: text, hafs }));
        return surah ? versesOf(surah) : [];
    }, [surah, warshSurah]);
    const warshPages = useMemo(() => (warshSurah ? warshPagesOfSurah(warshSurah) : []), [warshSurah]);
    const effectiveFillMode = fillMode && riwaya === 'hafs';
    const effectiveTadabburMode = riwaya === 'warsh' ? 'off' : tadabburMode;
    const basmalahText = riwaya === 'warsh' && warshData && warshData.bismillah ? warshData.bismillah : BASMALAH;
    const fontSize = Number(settings?.font_size_quran) || 30;
    /* Rukn 1.1.18: reading_mode is now scroll | flip | verse — verse
     * mode shows one ayah at a time with its tafsir (آية ورا آية). */
    const readingMode = ['scroll', 'flip', 'verse'].includes(settings?.reading_mode) ? settings.reading_mode : 'scroll';
    /* Rukn 1.1.18: verse-by-verse position (resets on surah change). */
    const [verseIdx, setVerseIdx] = useState(0);
    useEffect(() => { setVerseIdx(0); }, [surahNo]);
    const goVerse = (delta) => {
        const nextIdx = verseIdx + delta;
        if (nextIdx < 0) {
            if (prev) navigate('/quran/' + (surah.Number - 1) + '?page=last');
        } else if (nextIdx >= verses.length) {
            if (next) navigate('/quran/' + (surah.Number + 1));
        } else {
            setVerseIdx(nextIdx);
        }
    };
    /* Rukn 1.1.16: one page or two pages side by side (mushaf_pages
     * setting, default one page). A "page" is one real mushaf page. */
    const mushafPages = settings?.mushaf_pages === '2' ? '2' : '1';
    const perSpread = mushafPages === '2' ? 2 : 1;
    const pages = useMemo(() => {
        if (readingMode !== 'flip') return [];
        if (warshSurah) return warshPages.map((p) => ({ page: p.page, chunk: p.ayahs.map((a) => ({ id: a.no, ar: a.text, hafs: a.hafs })) }));
        return mushafPagesOfSurah(verses, surahNo);
    }, [verses, readingMode, surahNo, warshSurah, warshPages]);
    const spreadCount = Math.max(1, Math.ceil(pages.length / perSpread));
    const spreadIdx = Math.min(flipPage, spreadCount - 1);
    const visiblePages = pages.slice(spreadIdx * perSpread, spreadIdx * perSpread + perSpread);
    const flipCount = spreadCount;
    const flipIdx = spreadIdx;

    /* Flip one spread (or into the neighbouring surah at the edge —
     * backwards into its last page, forwards into its first). */
    const goSpread = (delta) => {
        const nextIdx = spreadIdx + delta;
        if (nextIdx < 0) {
            if (prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
        } else if (nextIdx >= spreadCount) {
            if (next) navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
        } else {
            setFlipPage(nextIdx);
        }
    };

    /* Rukn 1.1.17: fill-mode dynamic pages — recomputed live from the
     * viewport + font size, so the count changes as they change. The
     * flow is built from the same verses, each tagged with its real
     * Madinah page; nothing about the 604-page model is touched. */
    const fillFlow = useMemo(() => buildFillFlow(verses, surahNo), [verses, surahNo]);
    const charsPerScreen = useMemo(
        () => estimateCharsPerScreen({ viewportHeight: viewport.h, viewportWidth: viewport.w, fontSize }),
        [viewport, fontSize],
    );
    const fillPages = useMemo(() => paginateFillFlow(fillFlow, charsPerScreen), [fillFlow, charsPerScreen]);
    const fillIdx = Math.min(fillPage, Math.max(0, fillPages.length - 1));
    const fillAnchorIndex = Math.max(0, fillFlow.findIndex((a) => a.ayah === fillAnchorAyah));
    /* When the viewport/font changes the dynamic pages, keep the reader
     * on the same AYAH (re-anchor the page index, never the ayah). */
    useEffect(() => {
        if (!effectiveFillMode || !fillPages.length) return;
        const idx = fillPageIndexForAyah(fillPages, fillAnchorIndex);
        if (idx !== fillPage) setFillPage(idx);
    }, [fillPages, effectiveFillMode]); // eslint-disable-line react-hooks/exhaustive-deps

    const goFillPage = (delta) => {
        const nextIdx = fillIdx + delta;
        if (nextIdx < 0) {
            if (prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
        } else if (nextIdx >= fillPages.length) {
            if (next) navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
        } else {
            setFillPage(nextIdx);
            setFillAnchorAyah(fillPages[nextIdx].ayahs[0].ayah);
        }
    };

    /* Classic → fill: land on the same ayah (first ayah of the visible
     * classic page). Fill → classic: return to that ayah's real Madinah
     * page (pageOfVerse) — the classic flip index is restored, so the
     * reader is exactly where they left off. */
    const enableFill = () => {
        const firstAyah = (visiblePages[0] && visiblePages[0].chunk[0] && visiblePages[0].chunk[0].id) || (verses[0] && verses[0].id) || 1;
        setFillAnchorAyah(Number(firstAyah));
        setFillPage(fillPageIndexForAyah(fillPages, fillFlow.findIndex((a) => a.ayah === Number(firstAyah))));
        setSetting('mushaf_fill_page', true);
    };
    const disableFill = () => {
        const page = pageOfVerse(surahNo, fillAnchorAyah);
        const idx = pages.findIndex((pg) => pg.page === page);
        if (idx >= 0) setFlipPage(Math.floor(idx / perSpread));
        setSetting('mushaf_fill_page', false);
    };
    const toggleFill = () => { if (effectiveFillMode) disableFill(); else enableFill(); };

    /* Rukn 1.1.17: tap an ayah → the reciter reads FROM that ayah and
     * continues to the following ayahs (onEnded chain). Tapping the
     * playing ayah pauses/resumes. Per-ayah MP3s come from everyayah.com
     * for the verified reciters; any other reciter falls back to the
     * whole-surah MP3 (local file when downloaded — works offline —
     * otherwise streamed), and the reader is told it starts from the
     * beginning of the surah. */
    const playAyahRef = useRef(null);
    const playAyah = (sNo, aNo, stopAyah) => {
        const key = `ayah-${sNo}-${aNo}`;
        if (playingAyah && Number(playingAyah.surah) === Number(sNo) && Number(playingAyah.ayah) === Number(aNo) && track && track.key === key) {
            toggle();
            return;
        }
        if (!ayahReciter) { toast('جاري تحميل قائمة القراء…', 'info'); return; }
        /* Rukn 1.1.17 (tadabbur): in Warsh, audio + translation are
         * fetched by the Hafs number of the Warsh ayah. */
        const audioAyah = riwaya === 'warsh' ? (warshHafsNo(warshSurah, aNo) || aNo) : aNo;
        const url = ayahAudioUrl(ayahReciter.id, sNo, audioAyah);
        if (!url) {
            /* No per-ayah files for this reciter: whole surah instead. */
            bridge.audio.resolve({ reciter: ayahReciter, surah: sNo }).then((r) => {
                if (!r.url) { toast('الصوت غير متوفر لهذا القارئ — حمّل السورة محلياً أو اختر قارئاً آخر', 'err'); return; }
                setPlayingAyah(null);
                play({ src: r.url, title: ayahReciter.name, sub: `سورة ${surah.Name} كاملة`, local: r.source === 'local', key: `rec-${ayahReciter.id}-${sNo}` });
                toast('هذا القارئ يقرأ السورة كاملة من بدايتها — للقراءة من آية محددة اختر قارئاً بعلامة ♪', 'info');
            }).catch(() => toast('تعذر تشغيل الصوت', 'err'));
            return;
        }
        setPlayingAyah({ surah: Number(sNo), ayah: Number(aNo) });
        play({
            src: url, title: ayahReciter.name,
            sub: `سورة ${surah.Name} — من الآية ${arabicNum(aNo)}`,
            local: false, key,
            onEnded: () => {
                /* Rukn 1.1.17 (tadabbur): audio translation after
                 * recitation (opt-in) — the English translation of this
                 * ayah is read (Ibrahim Walk, Sahih International),
                 * then the chain continues to the next ayah. */
                const chainNext = () => {
                    const nxt = nextAyahInSurah(fillFlow, aNo);
                    if (nxt && (!stopAyah || Number(nxt.ayah) <= Number(stopAyah)) && playAyahRef.current) playAyahRef.current(nxt.surah, nxt.ayah, stopAyah);
                    else setPlayingAyah(null);
                };
                if (trAudioOn) {
                    play({
                        src: translationAudioUrl(sNo, audioAyah), title: TRANSLATION_AUDIO.name,
                        sub: `سورة ${surah.Name} — ترجمة الآية ${arabicNum(aNo)}`,
                        local: false, key: `tr-${sNo}-${aNo}`,
                        onEnded: chainNext,
                    });
                    return;
                }
                chainNext();
            },
        });
    };
    playAyahRef.current = playAyah;

    /* Rukn 1.1.17: ayah selection — long-press (~500ms, touch) or
     * right-click selects one ayah; tapping another ayah extends the
     * range to it. A plain tap with no selection still plays. */
    const selectAyah = (sNo, aNo) => { setSelection({ surah: Number(sNo), anchor: Number(aNo), from: Number(aNo), to: Number(aNo) }); };
    const extendSelection = (sNo, aNo) => {
        setSelection((sel) => {
            if (!sel || Number(sel.surah) !== Number(sNo)) return { surah: Number(sNo), anchor: Number(aNo), from: Number(aNo), to: Number(aNo) };
            return { ...sel, from: Math.min(sel.anchor, Number(aNo)), to: Math.max(sel.anchor, Number(aNo)) };
        });
    };
    const clearSelection = () => setSelection(null);
    const onAyahPressStart = (sNo, aNo) => {
        pressFired.current = false;
        if (pressTimer.current) clearTimeout(pressTimer.current);
        pressTimer.current = setTimeout(() => { pressFired.current = true; selectAyah(sNo, aNo); }, 500);
    };
    const onAyahPressEnd = () => { if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null; } };
    const onAyahContext = (e, sNo, aNo) => {
        e.preventDefault();
        selectAyah(sNo, aNo);
        /* Rukn 1.1.18: before this, right-click only selected the ayah
         * and the only menu was the fixed bar at the bottom of the
         * screen — far from the cursor, easy to miss in fullscreen.
         * Now a menu opens right where the user clicked. */
        setCtxMenu({ x: e.clientX, y: e.clientY, surah: Number(sNo), ayah: Number(aNo) });
    };
    /* Rukn 1.1.18: close the context menu on outside tap / Esc. */
    useEffect(() => {
        if (!ctxMenu) return undefined;
        const onDown = (e) => {
            const t = e.target;
            if (t && t.closest && t.closest('.ayah-context-menu')) return;
            setCtxMenu(null);
        };
        const onKey = (e) => { if (e.key === 'Escape') setCtxMenu(null); };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [ctxMenu]);
    /* Rukn 1.1.18: play ONE ayah with a chosen reciter — even when
     * that reciter is not downloaded: download only that ayah's audio
     * (everyayah per-ayah file), then play it from disk; stream it
     * when the download fails. The ayah plays alone (no chain). */
    const playAyahWithReciter = async (reciterId, sNo, aNo) => {
        const reciter = EVERYAYAH_RECITERS.find((r) => Number(r.id) === Number(reciterId));
        if (!reciter) return;
        const audioAyah = riwaya === 'warsh' ? (warshHafsNo(warshSurah, aNo) || aNo) : aNo;
        const playOne = (src, local) => {
            setPlayingAyah({ surah: Number(sNo), ayah: Number(aNo) });
            play({ src, title: reciter.name, sub: `سورة ${surah.Name} — الآية ${arabicNum(aNo)} فقط`, local, key: `ayah-one-${reciter.id}-${sNo}-${aNo}`, onEnded: () => setPlayingAyah(null) });
        };
        try {
            const local = await bridge.audio.ayahLocal({ reciterId, surah: sNo, ayah: audioAyah });
            if (local && local.has && local.path) { playOne(local.path, true); return; }
        } catch (_) {}
        toast('جارٍ تنزيل الآية بصوت ' + reciter.name + '…', 'info');
        try {
            const dl = await bridge.audio.downloadAyah({ reciterId, surah: sNo, ayah: audioAyah });
            if (dl && dl.path) { playOne(dl.path, true); toast('تم تنزيل الآية — تُشغَّل الآن من جهازك'); return; }
        } catch (_) { /* fall through to streaming */ }
        const url = ayahAudioUrl(reciterId, sNo, audioAyah);
        if (url) playOne(url, false);
        else toast('تعذّر تشغيل الصوت لهذا القارئ', 'err');
    };
    const handleAyahClick = (sNo, aNo) => {
        if (pressFired.current) { pressFired.current = false; return; }
        if (selection) { extendSelection(sNo, aNo); return; }
        playAyah(sNo, aNo);
    };
    useEffect(() => () => { if (pressTimer.current) clearTimeout(pressTimer.current); }, []);

    /* Rukn 1.1.17: tapping anywhere outside the toolbar, an ayah
     * button, the note editor or the colour picker clears the selection. */
    useEffect(() => {
        if (!selection) return undefined;
        const onDown = (e) => {
            const t = e.target;
            if (t && t.closest && t.closest('.ayah-selection-toolbar, .mushaf-ayah-btn, .note-editor-modal, .mushaf-color-picker')) return;
            setSelection(null);
        };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [selection]);

    /* Rukn 1.1.17: selection toolbar actions (act on the whole range). */
    const selectedAyahs = selection ? Array.from({ length: selection.to - selection.from + 1 }, (_, i) => selection.from + i) : [];
    const selectedText = selectedAyahs.map((n) => {
        const v = verses.find((x) => x.id === n);
        return v ? `${v.ar} ۝${arabicNum(n)}` : '';
    }).filter(Boolean).join(' ');
    const playSelection = () => { if (selection) playAyah(selection.surah, selection.from, selection.to); };
    const copySelection = async () => {
        const ok = await copyText(selectedText);
        toast(ok ? 'تم النسخ' : 'تعذر النسخ', ok ? undefined : 'err');
    };
    const shareSelection = async () => {
        if (!selectedText) return;
        if (navigator.share) {
            try { await navigator.share({ text: selectedText }); return; }
            catch (err) { if (err && err.name === 'AbortError') return; }
        }
        const ok = await copyText(selectedText);
        toast(ok ? 'تم النسخ للمشاركة' : 'تعذر النسخ', ok ? undefined : 'err');
    };
    const saveSelection = () => {
        if (!selection) return;
        const allSaved = selectedAyahs.every((n) => isAyahBookmarked(selection.surah, n));
        selectedAyahs.forEach((n) => { if (allSaved || !isAyahBookmarked(selection.surah, n)) toggleAyahBookmark(selection.surah, n); });
        setMarksVersion((v) => v + 1);
        toast(allSaved ? 'تمت الإزالة من المحفوظات' : 'تم الحفظ في المحفوظات');
    };
    const highlightSelection = (colorId) => {
        if (!selection) return;
        selectedAyahs.forEach((n) => setHighlight(selection.surah, n, colorId));
        setMarksVersion((v) => v + 1);
        toast(colorId ? 'تم التظليل' : 'تمت إزالة التظليل');
    };
    const saveNote = (text) => {
        if (noteAyah == null) return;
        setNote(surah.Number, noteAyah, text);
        setMarksVersion((v) => v + 1);
        setNoteAyah(null);
        toast(text && text.trim() ? 'تم حفظ التعليق' : 'تم حذف التعليق');
    };
    const pickColor = (id) => { setSetting('mushaf_color', id); setShowColorPicker(false); toast('تم تغيير لون المصحف'); };
    const toggleCurrentPageBookmark = () => {
        const was = isPageBookmarked(firstVisiblePage);
        togglePageBookmark(firstVisiblePage, surah.Number);
        setMarksVersion((v) => v + 1);
        toast(was ? 'تمت الإزالة من محفوظات الصفحات' : 'تم حفظ الصفحة في المحفوظات');
    };
    /* If the global player errors (e.g. offline while streaming a
     * per-ayah file), clear the highlight and say so once. */
    const audioErrorToasted = useRef(false);
    useEffect(() => {
        if (audioError && playingAyah && !audioErrorToasted.current) {
            audioErrorToasted.current = true;
            toast('تعذر تشغيل الصوت — تحقق من الاتصال بالإنترنت، أو حمّل السورة محلياً من صفحة القراء', 'err');
            setPlayingAyah(null);
        } else if (!audioError) {
            audioErrorToasted.current = false;
        }
    }, [audioError, playingAyah]); // eslint-disable-line react-hooks/exhaustive-deps

    const [wird, setWird] = useState(() => {
        const st = loadState();
        return st.plan ? todaysWird(st.plan) : null;
    });

    /* Scroll-mode reading fraction: how far down the surah the user has
     * scrolled (0..1), from the .content scroll container. Reset when
     * the surah changes. */
    useEffect(() => { setScrollFraction(0); }, [surahNo]);
    useEffect(() => {
        if (readingMode !== 'scroll') return undefined;
        const el = document.querySelector('.content');
        if (!el) return undefined;
        const onScroll = () => {
            const max = el.scrollHeight - el.clientHeight;
            setScrollFraction(max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0);
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        return () => el.removeEventListener('scroll', onScroll);
    }, [readingMode, surahNo]);

    /* Reading fraction inside this surah (0..1) → live wird position.
     * Fill mode: the fraction is the AYAH position inside the surah
     * (ayah index / ayah count) and the current page is the exact
     * Madinah page of the current ayah — never a fixed page number. */
    const readFraction = effectiveFillMode
        ? fillReadFraction(verses.length, fillAyahIndexForPage(fillPages, fillIdx))
        : readingMode === 'flip'
            ? (flipCount > 1 ? flipIdx / (flipCount - 1) : 0)
            : scrollFraction;
    /* Rukn 1.1.17: first visible ayah — flip: first ayah of the
     * visible page; fill: first ayah of the dynamic page; scroll: the
     * ayah at the scroll position. Drives the hizb pill, the page
     * bookmark button and the last-page auto-save. */
    const mushafColor = settings?.mushaf_color || 'dark';
    const firstVisibleAyah = effectiveFillMode
        ? Number((fillPages[fillIdx] && fillPages[fillIdx].ayahs[0] && fillPages[fillIdx].ayahs[0].ayah) || 1)
        : readingMode === 'flip'
            ? Number((visiblePages[0] && visiblePages[0].chunk[0] && visiblePages[0].chunk[0].id) || 1)
            : Number((verses[Math.min(verses.length - 1, Math.floor(scrollFraction * verses.length))] || {}).id || 1);
    const firstVisiblePage = pageOfVerse(surahNo, firstVisibleAyah);
    const hizbText = hizbLabel(surahNo, firstVisibleAyah);
    const pageBookmarked = isPageBookmarked(firstVisiblePage);

    /* Rukn 1.1.17: last-page auto-save — debounced 600ms so a scroll
     * writes once when the position settles, not on every pixel. */
    useEffect(() => {
        if (!surah || !verses.length) return undefined;
        const t = setTimeout(() => {
            try { recordLastPage({ surah: surah.Number, page: firstVisiblePage, ayah: firstVisibleAyah }); } catch (_) { /* ignore */ }
        }, 600);
        return () => clearTimeout(t);
    }, [surahNo, firstVisiblePage, firstVisibleAyah]); // eslint-disable-line react-hooks/exhaustive-deps

    /* Rukn 1.1.17: deep links from المحفوظات / the drawer — ?page=N
     * opens a Madinah page, ?ayah=N opens the ayah's page (flip) or
     * anchors it (fill) or scrolls to it (scroll mode). */
    const jumpSigRef = useRef('');
    useEffect(() => {
        const sig = `${route.query.page || ''}|${route.query.ayah || ''}`;
        if (!sig || sig === '|' || jumpSigRef.current === sig) return;
        const qp = Number(route.query.page);
        const qa = Number(route.query.ayah);
        if (Number.isFinite(qa) && qa > 0 && verses.length) {
            if (effectiveFillMode) {
                setFillAnchorAyah(qa);
            } else if (readingMode === 'flip' && pages.length) {
                /* Rukn 1.1.17 (tadabbur): Warsh ayahs live on Warsh pages. */
                if (warshSurah) {
                    const wp = warshPages.findIndex((pg) => pg.ayahs.some((a) => a.no === qa));
                    if (wp >= 0) setFlipPage(Math.floor(wp / perSpread));
                } else {
                    const pg = pageOfVerse(surahNo, qa);
                    const idx = pages.findIndex((p) => p.page === pg);
                    if (idx >= 0) setFlipPage(Math.floor(idx / perSpread));
                }
            } else if (readingMode === 'scroll') {
                const vi = Math.max(0, verses.findIndex((v) => v.id === qa));
                const f = verses.length > 1 ? vi / (verses.length - 1) : 0;
                setScrollFraction(f);
                const el = document.querySelector('.content');
                if (el) el.scrollTop = f * (el.scrollHeight - el.clientHeight);
            }
            jumpSigRef.current = sig;
            return;
        }
        if (Number.isFinite(qp) && qp > 0 && readingMode === 'flip' && !effectiveFillMode && pages.length) {
            const idx = pages.findIndex((p) => p.page === qp);
            if (idx >= 0) setFlipPage(Math.floor(idx / perSpread));
            jumpSigRef.current = sig;
        }
    }, [route.query.page, route.query.ayah, pages, verses, effectiveFillMode, readingMode]); // eslint-disable-line react-hooks/exhaustive-deps

    const wirdProgress = (wirdMode && wird && !wird.done && surah)
        ? (effectiveFillMode
            ? wirdProgressByAyah(wird, surah.Number, fillFlow[fillAyahIndexForPage(fillPages, fillIdx)]?.ayah || 1, verses.length)
            : wirdReadingProgress(wird, surah.Number, readFraction))
        : null;

    if (!surah || !verses.length) {
        return <div className="page"><EmptyState icon="search" title="السورة غير متوفرة" /></div>;
    }

    const showBasmalah = surah.Number !== 1 && surah.Number !== 9;

    const copySurah = async () => {
        const text = `${surah.Name}\n${showBasmalah ? basmalahText + '\n' : ''}${verses.map((v) => `${v.ar} ۝${arabicNum(v.id)}`).join('\n')}`;
        const ok = await copyText(text);
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
        else toast('تعذر النسخ', 'err');
    };

    const zoom = (d) => {
        const next = Math.min(64, Math.max(18, fontSize + d));
        setSetting('font_size_quran', next);
    };

    /* Rukn 1.1.17 (tadabbur): Hafs verses (for English translation +
     * tafsir/audio mapping when reading Warsh) and the opt-in
     * per-ayah translation text. English = Sahih International from
     * quran.json; Urdu = Joonagarhi (King Fahd Complex). Arabic is
     * always shown first; the translation is only a helper line. */
    const hafsVerses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const translationTextFor = (v) => {
        const hafsNo = riwaya === 'warsh' ? (Number(v.hafs) || Number(v.id)) : Number(v.id);
        if (trLang === 'en') {
            const hv = hafsVerses[hafsNo - 1];
            return hv && hv.en ? { text: hv.en, dir: 'ltr' } : null;
        }
        if (trLang === 'ur') {
            const t = urTrData && urTrData.surahs && urTrData.surahs[surah.Number - 1]
                ? urTrData.surahs[surah.Number - 1][hafsNo - 1] : null;
            return t ? { text: t, dir: 'rtl' } : null;
        }
        return null;
    };
    /* The opt-in translation lines under a page. */
    const TranslationLines = ({ list, boxed = true }) => {
        if (trLang === 'none') return null;
        const lines = list.map((v) => ({ v, t: translationTextFor(v) })).filter((x) => x.t);
        if (!lines.length) return null;
        const opt = translationOption(trLang);
        const inner = (
            <div className="mushaf-en" style={{ fontSize: Math.max(13, fontSize * 0.55), borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                {lines.map(({ v, t }) => (
                    <p key={v.id} style={{ marginBottom: 8 }} dir={t.dir}>
                        <span className="text-gold" style={{ fontWeight: 800, fontSize: '0.85em' }}>{arabicNum(v.id)}.</span> {t.text}
                    </p>
                ))}
            </div>
        );
        if (!boxed) return inner;
        return (
            <div className="mushaf-card fade-in" style={{ marginTop: 16 }}>
                <div className="tadabbur-source" style={{ marginBottom: 8 }}>{opt.name} — {opt.source}</div>
                {inner}
            </div>
        );
    };

    /* Rukn 1.1.17 (tadabbur): tapping a word opens its panel. For the
     * 9 ayahs whose corpus word count differs from quran.json, the
     * panel shows a pick-list instead of a wrong word. */
    const handleWordTap = (sNo, aNo, wordIndex) => {
        if (!wordsData || !wordsData.ayahs) return;
        const recs = wordsData.ayahs[String(aNo)];
        if (!recs) return;
        if (WORD_COUNT_MISMATCH.has(`${sNo}:${aNo}`)) {
            /* Pick-list first (wordIndex < 0), then the picked word. */
            if (wordIndex >= 0) {
                setSelectedWord({ surah: sNo, ayah: aNo, wordIndex, word: wordRecord(recs, wordIndex), mismatch: false });
            } else {
                setSelectedWord({ surah: sNo, ayah: aNo, wordIndex: -1, word: null, mismatch: true });
            }
            return;
        }
        const rec = wordRecord(recs, wordIndex);
        setSelectedWord({ surah: sNo, ayah: aNo, wordIndex, word: rec, mismatch: false });
    };
    /* Load i'rab + asbab lazily when the word panel opens, and surah
     * info when the drawer opens. */
    useEffect(() => {
        if (!selectedWord) return;
        if (!asbabData) {
            bridge.data('tadabbur-asbab').then((d) => setAsbabData(d)).catch(() => {});
        }
        if (!surahInfoData) {
            bridge.data('tadabbur-surah-info').then((d) => setSurahInfoData(d)).catch(() => {});
        }
    }, [selectedWord]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (!showSurahInfo || surahInfoData) return;
        bridge.data('tadabbur-surah-info').then((d) => setSurahInfoData(d)).catch(() => {});
    }, [showSurahInfo]); // eslint-disable-line react-hooks/exhaustive-deps

    /* Rukn 1.1.17 (tadabbur): the first visible ayah — for the ayah
     * image card (the playing ayah wins when one is playing). */
    const firstVisibleAyahForCard = () => {
        if (playingAyah) {
            const v = verses.find((x) => Number(x.id) === Number(playingAyah.ayah));
            if (v) return { surah: surah.Number, ayah: Number(playingAyah.ayah), text: v.ar };
        }
        const v = effectiveFillMode
            ? (fillPages[fillIdx] && fillPages[fillIdx].ayahs && fillPages[fillIdx].ayahs[0])
            : readingMode === 'flip'
                ? (visiblePages[0] && visiblePages[0].chunk && visiblePages[0].chunk[0])
                : verses[0];
        if (!v) return null;
        return { surah: surah.Number, ayah: Number(v.ayah ?? v.id), text: v.text ?? v.ar };
    };



    const prev = surah.Number > 1 ? quran.find((s) => s.Number === surah.Number - 1) : null;
    const next = surah.Number < 114 ? quran.find((s) => s.Number === surah.Number + 1) : null;

    const finishWird = () => {
        const st = loadState();
        if (!st.plan) { navigate('/'); return; }
        const w = todaysWird(st.plan);
        const nextPlan = completeWird(st.plan);
        saveState({ ...st, plan: nextPlan });
        /* Rukn 1.1.17: a completed wird also counts toward the daily
         * reading goal / streak (habits log). */
        try { if (w && w.count > 0) recordWirdDone(w.count); } catch (_) {}
        setWirdDone(true);
        setTimeout(() => navigate('/'), 600);
    };

    /* Rukn 1.1.18: the ayahs visible on screen — shared by the tafsir
     * panel and the side-panel translation (one place, not three).
     * Fill mode maps its page ayahs back to the surah verses so every
     * item carries its real id (the old tafsir list passed fill ayahs
     * raw, whose `id` was undefined). */
    const visibleAyahsForPanels = effectiveFillMode
        ? ((fillPages[fillIdx] && fillPages[fillIdx].ayahs) || []).map((a) => verses.find((x) => x.id === a.ayah)).filter(Boolean)
        : readingMode === 'flip'
            ? visiblePages.flatMap((pg) => pg.chunk)
            : verses;
    const tafsirPanel = showTafsir ? (
        <TafsirPanel
            ayahs={visibleAyahsForPanels.map((v) => ({ ...v, id: v.hafs || v.id, ayah: v.hafs || v.ayah }))}
            surahNo={surah.Number}
            tafseer={tafseer}
            option={tafsirOpt}
            onClose={() => setShowTafsir(false)}
            onOpenFull={() => navigate('/tafseer/' + surah.Number)}
        />
    ) : null;
    const tadabburPanel = selectedWord && selectedWord.mismatch ? (
        <div className="tafsir-panel tadabbur-panel fade-in" role="region" aria-label="تدبر الكلمة">
            <div className="tafsir-panel-head">
                <span className="tafsir-panel-title"><Sparkles size={15} color="var(--gold)" /> تدبّر — سورة {surah.Name} · آية {arabicNum(selectedWord.ayah)}</span>
                <button className="btn btn-icon btn-ghost" onClick={() => setSelectedWord(null)} aria-label="إغلاق"><X size={15} /></button>
            </div>
            <TadabburWordFallback words={wordsData ? wordsData.ayahs[String(selectedWord.ayah)] : null} onPick={(i) => handleWordTap(selectedWord.surah, selectedWord.ayah, i)} />
        </div>
    ) : selectedWord ? (
        <TadabburPanel
            word={selectedWord.word}
            ayahLabel={`سورة ${surah.Name} · آية ${arabicNum(selectedWord.ayah)}`}
            irab={irabData && irabData.ayahs ? irabData.ayahs[String(selectedWord.ayah)] : null}
            irabLoading={irabData === null}
            asbab={asbabData && asbabData.ayahs ? asbabData.ayahs[`${selectedWord.surah}:${selectedWord.ayah}`] : null}
            asbabLoading={asbabData === null}
            onClose={() => setSelectedWord(null)}
        />
    ) : null;
    /* Rukn 1.1.18: fill-mode page label (used top or bottom, per the
     * page_number_position setting). */
    const fillPageNumText = fillPages[fillIdx] && fillPages[fillIdx].firstPage === fillPages[fillIdx].lastPage
        ? `صفحة ${fmt(fillPages[fillIdx].firstPage)} من المصحف`
        : `صفحات ${fmt(fillPages[fillIdx] ? fillPages[fillIdx].firstPage : 0)}–${fmt(fillPages[fillIdx] ? fillPages[fillIdx].lastPage : 0)} من المصحف`;

    return (
        <div className={`page${isFullscreen ? ' reader-fullscreen-page' : ''}${readingMode === 'flip' ? ' mushaf-reader-page' : ''}`} data-mushaf={mushafColor}>
            {isFullscreen ? (
                /* Fullscreen bar: only the reading content, flip/scroll
                 * controls, the index button and the exit control remain. */
                <div className="reader-fs-bar fade-in">
                    <span className="reader-fs-title ayah-font">{surah.Name}</span>
                    <button className={`btn btn-ghost btn-sm ${showDrawer ? 'text-gold' : ''}`} onClick={() => setShowDrawer((v) => !v)} title="فهرس السور والأجزاء">
                        <List size={14} /> الفهرس
                    </button>
                    <button className={`btn btn-ghost btn-sm ${pageBookmarked ? 'text-gold' : ''}`} onClick={toggleCurrentPageBookmark} title="حفظ هذه الصفحة في المحفوظات">
                        <Bookmark size={14} /> {pageBookmarked ? 'محفوظة' : 'حفظ الصفحة'}
                    </button>
                    <button className={`btn btn-ghost btn-sm ${showColorPicker ? 'text-gold' : ''}`} onClick={() => setShowColorPicker((v) => !v)} title="لون المصحف">
                        <Palette size={14} /> لون المصحف
                    </button>
                    <span className="seg" role="group" aria-label="طريقة القراءة">
                        <button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')}><Rows3 size={13} /> تمرير للأسفل</button>
                        <button className={readingMode === 'flip' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={13} /> تقليب بالأسهم الجانبية</button>
                        <button className={readingMode === 'verse' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'verse')}><BookOpenText size={13} /> آية ورا آية</button>
                    </span>
                    {/* Rukn 1.1.16: one page or two pages side by side. */}
                    <span className="seg" role="group" aria-label="عدد صفحات المصحف في الشاشة">
                        <button className={mushafPages === '1' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '1')}>صفحة واحدة</button>
                        <button className={mushafPages === '2' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '2')}>صفحتان</button>
                    </span>
                    {/* Rukn 1.1.17: fill mode + tafsir picker, in the fullscreen bar too. */}
                    <button className={`btn btn-ghost btn-sm ${effectiveFillMode ? 'text-gold' : ''}`} onClick={toggleFill} title="إكمال الصفحة — صفحات ديناميكية تملأ الشاشة وتتكيف مع حجمها والخط">
                        <BookOpen size={14} /> إكمال الصفحة
                    </button>
                    <select className="tafsir-select" value={tafsirId} onChange={(e) => setSetting('mushaf_tafsir', e.target.value)} title="اختر التفسير" aria-label="اختر التفسير">
                        {availableTafsirOptions().map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showTafsir ? 'text-gold' : ''}`} onClick={() => setShowTafsir((v) => !v)} title="تفسير آيات الصفحة الحالية">
                        <BookOpenText size={14} /> التفسير
                    </button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    {/* Rukn 1.1.17 (tadabbur): translation (opt-in; Arabic
                     * stays first) + riwaya + surah info. */}
                    <select className="tafsir-select" value={trLang} onChange={(e) => setSetting('mushaf_translation', e.target.value)} title="ترجمة الآيات — اختيارية؛ العربية هي الأساس" aria-label="ترجمة الآيات">
                        <option value="none">بدون ترجمة</option>
                        <option value="en">الترجمة الإنجليزية</option>
                        <option value="ur">الترجمة الأردية</option>
                    </select>
                    <select className="tafsir-select" value={riwaya} onChange={(e) => setSetting('mushaf_riwaya', e.target.value)} title="رواية القراءة" aria-label="رواية القراءة">
                        <option value="hafs">حفص عن عاصم</option>
                        <option value="warsh">ورش عن نافع</option>
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showSurahInfo ? 'text-gold' : ''}`} onClick={() => setShowSurahInfo((v) => !v)} title="معلومات عن السورة">
                        <Info size={14} /> عن السورة
                    </button>
                    <button className="btn btn-gold btn-sm reader-fs-exit" onClick={toggleFullscreen} title="الخروج من ملء الشاشة (Esc)">
                        <Minimize size={14} /> خروج من ملء الشاشة
                    </button>
                </div>
            ) : (
            <div className="row-between mb-16" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/quran')}><ChevronRight size={14} /> السور</button>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button className={`btn btn-ghost btn-sm ${showDrawer ? 'text-gold' : ''}`} onClick={() => setShowDrawer((v) => !v)} title="فهرس السور والأجزاء">
                        <List size={14} /> الفهرس
                    </button>
                    <button className={`btn btn-ghost btn-sm ${pageBookmarked ? 'text-gold' : ''}`} onClick={toggleCurrentPageBookmark} title="حفظ هذه الصفحة في المحفوظات">
                        <Bookmark size={14} /> {pageBookmarked ? 'محفوظة' : 'حفظ الصفحة'}
                    </button>
                    <button className={`btn btn-ghost btn-sm ${showColorPicker ? 'text-gold' : ''}`} onClick={() => setShowColorPicker((v) => !v)} title="لون المصحف">
                        <Palette size={14} /> لون المصحف
                    </button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    {/* Rukn 1.1.17 (tadabbur): translation (opt-in; Arabic
                     * stays first) + riwaya + surah info. */}
                    <select className="tafsir-select" value={trLang} onChange={(e) => setSetting('mushaf_translation', e.target.value)} title="ترجمة الآيات — اختيارية؛ العربية هي الأساس" aria-label="ترجمة الآيات">
                        <option value="none">بدون ترجمة</option>
                        <option value="en">الترجمة الإنجليزية</option>
                        <option value="ur">الترجمة الأردية</option>
                    </select>
                    <select className="tafsir-select" value={riwaya} onChange={(e) => setSetting('mushaf_riwaya', e.target.value)} title="رواية القراءة" aria-label="رواية القراءة">
                        <option value="hafs">حفص عن عاصم</option>
                        <option value="warsh">ورش عن نافع</option>
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showSurahInfo ? 'text-gold' : ''}`} onClick={() => setShowSurahInfo((v) => !v)} title="معلومات عن السورة">
                        <Info size={14} /> عن السورة
                    </button>
                    {/* Rukn 1.1.17: tafsir picker (per-ayah datasets only) + panel toggle. */}
                    <select className="tafsir-select" value={tafsirId} onChange={(e) => setSetting('mushaf_tafsir', e.target.value)} title="اختر التفسير" aria-label="اختر التفسير">
                        {availableTafsirOptions().map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showTafsir ? 'text-gold' : ''}`} onClick={() => setShowTafsir((v) => !v)} title="تفسير آيات الصفحة الحالية">
                        <BookOpenText size={14} /> التفسير
                    </button>
                    <button className={`btn btn-ghost btn-sm ${copied ? 'text-gold' : ''}`} onClick={copySurah}>
                        {copied ? <Check size={14} /> : <Copy size={14} />} نسخ
                    </button>
                    {/* Rukn 1.1.17 (tadabbur): ayah image card. */}
                    <button className="btn btn-ghost btn-sm" onClick={() => { const a = firstVisibleAyahForCard(); if (a) setCardAyah(a); }} title="بطاقة آية — صورة جميلة للآية لمشاركتها">
                        <ImagePlus size={14} /> بطاقة آية
                    </button>
                    <button className="btn btn-gold btn-sm" onClick={toggleFullscreen} title="ملء الشاشة (F11 أو F — للخروج Esc)">
                        <Maximize size={14} /> ملء الشاشة
                    </button>
                </div>
            </div>
            )}

            {showColorPicker ? (
                <MushafColorPicker current={mushafColor} onPick={pickColor} onClose={() => setShowColorPicker(false)} />
            ) : null}

            {/* Reading settings: flip or scroll, one page or two pages —
             * one real mushaf page fills the screen (Rukn 1.1.16). */}
            {!isFullscreen ? (
            <div className="card mb-16" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 800, fontSize: 13 }}>إعدادات القراءة:</span>
                <span className="seg" role="group" aria-label="طريقة القراءة">
                    <button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')}><Rows3 size={13} /> تمرير للأسفل</button>
                    <button className={readingMode === 'flip' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={13} /> تقليب بالأسهم الجانبية</button>
                        <button className={readingMode === 'verse' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'verse')}><BookOpenText size={13} /> آية ورا آية</button>
                </span>
                <span className="seg" role="group" aria-label="عدد صفحات المصحف في الشاشة">
                    <button className={mushafPages === '1' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '1')}>صفحة واحدة</button>
                    <button className={mushafPages === '2' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '2')}>صفحتان</button>
                </span>
                <span className="seg" role="group" aria-label="إكمال الصفحة">
                    <button className={!effectiveFillMode ? 'on' : ''} onClick={disableFill}>صفحات المصحف (٦٠٤)</button>
                    <button className={effectiveFillMode ? 'on' : ''} onClick={enableFill}>إكمال الصفحة</button>
                </span>
                {/* Rukn 1.1.17 (tadabbur): word-by-word + tajweed modes. */}
                <span className="seg" role="group" aria-label="وضع التدبّر">
                    <button className={tadabburMode === 'off' ? 'on' : ''} onClick={() => setSetting('mushaf_tadabbur_mode', 'off')}>قراءة عادية</button>
                    <button className={tadabburMode === 'words' ? 'on' : ''} onClick={() => setSetting('mushaf_tadabbur_mode', 'words')} title="اضغط أي كلمة لترى معناها وجذرها وإعرابها"><Sparkles size={13} /> كلمة بكلمة</button>
                    <button className={tadabburMode === 'tajweed' ? 'on' : ''} onClick={() => setSetting('mushaf_tadabbur_mode', 'tajweed')} title="ألوان أحكام التجويد"><Palette size={13} /> ألوان التجويد</button>
                </span>
                {riwaya === 'warsh' ? (
                    <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>وضعا «كلمة بكلمة» و«ألوان التجويد» مبنيان على رواية حفص — عُد إلى حفص لاستخدامهما.</span>
                ) : null}
                <button className={`btn btn-ghost btn-sm ${showColorPicker ? 'text-gold' : ''}`} onClick={() => setShowColorPicker((v) => !v)} title="لون المصحف">
                    <Palette size={14} /> لون المصحف
                </button>
            {effectiveFillMode ? (
                    <span className="chip" style={{ fontSize: 12 }}>صفحات ديناميكية: {fmt(fillPages.length)} صفحة — تتكيف مع حجم الشاشة والخط</span>
                ) : (
                    <span className="chip" style={{ fontSize: 12 }}>{mushafPages === '2' ? 'صفحتان جنباً إلى جنب' : 'صفحة واحدة تملأ الشاشة'}</span>
                )}
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>ملء الشاشة: F11 أو F — للخروج Esc · تقليب الصفحات: الأسهم ← →</span>
            </div>
            ) : null}

            {track && ((track.key || '').startsWith('ayah-') || (track.key || '').startsWith('tr-')) && ayahReciter ? (
                <div className="ayah-player-strip fade-in" role="status" aria-label="التلاوة الجارية">
                    <Volume2 size={15} color="var(--gold)" />
                    <span style={{ fontWeight: 800, fontSize: 13 }}>
                        {(track.key || '').startsWith('tr-') ? 'ترجمة الآية' : (playing ? 'يقرأ الآن' : 'متوقف مؤقتاً')} — {ayahReciter.name}
                        {playingAyah ? ` · من الآية ${arabicNum(playingAyah.ayah)}` : ''}
                    </span>
                    <select className="tafsir-select" value={String(ayahReciterId)}
                        onChange={(e) => {
                            const id = Number(e.target.value);
                            setSetting('mushaf_reciter', id);
                            if (playingAyah) playAyah(playingAyah.surah, playingAyah.ayah);
                        }}
                        title="اختر القارئ — علامة ♪ تعني أنه يقرأ من آية محددة" aria-label="اختر القارئ">
                        {reciters.map((r) => (
                            <option key={r.id} value={String(r.id)}>{r.name}{hasPerAyahAudio(r.id) ? ' ♪' : ''}</option>
                        ))}
                    </select>
                    {/* Rukn 1.1.17 (tadabbur): speed + sleep timer + audio
                     * translation after each ayah (opt-in). */}
                    <select className="tafsir-select" value={String(playbackRate || 1)}
                        onChange={(e) => { setPlaybackRate(Number(e.target.value)); }}
                        title="سرعة التشغيل" aria-label="سرعة التشغيل">
                        {PLAYBACK_SPEEDS.map((s) => (
                            <option key={s} value={String(s)}>×{s}</option>
                        ))}
                    </select>
                    <select className="tafsir-select" value={sleepLeftMs > 0 ? 'on' : '0'}
                        onChange={(e) => { setSleepMinutes(Number(e.target.value)); }}
                        title="مؤقت النوم — يتوقف التشغيل بعد المدة" aria-label="مؤقت النوم">
                        {SLEEP_OPTIONS.map((o) => (
                            <option key={o.min} value={String(o.min)}>{o.label}</option>
                        ))}
                        {sleepLeftMs > 0 ? <option value="on" disabled>يعمل… {formatSleepRemaining(sleepLeftMs)}</option> : null}
                    </select>
                    <button className={`btn btn-ghost btn-sm ${trAudioOn ? 'text-gold' : ''}`} onClick={() => setSetting('mushaf_translation_audio', !trAudioOn)}
                        title="بعد كل آية: تُقرأ الترجمة الإنجليزية صوتياً ثم تتواصل التلاوة">
                        <Languages size={14} /> ترجمة صوتية
                    </button>
                    <button className="btn btn-icon btn-ghost" onClick={toggle} title={playing ? 'إيقاف مؤقت' : 'متابعة'} aria-label={playing ? 'إيقاف مؤقت' : 'متابعة'}>
                        {playing ? <Pause size={15} /> : <Play size={15} />}
                    </button>
                </div>
            ) : null}

            {/* Rukn 1.1.17 (tadabbur): tajweed color key. */}
            {effectiveTadabburMode === 'tajweed' ? (
                <div className="mb-16">
                    <TajweedLegend />
                </div>
            ) : null}

            {wirdMode && wird && !wird.done ? (
                <>
                    <WirdProgressStrip progress={wirdProgress} wird={wird} />
                    {!wirdProgress ? (
                        <div className="wird-banner">
                            <BookOpenCheck size={18} color="var(--gold)" />
                            <span style={{ fontWeight: 800, flex: 1, minWidth: 180 }}>
                                ورد اليوم — من صفحة {fmt(wird.start)} إلى صفحة {fmt(wird.end)} ({fmt(wird.count)} صفحة)
                            </span>
                            <button className="btn btn-gold btn-sm" onClick={finishWird}>
                                <Check size={14} /> تم الورد
                            </button>
                        </div>
                    ) : (
                        <div className="row mb-16" style={{ justifyContent: 'center' }}>
                            <button className="btn btn-gold btn-sm" onClick={finishWird}>
                                <Check size={14} /> تم الورد
                            </button>
                        </div>
                    )}
                </>
            ) : null}
            {wirdMode && wirdDone ? (
                <div className="card" style={{ padding: '12px 16px', marginBottom: 16, borderColor: 'var(--accent-border)', textAlign: 'center', fontWeight: 800, color: 'var(--gold)' }}>
                    أحسنت! تم الورد — نعود بك إلى الرئيسية…
                </div>
            ) : null}

            <div className="mushaf-header fade-in">
                <div className="surah-ornament" aria-hidden="true">❖</div>
                <div className="mushaf-title ayah-font">{surah.Name}</div>
                <div className="mushaf-title-en">{surah.Name_Translation}</div>
                <div className="row wrap mt-8" style={{ justifyContent: 'center', gap: 6 }}>
                    <span className="chip" style={{ fontSize: 11 }}>ترتيبها {arabicNum(surah.Number)}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{surah.Descent}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{arabicNum(surah.Number_Verses || 0)} آية</span>
                    <span className="chip" style={{ fontSize: 11 }}>{(surah.Number_Words || 0).toLocaleString('ar-EG')} كلمة</span>
                    <span className="chip" style={{ fontSize: 11 }}>{(surah.Number_Letters || 0).toLocaleString('ar-EG')} حرفاً</span>
                </div>
            </div>

            {/* Rukn 1.1.18: verse-by-verse reading — one ayah at a time. */}
            {readingMode === 'verse' ? (
                <VerseByVerse
                    verses={verses} verseIdx={verseIdx} onVerse={goVerse} fontSize={fontSize}
                    surahNo={surah.Number} tafseer={tafseer} tafsirName={tafsirOpt.name}
                    playingAyah={playingAyah} isPlaying={playing} onAyahTap={handleAyahClick}
                    hasPrevSurah={Boolean(prev)} hasNextSurah={Boolean(next)}
                />
            ) : effectiveFillMode ? (
                <>
                    <div className="reader-flip fade-in">
                        <button className="flip-arrow" disabled={fillIdx <= 0 && !prev} aria-label="الصفحة السابقة" onClick={() => goFillPage(-1)}>
                            <ChevronRight size={20} />
                        </button>
                        <div className="reader-pages">
                            <div className="mushaf-card mushaf-card-fill" data-mushaf={mushafColor}>
                                {fillIdx === 0 && showBasmalah ? (
                                    <div className="mushaf-basmalah ayah-font">{basmalahText}</div>
                                ) : null}
                                {pageNumTop ? (
                                    <div className="mushaf-page-num">
                                        <span className="mushaf-page-ornament" aria-hidden="true">❖</span>
                                        {fillPageNumText}
                                        {' · '}{`صفحة ${fmt(fillIdx + 1)} من ${fmt(fillPages.length)} (ديناميكية)`}
                                    </div>
                                ) : null}
                                <FillPageFlow ayahs={(fillPages[fillIdx] && fillPages[fillIdx].ayahs) || []} fontSize={fontSize} surahNo={surah.Number} playingAyah={playingAyah} isPlaying={playing} onAyahTap={handleAyahClick} selection={selection} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} tadabburMode={effectiveTadabburMode} tajweedRuns={tajweedData ? tajweedData.ayahs : null} onWordTap={handleWordTap} />
                                {pageNumTop ? null : (
                                    <div className="mushaf-page-num">
                                        <span className="mushaf-page-ornament" aria-hidden="true">❖</span>
                                        {fillPageNumText}
                                        {' · '}{`صفحة ${fmt(fillIdx + 1)} من ${fmt(fillPages.length)} (ديناميكية)`}
                                    </div>
                                )}
                            </div>
                        </div>
                        <button className="flip-arrow" disabled={fillIdx >= fillPages.length - 1 && !next} aria-label="الصفحة التالية" onClick={() => goFillPage(1)}>
                            <ChevronLeft size={20} />
                        </button>
                    </div>
                    <div className="text-muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                        {`صفحة ${fmt(fillIdx + 1)} من ${fmt(fillPages.length)} — إكمال الصفحة: تتغير مع حجم الشاشة والخط · موضعك آية ${arabicNum(fillFlow[fillAyahIndexForPage(fillPages, fillIdx)] ? fillFlow[fillAyahIndexForPage(fillPages, fillIdx)].ayah : 1)}`}
                    </div>
                    {translationPosition === 'below' ? <TranslationLines list={((fillPages[fillIdx] && fillPages[fillIdx].ayahs) || []).map((a) => verses.find((x) => x.id === a.ayah)).filter(Boolean)} /> : null}
                </>
            ) : readingMode === 'flip' ? (
                <>
                    <div className="reader-flip fade-in">
                        <button className="flip-arrow" disabled={spreadIdx <= 0 && !prev} aria-label="الصفحة السابقة" onClick={() => goSpread(-1)}>
                            <ChevronRight size={20} />
                        </button>
                        {/* Rukn 1.1.16: one real mushaf page per card (or two
                         * side by side); the card shows its real page
                         * number, like a printed mushaf. */}
                        <div className={`reader-pages${perSpread === 2 ? ' reader-pages-two' : ''}`}>
                            {visiblePages.map((pg, i) => (
                                <div key={pg.page} className="mushaf-card" data-mushaf={mushafColor}>
                                    {spreadIdx === 0 && i === 0 && showBasmalah ? (
                                        <div className="mushaf-basmalah ayah-font">{basmalahText}</div>
                                    ) : null}
                                    {pageNumTop ? <div className="mushaf-page-num">صفحة {fmt(pg.page)} من المصحف</div> : null}
                                    <VerseFlow verses={pg.chunk} fontSize={fontSize} surahNo={surah.Number} playingAyah={playingAyah} isPlaying={playing} onAyahTap={handleAyahClick} selection={selection} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} tadabburMode={effectiveTadabburMode} tajweedRuns={tajweedData ? tajweedData.ayahs : null} onWordTap={handleWordTap} warsh={riwaya === 'warsh'} />
                                    {pageNumTop ? null : <div className="mushaf-page-num">صفحة {fmt(pg.page)} من المصحف</div>}
                                </div>
                            ))}
                        </div>
                        <button className="flip-arrow" disabled={spreadIdx >= spreadCount - 1 && !next} aria-label="الصفحة التالية" onClick={() => goSpread(1)}>
                            <ChevronLeft size={20} />
                        </button>
                    </div>
                    <div className="flip-dots" aria-label={`صفحة ${spreadIdx + 1} من ${spreadCount}`}>
                        {Array.from({ length: spreadCount }, (_, i) => (
                            <i key={i} className={i === spreadIdx ? 'on' : ''} onClick={() => setFlipPage(i)} style={{ cursor: 'pointer' }} />
                        ))}
                    </div>
                    <div className="text-muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                        {visiblePages.length > 1
                            ? `صفحتا ${fmt(visiblePages[0].page)} و ${fmt(visiblePages[visiblePages.length - 1].page)} من المصحف`
                            : `صفحة ${fmt(visiblePages[0] ? visiblePages[0].page : 0)} من المصحف`}
                        {` — ${fmt(spreadIdx + 1)} من ${fmt(spreadCount)}`}
                    </div>
                    {translationPosition === 'below' ? <TranslationLines list={verses} /> : null}
                </>
            ) : (
                <div className="mushaf-card fade-in" data-mushaf={mushafColor}>
                    {showBasmalah ? (
                        <div className="mushaf-basmalah ayah-font">{basmalahText}</div>
                    ) : null}

                    <VerseFlow verses={verses} fontSize={fontSize} surahNo={surah.Number} playingAyah={playingAyah} isPlaying={playing} onAyahTap={handleAyahClick} selection={selection} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} tadabburMode={effectiveTadabburMode} tajweedRuns={tajweedData ? tajweedData.ayahs : null} onWordTap={handleWordTap} warsh={riwaya === 'warsh'} />

                    {translationPosition === 'below' ? <TranslationLines list={verses} boxed={false} /> : null}
                </div>
            )}

            <div className={`hizb-pill${isFullscreen ? ' hizb-pill-fs' : ''}`} role="status" aria-label="الحزب الحالي">
                <span className="hizb-pill-orn" aria-hidden="true">❖</span>
                {hizbText}
            </div>

            {/* Rukn 1.1.18: panels render below the ayah by default, or in
             * the side panel (Settings → شكل العرض — مكان اللوحات). */}
            {tafsirPosition === 'below' ? tafsirPanel : null}

            {tadabburPosition === 'below' ? tadabburPanel : null}
            {showSurahInfo ? (
                surahInfoData && surahInfoData.surahs ? (
                    <SurahInfoDrawer
                        info={surahInfoData.surahs[surah.Number - 1]}
                        surah={surah}
                        onClose={() => setShowSurahInfo(false)}
                    />
                ) : (
                    <div className="tafsir-panel fade-in" role="status">
                        <p className="text-muted" style={{ fontSize: 13 }}>جاري تحميل معلومات السورة…</p>
                    </div>
                )
            ) : null}
            {cardAyah ? (
                <AyahImageCard
                    ayah={cardAyah.text}
                    surahName={surah.Name} surahNo={cardAyah.surah} ayahNo={cardAyah.ayah}
                    translation={trLang !== 'none' ? ((translationTextFor(verses.find((x) => Number(x.id) === Number(cardAyah.ayah)) || { id: cardAyah.ayah }) || {}).text || null) : null}
                    trLang={trLang}
                    onClose={() => setCardAyah(null)}
                />
            ) : null}

            {wirdMode && wird && !wird.done && !isFullscreen ? (
                <div className="row mt-16" style={{ justifyContent: 'center' }}>
                    <button className="btn btn-gold btn-lg" onClick={finishWird}>
                        <Check size={16} /> تم الورد — عودة إلى الرئيسية
                    </button>
                </div>
            ) : null}

            {!isFullscreen ? (
            <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                {prev ? (
                    <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1' : ''))}>
                        <ChevronRight size={15} /> {prev.Name}
                    </button>
                ) : null}
                {next ? (
                    <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''))}>
                        {next.Name} <ChevronLeft size={15} />
                    </button>
                ) : null}
            </div>
            ) : null}

            {/* Rukn 1.1.18: side panel — tafsir / translation / tadabbur
             * move here when Settings → شكل العرض says "لوحة جانبية".
             * The panel stays open while translation alone is side
             * (translation has no close of its own — switch it back to
             * "تحت الآية" in Settings, or turn it off). */}
            {(tafsirPosition === 'side' && showTafsir) || (translationPosition === 'side' && trLang !== 'none') || (tadabburPosition === 'side' && selectedWord) ? (
                <aside className="reader-side-panel fade-in" aria-label="لوحة جانبية">
                    <div className="reader-side-head">
                        <span className="reader-side-title">لوحة جانبية</span>
                        {((tafsirPosition === 'side' && showTafsir) || (tadabburPosition === 'side' && selectedWord)) ? (
                            <button className="btn btn-icon btn-ghost" aria-label="إغلاق اللوحة الجانبية" onClick={() => { setShowTafsir(false); setSelectedWord(null); }}><X size={15} /></button>
                        ) : null}
                    </div>
                    {translationPosition === 'side' && trLang !== 'none' ? (
                        <div className="reader-side-block">
                            <div className="reader-side-block-title">الترجمة</div>
                            <TranslationLines list={visibleAyahsForPanels} boxed={false} />
                        </div>
                    ) : null}
                    {tafsirPosition === 'side' ? tafsirPanel : null}
                    {tadabburPosition === 'side' ? tadabburPanel : null}
                </aside>
            ) : null}
            {ctxMenu ? (
                <AyahContextMenu
                    menu={ctxMenu}
                    onClose={() => setCtxMenu(null)}
                    onPlay={playSelection}
                    onNote={() => setNoteAyah(ctxMenu.ayah)}
                    onSave={saveSelection}
                    onHighlight={highlightSelection}
                    onCopy={copySelection}
                    onShare={shareSelection}
                    onTafsir={() => { setShowTafsir(true); setSelection(null); }}
                    onPlayWithReciter={(reciterId) => playAyahWithReciter(reciterId, ctxMenu.surah, ctxMenu.ayah)}
                />
            ) : null}

            {selection ? (
                <AyahSelectionToolbar
                    selection={selection}
                    onPlay={playSelection}
                    onNote={() => setNoteAyah(selection.from)}
                    onSave={saveSelection}
                    onHighlight={highlightSelection}
                    onCopy={copySelection}
                    onShare={shareSelection}
                    onTafsir={() => { setShowTafsir(true); setSelection(null); }}
                    onGoBookmarks={() => navigate('/quran/bookmarks')}
                    onClear={clearSelection}
                />
            ) : null}
            {noteAyah != null ? (
                <NoteEditorModal
                    surah={surah.Number}
                    ayah={noteAyah}
                    surahName={surah.Name}
                    initial={getNote(surah.Number, noteAyah) || ''}
                    onSave={saveNote}
                    onClose={() => setNoteAyah(null)}
                />
            ) : null}
            {showDrawer ? (
                <MushafDrawer quran={quran} currentSurah={surah.Number} wirdMode={wirdMode} onClose={() => setShowDrawer(false)} />
            ) : null}
        </div>
    );
}

export default function QuranPage({ surah }) {
    const [quran, setQuran] = useState(null);
    const [q, setQ] = useState('');
    const [indexTab, setIndexTab] = useState('surah'); // 'surah' | 'juz'
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        bridge.data('quran')
            .then((d) => { setQuran(d); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل المصحف…</span></div>;
    }
    if (!quran) return <div className="page"><EmptyState icon="search" title="المصحف غير متوفر" /></div>;

    if (surah) return <QuranSurah surahNo={surah} quran={quran} />;

    const f = q.trim();
    const list = quran.filter((s) => !f || s.Name.includes(f) || (s.Name_Translation || '').toLowerCase().includes(f.toLowerCase()));

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> المصحف الشريف</h1>
                <p className="page-sub">مصحف المدينة النبوية — الرسم العثماني بخط مجمع الملك فهد</p>
            </div>

            <div className="row mb-16" style={{ gap: 10, flexWrap: 'wrap' }}>
                <button className="btn btn-gold btn-sm" onClick={() => navigate('/quran/bookmarks')}>
                    <Bookmark size={14} /> المحفوظات
                </button>
                <span className="seg" role="tablist" aria-label="فهرس المصحف">
                    <button className={indexTab === 'surah' ? 'on' : ''} onClick={() => setIndexTab('surah')}>السور (114)</button>
                    <button className={indexTab === 'juz' ? 'on' : ''} onClick={() => setIndexTab('juz')}>الأجزاء (30)</button>
                </span>
            </div>

            {indexTab === 'surah' ? (
                <>
                    <div className="search-shell mb-16">
                        <Search size={16} className="search-icon" />
                        <input className="input" placeholder="ابحث عن سورة…" value={q} onChange={(e) => setQ(e.target.value)} />
                    </div>

                    <div className="grid grid-3">
                        {list.map((s) => (
                            <button key={s.Number} className="card card-hover" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate('/quran/' + s.Number)}>
                                <span style={{ width: 38, height: 38, flex: '0 0 auto', display: 'grid', placeItems: 'center', borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 800, fontSize: 12 }}>
                                    {s.Number}
                                </span>
                                <div className="grow">
                                    <div className="ayah-font" style={{ fontSize: 16, fontWeight: 700 }}>{s.Name}</div>
                                    <div className="text-muted" style={{ fontSize: 10.5, fontWeight: 600 }}>
                                        {s.Name_Translation} · {s.Descent} · {s.Number_Verses} آية
                                    </div>
                                </div>
                                <ChevronLeft size={14} className="text-muted" />
                            </button>
                        ))}
                    </div>
                </>
            ) : (
                <div className="grid grid-3">
                    {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => {
                        const r = juzPages(j);
                        const startSurah = quran.find((s) => s.Number === surahOfPage(r.start));
                        return (
                            <button key={j} className="card card-hover" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate('/quran/' + surahOfPage(r.start))}>
                                <span style={{ width: 38, height: 38, flex: '0 0 auto', display: 'grid', placeItems: 'center', borderRadius: 12, background: 'var(--gold-soft)', color: 'var(--gold)', fontWeight: 800, fontSize: 12 }}>
                                    {fmt(j)}
                                </span>
                                <div className="grow">
                                    <div style={{ fontSize: 15, fontWeight: 800 }}>الجزء {fmt(j)}</div>
                                    <div className="text-muted" style={{ fontSize: 11, fontWeight: 600 }}>
                                        يبدأ من {startSurah ? `سورة ${startSurah.Name}` : ''} · ص {fmt(r.start)} - {fmt(r.end)}
                                    </div>
                                </div>
                                <ChevronLeft size={14} className="text-muted" />
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
