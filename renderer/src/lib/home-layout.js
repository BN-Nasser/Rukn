/* Rukn 1.1.25: customise the Home grid (order and hide). Pure helpers.
 * Setting `home_layout` = { order: [route, ...], hidden: [route, ...] }.
 * An empty/absent layout means the built-in order with everything shown.
 * Cards added by a future version that are not in `order` go at the end,
 * and the Settings card can never be hidden so the user cannot lock
 * themselves out of undoing it. */

export const PINNED_ROUTES = Object.freeze(['/settings']);

export function normalizeLayout(raw) {
    const out = { order: [], hidden: [] };
    if (!raw || typeof raw !== 'object') return out;
    const clean = (a) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string' && x.startsWith('/')))] : []);
    out.order = clean(raw.order);
    out.hidden = clean(raw.hidden).filter((r) => !PINNED_ROUTES.includes(r));
    return out;
}

/** Items in display order. `withHidden` keeps hidden ones (edit mode). */
export function applyLayout(items, layout, withHidden = false) {
    const l = normalizeLayout(layout);
    const byRoute = new Map(items.map((it) => [it.to, it]));
    const seen = new Set();
    const ordered = [];
    for (const r of l.order) if (byRoute.has(r) && !seen.has(r)) { ordered.push(byRoute.get(r)); seen.add(r); }
    for (const it of items) if (!seen.has(it.to)) { ordered.push(it); seen.add(it.to); }
    return withHidden ? ordered : ordered.filter((it) => !l.hidden.includes(it.to));
}

/** Move `route` one step (delta -1 earlier, +1 later) in the full order. */
export function moveCard(items, layout, route, delta) {
    const l = normalizeLayout(layout);
    const order = applyLayout(items, l, true).map((it) => it.to);
    const i = order.indexOf(route);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return l;
    [order[i], order[j]] = [order[j], order[i]];
    return { ...l, order };
}

export function toggleHidden(layout, route) {
    const l = normalizeLayout(layout);
    if (PINNED_ROUTES.includes(route)) return l;
    const hidden = l.hidden.includes(route) ? l.hidden.filter((r) => r !== route) : [...l.hidden, route];
    return { ...l, hidden };
}
