/* Adhkar reader counter — pure state machine, no imports, testable in node.
 * Rukn 1.1.5: one dhikr on screen at a time; each tap counts once; when the
 * repeat count is reached the reader auto-advances to the next dhikr; after
 * the last dhikr the reader is done and offers a restart. */

export function createReaderState(items) {
    return { index: 0, count: 0, done: !(items && items.length) };
}

export function restartReader(items) {
    return createReaderState(items);
}

function repetitionOf(item) {
    const r = Number(item && item.repetition);
    return Number.isFinite(r) && r > 0 ? Math.floor(r) : 1;
}

/**
 * One count tap. Returns the next state; the input state is not mutated.
 * - count < repetition: count + 1 on the same dhikr.
 * - count reaches repetition: advance to the next dhikr (count 0).
 * - last dhikr completed: done (index stays on the last item).
 * - already done: unchanged.
 */
export function tapReader(state, items) {
    if (!state || state.done) return state;
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { ...state, done: true };
    const idx = Math.min(Math.max(0, state.index || 0), list.length - 1);
    const rep = repetitionOf(list[idx]);
    const count = (Number(state.count) || 0) + 1;
    if (count < rep) return { index: idx, count, done: false };
    const next = idx + 1;
    if (next >= list.length) return { index: idx, count: rep, done: true };
    return { index: next, count: 0, done: false };
}

/** { current, total } progress for the "X / Y" indicator (1-based). */
export function readerProgress(state, items) {
    const total = Array.isArray(items) ? items.length : 0;
    if (!total) return { current: 0, total: 0 };
    if (state && state.done) return { current: total, total };
    return { current: Math.min((Number(state && state.index) || 0) + 1, total), total };
}

/** Repetition count of the dhikr currently shown. */
export function currentRepetition(state, items) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return 1;
    const idx = Math.min(Math.max(0, (state && state.index) || 0), list.length - 1);
    return repetitionOf(list[idx]);
}

/* ---------- customizable counter inputs ---------- */

export const COUNT_INPUT_KINDS = ['mouse', 'space', 'enter'];

export const COUNT_INPUT_LABELS = {
    mouse: 'النقر بالماوس',
    space: 'مسطرة المسافة (Space)',
    enter: 'زر Enter',
};

/**
 * Normalize the stored { mouse, space, enter } map. Missing keys default
 * to ON; anything else is coerced to boolean. A missing value = all on.
 */
export function normalizeCountInputs(value) {
    const src = value && typeof value === 'object' ? value : {};
    return {
        mouse: src.mouse !== false,
        space: src.space !== false,
        enter: src.enter !== false,
    };
}

/** Is this counter input enabled? Defaults to true for every kind. */
export function isCountInputEnabled(inputs, kind) {
    if (!COUNT_INPUT_KINDS.includes(kind)) return false;
    return normalizeCountInputs(inputs)[kind] === true;
}

/* ---------- Arabic repeat-count words ("ثلاث مرات") ---------- */

const REPEAT_WORDS = {
    1: 'مرة واحدة',
    2: 'مرتان',
    3: 'ثلاث مرات',
    4: 'أربع مرات',
    5: 'خمس مرات',
    6: 'ست مرات',
    7: 'سبع مرات',
    8: 'ثماني مرات',
    9: 'تسع مرات',
    10: 'عشر مرات',
    11: 'إحدى عشرة مرة',
    12: 'اثنتا عشرة مرة',
    13: 'ثلاث عشرة مرة',
    14: 'أربع عشرة مرة',
    15: 'خمس عشرة مرة',
    20: 'عشرون مرة',
    25: 'خمس وعشرون مرة',
    30: 'ثلاثون مرة',
    33: 'ثلاث وثلاثون مرة',
    40: 'أربعون مرة',
    50: 'خمسون مرة',
    100: 'مئة مرة',
};

/** "ثلاث مرات" for a repeat count; falls back to "N مرة". */
export function arabicRepeatWord(n) {
    const v = Math.floor(Number(n) || 1);
    return REPEAT_WORDS[v] || `${v} مرة`;
}
