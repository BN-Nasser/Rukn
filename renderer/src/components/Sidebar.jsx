import React from 'react';
import {
    Home, Search, ScrollText, Landmark, BookOpenCheck, BookOpen,
    Hand, Clock, Radio, Settings, BrainCircuit,
    Info, BookOpenText, Mic2, CreditCard, Compass, User, BookMarked, GraduationCap,
    Bookmark, Download, LibraryBig, AudioLines, Baby, Video,
    LayoutGrid, Gift, Flame, CalendarDays, RotateCcw, Moon, Coins, Droplets, Star, MapPin,
} from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import UpdateIcon from './UpdateIcon';

const SECTIONS = [
    {
        label: 'عام',
        items: [
            { to: '/', label: 'الرئيسية', icon: Home },
            { to: '/search', label: 'البحث', icon: Search },
        ],
    },
    {
        label: 'القرآن والذكر',
        items: [
            { to: '/quran', label: 'المصحف', icon: BookOpenCheck },
            { to: '/quran/bookmarks', label: 'المحفوظات', icon: Bookmark },
            { to: '/wird', label: 'الورد الحالي', icon: BookOpenCheck },
            { to: '/khatmah', label: 'الختمة', icon: BookOpenCheck },
            { to: '/hifz', label: 'الحفظ', icon: BrainCircuit },
            { to: '/tafseer', label: 'التفسير الميسر', icon: BookOpenText },
            { to: '/tadabbur', label: 'التدبّر', icon: Compass },
            { to: '/reciters', label: 'القراء', icon: Mic2 },
            { to: '/downloads', label: 'التنزيلات', icon: Download },
            { to: '/quran-cards', label: 'بطاقات القرآن', icon: CreditCard },
            { to: '/radio', label: 'الراديو', icon: Radio },
            { to: '/adhkar', label: 'الأذكار', icon: Hand },
        ],
    },
    {
        label: 'الصلاة والعبادة',
        items: [
            { to: '/prayer-home', label: 'الرئيسية', icon: Home },
            { to: '/prayer', label: 'أوقات الصلاة', icon: Clock },
            { to: '/prayer-tracker', label: 'تتبّع الصلوات', icon: Flame },
            { to: '/hijri-calendar', label: 'التقويم الهجري', icon: CalendarDays },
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

/* Rukn 1.1.13 — the update icon lives at the bottom of the sidebar
 * (pinned with margin-top: auto), so it is always visible on every
 * page without scrolling. Its state comes from App.jsx, which derives
 * it from the background update check. */
export default function Sidebar({ updateStatus, updateLatestVersion, onUpdateIconClick }) {
    const route = useRoute();
    const active = route.path;

    /* Segment-aware: '/prayer' must not match '/prayer-home' (both are
     * real sidebar items now), while '/quran' still matches '/quran/...'. */
    const isActive = (to) => {
        if (to === '/') return active === '/';
        return active === to || active.startsWith(to + '/');
    };

    return (
        <nav className="sidebar">
            {SECTIONS.map((sec) => (
                <React.Fragment key={sec.label}>
                    <div className="side-label">{sec.label}</div>
                    {sec.items.map((it) => {
                        const Icon = it.icon;
                        return (
                            <button key={it.to} className={`nav-item ${isActive(it.to) ? 'active' : ''}`} onClick={() => navigate(it.to)}>
                                <Icon size={17} />
                                <span>{it.label}</span>
                            </button>
                        );
                    })}
                </React.Fragment>
            ))}
            <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <UpdateIcon status={updateStatus || 'unknown'} latestVersion={updateLatestVersion || null} onClick={onUpdateIconClick} />
            </div>
        </nav>
    );
}
