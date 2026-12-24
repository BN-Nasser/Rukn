import React, { useEffect, useState } from 'react';
import * as bridge from '../lib/bridge';
import { toArabicDigits, periodMeta } from '../lib/day-phase';
import { HeroScene } from './HeroScenes';
import { normalizeHomeHero } from '../lib/home-hero';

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

/* The mosque lives ONLY here, inside the top hero card (home critique):
 * a quiet gold skyline along the card's bottom edge — never a busy
 * minaret/star backdrop behind every card on the page. */
function MosqueSkyline() {
    return (
        <svg className="ph-mosque" viewBox="0 0 1200 90" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
            <g fill="currentColor">
                <path d="M0 90 V74 h120 v-8 a34 34 0 0 1 68 0 v8 h90 V60 h10 v-34 h6 v34 h10 v14 h150 v-10 a52 52 0 0 1 104 0 v10 h150 V62 h10 V24 h6 v38 h10 v12 h120 v-8 a34 34 0 0 1 68 0 v8 h128 V90 Z" opacity=".55" />
                <rect x="596" y="2" width="4" height="16" opacity=".8" />
                <circle cx="598" cy="2" r="4" opacity=".8" />
            </g>
        </svg>
    );
}

/* Dynamic hero sky: the prayer period paints its own sky over the
 * chosen hero composition — sun disc climbing from fajr to dhuhr and
 * sinking to maghrib, crescent + stars at isha, horizon glow at the
 * twilights. Colours come from --period-* tokens (theme.css) blended
 * with the active theme, so a theme change still recolors the hero.
 * The disc sits in the free band between the greeting zone and the
 * next-prayer card; stars stay faint behind the text. */
function PeriodSky() {
    return (
        <div className="ph-period-sky" aria-hidden="true">
            <svg className="ph-period-stars" viewBox="0 0 1200 240" preserveAspectRatio="xMidYMid slice" focusable="false">
                <g fill="currentColor">
                    {[[90, 34, 2], [210, 70, 1.5], [330, 28, 1.8], [470, 58, 1.4], [610, 30, 2],
                        [730, 76, 1.5], [860, 36, 1.8], [980, 64, 1.4], [1090, 30, 2], [150, 118, 1.3],
                        [540, 104, 1.3], [920, 112, 1.3], [1140, 96, 1.5], [40, 84, 1.4]]
                        .map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}
                </g>
            </svg>
            <span className="ph-period-glow" />
            <span className="ph-period-disc">
                <svg viewBox="0 0 48 48" focusable="false">
                    <circle className="ph-disc-sun" cx="24" cy="24" r="11" />
                    <path className="ph-disc-moon" d="M32 8a17 17 0 1 0 8 26A13.5 13.5 0 1 1 32 8z" />
                </svg>
            </span>
        </div>
    );
}

export default function PremiumHeader({ title, subtitle, children, heroBg, heroLight, mainExtra, period }) {
    /* children = the home hero aside (next prayer); other pages pass none */
    const [cal, setCal] = useState(null);
    useEffect(() => { bridge.calendar().then(setCal).catch(() => {}); }, []);
    const greg = new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const hijri = cal && typeof cal.hijri === 'string' ? toArabicDigits(cal.hijri) : '';
    const hero = heroBg ? normalizeHomeHero(heroBg) : null;
    const meta = hero && period ? periodMeta(period) : null;
    return (
        <header className={`premium-header${hero ? ' premium-header--hero' : ''}`}
            data-hero={hero || undefined} data-period={meta ? meta.key : undefined}>
            <div className="ph-ornaments" aria-hidden="true">
                {hero ? (
                    <>
                        <HeroScene hero={hero} className="ph-hero-scene" light={Boolean(heroLight)} />
                        {meta ? <PeriodSky /> : null}
                    </>
                ) : (
                    <>
                        <Arch />
                        <Lantern />
                        <span className="ph-corner ph-corner--start" />
                        <span className="ph-corner ph-corner--end" />
                        <MosqueSkyline />
                    </>
                )}
            </div>
            <div className={`ph-body${children ? ' ph-body--aside' : ''}`}>
                <div className="ph-main">
                    {meta ? (
                        <span className="ph-period-pill">
                            <span className="ph-period-dot" aria-hidden="true" />
                            وقت {meta.label} · {meta.hint}
                        </span>
                    ) : null}
                    <h1 className="ph-title">{title}</h1>
                    {subtitle ? <p className="ph-sub">{subtitle}</p> : null}
                    <p className="ph-date">
                        {hijri ? <span className="ph-hijri">{hijri} هـ</span> : null}
                        {hijri ? <span className="ph-dot" aria-hidden="true">·</span> : null}
                        <span>{greg}</span>
                    </p>
                    {mainExtra ? <div className="ph-main-extra">{mainExtra}</div> : null}
                </div>
                {children ? <div className="ph-aside">{children}</div> : null}
            </div>
        </header>
    );
}
