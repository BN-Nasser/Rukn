import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    BookOpenCheck, Search, ChevronRight, ChevronLeft, ZoomIn, ZoomOut, Copy, Check,
    BookOpenText, Languages, List, Rows3, BookOpen, Play, Bookmark, NotebookPen,
    Share2, X, Settings2, ArrowRight, Trash2, Save, Maximize, Minimize, TrendingUp, Palette,
    Headphones, ImageDown, Pause,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { navigate, useRoute } from '../lib/router';
import { useAudio } from '../lib/audio.jsx';
import EmptyState from '../components/EmptyState';
import {
    TOTAL_JUZ, juzPages, surahOfPage, SURAH_START_PAGES,
    loadState, saveState, todaysWird, completeWird, wirdReadingProgress,
} from '../lib/khatmah';
import {
    createMushaf, normalizeMushafColor, normalizeMushafHeader, clampPage,
    MUSHAF_BACKGROUNDS, loadMushafBackground, saveMushafBackground,
    normalizeMushafDesign, mushafDesign, mushafProgressPercent,
} from '../lib/mushaf-qcf';
import MushafDesignPicker from '../components/MushafDesignPicker';
import MushafColorPicker from '../components/MushafColorPicker';
import SurahPlaque from '../components/SurahBanner';
import '../styles/mushaf-background.css';
import '../styles/mushaf-designs.css';
import {
    spreadOf, singlePageFromSpread, bookSize, resolveMode, leafTurn, turnShade,
    dragCommits, createTurnMachine, keyAction, marginAction, pageWindow,
    stackEdges, normalizeViewMode, TURN_MS, mushafSpreadFit, basmalaFromTokens,
} from '../lib/mushaf-reader';
import { listNotes, getNote, setNote, deleteNote } from '../lib/ayah-notes';
import { loadReaderState, rememberPage } from '../lib/reader-state';
import { loadGoals, saveGoals, createDwellTracker } from '../lib/quran-goals';
import { enterFullscreen, exitFullscreen, consumeFullscreenRequest } from '../lib/fullscreen';
import {
    qcfFontFamily, qcfFontUrl, qcfRenderMode, groupWordsByLine, highlightSpans,
} from '../lib/qcf-reader';
import MushafAudioPanel from '../components/MushafAudioPanel';
import { drawAyahCard, makeCanvas, shareOrDownloadPng } from '../lib/share-card';
import { normalizeAccessibility, autoScrollPxPerSec } from '../lib/remaining-features';
import {
    ayahReciterById, ayahLocalKey, qualityOf, expandRange, surahRange,
    normalizeAudioSettings, rangeLabel, juzOfAyah, AYAH_COUNTS,
} from '../lib/mushaf-audio';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');
const AR_DIGITS = /^[٠-٩]+$/;

/* verses live in Array_Verses as one object { "0": {id,ar,en}, ... } */
function versesOf(surah) {
    const holder = Array.isArray(surah.Array_Verses) ? surah.Array_Verses[0] : surah.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

function ayahText(quran, s, a) {
    const surah = quran.find((x) => x.Number === s);
    if (!surah) return '';
    const v = versesOf(surah).find((x) => x.id === a);
    return v ? v.ar : '';
}
function surahName(quran, s) {
    const surah = quran.find((x) => x.Number === s);
    return surah ? surah.Name : `سورة ${fmt(s)}`;
}
const ayahRef = (quran, s, a) => `سورة ${surahName(quran, s)} — الآية ${fmt(a)}`;

/* Surah banner: the shared ornate SurahPlaque (components/SurahBanner.jsx),
 * also used by the colour-picker previews. */
/* «خلفية المصحف» scene: layered mosque skyline (far + near silhouettes,
 * domes, minarets, lit windows), crescent + stars, and a large mihrab
 * arch framing the book — same emerald/gold identity as the app UI.
 * Pure SVG/CSS, behind the stage only; the page itself is untouched. */
function MushafSceneArt() {
    const stars = [[90,70],[210,130],[330,60],[470,110],[620,55],[760,95],[905,60],[1040,120],
        [1180,70],[1310,135],[1440,65],[1540,120],[150,210],[1420,215],[560,170],[1080,180]];
    const windows = [[176,742],[196,742],[1404,742],[1424,742],[790,758],[810,758]];
    return (
        <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden focusable="false">
            {stars.map(([cx, cy], i) => (
                <circle key={i} className="sc-star" cx={cx} cy={cy} r={i % 3 === 0 ? 2.6 : 1.6} opacity={.55 + (i % 4) * .12} />
            ))}
            <path className="sc-crescent" d="M226 62 A38 38 0 1 0 226 138 A30 30 0 1 1 226 62 Z" />
            {/* mihrab arch framing the book */}
            <path className="sc-arch" strokeWidth="2.4"
                d="M96 900 V400 Q96 210 420 140 Q800 20 1180 140 Q1504 210 1504 400 V900" />
            <path className="sc-arch-thin" strokeWidth="1.4"
                d="M128 900 V406 Q128 238 438 170 Q800 58 1162 170 Q1472 238 1472 406 V900" />
            {/* far skyline */}
            <path className="sc-far" d="M0 900 V790 H120 V760 Q170 716 220 760 V790 H360 V748 Q430 700 500 748 V790 H640 V762 Q700 722 760 762 V790 H900 V748 Q970 700 1040 748 V790 H1180 V760 Q1230 716 1280 760 V790 H1420 V766 Q1480 726 1540 766 V790 H1600 V900 Z" />
            {/* near skyline: domes + minarets at the edges, low centre */}
            <path className="sc-near" d="M0 900 V812 H96 V780 Q150 724 204 780 V812 H300 V838 H1300 V812 H1396 V780 Q1450 724 1504 780 V812 H1600 V900 Z" />
            <path className="sc-near" d="M168 812 V548 h10 l4-36 4 36 h10 v264 Z M1404 812 V548 h10 l4-36 4 36 h10 v264 Z" />
            <rect className="sc-near" x="158" y="604" width="48" height="9" rx="4" />
            <rect className="sc-near" x="1394" y="604" width="48" height="9" rx="4" />
            <path className="sc-near" d="M742 838 Q800 786 858 838 Z" />
            {windows.map(([x, y], i) => (
                <rect key={i} className="sc-window" x={x} y={y} width="7" height="12" rx="3.5" />
            ))}
        </svg>
    );
}

function MushafBackgroundPicker({ bg, onPick, compact }) {
    return (
        <div className={`mr-bg-grid${compact ? ' compact' : ''}`} role="radiogroup" aria-label="خلفية المصحف">
            {MUSHAF_BACKGROUNDS.map(({ value, label }) => (
                <button key={value} type="button" role="radio" aria-checked={bg === value}
                    className={`mr-bg-card${bg === value ? ' on' : ''}`}
                    onClick={() => onPick(value)}>
                    <span className="mr-bg-preview" data-bg={value} aria-hidden>
                        <MushafSceneArt />
                        <span className="mr-bg-book" />
                    </span>
                    {bg === value ? <span className="mr-bg-check"><Check size={13} /></span> : null}
                    <span className="mr-bg-label">{label}</span>
                </button>
            ))}
        </div>
    );
}

function MushafSurahHeader({ name, style }) {
    if (style === 'minimal') return <div className="mr-head-minimal">سورة {name}</div>;
    return <SurahPlaque name={name} variant={style === 'gold' ? 'gold' : 'madani'} />;
}

/* Ayah-end marker: crisp SVG double ring with eight diamond ticks
 * around the ayah number (the number itself is unchanged). */
function AyahEndMark({ n }) {
    const ticks = [];
    for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const cx = 24 + 20.5 * Math.cos(a);
        const cy = 24 + 20.5 * Math.sin(a);
        ticks.push(`M${cx.toFixed(1)} ${(cy - 2.6).toFixed(1)} L${(cx + 2.6).toFixed(1)} ${cy.toFixed(1)} L${cx.toFixed(1)} ${(cy + 2.6).toFixed(1)} L${(cx - 2.6).toFixed(1)} ${cy.toFixed(1)} Z`);
    }
    return (
        <>
            <svg className="mr-end-ring" viewBox="0 0 48 48" aria-hidden focusable="false">
                <circle cx="24" cy="24" r="20.5" className="mr-end-outer" />
                <circle cx="24" cy="24" r="16" className="mr-end-inner" />
                <path d={ticks.join(' ')} className="mr-end-ticks" />
            </svg>
            <i>{arabicNum(n)}</i>
        </>
    );
}

/* Measured word widths for the line-fit solver (mushafSpreadFit):
 * canvas measure in the same font stack the page renders with,
 * cached per token. Measurement only — text is never altered. */
const tokenWidthCache = new Map();
let measureCtx = null;
function tokenWidthEm(text) {
    const hit = tokenWidthCache.get(text);
    if (hit !== undefined) return hit;
    if (!measureCtx) {
        measureCtx = document.createElement('canvas').getContext('2d');
        measureCtx.font = '100px "DigitalKhatt Madina", "Quran Uthmani", "Amiri Quran", serif';
    }
    const w = measureCtx.measureText(text).width / 100;
    tokenWidthCache.set(text, w);
    return w;
}

/* ---------------- premium mushaf reader ----------------
 * Finely printed mushaf, quiet chrome. Two-page RTL spread by default
 * (odd right, even left), fixed-aspect page scaled as one unit, real
 * 3D leaf turn around the spine. Quranic text loads unchanged from
 * bundled qcf-lines / quran data — never typed or normalized here
 * (search normalization applies to the query matching only). */

