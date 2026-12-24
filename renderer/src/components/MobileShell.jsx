import React, { useEffect, useState } from 'react';
import { Menu, ArrowRight, CalendarDays } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate, useRoute, goBack } from '../lib/router';
import { bottomNavItems, hubForRoute } from '../lib/nav-items';
import { useSettings } from '../lib/hooks';
import RuknIcon from './RuknIcons';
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

/* Floating capsule bottom bar (brief §3.2): up to five user destinations
 * (settings.nav_bottom_items) + «القائمة» opening the drawer. Gold-line
 * Rukn icons; active = filled gold inside an ellipse ring with glow. */
export function BottomNav() {
    const route = useRoute();
    const { settings } = useSettings();
    const active = route.path;
    const tabs = bottomNavItems(settings && settings.nav_bottom_items);
    const isOn = (to) => hubForRoute(active).to === to;
    const menuOn = !tabs.some((t) => t.to !== '__menu__' && isOn(t.to));
    return (
        <nav className="m-tabs" aria-label="التنقل">
            {tabs.map((t) => {
                const on = t.to === '__menu__' ? menuOn : isOn(t.to);
                return (
                    <button
                        key={t.to}
                        className={`m-tab${on ? ' on' : ''}`} title={t.label}
                        aria-current={on ? 'page' : undefined}
                        onClick={() => (t.to === '__menu__'
                            ? window.dispatchEvent(new Event('rukn:open-drawer'))
                            : navigate(t.to))}
                    >
                        <span className="nav-ico-ring"><RuknIcon name={t.icon} size={21} filled={on} /></span>
                        <span className="m-tab-label">{t.label}</span>
                    </button>
                );
            })}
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
