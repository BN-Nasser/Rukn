import React, { useId } from 'react';

/* Distinct premium wallpaper scenes (§3.7 rework).
 * Every design is its OWN composition — skyline, mihrab interior,
 * geometric medallion, dunes, manuscript, coast, courtyard,
 * mountains, star dome — not one lattice recolored. Layered SVG
 * with atmospheric depth: gradient skies, blurred mist/glow,
 * far/mid/near silhouettes, lit windows, reflections.
 * No binary assets; the same scene renders full-screen (slice)
 * and as a light picker preview. Gradient ids are namespaced per
 * instance so the picker grid + app layer never collide. */

const STAR_FIELD = Array.from({ length: 90 }, (_, i) => {
    const x = (i * 173 + 41) % 1600;
    const y = (i * 97 + 23) % 560;
    const r = 0.8 + ((i * 7) % 10) / 6;
    return [x, y, r, 0.35 + ((i * 13) % 10) / 16];
});

function Stars({ n = 90, opacity = 1 }) {
    return (
        <g fill="#FFF3D0" opacity={opacity}>
            {STAR_FIELD.slice(0, n).map(([x, y, r, o], i) => (
                <circle key={i} cx={x} cy={y} r={r} opacity={o} />
            ))}
            {STAR_FIELD.slice(0, 7).map(([x, y], i) => (
                <path key={`f${i}`} opacity=".75"
                    d={`M${x} ${y - 9} l2.2 6.8 6.8 2.2 -6.8 2.2 -2.2 6.8 -2.2 -6.8 -6.8 -2.2 6.8 -2.2z`} />
            ))}
        </g>
    );
}

function Crescent({ uid, x, y, r, fill = '#F6D98B' }) {
    const id = `${uid}-cres`;
    return (
        <g>
            <circle cx={x} cy={y} r={r * 2.1} fill={fill} opacity=".12" />
            <circle cx={x} cy={y} r={r * 1.45} fill={fill} opacity=".14" />
            <mask id={id}>
                <rect x={x - r * 2} y={y - r * 2} width={r * 4} height={r * 4} fill="black" />
                <circle cx={x} cy={y} r={r} fill="white" />
                <circle cx={x + r * 0.44} cy={y - r * 0.2} r={r * 0.85} fill="black" />
            </mask>
            <circle cx={x} cy={y} r={r} fill={fill} mask={`url(#${id})`} />
        </g>
    );
}

/* Row of arched lit windows. */
function LitWindows({ x, y, count, gap = 34, w = 13, h = 30, fill = '#FFC978', opacity = 0.92 }) {
    return (
        <g fill={fill} opacity={opacity}>
            {Array.from({ length: count }, (_, i) => {
                const wx = x + i * gap;
                return <path key={i} d={`M${wx} ${y} v-${h - w / 2} a${w / 2} ${w / 2 + 3} 0 0 1 ${w} 0 v${h - w / 2}z`} />;
            })}
        </g>
    );
}

/* Slender minaret with balcony + conical cap, base at (x, y). */
function Minaret({ x, y, h = 300, fill, lit = '#FFC978' }) {
    const w = Math.max(16, h * 0.075);
    return (
        <g fill={fill}>
            <rect x={x - w / 2} y={y - h} width={w} height={h} />
            <rect x={x - w * 0.95} y={y - h * 0.72} width={w * 1.9} height={h * 0.035} rx={3} />
            <rect x={x - w * 0.8} y={y - h * 0.45} width={w * 1.6} height={h * 0.03} rx={3} />
            <path d={`M${x - w * 0.85} ${y - h} L${x} ${y - h * 1.22} L${x + w * 0.85} ${y - h}Z`} />
            <rect x={x - 1.6} y={y - h * 1.3} width={3.2} height={h * 0.09} />
            <circle cx={x} cy={y - h * 1.32} r={h * 0.018} fill={lit} />
            <rect x={x - 3.5} y={y - h * 0.66} width={7} height={h * 0.07} rx={3.5} fill={lit} opacity=".9" />
            <rect x={x - 3.5} y={y - h * 0.38} width={7} height={h * 0.07} rx={3.5} fill={lit} opacity=".75" />
        </g>
    );
}

/* Domed hall, base centered at (x, y), width w. */
function DomedHall({ x, y, w = 340, fill, lit = '#FFC978', windows = 7 }) {
    const h = w * 0.34;
    const domeR = w * 0.30;
    return (
        <g fill={fill}>
            <rect x={x - w / 2} y={y - h} width={w} height={h} />
            <path d={`M${x - w / 2} ${y - h} C${x - w / 2} ${y - h - w * 0.16} ${x - domeR - w * 0.1} ${y - h - w * 0.14} ${x - domeR} ${y - h - w * 0.1} L${x - domeR} ${y - h}Z`} />
            <path d={`M${x + w / 2} ${y - h} C${x + w / 2} ${y - h - w * 0.16} ${x + domeR + w * 0.1} ${y - h - w * 0.14} ${x + domeR} ${y - h - w * 0.1} L${x + domeR} ${y - h}Z`} />
            <path d={`M${x - domeR} ${y - h} C${x - domeR} ${y - h - domeR * 1.15} ${x - domeR * 0.42} ${y - h - domeR * 1.5} ${x} ${y - h - domeR * 1.95} C${x + domeR * 0.42} ${y - h - domeR * 1.5} ${x + domeR} ${y - h - domeR * 1.15} ${x + domeR} ${y - h}Z`} />
            <rect x={x - 2.5} y={y - h - domeR * 2.3} width={5} height={domeR * 0.42} />
            <circle cx={x} cy={y - h - domeR * 2.38} r={7} fill={lit} />
            <LitWindows x={x - w / 2 + w * 0.09} y={y - h * 0.22} count={windows}
                gap={(w * 0.82) / Math.max(1, windows - 1)} w={w * 0.045} h={h * 0.52} fill={lit} />
        </g>
    );
}

