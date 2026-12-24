import React, { useMemo } from 'react';
import { navigate, useRoute } from '../lib/router';
import { HUBS, hubForRoute } from '../lib/nav-items';
import { loadState, todaysWird, tomorrowsWird, percentComplete, currentStreak } from '../lib/khatmah';
import RuknIcon from './RuknIcons';
import logo from '../assets/logo-2.png';

/* No pinned shortcut cards in the sidebar foot (Mohamed: «شيل دول
 * ايه لازمتهم» — الورد الحالي/التسبيح/القبلة/حصن المسلم/أوقات
 * الصلاة/الأذكار). Those screens stay reachable from their natural
 * hubs above. The foot is the brand panel carrying a purposeful
 * khatma summary (progress, today's wird, tomorrow's wird), so the
 * tall sidebar stays balanced with no dead void and no redundant
 * shortcut buttons. */
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

function SidebarBrandFoot({ routePath }) {
    /* Re-read on navigation so finishing a wird updates the summary. */
    const plan = useMemo(() => loadState().plan, [routePath]);
    const wird = plan ? todaysWird(plan) : null;
    const tomorrow = plan ? tomorrowsWird(plan) : null;
    const pct = plan ? percentComplete(plan) : 0;
    return (
        <div className="sidebar-brand-foot">
            <span className="sidebar-brand-head">
                <span className="sidebar-brand-foot-mark"><img src={logo} alt="" draggable={false} /></span>
                <span><b>رُكن</b><i>مكتبتك الإسلامية</i></span>
            </span>
            <span className="sidebar-brand-foot-rule" />
            {plan ? (
                <button type="button" className="sidebar-day" onClick={() => navigate('/khatmah')} title="افتح صفحة الختمة">
                    <span className="sidebar-day-head"><b>{plan.name}</b><em>{fmt(pct)}٪</em></span>
                    <span className="sidebar-day-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                    <span>{wird.done ? 'الختمة مكتملة — تقبل الله' : `ورد اليوم: صفحة ${fmt(wird.start)} إلى ${fmt(wird.end)}`}</span>
                    <span>{tomorrow.done ? 'غداً بداية ختمة جديدة' : `ورد بكرة يبدأ من صفحة ${fmt(tomorrow.start)}`}</span>
                    <span>متتالية {fmt(currentStreak(plan))} يوم</span>
                </button>
            ) : (
                <button type="button" className="sidebar-day" onClick={() => navigate('/khatmah')}>
                    <b>ابدأ ختمتك</b>
                    <span>ورد اليوم وورد بكرة وتقدم ختمتك يظهرون هنا وفي الرئيسية</span>
                    <span className="sidebar-day-cta">اختر خطتك ←</span>
                </button>
            )}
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
            <SidebarBrandFoot routePath={route.path} />
        </nav>
    );
}
