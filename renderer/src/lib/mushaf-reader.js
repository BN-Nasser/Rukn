// Premium mushaf reader — pure logic (no React, no DOM).
// Plan: finely printed mushaf, fixed-aspect page scaled as one unit,
// two-page RTL spread by default, real 3D leaf turn.
// Quranic text is never touched here; this module only does geometry,
// pairing, motion state and input mapping.

export const PAGE_COUNT = 604;
export const PAGE_ASPECT = 0.70; // width / height, tuned vs printed page (plan start 0.65)
export const SPREAD_MIN_PAGE_WIDTH = 420;
export const TURN_MS = 450;
export const TURN_EASING = 'cubic-bezier(0.3, 0.1, 0.2, 1)';
export const SINGLE_MS = 220;
export const JUMP_MS = 180;
export const DRAG_COMMIT = 0.35;
export const FLICK_VELOCITY = 0.45; // px/ms

export const READER_THEMES = {
    dark: {
        appBg: '#07120F', pageBg: '#0F1C18', ink: '#F1E9D2',
        gold: '#C9A45C', highlight: 'rgba(201,164,92,.18)',
    },
    sepia: {
        appBg: '#D9CCAD', pageBg: '#F6ECD2', ink: '#2B2113',
        gold: '#9C7A32', highlight: 'rgba(156,122,50,.22)',
    },
    white: { // plan "light"
        appBg: '#E9E6DF', pageBg: '#FDFBF5', ink: '#1A1A1A',
        gold: '#A8843A', highlight: 'rgba(168,132,58,.16)',
    },
    olive: { // existing Rukn extra, mapped onto the same token shape
        appBg: '#C9CFB2', pageBg: '#EEF0DC', ink: '#26331A',
        gold: '#7D8C3F', highlight: 'rgba(125,140,63,.22)',
    },
};

export const VIEW_MODES = ['auto', 'single', 'spread'];
export function normalizeViewMode(v) {
    const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
    return VIEW_MODES.includes(s) ? s : 'auto';
}

const clampPage = (p) => Math.min(PAGE_COUNT, Math.max(1, Math.trunc(Number(p)) || 1));

/** Spread containing page: odd right, even left. 1->{1,2} 2->{1,2} 604->{603,604} */
export function spreadOf(page) {
    const p = clampPage(page);
    const right = p % 2 === 1 ? p : p - 1;
    return { right, left: Math.min(PAGE_COUNT, right + 1) };
}

/** Page kept when switching spread -> single. */
export function singlePageFromSpread(spread, selectedPage) {
    if (selectedPage && (selectedPage === spread.right || selectedPage === spread.left)) {
        return selectedPage;
    }
    return spread.right;
}

/* Scene frame kept around the book inside the stage. The top/bottom
 * bars already sit in the scene above/below the stage, so a slim
 * vertical frame lets the (height-bound) spread grow and eats the
 * side voids, while 16px horizontally still clears the page-stack
 * edges (<=6px) and the book shadow. No transform scaling: the
 * rendered book is exactly bookWidth x pageHeight, so pointer
 * geometry (corners, margins, drag) matches what is on screen. */
export const BOOK_FRAME_X = 16;
export const BOOK_FRAME_Y = 12;

/**
 * Sizing per plan 3.3. availW/availH = stage box (chrome space already
 * reserved by layout). At least BOOK_FRAME_X/Y around the book.
 */
export function bookSize({ availW, availH, mode }) {
    const w = Math.max(0, availW - BOOK_FRAME_X * 2);
    const h = Math.max(0, availH - BOOK_FRAME_Y * 2);
    const pages = mode === 'spread' ? 2 : 1;
    const maxPageWidth = w / pages;
    const pageHeight = Math.min(h, maxPageWidth / PAGE_ASPECT);
    const pageWidth = pageHeight * PAGE_ASPECT;
    return { pageWidth, pageHeight, bookWidth: pageWidth * pages, pages };
}

