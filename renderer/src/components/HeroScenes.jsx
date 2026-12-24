import React, { useId } from 'react';
import { HOME_HEROES, normalizeHomeHero } from '../lib/home-hero';

/* Home hero backgrounds: seven DISTINCT compositions drawn in code
 * (no image assets, offline-first), each theme-aware — deep muted
 * tones in dark themes, warm cream with emerald/gold ink in the
 * light/sand themes. Detail stays at the edges/bottom and every
 * accent is translucent, so the greeting, countdown and times above
 * stay calm and readable. The same scene renders inside the hero
 * card and as the picker preview. Gradient ids are namespaced per
 * instance so hero + picker tiles never collide. */

/* Muted palettes: [skyTop, skyMid, skyBottom, ink, softInk] */
const PALETTES = {
    'mihrab-lantern': {
        dark: ['#0d3a2b', '#082a1f', '#051a13', '#c9a86a', '#7fa08d'],
        light: ['#fffaf0', '#f6ecd2', '#eedcb4', '#96700f', '#5d7a68'],
    },
    medallion: {
        dark: ['#14273b', '#0d1c2c', '#08131f', '#bfa05e', '#7d93a8'],
        light: ['#fdf6e3', '#f3e8c8', '#e9d9ae', '#8a6a14', '#6d7f8c'],
    },
    'dunes-crescent': {
        dark: ['#2e2a33', '#1d2226', '#12161a', '#c7ae86', '#8d8474'],
        light: ['#fdf3df', '#f7e7c6', '#efdcb2', '#a07c2c', '#9a8a68'],
    },
    manuscript: {
        dark: ['#2b2417', '#1f1a10', '#14100a', '#c9a86a', '#97865f'],
        light: ['#fffaf0', '#f8eed3', '#f0dfba', '#96700f', '#7a6a42'],
    },
    arcade: {
        dark: ['#26313a', '#1a232b', '#10161c', '#b7aa8c', '#85939c'],
        light: ['#fbf4e2', '#f2e6c9', '#e7d6ae', '#8a6a14', '#6f7d84'],
    },
    'olive-garden': {
        dark: ['#22301f', '#17231a', '#0e1710', '#b3a888', '#93a483'],
        light: ['#fcf6e4', '#f2e9cb', '#e6d9b2', '#7a6a1e', '#6d7f5e'],
    },
    'plain-calm': {
        dark: ['#0d3529', '#08261d', '#051a13', '#c9a86a', '#7fa08d'],
        light: ['#fffaf0', '#f7edd4', '#efe0ba', '#96700f', '#5d7a68'],
    },
};

function Sky({ uid, pal }) {
    return (
        <>
            <defs>
                <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0.7" y2="1">
                    <stop offset="0" stopColor={pal[0]} />
                    <stop offset=".58" stopColor={pal[1]} />
                    <stop offset="1" stopColor={pal[2]} />
                </linearGradient>
                <radialGradient id={`${uid}-glow`} cx=".5" cy=".5" r=".5">
                    <stop offset="0" stopColor={pal[3]} stopOpacity=".20" />
                    <stop offset="1" stopColor={pal[3]} stopOpacity="0" />
                </radialGradient>
            </defs>
            <rect x="-220" width="1640" height="360" fill={`url(#${uid}-sky)`} />
        </>
    );
}

