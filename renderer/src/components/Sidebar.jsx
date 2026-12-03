import React, { useEffect, useState } from 'react';
import { SECTIONS } from '../lib/nav-items';
import { ChevronDown } from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import UpdateIcon from './UpdateIcon';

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

