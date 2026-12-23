import React from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import { useNetwork } from '../lib/hooks';
import { NAV_SECTIONS } from '../lib/nav-items';
import RuknIcon from './RuknIcons';
import logo from '../assets/logo-2.png';

/* Desktop sidebar (brief §3.2/§3.3): same premium tokens as the mobile
 * pill, no pill shape. Gold-line Rukn icons; the active item is filled,
 * champagne gold, inside a gold ellipse ring with a soft glow. Items come
 * from lib/nav-items.js — the single source shared with mobile. */
export default function Sidebar({ status }) {
    const route = useRoute();
    const active = route.path;
    const online = useNetwork();

    const isActive = (to) => {
        if (to === '/') return active === '/';
        return active.startsWith(to);
    };

    return (
        <nav className="sidebar" aria-label="التنقل الرئيسي">
            <div className="sidebar-brand">
                <span className="sidebar-brand-mark"><img src={logo} alt="" draggable={false} /></span>
                <span className="sidebar-brand-text">
                    <b>رُكن</b>
                    <i>مكتبتك الإسلامية</i>
                </span>
            </div>
            {NAV_SECTIONS.map((sec) => (
                <React.Fragment key={sec.label}>
                    <div className="side-label">{sec.label}</div>
                    {sec.items.map((it) => {
                        const on = isActive(it.to);
                        return (
                            <button
                                key={it.to}
                                className={`nav-item ${on ? 'active' : ''}`}
                                onClick={() => navigate(it.to)}
                                aria-current={on ? 'page' : undefined}
                            >
                                <span className="nav-ico-ring">
                                    <RuknIcon name={it.icon} size={18} filled={on} />
                                </span>
                                <span>{it.label}</span>
                            </button>
                        );
                    })}
                </React.Fragment>
            ))}
            <div className="sidebar-footer">
                <span className="dot" />
                {status && status.built
                    ? `${Number(status.items).toLocaleString('ar-EG')} عنصراً متاحاً`
                    : 'تجهيز المكتبة…'}
            </div>
            <div className={`sidebar-net ${online === true ? 'on' : ''}`} title={online === false ? 'وضع عدم الاتصال' : 'متصل بالإنترنت'}>
                {online === false ? <WifiOff size={12} /> : online === true ? <Wifi size={12} /> : <span className="dot" />}
                {online === false ? 'غير متصل' : online === true ? 'متصل' : '…'}
            </div>
        </nav>
    );
}
