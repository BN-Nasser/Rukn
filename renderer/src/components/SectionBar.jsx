import React from 'react';
import { navigate, useRoute } from '../lib/router';
import { hubForRoute } from '../lib/nav-items';

/* Sub-section bar inside a hub (Stage 3). Hidden on home and inside the
 * immersive mushaf reader (page param) so reading stays clean. */
export default function SectionBar() {
    const route = useRoute();
    const hub = hubForRoute(route.path);
    if (!hub.sections || hub.sections.length < 2) return null;
    if (route.path === '/quran' && (route.query.page || route.query.wird)) return null;
    return (
        <div className="section-bar" role="tablist" aria-label={`أقسام ${hub.label}`}>
            <span className="section-bar-hub">{hub.label}</span>
            <span className="section-bar-chips">
                {hub.sections.map((s) => (
                    <button key={s.to} role="tab" aria-selected={route.path === s.to}
                        className={`section-chip ${route.path === s.to ? 'on' : ''}`}
                        onClick={() => navigate(s.to)}>
                        {s.label}
                    </button>
                ))}
            </span>
        </div>
    );
}