/** Resolve effective mode: user setting + whether spread page >= 420px. */
export function resolveMode({ setting, availW, availH, isMobile }) {
    const s = normalizeViewMode(setting);
    if (s === 'single') return 'single';
    const spread = bookSize({ availW, availH, mode: 'spread' });
    const fits = spread.pageWidth >= SPREAD_MIN_PAGE_WIDTH;
    if (s === 'spread') return fits || !isMobile ? 'spread' : 'single';
    return fits ? 'spread' : 'single'; // auto
}

/**
 * Leaf-turn descriptor. dir=+1 next (RTL): left leaf 2k lifts, front=2k,
 * back=2k+1, revealed left=2k+2, lands right. dir=-1 mirror.
 * Returns null at the ends.
 */
export function leafTurn(spread, dir) {
    if (dir > 0) {
        if (spread.left >= PAGE_COUNT) return null;
        return {
            dir: 1, front: spread.left, back: spread.left + 1,
            revealed: Math.min(PAGE_COUNT, spread.left + 2),
            staticRight: spread.right, target: spreadOf(spread.left + 1),
        };
    }
    if (spread.right <= 1) return null;
    return {
        dir: -1, front: spread.right, back: spread.right - 1,
        revealed: spread.right - 2,
        staticLeft: spread.left, target: spreadOf(spread.right - 1),
    };
}

/** Rotation (deg) of the leaf at progress 0..1. Next: 0 -> +180 (rightward
 *  around spine when leaf is positioned on the left half, origin right edge
 *  in physical terms handled by CSS); sign encodes direction for tests. */
export function leafAngle(dir, progress) {
    const p = Math.min(1, Math.max(0, progress));
    return dir > 0 ? 180 * p : -180 * p;
}

/** Shadow/light strength: strongest mid-turn. */
export function turnShade(progress) {
    const p = Math.min(1, Math.max(0, progress));
    return Math.sin(p * Math.PI);
}

/** Drag release decision: past 35% or fast flick completes. */
export function dragCommits(progress, velocityPxMs) {
    return progress > DRAG_COMMIT || Math.abs(velocityPxMs) > FLICK_VELOCITY;
}

/**
 * Turn state machine: idle -> turning(progress) -> idle.
 * New input during a turn finishes it instantly, never queues.
 */
export function createTurnMachine() {
    let state = { phase: 'idle', turn: null, progress: 0 };
    return {
        get state() { return state; },
        start(turn) {
            if (state.phase === 'turning') {
                const done = state.turn;
                state = { phase: 'turning', turn, progress: 0 };
                return { finished: done, started: turn };
            }
            state = { phase: 'turning', turn, progress: 0 };
            return { finished: null, started: turn };
        },
        setProgress(p) {
            if (state.phase === 'turning') {
                state = { ...state, progress: Math.min(1, Math.max(0, p)) };
            }
            return state.progress;
        },
        finish() {
            const done = state.phase === 'turning' ? state.turn : null;
            state = { phase: 'idle', turn: null, progress: 0 };
            return done;
        },
        cancel() { // spring back: no page change
            state = { phase: 'idle', turn: null, progress: 0 };
            return null;
        },
    };
}

/** Keyboard map per plan 3.6. Returns action or null. */
export function keyAction(e) {
    if (!e) return null;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 'f' || e.key === 'F')) return 'search';
    if (mod || e.altKey) return null;
    switch (e.key) {
        case 'ArrowLeft': case 'PageDown': return 'next';
        case 'ArrowRight': case 'PageUp': return 'prev';
        case ' ': return e.shiftKey ? 'prev' : 'next';
        case 'Home': return 'first';
        case 'End': return 'last';
        case 'g': case 'G': return 'goto';
        case 'f': case 'F': return 'focus';
        case 'Escape': return 'escape';
        default: return null;
    }
}

/** Margin click: left outer margin = next, right outer = prev (RTL). */
export function marginAction(x, width) {
    if (x < width * 0.08) return 'next';
    if (x > width * 0.92) return 'prev';
    return null;
}

