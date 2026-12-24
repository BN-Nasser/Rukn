import React from 'react';
import { navigate, useRoute } from '../lib/router';
import { HUBS, hubForRoute } from '../lib/nav-items';
import RuknIcon from './RuknIcons';
import logo from '../assets/logo.svg';

/* No pinned shortcut cards in the sidebar foot (Mohamed: «شيل دول
 * ايه لازمتهم» — الورد الحالي/التسبيح/القبلة/حصن المسلم/أوقات
 * الصلاة/الأذكار). Every one of those screens stays reachable from
 * its natural hub above (الختمة/الأذكار/الصلاة) and its sub-nav.
 * The foot is a quiet brand panel instead, so the tall sidebar
 * stays balanced with no dead void and no redundant buttons. */
function SidebarBrandFoot() {
    return (
        <div className="sidebar-brand-foot" aria-hidden="true">
            <span className="sidebar-brand-foot-mark"><img src={logo} alt="" draggable={false} /></span>
            <b>رُكن</b>
            <i>مكتبتك الإسلامية</i>
            <span className="sidebar-brand-foot-rule" />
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
            <SidebarBrandFoot />
        </nav>
    );
}
