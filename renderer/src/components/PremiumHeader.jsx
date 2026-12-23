import React, { useEffect, useState } from 'react';
import * as bridge from '../lib/bridge';

/* Premium header (brief §3.1): hanging gold lantern in front of a tall
 * arch, greeting + date inside the arch. The asset kit was not attached,
 * so the lantern/arch/arabesque are layered inline SVG (never flattened
 * into one image) and reposition with the container width. Hidden in
 * mushaf page mode by the reader itself (it does not render this). */

function Lantern() {
    return (
        <svg className="ph-lantern" viewBox="0 0 64 150" aria-hidden="true" focusable="false">
            <defs>
                <radialGradient id="ph-glow" cx="50%" cy="62%" r="55%">
                    <stop offset="0%" stopColor="#ffe9a8" stopOpacity="0.95" />
                    <stop offset="45%" stopColor="#e7c46a" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="#e7c46a" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="ph-gold" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f5dd9a" />
                    <stop offset="55%" stopColor="#e7c46a" />
                    <stop offset="100%" stopColor="#a8842c" />
                </linearGradient>
            </defs>
            <line x1="32" y1="0" x2="32" y2="34" stroke="url(#ph-gold)" strokeWidth="1.6" strokeDasharray="3 3" />
            <circle cx="32" cy="38" r="3.4" fill="none" stroke="url(#ph-gold)" strokeWidth="1.8" />
            <path d="M20 52c3-6 7-9 12-9s9 3 12 9l3 6H17l3-6Z" fill="url(#ph-gold)" />
            <ellipse cx="32" cy="92" rx="30" ry="42" fill="url(#ph-glow)" />
            <path d="M19 58h26l4 12c1.6 12-.6 24-6 33H21c-5.4-9-7.6-21-6-33l4-12Z"
                fill="rgba(255,233,168,.14)" stroke="url(#ph-gold)" strokeWidth="2" />
            <path d="M26 58c-2.4 14-2.4 30 1 45M38 58c2.4 14 2.4 30-1 45M32 58v45"
                fill="none" stroke="url(#ph-gold)" strokeWidth="1.3" opacity="0.8" />
            <circle cx="32" cy="86" r="7" fill="#ffe9a8" />
            <path d="M21 103h22l-3 8H24l-3-8Z" fill="url(#ph-gold)" />
            <path d="M32 111v10" stroke="url(#ph-gold)" strokeWidth="1.8" />
            <circle cx="32" cy="126" r="3" fill="url(#ph-gold)" />
        </svg>
    );
}

function Arch() {
    return (
        <svg className="ph-arch" viewBox="0 0 320 190" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
            <path d="M28 190V96C28 52 66 18 118 10c16-2.6 28-8 42-18 14 10 26 15.4 42 18 52 8 90 42 90 86v94"
                fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.75" />
            <path d="M44 190V100c0-38 32-67 77-74 14-2.2 25-7 39-15 14 8 25 12.8 39 15 45 7 77 36 77 74v90"
                fill="none" stroke="currentColor" strokeWidth="1" opacity="0.45" />
            <circle cx="160" cy="2" r="3" fill="currentColor" opacity="0.9" />
        </svg>
    );
}

export default function PremiumHeader({ title, subtitle, children }) {
    const [cal, setCal] = useState(null);
    useEffect(() => { bridge.calendar().then(setCal).catch(() => {}); }, []);
    const greg = new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const hijri = cal && typeof cal.hijri === 'string' ? cal.hijri : '';
    return (
        <header className="premium-header">
            <div className="ph-ornaments" aria-hidden="true">
                <Arch />
                <Lantern />
                <span className="ph-corner ph-corner--start" />
                <span className="ph-corner ph-corner--end" />
            </div>
            <div className="ph-body">
                <h1 className="ph-title">{title}</h1>
                {subtitle ? <p className="ph-sub">{subtitle}</p> : null}
                <p className="ph-date">
                    {hijri ? <span className="ph-hijri">{hijri}</span> : null}
                    {hijri ? <span className="ph-dot" aria-hidden="true">·</span> : null}
                    <span>{greg}</span>
                </p>
                {children}
            </div>
        </header>
    );
}