/** Pages to keep ready: current spread +- 1 spread (single: page +-2). */
export function pageWindow(page, mode) {
    const out = new Set();
    if (mode === 'spread') {
        const s = spreadOf(page);
        for (const p of [s.right - 2, s.right - 1, s.right, s.left, s.left + 1, s.left + 2]) {
            if (p >= 1 && p <= PAGE_COUNT) out.add(p);
        }
    } else {
        for (let p = page - 2; p <= page + 2; p++) {
            if (p >= 1 && p <= PAGE_COUNT) out.add(p);
        }
    }
    return [...out].sort((a, b) => a - b);
}

/** Stack-edge thickness (px, 0..3 lines) from reading progress. */
export function stackEdges(page, side) {
    const progress = clampPage(page) / PAGE_COUNT;
    // right stack (pages already read, RTL book) grows; left shrinks
    const frac = side === 'right' ? progress : 1 - progress;
    return Math.round(frac * 3);
}

/* ---------------- measured line justification ----------------
 * Licence-clear substitute for QCF per-page glyph fonts: the bundled
 * DigitalKhatt Madina words are measured (canvas, in the component) and one
 * font scale is solved per facing spread so the widest justified line
 * fills the text frame; every other full line is then stretched
 * edge-to-edge with flex space-between, like the printed Madani page.
 * Short lines and genuinely short surah-ending lines stay centred.
 * Quranic text is only measured here, never altered.
 *
 * Units: widths are in em of the base line font. The text frame is
 * 100cqw wide (cqw resolves against the page content box) and the
 * base font is 4.42cqw (5.55cqw on the Fatiha/Baqarah opening), so
 * the frame is 100/4.42 em wide at scale 1. Keep in sync with
 * .mr-line in theme.css. */
export const MUSHAF_BASE_FONT_CQW = 4.42;
export const MUSHAF_SPECIAL_FONT_CQW = 5.55;
export const MUSHAF_MIN_GAP_EM = 0.16; // smallest word gap on a justified line
export const MUSHAF_CENTER_GAP_EM = 0.18;
export const MUSHAF_FIT_MIN = 0.92;
export const MUSHAF_FIT_MAX = 1.32;
const AYAH_MARKER_EM = 1.22; // .mr-end box, in line-font em
const AR_DIGITS_RE = /^[٠-٩]+$/;
// Vertical budget of .mr-lines in cqw (fixed page aspect, so constant):
// page height 142.9 page-cqw minus padding/head/foot, expressed in
// text-frame cqw. Header plaque height is one layout slot (~10cqw).
const LINES_BUDGET_CQW = 141;
const PLAQUE_CQW = 10.2;
const MINIMAL_HEAD_CQW = 7.2;
// Effective line box: Quran Uthmani ascent/descent make the flex
// line ~1.68em tall even at line-height 1.55 (measured in DOM).
const LINE_HEIGHT = 1.68;
// A line whose natural width is under this share of the frame is a
// short line: centred, or space-between would open cavernous gaps
// (e.g. p.604 "يوسوس في صدور الناس", 5 tokens, 2.3em gaps).
const SHORT_LINE_RATIO = 0.62;

function lineNaturalEm(line, tokenWidthEm) {
    let sum = 0;
    for (const t of line) sum += AR_DIGITS_RE.test(t.t) ? AYAH_MARKER_EM : tokenWidthEm(t.t);
    return sum;
}

/* Which lines end a surah: the next line on the page starts another
 * surah, or the page itself ends the surah (caller checks next page). */
function surahEndingLines(lines, pageEndsSurah) {
    return lines.map((line, i) => {
        const next = lines[i + 1];
        if (next) return Boolean(line[0] && next[0] && next[0].s !== line[0].s);
        return Boolean(pageEndsSurah);
    });
}

/**
 * Solve the fit for a facing spread (1 or 2 pages).
 * pages: [{ lines, special, pageEndsSurah, surahStarts }]
 *   lines = qcf-lines token rows [{t,s,a}]; surahStarts = how many
 *   surah headers (+basmalas, except 1/9 handled by caller count in
 *   `basmalas`) occupy slots on the page.
 * tokenWidthEm(text) -> measured word width in base-font em.
 * Returns [{ scale, centered: boolean[] }] aligned with `pages`.
 * One shared scale for the spread, like print: the denser page wins.
 */
