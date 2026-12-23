import React, { useEffect, useState } from 'react';
import { Menu, ArrowRight, CalendarDays, Home, BookOpenCheck, Clock, Hand, Grid3x3 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate, useRoute, goBack } from '../lib/router';
import logo from '../assets/logo-2.png';

export function MobileBar({ onMenu }) {
    const route = useRoute();
    const [cal, setCal] = useState(null);
    useEffect(() => { bridge.calendar().then(setCal).catch(() => {}); }, []);
    const root = route.path === '/' ;
    return (
        <header className="m-bar">
            {root ? (
                <button className="m-bar-btn" onClick={onMenu} aria-label="القائمة"><Menu size={22} /></button>
            ) : (
                <button className="m-bar-btn" onClick={goBack} aria-label="رجوع"><ArrowRight size={22} /></button>
            )}
            <div className="m-bar-brand">
                <img src={logo} alt="" draggable={false} />
                <span>رُكن</span>
            </div>
            {cal ? <div className="m-bar-date"><CalendarDays size={13} /><span>{cal.hijri}</span></div> : <span />}
        </header>
    );
}

const TABS = [
    { to: '/', label: 'الرئيسية', icon: Home },
    { to: '/quran', label: 'المصحف', icon: BookOpenCheck },
    { to: '/prayer', label: 'الصلاة', icon: Clock },
    { to: '/adhkar', label: 'الأذكار', icon: Hand },
];
export function BottomNav() {
    const route = useRoute();
    const active = route.path;
    const isOn = (to) => (to === '/' ? active === '/' : active.startsWith(to));
    const moreOn = !TABS.some((t) => isOn(t.to));
    return (
        <nav className="m-tabs" aria-label="التنقل">
            {TABS.map((t) => { const Icon = t.icon; return (
                <button key={t.to} className={`m-tab${isOn(t.to) ? ' on' : ''}`} onClick={() => navigate(t.to)}>
                    <Icon size={22} /><span>{t.label}</span>
                </button>
            ); })}
            <button className={`m-tab${moreOn ? ' on' : ''}`} onClick={() => window.dispatchEvent(new Event('rukn:open-drawer'))}>
                <Grid3x3 size={22} /><span>المزيد</span>
            </button>
        </nav>
    );
}

export function Drawer({ open, onClose, children }) {
    return (
        <>
            <div className={`m-scrim${open ? ' on' : ''}`} onClick={onClose} />
            <aside className={`m-drawer${open ? ' on' : ''}`} aria-hidden={!open}>{children}</aside>
        </>
    );
}

export function DbPreparing({ progress, error }) {
    const pct = progress && progress.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;
    return (
        <div className="m-prep">
            <img src={logo} alt="" />
            <h2>{error ? 'تعذر تجهيز المكتبة' : 'نجهّز مكتبتك لأول مرة'}</h2>
            <p>{error ? 'أعد فتح التطبيق. إن تكرر الأمر تأكد من وجود مساحة تخزين كافية (نحو 400 ميغابايت).' : 'ننسخ المكتبة الإسلامية على جهازك لتعمل بدون إنترنت. يحدث هذا مرة واحدة فقط.'}</p>
            {!error ? <div className="m-prep-bar"><span style={{ width: (pct == null ? 35 : pct) + '%' }} className={pct == null ? 'ind' : ''} /></div> : null}
            {pct != null && !error ? <small>{pct}%</small> : null}
        </div>
    );
}