/* 1 — mihrab + hanging lantern + mosque skyline along the base */
function SceneMihrab({ uid, pal }) {
    const arch = (cx, w, top) =>
        `M${cx - w / 2} 360 V${top + w * 0.42} C${cx - w / 2} ${top + w * 0.16} ${cx - w * 0.2} ${top + w * 0.1} ${cx} ${top} C${cx + w * 0.2} ${top + w * 0.1} ${cx + w / 2} ${top + w * 0.16} ${cx + w / 2} ${top + w * 0.42} V360`;
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="950" cy="70" rx="420" ry="190" fill={`url(#${uid}-glow)`} />
            <g fill="none" stroke={pal[3]}>
                <path d={arch(960, 430, 26)} strokeWidth="2" opacity=".5" />
                <path d={arch(960, 356, 58)} strokeWidth="1.3" opacity=".34" />
                <path d={arch(960, 282, 92)} strokeWidth="1" opacity=".2" />
            </g>
            <circle cx="960" cy="22" r="4" fill={pal[3]} opacity=".7" />
            {/* hanging lantern, centre-top between the text zones */}
            <g stroke={pal[3]} fill="none" transform="translate(160 36)">
                <line x1="585" y1="-40" x2="585" y2="52" strokeWidth="1.6" strokeDasharray="3 4" opacity=".8" />
                <circle cx="585" cy="58" r="4" strokeWidth="1.8" />
                <path d="M570 76c2.4-5 6-7.4 15-7.4s12.6 2.4 15 7.4l3.4 6.4h-36.8L570 76Z" fill={pal[3]} stroke="none" opacity=".9" />
                <path d="M571 86h28l3.6 11c1.4 11-.6 22-5.4 30h-24.4c-4.8-8-6.8-19-5.4-30L571 86Z" strokeWidth="1.8" fill={pal[3]} fillOpacity=".10" />
                <path d="M579 86c-2 12-2 26 .8 41M591 86c2 12 2 26-.8 41M585 86v41" strokeWidth="1.1" opacity=".75" />
                <path d="M573 127h24l-3 7h-18l-3-7Z" fill={pal[3]} stroke="none" opacity=".9" />
                <line x1="585" y1="134" x2="585" y2="144" strokeWidth="1.6" />
            </g>
            <ellipse cx="745" cy="144" rx="46" ry="52" fill={`url(#${uid}-glow)`} />
            <circle cx="745" cy="144" r="6" fill={pal[3]} opacity=".85" />
            {/* quiet skyline on the bottom edge only */}
            <g fill={pal[3]} opacity=".16">
                <path d="M-220 360 V330 h330 v-7 a30 30 0 0 1 60 0 v7 h80 V318 h9 v-30 h5 v30 h9 v12 h140 v-9 a46 46 0 0 1 92 0 v9 h140 V320 h9 V288 h5 v32 h9 v10 h110 v-7 a30 30 0 0 1 60 0 v7 h582 V360 Z" />
            </g>
        </>
    );
}

