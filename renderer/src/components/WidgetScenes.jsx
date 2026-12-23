/* Premium widget scenes (release redesign, owner references: adhkar
 * cards). Layered illustrated scenes — dusk sky with a warm horizon
 * glow, a refined small crescent / low sun with soft radial glow,
 * stars, three dune depths with rim light, and a mosque skyline with
 * lit arched windows sitting on the horizon in the bottom band, so
 * the art stays visible under the widget content instead of being
 * cropped into giant blobs. Composition is safe for square, small
 * and wide slice crops: celestial body and skyline live inside the
 * centre band every aspect ratio keeps. Palette comes from the
 * background; the preset supplies the accent (frame, lattice). */

import React, { useId } from 'react';
import { Stars, Mosque } from './AdhkarScenes';

const PALETTES = {
    'midnight-gold': { sky: ['#020914', '#07182b', '#12293f', '#27455c'], glow: '#c98a45', far: '#10283c', mid: '#0a1c2c', near: '#050f1a', mosque: '#030b14', lit: '#ffc978', body: 'crescent', stars: 0.9 },
    'emerald-mihrab': { sky: ['#02120c', '#06231a', '#0b3a2a', '#17503a'], glow: '#d9a44f', far: '#0c3325', mid: '#072419', near: '#03130c', mosque: '#020d08', lit: '#ffd98a', body: 'crescent', stars: 0.75 },
    'ivory-manuscript': { sky: ['#f8efdb', '#f2e2bd', '#e9cf9c', '#dcb878'], glow: '#fff3cf', far: '#d3af72', mid: '#b98f4e', near: '#8a6530', mosque: '#5f431c', lit: '#fff3cf', body: 'sun', stars: 0 },
    'royal-indigo': { sky: ['#090726', '#17104a', '#2a1c6e', '#4a2a7e'], glow: '#c96a7e', far: '#1e1656', mid: '#140e40', near: '#09061f', mosque: '#05031a', lit: '#ffd98a', body: 'crescent', stars: 0.95 },
    'turquoise-girih': { sky: ['#021a1f', '#04323a', '#07505a', '#0d6e72'], glow: '#d9a44f', far: '#07434c', mid: '#052e35', near: '#02181c', mosque: '#011114', lit: '#ffe3a1', body: 'crescent', stars: 0.7 },
    'burgundy-copper': { sky: ['#16040c', '#2e0b18', '#521a2a', '#7e3440'], glow: '#e08a4c', far: '#421424', mid: '#2c0d18', near: '#18060d', mosque: '#0e0207', lit: '#ffc978', body: 'sun-low', stars: 0.3 },
    'desert-zellige': { sky: ['#200f04', '#46220c', '#7a4218', '#b06c28'], glow: '#f2b45c', far: '#6e3f16', mid: '#4a2a0e', near: '#2a1607', mosque: '#1c0e04', lit: '#ffe3a1', body: 'sun-low', stars: 0 },
    'onyx-emerald': { sky: ['#020605', '#071310', '#0e2119', '#1a3527'], glow: '#c98a45', far: '#0c1d16', mid: '#07130e', near: '#020605', mosque: '#010403', lit: '#ffc978', body: 'crescent', stars: 0.65 },
    'adhkar-morning': { sky: ['#2e2148', '#6e3a33', '#b96a33', '#e09a44'], glow: '#ffd98a', far: '#7a3e1e', mid: '#552a12', near: '#331a08', mosque: '#2e1a0c', lit: '#ffd98a', body: 'sun', stars: 0 },
    'adhkar-evening': { sky: ['#100830', '#2c1454', '#57265e', '#8a4066'], glow: '#e08a6a', far: '#2a1450', mid: '#1e0e3e', near: '#0d0522', mosque: '#120826', lit: '#ffc978', body: 'crescent', stars: 0.9 },
};

/* Dune crests sit low: the skyline band (y≈380–500) stays visible
 * below widget content in square crops. */
const FAR_CREST = 'M0 374 C170 336 340 392 520 362 C660 340 740 368 800 354';
const MID_CREST = 'M0 434 C190 398 370 452 560 424 C680 406 750 430 800 418';
const NEAR_CREST = 'M0 492 C220 466 460 504 650 484 C720 476 770 486 800 480';
const fill = (crest) => `${crest} L800 520 L0 520Z`;

function Birds({ color = 'rgba(10,8,4,.65)' }) {
    return (
        <g stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round">
            <path d="M212 128 q10-8 20 0 q10-8 20 0" />
            <path d="M292 100 q8-7 16 0 q8-7 16 0" />
            <path d="M168 166 q7-6 14 0 q7-6 14 0" />
        </g>
    );
}