export function mushafSpreadFit({ pages, headerStyle = 'madani', tokenWidthEm }) {
    const prepared = (pages || []).map((pg) => {
        const lines = Array.isArray(pg.lines) ? pg.lines : [];
        const baseCqw = pg.special ? MUSHAF_SPECIAL_FONT_CQW : MUSHAF_BASE_FONT_CQW;
        const frameEm = 100 / baseCqw;
        const endings = surahEndingLines(lines, pg.pageEndsSurah);
        const natural = lines.map((line) => lineNaturalEm(line, tokenWidthEm));
        return { ...pg, lines, baseCqw, frameEm, endings, natural };
    });

    let scale = MUSHAF_FIT_MAX;
    for (const pg of prepared) {
        // Widest line that must justify (not special-centred, not tiny):
        // surah-ending lines only drive the scale if they are near-full.
        let widest = 0;
        pg.lines.forEach((line, i) => {
            if (pg.special || line.length <= 3) return;
            const withGap = (pg.natural[i] + Math.max(0, line.length - 1) * MUSHAF_MIN_GAP_EM) / pg.frameEm;
            if (withGap < 0.5) return; // short line: centred, never drives scale
            if (pg.endings[i] && withGap < 0.8) return; // short ending: centred
            widest = Math.max(widest, withGap);
        });
        if (pg.special) {
            // Opening pages are centred in print; size them so the
            // widest centred line (with its centre gaps) nearly fills.
            pg.lines.forEach((line, i) => {
                const withGap = (pg.natural[i] + Math.max(0, line.length - 1) * MUSHAF_CENTER_GAP_EM) / pg.frameEm;
                widest = Math.max(widest, withGap);
            });
            if (widest > 0) scale = Math.min(scale, 0.97 / widest);
        } else if (widest > 0) {
            scale = Math.min(scale, 0.995 / widest);
        }
        // Vertical cap: scaled text slots + fixed header slots must fit.
        const heads = pg.surahStarts || 0;
        const basmalas = pg.basmalas || 0;
        const headCqw = headerStyle === 'minimal' ? MINIMAL_HEAD_CQW : PLAQUE_CQW;
        const textSlots = pg.lines.length + basmalas;
        if (textSlots > 0) {
            const cap = (LINES_BUDGET_CQW - heads * headCqw) / (textSlots * pg.baseCqw * LINE_HEIGHT);
            scale = Math.min(scale, cap);
        }
    }
    scale = Math.min(MUSHAF_FIT_MAX, Math.max(MUSHAF_FIT_MIN, scale));

    return prepared.map((pg) => ({
        scale,
        centered: pg.lines.map((line, i) => {
            if (pg.special || line.length <= 3) return true;
            if (pg.natural[i] * scale / pg.frameEm < SHORT_LINE_RATIO) return true;
            // Few-token lines can be wide yet still gap cavernously
            // when stretched (p.205 line 1: 4 long words, 2em gaps).
            const avgGap = (pg.frameEm / scale - pg.natural[i]) / Math.max(1, line.length - 1);
            if (avgGap > 0.95) return true;
            if (!pg.endings[i]) return false;
            // Centre a surah-ending line only when it is genuinely
            // short at the solved scale; full endings justify to the
            // frame edges like every other printed line.
            const total = (pg.natural[i] + Math.max(0, line.length - 1) * MUSHAF_CENTER_GAP_EM)
                * scale / pg.frameEm;
            return total < 0.88;
        }),
    }));
}

/**
 * Basmala text from the qcf-lines tokens themselves (page 1, ayah
 * 1:1, ayah-end digit token dropped) — the same tokens, in the same
 * order, that the mushaf page renders. Returns '' when the token
 * data is not loaded yet. Text is joined, never altered.
 */
export function basmalaFromTokens(lines) {
    const page1 = lines && Array.isArray(lines['1']) ? lines['1'] : [];
    const words = page1.flat()
        .filter((t) => t && t.s === 1 && t.a === 1 && !AR_DIGITS_RE.test(t.t))
        .map((t) => t.t);
    return words.join(' ');
}
