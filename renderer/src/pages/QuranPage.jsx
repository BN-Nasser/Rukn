import { loadLog as loadGoalsLog, saveLog as saveGoalsLog, recordPage as recordGoalPage, DWELL_MS as GOALS_DWELL_MS } from '../lib/quran-goals.js';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, Search, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, Copy, Check, BookOpenText, Languages, List, Rows3, BookOpen, Maximize, Minimize, TrendingUp, Play, Pause, Volume2, X, Bookmark, StickyNote, Highlighter, Share2, MoreVertical, Palette, Sparkles, Info, ImagePlus, Mic2, Repeat, SlidersHorizontal, Download } from 'lucide-react';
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
    TAFSIR_OPTIONS,
} from '../lib/mushaf-fill';
/* Rukn 1.1.19 (mushaf display): exact QCF lines, two-page spreads,
 * division labels, transform-only turns, opposite-page tafsir and the
 * repetition wizard — all pure logic in these three modules. */
import {
    qcfLinesForPage, qcfPageRange, setQcfLines, spreadForPage,
    nextSpreadPage, prevSpreadPage, divisionLabel,
    surahHeaderImgUrl, resolveAnimationMode, PAGE_TURN_MS,
    lineAyahSegments, surahStartsInLines,
} from '../lib/mushaf-display-1-1-19';
import { openTafsir, tafsirPageContent, prevAyahRef, nextAyahRef } from '../lib/opposite-tafsir';
import {
    createRepeatWizard, isAyahInRange, WAIT_FRACTIONS,
    DEFAULT_PER_AYAH, DEFAULT_PASSAGE_TIMES,
} from '../lib/repeat-audio';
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
import QcfMushafPage, { useQcfReady } from '../components/QcfMushafPage';
import { setQcfLayout, downloadAllQcfFonts, cachedQcfPages } from '../lib/mushaf-qcf';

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
                            title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط لتحديد الآية'}
                            aria-label={`الآية ${arabicNum(v.id)}`}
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
                            title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط لتحديد الآية'}
                            aria-label={`الآية ${arabicNum(a.ayah)}`}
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
                        title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط لتحديد الآية'}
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

/* ------------------------------------------------------------------ */
/* Rukn 1.1.19 — Madinah mushaf display (Task D2).                    */
/* Exact QCF lines per page, real surah-header images, division       */
/* labels, opposite-page tafsir, repetition wizard. The classic text  */
/* flip, fill mode, verse mode and scroll mode are untouched.         */
/* ------------------------------------------------------------------ */

/* Stacked division label — Juz in words only, Hizb and Rub' in
 * numbers, sticky until the next division changes (divisionLabel).
 * Compact: one line, for the per-page footer next to the page number. */
function DivisionLabel({ surah, ayah, compact }) {
    if (!surah || !ayah) return null;
    let label;
    try { label = divisionLabel(surah, ayah); } catch (_) { return null; }
    if (compact) {
        return <span className="mushaf-division-compact">{label.juzWord} · {label.hizb} · {label.rub}</span>;
    }
    return (
        <span className="mushaf-division-stack" role="status" aria-label={`${label.juzWord}، ${label.hizb}، ${label.rub}`}>
            <span className="mushaf-division-juz">{label.juzWord}</span>
            <span className="mushaf-division-sub">{label.hizb} · {label.rub}</span>
        </span>
    );
}

/* The real ornamental surah header — a cropped KSU Ayat image, never
 * a drawn box. The basmala line under it comes from the text (the
 * QCF rows for the header band + basmala are not in the line data).
 * Surah 1: no extra basmala (it is ayah 1 in the data); surah 9: none. */
function SurahHeaderBlock({ surah, surahName }) {
    const [imgFailed, setImgFailed] = useState(false);
    return (
        <div className="mushaf-surah-header">
            {imgFailed ? (
                <div className="mushaf-surah-header-fallback ayah-font">{surahName || `سورة ${arabicNum(surah)}`}</div>
            ) : (
                <img className="mushaf-surah-header-img" src={surahHeaderImgUrl(surah)} alt={`سورة ${surahName || surah}`} draggable={false} onError={() => setImgFailed(true)} />
            )}
            {surah !== 1 && surah !== 9 ? <div className="mushaf-basmalah ayah-font">{BASMALAH}</div> : null}
        </div>
    );
}

/* One ayah inside a QCF line — tappable (play), long-press / right-
 * click menu, highlight + bookmark marks, playing + tafsir states.
 * The end number is the plain thin gold outline circle (no fill). */
function QcfAyahSpan({ seg, playingAyah, isPlaying, highlightAyah, onAyahTap, onAyahPressStart, onAyahPressEnd, onAyahContext }) {
    const isCurrent = playingAyah && Number(playingAyah.surah) === seg.surah && Number(playingAyah.ayah) === seg.ayah;
    const isTafsir = highlightAyah && Number(highlightAyah.surah) === seg.surah && Number(highlightAyah.ayah) === seg.ayah;
    const cls = `mushaf-qcf-ayah${isCurrent ? ' mushaf-qcf-ayah-playing' : ''}${isCurrent && isPlaying ? ' mushaf-qcf-ayah-playing-now' : ''}${isTafsir ? ' mushaf-qcf-ayah-tafsir' : ''}`;
    const hl = getHighlight(seg.surah, seg.ayah);
    const hlBg = hl ? highlightBg(hl) : null;
    const saved = isAyahBookmarked(seg.surah, seg.ayah);
    const noted = hasNote(seg.surah, seg.ayah);
    return (
        <span role="button" tabIndex={0} className={cls} data-surah={seg.surah} data-ayah={seg.ayah}
            style={hlBg ? { backgroundColor: hlBg } : undefined}
            title={isCurrent ? 'إيقاف مؤقت — اضغط مجدداً للمتابعة' : 'اضغط لتحديد الآية'}
            aria-label={`الآية ${arabicNum(seg.ayah)}`}
            onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; if (onAyahPressStart) onAyahPressStart(seg.surah, seg.ayah); }}
            onPointerUp={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
            onPointerLeave={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
            onPointerCancel={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
            onContextMenu={(e) => { if (onAyahContext) onAyahContext(e, seg.surah, seg.ayah); }}
            onClick={() => { if (onAyahTap) onAyahTap(seg.surah, seg.ayah); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onAyahTap) onAyahTap(seg.surah, seg.ayah); } }}>
            {seg.words.join(' ')}
            {seg.endNum ? (
                <span className="mushaf-aya-end-wrap">
                    <span className="mushaf-aya-end">۝</span>
                    <span className="mushaf-qcf-num">{seg.endNum}</span>
                </span>
            ) : null}
            {saved || noted ? <span className="mushaf-ayah-mark" title={saved ? 'آية محفوظة' : 'لها تعليق'} /> : null}
        </span>
    );
}

/* One real Madinah page: the exact QCF lines, one visual line each
 * (no wrapping — the font shrinks just enough to fit the page width),
 * natural top alignment (a short page never stretches), the real
 * surah-header image where a surah starts, and the division label +
 * page number in the footer. */
function qcfMarkFor(s, a) {
    const hl = getHighlight(s, a);
    return { bg: hl ? highlightBg(hl) : null, saved: isAyahBookmarked(s, a), noted: hasNote(s, a) };
}


/* Optional offline pack: every page font (~90 MB), off until asked. */
function QcfPackRow() {
    const [st, setSt] = useState({ run: false, done: 0, total: 604, have: 0 });
    const cancel = useRef(false);
    useEffect(() => { cachedQcfPages().then((h) => setSt((s) => ({ ...s, have: h.size }))).catch(() => {}); }, []);
    const start = async () => {
        cancel.current = false;
        setSt((s) => ({ ...s, run: true }));
        const r = await downloadAllQcfFonts((done, total) => setSt((s) => ({ ...s, done, total })), () => cancel.current);
        const h = await cachedQcfPages();
        setSt({ run: false, done: r.done, total: r.total, have: h.size });
    };
    const full = st.have >= 604;
    return (
        <div className="mq-row mq-pack">
            <span>{full ? 'كل صفحات المصحف محمّلة للقراءة بلا إنترنت' : `القراءة بلا إنترنت: ${fmt(st.have)} من ٦٠٤ صفحة (≈٩٠ ميغابايت للكل)`}</span>
            {st.run ? (
                <><progress value={st.done} max={st.total} /><button className="btn btn-ghost btn-sm" onClick={() => { cancel.current = true; }}>إيقاف</button></>
            ) : full ? null : (
                <button className="btn btn-ghost btn-sm" onClick={start}><Download size={14} /> تحميل كل الصفحات</button>
            )}
        </div>
    );
}