/* Refined crescent: slim, gradient-lit, soft radial glow — never a
 * flat halo disc. */
function Crescent({ x, y, r, uid }) {
    return (
        <g>
            <circle cx={x} cy={y} r={r * 2.6} fill={`url(#wg-glow-${uid})`} />
            <mask id={`wg-cres-${uid}`}>
                <rect x={x - r * 2} y={y - r * 2} width={r * 4} height={r * 4} fill="black" />
                <circle cx={x} cy={y} r={r} fill="white" />
                <circle cx={x + r * 0.48} cy={y - r * 0.22} r={r * 0.84} fill="black" />
            </mask>
            <circle cx={x} cy={y} r={r} fill={`url(#wg-body-${uid})`} mask={`url(#wg-cres-${uid})`} />
            <path d={`M${x + r * 0.95} ${y - r * 0.72} l2 5.4 5.4 2 -5.4 2 -2 5.4 -2-5.4 -5.4-2 5.4-2z`} fill="#fff6d8" opacity=".9" />
        </g>
    );
}

function Sun({ x, y, r, uid, birds }) {
    return (
        <g>
            <circle cx={x} cy={y} r={r * 3.4} fill={`url(#wg-glow-${uid})`} />
            <circle cx={x} cy={y} r={r} fill={`url(#wg-body-${uid})`} />
            {birds && <Birds />}
        </g>
    );
}

function Palm({ x, y, s = 1, color, flip = false }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}
            stroke={color} fill="none" strokeLinecap="round">
            <path d="M0 0 C2 -26 -1 -44 -7 -58" strokeWidth="4.4" />
            <g strokeWidth="3.1">
                <path d="M-7 -58 q-24-13-40-5" />
                <path d="M-7 -58 q-9-22-27-27" />
                <path d="M-7 -58 q3-24 18-32" />
                <path d="M-7 -58 q18-16 36-12" />
                <path d="M-7 -58 q24-6 36 6" />
            </g>
        </g>
    );
}

