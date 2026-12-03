/* Mobile navigation — Rukn 1.1.23.
 * On phones (max-width 860px, CSS-gated) the desktop sidebar is
 * replaced by: a menu button that opens a side drawer (settings pinned
 * at the top, then every tab), and a bottom bar the user customizes —
 * up to 5 icons, the choice is stored in settings (nav_bottom_items)
 * so it comes back with the backup. Desktop keeps the sidebar. */

import React, { useState } from 'react';
import { Menu, X, Settings, SlidersHorizontal, Check } from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import { useSettings } from '../lib/hooks';
import {
    SECTIONS, BOTTOM_BAR_CANDIDATES, MAX_BOTTOM_ITEMS,
    sanitizeBottomItems, bottomItemFor,
} from '../lib/nav-items';

export default function MobileNav() {
    const route = useRoute();
    const active = route.path;
    const { settings, setSetting } = useSettings();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [customizing, setCustomizing] = useState(false);

    const items = sanitizeBottomItems(settings && settings.nav_bottom_items);

    const isActive = (to) => {
        if (to === '/') return active === '/';
        return active === to || active.startsWith(to + '/');
    };

    const go = (to) => {
        setDrawerOpen(false);
        setCustomizing(false);
        navigate(to);
    };

    const toggleCandidate = (to) => {
        const cur = sanitizeBottomItems(settings && settings.nav_bottom_items);
        let next;
        if (cur.includes(to)) {
            next = cur.filter((r) => r !== to);
        } else {
            if (cur.length >= MAX_BOTTOM_ITEMS) return; // full — remove one first
            next = [...cur, to];
        }
        setSetting('nav_bottom_items', next);
    };

    const chosen = sanitizeBottomItems(settings && settings.nav_bottom_items);

    return (
        <>
            <button
                type="button"
                className="mobile-menu-btn"
                aria-label="القائمة"
                onClick={() => setDrawerOpen(true)}
            >
                <Menu size={22} />
            </button>

            {drawerOpen ? (
                <div className="mobile-drawer-overlay" onClick={() => setDrawerOpen(false)}>
                    <nav className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="mobile-drawer-top">
                            <button type="button" className="nav-item mobile-drawer-settings" onClick={() => go('/settings')}>
                                <Settings size={18} />
                                <span>الإعدادات</span>
                            </button>
                            <button type="button" className="mobile-drawer-close" aria-label="إغلاق" onClick={() => setDrawerOpen(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        <button type="button" className="nav-item" onClick={() => { setCustomizing(true); }}>
                            <SlidersHorizontal size={17} />
                            <span>تخصيص الشريط السفلي</span>
                        </button>
                        <div className="mobile-drawer-scroll">
                            {SECTIONS.map((sec) => (
                                <React.Fragment key={sec.label}>
                                    <div className="side-label">{sec.label}</div>
                                    {sec.items.map((it) => {
                                        const Icon = it.icon;
                                        return (
                                            <button key={it.to} type="button" className={`nav-item ${isActive(it.to) ? 'active' : ''}`} onClick={() => go(it.to)}>
                                                <Icon size={17} />
                                                <span>{it.label}</span>
                                            </button>
                                        );
                                    })}
                                </React.Fragment>
                            ))}
                        </div>
                    </nav>
                </div>
            ) : null}

            {customizing ? (
                <div className="mobile-drawer-overlay" onClick={() => setCustomizing(false)}>
                    <div className="mobile-customize-sheet" onClick={(e) => e.stopPropagation()}>
                        <div className="mobile-customize-head">
                            <strong>تخصيص الشريط السفلي</strong>
                            <span className="mobile-customize-count">{chosen.length} / {MAX_BOTTOM_ITEMS}</span>
                        </div>
                        <p className="mobile-customize-hint">اختار لحد {MAX_BOTTOM_ITEMS} أيقونات. اضغط على واحدة عشان تضيفها أو تشيلها.</p>
                        <div className="mobile-customize-grid">
                            {BOTTOM_BAR_CANDIDATES.map((c) => {
                                const Icon = c.icon;
                                const on = chosen.includes(c.to);
                                const full = !on && chosen.length >= MAX_BOTTOM_ITEMS;
                                return (
                                    <button
                                        key={c.to}
                                        type="button"
                                        disabled={full}
                                        className={`mobile-customize-item${on ? ' on' : ''}`}
                                        onClick={() => toggleCandidate(c.to)}
                                    >
                                        <Icon size={20} />
                                        <span>{c.label}</span>
                                        {on ? <Check size={14} className="mobile-customize-check" /> : null}
                                    </button>
                                );
                            })}
                        </div>
                        <button type="button" className="btn btn-gold btn-sm mobile-customize-done" onClick={() => setCustomizing(false)}>تم</button>
                    </div>
                </div>
            ) : null}

            <nav className="mobile-bottom-bar">
                {items.map((to) => {
                    const c = bottomItemFor(to);
                    if (!c) return null;
                    const Icon = c.icon;
                    return (
                        <button
                            key={to}
                            type="button"
                            className={`mobile-bottom-item${isActive(to) ? ' active' : ''}`}
                            onClick={() => go(to)}
                        >
                            <Icon size={20} />
                            <span>{c.label}</span>
                        </button>
                    );
                })}
            </nav>
        </>
    );
}