function MushafPageView({ page, lines, starts, quran, headerStyle, basmala, selected, selectedRange, onSelectAyah, juz, side, bookmarked, fontReady, fit }) {
    const startSet = useMemo(() => new Set(starts), [starts]);
    const seen = new Set();
    const firstSurah = lines.flat()[0]?.s || 1;
    const special = page === 1 || page === 2;
    return (
        <article className={`mr-page${special ? ' special' : ''}${fontReady ? ' font-ready' : ''}`}
            data-side={side} dir="rtl" aria-label={`صفحة ${fmt(page)} من المصحف`}>
            <span className="mr-frame" aria-hidden />{special ? <span className="mr-special-orn" aria-hidden>۞</span> : null}
            {bookmarked ? <span className="mr-ribbon" aria-label="في هذه الصفحة علامة" /> : null}
            <header className="mr-page-head">
                <span>سورة {surahName(quran, firstSurah)}</span>
                <span>الجزء {fmt(juz)}</span>
            </header>
            <div className={`mr-lines${lines.length <= 9 ? ' few' : ''}`}
                style={{ '--mr-fit': fit ? fit.scale : 1 }} data-fit-scale={fit ? fit.scale.toFixed(3) : undefined}>
                {lines.map((line, li) => {
                    const heads = [];
                    for (const t of line) {
                        if (t.a === 1 && startSet.has(t.s) && !seen.has(t.s)) { seen.add(t.s); heads.push(t.s); }
                    }
                    const centered = fit ? Boolean(fit.centered[li]) : (special || line.length <= 3);
                    const inRange = (t) => (selectedRange && selectedRange.length
                        ? selectedRange.some((x) => x.s === t.s && x.a === t.a)
                        : selected && selected.s === t.s && selected.a === t.a);
                    const selIdx = line.map((t, i) => (inRange(t) ? i : -1)).filter((i) => i >= 0);
                    return (
                        <React.Fragment key={li}>
                            {heads.map((s) => (
                                <React.Fragment key={`h${s}`}>
                                    <div className="mr-surah-head">
                                        <MushafSurahHeader name={surahName(quran, s)} style={headerStyle} />
                                    </div>
                                    {s !== 1 && s !== 9 ? <div className="mr-basmala">{basmala}</div> : null}
                                </React.Fragment>
                            ))}
                            <div className={`mr-line${centered ? ' centered' : ' justified'}`}>
                                {line.map((t, ti) => {
                                    const sel = selIdx.includes(ti);
                                    const band = sel ? ` sel${ti === selIdx[0] ? ' sel-first' : ''}${ti === selIdx[selIdx.length - 1] ? ' sel-last' : ''}` : '';
                                    if (AR_DIGITS.test(t.t)) {
                                        return (
                                            <span key={ti} className={`mr-end${band}`} role="button" tabIndex={-1}
                                                aria-label={`نهاية الآية ${fmt(t.a)} من سورة ${surahName(quran, t.s)}`}
                                                onClick={(e) => { e.stopPropagation(); onSelectAyah(t.s, t.a, page, e); }}>
                                                <AyahEndMark n={t.a} />
                                            </span>
                                        );
                                    }
                                    return (
                                        <span key={ti} className={`mr-word${band}`}
                                            onClick={(e) => { e.stopPropagation(); onSelectAyah(t.s, t.a, page, e); }}>
                                            {t.t}
                                        </span>
                                    );
                                })}
                            </div>
                        </React.Fragment>
                    );
                })}
            </div>
            <footer className="mr-page-foot"><span>{fmt(page)}</span></footer>
        </article>
    );
}

/* QCF V2 page: per-page glyph font (user-downloaded, userData) +
 * code_v2 words grouped by line_number. Every word is tappable by
 * verse_key; tapping selects the whole ayah (highlight + the same
 * tafsir/audio/bookmark pill as the DigitalKhatt rendering). Glyph
 * codes render exactly as synced — no justify/letter-spacing/scaleX.
 * Only mounted when fonts are complete, data validated, and this
 * page's font has actually loaded; otherwise DigitalKhatt renders. */
function QcfMushafPageView({ page, words, linesMeta, starts, quran, headerStyle, basmala, selected, selectedRange, onSelectAyah, juz, side, bookmarked }) {
    const lines = useMemo(() => groupWordsByLine(words, linesMeta), [words, linesMeta]);
    const startSet = useMemo(() => new Set(starts), [starts]);
    if (!lines) return null;
    const seen = new Set();
    const firstSurah = (lines.find((l) => l.words.length) || lines[0]).words[0]?.surah || lines[0].surah || 1;
    const special = page === 1 || page === 2;
    const selectedKeys = selectedRange && selectedRange.length
        ? selectedRange.map((x) => `${x.s}:${x.a}`)
        : selected ? [`${selected.s}:${selected.a}`] : [];
    const spans = highlightSpans(lines, selectedKeys);
    const family = qcfFontFamily(page);
    return (
        <article className={`mr-page qcf${special ? ' special' : ''} font-ready`}
            data-side={side} data-qcf-page={page} dir="rtl" aria-label={`صفحة ${fmt(page)} من المصحف`}>
            <span className="mr-frame" aria-hidden />{special ? <span className="mr-special-orn" aria-hidden>۞</span> : null}
            {bookmarked ? <span className="mr-ribbon" aria-label="في هذه الصفحة علامة" /> : null}
            <header className="mr-page-head">
                <span>سورة {surahName(quran, firstSurah)}</span>
                <span>الجزء {fmt(juz)}</span>
            </header>
            <div className={`mr-lines mr-qcf-lines${lines.length <= 9 ? ' few' : ''}`}>
                {lines.map(({ line, type, centered, surah: lineSurah, words: lineWords }, li) => {
                    if (type === 'surah_name' && lineSurah) {
                        seen.add(lineSurah);
                        return (
                            <div key={line} className="mr-surah-head" data-line={line}>
                                <MushafSurahHeader name={surahName(quran, lineSurah)} style={headerStyle} />
                            </div>
                        );
                    }
                    if (type === 'basmallah') {
                        return <div key={line} className="mr-basmala" data-line={line}>{basmala}</div>;
                    }
                    const heads = [];
                    if (!linesMeta) {
                        for (const w of lineWords) {
                            if (w.ayah === 1 && startSet.has(w.surah) && !seen.has(w.surah)) {
                                seen.add(w.surah); heads.push(w.surah);
                            }
                        }
                    }
                    const span = spans[li];
                    return (
                        <React.Fragment key={line}>
                            {heads.map((s) => (
                                <React.Fragment key={`h${s}`}>
                                    <div className="mr-surah-head">
                                        <MushafSurahHeader name={surahName(quran, s)} style={headerStyle} />
                                    </div>
                                    {s !== 1 && s !== 9 ? <div className="mr-basmala">{basmala}</div> : null}
                                </React.Fragment>
                            ))}
                            <div className={`mr-line mr-qcf-line${centered || special ? ' centered' : ''}`} data-line={line}
                                style={{ fontFamily: `"${family}"` }}>
                                {lineWords.map((w, wi) => {
                                    const sel = span && wi >= span.first && wi <= span.last;
                                    const band = sel ? ` sel${wi === span.first ? ' sel-first' : ''}${wi === span.last ? ' sel-last' : ''}` : '';
                                    return (
                                        <span key={`${w.verse_key}-${w.position ?? wi}`}
                                            className={`mr-word mr-qcf-word${w.isEnd ? ' end' : ''}${band}`}
                                            data-verse-key={w.verse_key}
                                            role="button" tabIndex={-1}
                                            aria-label={`سورة ${surahName(quran, w.surah)} — الآية ${fmt(w.ayah)}`}
                                            onClick={(e) => { e.stopPropagation(); onSelectAyah(w.surah, w.ayah, page, e); }}>
                                            {w.code_v2}
                                        </span>
                                    );
                                })}
                            </div>
                        </React.Fragment>
                    );
                })}
            </div>
            <footer className="mr-page-foot"><span>{fmt(page)}</span></footer>
        </article>
    );
}

const easeTurn = (t) => 1 - Math.pow(1 - t, 3); // approx cubic-bezier(0.3,0.1,0.2,1) feel
const stripMarks = (s) => String(s || '').replace(/[ً-ٰٟۖ-ۭ]/g, '').replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

