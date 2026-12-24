/* Reorderable / hideable home cards (Stage 5 §5.12): stored in
 * settings.home_layout so the backup carries it; applied in the same
 * order on desktop and mobile. Pure reducer: unknown ids dropped, a
 * missing card appended at the end, reset restores the default. */

/* Desktop widgets moved to Settings (home critique): the home page is
 * daily worship only — wird, day card, browse. A stored layout that
 * still lists 'widgets' drops it as unknown in normalizeHomeLayout. */
export const HOME_CARDS = [
    { id: 'wird', label: 'الورد والختمة' },
    { id: 'day', label: 'بطاقة اليوم' },
    { id: 'browse', label: 'تصفح التطبيق' },
];
export const DEFAULT_HOME_LAYOUT = {
    order: HOME_CARDS.map((c) => c.id),
    hidden: [],
};

const KNOWN = new Set(HOME_CARDS.map((c) => c.id));

export function normalizeHomeLayout(raw) {
    const order = [];
    const seen = new Set();
    for (const id of (raw && Array.isArray(raw.order) ? raw.order : [])) {
        if (KNOWN.has(id) && !seen.has(id)) { seen.add(id); order.push(id); }
    }
    for (const c of HOME_CARDS) if (!seen.has(c.id)) order.push(c.id);
    const hidden = [...new Set((raw && Array.isArray(raw.hidden) ? raw.hidden : []).filter((id) => KNOWN.has(id)))];
    /* never hide everything: if all hidden, show all (reset-like) */
    return { order, hidden: hidden.length >= HOME_CARDS.length ? [] : hidden };
}

export function visibleHomeCards(raw) {
    const layout = normalizeHomeLayout(raw);
    return layout.order.filter((id) => !layout.hidden.includes(id));
}

/* Reducer actions: {type:'move', id, toIndex} | {type:'moveBy', id, delta}
 * | {type:'toggleHidden', id} | {type:'reset'} */
export function homeLayoutReducer(raw, action) {
    const layout = normalizeHomeLayout(raw);
    if (!action || typeof action !== 'object') return layout;
    if (action.type === 'reset') return { order: [...DEFAULT_HOME_LAYOUT.order], hidden: [] };
    if (!KNOWN.has(action.id)) return layout;
    if (action.type === 'toggleHidden') {
        const hidden = layout.hidden.includes(action.id)
            ? layout.hidden.filter((id) => id !== action.id)
            : [...layout.hidden, action.id];
        return normalizeHomeLayout({ ...layout, hidden });
    }
    if (action.type === 'move' || action.type === 'moveBy') {
        const from = layout.order.indexOf(action.id);
        const to = action.type === 'move'
            ? Math.max(0, Math.min(layout.order.length - 1, Number(action.toIndex) || 0))
            : Math.max(0, Math.min(layout.order.length - 1, from + (Number(action.delta) || 0)));
        const order = [...layout.order];
        order.splice(from, 1);
        order.splice(to, 0, action.id);
        return { ...layout, order };
    }
    return layout;
}