/* 2 — geometric medallion: 8-point star + concentric rings, centred */
function SceneMedallion({ uid, pal }) {
    const star8 = (cx, cy, r) => {
        const pts = [];
        for (let i = 0; i < 16; i += 1) {
            const a = (Math.PI / 8) * i - Math.PI / 2;
            const rad = i % 2 === 0 ? r : r * 0.62;
            pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`);
        }
        return pts.join(' ');
    };
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="960" cy="180" rx="380" ry="210" fill={`url(#${uid}-glow)`} />
            <g fill="none" stroke={pal[3]}>
                <circle cx="960" cy="180" r="168" strokeWidth="1.4" opacity=".38" />
                <circle cx="960" cy="180" r="146" strokeWidth="1" strokeDasharray="2 7" opacity=".45" />
                <polygon points={star8(960, 180, 138)} strokeWidth="2" opacity=".68" />
                <polygon points={star8(960, 180, 104)} strokeWidth="1.2" opacity=".4" transform="rotate(22.5 960 180)" />
                <circle cx="960" cy="180" r="58" strokeWidth="1.2" opacity=".45" />
                <polygon points={star8(960, 180, 44)} strokeWidth="1.4" opacity=".6" />
            </g>
            <circle cx="960" cy="180" r="7" fill={pal[3]} opacity=".7" />
            {/* small corner stars, kept to the edges */}
            <g fill="none" stroke={pal[4]}>
                <polygon points={star8(96, 74, 34)} strokeWidth="1.2" opacity=".5" />
                <polygon points={star8(1104, 286, 34)} strokeWidth="1.2" opacity=".5" />
                <polygon points={star8(1104, 74, 22)} strokeWidth="1" opacity=".38" />
                <polygon points={star8(96, 286, 22)} strokeWidth="1" opacity=".38" />
            </g>
            <g fill={pal[4]}>
                {[220, 380, 820, 980].map((x) => <circle key={x} cx={x} cy="180" r="2.4" opacity=".5" />)}
            </g>
        </>
    );
}

/* 3 — layered dunes + crescent, palms at the far edges */
function SceneDunes({ uid, pal }) {
    const palm = (x, y, s, flip) => (
        <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} fill={pal[2]} opacity=".75">
            <path d="M0 0 C3 -34 2 -62 -4 -88 l7 -2 C9 -60 9 -30 6 0Z" />
            <path d="M0 -90 C-26 -106 -52 -106 -74 -92 C-50 -96 -24 -92 -2 -80Z" />
            <path d="M0 -90 C24 -108 50 -110 74 -98 C50 -100 24 -94 2 -80Z" />
            <path d="M0 -92 C-14 -114 -36 -124 -58 -122 C-36 -112 -16 -100 -2 -84Z" />
            <path d="M0 -92 C14 -116 36 -126 58 -124 C36 -114 16 -102 2 -84Z" />
        </g>
    );
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="1040" cy="86" rx="240" ry="130" fill={`url(#${uid}-glow)`} />
            {/* crescent, top start corner */}
            <path d="M1068 42 a46 46 0 1 0 30 80 a37 37 0 1 1-30-80z" fill={pal[3]} opacity=".55" />
            <g fill={pal[4]}>
                {[[420, 60], [560, 38], [700, 72], [860, 44], [1010, 66], [1120, 40], [640, 110], [940, 112]]
                    .map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.2 : 1.5} opacity=".45" />)}
            </g>
            <path d="M-220 238 Q200 196 600 228 T1420 218 V360 H-220Z" fill={pal[4]} opacity=".22" />
            <path d="M-220 282 Q220 236 640 270 T1420 262 V360 H-220Z" fill={pal[2]} opacity=".5" />
            <path d="M-220 282 Q220 236 640 270 T1420 262" fill="none" stroke={pal[3]} strokeWidth="1.6" opacity=".4" />
            <path d="M-220 326 Q260 288 720 316 T1420 310 V360 H-220Z" fill={pal[2]} opacity=".78" />
            {palm(72, 336, 0.9, false)}
            {palm(1136, 340, 0.78, true)}
        </>
    );
}

/* 4 — manuscript: double frame, corner rosettes, ruled lines, seal */
function SceneManuscript({ uid, pal }) {
    const rosette = (cx, cy) => (
        <g fill="none" stroke={pal[3]}>
            <circle cx={cx} cy={cy} r="17" strokeWidth="1.4" opacity=".65" />
            <circle cx={cx} cy={cy} r="10" strokeWidth="1" opacity=".5" />
            {[0, 45, 90, 135].map((a) => (
                <line key={a} x1={cx - 15} y1={cy} x2={cx + 15} y2={cy} strokeWidth="1" opacity=".45"
                    transform={`rotate(${a} ${cx} ${cy})`} />
            ))}
            <circle cx={cx} cy={cy} r="3" fill={pal[3]} stroke="none" opacity=".8" />
        </g>
    );
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="600" cy="180" rx="520" ry="190" fill={`url(#${uid}-glow)`} />
            <g fill="none" stroke={pal[3]}>
                <rect x="22" y="18" width="1156" height="324" rx="14" strokeWidth="1.8" opacity=".55" />
                <rect x="36" y="32" width="1128" height="296" rx="10" strokeWidth="1" opacity=".38" />
            </g>
            {rosette(64, 60)}{rosette(1136, 60)}{rosette(64, 300)}{rosette(1136, 300)}
            {/* faint ruled lines across the middle band */}
            <g stroke={pal[4]} strokeWidth="1" opacity=".28">
                {[118, 152, 186, 220, 254].map((y) => <line key={y} x1="150" y1={y} x2="1050" y2={y} />)}
            </g>
            {/* marginal medallions + a wax-seal-like roundel */}
            <g fill="none" stroke={pal[3]}>
                <circle cx="600" cy="52" r="15" strokeWidth="1.4" opacity=".6" />
                <path d="M600 41 l3.4 7.6 7.6 3.4 -7.6 3.4 -3.4 7.6 -3.4 -7.6 -7.6 -3.4 7.6 -3.4Z" strokeWidth="1" opacity=".7" />
                <circle cx="600" cy="308" r="15" strokeWidth="1.4" opacity=".6" />
                <path d="M600 297 l3.4 7.6 7.6 3.4 -7.6 3.4 -3.4 7.6 -3.4 -7.6 -7.6 -3.4 7.6 -3.4Z" strokeWidth="1" opacity=".7" />
            </g>
        </>
    );
}