function MushafReader({ quran, initialPage, wirdMode, onExit }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const { playQueue } = useAudio();
    const [lines, setLines] = useState(null);
    const [mushaf, setMushaf] = useState(null);
    const [loadError, setLoadError] = useState(false);
    const [page, setPage] = useState(() => clampPage(initialPage || loadReaderState().page || 1));
    const [chrome, setChrome] = useState(true);
    const [panel, setPanel] = useState(null); // tafsir|note|notes|share|settings|index|search
    const [colorOpen, setColorOpen] = useState(false); // «لون المصحف» sheet
    const [mushafBg, setMushafBg] = useState(() => loadMushafBackground());
    const pickBg = (v) => setMushafBg(saveMushafBackground(v));
    const [selected, setSelected] = useState(null);
    const [selectedRange, setSelectedRange] = useState(null); // [{s,a}] Shift+click range
    const [selectedPage, setSelectedPage] = useState(null);
    const [tafseer, setTafseer] = useState(null);
    const [packText, setPackText] = useState(null); // {id, ayahs} active content pack
    const [noteDraft, setNoteDraft] = useState('');
    const [notesTick, setNotesTick] = useState(0);
    const [bookmarks, setBookmarks] = useState([]);
    const [jumpValue, setJumpValue] = useState('');
    const [searchQ, setSearchQ] = useState('');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [stageBox, setStageBox] = useState({ w: 1280, h: 760 });
    const [turn, setTurn] = useState(null); // {obj, progress}
    const [slideDir, setSlideDir] = useState(0);
    const [fadeKey, setFadeKey] = useState(0);
    const [fontState, setFontState] = useState('loading'); // loading|ready|error
    /* QCF V2 pack: status + per-page code_v2 words + loaded page fonts.
     * Empty until the user downloads the pack (Settings «مصحف QCF») and
     * code_v2 data is synced; DigitalKhatt renders meanwhile. */
    const [qcfStatus, setQcfStatus] = useState(null);
    const [qcfWords, setQcfWords] = useState({});
    const [qcfFontsReady, setQcfFontsReady] = useState({});
    const qcfRequestedRef = useRef(new Set());
    const [sliderPreview, setSliderPreview] = useState(null);
    const stageRef = useRef(null);
    const fitCacheRef = useRef(new Map());
    const machine = useRef(createTurnMachine());
    const rafRef = useRef(null);
    const chromeTimer = useRef(null);
    const wheelLock = useRef(0);
    const gesture = useRef({ acc: 0, timer: null, fired: false });
    const drag = useRef(null);
    const reduced = useMemo(() => typeof window !== 'undefined'
        && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const tint = normalizeMushafColor(settings?.mushaf_color);
    const design = normalizeMushafDesign(settings?.mushaf_design);
    /* Design = layout/shape ONLY, colour = page colour ONLY: the two
     * are independent (every design works with every colour), so
     * picking a design never touches mushaf_color or the background. */
    const pickDesign = (v) => {
        const d = mushafDesign(v);
        setSetting('mushaf_design', d.value);
        pokeChrome();
    };
    const headerStyle = normalizeMushafHeader(settings?.mushaf_header);
    const viewSetting = normalizeViewMode(settings?.mushaf_view);
    /* Basmala from the same qcf-lines tokens the page renders (1:1,
     * ayah-end digit dropped), so it always matches the line text
     * and the mushaf font's glyphs exactly. */
    const basmala = useMemo(
        () => basmalaFromTokens(lines) || ayahText(quran, 1, 1),
        [lines, quran],
    );
    /* Picker previews carry no Quranic text — line placeholders only */
    const isMobile = Boolean(window.__RUKN_MOBILE__);
    const mode = resolveMode({ setting: viewSetting, availW: stageBox.w, availH: stageBox.h, isMobile });
    const size = bookSize({ availW: stageBox.w, availH: stageBox.h, mode });
    const spread = spreadOf(page);
    const [wird, setWird] = useState(() => {
        const st = loadState();
        return st.plan ? todaysWird(st.plan) : null;
    });

    const loadFont = useCallback(() => {
        setFontState('loading');
        if (!document.fonts || !document.fonts.load) { setFontState('ready'); return; }
        Promise.race([
            /* Sample carries ٱ + a waqf mark so a missing-glyph
             * fallback can never pass as "ready" before measuring. */
            Promise.all([
                document.fonts.load('32px "DigitalKhatt Madina"', 'ٱللَّهِ ۖ'),
                document.fonts.load('32px "Quran Uthmani"'),
            ]),
            new Promise((_, rej) => setTimeout(() => rej(new Error('font timeout')), 6000)),
        ]).then(() => setFontState('ready')).catch(() => setFontState('error'));
    }, []);

    useEffect(() => {
        let alive = true;
        Promise.all([bridge.data('qcf-lines'), bridge.data('mushaf-qcf')])
            .then(([l, m]) => { if (alive) { setLines(l); setMushaf(createMushaf(m)); } })
            .catch(() => { if (alive) setLoadError(true); });
        bridge.bookmarks.get().then((b) => { if (alive) setBookmarks(Array.isArray(b) ? b : []); }).catch(() => {});
        loadFont();
        return () => { alive = false; };
    }, [loadFont]);

    useEffect(() => {
        let alive = true;
        bridge.qcf.status().then((s) => { if (alive) setQcfStatus(s); }).catch(() => {});
        return () => { alive = false; };
    }, []);

    /* When the pack is complete, fetch validated code_v2 words and load
     * the per-page glyph font for the visible spread ± one spread.
     * A page renders QCF only after its own font loads — glyph codes
     * are never shown in a fallback font. */
    useEffect(() => {
        if (!qcfStatus || !qcfStatus.complete) return undefined;
        let alive = true;
        for (const p of pageWindow(page, mode)) {
            if (qcfRequestedRef.current.has(p)) continue;
            qcfRequestedRef.current.add(p);
            bridge.qcf.pageData(p).then(async (data) => {
                if (!alive || !data || !Array.isArray(data.words)) return;
                try {
                    const face = new FontFace(qcfFontFamily(p), `url("${qcfFontUrl(p)}") format("woff2")`);
                    await face.load();
                    document.fonts.add(face);
                } catch (_) { return; /* stay on DigitalKhatt for this page */ }
                if (!alive) return;
                setQcfWords((prev) => ({ ...prev, [p]: { words: data.words, lines: data.lines || null } }));
                setQcfFontsReady((prev) => ({ ...prev, [p]: true }));
            }).catch(() => {});
        }
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [qcfStatus, page, mode]);

    useEffect(() => {
        document.body.classList.add('rukn-imm');
        if (isMobile) bridge.win.setFullscreen(true).catch(() => {});
        if (consumeFullscreenRequest()) enterFullscreen().then((ok) => { if (ok) setIsFullscreen(true); }).catch(() => {});
        return () => {
            document.body.classList.remove('rukn-imm', 'rukn-imm-hide');
            if (isMobile) bridge.win.setFullscreen(false).catch(() => {});
        };
    }, [isMobile]);
    useEffect(() => { document.body.classList.toggle('rukn-imm-hide', isFullscreen && !chrome); }, [chrome, isFullscreen]);

    /* keep screen awake while reading (setting, desktop + mobile webview) */
    useEffect(() => {
        if (!settings?.keep_awake_reading || !navigator.wakeLock) return undefined;
        let lock = null; let dead = false;
        navigator.wakeLock.request('screen').then((l) => { if (dead) l.release().catch(() => {}); else lock = l; }).catch(() => {});
        return () => { dead = true; if (lock) lock.release().catch(() => {}); };
    }, [settings?.keep_awake_reading]);

    useEffect(() => {
        const el = stageRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(() => {
            const r = el.getBoundingClientRect();
            setStageBox({ w: r.width, h: r.height });
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [lines, mushaf]);

    /* The reader chrome (and the window titlebar above it) stays
     * visible at all times except reading-focus fullscreen, where it
     * fades after 3s idle and returns on mouse move / key press. */
    const pokeChrome = useCallback(() => {
        setChrome(true);
        clearTimeout(chromeTimer.current);
        if (isFullscreen) {
            chromeTimer.current = setTimeout(() => setChrome(false), 3000);
        }
    }, [isFullscreen]);
    useEffect(() => { pokeChrome(); return () => clearTimeout(chromeTimer.current); }, [pokeChrome]);

    useEffect(() => {
        if (!mushaf) return;
        const first = mushaf.ayatOnPage(page)[0];
        rememberPage(page, first ? first[0] : undefined, first ? first[1] : undefined);
    }, [page, mushaf]);

    /* Stage 5 §5.11 dwell hook ONLY (no mushaf rendering change): a
     * visible page counts toward reading goals after ~8s on it. */
    const dwellRef = useRef(null);
    useEffect(() => {
        if (!dwellRef.current) {
            const goals = loadGoals();
            dwellRef.current = { goals, tracker: createDwellTracker(goals) };
        }
        const { goals, tracker } = dwellRef.current;
        const visible = mode === 'spread' ? [spread.right, spread.left] : [page];
        const counted = tracker.see(visible.filter(Boolean));
        if (counted.length) saveGoals(goals);
        const t = setInterval(() => {
            if (tracker.tick().length) saveGoals(goals);
        }, 1000);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, mode, spread.right, spread.left]);
    useEffect(() => () => {
        const d = dwellRef.current;
        if (d && d.tracker.leave().length) saveGoals(d.goals);
    }, []);

    const finishTurnNow = useCallback(() => {
        const done = machine.current.finish();
        cancelAnimationFrame(rafRef.current);
        if (done) { setPage(done.target.right); }
        setTurn(null);
        return done;
    }, []);

    const animateTurn = useCallback((obj, from = 0) => {
        cancelAnimationFrame(rafRef.current);
        const t0 = performance.now();
        const dur = TURN_MS * (1 - from);
        const step = (now) => {
            const raw = from + Math.min(1, (now - t0) / Math.max(1, dur)) * (1 - from);
            const p = from + easeTurn(Math.min(1, (now - t0) / Math.max(1, dur))) * (1 - from);
            machine.current.setProgress(p);
            setTurn({ obj, progress: p });
            if (raw < 1) rafRef.current = requestAnimationFrame(step);
            else finishTurnNow();
        };
        rafRef.current = requestAnimationFrame(step);
    }, [finishTurnNow]);

    const goSpread = useCallback((dir) => {
        if (mode === 'single') {
            const next = clampPage(page + dir);
            if (next === page) return;
            setSlideDir(reduced ? 0 : dir);
            setFadeKey((k) => k + 1);
            setPage(next); setSelected(null); setSelectedRange(null);
            return;
        }
        if (reduced) {
            const t = leafTurn(spreadOf(page), dir);
            if (t) { setFadeKey((k) => k + 1); setPage(t.target.right); setSelected(null); setSelectedRange(null); }
            return;
        }
        let cur = page;
        if (machine.current.state.phase === 'turning') {
            const done = finishTurnNow();
            if (done) cur = done.target.right;
        }
        const obj = leafTurn(spreadOf(cur), dir);
        if (!obj) return;
        machine.current.start(obj);
        setSelected(null); setSelectedRange(null);
        animateTurn(obj);
    }, [mode, page, reduced, animateTurn, finishTurnNow]);

    const jumpTo = useCallback((p, sel) => {
        if (machine.current.state.phase === 'turning') finishTurnNow();
        setFadeKey((k) => k + 1);
        setSlideDir(0);
        setPage(clampPage(p));
        if (sel) { setSelected(sel); setSelectedRange(null); setSelectedPage(clampPage(p)); }
        else setSelected(null); setSelectedRange(null);
    }, [finishTurnNow]);

    const handleExit = useCallback(async () => {
        if (isFullscreen) { await exitFullscreen(); setIsFullscreen(false); }
        onExit();
    }, [isFullscreen, onExit]);

    const toggleFullscreen = useCallback(async () => {
        if (isFullscreen) { await exitFullscreen(); setIsFullscreen(false); }
        else { const ok = await enterFullscreen(); if (ok) setIsFullscreen(true); }
        pokeChrome();
    }, [isFullscreen, pokeChrome]);

    useEffect(() => {
        const onKey = (e) => {
            const tag = (e.target && e.target.tagName) || '';
            const action = keyAction(e);
            if (action === 'search') { e.preventDefault(); setPanel('search'); pokeChrome(); return; }
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                if (e.key === 'Escape') setPanel(null);
                return;
            }
            if (!action) return;
            e.preventDefault(); pokeChrome();
            if (action === 'next') goSpread(1);
            else if (action === 'prev') goSpread(-1);
            else if (action === 'first') jumpTo(1);
            else if (action === 'last') jumpTo(604);
            else if (action === 'goto') setPanel('index');
            else if (action === 'focus') toggleFullscreen();
            else if (action === 'escape') {
                if (colorOpen) setColorOpen(false);
                else if (panel) setPanel(null);
                else if (selected) { setSelected(null); setSelectedRange(null); }
                else if (isFullscreen) toggleFullscreen();
                else handleExit();
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [goSpread, jumpTo, panel, colorOpen, selected, isFullscreen, toggleFullscreen, handleExit, pokeChrome]);

    const onWheel = (e) => {
        pokeChrome();
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 4) {
            const g = gesture.current;
            g.acc += e.deltaX;
            clearTimeout(g.timer);
            g.timer = setTimeout(() => { g.acc = 0; g.fired = false; }, 260);
            if (!g.fired && Math.abs(g.acc) > 42) {
                g.fired = true;
                goSpread(g.acc < 0 ? 1 : -1); // swipe right = next (RTL)
            }
            return;
        }
        const now = Date.now();
        if (now - wheelLock.current < 480 || Math.abs(e.deltaY) < 4) return;
        wheelLock.current = now;
        goSpread(e.deltaY > 0 ? 1 : -1);
    };

    /* corner drag: follows pointer, commit >35% or flick, else spring back */
    const onPointerDown = (e) => {
        pokeChrome();
        if (e.target.closest('button,input,textarea,select,.mr-word,.mr-end,.mr-panel,.mr-bar')) return;
        const rect = stageRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const bookLeft = (rect.width - size.bookWidth) / 2;
        const rel = x - bookLeft;
        const cornerW = size.pageWidth * 0.22;
        let dir = 0;
        if (mode === 'spread' && rel >= 0 && rel < cornerW) dir = 1; // left leaf
        else if (mode === 'spread' && rel > size.bookWidth - cornerW && rel <= size.bookWidth) dir = -1;
        else if (mode === 'single' && rel >= 0 && rel < size.bookWidth) dir = rel < size.bookWidth / 2 ? 1 : -1;
        drag.current = { x: e.clientX, y: e.clientY, t: Date.now(), dir, moved: false, rect, rel };
    };
    const onPointerMove = (e) => {
        pokeChrome();
        const d = drag.current;
        if (!d || !d.dir || mode !== 'spread' || reduced) return;
        const dx = e.clientX - d.x;
        const progress = Math.min(1, Math.max(0, (d.dir > 0 ? dx : -dx) / size.pageWidth));
        if (progress <= 0.01) return;
        d.moved = true; d.progress = progress; d.lastT = Date.now(); d.lastX = e.clientX;
        if (!d.obj) {
            if (machine.current.state.phase === 'turning') finishTurnNow();
            d.obj = leafTurn(spreadOf(page), d.dir);
            if (!d.obj) { drag.current = null; return; }
            machine.current.start(d.obj);
            cancelAnimationFrame(rafRef.current);
        }
        machine.current.setProgress(progress);
        setTurn({ obj: d.obj, progress });
    };
    const onPointerUp = (e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (d.obj && d.moved) {
            const velocity = Math.abs(dx) / Math.max(1, Date.now() - d.t);
            if (dragCommits(d.progress || 0, velocity)) animateTurn(d.obj, d.progress || 0);
            else {
                machine.current.cancel();
                setTurn(null); // spring back (fade of leaf)
            }
            return;
        }
        if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) { goSpread(dx > 0 ? 1 : -1); return; }
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
            const action = marginAction(d.rel + (d.rect.width - size.bookWidth) / 2, d.rect.width);
            const inBook = d.rel >= 0 && d.rel <= size.bookWidth;
            if (!inBook && action) { goSpread(action === 'next' ? 1 : -1); return; }
            if (selected) { setSelected(null); setSelectedRange(null); }
            else setChrome((c) => !c);
        }
    };

    const selectAyah = (s, a, p, e) => {
        if (e && e.shiftKey && selected) {
            setSelectedRange(expandRange(selected, { s, a }));
        } else {
            setSelected({ s, a });
            setSelectedRange(null);
        }
        setSelectedPage(p);
        pokeChrome();
    };
    const selText = selected ? ayahText(quran, selected.s, selected.a) : '';
    const selRef = selected ? ayahRef(quran, selected.s, selected.a) : '';
    const bookmarkId = selected ? `ayah:${selected.s}:${selected.a}` : '';
    const isBookmarked = bookmarkId ? bookmarks.includes(bookmarkId) : false;

    /* Per-ayah playback: exactly the chosen range, then stop.
     * (Before this, tapping play streamed the whole surah MP3 from
     * its start — the selected ayah was never honoured.) */
    const playRange = useCallback((ayahs) => {
        if (!ayahs || !ayahs.length) return;
        const cfg = normalizeAudioSettings(settings || {});
        const reciter = ayahReciterById(cfg.reciterId);
        const key = ayahLocalKey(reciter, cfg.bitrate);
        const ok = playQueue({
            reciter,
            bitrate: qualityOf(reciter, cfg.bitrate).bitrate,
            ayahs,
            repeatEach: cfg.repeatEach,
            repeatRange: cfg.repeatRange,
            delaySec: cfg.delaySec,
            speed: cfg.speed,
            labelFor: (x) => ayahRef(quran, x.s, x.a),
            rangeText: rangeLabel(ayahs, (sn) => `سورة ${surahName(quran, sn)}`),
            resolveSrc: async (x) => {
                const r = await bridge.audio.ayahResolve({ key, surah: x.s, ayah: x.a });
                return r && r.url ? { url: bridge.safeMedia(r.url), local: true } : null;
            },
            onDone: cfg.continueNext ? () => {
                const last = ayahs[ayahs.length - 1];
                if (last.s < 114) playRangeRef.current(surahRange(last.s + 1));
            } : null,
        });
        if (ok) {
            toast(ayahs.length === 1
                ? `تشغيل ${ayahRef(quran, ayahs[0].s, ayahs[0].a)} فقط`
                : `تشغيل ${fmt(ayahs.length)} آية فقط — يقف عند نهاية النطاق`);
        }
    }, [settings, quran, playQueue, toast]);
    const playRangeRef = useRef(playRange);
    playRangeRef.current = playRange;

    const playAyah = () => {
        if (!selected) return;
        const cfg = normalizeAudioSettings(settings || {});
        if (selectedRange && selectedRange.length > 1) { playRange(selectedRange); return; }
        if (cfg.stopAt === 'surah') {
            playRange(expandRange(selected, { s: selected.s, a: AYAH_COUNTS[selected.s - 1] }));
        } else if (cfg.stopAt === 'page' && mushaf) {
            const pairs = mushaf.ayatOnPage(selectedPage || page);
            const fromIdx = pairs.findIndex(([sn, an]) => sn === selected.s && an === selected.a);
            playRange(fromIdx >= 0
                ? pairs.slice(fromIdx).map(([sn, an]) => ({ s: sn, a: an }))
                : [selected]);
        } else {
            playRange([selected]);
        }
    };

    /* Follow playback: highlight the ayah being recited and turn the
     * page when it moves on (setting mushaf_audio_follow). */
    useEffect(() => {
        const onAyah = (e) => {
            const { s: sn, a: an } = e.detail || {};
            if (!sn || !an) return;
            const cfg = normalizeAudioSettings(settings || {});
            if (!cfg.autoFollow) return;
            setSelected({ s: sn, a: an });
            if (mushaf) {
                const p = mushaf.pageOfAyah(sn, an);
                if (p && p !== page && !(mode === 'spread' && p === spread.left)) {
                    setPage(clampPage(p)); // keep the range highlight while following
                }
            }
            pokeChrome();
        };
        window.addEventListener('rukn:ayah-playing', onAyah);
        return () => window.removeEventListener('rukn:ayah-playing', onAyah);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings, mushaf, page, mode, spread.left]);

    const openTafsir = async () => {
        setPanel('tafsir');
        const packId = settings?.mushaf_pack_id;
        if (packId && (!packText || packText.id !== packId)) {
            bridge.packages.read({ id: packId })
                .then((r) => { if (r) setPackText(r); })
                .catch(() => {});
        }
        if (!tafseer) {
            try { setTafseer(await bridge.data('tafseerMouaser')); }
            catch (_) { setTafseer([]); }
        }
    };
    const tafsirEntry = (tafseer && selected)
        ? tafseer.find((t) => Number(t.sura_no) === selected.s && Number(t.aya_no) === selected.a)
        : null;
    const toggleBookmarkFor = async (s, a) => {
        if (!s || !a) return;
        const id = `ayah:${s}:${a}`;
        try {
            const on = await bridge.bookmarks.toggle(id);
            setBookmarks((b) => (on ? [id, ...b.filter((x) => x !== id)] : b.filter((x) => x !== id)));
            toast(on ? 'أُضيفت العلامة' : 'أُزيلت العلامة');
        } catch (_) { toast('تعذر حفظ العلامة', 'err'); }
    };
    const toggleBookmark = () => { if (selected) toggleBookmarkFor(selected.s, selected.a); };
    const copyAyah = async () => {
        const ok = await copyText(`${selText}\n${selRef}`);
        toast(ok ? 'نُسخت الآية' : 'تعذر النسخ', ok ? 'ok' : 'err');
    };
    const shareAyah = async () => {
        const text = `${selText}\n${selRef}`;
        if (navigator.share) {
            try { await navigator.share({ text }); return; } catch (_) { /* fall through */ }
        }
        setPanel('share');
    };
    const finishWird = () => {
        const st = loadState();
        if (!st.plan) { onExit(); return; }
        saveState({ ...st, plan: completeWird(st.plan) });
        setWird(null);
        toast('أحسنت! تم ورد اليوم');
        setTimeout(onExit, 500);
    };

    if (loadError) {
        return (
            <div className="page">
                <EmptyState icon="search" title="بيانات صفحات المصحف غير متوفرة" />
                <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                    <button className="btn btn-gold" onClick={() => { setSetting('reading_mode', 'scroll'); onExit(); }}>القراءة بالتمرير</button>
                    <button className="btn btn-ghost" onClick={onExit}>عودة</button>
                </div>
            </div>
        );
    }
    if (!lines || !mushaf) {
        return (
            <div className="mr-reader" data-mushaf={tint} data-mushaf-bg={mushafBg} data-mushaf-design={design} dir="rtl">
                <div className="mr-scene" aria-hidden><MushafSceneArt /></div>
                <div className="mr-loading-frame" aria-label="جاري فتح المصحف" />
                <p className="mr-loading-text">جاري فتح المصحف…</p>
            </div>
        );
    }

    const headPage = mode === 'spread' ? spread.right : page;
    const firstAyah = mushaf.ayatOnPage(headPage)[0];
    const headSurah = firstAyah ? firstAyah[0] : surahOfPage(headPage);
    const notes = listNotes();
    void notesTick;
    const surahStart = mushaf.surahStartPage(headSurah) || 1;
    const surahEnd = headSurah < 114 ? (mushaf.surahStartPage(headSurah + 1) || 605) - 1 : 604;
    const surahFraction = surahEnd > surahStart ? (headPage - surahStart) / (surahEnd - surahStart) : 0;
    const wirdProgress = (wirdMode && wird && !wird.done) ? wirdReadingProgress(wird, headSurah, surahFraction) : null;
    /* Design side rails: live surah/juz/pages/progress, functional
     * buttons (index/search/bookmark/notes). Shown only when the side
     * void really fits them, so they never cover the page. */
    const railSurahs = [...new Set((mode === 'spread' ? [spread.right, spread.left] : [page])
        .flatMap((p) => mushaf.surahsOnPage(p)))];
    const railSurahNames = railSurahs.slice(0, 2).map((n) => surahName(quran, n)).join(' · ')
        + (railSurahs.length > 2 ? ' …' : '');
    const railJuz = mushaf.divisionsOnPage(headPage).juz;
    const railPages = mode === 'spread' ? `صفحتا ${fmt(spread.right)}–${fmt(spread.left)}` : `صفحة ${fmt(page)}`;
    const railPercent = mushafProgressPercent(headPage);
    const railBookmarkAyah = selected || (firstAyah ? { s: firstAyah[0], a: firstAyah[1] } : null);
    const railBookmarked = railBookmarkAyah
        ? bookmarks.includes(`ayah:${railBookmarkAyah.s}:${railBookmarkAyah.a}`) : false;
    const showRails = !panel && !colorOpen && (stageBox.w - size.bookWidth) / 2 >= 178;
    const readyPages = pageWindow(page, mode); // preload window (data already local)
    void readyPages;
    const pageBookmarked = (p) => mushaf.ayatOnPage(p).some(([s, a]) => bookmarks.includes(`ayah:${s}:${a}`));
    /* Measured line fit, solved once per facing spread and cached:
     * both pages share one font scale (the denser page wins), full
     * lines justify edge-to-edge, short/surah-ending lines centre.
     * Solved after the Quran font is ready so canvas widths are real;
     * until then pages stay hidden behind .font-ready anyway. */
    const fitCache = fitCacheRef.current;
    const fitFor = (p) => {
        if (fontState !== 'ready') return null;
        const key = `${p}|${headerStyle}`;
        if (fitCache.has(key)) return fitCache.get(key);
        const pair = spreadOf(p);
        const describe = (n) => {
            const rows = lines[String(n)] || [];
            const starts = mushaf.surahStartsOnPage(n);
            const nextFirst = (lines[String(n + 1)] || [])[0]?.[0];
            const lastTok = rows.flat().at(-1);
            return {
                lines: rows,
                special: n === 1 || n === 2,
                pageEndsSurah: n >= 604 || Boolean(nextFirst && lastTok && nextFirst.s !== lastTok.s),
                surahStarts: starts.length,
                basmalas: starts.filter((x) => x !== 1 && x !== 9).length,
            };
        };
        const fits = mushafSpreadFit({
            pages: [describe(pair.right), describe(pair.left)],
            headerStyle, tokenWidthEm,
        });
        fitCache.set(`${pair.right}|${headerStyle}`, fits[0]);
        fitCache.set(`${pair.left}|${headerStyle}`, fits[1]);
        return fitCache.get(key);
    };
    const renderPage = (p, side) => (
        qcfRenderMode(qcfStatus, qcfWords[p] && qcfWords[p].words) === 'qcf' && qcfFontsReady[p] ? (
            <QcfMushafPageView key={p} page={p} words={qcfWords[p].words} linesMeta={qcfWords[p].lines}
                starts={mushaf.surahStartsOnPage(p)} quran={quran} headerStyle={headerStyle}
                basmala={basmala} selected={selected} selectedRange={selectedRange} onSelectAyah={selectAyah}
                juz={mushaf.divisionsOnPage(p).juz} side={side}
                bookmarked={pageBookmarked(p)} />
        ) : (
        <MushafPageView key={p} page={p} lines={lines[String(p)] || []}
            starts={mushaf.surahStartsOnPage(p)} quran={quran} headerStyle={headerStyle}
            basmala={basmala} selected={selected} selectedRange={selectedRange} onSelectAyah={selectAyah}
            juz={mushaf.divisionsOnPage(p).juz} side={side} fit={fitFor(p)}
            bookmarked={pageBookmarked(p)} fontReady={fontState === 'ready'} />
        )
    );

    const searchResults = (() => {
        const q = stripMarks(searchQ);
        if (q.length < 3) return [];
        const out = [];
        for (const s of quran) {
            for (const v of versesOf(s)) {
                if (stripMarks(v.ar).includes(q)) {
                    out.push({ s: s.Number, a: v.id, text: v.ar });
                    if (out.length >= 30) return out;
                }
            }
        }
        return out;
    })();

    const turnObj = turn?.obj;
    const turnP = turn?.progress || 0;
    const shade = turnShade(turnP);
    const leafStyle = turnObj ? {
        width: size.pageWidth, height: size.pageHeight,
        [turnObj.dir > 0 ? 'left' : 'right']: 0,
        transformOrigin: turnObj.dir > 0 ? 'right center' : 'left center',
        transform: `rotateY(${turnObj.dir > 0 ? -180 * turnP : 180 * turnP}deg)`,
    } : null;

    return (
        <div className={`mr-reader${chrome ? '' : ' chrome-hidden'}${isFullscreen ? ' is-fullscreen' : ''}`} data-mushaf={tint} data-mushaf-bg={mushafBg} data-mushaf-design={design} dir="rtl"
            onMouseMove={pokeChrome} onWheel={onWheel}>
            <div className="mr-scene" aria-hidden><MushafSceneArt /></div>
            <div className="mr-bar top">
                <button className="mr-btn" onClick={handleExit}><ArrowRight size={14} /> خروج</button>
                <div className="mr-bar-title">
                    <b>سورة {surahName(quran, headSurah)}</b>
                    <span>
                        {mode === 'spread' ? `صفحتا ${fmt(spread.right)}–${fmt(spread.left)}` : `صفحة ${fmt(page)}`}
                        {` من ${fmt(604)} · الجزء ${fmt(mushaf.divisionsOnPage(headPage).juz)}`}
                    </span>
                </div>
                <span style={{ flex: 1 }} />
                {wirdMode && wird && !wird.done ? (
                    <button className="mr-btn on" onClick={finishWird}><Check size={14} /> تم الورد</button>
                ) : null}
                <button className="mr-btn" onClick={() => navigate('/khatmah')} title="صفحة الختمة والورد اليومي"><BookOpenCheck size={14} /> الختمة / الورد</button>
                <button className="mr-btn" onClick={() => setPanel('search')}><Search size={14} /> بحث</button>
                <button className="mr-btn" onClick={() => setPanel('index')}><List size={14} /> الفهرس</button>
                <button className="mr-btn" onClick={() => setPanel('notes')}><NotebookPen size={14} /> ملاحظاتي{notes.length ? ` (${fmt(notes.length)})` : ''}</button>
                <button className="mr-btn" onClick={toggleFullscreen} title="التركيز وملء الشاشة (F)">
                    {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
                </button>
                <button className="mr-btn icon-only" title="تصميم ولون وخلفية المصحف" aria-label="تصميم ولون وخلفية المصحف"
                    onClick={() => { setColorOpen(true); pokeChrome(); }}><Palette size={16} /></button>
                <button className="mr-btn icon-only" title="إعدادات القراءة" aria-label="إعدادات القراءة"
                    onClick={() => setPanel('settings')}><Settings2 size={16} /></button>
            </div>

            {chrome && wirdProgress ? (
                <div className="mr-wird" role="status">
                    <TrendingUp size={14} />
                    <span>تقدم الورد</span>
                    <div className="mr-wird-bar"><div style={{ width: `${wirdProgress.percent}%` }} /></div>
                    <span>{fmt(wirdProgress.read)} / {fmt(wird.count)} صفحة · {arabicNum(wirdProgress.percent)}٪</span>
                </div>
            ) : null}

            <div className="mr-body">
                <div className="mr-stage" ref={stageRef}
                    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
                    {fontState === 'error' ? (
                        <div className="mr-font-error" role="alert">
                            <p>تعذر تحميل خط المصحف. لم يُعرض النص بخط بديل حفاظًا على الرسم.</p>
                            <button className="mr-btn on" onClick={loadFont}>إعادة المحاولة</button>
                        </div>
                    ) : (
                        <div key={fadeKey} className={`mr-book${mode === 'spread' ? ' spread' : ' single'}${slideDir ? ` slide-${slideDir > 0 ? 'next' : 'prev'}` : ''}`}
                            dir="ltr"
                            style={{ width: size.bookWidth, height: size.pageHeight, '--mr-page-w': `${size.pageWidth}px` }}>
                            <span className="mr-stack left" style={{ '--edges': stackEdges(headPage, 'left') }} aria-hidden />
                            <span className="mr-stack right" style={{ '--edges': stackEdges(headPage, 'right') }} aria-hidden />
                            {mode === 'spread' ? (
                                <>
                                    <div className="mr-slot left" style={{ width: size.pageWidth }}>
                                        {renderPage(turnObj && turnObj.dir > 0 ? turnObj.revealed : spread.left, 'left')}
                                        {turnObj && turnObj.dir > 0 ? <span className="mr-turn-shadow" style={{ opacity: shade * 0.38 }} /> : null}
                                    </div>
                                    <div className="mr-slot right" style={{ width: size.pageWidth }}>
                                        {renderPage(turnObj && turnObj.dir < 0 ? turnObj.revealed : spread.right, 'right')}
                                        {turnObj && turnObj.dir < 0 ? <span className="mr-turn-shadow" style={{ opacity: shade * 0.38 }} /> : null}
                                    </div>
                                    <span className="mr-spine" aria-hidden />
                                    {turnObj ? (
                                        <div className="mr-leaf" style={leafStyle} aria-hidden>
                                            <div className="mr-leaf-face front">
                                                {renderPage(turnObj.front, turnObj.dir > 0 ? 'left' : 'right')}
                                                <span className="mr-leaf-light" style={{ opacity: shade * 0.45 }} />
                                            </div>
                                            <div className="mr-leaf-face back">
                                                {renderPage(turnObj.back, turnObj.dir > 0 ? 'right' : 'left')}
                                                <span className="mr-leaf-light" style={{ opacity: shade * 0.45 }} />
                                            </div>
                                        </div>
                                    ) : null}
                                    <span className="mr-corner-zone left" aria-hidden />
                                    <span className="mr-corner-zone right" aria-hidden />
                                </>
                            ) : (
                                <div className="mr-slot single" style={{ width: size.pageWidth }}>
                                    {renderPage(page, 'single')}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {panel ? (
                    <aside className="mr-panel" aria-label="لوحة القارئ">
                        <div className="mr-panel-head">
                            <h3>{{
                                tafsir: 'التفسير الميسر', note: 'ملاحظة خاصة', notes: 'ملاحظاتي على الآيات',
                                share: 'مشاركة الآية', settings: 'إعدادات القراءة', index: 'فهرس المصحف', search: 'بحث في المصحف', audio: 'التلاوة والتحكم الصوتي',
                            }[panel]}</h3>
                            <button className="mr-btn icon-only" aria-label="إغلاق اللوحة" onClick={() => setPanel(null)}><X size={15} /></button>
                        </div>
                        <div className="mr-panel-body">
                            {panel === 'tafsir' && selected ? (<>
                                <p className="mr-panel-ref">{selRef}</p>
                                <p className="mr-panel-ayah">{selText}</p>
                                {tafseer === null ? <p className="mr-panel-text">جاري تحميل التفسير…</p>
                                    : tafsirEntry ? <p className="mr-panel-text">{tafsirEntry.aya_tafseer}</p>
                                        : <p className="mr-panel-text">لا يوجد تفسير متاح لهذه الآية في البيانات المدمجة.</p>}
                                {packText && packText.ayahs[`${selected.s}:${selected.a}`] ? (<>
                                    <p className="mr-panel-label">الحزمة المفعّلة ({packText.id})</p>
                                    <p className="mr-panel-text" dir="auto">
                                        {packText.ayahs[`${selected.s}:${selected.a}`]}
                                    </p>
                                </>) : null}
                            </>) : null}
                            {panel === 'note' && selected ? (<>
                                <p className="mr-panel-ref">{selRef}</p>
                                <p className="mr-panel-ayah">{selText}</p>
                                <textarea rows={5} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
                                    placeholder="اكتب ملاحظتك… تبقى على جهازك فقط" />
                                <div className="mr-panel-actions">
                                    {getNote(selected.s, selected.a) ? (
                                        <button className="mr-btn" onClick={() => { deleteNote(selected.s, selected.a); setNotesTick((t) => t + 1); setPanel(null); toast('حُذفت الملاحظة'); }}>
                                            <Trash2 size={14} /> حذف
                                        </button>
                                    ) : null}
                                    <button className="mr-btn on" onClick={() => { setNote(selected.s, selected.a, noteDraft); setNotesTick((t) => t + 1); setPanel(null); toast('حُفظت الملاحظة'); }}>
                                        <Save size={14} /> حفظ
                                    </button>
                                </div>
                            </>) : null}
                            {panel === 'notes' ? (notes.length === 0
                                ? <p className="mr-panel-text">لا ملاحظات بعد. اضغط أي آية ثم أيقونة الملاحظة.</p>
                                : notes.map((n) => (
                                    <div key={`${n.surah}:${n.ayah}`} className="mr-note-row">
                                        <button className="mr-btn" onClick={() => { jumpTo(mushaf.pageOfAyah(n.surah, n.ayah) || 1, { s: n.surah, a: n.ayah }); setPanel(null); }}>
                                            {ayahRef(quran, n.surah, n.ayah)}
                                        </button>
                                        <span>{n.text}</span>
                                        <button className="mr-btn icon-only" title="حذف" aria-label="حذف الملاحظة"
                                            onClick={() => { deleteNote(n.surah, n.ayah); setNotesTick((t) => t + 1); }}><Trash2 size={14} /></button>
                                    </div>
                                ))) : null}
                            {panel === 'share' && selected ? (<>
                                <p className="mr-panel-ayah">{selText}</p>
                                <p className="mr-panel-ref" style={{ textAlign: 'center' }}>{selRef}</p>
                                <div className="mr-panel-actions" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
                                    <button className="mr-btn on" onClick={async () => { await copyAyah(); setPanel(null); }}>
                                        <Copy size={14} /> نسخ النص للمشاركة
                                    </button>
                                    <button className="mr-btn" onClick={async () => {
                                        try {
                                            const canvas = makeCanvas(1080, 1350);
                                            drawAyahCard(canvas.getContext('2d'), 1080, 1350,
                                                { text: selText, reference: selRef });
                                            const how = await shareOrDownloadPng(canvas,
                                                `rukn-ayah-${selected.s}-${selected.a}.png`, selRef);
                                            toast(how === 'shared' ? 'اتشاركت صورة الآية' : 'اتنزلت صورة الآية PNG');
                                            setPanel(null);
                                        } catch { toast('تعذر إنشاء صورة الآية', 'err'); }
                                    }}>
                                        <ImageDown size={14} /> مشاركة كصورة
                                    </button>
                                </div>
                            </>) : null}
                            {panel === 'audio' ? (
                                <MushafAudioPanel
                                    context={{
                                        selected,
                                        rangeAyahs: selectedRange,
                                        pageAyahs: mushaf.ayatOnPage(selectedPage || headPage)
                                            .map(([sn, an]) => ({ s: sn, a: an })),
                                        surah: selected ? selected.s : headSurah,
                                        juz: selected ? juzOfAyah(selected.s, selected.a)
                                            : mushaf.divisionsOnPage(headPage).juz,
                                        wirdAyahs: wird && !wird.done
                                            ? Array.from({ length: wird.end - wird.start + 1 },
                                                (_, i) => mushaf.ayatOnPage(wird.start + i))
                                                .flat().map(([sn, an]) => ({ s: sn, a: an }))
                                            : [],
                                        surahNames: quran.map((x) => x.Name),
                                    }}
                                    onPlay={(ayahs) => playRange(ayahs)}
                                />
                            ) : null}
                            {panel === 'search' ? (<>
                                <input type="search" value={searchQ} autoFocus placeholder="ابحث عن كلمة أو عبارة…"
                                    aria-label="بحث في المصحف" onChange={(e) => setSearchQ(e.target.value)} />
                                {searchQ.trim().length >= 3 && searchResults.length === 0
                                    ? <p className="mr-panel-text">لا نتائج.</p> : null}
                                {searchResults.map((r) => (
                                    <button key={`${r.s}:${r.a}`} className="mr-search-hit"
                                        onClick={() => { jumpTo(mushaf.pageOfAyah(r.s, r.a) || 1, { s: r.s, a: r.a }); setPanel(null); }}>
                                        <b>{ayahRef(quran, r.s, r.a)} · ص {fmt(mushaf.pageOfAyah(r.s, r.a) || 1)}</b>
                                        <span>{r.text}</span>
                                    </button>
                                ))}
                            </>) : null}
                            {panel === 'settings' ? (<>
                                <p className="mr-panel-label">تصميم عرض المصحف — الشكل والتخطيط بس</p>
                                <MushafDesignPicker compact value={design} color={tint}
                                    onPick={pickDesign} />
                                <p className="mr-panel-label">لون المصحف — كل الألوان مع أي تصميم</p>
                                <MushafColorPicker compact tint={tint}
                                    onPick={(v) => setSetting('mushaf_color', v)} />
                                <p className="mr-panel-label">خلفية المصحف</p>
                                <MushafBackgroundPicker compact bg={mushafBg} onPick={pickBg} />
                                <p className="mr-panel-label">عرض الصفحات</p>
                                <div className="mr-chip-row">
                                    {[['auto', 'تلقائي'], ['spread', 'صفحتان'], ['single', 'صفحة واحدة']].map(([v, label]) => (
                                        <button key={v} className={`mr-btn${viewSetting === v ? ' on' : ''}`}
                                            onClick={() => {
                                                if (v === 'single' && mode === 'spread') setPage(singlePageFromSpread(spread, selectedPage));
                                                setSetting('mushaf_view', v);
                                            }}>{label}</button>
                                    ))}
                                </div>
                                <p className="mr-panel-label">عنوان السورة</p>
                                <div className="mr-chip-row">
                                    {[['madani', 'لوحة مدنية'], ['gold', 'إطار مزخرف'], ['minimal', 'بسيط']].map(([v, label]) => (
                                        <button key={v} className={`mr-btn${headerStyle === v ? ' on' : ''}`}
                                            onClick={() => setSetting('mushaf_header', v)}>{label}</button>
                                    ))}
                                </div>
                                <p className="mr-panel-label">القراءة</p>
                                <div className="mr-chip-row">
                                    <button className={`mr-btn${settings?.keep_awake_reading ? ' on' : ''}`}
                                        onClick={() => setSetting('keep_awake_reading', !settings?.keep_awake_reading)}>
                                        إبقاء الشاشة مستيقظة
                                    </button>
                                    <button className="mr-btn" onClick={() => { setSetting('reading_mode', 'scroll'); setPanel(null); onExit(); }}>
                                        <Rows3 size={14} /> تمرير للأسفل
                                    </button>
                                </div>
                                <p className="mr-panel-label">خط المصحف</p>
                                <p className="mr-panel-text">
                                    {qcfStatus && qcfStatus.complete && qcfStatus.codeV2 && qcfStatus.codeV2.present
                                        ? 'يُعرض المصحف بخطوط QCF V2 الأصلية لكل صفحة (Quran Foundation).'
                                        : qcfStatus && qcfStatus.complete
                                            ? 'خطوط QCF V2 منزّلة، وبيانات code_v2 بانتظار مزامنة Quran Foundation — العرض الحالي بخط DigitalKhatt المدينة.'
                                            : 'العرض الحالي بخط DigitalKhatt المدينة المرفق. خطوط QCF V2 الأصلية تُنزَّل من الإعدادات.'}
                                </p>
                                <div className="mr-chip-row">
                                    <button className="mr-btn" onClick={() => navigate('/settings?tab=mushaf')}>
                                        <BookOpen size={14} /> إعدادات مصحف QCF
                                    </button>
                                </div>
                                <p className="mr-panel-text mr-hints">
                                    السهم الأيسر أو المسافة للصفحة التالية، والأيمن للسابقة، واسحب زاوية الصفحة للتقليب،
                                    وG للفهرس، وCtrl+F للبحث، وF للتركيز، وEsc للخروج. الضغط على آية يحددها ولا يقلب الصفحة.
                                </p>
                            </>) : null}
                            {panel === 'index' ? (<>
                                <div className="mr-jump-row">
                                    <input type="number" min="1" max="604" value={jumpValue} placeholder="رقم الصفحة (١–٦٠٤)"
                                        aria-label="رقم الصفحة" onChange={(e) => setJumpValue(e.target.value)} />
                                    <button className="mr-btn on" onClick={() => { jumpTo(clampPage(Number(jumpValue) || page)); setPanel(null); }}>اذهب</button>
                                </div>
                                <p className="mr-panel-label">السور</p>
                                <div className="mr-index-grid">
                                    {quran.map((s) => (
                                        <button key={s.Number} className={`mr-chip${s.Number === headSurah ? ' on' : ''}`}
                                            onClick={() => { jumpTo(mushaf.surahStartPage(s.Number) || SURAH_START_PAGES[s.Number - 1]); setPanel(null); }}>
                                            {fmt(s.Number)}. {s.Name} · ص {fmt(mushaf.surahStartPage(s.Number) || SURAH_START_PAGES[s.Number - 1])}
                                        </button>
                                    ))}
                                </div>
                                <p className="mr-panel-label">الأجزاء</p>
                                <div className="mr-index-grid">
                                    {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                                        <button key={j} className="mr-chip"
                                            onClick={() => { jumpTo(mushaf.juzStartPage(j) || juzPages(j).start); setPanel(null); }}>
                                            الجزء {fmt(j)} · ص {fmt(mushaf.juzStartPage(j) || juzPages(j).start)}
                                        </button>
                                    ))}
                                </div>
                            </>) : null}
                        </div>
                    </aside>
                ) : null}
            </div>


            {showRails ? (<>
                {design === 'madani-print' ? (<>
                    <div className="mr-rail mr-rail-r">
                        <button type="button" className="card" onClick={() => setPanel('index')}
                            aria-label="فهرس المصحف">
                            <div className="orn" aria-hidden>۞</div>
                            <div className="surah">{railSurahNames}</div>
                            <div className="sub">الجزء {fmt(railJuz)}<br />{railPages}<br />من {fmt(604)} صفحات</div>
                            <div className="orn" aria-hidden>۞</div>
                        </button>
                    </div>
                    <div className="mr-rail mr-rail-l">
                        <div className="card">
                            <div className="sub">تقدم المصحف</div>
                            <div className="big">{arabicNum(railPercent)}٪</div>
                            <div className="bar" role="progressbar" aria-valuenow={railPercent} aria-valuemin="0" aria-valuemax="100" aria-label="تقدم المصحف"><i style={{ width: `${railPercent}%` }} /></div>
                            <div className="sub">{railPercent < 50 ? 'النصف الأول' : 'النصف الثاني'} · علاماتي {fmt(bookmarks.length)}</div>
                            <div className="rail-actions">
                                <button type="button" onClick={() => setPanel('notes')}>ملاحظاتي{notes.length ? ` (${fmt(notes.length)})` : ''}</button>
                                <button type="button" onClick={() => setPanel('search')}>بحث</button>
                            </div>
                        </div>
                    </div>
                </>) : null}
                {design === 'charcoal-night' ? (<>
                    <div className="mr-rail mr-rail-r">
                        <button type="button" className="tool" onClick={() => setPanel('index')}><List size={19} />الفهرس</button>
                        <button type="button" className="tool" onClick={() => setPanel('search')}><Search size={19} />بحث</button>
                        <button type="button" className={`tool${railBookmarked ? ' on' : ''}`}
                            aria-pressed={railBookmarked}
                            onClick={() => railBookmarkAyah && toggleBookmarkFor(railBookmarkAyah.s, railBookmarkAyah.a)}>
                            <Bookmark size={19} />علامة
                        </button>
                        <button type="button" className="tool" onClick={() => setPanel('notes')}><NotebookPen size={19} />ملاحظة</button>
                    </div>
                    <div className="mr-rail mr-rail-l">
                        <button type="button" className="tool" onClick={() => setPanel('index')}>الجزء<b>{arabicNum(railJuz)}</b></button>
                        <div className="tool" role="progressbar" aria-valuenow={railPercent} aria-valuemin="0" aria-valuemax="100" aria-label="تقدم المصحف">
                            <div className="vbar"><i style={{ height: `${railPercent}%` }} /></div>
                            {arabicNum(railPercent)}٪ من المصحف
                        </div>
                    </div>
                </>) : null}
                {design === 'golden-mihrab' ? (<>
                    <div className="mr-rail mr-rail-r">
                        <button type="button" className="medal" onClick={() => setPanel('index')} aria-label="فهرس المصحف">
                            <span>
                                <span className="surah">{railSurahNames}</span>
                                <span className="sub" style={{ display: 'block' }}>الجزء {fmt(railJuz)}<br />{railPages}</span>
                            </span>
                        </button>
                        <button type="button" className="cap" onClick={() => setPanel('notes')}>
                            ۞ علاماتي {fmt(bookmarks.length)} · ملاحظاتي{notes.length ? ` ${fmt(notes.length)}` : ''} ۞
                        </button>
                    </div>
                    <div className="mr-rail mr-rail-l">
                        <button type="button" className="ring" onClick={() => setPanel('index')}
                            style={{ background: `conic-gradient(#E7C46A 0 ${railPercent}%, rgba(231,196,106,.18) ${railPercent}% 100%)` }}
                            role="progressbar" aria-valuenow={railPercent} aria-valuemin="0" aria-valuemax="100" aria-label="تقدم المصحف">
                            <i>{arabicNum(railPercent)}٪</i>
                        </button>
                        <div className="cap">تقدم المصحف · {fmt(604)} صفحات</div>
                    </div>
                </>) : null}
                {design === 'glass-focus' ? (<>
                    <div className="mr-rail mr-rail-r">
                        <button type="button" className="gchip" onClick={() => setPanel('index')} aria-label="فهرس المصحف">
                            <span>الجزء</span>
                            <b>{arabicNum(railJuz)}</b>
                            <span>{railSurahNames}</span>
                        </button>
                    </div>
                    <div className="mr-rail mr-rail-l">
                        <button type="button" className="gchip" onClick={() => setPanel('notes')} aria-label="ملاحظاتي">
                            <span>تقدم المصحف</span>
                            <b>{arabicNum(railPercent)}٪</b>
                            <span className="bar" role="progressbar" aria-valuenow={railPercent} aria-valuemin="0" aria-valuemax="100" aria-label="تقدم المصحف"><i style={{ width: `${railPercent}%` }} /></span>
                            <span>{railPages} من {fmt(604)}</span>
                        </button>
                    </div>
                </>) : null}
            </>) : null}

            {colorOpen ? (
                <div className="mr-color-overlay" onClick={() => setColorOpen(false)}>
                    <div className="mr-color-sheet" role="dialog" aria-label="تصميم ولون وخلفية المصحف"
                        onClick={(e) => e.stopPropagation()}>
                        <div className="mr-color-head">
                            <h3>تصميم ولون وخلفية المصحف</h3>
                            <button className="mr-color-close" aria-label="إغلاق"
                                onClick={() => setColorOpen(false)}><X size={16} /></button>
                        </div>
                        <p className="mr-panel-label">تصميم عرض المصحف — الشكل والتخطيط بس، والمعاينة بلونك الحالي</p>
                        <MushafDesignPicker value={design} color={tint}
                            onPick={pickDesign} />
                        <p className="mr-panel-label">لون المصحف — كل الألوان الخمسة مع أي تصميم</p>
                        <MushafColorPicker tint={tint}
                            onPick={(v) => { setSetting('mushaf_color', v); pokeChrome(); }} />
                        <p className="mr-panel-label">خلفية المصحف — المشهد حوالين الكتاب</p>
                        <MushafBackgroundPicker bg={mushafBg}
                            onPick={(v) => { pickBg(v); pokeChrome(); }} />
                    </div>
                </div>
            ) : null}

            {selected ? (
                <div className="mr-pill" role="toolbar" aria-label="أدوات الآية">
                    <span className="mr-pill-ref">
                        {selectedRange && selectedRange.length > 1
                            ? rangeLabel(selectedRange, (sn) => `سورة ${surahName(quran, sn)}`)
                            : selRef}
                    </span>
                    <button className="mr-pill-play" title="تشغيل المحدد فقط"
                        aria-label="تشغيل المحدد فقط" onClick={playAyah}>
                        <Play size={16} /> {selectedRange && selectedRange.length > 1 ? 'تشغيل المحدد' : 'تشغيل الآية'}
                    </button>
                    <button title="التلاوة: النطاق والتكرار والسرعة والقراء والتنزيل"
                        aria-label="إعدادات التلاوة" className={panel === 'audio' ? 'on' : ''}
                        onClick={() => setPanel(panel === 'audio' ? null : 'audio')}>
                        <Headphones size={18} />
                    </button>
                    <button title="التفسير" aria-label="التفسير" onClick={openTafsir}><BookOpenText size={18} /></button>
                    <button title="علامة" aria-label="علامة" className={isBookmarked ? 'on' : ''} onClick={toggleBookmark}><Bookmark size={18} /></button>
                    <button title="ملاحظة" aria-label="ملاحظة" onClick={() => { setNoteDraft(getNote(selected.s, selected.a)?.text || ''); setPanel('note'); }}><NotebookPen size={18} /></button>
                    <button title="نسخ" aria-label="نسخ" onClick={copyAyah}><Copy size={18} /></button>
                    <button title="مشاركة" aria-label="مشاركة" onClick={shareAyah}><Share2 size={18} /></button>
                    <span className="mr-pill-sep" />
                    <button title="إغلاق" aria-label="إغلاق" onClick={() => { setSelected(null); setSelectedRange(null); }}><X size={16} /></button>
                </div>
            ) : null}

            <div className="mr-bar bottom">
                <button className="mr-btn" disabled={headPage <= 1} onClick={() => goSpread(-1)}>
                    <ChevronRight size={15} /> السابقة
                </button>
                <div className="mr-slider-wrap">
                    {sliderPreview ? (
                        <span className="mr-slider-bubble">
                            سورة {surahName(quran, (mushaf.ayatOnPage(sliderPreview)[0] || [1])[0])} · ص {fmt(sliderPreview)}
                        </span>
                    ) : null}
                    <input className="mr-slider" type="range" min="1" max="604" value={headPage} dir="rtl"
                        aria-label="التنقل بين الصفحات"
                        onInput={(e) => setSliderPreview(Number(e.target.value))}
                        onChange={(e) => { jumpTo(Number(e.target.value)); setSliderPreview(null); }}
                        onBlur={() => setSliderPreview(null)} />
                </div>
                <span className="mr-bar-page">
                    {mode === 'spread' ? `${fmt(spread.right)}–${fmt(spread.left)}` : fmt(page)} / {fmt(604)}
                </span>
                <button className="mr-btn" disabled={mode === 'spread' ? spread.left >= 604 : page >= 604} onClick={() => goSpread(1)}>
                    التالية <ChevronLeft size={15} />
                </button>
            </div>
        </div>
    );
}


/* ---------------- scroll mode (option / fallback) ---------------- */
function QuranSurahScroll({ surahNo, quran }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const [showEn, setShowEn] = useState(false);
    const [copied, setCopied] = useState(false);
    const surah = quran.find((s) => s.Number === surahNo);
    const verses = useMemo(() => (surah ? versesOf(surah) : []), [surah]);
    const fontSize = Number(settings?.font_size_quran) || 30;
    const a11y = normalizeAccessibility(settings || {});
    const [autoScroll, setAutoScroll] = useState(false);
    useEffect(() => { setAutoScroll(a11y.autoScroll); }, [a11y.autoScroll, surahNo]);
    useEffect(() => {
        if (!autoScroll) return undefined;
        const scroller = document.querySelector('.content');
        if (!scroller) return undefined;
        let raf = 0;
        let last = performance.now();
        const step = (t) => {
            const dt = (t - last) / 1000;
            last = t;
            scroller.scrollTop += autoScrollPxPerSec(a11y.autoScrollSpeed) * dt;
            if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
                setAutoScroll(false);
                return;
            }
            raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [autoScroll, a11y.autoScrollSpeed]);
    if (!surah || !verses.length) {
        return <div className="page"><EmptyState icon="search" title="السورة غير متوفرة" /></div>;
    }
    const showBasmalah = surah.Number !== 1 && surah.Number !== 9;
    const basmala = ayahText(quran, 1, 1);
    const copySurah = async () => {
        const text = `${surah.Name}\n${showBasmalah ? basmala + '\n' : ''}${verses.map((v) => `${v.ar} ۝${arabicNum(v.id)}`).join('\n')}`;
        const ok = await copyText(text);
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
        else toast('تعذر النسخ', 'err');
    };
    const zoom = (d) => setSetting('font_size_quran', Math.min(64, Math.max(18, fontSize + d)));
    const prev = surah.Number > 1 ? quran.find((s) => s.Number === surah.Number - 1) : null;
    const next = surah.Number < 114 ? quran.find((s) => s.Number === surah.Number + 1) : null;
    return (
        <div className="page">
            <div className="row-between mb-16" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/quran')}><ChevronRight size={14} /> السور</button>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setSetting('reading_mode', 'flip')}><BookOpen size={14} /> تقليب الصفحات</button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(-4)} title="تصغير الخط"><ZoomOut size={15} /></button>
                    <button className="btn btn-icon btn-ghost" onClick={() => zoom(4)} title="تكبير الخط"><ZoomIn size={15} /></button>
                    <button className={`btn btn-ghost btn-sm ${showEn ? 'text-gold' : ''}`} onClick={() => setShowEn(!showEn)}><Languages size={14} /> ترجمة</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/khatmah')}><BookOpenCheck size={14} /> الختمة / الورد</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tafseer/' + surah.Number)}><BookOpenText size={14} /> التفسير</button>
                    <button className={`btn btn-ghost btn-sm ${autoScroll ? 'text-gold' : ''}`}
                        aria-pressed={autoScroll} onClick={() => setAutoScroll(!autoScroll)}>
                        {autoScroll ? <Pause size={14} /> : <Play size={14} />} تمرير تلقائي
                    </button>
                    <label className="row" style={{ gap: 6, fontSize: 12, fontWeight: 800 }}>
                        السرعة
                        <input type="range" min="1" max="10" step="1" value={a11y.autoScrollSpeed}
                            aria-label="سرعة التمرير التلقائي"
                            onChange={(e) => setSetting('reading_auto_scroll_speed', Number(e.target.value))} />
                    </label>
                    <button className={`btn btn-ghost btn-sm ${copied ? 'text-gold' : ''}`} onClick={copySurah}>
                        {copied ? <Check size={14} /> : <Copy size={14} />} نسخ
                    </button>
                </div>
            </div>
            <div className="mushaf-header fade-in">
                <div className="mushaf-title ayah-font">{surah.Name}</div>
                <div className="mushaf-title-en">{surah.Name_Translation}</div>
                <div className="row wrap mt-8" style={{ justifyContent: 'center', gap: 6 }}>
                    <span className="chip" style={{ fontSize: 11 }}>ترتيبها {arabicNum(surah.Number)}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{surah.Descent}</span>
                    <span className="chip" style={{ fontSize: 11 }}>{arabicNum(surah.Number_Verses || 0)} آية</span>
                </div>
            </div>
            <div className="mushaf-card fade-in">
                {showBasmalah ? <div className="mushaf-basmalah ayah-font">{basmala}</div> : null}
                <div className="mushaf-text" style={{ fontSize }}>
                    {verses.map((v) => (
                        <span key={v.id}>
                            <span className="mushaf-ayah" lang="ar" dir="rtl">{v.ar}</span>
                            <span className="mushaf-aya-end-wrap">
                                <span className="mushaf-aya-end">۝</span>
                                <span className="mushaf-aya-num">{arabicNum(v.id)}</span>
                            </span>
                            {' '}
                        </span>
                    ))}
                </div>
                {showEn ? (
                    <div className="mushaf-en" style={{ fontSize: Math.max(13, fontSize * 0.55) }}>
                        {verses.map((v) => (
                            <p key={v.id} style={{ marginBottom: 8 }}>
                                <span className="text-gold" style={{ fontWeight: 800, fontSize: '0.85em' }}>{arabicNum(v.id)}.</span> {v.en}
                            </p>
                        ))}
                    </div>
                ) : null}
            </div>
            <div className="row mt-16" style={{ justifyContent: 'center', gap: 10 }}>
                {prev ? <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number - 1))}><ChevronRight size={15} /> {prev.Name}</button> : null}
                {next ? <button className="btn btn-ghost" onClick={() => navigate('/quran/' + (surah.Number + 1))}>{next.Name} <ChevronLeft size={15} /></button> : null}
            </div>
        </div>
    );
}

/* ---------------- index + routing ---------------- */
export default function QuranPage({ surah }) {
    const { settings } = useSettings();
    const route = useRoute();
    const [quran, setQuran] = useState(null);
    const [q, setQ] = useState('');
    const [indexTab, setIndexTab] = useState('surah');
    const [loading, setLoading] = useState(true);
    const [jump, setJump] = useState('');

    useEffect(() => {
        bridge.data('quran')
            .then((d) => { setQuran(d); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل المصحف…</span></div>;
    }
    if (!quran) return <div className="page"><EmptyState icon="search" title="المصحف غير متوفر" /></div>;

    const readingMode = settings?.reading_mode === 'scroll' ? 'scroll' : 'flip';
    const wirdMode = route.query?.wird === '1';
    const pageParam = route.query?.page ? clampPage(Number(route.query.page)) : null;

    if (readingMode === 'flip' && (surah || pageParam || wirdMode)) {
        let initial = pageParam;
        if (!initial && wirdMode) {
            const st = loadState();
            const w = st.plan ? todaysWird(st.plan) : null;
            initial = w && !w.done ? w.start : loadReaderState().page;
        }
        if (!initial && surah) initial = SURAH_START_PAGES[surah - 1] || 1;
        return (
            <MushafReader
                key={`${surah || ''}-${pageParam || ''}-${wirdMode ? 'wird' : ''}`}
                quran={quran} initialPage={initial || 1} wirdMode={wirdMode}
                onExit={() => navigate('/quran')}
            />
        );
    }
    if (surah) return <QuranSurahScroll surahNo={surah} quran={quran} />;

    const f = q.trim();
    const list = quran.filter((s) => !f || s.Name.includes(f) || (s.Name_Translation || '').toLowerCase().includes(f.toLowerCase()));
    const last = loadReaderState();

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenCheck size={24} color="var(--accent)" /> المصحف الشريف</h1>
                <p className="page-sub">مصحف المدينة النبوية — ٦٠٤ صفحات كما في المطبوع، بالرسم العثماني</p>
            </div>

            <div className="card card-hover mb-16" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <BookOpen size={22} color="var(--gold)" />
                <div className="grow">
                    <div style={{ fontWeight: 900 }}>متابعة القراءة</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                        آخر موضع: سورة {surahName(quran, last.surah || 1)} · صفحة {fmt(last.page || 1)}
                    </div>
                </div>
                <button className="btn btn-gold" onClick={() => navigate(`/quran?page=${clampPage(last.page || 1)}`)}>افتح المصحف</button>
                <button className="btn btn-ghost" onClick={() => navigate('/quran?page=1')}>من البداية</button>
            </div>

            {(() => {
                const kh = loadState();
                const khWird = kh.plan ? todaysWird(kh.plan) : null;
                return (
                    <div className="card card-hover mb-16" role="link" tabIndex={0} title="افتح صفحة الختمة المفصلة"
                        style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', cursor: 'pointer' }}
                        onClick={(e) => { if (!e.target.closest('button')) navigate('/khatmah'); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') navigate('/khatmah'); }}>
                        <BookOpenCheck size={22} color="var(--gold)" />
                        <div className="grow">
                            <div style={{ fontWeight: 900 }}>الختمة والورد اليومي</div>
                            <div className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                                {kh.plan && khWird && !khWird.done
                                    ? `${kh.plan.name} — ورد اليوم من صفحة ${fmt(khWird.start)} إلى صفحة ${fmt(khWird.end)}`
                                    : kh.plan
                                        ? `${kh.plan.name} — مكتملة، ابدأ ختمة جديدة`
                                        : 'لا ختمة نشطة بعد — ابدأ ختمتك وتابع وردك كل يوم'}
                            </div>
                        </div>
                        {kh.plan && khWird && !khWird.done ? (
                            <button className="btn btn-gold" onClick={() => navigate(`/quran/${surahOfPage(khWird.start)}?wird=1`)}>اقرأ ورد اليوم</button>
                        ) : null}
                        <button className="btn btn-ghost" onClick={() => navigate('/khatmah')}>صفحة الختمة</button>
                    </div>
                );
            })()}

            <div className="row mb-16" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="seg" role="tablist" aria-label="فهرس المصحف">
                    <button className={indexTab === 'surah' ? 'on' : ''} onClick={() => setIndexTab('surah')}>السور (114)</button>
                    <button className={indexTab === 'juz' ? 'on' : ''} onClick={() => setIndexTab('juz')}>الأجزاء (30)</button>
                </span>
                <span className="row" style={{ gap: 6 }}>
                    <input className="input" type="number" min="1" max="604" value={jump} placeholder="صفحة…"
                        style={{ width: 110 }} onChange={(e) => setJump(e.target.value)} />
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/quran?page=${clampPage(Number(jump) || 1)}`)}>اذهب لصفحة</button>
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
                                        {s.Name_Translation} · {s.Descent} · {s.Number_Verses} آية · ص {fmt(SURAH_START_PAGES[s.Number - 1])}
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
                            <button key={j} className="card card-hover" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate(`/quran?page=${r.start}`)}>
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
