/* Navigation items — Rukn 1.1.23.
 * Single source for the sidebar sections (desktop) and the mobile
 * drawer + customizable bottom bar. The bottom bar choice is stored in
 * settings (nav_bottom_items) so it returns with the backup. */

import {
    Home, Search, ScrollText, Landmark, BookOpenCheck, BookOpen,
    Hand, Clock, Radio, Settings, BrainCircuit,
    Info, BookOpenText, Mic2, CreditCard, Compass, User, BookMarked, GraduationCap,
    Bookmark, Download, LibraryBig, AudioLines, Baby, Video,
    LayoutGrid, Gift, Flame, CalendarDays, RotateCcw, Moon, Coins, Droplets, Star, MapPin,
    Table2, MoonStar,
    Target,
} from 'lucide-react';

export const SECTIONS = [
    {
        label: 'عام',
        items: [
            { to: '/', label: 'الرئيسية', icon: Home },
            { to: '/search', label: 'البحث', icon: Search },
        ],
    },
    {
        label: 'القرآن',
        items: [
            { to: '/quran', label: 'المصحف', icon: BookOpenCheck },
            { to: '/quran/bookmarks', label: 'المحفوظات', icon: Bookmark },
            { to: '/wird', label: 'الورد الحالي', icon: BookOpenCheck },
            { to: '/khatmah', label: 'الختمة', icon: BookOpenCheck },
            { to: '/quran-goals', label: 'أهداف القراءة', icon: Target },
            { to: '/hifz', label: 'الحفظ', icon: BrainCircuit },
            { to: '/tafseer', label: 'التفسير الميسر', icon: BookOpenText },
            { to: '/tadabbur', label: 'التدبّر', icon: Compass },
            { to: '/reciters', label: 'القراء', icon: Mic2 },
            { to: '/downloads', label: 'التنزيلات', icon: Download },
            { to: '/quran-cards', label: 'بطاقات القرآن', icon: CreditCard },
            { to: '/radio', label: 'الراديو', icon: Radio },
        ],
    },
    {
        label: 'العبادة',
        items: [
            { to: '/adhkar', label: 'الأذكار', icon: Hand },
            { to: '/prayer-home', label: 'رئيسية الصلاة', icon: Home },
            { to: '/prayer', label: 'أوقات الصلاة', icon: Clock },
            { to: '/prayer-tracker', label: 'تتبّع الصلوات', icon: Flame },
            { to: '/hijri-calendar', label: 'التقويم الهجري', icon: CalendarDays },
            { to: '/imsakiya', label: 'الإمساكية', icon: Table2 },
            { to: '/fasting', label: 'صيام التطوع', icon: MoonStar },
            { to: '/qada', label: 'القضاء', icon: RotateCcw },
            { to: '/ramadan', label: 'رمضان', icon: Moon },
            { to: '/zakat', label: 'حاسبة الزكاة', icon: Coins },
            { to: '/wudu-guide', label: 'دليل الوضوء والصلاة', icon: Droplets },
            { to: '/asma-husna', label: 'أسماء الله الحسنى', icon: Star },
            { to: '/mosques', label: 'المساجد القريبة', icon: MapPin },
        ],
    },
    {
        label: 'المكتبة',
        items: [
            { to: '/khutbah', label: 'الخطب', icon: ScrollText },
            { to: '/fatwas', label: 'الفتاوى', icon: BookOpen },
            { to: '/history', label: 'التاريخ الإسلامي', icon: Landmark },
            { to: '/seer', label: 'السير', icon: BookOpenText },
            { to: '/books', label: 'الكتب', icon: BookMarked },
            { to: '/courses', label: 'الدورات', icon: GraduationCap },
            { to: '/questions', label: 'أسئلة إسلامية', icon: BrainCircuit },
        ],
    },
    {
        label: 'التعلم والمكتبة',
        items: [
            { to: '/hadith', label: 'قسم الحديث', icon: LibraryBig },
            { to: '/qaida', label: 'القاعدة النورانية', icon: AudioLines },
            { to: '/kids', label: 'قسم الأطفال', icon: Baby },
            { to: '/live-lessons', label: 'دروس مباشرة', icon: Video },
        ],
    },
    {
        label: 'أدوات',
        items: [
            { to: '/qibla', label: 'اتجاه القبلة', icon: Compass },
            { to: '/widgets', label: 'استوديو الويدجت', icon: LayoutGrid },
            { to: '/greeting-cards', label: 'بطاقات التهنئة', icon: Gift },
            { to: '/account', label: 'الحساب والمزامنة', icon: User },
            { to: '/settings', label: 'الإعدادات', icon: Settings },
            { to: '/about', label: 'عن التطبيق', icon: Info },
        ],
    },
];

/* Bottom bar (mobile): the user picks up to MAX_BOTTOM_ITEMS of these
 * daily pages. Order is preserved. */
export const MAX_BOTTOM_ITEMS = 5;

export const BOTTOM_BAR_CANDIDATES = [
    { to: '/', label: 'الرئيسية', icon: Home },
    { to: '/prayer', label: 'المواقيت', icon: Clock },
    { to: '/quran', label: 'المصحف', icon: BookOpenCheck },
    { to: '/adhkar', label: 'الأذكار', icon: Hand },
    { to: '/prayer-home', label: 'رئيسية الصلاة', icon: Home },
    { to: '/qibla', label: 'القبلة', icon: Compass },
    { to: '/tasbih', label: 'التسبيح', icon: RotateCcw },
    { to: '/fasting', label: 'الصيام', icon: MoonStar },
    { to: '/imsakiya', label: 'الإمساكية', icon: Table2 },
    { to: '/radio', label: 'الراديو', icon: Radio },
    { to: '/khatmah', label: 'الختمة', icon: BookOpenCheck },
    { to: '/quran-goals', label: 'أهداف القراءة', icon: Target },
    { to: '/search', label: 'البحث', icon: Search },
];

export const DEFAULT_BOTTOM_ITEMS = ['/', '/prayer', '/quran', '/adhkar', '/qibla'];

const KNOWN_ROUTES = new Set(BOTTOM_BAR_CANDIDATES.map((c) => c.to));

/* Clean a stored bottom-bar choice: known routes only, no duplicates,
 * at most MAX_BOTTOM_ITEMS, preserving the user's order. Falls back to
 * the defaults when nothing valid remains. */
export function sanitizeBottomItems(value) {
    const out = [];
    if (Array.isArray(value)) {
        for (const v of value) {
            if (typeof v !== 'string' || !KNOWN_ROUTES.has(v)) continue;
            if (out.includes(v)) continue;
            out.push(v);
            if (out.length >= MAX_BOTTOM_ITEMS) break;
        }
    }
    return out.length ? out : [...DEFAULT_BOTTOM_ITEMS];
}

export function bottomItemFor(route) {
    return BOTTOM_BAR_CANDIDATES.find((c) => c.to === route) || null;
}
