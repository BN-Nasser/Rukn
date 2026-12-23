import React from 'react';
import { navigate, useRoute } from '../lib/router';
import { HUBS, hubForRoute } from '../lib/nav-items';
import RuknIcon from './RuknIcons';
import logo from '../assets/logo-2.png';

/* Desktop sidebar: seven hubs (الختمة has its own tab). The active hub expands its
 * sub-sections beneath it, so similar screens live in one tab. */
export default function Sidebar() {
    const route = useRoute();
    const activeHub = hubForRoute(route.path);
    return (
        <nav className="sidebar" aria-label="التنقل الرئيسي">
            <div className="sidebar-brand">
                <span className="sidebar-brand-mark"><img src={logo} alt="" draggable={false} /></span>
                <span className="sidebar-brand-text"><b>رُكن</b><i>مكتبتك الإسلامية</i></span>
            </div>
            {HUBS.map((hub) => {
                const on = hub.to === activeHub.to;
                return (
                    <React.Fragment key={hub.to}>
                        <button className={`nav-item ${on ? 'active' : ''}`} onClick={() => navigate(hub.to)} aria-current={on ? 'page' : undefined}>
                            <span className="nav-ico-ring"><RuknIcon name={hub.icon} size={18} filled={on} /></span>
                            <span>{hub.label}</span>
                        </button>
                        {on && hub.sections.length > 1 ? (
                            <div className="side-subnav">
                                {hub.sections.map((s) => (
                                    <button key={s.to} className={`side-subitem ${route.path === s.to ? 'on' : ''}`}
                                        onClick={() => navigate(s.to)} aria-current={route.path === s.to ? 'page' : undefined}>
                                        {s.label}
                                    </button>
                                ))}
                            </div>
                        ) : null}
                    </React.Fragment>
                );
            })}
        </nav>
    );
}
