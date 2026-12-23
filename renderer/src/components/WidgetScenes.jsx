/* Premium widget scenes (Stage 5 redesign, owner references: adhkar
 * cards). Every background is a rich layered illustrated scene —
 * cinematic sky, celestial body with glow, stars/birds, three dune
 * depths, a real mosque skyline with lit arched windows, mist, girih
 * lattice and an arch frame. No flat blobs, no plain gradients.
 * Palette comes from the background; the preset supplies the accent
 * (lit windows, frame, lattice) so pairings stay coherent. */

import React, { useId } from 'react';
import { Stars, Crescent, Mosque } from './AdhkarScenes';

const PALETTES = {
    'midnight-gold': { sky: ['#04101e', '#0a2438', '#123a52'], far: '#0a2233', mid: '#071826', near: '#030d16', mosque: '#02090f', lit: '#ffc978', body: 'crescent', stars: 0.95 },
    'emerald-mihrab': { sky: ['#03150f', '#07291d', '#0d4230'], far: '#0a2e21', mid: '#062018', near: '#02100a', mosque: '#010a06', lit: '#ffd98a', body: 'crescent', stars: 0.8 },
    'ivory-manuscript': { sky: ['#f7edd2', '#f0dcb2', '#e6c98f'], far: '#d9ba7e', mid: '#c49f5c', near: '#9a7434', mosque: '#6e4f1e', lit: '#fff3cf', body: 'sun', stars: 0 },
    'royal-indigo': { sky: ['#0d0a2e', '#1d1660', '#33247e'], far: '#1a1450', mid: '#120d3a', near: '#08051f', mosque: '#05031a', lit: '#ffd98a', body: 'crescent', stars: 1 },
    'turquoise-girih': { sky: ['#03252b', '#06424c', '#0a5f68'], far: '#07404a', mid: '#052e35', near: '#02181c', mosque: '#011114', lit: '#ffe3a1', body: 'crescent', stars: 0.75 },
    'burgundy-copper': { sky: ['#1c0710', '#3d1020', '#6e2436'], far: '#38101f', mid: '#280b16', near: '#16040a', mosque: '#0e0207', lit: '#ffc978', body: 'sun-low', stars: 0.35 },
    'desert-zellige': { sky: ['#2a1607', '#5e3410', '#a86424'], far: '#6e3f16', mid: '#4a2a0e', near: '#2a1607', mosque: '#1c0e04', lit: '#ffe3a1', body: 'sun-low', stars: 0 },
    'onyx-emerald': { sky: ['#040807', '#0a1712', '#12261d'], far: '#0c1d16', mid: '#07130e', near: '#020605', mosque: '#010403', lit: '#ffc978', body: 'crescent', stars: 0.7 },
    'adhkar-morning': { sky: ['#3a2a4e', '#8a4a2b', '#e09a44'], far: '#7a3e1e', mid: '#552a12', near: '#331a08', mosque: '#2e1a0c', lit: '#ffd98a', body: 'sun', stars: 0 },
    'adhkar-evening': { sky: ['#160b33', '#3b1d63', '#7e3568'], far: '#2a1450', mid: '#1e0e3e', near: '#0d0522', mosque: '#120826', lit: '#ffc978', body: 'crescent', stars: 0.95 },
};

const FAR = 'M0 330 C170 282 340 356 520 322 C660 296 740 330 800 312 L800 520 L0 520Z';
const MID = 'M0 404 C190 356 370 428 560 394 C680 372 750 402 800 388 L800 520 L0 520Z';
const NEAR = 'M0 462 C220 424 460 486 650 456 C720 445 770 458 800 450 L800 520 L0 520Z';

function Birds({ color = 'rgba(10,8,4,.7)' }) {
    return (
        <g stroke={color} strokeWidth="3" fill="none" strokeLinecap="round">
            <path d="M140 110 q13-11 26 0 q13-11 26 0" />
            <path d="M238 82 q10-9 20 0 q10-9 20 0" />
            <path d="M92 156 q9-8 18 0 q9-8 18 0" />
        </g>
    );
}