function Palm({ x, y, s = 1, fill = '#0A1F18', flip = false }) {
    const fronds = [-70, -45, -20, 5, 32, 58, 82];
    return (
        <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} stroke={fill} fill="none" strokeLinecap="round">
            <path d="M0 0 C6 -70 10 -130 26 -190" strokeWidth="13" />
            <g strokeWidth="7">
                {fronds.map((a, i) => {
                    const rad = (a * Math.PI) / 180;
                    const ex = 26 + Math.sin(rad) * 118;
                    const ey = -190 - Math.cos(rad) * 62 + Math.abs(Math.sin(rad)) * 46;
                    return <path key={i} d={`M26 -190 Q${26 + Math.sin(rad) * 70} ${-190 - Math.cos(rad) * 66} ${ex} ${ey}`} />;
                })}
            </g>
            <circle cx="18" cy="-178" r="9" fill={fill} stroke="none" />
            <circle cx="36" cy="-174" r="8" fill={fill} stroke="none" />
        </g>
    );
}

function Cypress({ x, y, h = 220, fill = '#0C2B1E' }) {
    return (
        <path fill={fill}
            d={`M${x} ${y - h} C${x + h * 0.13} ${y - h * 0.72} ${x + h * 0.11} ${y - h * 0.3} ${x + h * 0.07} ${y} L${x - h * 0.07} ${y} C${x - h * 0.11} ${y - h * 0.3} ${x - h * 0.13} ${y - h * 0.72} ${x} ${y - h}Z`} />
    );
}

/* Hanging lantern on a chain from (x, yTop). */
function Lantern({ x, yTop, drop = 150, s = 1, glow = '#FFC978' }) {
    const y = yTop + drop;
    return (
        <g>
            <line x1={x} y1={yTop} x2={x} y2={y} stroke="#E7C46A" strokeWidth="2" opacity=".55" strokeDasharray="5 6" />
            <circle cx={x} cy={y + 34 * s} r={52 * s} fill={glow} opacity=".16" />
            <circle cx={x} cy={y + 34 * s} r={30 * s} fill={glow} opacity=".2" />
            <g transform={`translate(${x} ${y}) scale(${s})`}>
                <path d="M-16 0 h32 l-6 12 h-20z" fill="#8A6A24" />
                <path d="M-20 12 h40 l-7 44 h-26z" fill="#F8D98A" opacity=".95" />
                <path d="M-20 12 h40 l-7 44 h-26z" fill="none" stroke="#8A6A24" strokeWidth="3" />
                <path d="M0 12 v44 M-13 12 l4 44 M13 12 l-4 44" stroke="#8A6A24" strokeWidth="2.4" />
                <path d="M-13 56 h26 l-13 16z" fill="#8A6A24" />
                <circle cx="0" cy="34" r="7" fill="#FFF3D0" />
            </g>
        </g>
    );
}

function Mist({ uid, y, h = 90, fill = '#CFE8DC', opacity = 0.16 }) {
    return (
        <g filter={`url(#${uid}-soft)`} fill={fill} opacity={opacity}>
            <ellipse cx="320" cy={y} rx="520" ry={h / 2} />
            <ellipse cx="1150" cy={y + 18} rx="620" ry={h / 2} />
        </g>
    );
}

function Defs({ uid, children }) {
    return (
        <defs>
            <filter id={`${uid}-soft`} x="-40%" y="-60%" width="180%" height="220%">
                <feGaussianBlur stdDeviation="26" />
            </filter>
            <filter id={`${uid}-soft2`} x="-40%" y="-60%" width="180%" height="220%">
                <feGaussianBlur stdDeviation="9" />
            </filter>
            {children}
        </defs>
    );
}

/* 1 — Mosque skyline at night: three silhouette depths over mist. */
function SceneSkyline({ uid }) {
    return (
        <>
            <Defs uid={uid}>
                <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#050E24" /><stop offset=".45" stopColor="#0A2440" />
                    <stop offset=".78" stopColor="#0E3A3A" /><stop offset="1" stopColor="#07231D" />
                </linearGradient>
                <radialGradient id={`${uid}-horizon`} cx=".5" cy=".5" r=".5">
                    <stop offset="0" stopColor="#E7C46A" stopOpacity=".34" />
                    <stop offset="1" stopColor="#E7C46A" stopOpacity="0" />
                </radialGradient>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-sky)`} />
            <Stars />
            <Crescent uid={uid} x={1290} y={168} r={62} />
            <ellipse cx="800" cy="760" rx="980" ry="330" fill={`url(#${uid}-horizon)`} />
            {/* far city */}
            <g fill="#123650" opacity=".75">
                <path d="M0 1000 V720 h120 v-60 a55 55 0 0 1 110 0 v60 h90 v-110 h16 v110 h130 v-46 a70 70 0 0 1 140 0 v46 h180 v-90 h14 v90 h150 v-52 a62 62 0 0 1 124 0 v52 h140 v-120 h16 v120 h170 v280z" />
            </g>
            <LitWindows x={70} y={800} count={9} gap={92} w={10} h={22} opacity={0.4} />
            <LitWindows x={980} y={790} count={7} gap={88} w={10} h={22} opacity={0.35} />
            <Mist uid={uid} y={745} opacity={0.13} />
            {/* mid mosques */}
            <g opacity=".92">
                <DomedHall x={300} y={905} w={330} fill="#0B2C33" windows={6} />
                <Minaret x={108} y={905} h={330} fill="#0B2C33" />
                <DomedHall x={1330} y={915} w={300} fill="#0A2A30" windows={5} />
                <Minaret x={1505} y={915} h={300} fill="#0A2A30" />
            </g>
            {/* hero mosque */}
            <DomedHall x={800} y={985} w={560} fill="#051B17" windows={9} />
            <Minaret x={472} y={985} h={520} fill="#051B17" />
            <Minaret x={1128} y={985} h={520} fill="#051B17" />
            <path d="M472 470 Q800 600 1128 470" fill="none" stroke="#E7C46A" strokeWidth="2" opacity=".5" strokeDasharray="1 14" strokeLinecap="round" />
            <Mist uid={uid} y={955} h={70} opacity={0.12} />
            <rect y="930" width="1600" height="70" fill="#03120E" opacity=".55" />
        </>
    );
}

