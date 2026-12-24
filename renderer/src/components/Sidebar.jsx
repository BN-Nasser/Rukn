import React from 'react';
import { navigate, useRoute } from '../lib/router';
import { HUBS, hubForRoute } from '../lib/nav-items';
import RuknIcon from './RuknIcons';
import logo from '../assets/logo-2.png';

/* Pinned footer fills the tall sidebar void with one-tap shortcuts to
 * daily screens that otherwise sit two levels deep inside their hubs.
 * (The hijri/gregorian date lives once, in the home hero card.) */
const QUICK = [
    { to: '/wird', label: 'الورد الحالي', icon: 'khatma' },
    { to: '/tasbih', label: 'التسبيح', icon: 'ring' },
    { to: '/qibla', label: 'القبلة', icon: 'compass' },
    { to: '/hisn', label: 'حصن المسلم', icon: 'shield' },
    { to: '/prayer', label: 'أوقات الصلاة', icon: 'mosque' },
    { to: '/adhkar', label: 'الأذكار', icon: 'gate' },
];

function SidebarFoot() {
    return (
        <div className="sidebar-foot">
            <div className="sidebar-quick">
                {QUICK.map((q) => (
                    <button key={q.to} className="sidebar-quick-btn" title={q.label} onClick={() => navigate(q.to)}>
                        <RuknIcon name={q.icon} size={17} />
                        <span className="sidebar-quick-label">{q.label}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}

/* Desktop sidebar: nine hubs (الختمة، المكتبة، الدورات and المعرفة each
 * have their own tab). The active hub expands its
 * sub-sections beneath it, so similar screens live in one tab. */
export default function Sidebar() {
    const route = useRoute();
    const activeHub = hubForRoute(route.path);
    return (
        <nav className="sidebar" aria-label="التنقل الرئيسي">
            <div className="sidebar-brand">
                <span className="sidebar-brand-mark"><img src={logo} alt="" draggable={false} /></span>
                <span className="sidebar-brand-text" title="رُكن — مكتبتك الإسلامية"><b>رُكن</b><i>مكتبتك الإسلامية</i></span>
            </div>
            {HUBS.map((hub) => {
                const on = hub.to === activeHub.to;
                return (
                    <React.Fragment key={hub.to}>
                        <button className={`nav-item ${on ? 'active' : ''}`} title={hub.label} onClick={() => navigate(hub.to)} aria-current={on ? 'page' : undefined}>
                            <span className="nav-ico-ring"><RuknIcon name={hub.icon} size={18} filled={on} /></span>
                            <span className="nav-label">{hub.label}</span>
                        </button>
                        {on && hub.sections.length > 1 ? (
                            <div className="side-subnav">
                                {hub.sections.map((s) => (
                                    <button key={s.to} className={`side-subitem ${route.path === s.to ? 'on' : ''}`} title={s.label}
                                        onClick={() => navigate(s.to)} aria-current={route.path === s.to ? 'page' : undefined}>
                                        <span className="side-subitem-label">{s.label}</span>
                                    </button>
                                ))}
                            </div>
                        ) : null}
                    </React.Fragment>
                );
            })}
            <SidebarFoot />
        </nav>
    );
}