function Lantern({ x, y, accent }) {
    return (
        <g>
            <circle cx={x} cy={y + 34} r="52" fill="#ffd98a" opacity=".14" />
            <g stroke={accent} fill="none" strokeWidth="2.6">
                <path d={`M${x} 0 v${y}`} />
                <path d={`M${x - 20} ${y + 16} h40 l-7 46 h-26z`} fill="#f2b45c" fillOpacity=".32" />
                <circle cx={x} cy={y + 38} r="8.5" fill="#ffd98a" stroke="none" />
            </g>
        </g>
    );
}

export default function WidgetScene({ background, preset, align = 'xMidYMid' }) {
    const uid = useId().replace(/[:]/g, '');
    if (!background || background.scene === 'none') {
        /* user chose no scene: elegant lattice + arch only, preset-tinted */
        return (
            <svg className="wg-scene" viewBox="0 0 800 520" preserveAspectRatio={`${align} slice`} aria-hidden="true">
                <defs>
                    <pattern id={`wg-lat-${uid}`} width="52" height="52" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                        <path d="M26 3 L49 26 L26 49 L3 26 Z" fill="none" stroke={preset.accent} strokeWidth="1.1" opacity=".55" />
                        <circle cx="26" cy="26" r="4" fill="none" stroke={preset.accent} strokeWidth="1" opacity=".55" />
                    </pattern>
                </defs>
                <rect width="800" height="520" fill={`url(#wg-lat-${uid})`} opacity=".20" />
                <path d="M90 520 V230 C90 110 250 52 400 20 C550 52 710 110 710 230 V520"
                    fill="none" stroke={preset.accent} strokeWidth="2.6" opacity=".5" />
            </svg>
        );
    }
    const pal = PALETTES[background.id] || PALETTES['midnight-gold'];
    const scene = background.scene;
    const mosqueLeft = scene === 'mihrab' || scene === 'desert';
    return (
        <svg className="wg-scene" viewBox="0 0 800 520" preserveAspectRatio={`${align} slice`} aria-hidden="true">
            <defs>
                <linearGradient id={`wg-sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={pal.sky[0]} />
                    <stop offset="55%" stopColor={pal.sky[1]} />
                    <stop offset="100%" stopColor={pal.sky[2]} />
                </linearGradient>
                <radialGradient id={`wg-glow-${uid}`} cx=".5" cy=".5" r=".5">
                    <stop offset="0%" stopColor={pal.lit} stopOpacity=".55" />
                    <stop offset="100%" stopColor={pal.lit} stopOpacity="0" />
                </radialGradient>
                <pattern id={`wg-lat-${uid}`} width="52" height="52" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <path d="M26 3 L49 26 L26 49 L3 26 Z" fill="none" stroke={preset.accent} strokeWidth="1" opacity=".5" />
                    <circle cx="26" cy="26" r="3.6" fill="none" stroke={preset.accent} strokeWidth="1" opacity=".5" />
                </pattern>
            </defs>
            <rect width="800" height="520" fill={`url(#wg-sky-${uid})`} />
            {(scene === 'girih' || scene === 'manuscript') && (
                <rect width="800" height="520" fill={`url(#wg-lat-${uid})`} opacity={scene === 'manuscript' ? 0.16 : 0.22} />
            )}
            {pal.stars > 0 && (
                <g transform="scale(1 1.35)"><Stars opacity={pal.stars} /></g>
            )}
            {pal.body === 'crescent' && <Crescent x={mosqueLeft ? 612 : 192} y={104} r={42} fill={pal.lit} />}
            {pal.body === 'sun' && (
                <g>
                    <circle cx="612" cy="300" r="150" fill={`url(#wg-glow-${uid})`} />
                    <circle cx="612" cy="300" r="52" fill="#ffe3a1" />
                    <Birds />
                </g>
            )}
            {pal.body === 'sun-low' && (
                <g>
                    <circle cx="150" cy="330" r="170" fill={`url(#wg-glow-${uid})`} />
                    <circle cx="150" cy="330" r="46" fill="#ffdf9e" />
                    <Birds color="rgba(20,6,4,.65)" />
                </g>
            )}
            {/* far hills + distant skyline */}
            <path d={FAR} fill={pal.far} opacity=".88" />
            <g fill={pal.far} opacity=".95">
                <path d="M40 356 v-44 h52 v44z M118 356 v-30 h40 v30z M660 348 v-38 h48 v38z" />
                <path d="M56 312 C56 292 76 288 82 272 C88 288 108 292 108 312Z" />
                <path d="M674 310 C674 292 692 288 698 274 C704 288 722 292 722 310Z" />
            </g>
            {/* mist band */}
            <ellipse cx="400" cy="392" rx="460" ry="34" fill="#ffffff" opacity={background.dark ? 0.07 : 0.16} />
            <path d={MID} fill={pal.mid} opacity=".96" />
            {/* hero mosque */}
            <Mosque
                x={mosqueLeft ? 244 : 556}
                y={472}
                scale={1.28}
                fill={pal.mosque}
                lit={pal.lit}
                flip={!mosqueLeft}
            />
            {/* secondary dome cluster opposite side */}
            <g fill={pal.mosque} opacity=".92">
                {mosqueLeft ? (
                    <>
                        <path d="M612 470 v-52 h96 v52z" />
                        <path d="M634 418 C634 388 654 380 660 360 C666 380 686 388 686 418Z" />
                        <path d="M724 470 v-104 h9 v104z M720 366 h17 l-8.5-26z" />
                        <g fill={pal.lit}><path d="M646 462 v-24 a6 8 0 0 1 12 0 v24z" /><path d="M672 462 v-24 a6 8 0 0 1 12 0 v24z" /></g>
                    </>
                ) : (
                    <>
                        <path d="M92 470 v-52 h96 v52z" />
                        <path d="M114 418 C114 388 134 380 140 360 C146 380 166 388 166 418Z" />
                        <path d="M66 470 v-104 h9 v104z M62 366 h17 l-8.5-26z" />
                        <g fill={pal.lit}><path d="M126 462 v-24 a6 8 0 0 1 12 0 v24z" /><path d="M152 462 v-24 a6 8 0 0 1 12 0 v24z" /></g>
                    </>
                )}
            </g>
            <path d={NEAR} fill={pal.near} />
            {/* palm silhouettes on the near dune */}
            <g stroke={pal.near} strokeWidth="7" fill="none" strokeLinecap="round">
                <path d="M86 512 C88 472 84 448 76 424" />
                <path d="M76 424 q-34-20-58-8 M76 424 q-12-34-38-40 M76 424 q16-32 44-34 M76 424 q34-14 54 2" strokeWidth="5.5" />
                <path d="M722 514 C720 478 726 456 734 434" />
                <path d="M734 434 q-32-18-54-6 M734 434 q-10-32-34-38 M734 434 q18-30 44-30 M734 434 q32-12 50 4" strokeWidth="5.5" />
            </g>
            {scene === 'mihrab' && (
                <>
                    <path d="M150 520 V240 C150 120 280 58 400 24 C520 58 650 120 650 240 V520"
                        fill="none" stroke={preset.accent} strokeWidth="3" opacity=".55" />
                    <path d="M176 520 V248 C176 138 292 82 400 50 C508 82 624 138 624 248 V520"
                        fill="none" stroke={preset.accent} strokeWidth="1.3" opacity=".4" />
                    <Lantern x={400} y={66} accent={preset.accent} />
                </>
            )}
            {/* arch frame, like the adhkar header reference */}
            <path d="M22 520 V210 C22 92 210 26 400 26 C590 26 778 92 778 210 V520"
                fill="none" stroke={preset.accent} strokeWidth="2.4" opacity=".42" />
        </svg>
    );
}
