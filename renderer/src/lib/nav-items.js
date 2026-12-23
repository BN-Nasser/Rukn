/* Single source of truth for navigation (Stage 1, brief §3.2/§3.3).
 * Desktop Sidebar and the mobile drawer/bottom bar all read from here.
 * `icon` is a RuknIcons key (gold-line set) or a lucide fallback name
 * resolved by the component that renders it. Pure data + pure config
 * validation — unit-testable in plain Node. */

export const NAV_SECTIONS = [
    {
        label: 'عام',
        items: [
            { to: '/', label: 'الرئيسية', icon: 'home' },
            { to: '/search', label: 'البحث', icon: 'search' },
        ],
    },
    {
        label: 'القرآن والذكر',
        items: [
            { to: '/quran', label: 'المصحف', icon: 'book' },
            { to: '/wird', label: 'الورد الحالي', icon: 'book' },
            { to: '/khatmah', label: 'الختمة', icon: 'ring' },
            { to: '/tafseer', label: 'التفسير الميسر', icon: 'book' },
            { to: '/reciters', label: 'القراء', icon: 'mic' },
            { to: '/quran-cards', label: 'بطاقات القرآن', icon: 'card' },
            { to: '/radio', label: 'الراديو', icon: 'radio' },
            { to: '/adhkar', label: 'الأذكار', icon: 'gate' },
            { to: '/hisn', label: 'حصن المسلم', icon: 'shield' },
            { to: '/tasbih', label: 'التسبيح', icon: 'hash' },
        ],
    },
    {
        label: 'المكتبة',
        items: [
            { to: '/khutbah', label: 'الخطب', icon: 'layers' },
            { to: '/fatwas', label: 'الفتاوى', icon: 'layers' },
            { to: '/history', label: 'التاريخ الإسلامي', icon: 'landmark' },
            { to: '/questions', label: 'أسئلة إسلامية', icon: 'brain' },
        ],
    },
    {
        label: 'أدوات',
        items: [
            { to: '/prayer', label: 'أوقات الصلاة', icon: 'mosque' },
            { to: '/qibla', label: 'اتجاه القبلة', icon: 'compass' },
            { to: '/settings', label: 'الإعدادات', icon: 'settings' },
            { to: '/about', label: 'عن التطبيق', icon: 'info' },
        ],
    },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);
export const NAV_ROUTES = ALL_NAV_ITEMS.map((i) => i.to);

/* Mobile bottom bar: up to five user destinations + «القائمة» (drawer).
 * Desktop does not render the pill, but the setting is shared so the
 * backup (§5.1) carries one value for both. */
export const MAX_BOTTOM_ITEMS = 5;
export const DEFAULT_BOTTOM_ITEMS = ['/', '/quran', '/adhkar', '/prayer', '/khutbah'];

export function normalizeBottomItems(value) {
    if (!Array.isArray(value) || value.length === 0) return [...DEFAULT_BOTTOM_ITEMS];
    const seen = new Set();
    const out = [];
    for (const route of value) {
        if (typeof route !== 'string') continue;
        if (!NAV_ROUTES.includes(route)) continue; /* unknown route rejected */
        if (seen.has(route)) continue;
        seen.add(route);
        out.push(route);
        if (out.length >= MAX_BOTTOM_ITEMS) break;
    }
    return out.length ? out : [...DEFAULT_BOTTOM_ITEMS];
}

export function bottomNavItems(value) {
    const routes = normalizeBottomItems(value);
    const items = routes
        .map((to) => ALL_NAV_ITEMS.find((i) => i.to === to))
        .filter(Boolean)
        .map((i) => ({ ...i, label: i.to === '/quran' ? 'القرآن' : i.to === '/prayer' ? 'الصلاة' : i.to === '/khutbah' ? 'المكتبة' : i.label }));
    return [...items, { to: '__menu__', label: 'القائمة', icon: 'list' }];
}
