/* Single source of truth for navigation (Stage 3 nav consolidation).
 * Mohamed's direction: similar tabs merge into ONE tab — 20 tabs became
 * 6 hubs, each with sub-sections. Every old route still deep-links to
 * its section inside the right hub. Desktop Sidebar, mobile drawer and
 * bottom bar all read from here. Pure data + pure config validation. */

export const HUBS = [
    { to: '/', label: 'الرئيسية', icon: 'home', sections: [] },
    {
        to: '/quran', label: 'المصحف', icon: 'book',
        sections: [
            { to: '/quran', label: 'المصحف' },
            { to: '/wird', label: 'الورد الحالي' },
            { to: '/khatmah', label: 'الختمة' },
            { to: '/tafseer', label: 'التفسير' },
            { to: '/reciters', label: 'القراء والاستماع' },
            { to: '/quran-cards', label: 'بطاقات القرآن' },
            { to: '/radio', label: 'الراديو' },
        ],
    },
    {
        to: '/adhkar', label: 'الأذكار', icon: 'gate',
        sections: [
            { to: '/adhkar', label: 'الأذكار' },
            { to: '/hisn', label: 'حصن المسلم' },
            { to: '/tasbih', label: 'التسبيح' },
            { to: '/duas', label: 'أدعية قرآنية' },
        ],
    },
    {
        to: '/prayer', label: 'الصلاة', icon: 'mosque',
        sections: [
            { to: '/prayer', label: 'المواقيت' },
            { to: '/qibla', label: 'القبلة' },
        ],
    },
    {
        to: '/library', label: 'المكتبة', icon: 'layers',
        sections: [
            { to: '/library', label: 'المكتبة' },
            { to: '/courses', label: 'الدورات' },
            { to: '/khutbah', label: 'الخطب' },
            { to: '/fatwas', label: 'الفتاوى' },
            { to: '/history', label: 'التاريخ الإسلامي' },
            { to: '/questions', label: 'أسئلة إسلامية' },
        ],
    },
    {
        to: '/settings', label: 'الإعدادات', icon: 'settings',
        sections: [
            { to: '/settings', label: 'الإعدادات' },
            { to: '/about', label: 'عن التطبيق' },
        ],
    },
];

/* Back-compat shape for anything still reading sections. */
export const NAV_SECTIONS = [{ label: '', items: HUBS }];
export const ALL_NAV_ITEMS = HUBS;
export const NAV_ROUTES = HUBS.map((h) => h.to);
export const SECTION_ROUTES = HUBS.flatMap((h) => h.sections.map((s) => s.to));

/* Old route -> hub route (stored settings, deep links, notifications). */
export const LEGACY_ROUTE_HUB = {
    '/search': '/',
    '/wird': '/quran', '/khatmah': '/quran', '/tafseer': '/quran',
    '/reciters': '/quran', '/quran-cards': '/quran', '/radio': '/quran',
    '/hisn': '/adhkar', '/tasbih': '/adhkar', '/duas': '/adhkar',
    '/qibla': '/prayer',
    '/courses': '/library', '/khutbah': '/library', '/fatwas': '/library',
    '/history': '/library', '/questions': '/library', '/article': '/library',
    '/about': '/settings',
};

export function hubForRoute(path) {
    if (!path || path === '/') return HUBS[0];
    const hubRoute = LEGACY_ROUTE_HUB[path] || path;
    return HUBS.find((h) => h.to === hubRoute) || HUBS[0];
}

export function sectionForRoute(path) {
    const hub = hubForRoute(path);
    return hub.sections.find((s) => s.to === path) || null;
}

export const MAX_BOTTOM_ITEMS = 5;
export const DEFAULT_BOTTOM_ITEMS = ['/', '/quran', '/adhkar', '/prayer', '/library'];

export function normalizeBottomItems(value) {
    if (!Array.isArray(value) || value.length === 0) return [...DEFAULT_BOTTOM_ITEMS];
    const seen = new Set();
    const out = [];
    for (const route of value) {
        if (typeof route !== 'string') continue;
        const hub = NAV_ROUTES.includes(route) ? route : LEGACY_ROUTE_HUB[route];
        if (!hub || seen.has(hub)) continue;
        seen.add(hub);
        out.push(hub);
        if (out.length >= MAX_BOTTOM_ITEMS) break;
    }
    return out.length ? out : [...DEFAULT_BOTTOM_ITEMS];
}

export function bottomNavItems(value) {
    const items = normalizeBottomItems(value)
        .map((to) => HUBS.find((h) => h.to === to))
        .filter(Boolean)
        .map((h) => ({ to: h.to, label: h.to === '/quran' ? 'القرآن' : h.label, icon: h.icon }));
    return [...items, { to: '__menu__', label: 'القائمة', icon: 'list' }];
}
