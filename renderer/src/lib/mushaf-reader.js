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

/**
 * Sizing per plan 3.3. availW/availH = stage box (chrome space already
 * reserved by layout). At least 24px around the book.
 */
export function bookSize({ availW, availH, mode }) {
    const w = Math.max(0, availW - 48);
    const h = Math.max(0, availH - 48);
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