function MadinahPage({ page, qcfData, qcfLayout, qcfOn, fontSize, surahNameOf, playingAyah, isPlaying, highlightAyah, onAyahTap, onAyahPressStart, onAyahPressEnd, onAyahContext, mushafColor }) {
    const qcf = useQcfReady(page, !!qcfOn && !!qcfLayout);
    const lines = qcfLinesForPage(page, qcfData);
    const starts = useMemo(() => {
        const m = new Map();
        for (const s of surahStartsInLines(lines || [])) m.set(s.lineIndex, s.surah);
        return m;
    }, [lines]);
    const range = qcfPageRange(page, qcfData);
    const wrapRef = useRef(null);
    useLayoutEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        const base = Math.max(18, Math.min(44, Number(fontSize) || 30));
        el.querySelectorAll('.mushaf-qcf-line').forEach((ln) => {
            ln.style.fontSize = `${base}px`;
            const over = ln.scrollWidth;
            const avail = ln.clientWidth;
            if (over > avail && over > 0) {
                ln.style.fontSize = `${Math.max(12, Math.floor((base * avail) / over))}px`;
            }
        });
    }, [page, fontSize, lines]);
    if (qcf.ready) {
        return (
            <div className="mushaf-card mushaf-madinah-card mushaf-qcf-card" data-mushaf={mushafColor}>
                <QcfMushafPage page={page} layout={qcfLayout} zoom={(Number(fontSize) || 30) / 30} surahNameOf={surahNameOf}
                    playingAyah={playingAyah} isPlaying={isPlaying} highlightAyah={highlightAyah} markFor={qcfMarkFor}
                    onAyahTap={onAyahTap} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} />
                <div className="mushaf-page-num">
                    <span className="mushaf-page-ornament" aria-hidden="true">❖</span>
                    {' '}صفحة {fmt(page)} من المصحف
                    {range ? (<> · <DivisionLabel surah={range.first.s} ayah={range.first.a} compact /></>) : null}
                </div>
            </div>
        );
    }
    if (!lines || !lines.length) {
        return (
            <div className="mushaf-card mushaf-madinah-card" data-mushaf={mushafColor}>
                <div className="mushaf-page-num">صفحة {fmt(page)} من المصحف</div>
                <p className="text-muted" style={{ textAlign: 'center', padding: '30px 0' }}>تعذّر تحميل سطور هذه الصفحة.</p>
            </div>
        );
    }
    return (
        <div className="mushaf-card mushaf-madinah-card" data-mushaf={mushafColor}>
            <div ref={wrapRef} className="mushaf-qcf-lines">
                {lines.map((line, li) => (
                    <React.Fragment key={li}>
                        {starts.has(li) ? <SurahHeaderBlock surah={starts.get(li)} surahName={surahNameOf(starts.get(li))} /> : null}
                        <div className="mushaf-qcf-line" dir="rtl" lang="ar">
                            {lineAyahSegments(line).map((seg, si) => (
                                <React.Fragment key={si}>
                                    <QcfAyahSpan seg={seg} playingAyah={playingAyah} isPlaying={isPlaying} highlightAyah={highlightAyah} onAyahTap={onAyahTap} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} />
                                    {' '}
                                </React.Fragment>
                            ))}
                        </div>
                    </React.Fragment>
                ))}
            </div>
            <div className="mushaf-page-num">
                <span className="mushaf-page-ornament" aria-hidden="true">❖</span>
                {' '}صفحة {fmt(page)} من المصحف
                {range ? (<> · <DivisionLabel surah={range.first.s} ayah={range.first.a} compact /></>) : null}
            </div>
            {qcfOn && qcfLayout ? (
                qcf.loading
                    ? <div className="qcf-chip" role="status">جاري تحميل خط المصحف لهذه الصفحة…</div>
                    : <button type="button" className="qcf-chip qcf-chip-btn" onClick={qcf.retry}>تحميل خط المصحف لهذه الصفحة</button>
            ) : null}
        </div>
    );
}

/* The opposite page, temporarily replaced by the tafsir of one ayah:
 * surah name, ayah number + text on top, the 7-source switcher (the
 * one TAFSIR_OPTIONS list), prev/next ayah, one clear close button.
 * Esc closes it too; the exact page pair is restored (the reader's
 * page state never moved). */
function OppositeTafsirPage({ content, ayahNo, tafsirId, onSourceChange, onPrev, onNext, hasPrev, hasNext, onClose, loading }) {
    return (
        <div className="mushaf-card mushaf-tafsir-card">
            <div className="opp-tafsir-head">
                <span className="opp-tafsir-title"><BookOpenText size={15} color="var(--gold)" /> {content.title}</span>
                <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق التفسير والعودة إلى الصفحتين"><X size={15} /></button>
            </div>
            <div className="opp-tafsir-ayah ayah-font" dir="rtl" lang="ar">
                {content.ayahText}{' '}
                <span className="mushaf-aya-end-wrap">
                    <span className="mushaf-aya-end">۝</span>
                    <span className="mushaf-qcf-num">{arabicNum(ayahNo)}</span>
                </span>
            </div>
            <div className="opp-tafsir-label">{content.ayahLabel}</div>
            <span className="seg opp-tafsir-switcher" role="group" aria-label="مصدر التفسير">
                {TAFSIR_OPTIONS.map((o) => (
                    <button key={o.id} className={tafsirId === o.id ? 'on' : ''} onClick={() => onSourceChange(o.id)}>{o.name}</button>
                ))}
            </span>
            <p className="opp-tafsir-source">{content.sourceName}</p>
            {loading ? (
                <p className="text-muted" style={{ fontSize: 13 }}>جاري تحميل التفسير…</p>
            ) : (
                <p className="text-2 opp-tafsir-text">{content.tafsirText || 'لا يوجد تفسير لهذه الآية في هذا المصدر.'}</p>
            )}
            <div className="opp-tafsir-nav">
                <button type="button" className="btn btn-ghost btn-sm" disabled={!hasPrev} onClick={onPrev}><ChevronRight size={14} /> الآية السابقة</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={!hasNext} onClick={onNext}>الآية التالية <ChevronLeft size={14} /></button>
                <button type="button" className="btn btn-gold btn-sm" onClick={onClose}>عودة إلى الصفحتين</button>
            </div>
            <p className="text-muted" style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', marginTop: 8 }}>اضغط Esc للعودة إلى نفس الصفحتين</p>
        </div>
    );
}

/* Repetition progress — shown while a session runs (the wizard panel
 * may be closed; this strip stays until the run ends or stops). */
function RepeatProgressStrip({ ui, onStop }) {
    if (!ui.running || !ui.current) return null;
    const c = ui.current;
    const p = ui.progress || { played: 0, total: 0, percent: 0 };
    return (
        <div className="repeat-progress-strip fade-in" role="status" aria-label="التكرار جارٍ">
            <Repeat size={15} color="var(--gold)" />
            <span style={{ fontWeight: 800, fontSize: 13 }}>
                التكرار — الآية {arabicNum(c.ayah)} · {arabicNum(c.rep)}/{arabicNum(c.of)} · المرة {arabicNum(c.passage)}/{arabicNum(c.ofPassages)}
            </span>
            <span className="repeat-progress-bar"><span style={{ width: `${p.percent}%` }} /></span>
            <span style={{ fontSize: 12, fontWeight: 700 }}>{fmt(p.played)} / {fmt(p.total)}</span>
            <button className="btn btn-warn btn-sm" onClick={onStop}>إيقاف التكرار</button>
        </div>
    );
}

/* The 4-step repetition wizard (Ayat-style): 1 start ayah, 2 end
 * ayah, 3 times per ayah + wait, 4 times for the whole passage.
 * Start/end come from tapping an ayah in the mushaf or from the
 * surah/ayah lists here; the panel is a bottom sheet so the mushaf
 * stays tappable while it is open. */
