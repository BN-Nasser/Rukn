/* Reorderable / hideable home sections (Stage 5 §5.12), stored in
 * settings.home_layout so the backup + sync carry it; same order on
 * desktop and mobile. Pure reducer: unknown ids dropped, a missing
 * section appended at the end, reset restores the default.
 *
 * Mohamed's home (2026-12-24): the default home is purposeful daily
 * worship only — next prayer (hero), today's + tomorrow's wird with
 * khatma progress, adhkar of the time / continue reading, and the day
 * card. The «تصفح التطبيق» icon grid is OPT-IN: hidden by default,
 * added back only from Settings. The sidebar shortcut cards
 * (الورد الحالي/التسبيح/القبلة/حصن المسلم/أوقات الصلاة/الأذكار)
 * were removed entirely at Mohamed's request («شيل دول ايه لازمتهم»)
 * and do not come back. Layouts saved before this change carry no
 * `v: 2` marker; they are migrated once so browse starts hidden
 * (their order and
 * other hidden choices are kept), and any later explicit show from
 * Settings persists because new layouts are stamped `v: 2`. */

export const HOME_LAYOUT_VERSION = 2;

export const HOME_CARDS = [
    { id: 'wird', label: 'الورد والختمة', desc: 'ورد اليوم وورد بكرة وتقدم الختمة' },
    { id: 'today', label: 'أذكار الوقت ومتابعة القراءة', desc: 'أذكار الصباح أو المساء حسب الوقت وآخر موضع قراءة' },
    { id: 'day', label: 'بطاقة اليوم', desc: 'صورة يومك للمشاركة' },
    { id: 'browse', label: 'تصفح التطبيق', desc: 'شبكة أيقونات كل الأقسام — اختيارية، مخفية افتراضياً', optIn: true },
];

export const OPT_IN_HOME_CARDS = HOME_CARDS.filter((c) => c.optIn).map((c) => c.id);

export const DEFAULT_HOME_LAYOUT = {
    v: HOME_LAYOUT_VERSION,
    order: HOME_CARDS.map((c) => c.id),
    hidden: [...OPT_IN_HOME_CARDS],
};

const KNOWN = new Set(HOME_CARDS.map((c) => c.id));

export function normalizeHomeLayout(raw) {
    const order = [];
    const seen = new Set();
    for (const id of (raw && Array.isArray(raw.order) ? raw.order : [])) {
        if (KNOWN.has(id) && !seen.has(id)) { seen.add(id); order.push(id); }
    }
    /* Missing sections slot into their canonical place (a legacy
     * layout gains «today» right after «wird», not buried at the end). */
    HOME_CARDS.forEach((c, i) => {
        if (seen.has(c.id)) return;
        if (c.optIn) { order.push(c.id); seen.add(c.id); return; }
        const prev = HOME_CARDS.slice(0, i).reverse().find((x) => order.includes(x.id));
        order.splice(prev ? order.indexOf(prev.id) + 1 : 0, 0, c.id);
        seen.add(c.id);
    });
    let hidden = [...new Set((raw && Array.isArray(raw.hidden) ? raw.hidden : []).filter((id) => KNOWN.has(id)))];
    /* No layout at all, or a pre-opt-in layout: browse
     * starts hidden. An explicit v2 layout is respected as saved. */
    if (!raw || raw.v !== HOME_LAYOUT_VERSION) {
        hidden = [...new Set([...hidden, ...OPT_IN_HOME_CARDS])];
    }
    /* Never hide every purposeful section: fall back to the default
     * (opt-ins stay hidden, the daily sections come back). */
    const core = HOME_CARDS.filter((c) => !c.optIn).map((c) => c.id);
    if (core.every((id) => hidden.includes(id))) hidden = [...OPT_IN_HOME_CARDS];
    return { v: HOME_LAYOUT_VERSION, order, hidden };
}

export function visibleHomeCards(raw) {
    const layout = normalizeHomeLayout(raw);
    return layout.order.filter((id) => !layout.hidden.includes(id));
}

/* Is an opt-in extra (the browse grid) switched on? */
export function homeExtraEnabled(raw, id) {
    return visibleHomeCards(raw).includes(id);
}

/* Reducer actions: {type:'move', id, toIndex} | {type:'moveBy', id, delta}
 * | {type:'toggleHidden', id} | {type:'setHidden', id, hidden} | {type:'reset'} */
export function homeLayoutReducer(raw, action) {
    const layout = normalizeHomeLayout(raw);
    if (!action || typeof action !== 'object') return layout;
    if (action.type === 'reset') {
        return { v: HOME_LAYOUT_VERSION, order: [...DEFAULT_HOME_LAYOUT.order], hidden: [...DEFAULT_HOME_LAYOUT.hidden] };
    }
    if (!KNOWN.has(action.id)) return layout;
    if (action.type === 'toggleHidden' || action.type === 'setHidden') {
        const wantHidden = action.type === 'toggleHidden'
            ? !layout.hidden.includes(action.id)
            : Boolean(action.hidden);
        const hidden = wantHidden
            ? [...new Set([...layout.hidden, action.id])]
            : layout.hidden.filter((id) => id !== action.id);
        return normalizeHomeLayout({ v: HOME_LAYOUT_VERSION, order: layout.order, hidden });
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
