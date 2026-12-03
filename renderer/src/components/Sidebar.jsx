import React, { useEffect, useState } from 'react';
import {
    Home, Search, ScrollText, Landmark, BookOpenCheck, BookOpen,
    Hand, Clock, Radio, Settings, BrainCircuit,
    Info, BookOpenText, Mic2, CreditCard, Compass, User, BookMarked, GraduationCap,
    Bookmark, Download, LibraryBig, AudioLines, Baby, Video,
    LayoutGrid, Gift, Flame, CalendarDays, RotateCcw, Moon, Coins, Droplets, Star, MapPin,
    ChevronDown, Table2, MoonStar,
} from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import UpdateIcon from './UpdateIcon';

/* Rukn 1.1.18: six clear sections (the two library sections stay
 * separate — the learning pages keep their own 'التعلم والمكتبة'
 * section, guarded by the 1.1.17 learning-library test). الأذكار moved
 * to العبادة (it is worship, not Quran reading); the duplicate
 * 'الرئيسية' label (prayer home) is now 'رئيسية الصلاة'. */
const SECTIONS = [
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

const STORAGE_KEY = 'rukn_sidebar_sections_v1';
/* First run: the two least daily-used sections start collapsed, so the
 * sidebar is short and clean; the user's choice is remembered after. */
const DEFAULT_COLLAPSED = { 'التعلم والمكتبة': true, 'أدوات': true };

function loadCollapsed() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return DEFAULT_COLLAPSED;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : DEFAULT_COLLAPSED;
    } catch (_) {
        return DEFAULT_COLLAPSED;
    }
}

function persistCollapsed(next) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (_) {}
}

/* Rukn 1.1.13 — the update icon lives at the bottom of the sidebar
 * (pinned with margin-top: auto), so it is always visible on every
 * page without scrolling. Its state comes from App.jsx, which derives
 * it from the background update check. */
export default function Sidebar({ updateStatus, updateLatestVersion, onUpdateIconClick }) {
    const route = useRoute();
    const active = route.path;
    const [collapsed, setCollapsed] = useState(loadCollapsed);

    /* Segment-aware: '/prayer' must not match '/prayer-home' (both are
     * real sidebar items now), while '/quran' still matches '/quran/...'. */
    const isActive = (to) => {
        if (to === '/') return active === '/';
        return active === to || active.startsWith(to + '/');
    };

    const toggleSection = (label) => {
        setCollapsed((prev) => {
            const next = { ...prev, [label]: !prev[label] };
            persistCollapsed(next);
            return next;
        });
    };

    /* Auto-expand the section holding the current page (e.g. after
     * navigating from a deep link), so the active item — the one the
     * user uses most — is always visible. */
    useEffect(() => {
        const sec = SECTIONS.find((s) => s.items.some((it) => isActive(it.to)));
        if (!sec) return;
        setCollapsed((prev) => {
            if (!prev[sec.label]) return prev;
            const next = { ...prev, [sec.label]: false };
            persistCollapsed(next);
            return next;
        });
    }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

    const allCollapsed = SECTIONS.every((s) => collapsed[s.label]);
    const toggleAll = () => {
        const next = {};
        SECTIONS.forEach((s) => { next[s.label] = !allCollapsed; });
        persistCollapsed(next);
        setCollapsed(next);
    };

    return (
        <nav className="sidebar">
            <button type="button" className="sidebar-collapse-all" onClick={toggleAll}>
                {allCollapsed ? 'إظهار الكل' : 'طي الكل'}
            </button>
            {SECTIONS.map((sec) => {
                const isCollapsed = !!collapsed[sec.label];
                return (
                    <React.Fragment key={sec.label}>
                        <button
                            type="button"
                            className="side-label sidebar-section-toggle"
                            aria-expanded={!isCollapsed}
                            onClick={() => toggleSection(sec.label)}
                            title={isCollapsed ? 'فتح قسم ' + sec.label : 'طي قسم ' + sec.label}
                        >
                            <span>{sec.label}</span>
                            <ChevronDown size={13} className={`sidebar-section-chevron${isCollapsed ? ' collapsed' : ''}`} />
                        </button>
                        {isCollapsed ? null : sec.items.map((it) => {
                            const Icon = it.icon;
                            return (
                                <button key={it.to} className={`nav-item ${isActive(it.to) ? 'active' : ''}`} onClick={() => navigate(it.to)}>
                                    <Icon size={17} />
                                    <span>{it.label}</span>
                                </button>
                            );
                        })}
                    </React.Fragment>
                );
            })}
            <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <UpdateIcon status={updateStatus || 'unknown'} latestVersion={updateLatestVersion || null} onClick={onUpdateIconClick} />
            </div>
        </nav>
    );
}