/* 5 — arcade: a row of arches (riwaq) with floor perspective */
function SceneArcade({ uid, pal }) {
    const cols = [60, 240, 420, 600, 780, 960, 1140];
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="600" cy="90" rx="560" ry="150" fill={`url(#${uid}-glow)`} />
            <rect x="-220" y="96" width="1640" height="10" fill={pal[2]} opacity=".55" />
            <line x1="-220" y1="92" x2="1420" y2="92" stroke={pal[3]} strokeWidth="1.6" opacity=".45" />
            <g fill="none" stroke={pal[3]} strokeWidth="2">
                {cols.slice(0, -1).map((x, i) => (
                    <path key={x} d={`M${x} 360 V196 a90 92 0 0 1 180 0 V360`} opacity={i % 2 ? .3 : .42} />
                ))}
            </g>
            <g fill={pal[2]} opacity=".6">
                {cols.map((x) => <rect key={x} x={x - 11} y="188" width="22" height="172" rx="5" />)}
            </g>
            <g fill={pal[3]}>
                {cols.map((x) => <circle key={x} cx={x} cy="196" r="4" opacity=".55" />)}
            </g>
            {/* floor perspective lines converging to the centre */}
            <g stroke={pal[4]} strokeWidth="1" opacity=".3">
                {[60, 300, 600, 900, 1140].map((x) => <line key={x} x1={x} y1="360" x2="600" y2="300" />)}
                <line x1="-220" y1="332" x2="1420" y2="332" />
            </g>
        </>
    );
}

/* 6 — olive garden: branches in the top corners, fountain at the base */
function SceneGarden({ uid, pal }) {
    const branch = (flip) => (
        <g transform={flip ? 'translate(1200 0) scale(-1 1)' : undefined}>
            <path d="M-10 30 C120 44 220 96 292 178" fill="none" stroke={pal[4]} strokeWidth="3" opacity=".55" />
            <path d="M40 36 C120 78 176 132 210 206" fill="none" stroke={pal[4]} strokeWidth="2.2" opacity=".42" />
            <g fill={pal[4]}>
                {[[58, 40, -28], [112, 56, -18], [164, 82, -6], [212, 116, 8], [252, 154, 22],
                    [84, 66, 24], [140, 96, 34], [188, 136, 44], [30, 30, -40]]
                    .map(([x, y, a], i) => (
                        <ellipse key={i} cx={x} cy={y} rx="26" ry="8.5" opacity={i % 2 ? .34 : .46}
                            transform={`rotate(${a} ${x} ${y})`} />
                    ))}
            </g>
            <g fill={pal[3]}>
                {[[96, 72], [176, 112], [232, 150]].map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r="6" opacity=".5" />
                ))}
            </g>
        </g>
    );
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="600" cy="120" rx="420" ry="170" fill={`url(#${uid}-glow)`} />
            {branch(false)}{branch(true)}
            {/* cypress silhouettes at the sides */}
            <g fill={pal[2]} opacity=".65">
                <path d="M52 360 C38 280 40 200 52 128 C64 200 66 280 52 360Z" />
                <path d="M1148 360 C1134 280 1136 200 1148 128 C1160 200 1162 280 1148 360Z" />
            </g>
            {/* fountain: basin + three water arcs, bottom centre */}
            <g fill="none" stroke={pal[3]}>
                <path d="M960 330 C926 282 900 262 858 250 M960 330 C960 276 960 252 960 232 M960 330 C994 282 1020 262 1062 250"
                    strokeWidth="1.8" opacity=".5" />
                <ellipse cx="960" cy="334" rx="150" ry="17" strokeWidth="1.8" opacity=".55" />
                <ellipse cx="960" cy="334" rx="104" ry="11" strokeWidth="1" opacity=".38" />
            </g>
            <path d="M-220 360 V344 Q600 326 1420 344 V360Z" fill={pal[2]} opacity=".55" />
        </>
    );
}

