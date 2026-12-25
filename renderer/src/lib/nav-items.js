/* Single source of truth for navigation (Stage 3 nav consolidation,
 * then الختمة got a detailed tab of its own, and finally Mohamed split
 * the old المكتبة hub three ways: المكتبة opens straight onto the books
 * themselves — كتب البرنامج and كتبي are sections INSIDE that page,
 * not a separate tab and no intermediate hub screen — الدورات is a main
 * tab of its own, and everything else that used to sit under المكتبة
 * (الخطب، الفتاوى، السير، التاريخ الإسلامي، أسئلة إسلامية) is grouped
 * under one tab: المعرفة. Mohamed then asked for a standalone
 * التلاوة tab (recitation playlists) as its own main hub, so 10
 * hubs now; every old route deep-links to
 * its section inside the right hub. Desktop Sidebar, mobile drawer and
 * bottom capsule all read from here. Pure data + pure config
 * validation. */

export const HUBS = [
    { to: '/', label: 'الرئيسية', icon: 'home', sections: [] },
    {
        to: '/quran', label: 'المصحف', icon: 'book',
        sections: [
            { to: '/quran', label: 'المصحف' },
            { to: '/tafseer', label: 'التفسير' },
            { to: '/reciters', label: 'القراء والاستماع' },
            { to: '/quran-cards', label: 'بطاقات القرآن' },
            { to: '/radio', label: 'الراديو' },
        ],
    },
    {
        /* Standalone recitation playlists tab (Mohamed's explicit
         * request): mixed reciters/surahs, local files and downloaded
         * URLs in personal playlists — not a section inside المصحف. */
        to: '/recitation', label: 'التلاوة', icon: 'recitation', sections: [],
    },
    {
        to: '/khatmah', label: 'الختمة', icon: 'khatma',
        sections: [
            { to: '/khatmah', label: 'الختمة' },
            { to: '/wird', label: 'الورد الحالي' },
            { to: '/goals', label: 'أهداف القراءة' },
            { to: '/features', label: 'رفيق القراءة' },
            { to: '/hifz', label: 'الحفظ والتسميع' },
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
            { to: '/imsakiya', label: 'الإمساكية' },
            { to: '/fasting', label: 'صيام التطوع' },
            { to: '/qibla', label: 'القبلة' },
            { to: '/maps', label: 'خرائط الحلال' },
            { to: '/companion', label: 'رفيق اليوم' },
        ],
    },
    {
        /* Opens directly on the books: كتب البرنامج / كتبي are the
         * in-page sections of BooksPage, so no sub-nav here. */
        to: '/library', label: 'المكتبة', icon: 'layers', sections: [],
    },
    {
        to: '/courses', label: 'الدورات', icon: 'courses', sections: [],
    },
    {
        to: '/knowledge', label: 'المعرفة', icon: 'knowledge',
        sections: [
            { to: '/knowledge', label: 'المعرفة' },
            { to: '/khutbah', label: 'الخطب' },
            { to: '/fatwas', label: 'الفتاوى' },
            { to: '/seerah', label: 'السير' },
            { to: '/history', label: 'التاريخ الإسلامي' },
            { to: '/questions', label: 'أسئلة إسلامية' },
            { to: '/companion', label: 'رفيق اليوم' },
        ],
    },
    {
        to: '/settings', label: 'الإعدادات', icon: 'settings',
        sections: [], // opens Settings directly; tabs live inside it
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
    '/wird': '/khatmah', '/khatmah': '/khatmah', '/tafseer': '/quran',
    '/reciters': '/quran', '/quran-cards': '/quran', '/radio': '/quran',
    '/hisn': '/adhkar', '/tasbih': '/adhkar', '/duas': '/adhkar',
    '/qibla': '/prayer', '/imsakiya': '/prayer', '/fasting': '/prayer', '/maps': '/prayer',
    '/companion': '/knowledge', '/goals': '/khatmah', '/features': '/khatmah', '/hifz': '/khatmah',
    '/books': '/library', '/courses': '/courses',
    '/khutbah': '/knowledge', '/fatwas': '/knowledge',
    '/history': '/knowledge', '/seerah': '/knowledge', '/questions': '/knowledge', '/article': '/knowledge',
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
export const DEFAULT_BOTTOM_ITEMS = ['/', '/quran', '/khatmah', '/adhkar', '/prayer'];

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