function Lantern({ x, accent, uid }) {
    return (
        <g>
            <circle cx={x} cy={72} r="46" fill={`url(#wg-glow-${uid})`} />
            <g stroke={accent} fill="none" strokeWidth="2">
                <path d={`M${x} 0 v34`} opacity=".8" />
                <path d={`M${x - 13} 44 h26 l-4.5 34 h-17z`} fill="#f2b45c" fillOpacity=".3" />
                <path d={`M${x - 16} 44 q16-12 32 0`} />
                <circle cx={x} cy={62} r="6" fill="#ffd98a" stroke="none" />
                <path d={`M${x} 78 v8`} />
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
                        <path d="M26 3 L49 26 L26 49 L3 26 Z" fill="none" stroke={preset.accent} strokeWidth="1.1" opacity=".5" />
                        <circle cx="26" cy="26" r="4" fill="none" stroke={preset.accent} strokeWidth="1" opacity=".5" />
                    </pattern>
                </defs>
                <rect width="800" height="520" fill={`url(#wg-lat-${uid})`} opacity=".18" />
                <path d="M110 520 V240 C110 128 258 66 400 38 C542 66 690 128 690 240 V520"
                    fill="none" stroke={preset.accent} strokeWidth="2.2" opacity=".45" />
                <path d="M134 520 V248 C134 146 272 90 400 64 C528 90 666 146 666 248 V520"
                    fill="none" stroke={preset.accent} strokeWidth="1.1" opacity=".3" />
            </svg>
        );
    }
    const pal = PALETTES[background.id] || PALETTES['midnight-gold'];
    const scene = background.scene;
    const mosqueLeft = scene === 'mihrab' || scene === 'desert';
    const mainX = mosqueLeft ? 308 : 492;
    const sideX = mosqueLeft ? 566 : 234;
    const bodyX = mosqueLeft ? 574 : 226;
    return (
        <svg className="wg-scene" viewBox="0 0 800 520" preserveAspectRatio={`${align} slice`} aria-hidden="true">
            <defs>
                <linearGradient id={`wg-sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={pal.sky[0]} />
                    <stop offset="42%" stopColor={pal.sky[1]} />
                    <stop offset="74%" stopColor={pal.sky[2]} />
                    <stop offset="100%" stopColor={pal.sky[3]} />
                </linearGradient>
                <radialGradient id={`wg-glow-${uid}`} cx=".5" cy=".5" r=".5">
                    <stop offset="0%" stopColor={pal.glow} stopOpacity=".5" />
                    <stop offset="55%" stopColor={pal.glow} stopOpacity=".16" />
                    <stop offset="100%" stopColor={pal.glow} stopOpacity="0" />
                </radialGradient>
                <linearGradient id={`wg-body-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fff3cf" />
                    <stop offset="100%" stopColor={pal.lit} />
                </linearGradient>
                <pattern id={`wg-lat-${uid}`} width="52" height="52" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <path d="M26 3 L49 26 L26 49 L3 26 Z" fill="none" stroke={preset.accent} strokeWidth="1" opacity=".45" />
                    <circle cx="26" cy="26" r="3.6" fill="none" stroke={preset.accent} strokeWidth="1" opacity=".45" />
                </pattern>
            </defs>
            <rect width="800" height="520" fill={`url(#wg-sky-${uid})`} />
            {/* warm horizon glow behind the skyline */}
            <ellipse cx={mainX} cy={436} rx="430" ry="168" fill={`url(#wg-glow-${uid})`} />
            {(scene === 'girih' || scene === 'manuscript') && (
                <rect width="800" height="520" fill={`url(#wg-lat-${uid})`} opacity={scene === 'manuscript' ? 0.13 : 0.16} />
            )}
            {/* soft cloud bands */}
            <g fill={background.dark ? '#ffffff' : '#ffffff'}>
                <ellipse cx="300" cy="176" rx="230" ry="15" opacity={background.dark ? 0.045 : 0.22} />
                <ellipse cx="540" cy="232" rx="270" ry="18" opacity={background.dark ? 0.055 : 0.26} />
                <ellipse cx="360" cy="292" rx="320" ry="20" opacity={background.dark ? 0.06 : 0.3} />
            </g>
            {pal.stars > 0 && (
                <g transform="scale(1 1.25)"><Stars opacity={pal.stars} /></g>
            )}
            {/* crescent sits in the calm centre-top gap (hero text flanks it);
                mihrab scenes already carry the lantern there */}
            {pal.body === 'crescent' && scene !== 'mihrab' && <Crescent x={400} y={74} r={19} uid={uid} />}
            {pal.body === 'sun' && <Sun x={mainX} y={354} r={29} uid={uid} birds />}
            {pal.body === 'sun-low' && <Sun x={bodyX} y={346} r={27} uid={uid} birds />}
            {/* far dune + distant rooftops */}
            <path d={fill(FAR_CREST)} fill={pal.far} opacity=".9" />
            <g fill={pal.far}>
                <path d="M150 384 v-26 h34 v26z M196 384 v-18 h26 v18z M612 380 v-24 h32 v24z" />
                <path d="M158 358 C158 344 168 340 172 330 C176 340 186 344 186 358Z" />
                <path d="M620 356 C620 343 629 339 633 330 C637 339 646 343 646 356Z" />
            </g>
            {/* mist band */}
            <ellipse cx="400" cy="420" rx="460" ry="26" fill="#ffffff" opacity={background.dark ? 0.06 : 0.18} />
            <path d={fill(MID_CREST)} fill={pal.mid} opacity=".97" />
            <path d={MID_CREST} fill="none" stroke={pal.glow} strokeWidth="1.6" opacity=".28" />
            {/* skyline: hero mosque + smaller neighbour, on the horizon */}
            <g opacity=".88"><Mosque x={sideX} y={490} scale={0.42} fill={pal.mosque} lit={pal.lit} flip={mosqueLeft} /></g>
            <Mosque x={mainX} y={492} scale={0.66} fill={pal.mosque} lit={pal.lit} flip={!mosqueLeft} />
            <path d={fill(NEAR_CREST)} fill={pal.near} />
            <path d={NEAR_CREST} fill="none" stroke={pal.glow} strokeWidth="1.6" opacity=".32" />
            <Palm x={188} y={508} s={0.92} color={pal.near} />
            <Palm x={616} y={510} s={0.8} color={pal.near} flip />
            {scene === 'mihrab' && (
                <>
                    <path d="M168 520 V252 C168 142 290 82 400 50 C510 82 632 142 632 252 V520"
                        fill="none" stroke={preset.accent} strokeWidth="2.4" opacity=".42" />
                    <path d="M190 520 V258 C190 156 300 104 400 76 C500 104 610 156 610 258 V520"
                        fill="none" stroke={preset.accent} strokeWidth="1.1" opacity=".3" />
                    <Lantern x={400} accent={preset.accent} uid={uid} />
                </>
            )}
            {/* arch frame, like the adhkar header reference */}
            <path d="M26 520 V216 C26 104 212 40 400 40 C588 40 774 104 774 216 V520"
                fill="none" stroke={preset.accent} strokeWidth="2" opacity=".34" />
        </svg>
    );
}
