import React from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import { useNetwork } from '../lib/hooks';
import { HUBS, hubForRoute } from '../lib/nav-items';
import RuknIcon from './RuknIcons';
import logo from '../assets/logo-2.png';

/* Desktop sidebar (Stage 3): six hubs only. The active hub expands its
 * sub-sections beneath it, so similar screens live in one tab. */
export default function Sidebar({ status }) {
    const route = useRoute();
    const online = useNetwork();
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
            <div className="sidebar-footer">
                <span className="dot" />
                {status && status.built ? `${Number(status.items).toLocaleString('ar-EG')} عنصراً متاحاً` : 'تجهيز المكتبة…'}
            </div>
            <div className={`sidebar-net ${online === true ? 'on' : ''}`} title={online === false ? 'وضع عدم الاتصال' : 'متصل بالإنترنت'}>
                {online === false ? <WifiOff size={12} /> : online === true ? <Wifi size={12} /> : <span className="dot" />}
                {online === false ? 'غير متصل' : online === true ? 'متصل' : '…'}
            </div>
        </nav>
    );
}