function RepeatWizardPanel({ ui, quran, verseCounts, currentSurah, onPickStart, onPickEnd, onOptions, onStart, onStop, onClose }) {
    const [pickStartSurah, setPickStartSurah] = useState(ui.start ? ui.start.surah : currentSurah);
    const [pickStartAyah, setPickStartAyah] = useState(ui.start ? ui.start.ayah : 1);
    const [pickEndSurah, setPickEndSurah] = useState(ui.end ? ui.end.surah : (ui.start ? ui.start.surah : currentSurah));
    const [pickEndAyah, setPickEndAyah] = useState(ui.end ? ui.end.ayah : 1);
    const [perAyah, setPerAyah] = useState(ui.perAyah);
    const [wait, setWait] = useState(ui.wait);
    const [passageTimes, setPassageTimes] = useState(ui.passageTimes);
    /* A tap on an ayah in the mushaf (steps 1-2) updates the pickers. */
    useEffect(() => { if (ui.start) { setPickStartSurah(ui.start.surah); setPickStartAyah(ui.start.ayah); } }, [ui.start]);
    useEffect(() => { if (ui.end) { setPickEndSurah(ui.end.surah); setPickEndAyah(ui.end.ayah); } }, [ui.end]);
    const ayahOptions = (surahNo) => Array.from({ length: Number(verseCounts[surahNo]) || 1 }, (_, i) => i + 1);
    const surahName = (n) => (quran.find((s) => s.Number === n) || {}).Name || `سورة ${n}`;
    const fmtRef = (r) => (r ? `${surahName(r.surah)} · الآية ${arabicNum(r.ayah)}` : '—');
    const waitLabel = { none: 'بدون انتظار', half: 'نصف مدة الآية', same: 'نفس مدة الآية', 'one-and-half': 'مرة ونصف مدة الآية' };
    return (
        <div className="repeat-wizard fade-in" role="dialog" aria-label="تكرار الآيات">
            <div className="repeat-wizard-head">
                <span><Repeat size={15} color="var(--gold)" /> تكرار الآيات — مثل برنامج آيات</span>
                <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق معالج التكرار"><X size={15} /></button>
            </div>
            <div className="repeat-steps" aria-label={`الخطوة ${arabicNum(ui.step)} من 4`}>
                {[1, 2, 3, 4].map((n) => (
                    <span key={n} className={`repeat-step${ui.step === n ? ' on' : ''}${ui.step > n ? ' done' : ''}`}>{arabicNum(n)}</span>
                ))}
                <span className="repeat-step-label">
                    {ui.step === 1 ? 'آية البداية' : ui.step === 2 ? 'آية النهاية' : ui.step === 3 ? 'عدد التكرار والانتظار' : 'عدد مرات المقطع'}
                </span>
            </div>
            {ui.fallbackNote ? (
                <p className="repeat-fallback">{ui.fallbackNote}</p>
            ) : null}
            {ui.step === 1 ? (
                <div className="repeat-step-body">
                    <p className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>اضغط أي آية في المصحف، أو اختر من القائمتين:</p>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <select className="tafsir-select" value={pickStartSurah} onChange={(e) => { const s = Number(e.target.value); setPickStartSurah(s); setPickStartAyah(1); }} aria-label="سورة البداية">
                            {quran.map((s) => <option key={s.Number} value={s.Number}>{s.Name}</option>)}
                        </select>
                        <select className="tafsir-select" value={pickStartAyah} onChange={(e) => setPickStartAyah(Number(e.target.value))} aria-label="آية البداية">
                            {ayahOptions(pickStartSurah).map((a) => <option key={a} value={a}>الآية {arabicNum(a)}</option>)}
                        </select>
                        <button className="btn btn-gold btn-sm" onClick={() => onPickStart({ surah: pickStartSurah, ayah: pickStartAyah })}>تأكيد آية البداية</button>
                    </div>
                    {ui.start ? <p style={{ fontSize: 13, fontWeight: 800, marginTop: 8 }}>البداية: {fmtRef(ui.start)}</p> : null}
                </div>
            ) : null}
            {ui.step === 2 ? (
                <div className="repeat-step-body">
                    <p className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>البداية: {fmtRef(ui.start)} — اضغط آية النهاية في المصحف، أو اختر من القائمتين:</p>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <select className="tafsir-select" value={pickEndSurah} onChange={(e) => { const s = Number(e.target.value); setPickEndSurah(s); setPickEndAyah(1); }} aria-label="سورة النهاية">
                            {quran.map((s) => <option key={s.Number} value={s.Number}>{s.Name}</option>)}
                        </select>
                        <select className="tafsir-select" value={pickEndAyah} onChange={(e) => setPickEndAyah(Number(e.target.value))} aria-label="آية النهاية">
                            {ayahOptions(pickEndSurah).map((a) => <option key={a} value={a}>الآية {arabicNum(a)}</option>)}
                        </select>
                        <button className="btn btn-gold btn-sm" onClick={() => onPickEnd({ surah: pickEndSurah, ayah: pickEndAyah })}>تأكيد آية النهاية</button>
                    </div>
                    <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => onPickStart(null)}>تغيير آية البداية</button>
                </div>
            ) : null}
            {ui.step === 3 ? (
                <div className="repeat-step-body">
                    <p style={{ fontSize: 13, fontWeight: 800 }}>المقطع: {fmtRef(ui.start)} ← {fmtRef(ui.end)}</p>
                    <div className="row" style={{ gap: 14, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
                        <span style={{ fontSize: 13, fontWeight: 800 }}>تكرار كل آية:</span>
                        <span className="repeat-stepper">
                            <button type="button" className="btn btn-ghost btn-sm" disabled={perAyah <= 1} onClick={() => setPerAyah((v) => Math.max(1, v - 1))}>−</button>
                            <b>{arabicNum(perAyah)}</b>
                            <button type="button" className="btn btn-ghost btn-sm" disabled={perAyah >= 10} onClick={() => setPerAyah((v) => Math.min(10, v + 1))}>+</button>
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 800 }}>الانتظار بين التكرارات:</span>
                        <select className="tafsir-select" value={wait} onChange={(e) => setWait(e.target.value)} aria-label="الانتظار بين التكرارات">
                            {Object.entries(waitLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        <button className="btn btn-gold btn-sm" onClick={() => onOptions({ perAyah, wait })}>التالي</button>
                    </div>
                </div>
            ) : null}
            {ui.step === 4 ? (
                <div className="repeat-step-body">
                    <p style={{ fontSize: 13, fontWeight: 800 }}>المقطع: {fmtRef(ui.start)} ← {fmtRef(ui.end)} · كل آية {arabicNum(ui.perAyah)} مرات · {waitLabel[ui.wait]}</p>
                    <div className="row" style={{ gap: 14, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
                        <span style={{ fontSize: 13, fontWeight: 800 }}>عدد مرات المقطع كاملاً:</span>
                        <span className="repeat-stepper">
                            <button type="button" className="btn btn-ghost btn-sm" disabled={passageTimes <= 1} onClick={() => setPassageTimes((v) => Math.max(1, v - 1))}>−</button>
                            <b>{arabicNum(passageTimes)}</b>
                            <button type="button" className="btn btn-ghost btn-sm" disabled={passageTimes >= 10} onClick={() => setPassageTimes((v) => Math.min(10, v + 1))}>+</button>
                        </span>
                        <button className="btn btn-gold" onClick={() => onStart(passageTimes)}><Play size={14} /> ابدأ التكرار</button>
                    </div>
                    {ui.running && ui.progress ? (
                        <div className="row" style={{ gap: 10, marginTop: 12, alignItems: 'center' }}>
                            <span style={{ fontSize: 13, fontWeight: 800 }}>جارٍ التكرار… {fmt(ui.progress.played)} / {fmt(ui.progress.total)}</span>
                            <button className="btn btn-warn btn-sm" onClick={onStop}>إيقاف التكرار</button>
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

/* Rukn 1.1.17: juz names (ordinal words) for the navigation drawer. */
const JUZZ_NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
    'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
    'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];

/* Rukn 1.1.17: mushaf colour themes — mini page-mock previews. */
/* Rukn 1.1.25: four complete themes (tokens in theme.css). */
const MUSHAF_COLORS = [
    { id: 'dark', label: 'داكن', bg: '#101E1C', text: '#E9E4D5' },
    { id: 'sepia', label: 'سيبيا', bg: '#F8F2E5', text: '#30291F' },
    { id: 'white', label: 'أبيض', bg: '#FFFFFF', text: '#171717' },
    { id: 'olive', label: 'زيتوني', bg: '#E7EAD9', text: '#303B28' },
];
const LEGACY_MUSHAF_COLOR = { light: 'white', cream: 'sepia', blue: 'olive' };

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
function AyahSelectionToolbar({ selection, onPlay, onNote, onSave, onHighlight, onCopy, onShare, onTafsir, onGoBookmarks, onRepeat, onClear, isPlayingSel }) {
    const [showColors, setShowColors] = useState(false);
    const [showMore, setShowMore] = useState(false);
    if (!selection) return null;
    const count = selection.to - selection.from + 1;
    return (
        <div className="ayah-selection-toolbar ayah-bar fade-in" role="toolbar" aria-label="خيارات الآيات المحددة">
            <span className="ayah-selection-count">{count === 1 ? `الآية ${arabicNum(selection.from)}` : `الآيات ${arabicNum(selection.from)} – ${arabicNum(selection.to)}`}</span>
            <button type="button" onClick={onPlay} aria-label="تشغيل" title="تشغيل">{isPlayingSel ? <Pause size={18} /> : <Play size={18} />}</button>
            <button type="button" onClick={onTafsir} aria-label="التفسير" title="التفسير"><BookOpenText size={18} /></button>
            <button type="button" onClick={onSave} aria-label="حفظ" title="حفظ"><Bookmark size={18} /></button>
            <button type="button" onClick={onNote} aria-label="ملاحظات" title="ملاحظات"><StickyNote size={18} /></button>
            <button type="button" onClick={onCopy} aria-label="نسخ" title="نسخ"><Copy size={18} /></button>
            <button type="button" onClick={onShare} aria-label="مشاركة" title="مشاركة"><Share2 size={18} /></button>
            <button type="button" className={`ayah-selection-more${showMore || showColors ? ' on' : ''}`} onClick={() => { setShowMore((v) => !v); setShowColors(false); }} aria-label="خيارات إضافية" title="المزيد"><MoreVertical size={18} /></button>
            <button type="button" className="ayah-selection-close" onClick={onClear} aria-label="إلغاء التحديد" title="إغلاق"><X size={18} /></button>
            {showMore ? (
                <span className="ayah-selection-more-menu">
                    <button type="button" onClick={() => { setShowColors((v) => !v); }}><Highlighter size={14} /> تظليل</button>
                    {onRepeat ? <button type="button" onClick={() => { setShowMore(false); onRepeat(); }}><Repeat size={14} /> تكرار من هذه الآية</button> : null}
                    <button type="button" onClick={onGoBookmarks}><Bookmark size={14} /> الانتقال إلى المحفوظات</button>
                </span>
            ) : null}
            {showMore && showColors ? (
                <span className="ayah-selection-colors">
                    {HIGHLIGHT_COLORS.map((c) => (
                        <button key={c.id} type="button" className="ayah-highlight-swatch" style={{ background: c.bg }} title={c.label} aria-label={`تظليل بلون ${c.label}`} onClick={() => onHighlight(c.id)} />
                    ))}
                    <button type="button" className="ayah-highlight-clear" onClick={() => onHighlight(null)}>بدون تظليل</button>
                </span>
            ) : null}
        </div>
    );
}

/* Rukn 1.1.27: reciter picker as a bottom sheet — search, reciters
 * that read from a chosen ayah (♪) first, whole-surah reciters after. */
function ReciterSheet({ reciters, currentId, onPick, onClose }) {
    const [q, setQ] = useState('');
    const norm = (t) => String(t || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
    const nq = norm(q.trim());
    const list = (reciters || []).filter((r) => !nq || norm(r.name).includes(nq));
    const ayahList = list.filter((r) => hasPerAyahAudio(r.id));
    const surahList = list.filter((r) => !hasPerAyahAudio(r.id));
    const row = (r) => (
        <button key={r.id} type="button" className={`mq-rec${Number(r.id) === Number(currentId) ? ' on' : ''}`} onClick={() => onPick(Number(r.id))}>
            <span>{r.name}</span>
            {Number(r.id) === Number(currentId) ? <Check size={17} /> : null}
        </button>
    );
    return (
        <div className="mq-sheet-wrap" onClick={onClose}>
            <div className="mq-sheet mq-sheet-tall" role="dialog" aria-label="اختر القارئ" onClick={(ev) => ev.stopPropagation()}>
                <div className="mq-grab" />
                <div className="mq-sheet-head"><b>اختر القارئ</b><span /><button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق"><X size={16} /></button></div>
                <div className="mq-sheet-body">
                    <label className="mq-search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="البحث" aria-label="بحث عن قارئ" /></label>
                    {ayahList.length ? <div className="mq-grp">يقرأ من آية محددة</div> : null}
                    {ayahList.map(row)}
                    {surahList.length ? <div className="mq-grp">يقرأ السورة كاملة</div> : null}
                    {surahList.map(row)}
                    {!list.length ? <div className="text-muted" style={{ padding: 12 }}>لا نتائج</div> : null}
                </div>
            </div>
        </div>
    );
}

/* Rukn 1.1.17: note editor modal — write a note on one ayah (opened
 * from the selection toolbar); saving an empty note clears it. */
/* Rukn 1.1.18: right-click / long-press menu on an ayah in the mushaf.
 * The mushaf is flowing TEXT (not images), so the ayah under the cursor
 * is known exactly — the menu offers the same actions as the bottom
 * toolbar plus "listen with a specific reciter" (one ayah only). */
function AyahContextMenu({ menu, onClose, onPlay, onNote, onSave, onHighlight, onCopy, onShare, onTafsir, onPlayWithReciter, onRepeat }) {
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
            {/* Rukn 1.1.19: repetition from this ayah (the wizard opens
             * with it as the start ayah). */}
            <button type="button" className="ayah-context-item" onClick={() => { onClose(); if (onRepeat) onRepeat(); }}><Repeat size={16} /> تكرار من هذه الآية</button>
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
    const [showReciterSheet, setShowReciterSheet] = useState(false);
    const [chromeHidden, setChromeHidden] = useState(false);
    /* Rukn 1.1.27: mark the selected ayah(s) on the QCF page by a CSS class only (background; the glyphs are untouched). */
    useEffect(() => {
        document.querySelectorAll('.qw.qw-sel').forEach((el) => el.classList.remove('qw-sel'));
        if (!selection) return;
        document.querySelectorAll('.qw[data-ayah]').forEach((el) => {
            const a = Number(el.getAttribute('data-ayah')), sn = Number(el.getAttribute('data-surah'));
            if (sn === Number(selection.surah) && a >= selection.from && a <= selection.to) el.classList.add('qw-sel');
        });
    });
    /* Rukn 1.1.27: reading chrome (top bar + pill) slides away while
     * reading down and returns on scroll up. Only the chrome moves. */
    useEffect(() => {
        const last = new WeakMap();
        const onScroll = (e) => {
            const t = e.target === document ? document.scrollingElement : e.target;
            if (!t || typeof t.scrollTop !== 'number') return;
            const y = t.scrollTop, prev = last.get(t);
            last.set(t, y);
            if (prev == null) return;
            const d = y - prev;
            if (y < 60 || d < -8) setChromeHidden(false);
            else if (d > 14) setChromeHidden(true);
        };
        document.addEventListener('scroll', onScroll, true);
        return () => document.removeEventListener('scroll', onScroll, true);
    }, []);
    const [showSheet, setShowSheet] = useState(false);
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
    /* Rukn 1.1.19 (mushaf display): QCF data + Madinah spread state.
     * qcf-lines.json loads once (bridge.data — see DATASETS in
     * data.service.mjs); without it the reader falls back to the
     * classic text flip, unchanged. */
    const [qcfData, setQcfData] = useState(null);
    useEffect(() => {
        let alive = true;
        bridge.data('qcf-lines')
            .then((d) => { if (alive && d) { setQcfLines(d); setQcfData(d); } })
            .catch(() => { /* no QCF data — classic flip stays */ });
        return () => { alive = false; };
    }, []);
    /* Rukn 1.1.25: QCF V2 layout (resources/data/mushaf-qcf.json). Optional:
     * without it, or without a page's font, the Unicode reader above draws. */
    const [qcfLayout, setQcfLayoutState] = useState(null);
    useEffect(() => {
        let alive = true;
        bridge.data('mushaf-qcf')
            .then((d) => { if (alive && d && setQcfLayout(d)) setQcfLayoutState(d); })
            .catch(() => { /* layout unavailable — Unicode reader stays */ });
        return () => { alive = false; };
    }, []);
    const qcfOn = settings?.mushaf_qcf !== 'off';
    const headerStyle = ['madani', 'gold', 'minimal'].includes(settings?.mushaf_header) ? settings.mushaf_header : 'madani';
    useEffect(() => { document.documentElement.dataset.mhs = headerStyle; }, [headerStyle]);
    const verseCounts = useMemo(() => {
        const m = {};
        for (const s of quran) m[s.Number] = s.Number_Verses;
        return m;
    }, [quran]);
    const surahNameOf = (n) => (quran.find((s) => s.Number === n) || {}).Name || `سورة ${arabicNum(n)}`;
    /* Rukn 1.1.19: display mode — Madinah pages (default) or the old
     * text flip; page-turn animation — flip (default) or slide. */
    const mushafDisplay = settings?.mushaf_display === 'classic' ? 'classic' : 'madinah';
    const turnMode = resolveAnimationMode(settings?.mushaf_turn_animation);
    const [madinahPage, setMadinahPage] = useState(() => pageOfVerse(surahNo, 1));
    const [turnAnim, setTurnAnim] = useState(null); // { mode, direction, key }
    const turnKeyRef = useRef(0);
    /* Rukn 1.1.19 (opposite-page tafsir): the open state from
     * openTafsir(), the chosen source (null = the reader's tafsir),
     * and the lazily loaded tafsir maps (id → Map "surah:ayah" → text). */
    const [oppTafsir, setOppTafsir] = useState(null);
    const [oppSourceId, setOppSourceId] = useState(null);
    const [oppMaps, setOppMaps] = useState({});
    const [oppLoading, setOppLoading] = useState(false);
    const [pendingOppAyah, setPendingOppAyah] = useState(null);
    /* Rukn 1.1.19 (repetition wizard): the wizard + session live in
     * refs (plain objects, not React state); repeatUi mirrors what
     * the panel and the progress strip show. */
    const repeatWizardRef = useRef(null);
    const repeatSessionRef = useRef(null);
    const repeatTimerRef = useRef(null);
    const repeatWaitRef = useRef('none');
    const repeatLastDurationRef = useRef(0);
    const [repeatOpen, setRepeatOpen] = useState(false);
    const [repeatUi, setRepeatUi] = useState({ step: 1, start: null, end: null, perAyah: DEFAULT_PER_AYAH, wait: 'none', passageTimes: DEFAULT_PASSAGE_TIMES, running: false, progress: null, current: null, fallbackNote: null });
    /* Rukn 1.1.16: Esc closes one level at a time — opposite tafsir,
     * repetition (stop first), note editor, colour picker, ayah
     * selection, drawer — then leaves the surah. */
    useEscape(() => {
        if (oppTafsir) { setOppTafsir(null); return; }
        if (repeatUi.running) { stopRepeat(); return; }
        if (repeatOpen) { setRepeatOpen(false); return; }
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
    const { play, toggle, playing, track, error: audioError, duration, close: closeAudio, playbackRate, setPlaybackRate, sleepLeftMs, setSleepMinutes } = useAudio();
    const [reciters, setReciters] = useState([]);
    const [playingAyah, setPlayingAyah] = useState(null);
    useEffect(() => {
        let alive = true;
        bridge.data('mp3quran').then((r) => { if (alive) setReciters(Array.isArray(r) ? r : []); }).catch(() => {});
        return () => { alive = false; };
    }, []);
    const ayahReciterId = resolveAyahReciterId(settings?.mushaf_reciter, reciters);
    const ayahReciter = reciters.find((r) => Number(r.id) === ayahReciterId) || null;
    /* Rukn 1.1.19: the last played ayah's duration (ms) — the
     * repetition wait is a fraction of it (none / half / same /
     * one-and-half), so the wait is real, not a guess. */
    useEffect(() => {
        if (duration) repeatLastDurationRef.current = Math.round(duration * 1000);
    }, [duration]);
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
                 * continues into the neighbouring surah, like a mushaf.
                 * Rukn 1.1.19: Madinah display flips whole spreads. */
                e.preventDefault();
                if (madinahMode) goMadinah(flipStepForKey(e.key));
                else goSpread(flipStepForKey(e.key));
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
                else if (madinahMode) goMadinah(d);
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
    /* Rukn 1.1.19: the Madinah spread resets to the surah's first
     * page on surah change; an open opposite tafsir closes (its pair
     * belongs to the old surah) and a running repetition stops. */
    useEffect(() => {
        setMadinahPage(pageOfVerse(surahNo, 1));
        setOppTafsir(null);
        setPendingOppAyah(null);
        if (repeatTimerRef.current) { clearTimeout(repeatTimerRef.current); repeatTimerRef.current = null; }
        if (repeatSessionRef.current && !repeatSessionRef.current.isFinished()) repeatSessionRef.current.stop();
        repeatSessionRef.current = null;
        setRepeatUi((u) => (u.running ? { ...u, running: false, progress: null, current: null } : u));
    }, [surahNo]); // eslint-disable-line react-hooks/exhaustive-deps
    const goVerse = (delta) => {
        const nextIdx = verseIdx + delta;
        if (nextIdx < 0) {
            if (repeatActive()) { toast('التنقل متوقف أثناء التكرار — أوقف التكرار أولاً', 'err'); return; }
            if (prev) navigate('/quran/' + (surah.Number - 1) + '?page=last');
        } else if (nextIdx >= verses.length) {
            if (repeatActive()) { toast('التنقل متوقف أثناء التكرار — أوقف التكرار أولاً', 'err'); return; }
            if (next) navigate('/quran/' + (surah.Number + 1));
        } else {
            if (repeatActive() && ayahBlockedByRepeat(surahNo, Number(verses[nextIdx].id))) {
                toast('هذه الآية خارج نطاق التكرار الجاري — أوقف التكرار أولاً', 'err');
                return;
            }
            setVerseIdx(nextIdx);
        }
    };
    /* Rukn 1.1.19: Madinah display is the flip-mode default (Hafs,
     * QCF data loaded, not fill mode). Classic text flip stays as the
     * 'classic' display option. */
    const madinahMode = readingMode === 'flip' && !effectiveFillMode && riwaya === 'hafs' && mushafDisplay === 'madinah' && !!qcfData;
    /* Rukn 1.1.16: one page or two pages side by side (mushaf_pages
     * setting). Rukn 1.1.19: the default is TWO Madinah pages. */
    /* Rukn 1.1.25: a phone shows one page by default; two only when chosen. */
    const mushafPages = settings?.mushaf_pages === '1' ? '1' : settings?.mushaf_pages === '2' ? '2' : (typeof window !== 'undefined' && window.innerWidth < 820 ? '1' : '2');
    const perSpread = mushafPages === '2' ? 2 : 1;
    /* One page per screen (phone default) or the printed two-page spread. */
    const swipeRef = useRef(null);
    const madinahSpread = useMemo(() => (perSpread === 1 ? [madinahPage, null] : spreadForPage(madinahPage)), [madinahPage, perSpread]);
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

    /* Rukn 1.1.25: reading goals. A mushaf page counts as read once it
     * stays open for DWELL_MS in the page-flip reader. */
    const visiblePageKey = visiblePages.map((pg) => pg.page).join(',');
    useEffect(() => {
        if (readingMode !== 'flip' || !visiblePageKey) return undefined;
        const nums = visiblePageKey.split(',').map(Number);
        const timer = setTimeout(() => {
            let log = loadGoalsLog();
            for (const n of nums) log = recordGoalPage(log, n);
            saveGoalsLog(log);
            try { window.dispatchEvent(new Event('rukn-goals-changed')); } catch (_) { /* ignore */ }
        }, GOALS_DWELL_MS);
        return () => clearTimeout(timer);
    }, [visiblePageKey, readingMode]);

    /* Flip one spread (or into the neighbouring surah at the edge —
     * backwards into its last page, forwards into its first). */
    const goSpread = (delta) => {
        /* Rukn 1.1.19: turning the page while the opposite tafsir is
         * open just closes the tafsir — the pair stays as it was. */
        if (oppTafsir) { setOppTafsir(null); return; }
        const nextIdx = spreadIdx + delta;
        if (nextIdx < 0 || nextIdx >= spreadCount) {
            /* Rukn 1.1.19: no leaving the repetition range. */
            if (repeatActive()) { toast('تقليب الصفحات متوقف أثناء التكرار — أوقف التكرار أولاً', 'err'); return; }
            if (nextIdx < 0) {
                if (prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
            } else if (next) {
                navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
            }
            return;
        }
        if (repeatActive()) {
            const pg = pages[nextIdx * perSpread];
            if (pg && pg.chunk[0] && ayahBlockedByRepeat(surahNo, Number(pg.chunk[0].id))) {
                toast('هذه الصفحة خارج نطاق التكرار الجاري — أوقف التكرار أولاً', 'err');
                return;
            }
        }
        setFlipPage(nextIdx);
    };

    /* Rukn 1.1.19: turn one whole Madinah spread (RTL pairs from
     * spreadForPage — [2,3], [4,5] …; 1 and 604 stand alone). At a
     * spread edge the flip continues into the neighbouring surah,
     * like a mushaf; a spread whose first verse belongs to another
     * surah navigates there with ?page=. Transform-only animation
     * (flip / slide) — the text is never erased or faded. */
    const goMadinah = (delta) => {
        if (oppTafsir) { setOppTafsir(null); return; }
        const target = perSpread === 1
            ? (delta > 0 ? (madinahPage < 604 ? madinahPage + 1 : null) : (madinahPage > 1 ? madinahPage - 1 : null))
            : (delta > 0 ? nextSpreadPage(madinahPage) : prevSpreadPage(madinahPage));
        if (target == null) {
            if (repeatActive()) { toast('تقليب الصفحات متوقف أثناء التكرار — أوقف التكرار أولاً', 'err'); return; }
            if (delta > 0 && next) navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
            else if (delta < 0 && prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
            return;
        }
        const range = qcfPageRange(target, qcfData);
        if (range && ayahBlockedByRepeat(range.first.s, range.first.a)) {
            toast('هذه الصفحة خارج نطاق التكرار الجاري — أوقف التكرار أولاً', 'err');
            return;
        }
        if (range && range.first.s !== surah.Number) {
            navigate('/quran/' + range.first.s + (wirdMode ? `?wird=1&page=${target}` : `?page=${target}`));
            return;
        }
        setTurnAnim({ mode: turnMode, direction: delta > 0 ? 'next' : 'prev', key: ++turnKeyRef.current });
        setMadinahPage(target);
    };

    /* Rukn 1.1.19: when a prev/next ayah in the opposite tafsir lands
     * on another spread, move there and reopen the tafsir for it. */
    useEffect(() => {
        if (!pendingOppAyah) return;
        const ref = pendingOppAyah;
        setPendingOppAyah(null);
        try {
            const st = openTafsir({ spread: spreadForPage(madinahPage), ayahSurah: ref.surah, ayahNo: ref.ayah, tafsirId: oppTafsirId });
            setOppTafsir(st);
            loadOppTafsirText(ref.surah, ref.ayah, st.tafsirId);
        } catch (_) { /* ayah not on this spread — leave tafsir closed */ }
    }, [pendingOppAyah, madinahPage]); // eslint-disable-line react-hooks/exhaustive-deps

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
        if (oppTafsir) { setOppTafsir(null); return; }
        const nextIdx = fillIdx + delta;
        if (nextIdx < 0 || nextIdx >= fillPages.length) {
            if (repeatActive()) { toast('تقليب الصفحات متوقف أثناء التكرار — أوقف التكرار أولاً', 'err'); return; }
            if (nextIdx < 0) {
                if (prev) navigate('/quran/' + (surah.Number - 1) + (wirdMode ? '?wird=1&page=last' : '?page=last'));
            } else if (next) {
                navigate('/quran/' + (surah.Number + 1) + (wirdMode ? '?wird=1' : ''));
            }
            return;
        }
        if (repeatActive()) {
            const first = fillPages[nextIdx] && fillPages[nextIdx].ayahs[0];
            if (first && ayahBlockedByRepeat(surahNo, Number(first.ayah))) {
                toast('هذه الصفحة خارج نطاق التكرار الجاري — أوقف التكرار أولاً', 'err');
                return;
            }
        }
        setFillPage(nextIdx);
        setFillAnchorAyah(fillPages[nextIdx].ayahs[0].ayah);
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
                play({ src: r.url, title: ayahReciter.name, sub: `سورة ${surahNameOf(sNo)} كاملة`, local: r.source === 'local', key: `rec-${ayahReciter.id}-${sNo}` });
                toast('هذا القارئ يقرأ السورة كاملة من بدايتها — للقراءة من آية محددة اختر قارئاً بعلامة ♪', 'info');
            }).catch(() => toast('تعذر تشغيل الصوت', 'err'));
            return;
        }
        setPlayingAyah({ surah: Number(sNo), ayah: Number(aNo) });
        play({
            src: url, title: ayahReciter.name,
            sub: `سورة ${surahNameOf(sNo)} — من الآية ${arabicNum(aNo)}`,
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
    const selectAyah = (sNo, aNo, longPress) => { setSelection({ surah: Number(sNo), anchor: Number(aNo), from: Number(aNo), to: Number(aNo), longPress: !!longPress }); };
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
        pressTimer.current = setTimeout(() => { pressFired.current = true; selectAyah(sNo, aNo, true); }, 500);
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
        /* Rukn 1.1.19: while the repetition wizard is open (steps 1-2),
         * a tap picks the start/end ayah instead of playing. */
        if (repeatOpen && !repeatUi.running && pickRepeatAyah(sNo, aNo)) return;
        /* Rukn 1.1.19: while repetition is running, the player belongs
         * to the session — taps are blocked until it stops. */
        if (repeatActive()) { toast('التكرار جارٍ — اضغط «إيقاف التكرار» أولاً', 'info'); return; }
        /* Rukn 1.1.27: a tap selects the ayah and opens the action bar
         * (play is one of its buttons). After a long-press, taps still
         * extend the range; otherwise a tap moves the selection, and a
         * tap on the selected ayah clears it. */
        if (selection && selection.longPress) { extendSelection(sNo, aNo); return; }
        if (selection && Number(selection.surah) === Number(sNo) && selection.from === Number(aNo) && selection.to === Number(aNo)) { clearSelection(); return; }
        selectAyah(sNo, aNo);
    };

    /* ---------------- Rukn 1.1.19: opposite-page tafsir ---------------- */

    /* The effective tafsir source for the opposite page: the one the
     * user picked there, else the reader's current tafsir. */
    const oppTafsirId = oppSourceId || tafsirId;
    const oppTextMap = oppMaps[oppTafsirId] || (oppTafsirId === tafsirId ? tafseer : null);
    /* Rukn 1.1.27: declared before its first use (ayahTextFor ran before it in a render with the opposite tafsir open). */
    const hafsVerses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const ayahTextFor = (sNo, aNo) => {
        if (sNo === surah.Number) {
            const v = hafsVerses[aNo - 1];
            return v ? v.ar : '';
        }
        const sq = quran.find((x) => x.Number === sNo);
        if (!sq) return '';
        const vs = versesOf(sq);
        const v = vs[aNo - 1];
        return v ? v.ar : '';
    };

    /* Load one tafsir dataset for the opposite page (lazy — the five
     * big ones are ~82 MB together, so only the chosen source loads). */
    const loadOppTafsirText = (sNo, aNo, sourceId) => {
        const opt = tafsirOption(sourceId);
        if (oppMaps[opt.id] || (opt.id === tafsirId && tafseer)) return;
        setOppLoading(true);
        bridge.data(opt.dataset)
            .then((d) => { setOppMaps((m) => ({ ...m, [opt.id]: indexTafsir(d) })); setOppLoading(false); })
            .catch(() => setOppLoading(false));
    };

    /* Open the tafsir for one ayah on the two-page spread: the ayah's
     * page stays fully visible (highlighted) and the OPPOSITE page is
     * temporarily replaced. In 1-page mode the pair is the ayah's page
     * + its neighbour. The page state never moves, so closing restores
     * the exact same pair. Otherwise (scroll / fill / verse / classic)
     * the existing fixed panel opens, unchanged. */
    const openOppTafsir = (sNo, aNo) => {
        if (!madinahMode) { setShowTafsir(true); setSelection(null); return; }
        const [right, left] = madinahSpread;
        const spread = left ? [right, left] : (right === 1 ? [1, 2] : [right - 1, right]);
        try {
            const st = openTafsir({ spread, ayahSurah: sNo, ayahNo: aNo, tafsirId: oppTafsirId });
            setOppTafsir(st);
            setSelection(null);
            loadOppTafsirText(st.ayah.surah, st.ayah.ayah, st.tafsirId);
        } catch (_) {
            toast('تعذّر فتح التفسير لهذه الآية', 'err');
        }
    };

    /* Prev/next ayah inside the opposite tafsir (across surah edges
     * it stays inside the current surah — the view belongs to it). */
    const oppNav = (dir) => {
        if (!oppTafsir) return;
        const ref = dir > 0
            ? nextAyahRef(oppTafsir.ayah.surah, oppTafsir.ayah.ayah, verseCounts)
            : prevAyahRef(oppTafsir.ayah.surah, oppTafsir.ayah.ayah, verseCounts);
        if (!ref) return;
        if (ref.surah !== surah.Number) { toast('هذه نهاية السورة — التنقل بين الآيات يبقى داخل السورة الحالية', 'info'); return; }
        const page = pageOfVerse(ref.surah, ref.ayah);
        const curSpread = [oppTafsir.spread.right, oppTafsir.spread.left];
        if (page === curSpread[0] || page === curSpread[1]) {
            try {
                const st = openTafsir({ spread: curSpread, ayahSurah: ref.surah, ayahNo: ref.ayah, tafsirId: oppTafsirId });
                setOppTafsir(st);
                loadOppTafsirText(ref.surah, ref.ayah, st.tafsirId);
            } catch (_) { /* ignore */ }
        } else {
            setMadinahPage(page);
            setPendingOppAyah(ref);
        }
    };

    /* The opposite page's content (title, ayah, tafsir, prev/next). */
    const oppContent = oppTafsir ? tafsirPageContent({
        surah: oppTafsir.ayah.surah,
        ayah: oppTafsir.ayah.ayah,
        ayahText: ayahTextFor(oppTafsir.ayah.surah, oppTafsir.ayah.ayah),
        tafsirText: oppTextMap ? oppTextMap.get(`${oppTafsir.ayah.surah}:${oppTafsir.ayah.ayah}`) : undefined,
        tafsirId: oppTafsirId,
        allTafsirOptions: TAFSIR_OPTIONS,
        surahName: surahNameOf(oppTafsir.ayah.surah),
        verseCounts,
    }) : null;

    /* ---------------- Rukn 1.1.19: repetition wizard ---------------- */

    const repeatActive = () => {
        const s = repeatSessionRef.current;
        return !!s && !s.isFinished();
    };
    const ayahBlockedByRepeat = (sNo, aNo) => {
        if (!repeatActive()) return false;
        return !isAyahInRange(sNo, aNo, repeatSessionRef.current.start, repeatSessionRef.current.end);
    };

    const openRepeat = (startRef) => {
        if (repeatActive()) { toast('التكرار جارٍ — أوقفه أولاً', 'info'); return; }
        const w = createRepeatWizard({ verseCounts, reciterId: ayahReciterId });
        repeatWizardRef.current = w;
        const ui = { step: 1, start: null, end: null, perAyah: DEFAULT_PER_AYAH, wait: 'none', passageTimes: DEFAULT_PASSAGE_TIMES, running: false, progress: null, current: null, fallbackNote: null };
        if (startRef) {
            try {
                w.setStart(startRef);
                ui.step = 2;
                ui.start = { ...startRef };
            } catch (e) { toast(e.message || 'آية بداية غير صالحة', 'err'); }
        }
        setRepeatUi(ui);
        setRepeatOpen(true);
    };

    /* A tap on an ayah while the wizard is on step 1/2 picks it.
     * Returns true when the tap was consumed. */
    const pickRepeatAyah = (sNo, aNo) => {
        const w = repeatWizardRef.current;
        if (!w || repeatUi.running) return false;
        try {
            if (repeatUi.step === 1) {
                w.setStart({ surah: sNo, ayah: aNo });
                setRepeatUi((u) => ({ ...u, step: 2, start: { surah: sNo, ayah: aNo } }));
                toast('تم اختيار آية البداية — اضغط آية النهاية');
                return true;
            }
            if (repeatUi.step === 2) {
                w.setEnd({ surah: sNo, ayah: aNo });
                setRepeatUi((u) => ({ ...u, step: 3, end: { surah: sNo, ayah: aNo } }));
                toast('تم اختيار آية النهاية');
                return true;
            }
        } catch (e) {
            toast(e.message || 'اختيار غير صالح', 'err');
            return true;
        }
        return false;
    };

    const pickRepeatStart = (ref) => {
        const w = repeatWizardRef.current;
        if (!w) return;
        if (!ref) {
            /* Back to step 1: a fresh wizard, so a new start cannot
             * collide with the old end. */
            w.reset();
            setRepeatUi((u) => ({ ...u, step: 1, start: null, end: null }));
            return;
        }
        try {
            w.setStart(ref);
            setRepeatUi((u) => ({ ...u, step: 2, start: { ...ref } }));
        } catch (e) { toast(e.message || 'آية بداية غير صالحة', 'err'); }
    };
    const pickRepeatEnd = (ref) => {
        const w = repeatWizardRef.current;
        if (!w || !ref) return;
        try {
            w.setEnd(ref);
            setRepeatUi((u) => ({ ...u, step: 3, end: { ...ref } }));
        } catch (e) { toast(e.message || 'آية نهاية غير صالحة', 'err'); }
    };
    const setRepeatOptions = ({ perAyah, wait, passageTimes }) => {
        const w = repeatWizardRef.current;
        if (!w) return;
        try {
            w.setOptions({ perAyah, wait, passageTimes });
            setRepeatUi((u) => ({
                ...u,
                step: 4,
                perAyah: w.perAyah,
                wait: w.wait,
                passageTimes: w.passageTimes,
            }));
        } catch (e) { toast(e.message || 'خيارات غير صالحة', 'err'); }
    };

    /* Play one step of the session, then the next after the wait
     * (a fraction of the just-played ayah's real duration). */
    const playRepeatStep = (session) => {
        const cur = session.current();
        if (!cur) { finishRepeat(session); return; }
        setRepeatUi((u) => ({ ...u, current: cur, progress: session.progress() }));
        setPlayingAyah({ surah: cur.surah, ayah: cur.ayah });
        play({
            src: cur.audioUrl,
            title: ayahReciter ? ayahReciter.name : 'التلاوة',
            sub: `تكرار — ${surahNameOf(cur.surah)} · الآية ${arabicNum(cur.ayah)} (التكرار ${arabicNum(cur.rep)} من ${arabicNum(cur.of)} · المرة ${arabicNum(cur.passage)} من ${arabicNum(cur.ofPassages)})`,
            local: false,
            key: `repeat-${cur.surah}-${cur.ayah}-${cur.rep}-${cur.passage}`,
            onEnded: () => {
                const waitMs = Math.round((WAIT_FRACTIONS[repeatWaitRef.current] || 0) * repeatLastDurationRef.current);
                repeatTimerRef.current = setTimeout(() => {
                    const nxt = session.next();
                    if (!nxt) finishRepeat(session);
                    else playRepeatStep(session);
                }, waitMs);
            },
        });
    };

    const startRepeat = (passageTimes) => {
        const w = repeatWizardRef.current;
        if (!w) return;
        if (passageTimes != null) {
            try { w.setOptions({ passageTimes }); } catch (e) { toast(e.message || 'عدد مرات غير صالح', 'err'); return; }
        }
        /* No per-ayah audio for this reciter: the whole surah plays
         * instead (the existing fallback), and the UI says so. */
        if (!hasPerAyahAudio(ayahReciterId)) {
            setRepeatUi((u) => ({
                ...u,
                fallbackNote: `القارئ ${ayahReciter ? ayahReciter.name : 'الحالي'} لا يوفّر صوتاً لكل آية على حدة — سيُشغَّل صوت السورة كاملة من البداية بدلاً من التكرار آية بآية.`,
            }));
            playAyah(w.start.surah, w.start.ayah);
            return;
        }
        let built;
        try { built = w.build(); }
        catch (e) { toast(e.message || 'تعذّر بدء التكرار', 'err'); return; }
        repeatWaitRef.current = w.wait;
        repeatSessionRef.current = built.session;
        setRepeatUi((u) => ({ ...u, running: true, progress: built.session.progress(), current: built.session.current(), passageTimes: w.passageTimes }));
        playRepeatStep(built.session);
    };

    const finishRepeat = (session) => {
        const p = session.progress();
        setRepeatUi((u) => ({ ...u, running: false, progress: p, current: null }));
        setPlayingAyah(null);
        if (p.finished && !p.stopped) toast('تم التكرار كاملاً — أحسنت');
        else if (p.stopped) toast('تم إيقاف التكرار');
    };

    const stopRepeat = () => {
        if (repeatTimerRef.current) { clearTimeout(repeatTimerRef.current); repeatTimerRef.current = null; }
        const s = repeatSessionRef.current;
        if (s && !s.isFinished()) { s.stop(); finishRepeat(s); }
        if (track && (track.key || '').startsWith('repeat-')) closeAudio();
        repeatSessionRef.current = null;
    };

    /* Stop a running session when the page unmounts. */
    useEffect(() => () => {
        if (repeatTimerRef.current) clearTimeout(repeatTimerRef.current);
    }, []);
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
     * Madinah page of the current ayah — never a fixed page number.
     * Rukn 1.1.19: Madinah mode — the fraction is the position of the
     * spread's right page inside the surah's Madinah pages. */
    const readFraction = madinahMode
        ? (() => {
            const first = pageOfVerse(surahNo, 1);
            const last = verses.length ? pageOfVerse(surahNo, verses[verses.length - 1].id) : first;
            return last > first ? (madinahSpread[0] - first) / (last - first) : 0;
        })()
        : effectiveFillMode
            ? fillReadFraction(verses.length, fillAyahIndexForPage(fillPages, fillIdx))
            : readingMode === 'flip'
                ? (flipCount > 1 ? flipIdx / (flipCount - 1) : 0)
                : scrollFraction;
    /* Rukn 1.1.17: first visible ayah — flip: first ayah of the
     * visible page; fill: first ayah of the dynamic page; scroll: the
     * ayah at the scroll position. Drives the hizb pill, the page
     * bookmark button and the last-page auto-save.
     * Rukn 1.1.19: Madinah mode — the first verse of the spread that
     * belongs to this surah (the right page may belong to the
     * previous surah when the surah starts on an odd page). */
    const mushafColor = LEGACY_MUSHAF_COLOR[settings?.mushaf_color] || settings?.mushaf_color || 'dark';
    const madinahFirstAyah = madinahMode ? (() => {
        for (const p of madinahSpread) {
            if (!p) continue;
            const r = qcfPageRange(p, qcfData);
            if (r && r.first.s === surah.Number) return Number(r.first.a);
        }
        return 1;
    })() : null;
    const firstVisibleAyah = madinahMode
        ? madinahFirstAyah
        : effectiveFillMode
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
            } else if (madinahMode) {
                /* Rukn 1.1.19: jump to the ayah's real Madinah page. */
                setMadinahPage(pageOfVerse(surahNo, qa));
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
        if (route.query.page === 'last' && madinahMode && verses.length) {
            /* Rukn 1.1.19: last Madinah page of this surah. */
            setMadinahPage(pageOfVerse(surahNo, verses[verses.length - 1].id));
            jumpSigRef.current = sig;
        } else if (Number.isFinite(qp) && qp > 0 && readingMode === 'flip' && !effectiveFillMode) {
            if (madinahMode) {
                setMadinahPage(Math.min(604, Math.max(1, qp)));
            } else if (pages.length) {
                const idx = pages.findIndex((p) => p.page === qp);
                if (idx >= 0) setFlipPage(Math.floor(idx / perSpread));
            }
            jumpSigRef.current = sig;
        }
    }, [route.query.page, route.query.ayah, pages, verses, effectiveFillMode, readingMode, madinahMode]); // eslint-disable-line react-hooks/exhaustive-deps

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

    /* Rukn 1.1.19: the spread actually shown — when the opposite
     * tafsir is open, its pair (the ayah's page + the replaced page);
     * the division verse is the tafsir ayah then, else the first verse
     * of the spread's right page. */
    const narrowTafsir = viewport.w < 820;
    const displaySpread = oppTafsir && !narrowTafsir ? [oppTafsir.spread.right, oppTafsir.spread.left] : madinahSpread;
    const dRight = displaySpread[0];
    const dLeft = displaySpread[1];
    const spreadFirstRange = qcfData ? qcfPageRange(dRight, qcfData) : null;
    const divVerse = oppTafsir
        ? { s: oppTafsir.ayah.surah, a: oppTafsir.ayah.ayah }
        : (spreadFirstRange ? spreadFirstRange.first : null);
    const oppTafsirView = oppTafsir && oppContent ? (
        <OppositeTafsirPage
            content={oppContent}
            ayahNo={oppTafsir.ayah.ayah}
            tafsirId={oppTafsirId}
            onSourceChange={(id) => { setOppSourceId(id); loadOppTafsirText(oppTafsir.ayah.surah, oppTafsir.ayah.ayah, id); }}
            onPrev={() => oppNav(-1)}
            onNext={() => oppNav(1)}
            hasPrev={!!oppContent.prevAyah}
            hasNext={!!oppContent.nextAyah}
            onClose={() => setOppTafsir(null)}
            loading={oppLoading}
        />
    ) : null;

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
                    {/* Rukn 1.1.19: repetition wizard (Ayat-style). */}
                    <button className={`btn btn-ghost btn-sm ${repeatOpen ? 'text-gold' : ''}`} onClick={() => (repeatOpen ? setRepeatOpen(false) : openRepeat())} title="تكرار الآيات — اختر مقطعاً وكرره">
                        <Repeat size={14} /> التكرار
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
            <>
            {/* Rukn 1.1.25: compact top bar; controls live in the bottom bar and the settings sheet. */}
            <div className={`mq-top${chromeHidden ? ' mq-hide' : ''}`} role="toolbar" aria-label="شريط المصحف">
                <button className="btn btn-icon btn-ghost" onClick={() => navigate('/quran')} title="السور" aria-label="السور"><ChevronRight size={18} /></button>
                <button className={`btn btn-icon btn-ghost ${showDrawer ? 'text-gold' : ''}`} onClick={() => setShowDrawer((v) => !v)} title="فهرس السور والأجزاء" aria-label="الفهرس"><List size={18} /></button>
                <div className="mq-title"><b>{surah ? `سورة ${surah.Name}` : ''}</b><span>صفحة {fmt(firstVisiblePage)} · الجزء {fmt(juzOfAyah(surahNo, firstVisibleAyah))}</span></div>
                <button className={`btn btn-icon btn-ghost ${pageBookmarked ? 'text-gold' : ''}`} onClick={toggleCurrentPageBookmark} title="حفظ هذه الصفحة" aria-label="حفظ الصفحة"><Bookmark size={17} /></button>
                <button className="btn btn-icon btn-ghost" onClick={toggleFullscreen} title="ملء الشاشة" aria-label="ملء الشاشة"><Maximize size={17} /></button>
                <button className={`btn btn-icon btn-ghost ${showSheet ? 'text-gold' : ''}`} onClick={() => setShowSheet((v) => !v)} title="إعدادات القراءة" aria-label="إعدادات القراءة"><SlidersHorizontal size={17} /></button>
            </div>
            </>
            )}

            {showColorPicker ? (
                <MushafColorPicker current={mushafColor} onPick={pickColor} onClose={() => setShowColorPicker(false)} />
            ) : null}

            {/* Reading settings: flip or scroll, one page or two pages —
             * one real mushaf page fills the screen (Rukn 1.1.16). */}
            {showSheet && !isFullscreen ? (
                <div className="mq-sheet-wrap" onClick={() => setShowSheet(false)}>
                    <div className="mq-sheet" role="dialog" aria-label="إعدادات القراءة" onClick={(ev) => ev.stopPropagation()}>
                        <div className="mq-sheet-head"><b>إعدادات القراءة</b><span className="text-muted">{surah ? `سورة ${surah.Name}` : ''} · صفحة {fmt(firstVisiblePage)}</span><button className="btn btn-icon btn-ghost" onClick={() => setShowSheet(false)} aria-label="إغلاق"><X size={16} /></button></div>
                        <div className="mq-sheet-body">
<div className="mq-sec"><div className="mq-sec-t">طريقة القراءة</div><div className="mq-sec-b">
                            <div className="seg" role="group" aria-label="وضع القراءة"><button className={readingMode === 'flip' ? 'on' : ''} onClick={() => { setSetting('reading_mode', 'flip'); setSetting('mushaf_display', 'madinah'); }} title="صفحات المصحف كما في الطبعة، بلا تغيير">أصيل</button><button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')} title="النص يتكيف مع حجم الخط">مرن</button></div>
<div className="mq-wrapseg">
                <span className="seg" role="group" aria-label="طريقة القراءة">
                    <button className={readingMode === 'scroll' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'scroll')}><Rows3 size={13} /> تمرير للأسفل</button>
                    <button className={readingMode === 'flip' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={13} /> تقليب بالأسهم الجانبية</button>
                        <button className={readingMode === 'verse' ? 'on' : ''} onClick={() => setSetting('reading_mode', 'verse')}><BookOpenText size={13} /> آية ورا آية</button>
                </span>
                <span className="seg" role="group" aria-label="عدد صفحات المصحف في الشاشة">
                    <button className={mushafPages === '1' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '1')}>صفحة واحدة</button>
                    <button className={mushafPages === '2' ? 'on' : ''} onClick={() => setSetting('mushaf_pages', '2')}>صفحتان</button>
                </span>
                {/* Rukn 1.1.19: Madinah display (default in flip mode) or
                 * the old text flip; page-turn animation — flip or
                 * slide, transform-only (the text never fades). */}
                {readingMode === 'flip' ? (
                    <>
                        <span className="seg" role="group" aria-label="عرض المصحف">
                            <button className={mushafDisplay === 'madinah' ? 'on' : ''} onClick={() => setSetting('mushaf_display', 'madinah')} title="صفحات مصحف المدينة — السطور كما في المصحف المطبوع، والتفسير في الصفحة المقابلة">صفحات المصحف</button>
                            <button className={mushafDisplay === 'classic' ? 'on' : ''} onClick={() => setSetting('mushaf_display', 'classic')} title="العرض النصي القديم">نصي</button>
                        </span>
                        <span className="seg" role="group" aria-label="حركة تقليب الصفحة">
                            <button className={turnMode === 'flip' ? 'on' : ''} onClick={() => setSetting('mushaf_turn_animation', 'flip')}>قلب الصفحة</button>
                            <button className={turnMode === 'slide' ? 'on' : ''} onClick={() => setSetting('mushaf_turn_animation', 'slide')}>انزلاق</button>
                        </span>
                    </>
                ) : null}
                <span className="seg" role="group" aria-label="إكمال الصفحة">
                    <button className={!effectiveFillMode ? 'on' : ''} onClick={disableFill}>صفحات المصحف (٦٠٤)</button>
                    <button className={effectiveFillMode ? 'on' : ''} onClick={enableFill}>إكمال الصفحة</button>
                </span>
</div>
</div></div>
<div className="mq-sec"><div className="mq-sec-t">الخط والعرض</div><div className="mq-sec-b">
<div className="mq-inl">
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    <select className="tafsir-select" value={riwaya} onChange={(e) => setSetting('mushaf_riwaya', e.target.value)} title="رواية القراءة" aria-label="رواية القراءة">
                        <option value="hafs">حفص عن عاصم</option>
                        <option value="warsh">ورش عن نافع</option>
                    </select>
</div>
                            <label className="mq-row"><span>خط مصحف المدينة (QCF)</span><input type="checkbox" checked={qcfOn} onChange={(ev) => setSetting('mushaf_qcf', ev.target.checked ? 'on' : 'off')} /></label>
                            <div className="mq-hdrs" role="group" aria-label="شكل عنوان السورة">
                                {[['madani', 'تقليدي مدني'], ['gold', 'زخرفة ذهبية'], ['minimal', 'خط بسيط']].map(([id, nm]) => (
                                    <button key={id} className={`mq-hdr ${headerStyle === id ? 'on' : ''}`} data-mhs={id} onClick={() => setSetting('mushaf_header', id)}>
                                        <span className="mq-hdr-prev" data-mushaf={mushafColor}><span className="qcf-surah" data-pv={id}><span className="qs-frame" /><span className="qs-plate"><span className="qs-name" style={{ fontFamily: "'QcfSuraNames'" }}>{'\uE036\uE000'}</span></span></span></span>
                                        <small>{nm}</small>
                                    </button>
                                ))}
                            </div>
                            <QcfPackRow />
<div className="mq-inl">
                {/* Rukn 1.1.17 (tadabbur): word-by-word + tajweed modes. */}
                <span className="seg" role="group" aria-label="وضع التدبّر">
                    <button className={tadabburMode === 'off' ? 'on' : ''} onClick={() => setSetting('mushaf_tadabbur_mode', 'off')}>قراءة عادية</button>
                    <button className={tadabburMode === 'words' ? 'on' : ''} onClick={() => setSetting('mushaf_tadabbur_mode', 'words')} title="اضغط أي كلمة لترى معناها وجذرها وإعرابها"><Sparkles size={13} /> كلمة بكلمة</button>
                    <button className={tadabburMode === 'tajweed' ? 'on' : ''} onClick={() => setSetting('mushaf_tadabbur_mode', 'tajweed')} title="ألوان أحكام التجويد"><Palette size={13} /> ألوان التجويد</button>
                </span>
                {riwaya === 'warsh' ? (
                    <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>وضعا «كلمة بكلمة» و«ألوان التجويد» مبنيان على رواية حفص — عُد إلى حفص لاستخدامهما.</span>
                ) : null}
</div>
</div></div>
<div className="mq-sec"><div className="mq-sec-t">اللون</div><div className="mq-sec-b">
                            <div className="mq-themes" role="group" aria-label="ألوان المصحف">
                                {[['dark','داكن','#0E1A14','#E8D9A8'],['sepia','سيبيا','#F4ECD8','#3B2F1E'],['white','أبيض','#FFFFFF','#1A1A1A'],['olive','زيتوني','#E8EAD7','#2F3A1E']].map(([id, nm, bg, fg]) => (
                                    <button key={id} className={`mq-theme ${mushafColor === id ? 'on' : ''}`} style={{ background: bg, color: fg }} onClick={() => pickColor(id)}><span className="mq-theme-q">بِسْمِ</span><small>{nm}</small></button>
                                ))}
                            </div>
</div></div>
<div className="mq-sec"><div className="mq-sec-t">الشرح والصوت</div><div className="mq-sec-b">
<div className="mq-inl">
                    <select className="tafsir-select" value={trLang} onChange={(e) => setSetting('mushaf_translation', e.target.value)} title="ترجمة الآيات — اختيارية؛ العربية هي الأساس" aria-label="ترجمة الآيات">
                        <option value="none">بدون ترجمة</option>
                        <option value="en">الترجمة الإنجليزية</option>
                        <option value="ur">الترجمة الأردية</option>
                    </select>
                    <select className="tafsir-select" value={tafsirId} onChange={(e) => setSetting('mushaf_tafsir', e.target.value)} title="اختر التفسير" aria-label="اختر التفسير">
                        {availableTafsirOptions().map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                    </select>
                    <button className={`btn btn-ghost btn-sm ${showTafsir ? 'text-gold' : ''}`} onClick={() => setShowTafsir((v) => !v)} title="تفسير آيات الصفحة الحالية">
                        <BookOpenText size={14} /> التفسير
                    </button>
                    <button className={`btn btn-ghost btn-sm ${repeatOpen ? 'text-gold' : ''}`} onClick={() => (repeatOpen ? setRepeatOpen(false) : openRepeat())} title="تكرار الآيات — اختر مقطعاً وكرره">
                        <Repeat size={14} /> التكرار
                    </button>
</div>
<div className="mq-inl">
<button className="btn btn-ghost btn-sm" onClick={() => { setShowSheet(false); setShowReciterSheet(true); }} title="اختر القارئ"><Mic2 size={14} /> القارئ: {ayahReciter ? ayahReciter.name : '…'}</button>
</div>
</div></div>
<div className="mq-sec"><div className="mq-sec-t">أدوات</div><div className="mq-sec-b">
<div className="mq-inl">
                    <button className={`btn btn-ghost btn-sm ${showDrawer ? 'text-gold' : ''}`} onClick={() => setShowDrawer((v) => !v)} title="فهرس السور والأجزاء">
                        <List size={14} /> الفهرس
                    </button>
                    <button className={`btn btn-ghost btn-sm ${pageBookmarked ? 'text-gold' : ''}`} onClick={toggleCurrentPageBookmark} title="حفظ هذه الصفحة في المحفوظات">
                        <Bookmark size={14} /> {pageBookmarked ? 'محفوظة' : 'حفظ الصفحة'}
                    </button>
                <button className={`btn btn-ghost btn-sm ${showColorPicker ? 'text-gold' : ''}`} onClick={() => setShowColorPicker((v) => !v)} title="لون المصحف">
                    <Palette size={14} /> لون المصحف
                </button>
                    <button className={`btn btn-ghost btn-sm ${showSurahInfo ? 'text-gold' : ''}`} onClick={() => setShowSurahInfo((v) => !v)} title="معلومات عن السورة">
                        <Info size={14} /> عن السورة
                    </button>
                    <button className={`btn btn-ghost btn-sm ${copied ? 'text-gold' : ''}`} onClick={copySurah}>
                        {copied ? <Check size={14} /> : <Copy size={14} />} نسخ
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => { const a = firstVisibleAyahForCard(); if (a) setCardAyah(a); }} title="بطاقة آية — صورة جميلة للآية لمشاركتها">
                        <ImagePlus size={14} /> بطاقة آية
                    </button>
                    <button className="btn btn-gold btn-sm" onClick={toggleFullscreen} title="ملء الشاشة (F11 أو F — للخروج Esc)">
                        <Maximize size={14} /> ملء الشاشة
                    </button>
</div>
            {effectiveFillMode ? (
                    <span className="chip" style={{ fontSize: 12 }}>صفحات ديناميكية: {fmt(fillPages.length)} صفحة — تتكيف مع حجم الشاشة والخط</span>
                ) : (
                    <span className="chip" style={{ fontSize: 12 }}>{mushafPages === '2' ? 'صفحتان جنباً إلى جنب' : 'صفحة واحدة تملأ الشاشة'}</span>
                )}
</div></div>
                        </div>
                    </div>
                </div>
            ) : null}
            {!isFullscreen ? (
                <>
                <div className={`mq-pill${chromeHidden ? ' mq-hide' : ''}`} role="toolbar" aria-label="أدوات المصحف">
                    <button onClick={() => setShowSheet(true)} aria-label="إعدادات القراءة"><SlidersHorizontal size={18} /></button>
                    <span className="mq-pill-t">{hizbText}</span>
                    <button onClick={() => setShowReciterSheet(true)} aria-label="القارئ"><Mic2 size={18} /></button>
                    <i className="mq-prog" style={{ width: `${Math.round((firstVisiblePage / 604) * 100)}%` }} />
                </div>
                <div className="mq-spacer" aria-hidden="true" />
                </>
            ) : null}

            {oppTafsir && narrowTafsir && oppTafsirView ? (
                <div className="mq-sheet-wrap" onClick={() => setOppTafsir(null)}>
                    <div className="mq-sheet mq-sheet-tall mq-tafsir-sheet" onClick={(ev) => ev.stopPropagation()}>
                        <div className="mq-grab" />
                        <div className="mq-sheet-body">{oppTafsirView}</div>
                    </div>
                </div>
            ) : null}

            {showReciterSheet ? (
                <ReciterSheet reciters={reciters} currentId={ayahReciterId}
                    onPick={(id) => { setSetting('mushaf_reciter', id); setShowReciterSheet(false); if (playingAyah) playAyah(playingAyah.surah, playingAyah.ayah); }}
                    onClose={() => setShowReciterSheet(false)} />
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

            {/* Rukn 1.1.19: repetition progress (stays until the run ends
             * or stops, even if the wizard panel is closed). */}
            <RepeatProgressStrip ui={repeatUi} onStop={stopRepeat} />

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
                madinahMode ? (
                <>
                    {/* Rukn 1.1.19: Madinah display — two real pages side by
                     * side (right = earlier page), the stacked division
                     * label once above the spread, transform-only turns. */}
                    {divVerse ? (
                        <div className="mushaf-division-bar fade-in">
                            <DivisionLabel surah={divVerse.s} ayah={divVerse.a} />
                        </div>
                    ) : null}
                    <div className="reader-flip fade-in">
                        <button className="flip-arrow" disabled={madinahPage <= 1 && !prev} aria-label="الصفحتان السابقتان" onClick={() => goMadinah(-1)}>
                            <ChevronRight size={20} />
                        </button>
                        <div key={turnAnim ? turnAnim.key : 'spread'} onTouchStart={(e) => { const t = e.touches[0]; swipeRef.current = { x: t.clientX, y: t.clientY }; }} onTouchEnd={(e) => { const s0 = swipeRef.current; swipeRef.current = null; if (!s0) return; const t = e.changedTouches[0]; const dx = t.clientX - s0.x, dy = t.clientY - s0.y; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goMadinah(dx > 0 ? 1 : -1); }} className={`reader-pages${dLeft ? ' reader-pages-two' : ''} mushaf-spread${turnAnim ? ` mushaf-turn-${turnAnim.mode}-${turnAnim.direction}` : ''}`} style={turnAnim ? { '--mushaf-turn-ms': `${PAGE_TURN_MS}ms` } : undefined}>
                            {oppTafsir && !narrowTafsir && oppTafsir.tafsirPage === 'right' ? oppTafsirView : (
                                <MadinahPage page={dRight} qcfData={qcfData} qcfLayout={qcfLayout} qcfOn={qcfOn} fontSize={fontSize} surahNameOf={surahNameOf} playingAyah={playingAyah} isPlaying={playing} highlightAyah={oppTafsir ? oppTafsir.ayah : null} onAyahTap={handleAyahClick} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} mushafColor={mushafColor} />
                            )}
                            {dLeft ? (
                                oppTafsir && !narrowTafsir && oppTafsir.tafsirPage === 'left' ? oppTafsirView : (
                                    <MadinahPage page={dLeft} qcfData={qcfData} qcfLayout={qcfLayout} qcfOn={qcfOn} fontSize={fontSize} surahNameOf={surahNameOf} playingAyah={playingAyah} isPlaying={playing} highlightAyah={oppTafsir ? oppTafsir.ayah : null} onAyahTap={handleAyahClick} onAyahPressStart={onAyahPressStart} onAyahPressEnd={onAyahPressEnd} onAyahContext={onAyahContext} mushafColor={mushafColor} />
                                )
                            ) : null}
                        </div>
                        <button className="flip-arrow" disabled={madinahPage >= 604 && !next} aria-label="الصفحتان التاليتان" onClick={() => goMadinah(1)}>
                            <ChevronLeft size={20} />
                        </button>
                    </div>
                    <div className="text-muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                        {oppTafsir
                            ? `تفسير الآية ${arabicNum(oppTafsir.ayah.ayah)} من سورة ${surahNameOf(oppTafsir.ayah.surah)} — الصفحة المقابلة مؤقتاً`
                            : dLeft
                                ? `صفحتا ${fmt(dRight)} و ${fmt(dLeft)} من المصحف`
                                : `صفحة ${fmt(dRight)} من المصحف`}
                        {` — الصفحة ${fmt(dRight)} من ${fmt(604)}`}
                    </div>
                    {translationPosition === 'below' ? <TranslationLines list={verses} /> : null}
                </>
                ) : (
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
                )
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
            {tafsirPosition === 'below' ? (viewport.w < 820 && tafsirPanel ? (
                <div className="mq-sheet-wrap" onClick={() => setShowTafsir(false)}>
                    <div className="mq-sheet mq-sheet-tall mq-tafsir-sheet" onClick={(ev) => ev.stopPropagation()}>
                        <div className="mq-grab" />
                        <div className="mq-sheet-body">{tafsirPanel}</div>
                    </div>
                </div>
            ) : tafsirPanel) : null}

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
                    onTafsir={() => openOppTafsir(ctxMenu.surah, ctxMenu.ayah)}
                    onPlayWithReciter={(reciterId) => playAyahWithReciter(reciterId, ctxMenu.surah, ctxMenu.ayah)}
                    onRepeat={() => openRepeat({ surah: ctxMenu.surah, ayah: ctxMenu.ayah })}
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
                    onTafsir={() => { if (selection) openOppTafsir(selection.surah, selection.from); }}
                    onGoBookmarks={() => navigate('/quran/bookmarks')}
                    onRepeat={() => openRepeat({ surah: selection.surah, ayah: selection.from })}
                    isPlayingSel={!!(playing && playingAyah && Number(playingAyah.surah) === Number(selection.surah) && Number(playingAyah.ayah) >= selection.from && Number(playingAyah.ayah) <= selection.to)}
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
            {/* Rukn 1.1.19: the repetition wizard (bottom sheet — the
             * mushaf stays tappable for picking start/end ayahs). */}
            {repeatOpen ? (
                <RepeatWizardPanel
                    ui={repeatUi}
                    quran={quran}
                    verseCounts={verseCounts}
                    currentSurah={surah.Number}
                    onPickStart={pickRepeatStart}
                    onPickEnd={pickRepeatEnd}
                    onOptions={setRepeatOptions}
                    onStart={startRepeat}
                    onStop={stopRepeat}
                    onClose={() => { if (!repeatUi.running) setRepeatOpen(false); }}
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