/* 7 — plain calm: soft glow + thin double frame, no scene */
function ScenePlain({ uid, pal }) {
    return (
        <>
            <Sky uid={uid} pal={pal} />
            <ellipse cx="600" cy="40" rx="560" ry="200" fill={`url(#${uid}-glow)`} />
            <g fill="none" stroke={pal[3]}>
                <rect x="18" y="16" width="1164" height="328" rx="16" strokeWidth="1.4" opacity=".42" />
                <rect x="30" y="28" width="1140" height="304" rx="12" strokeWidth="1" opacity=".26" />
                <path d="M600 16 l7 10 -7 10 -7 -10Z" fill={pal[3]} stroke="none" opacity=".65" />
                <path d="M600 324 l7 10 -7 10 -7 -10Z" fill={pal[3]} stroke="none" opacity=".65" />
            </g>
        </>
    );
}

const SCENES = {
    'mihrab-lantern': SceneMihrab,
    medallion: SceneMedallion,
    'dunes-crescent': SceneDunes,
    manuscript: SceneManuscript,
    arcade: SceneArcade,
    'olive-garden': SceneGarden,
    'plain-calm': ScenePlain,
};

export function HeroScene({ hero, className, light, preview }) {
    const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
    const key = normalizeHomeHero(hero);
    const Scene = SCENES[key];
    const pal = PALETTES[key][light ? 'light' : 'dark'];
    return (
        <svg className={className} viewBox={preview ? '600 0 800 360' : '0 0 1600 360'} preserveAspectRatio="xMidYMid slice"
            aria-hidden="true" focusable="false">
            <g transform="translate(200 0)"><Scene uid={`hero${raw}`} pal={pal} /></g>
        </svg>
    );
}

/* Shared picker (Settings + the home hero toggle): live previews of
 * every design in the current theme, one tap to apply + persist. */
export function HeroBackgroundPicker({ value, light, onPick }) {
    const active = normalizeHomeHero(value);
    return (
        <div className="hero-picker" role="radiogroup" aria-label="خلفية هيرو الرئيسية">
            {HOME_HEROES.map((h) => {
                const on = active === h.key;
                return (
                    <button key={h.key} type="button" role="radio" aria-checked={on}
                        aria-label={`${h.label} — ${h.hint}`}
                        className={`hero-tile ${on ? 'on' : ''}`}
                        onClick={() => onPick(h.key)}>
                        <span className="hero-tile-art">
                            <HeroScene hero={h.key} className="hero-tile-scene" light={light} preview />
                        </span>
                        <span className="hero-tile-label">{h.label}</span>
                        <span className="hero-tile-hint">{h.hint}</span>
                        {on ? <span className="hero-tile-check" aria-hidden="true">✓</span> : null}
                    </button>
                );
            })}
        </div>
    );
}