/* 2 — Mihrab interior: nested pointed arches, lanterns, carpet. */
function SceneMihrab({ uid }) {
    const arch = (cx, w, top, base) =>
        `M${cx - w / 2} ${base} V${top + w * 0.42} C${cx - w / 2} ${top + w * 0.16} ${cx - w * 0.2} ${top + w * 0.1} ${cx} ${top} C${cx + w * 0.2} ${top + w * 0.1} ${cx + w / 2} ${top + w * 0.16} ${cx + w / 2} ${top + w * 0.42} V${base}Z`;
    return (
        <>
            <Defs uid={uid}>
                <linearGradient id={`${uid}-wall`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#0B3D2E" /><stop offset=".6" stopColor="#072A20" />
                    <stop offset="1" stopColor="#04170F" />
                </linearGradient>
                <radialGradient id={`${uid}-niche`} cx=".5" cy=".34" r=".75">
                    <stop offset="0" stopColor="#F2D488" /><stop offset=".45" stopColor="#B98A35" />
                    <stop offset="1" stopColor="#5E4312" />
                </radialGradient>
                <linearGradient id={`${uid}-floor`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#123B2C" /><stop offset="1" stopColor="#03120C" />
                </linearGradient>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-wall)`} />
            {/* side arcades */}
            {[150, 1450].map((cx) => (
                <g key={cx}>
                    <path d={arch(cx, 300, 210, 820)} fill="#06231A" stroke="#C9A24B" strokeWidth="3" strokeOpacity=".5" />
                    <path d={arch(cx, 240, 270, 820)} fill="#0A3527" stroke="#E7C46A" strokeWidth="2" strokeOpacity=".35" />
                    <LitWindows x={cx - 52} y={700} count={3} gap={52} w={20} h={64} opacity={0.55} />
                </g>
            ))}
            {/* nested central arches */}
            <path d={arch(800, 760, 70, 850)} fill="#0A3527" stroke="#E7C46A" strokeWidth="4" strokeOpacity=".65" />
            <path d={arch(800, 660, 130, 850)} fill="#08301F" stroke="#C9A24B" strokeWidth="3" strokeOpacity=".55" />
            <path d={arch(800, 540, 205, 850)} fill={`url(#${uid}-niche)`} />
            {/* muqarnas tiers inside the niche */}
            <g fill="none" stroke="#4A3408" strokeWidth="3" opacity=".55">
                {[0, 1, 2, 3].map((i) => (
                    <path key={i} d={arch(800, 470 - i * 86, 262 + i * 74, 850)} />
                ))}
            </g>
            <path d={arch(800, 210, 520, 850)} fill="#2E2004" opacity=".85" />
            <path d={arch(800, 150, 575, 850)} fill="#120B01" />
            <circle cx="800" cy="330" r="46" fill="none" stroke="#FFF3D0" strokeWidth="3" opacity=".8" />
            <path d="M800 292 l11 27 27 11 -27 11 -11 27 -11 -27 -27 -11 27 -11z" fill="#FFF3D0" opacity=".9" />
            {/* light rays + lanterns */}
            <path d="M800 300 L430 1000 L1170 1000Z" fill="#F6D98B" opacity=".07" />
            <Lantern x={800} yTop={0} drop={120} s={1.25} />
            <Lantern x={520} yTop={0} drop={230} s={0.95} />
            <Lantern x={1080} yTop={0} drop={230} s={0.95} />
            <Lantern x={300} yTop={0} drop={330} s={0.8} />
            <Lantern x={1300} yTop={0} drop={330} s={0.8} />
            {/* carpet floor in perspective */}
            <path d="M0 850 H1600 V1000 H0Z" fill={`url(#${uid}-floor)`} />
            <path d="M560 850 H1040 L1250 1000 H350Z" fill="#5E1F24" opacity=".85" />
            <path d="M620 850 H980 L1120 1000 H480Z" fill="none" stroke="#E7C46A" strokeWidth="3" opacity=".55" />
            {[872, 902, 940, 982].map((y, i) => (
                <line key={y} x1={560 - i * 52} y1={y} x2={1040 + i * 52} y2={y} stroke="#E7C46A" strokeWidth="2" opacity=".3" />
            ))}
        </>
    );
}

/* 3 — Geometric arabesque: giant girih medallion, gold on midnight. */
function SceneMedallion({ uid }) {
    const star8 = (cx, cy, r, rot = 0) => Array.from({ length: 16 }, (_, i) => {
        const a = ((i * 22.5 + rot) * Math.PI) / 180;
        const rr = i % 2 === 0 ? r : r * 0.62;
        return `${i === 0 ? 'M' : 'L'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
    }).join(' ') + 'Z';
    const ring = Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180;
        return [800 + Math.cos(a) * 470, 500 + Math.sin(a) * 470];
    });
    return (
        <>
            <Defs uid={uid}>
                <radialGradient id={`${uid}-bg`} cx=".5" cy=".46" r=".85">
                    <stop offset="0" stopColor="#173A34" /><stop offset=".55" stopColor="#0A2422" />
                    <stop offset="1" stopColor="#04120F" />
                </radialGradient>
                <pattern id={`${uid}-lattice`} width="96" height="96" patternUnits="userSpaceOnUse">
                    <g fill="none" stroke="#E7C46A" strokeOpacity=".1">
                        <path d="M48 4 92 48 48 92 4 48Z" /><rect x="24" y="24" width="48" height="48" />
                        <circle cx="48" cy="48" r="9" />
                    </g>
                </pattern>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-bg)`} />
            <rect width="1600" height="1000" fill={`url(#${uid}-lattice)`} />
            {/* corner quarter-medallions */}
            {[[0, 0], [1600, 0], [0, 1000], [1600, 1000]].map(([cx, cy], i) => (
                <g key={i} fill="none" stroke="#C9A24B" opacity=".4">
                    <circle cx={cx} cy={cy} r="210" strokeWidth="2.5" />
                    <circle cx={cx} cy={cy} r="160" strokeWidth="1.6" />
                    <path d={star8(cx, cy, 150)} strokeWidth="2" />
                </g>
            ))}
            {/* satellite stars */}
            {ring.map(([x, y], i) => (
                <path key={i} d={star8(x, y, 44, 11)} fill="#0E2E28" stroke="#E7C46A" strokeWidth="2" strokeOpacity=".75" />
            ))}
            <circle cx="800" cy="500" r="470" fill="none" stroke="#C9A24B" strokeWidth="2" strokeDasharray="3 12" opacity=".6" />
            {/* main medallion */}
            <circle cx="800" cy="500" r="392" fill="#071E1A" stroke="#E7C46A" strokeWidth="4" />
            <circle cx="800" cy="500" r="362" fill="none" stroke="#C9A24B" strokeWidth="1.8" opacity=".7" />
            <path d={star8(800, 500, 348)} fill="#0C2E26" stroke="#E7C46A" strokeWidth="3.5" />
            <path d={star8(800, 500, 348, 22.5)} fill="none" stroke="#C9A24B" strokeWidth="2" opacity=".65" />
            <path d={star8(800, 500, 252, 11)} fill="#10382C" stroke="#F2D488" strokeWidth="3" />
            <circle cx="800" cy="500" r="168" fill="#071E1A" stroke="#E7C46A" strokeWidth="3" />
            <path d={star8(800, 500, 150)} fill="none" stroke="#F2D488" strokeWidth="2.6" />
            <circle cx="800" cy="500" r="86" fill="#C9A24B" />
            <circle cx="800" cy="500" r="86" fill="none" stroke="#FFF3D0" strokeWidth="2.5" />
            <path d={star8(800, 500, 62, 11)} fill="#0B3D2E" />
            <circle cx="800" cy="500" r="17" fill="#F6D98B" />
        </>
    );
}

/* 4 — Desert dunes at dawn: rim-lit ridges, palms, distant mosque. */
function SceneDunes({ uid }) {
    return (
        <>
            <Defs uid={uid}>
                <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#1B2A52" /><stop offset=".38" stopColor="#5A3A5E" />
                    <stop offset=".62" stopColor="#C96F4A" /><stop offset=".8" stopColor="#F2B26B" />
                    <stop offset="1" stopColor="#F8D98A" />
                </linearGradient>
                <radialGradient id={`${uid}-sun`} cx=".5" cy=".5" r=".5">
                    <stop offset="0" stopColor="#FFF3D0" /><stop offset=".32" stopColor="#F8C978" stopOpacity=".9" />
                    <stop offset="1" stopColor="#F8C978" stopOpacity="0" />
                </radialGradient>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-sky)`} />
            <Stars n={46} opacity={0.65} />
            <circle cx="800" cy="640" r="330" fill={`url(#${uid}-sun)`} />
            <circle cx="800" cy="640" r="92" fill="#FFF0C4" />
            {/* birds */}
            <g fill="none" stroke="#2A1E33" strokeWidth="3.4" strokeLinecap="round" opacity=".8">
                {[[330, 240, 1], [430, 290, .75], [1180, 215, .9], [1285, 272, .65]].map(([x, y, s], i) => (
                    <path key={i} d={`M${x - 26 * s} ${y} Q${x - 8 * s} ${y - 15 * s} ${x} ${y} Q${x + 8 * s} ${y - 15 * s} ${x + 26 * s} ${y}`} />
                ))}
            </g>
            {/* dune layers, far to near, each rim-lit on its crest */}
            <path d="M0 660 C300 590 560 690 860 640 C1150 592 1380 660 1600 620 V1000 H0Z" fill="#8A5638" />
            <path d="M0 660 C300 590 560 690 860 640 C1150 592 1380 660 1600 620" fill="none" stroke="#F8D98A" strokeWidth="3" opacity=".55" />
            <g opacity=".95">
                <DomedHall x={1255} y={668} w={190} fill="#4A2C20" windows={5} lit="#FFE2A8" />
                <Minaret x={1128} y={668} h={185} fill="#4A2C20" lit="#FFE2A8" />
            </g>
            <path d="M0 760 C260 680 620 800 940 738 C1220 685 1430 758 1600 722 V1000 H0Z" fill="#5E3A26" />
            <path d="M0 760 C260 680 620 800 940 738 C1220 685 1430 758 1600 722" fill="none" stroke="#F2B26B" strokeWidth="3.5" opacity=".6" />
            <Palm x={238} y={838} s={1.15} fill="#2E1B12" />
            <Palm x={348} y={862} s={0.85} fill="#241509" flip />
            <path d="M0 880 C340 800 760 930 1120 866 C1340 828 1500 884 1600 858 V1000 H0Z" fill="#33200F" />
            <path d="M0 880 C340 800 760 930 1120 866 C1340 828 1500 884 1600 858" fill="none" stroke="#E7A45A" strokeWidth="3" opacity=".5" />
            <Palm x={1408} y={985} s={1.35} fill="#180D05" flip />
            <g stroke="#180D05" strokeWidth="4" strokeLinecap="round" opacity=".75">
                {[0, 1, 2, 3, 4].map((i) => (
                    <path key={i} d={`M${620 + i * 56} ${946 + (i % 2) * 14} q4 -26 -6 -40 M${620 + i * 56} ${946 + (i % 2) * 14} q-2 -28 -16 -38`} fill="none" />
                ))}
            </g>
        </>
    );
}

/* 5 — Illuminated manuscript: parchment, shamsa medallion, border. */
function SceneManuscript({ uid }) {
    const petals = Array.from({ length: 24 }, (_, i) => (i * 15 * Math.PI) / 180);
    return (
        <>
            <Defs uid={uid}>
                <radialGradient id={`${uid}-parch`} cx=".5" cy=".42" r=".95">
                    <stop offset="0" stopColor="#F8EFDA" /><stop offset=".62" stopColor="#EFDFBC" />
                    <stop offset="1" stopColor="#D9BE8C" />
                </radialGradient>
                <pattern id={`${uid}-border`} width="56" height="56" patternUnits="userSpaceOnUse">
                    <g fill="none" stroke="#8A6A24" strokeOpacity=".55" strokeWidth="1.6">
                        <path d="M28 4 52 28 28 52 4 28Z" /><circle cx="28" cy="28" r="6" />
                    </g>
                </pattern>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-parch)`} />
            {/* age stains */}
            <g fill="#B98A35" filter={`url(#${uid}-soft)`}>
                <ellipse cx="240" cy="850" rx="260" ry="110" opacity=".18" />
                <ellipse cx="1400" cy="160" rx="230" ry="100" opacity=".15" />
                <ellipse cx="800" cy="500" rx="560" ry="330" opacity=".08" />
            </g>
            {/* illuminated double border */}
            <rect x="46" y="46" width="1508" height="908" fill={`url(#${uid}-border)`} opacity=".5" />
            <rect x="46" y="46" width="1508" height="908" fill="none" stroke="#8A6A24" strokeWidth="5" />
            <rect x="118" y="118" width="1364" height="764" fill="#F6ECD2" fillOpacity=".55" stroke="#8A6A24" strokeWidth="3" />
            <rect x="136" y="136" width="1328" height="728" fill="none" stroke="#B98A35" strokeWidth="1.6" />
            {/* corner medallions */}
            {[[118, 118], [1482, 118], [118, 882], [1482, 882]].map(([cx, cy], i) => (
                <g key={i}>
                    <circle cx={cx} cy={cy} r="52" fill="#0B3D2E" stroke="#C9A24B" strokeWidth="4" />
                    <circle cx={cx} cy={cy} r="34" fill="none" stroke="#E7C46A" strokeWidth="2" />
                    <path d={`M${cx} ${cy - 24} l7 17 17 7 -17 7 -7 17 -7 -17 -17 -7 17 -7z`} fill="#E7C46A" />
                </g>
            ))}
            {/* faint ruled lines */}
            <g stroke="#8A6A24" strokeWidth="1.4" opacity=".22">
                {Array.from({ length: 9 }, (_, i) => (
                    <line key={i} x1="300" y1={268 + i * 58} x2="1300" y2={268 + i * 58} />
                ))}
            </g>
            {/* central shamsa */}
            <g>
                {petals.map((a, i) => (
                    <ellipse key={i} cx={800 + Math.cos(a) * 238} cy={500 + Math.sin(a) * 238}
                        rx="30" ry="13" fill={i % 2 ? '#C9A24B' : '#0B3D2E'} opacity=".9"
                        transform={`rotate(${(a * 180) / Math.PI} ${800 + Math.cos(a) * 238} ${500 + Math.sin(a) * 238})`} />
                ))}
                <circle cx="800" cy="500" r="212" fill="#0B3D2E" stroke="#C9A24B" strokeWidth="6" />
                <circle cx="800" cy="500" r="182" fill="none" stroke="#E7C46A" strokeWidth="2.4" />
                <circle cx="800" cy="500" r="150" fill="#F6ECD2" stroke="#8A6A24" strokeWidth="3" />
                {petals.slice(0, 12).map((a, i) => (
                    <circle key={i} cx={800 + Math.cos(a * 2) * 118} cy={500 + Math.sin(a * 2) * 118} r="17"
                        fill="none" stroke="#8A6A24" strokeWidth="2.2" />
                ))}
                <path d="M800 408 l24 68 68 24 -68 24 -24 68 -24 -68 -68 -24 68 -24z" fill="#C9A24B" />
                <circle cx="800" cy="500" r="30" fill="#0B3D2E" />
                <circle cx="800" cy="500" r="13" fill="#E7C46A" />
            </g>
            {/* side finials */}
            {[300, 1300].map((cx) => (
                <g key={cx} stroke="#8A6A24" fill="#C9A24B">
                    <line x1={cx} y1="300" x2={cx} y2="700" strokeWidth="2.4" />
                    <circle cx={cx} cy="500" r="26" fill="#0B3D2E" strokeWidth="3" />
                    <path d={`M${cx} 478 l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6z`} stroke="none" />
                    <circle cx={cx} cy="330" r="9" stroke="none" /><circle cx={cx} cy="670" r="9" stroke="none" />
                </g>
            ))}
        </>
    );
}

/* 6 — Coast under the moon: sea, reflection, shore mosque, boat. */
function SceneCoast({ uid }) {
    const shimmer = Array.from({ length: 26 }, (_, i) => {
        const y = 618 + i * 14.5;
        const w = 26 + i * 7.5 + ((i * 37) % 30);
        const x = 1115 + ((i * 53) % 60) - 30;
        return [x, y, w];
    });
    return (
        <>
            <Defs uid={uid}>
                <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#060D2E" /><stop offset=".55" stopColor="#12265C" />
                    <stop offset="1" stopColor="#1D4A6B" />
                </linearGradient>
                <linearGradient id={`${uid}-sea`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#1D4A6B" /><stop offset=".4" stopColor="#0E2C4E" />
                    <stop offset="1" stopColor="#050F26" />
                </linearGradient>
                <radialGradient id={`${uid}-moon`} cx=".5" cy=".5" r=".5">
                    <stop offset="0" stopColor="#FFF6D8" stopOpacity=".85" />
                    <stop offset="1" stopColor="#FFF6D8" stopOpacity="0" />
                </radialGradient>
            </Defs>
            <rect width="1600" height="600" fill={`url(#${uid}-sky)`} />
            <Stars />
            <circle cx="1150" cy="205" r="215" fill={`url(#${uid}-moon)`} />
            <circle cx="1150" cy="205" r="66" fill="#F8EFCE" />
            <circle cx="1128" cy="188" r="11" fill="#E3D3A8" opacity=".7" />
            <circle cx="1172" cy="228" r="8" fill="#E3D3A8" opacity=".6" />
            <g fill="#0A1C44" opacity=".65" filter={`url(#${uid}-soft2)`}>
                <ellipse cx="380" cy="190" rx="330" ry="42" />
                <ellipse cx="1330" cy="380" rx="380" ry="38" />
            </g>
            {/* distant headland + lighthouse-ish minaret */}
            <path d="M0 600 C240 520 430 545 640 600Z" fill="#0A2140" />
            <rect y="596" width="1600" height="404" fill={`url(#${uid}-sea)`} />
            <g stroke="#BFD9EA" strokeWidth="2.4" fill="none" opacity=".28" strokeLinecap="round">
                {[648, 706, 772, 848, 932].map((y, r) => (
                    <path key={y} d={Array.from({ length: 6 }, (_, i) =>
                        `M${60 + i * 270 + r * 34} ${y} q42 -13 84 0`).join(' ')} />
                ))}
            </g>
            {/* moon reflection column */}
            <g fill="#F6D98B">
                {shimmer.map(([x, y, w], i) => (
                    <rect key={i} x={x - w / 2} y={y} width={w} height="5" rx="2.5" opacity={0.75 - i * 0.02} />
                ))}
            </g>
            {/* rocky shore with mosque */}
            <path d="M0 1000 V760 C140 700 300 716 430 790 C540 852 600 930 640 1000Z" fill="#04101F" />
            <path d="M0 760 C140 700 300 716 430 790" fill="none" stroke="#7FA8C4" strokeWidth="3" opacity=".4" />
            <DomedHall x={235} y={782} w={300} fill="#030D1A" windows={5} />
            <Minaret x={70} y={782} h={360} fill="#030D1A" />
            <Palm x={452} y={880} s={0.95} fill="#020A14" />
            {/* fishing boat with lantern */}
            <g transform="translate(830 838)">
                <path d="M-120 0 Q0 44 130 0 L96 34 Q0 62 -88 34Z" fill="#030D1A" />
                <rect x="-4" y="-128" width="7" height="130" fill="#030D1A" />
                <path d="M4 -124 L4 -18 L92 -18Z" fill="#E9DDBE" opacity=".88" />
                <path d="M-10 -110 L-10 -18 L-72 -18Z" fill="#CBB98E" opacity=".8" />
                <circle cx="112" cy="-26" r="26" fill="#FFC978" opacity=".3" />
                <circle cx="112" cy="-26" r="8" fill="#FFE2A8" />
                <path d="M-120 52 q60 16 130 4 M-70 76 q70 14 150 2" stroke="#BFD9EA" strokeWidth="3" fill="none" opacity=".35" strokeLinecap="round" />
            </g>
        </>
    );
}

/* 7 — Garden courtyard: arcade, fountain, cypress, tile floor. */
function SceneCourtyard({ uid }) {
    const archPath = (cx, w, top, base) =>
        `M${cx - w / 2} ${base} V${top + w * 0.4} C${cx - w / 2} ${top + w * 0.15} ${cx - w * 0.18} ${top + w * 0.08} ${cx} ${top} C${cx + w * 0.18} ${top + w * 0.08} ${cx + w / 2} ${top + w * 0.15} ${cx + w / 2} ${top + w * 0.4} V${base}Z`;
    const bays = [185, 460, 800, 1140, 1415];
    return (
        <>
            <Defs uid={uid}>
                <linearGradient id={`${uid}-dusk`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#2A3A6E" /><stop offset=".55" stopColor="#8A5A6B" />
                    <stop offset="1" stopColor="#F2B26B" />
                </linearGradient>
                <linearGradient id={`${uid}-floor`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#17514A" /><stop offset="1" stopColor="#06231F" />
                </linearGradient>
                <pattern id={`${uid}-tiles`} width="72" height="72" patternUnits="userSpaceOnUse">
                    <g fill="none" stroke="#E7C46A" strokeOpacity=".34" strokeWidth="1.8">
                        <path d="M36 4 68 36 36 68 4 36Z" /><circle cx="36" cy="36" r="8" />
                    </g>
                </pattern>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-dusk)`} />
            <Stars n={40} opacity={0.6} />
            <Crescent uid={uid} x={800} y={150} r={40} />
            {/* garden seen through the arcade */}
            <path d="M0 640 C300 560 560 630 830 585 C1100 540 1360 615 1600 570 V720 H0Z" fill="#1E4A34" />
            <Cypress x={300} y={660} h={300} fill="#123B28" />
            <Cypress x={1300} y={660} h={320} fill="#123B28" />
            <Cypress x={560} y={655} h={230} fill="#17452E" />
            <Cypress x={1050} y={655} h={240} fill="#17452E" />
            <DomedHall x={800} y={640} w={230} fill="#0E3325" windows={4} />
            {/* arcade wall with horseshoe arches cut by overlay */}
            <path fillRule="evenodd" fill="#0A2E26"
                d={`M0 0 H1600 V720 H0Z ${bays.map((cx) => archPath(cx, cx === 800 ? 330 : 230, cx === 800 ? 120 : 190, 720)).join(' ')}`} />
            {bays.map((cx) => (
                <path key={cx} d={archPath(cx, cx === 800 ? 330 : 230, cx === 800 ? 120 : 190, 720)}
                    fill="none" stroke="#E7C46A" strokeWidth="4" strokeOpacity=".7" />
            ))}
            <rect y="0" width="1600" height="86" fill="#07231C" />
            <rect y="86" width="1600" height="56" fill={`url(#${uid}-tiles)`} />
            <rect y="142" width="1600" height="5" fill="#C9A24B" opacity=".8" />
            <Lantern x={322} yTop={150} drop={120} s={0.85} />
            <Lantern x={1278} yTop={150} drop={120} s={0.85} />
            {/* tiled floor + fountain */}
            <path d="M0 720 H1600 V1000 H0Z" fill={`url(#${uid}-floor)`} />
            <g stroke="#E7C46A" strokeWidth="2" opacity=".22">
                {[-3, -2, -1, 0, 1, 2, 3].map((i) => (
                    <line key={i} x1={800 + i * 130} y1="720" x2={800 + i * 330} y2="1000" />
                ))}
                {[762, 812, 876, 952].map((y) => <line key={y} x1="0" y1={y} x2="1600" y2={y} />)}
            </g>
            <ellipse cx="800" cy="905" rx="330" ry="62" fill="#0E3A44" stroke="#C9A24B" strokeWidth="4" />
            <ellipse cx="800" cy="898" rx="292" ry="50" fill="#17586B" />
            <g fill="none" stroke="#DFF2F2" strokeWidth="4" strokeLinecap="round" opacity=".85">
                <path d="M800 838 C760 790 700 800 668 872" />
                <path d="M800 838 C840 790 900 800 932 872" />
                <path d="M800 828 C790 770 812 770 800 838" />
                <path d="M800 842 C735 812 640 838 596 896" opacity=".6" />
                <path d="M800 842 C865 812 960 838 1004 896" opacity=".6" />
            </g>
            <path d="M772 905 h56 l-10 -70 h-36z" fill="#0A2E26" stroke="#C9A24B" strokeWidth="3" />
            <ellipse cx="800" cy="832" rx="58" ry="15" fill="#0E3A44" stroke="#C9A24B" strokeWidth="3" />
            <ellipse cx="800" cy="905" rx="180" ry="26" fill="#F6D98B" opacity=".14" filter={`url(#${uid}-soft2)`} />
        </>
    );
}

/* 8 — Mountains at dawn: misty ridges, hilltop mosque, pines. */
function SceneMountains({ uid }) {
    const pines = (y, xs, s, fill) => xs.map((x, i) => (
        <path key={i} fill={fill}
            d={`M${x} ${y - 92 * s} L${x + 26 * s} ${y - 34 * s} H${x + 13 * s} L${x + 32 * s} ${y} H${x - 32 * s} L${x - 13 * s} ${y - 34 * s} H${x - 26 * s}Z`} />
    ));
    return (
        <>
            <Defs uid={uid}>
                <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#16264E" /><stop offset=".42" stopColor="#4A4A7E" />
                    <stop offset=".68" stopColor="#C97E63" /><stop offset="1" stopColor="#F2C184" />
                </linearGradient>
                <radialGradient id={`${uid}-glow`} cx=".5" cy=".5" r=".5">
                    <stop offset="0" stopColor="#FFE2A8" stopOpacity=".9" />
                    <stop offset="1" stopColor="#FFE2A8" stopOpacity="0" />
                </radialGradient>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-sky)`} />
            <Stars n={52} opacity={0.7} />
            <ellipse cx="1080" cy="560" rx="560" ry="300" fill={`url(#${uid}-glow)`} />
            <circle cx="1080" cy="560" r="64" fill="#FFF0C4" />
            {/* far snow ridge */}
            <path d="M0 620 L210 420 L360 540 L560 360 L760 545 L940 400 L1150 560 L1330 430 L1600 600 V1000 H0Z" fill="#5A6390" opacity=".8" />
            <g fill="#EDEAF4" opacity=".9">
                <path d="M560 360 L612 408 L584 420 L560 402 L534 422 L508 406Z" />
                <path d="M940 400 L986 442 L962 452 L940 436 L918 454 L896 440Z" />
                <path d="M210 420 L250 458 L228 466 L210 452 L190 468 L172 454Z" />
                <path d="M1330 430 L1370 468 L1348 476 L1330 462 L1310 478 L1292 464Z" />
            </g>
            <Mist uid={uid} y={625} fill="#E8D8E8" opacity={0.22} />
            {/* mid ridge */}
            <path d="M0 740 L280 560 L520 700 L800 545 L1080 705 L1330 575 L1600 720 V1000 H0Z" fill="#2E3A5E" />
            <Mist uid={uid} y={745} fill="#CFE0EA" opacity={0.16} />
            {/* near hill with mosque */}
            <path d="M0 1000 V860 C260 770 520 800 780 862 C1040 924 1330 880 1600 820 V1000Z" fill="#0B2231" />
            <DomedHall x={430} y={838} w={250} fill="#05141F" windows={5} />
            <Minaret x={268} y={838} h={265} fill="#05141F" />
            {pines(905, [90, 170, 640, 720, 1180, 1270, 1450, 1530], 1.05, '#04101A')}
            {pines(968, [300, 880, 990, 1360], 1.5, '#020A12')}
            <path d="M430 852 C620 900 900 940 1600 905 V1000 H430Z" fill="#F2C184" opacity=".07" />
        </>
    );
}

/* 9 — Star dome interior: ribbed dome, oculus, chandelier ring. */
function SceneDome({ uid }) {
    const ribs = Array.from({ length: 13 }, (_, i) => -78 + i * 13);
    const windows = Array.from({ length: 9 }, (_, i) => 190 + i * 152);
    return (
        <>
            <Defs uid={uid}>
                <radialGradient id={`${uid}-dome`} cx=".5" cy=".08" r="1.05">
                    <stop offset="0" stopColor="#1D4A6B" /><stop offset=".45" stopColor="#0E2C4E" />
                    <stop offset="1" stopColor="#050F26" />
                </radialGradient>
                <linearGradient id={`${uid}-win`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#F8D98A" /><stop offset="1" stopColor="#B97E35" />
                </linearGradient>
            </Defs>
            <rect width="1600" height="1000" fill={`url(#${uid}-dome)`} />
            <Stars n={70} opacity={0.85} />
            {/* dome ribs converging to the oculus */}
            <g fill="none" stroke="#C9A24B" strokeWidth="3" opacity=".5">
                {ribs.map((deg) => {
                    const a = (deg * Math.PI) / 180;
                    const ex = 800 + Math.sin(a) * 1180;
                    const ey = 60 + Math.cos(a) * 700;
                    return <path key={deg} d={`M800 60 Q${800 + Math.sin(a) * 620} ${60 + Math.cos(a) * 330} ${ex} ${ey}`} />;
                })}
                {[240, 400, 560].map((r) => (
                    <path key={r} d={`M${800 - r * 1.55} ${60 + r} Q800 ${60 + r * 1.42} ${800 + r * 1.55} ${60 + r}`} opacity=".55" />
                ))}
            </g>
            {/* oculus with crescent */}
            <circle cx="800" cy="86" r="118" fill="#081A3E" stroke="#E7C46A" strokeWidth="6" />
            <circle cx="800" cy="86" r="98" fill="none" stroke="#C9A24B" strokeWidth="2" />
            <Crescent uid={uid} x={786} y={86} r={44} />
            <path d="M800 200 L470 1000 L1130 1000Z" fill="#F6D98B" opacity=".06" />
            {/* drum of glowing arched windows */}
            <path d="M0 1000 V700 Q800 590 1600 700 V1000Z" fill="#04101F" />
            <path d="M0 700 Q800 590 1600 700" fill="none" stroke="#E7C46A" strokeWidth="4" opacity=".7" />
            {windows.map((x, i) => {
                const y = 742 - Math.cos(((x - 800) / 800) * Math.PI * 0.5) * 52;
                return (
                    <g key={x}>
                        <path d={`M${x - 34} ${y + 150} V${y + 40} a34 44 0 0 1 68 0 V${y + 150}Z`}
                            fill={`url(#${uid}-win)`} opacity={i % 2 ? 0.82 : 0.95} />
                        <path d={`M${x} ${y + 2} V${y + 150} M${x - 34} ${y + 78} H${x + 34}`}
                            stroke="#4A3408" strokeWidth="3.4" opacity=".65" />
                    </g>
                );
            })}
            {/* chandelier ring of lanterns */}
            <line x1="800" y1="200" x2="800" y2="430" stroke="#E7C46A" strokeWidth="2.4" opacity=".6" strokeDasharray="5 6" />
            <ellipse cx="800" cy="540" rx="330" ry="74" fill="none" stroke="#C9A24B" strokeWidth="5" />
            <ellipse cx="800" cy="540" rx="330" ry="74" fill="none" stroke="#E7C46A" strokeWidth="2" strokeDasharray="2 16" strokeLinecap="round" />
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const a = (i * Math.PI) / 4;
                const x = 800 + Math.cos(a) * 330;
                const y = 540 + Math.sin(a) * 74;
                return (
                    <g key={i}>
                        <line x1="800" y1="430" x2={x} y2={y} stroke="#C9A24B" strokeWidth="1.8" opacity=".55" />
                        <circle cx={x} cy={y + 16} r="30" fill="#FFC978" opacity=".22" />
                        <path d={`M${x - 13} ${y} h26 l-5 34 h-16z`} fill="#F8D98A" stroke="#8A6A24" strokeWidth="2.4" />
                        <circle cx={x} cy={y + 17} r="5.5" fill="#FFF3D0" />
                    </g>
                );
            })}
            <Lantern x={800} yTop={430} drop={52} s={1.15} />
        </>
    );
}

const SCENES = {
    'midnight-geometric': SceneSkyline,
    'emerald-mihrab': SceneMihrab,
    'golden-arch': SceneMedallion,
    'desert-dawn': SceneDunes,
    'ivory-manuscript': SceneManuscript,
    'royal-indigo': SceneCoast,
    'garden-courtyard': SceneCourtyard,
    'mountain-dawn': SceneMountains,
    'starry-dome': SceneDome,
};

export function WallpaperScene({ wallpaper, className }) {
    const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
    const Scene = SCENES[wallpaper];
    if (!Scene) return null;
    return (
        <svg className={className} viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"
            aria-hidden="true" focusable="false">
            <Scene uid={`wp${raw}`} />
        </svg>
    );
}
