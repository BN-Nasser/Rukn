import React from 'react';

/* Illustrated Islamic scenes for adhkar cards, drawn as layered SVG
 * in code (no stock, no heavyweight assets). Art direction per the
 * owner's references: rich sky, dune/hill layers, mosque silhouettes
 * with lit windows, sun/crescent, stars, atmospheric depth.
 * Text and icons stay separate UI elements over the art. */

const STARS = [
    [60, 42, 1.6], [130, 78, 1.2], [205, 34, 1.8], [290, 66, 1.1], [365, 40, 1.5],
    [440, 84, 1.1], [515, 36, 1.7], [590, 70, 1.2], [665, 44, 1.5], [735, 82, 1.1],
    [95, 118, 1], [330, 112, 1], [555, 120, 1], [705, 128, 1.2], [470, 26, 1.1],
];
export function Stars({ opacity = 0.9 }) {
    return (
        <g fill="#FFF6D8" opacity={opacity}>
            {STARS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}
            {STARS.slice(0, 6).map(([x, y], i) => (
                <path key={`s${i}`} d={`M${x} ${y - 7} l1.8 5.2 5.2 1.8 -5.2 1.8 -1.8 5.2 -1.8 -5.2 -5.2 -1.8 5.2 -1.8z`} opacity=".8" />
            ))}
        </g>
    );
}

export function Crescent({ x, y, r, fill = '#F6D98B' }) {
    const id = `cres-${Math.round(x)}-${Math.round(y)}-${Math.round(r)}`;
    return (
        <g>
            <circle cx={x} cy={y} r={r * 1.9} fill={fill} opacity=".13" />
            <mask id={id}>
                <rect x={x - r * 2} y={y - r * 2} width={r * 4} height={r * 4} fill="black" />
                <circle cx={x} cy={y} r={r} fill="white" />
                <circle cx={x + r * 0.42} cy={y - r * 0.18} r={r * 0.86} fill="black" />
            </mask>
            <circle cx={x} cy={y} r={r} fill={fill} mask={`url(#${id})`} />
        </g>
    );
}

/* Mosque silhouette: dome, finial, two minarets, arched lit windows. */
export function Mosque({ x = 0, y = 0, scale = 1, fill = '#0B1F1A', lit = '#FFC978', flip = false }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`} fill={fill}>
            {/* minarets */}
            <path d="M-118 0 v-118 h10 v118z M-123 -118 h20 l-10 -34z" />
            <path d="M108 0 v-118 h10 v118z M103 -118 h20 l-10 -34z" />
            <rect x="-126" y="-96" width="26" height="7" rx="3" />
            <rect x="100" y="-96" width="26" height="7" rx="3" />
            <circle cx="-113" cy="-158" r="4" /><circle cx="113" cy="-158" r="4" />
            {/* main hall + dome */}
            <rect x="-92" y="-62" width="184" height="62" />
            <path d="M-62 -62 C-62 -108 -30 -122 0 -146 C30 -122 62 -108 62 -62 Z" />
            <rect x="-2.5" y="-172" width="5" height="28" />
            <circle cx="0" cy="-178" r="6" />
            <path d="M-92 -62 C-92 -84 -76 -92 -64 -104 L-64 -62Z M92 -62 C92 -84 76 -92 64 -104 L64 -62Z" />
            {/* lit arched windows + door */}
            <g fill={lit}>
                {[-72, -44, -16, 12, 40, 68].map((wx) => (
                    <path key={wx} d={`M${wx} -8 v-26 a7 9 0 0 1 14 0 v26z`} opacity=".92" />
                ))}
                <path d="M-11 0 v-40 a11 14 0 0 1 22 0 v40z" />
                <rect x="-116" y="-82" width="6" height="14" rx="3" />
                <rect x="110" y="-82" width="6" height="14" rx="3" />
            </g>
        </g>
    );
}

export function Dunes({ layers }) {
    return (
        <g>
            {layers.map(([d, fill, opacity], i) => (
                <path key={i} d={d} fill={fill} opacity={opacity} />
            ))}
        </g>
    );
}
export const DUNE_PATHS = [
    'M0 196 C160 158 300 214 470 188 C620 166 720 196 800 178 L800 300 L0 300Z',
    'M0 232 C180 196 340 252 520 226 C650 208 740 236 800 222 L800 300 L0 300Z',
    'M0 268 C200 238 420 284 620 260 C710 250 770 264 800 258 L800 300 L0 300Z',
];

function Sky({ id, stops }) {
    return (
        <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                {stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
            </linearGradient>
        </defs>
    );
}

export function AdhkarScene({ kind }) {
    const common = {
        className: 'adhkar-scene-svg', viewBox: '0 0 800 300',
        preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': true, focusable: false,
    };
    if (kind === 'morning') {
        return (
            <svg {...common}>
                <Sky id="sc-morning" stops={[['0%', '#3A2A4E'], ['38%', '#8A4A2B'], ['68%', '#D98A3D'], ['100%', '#F2B45C']]} />
                <rect width="800" height="300" fill="url(#sc-morning)" />
                <circle cx="598" cy="196" r="86" fill="#FFD98A" opacity=".28" />
                <circle cx="598" cy="196" r="44" fill="#FFE3A1" />
                <g stroke="#2A1A10" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity=".75">
                    <path d="M150 84 q10-9 20 0 q10-9 20 0" /><path d="M226 62 q8-7 16 0 q8-7 16 0" />
                    <path d="M96 118 q7-6 14 0 q7-6 14 0" />
                </g>
                <Dunes layers={[[DUNE_PATHS[0], '#7A3E1E', .72], [DUNE_PATHS[1], '#552A12', .9]]} />
                <Mosque x={598} y={252} scale={0.92} fill="#2E1A0C" lit="#FFD98A" />
                <Dunes layers={[[DUNE_PATHS[2], '#331A08', 1]]} />
            </svg>
        );
    }
    if (kind === 'evening') {
        return (
            <svg {...common}>
                <Sky id="sc-evening" stops={[['0%', '#160B33'], ['45%', '#3B1D63'], ['78%', '#6E2F6B'], ['100%', '#A34A5E']]} />
                <rect width="800" height="300" fill="url(#sc-evening)" />
                <Stars />
                <Crescent x={648} y={72} r={30} />
                <Dunes layers={[[DUNE_PATHS[0], '#2A1450', .8], [DUNE_PATHS[1], '#1E0E3E', .94]]} />
                <Mosque x={620} y={256} scale={0.95} fill="#120826" lit="#FFC978" />
                <Dunes layers={[[DUNE_PATHS[2], '#0D0522', 1]]} />
            </svg>
        );
    }
    if (kind === 'sleeping') {
        return (
            <svg {...common}>
                <Sky id="sc-sleep" stops={[['0%', '#040B1E'], ['55%', '#0B1E3E'], ['100%', '#17335C']]} />
                <rect width="800" height="300" fill="url(#sc-sleep)" />
                <Stars />
                <Crescent x={150} y={86} r={44} />
                {/* rooftops + domes skyline */}
                <g fill="#060F22">
                    <path d="M0 300 V238 h70 v-26 h54 v26 h60 V214 h48 v24 h66 v-34 h58 v34 h72 V222 h52 v16 h64 v-28 h56 v28 h70 V228 h60 v20 h70 V300Z" />
                    <path d="M96 212 C96 188 118 182 124 164 C130 182 152 188 152 212Z" />
                    <path d="M420 204 C420 178 446 172 452 152 C458 172 484 178 484 204Z" />
                    <path d="M676 210 C676 186 698 180 704 162 C710 180 732 186 732 210Z" />
                    <path d="M300 238 v-86 h9 v86z M296 152 h17 l-8.5-26z" />
                    <path d="M560 238 v-78 h9 v78z M556 160 h17 l-8.5-24z" />
                </g>
                <g fill="#FFC978">
                    {[40, 96, 150, 212, 262, 340, 398, 452, 512, 596, 650, 716, 758].map((x, i) => (
                        <rect key={x} x={x} y={252 + (i % 3) * 13} width="9" height="13" rx="4" opacity=".92" />
                    ))}
                </g>
                <path d="M0 300 V282 C220 264 520 288 800 272 V300Z" fill="#03081A" />
            </svg>
        );
    }
    if (kind === 'food') {
        return (
            <svg {...common}>
                <Sky id="sc-food" stops={[['0%', '#0A2E22'], ['60%', '#0E4230'], ['100%', '#14532D']]} />
                <rect width="800" height="300" fill="url(#sc-food)" />
                {/* arched window with dawn */}
                <path d="M520 268 V120 a92 92 0 0 1 184 0 v148z" fill="#E9A44A" opacity=".92" />
                <path d="M520 268 V120 a92 92 0 0 1 184 0 v148z" fill="none" stroke="#C9A45C" strokeWidth="7" />
                <circle cx="612" cy="176" r="34" fill="#FFE3A1" />
                <path d="M520 268 C580 232 650 252 704 230 V268Z" fill="#7A3E1E" />
                <Mosque x={612} y={262} scale={0.42} fill="#3A2110" lit="#FFE3A1" />
                {/* hanging lanterns */}
                {[150, 300].map((x, i) => (
                    <g key={x} stroke="#C9A45C" fill="none" strokeWidth="2.4">
                        <path d={`M${x} 0 v${44 + i * 22}`} />
                        <path d={`M${x - 17} ${66 + i * 22} h34 l-6 40 h-22z`} fill="#F2B45C" fillOpacity=".3" />
                        <circle cx={x} cy={86 + i * 22} r="7" fill="#FFD98A" stroke="none" />
                    </g>
                ))}
                {/* table: bowl, dates, teapot silhouettes */}
                <g fill="#04150B">
                    <path d="M60 300 v-34 h470 v34z" />
                    <path d="M120 266 a86 30 0 0 0 172 0z" />
                    <ellipse cx="206" cy="262" rx="88" ry="13" fill="#C9A45C" opacity=".85" />
                    <path d="M330 266 c0-30 24-44 48-44 c10-16 30-16 38 0 c24 2 40 18 40 44z" />
                    <path d="M452 238 q44-16 52 10 q-30 8-52-2z" />
                </g>
                <g fill="#8A4A2B">
                    {[168, 196, 224, 182, 210].map((x, i) => (
                        <ellipse key={x} cx={x} cy={252 - (i % 2) * 9} rx="13" ry="8" transform={`rotate(-24 ${x} 252)`} />
                    ))}
                </g>
                <path d="M0 300 V286 C260 270 560 292 800 280 V300Z" fill="#020D06" />
            </svg>
        );
    }
    if (kind === 'prayer') {
        return (
            <svg {...common}>
                <Sky id="sc-prayer" stops={[['0%', '#071C16'], ['60%', '#0B2E22'], ['100%', '#0E4230']]} />
                <rect width="800" height="300" fill="url(#sc-prayer)" />
                {/* mihrab arch */}
                <path d="M286 300 V150 C286 84 344 44 400 18 C456 44 514 84 514 150 V300Z" fill="#123B2A" stroke="#C9A45C" strokeWidth="4" />
                <path d="M310 300 V156 C310 100 356 66 400 44 C444 66 490 100 490 156 V300Z" fill="#0A2A1E" stroke="#C9A45C" strokeWidth="1.6" opacity=".95" />
                <g fill="#C9A45C" opacity=".9">
                    {[330, 368, 406, 444].map((x) => <circle key={x} cx={x + 12} cy={92} r="4" />)}
                </g>
                {/* columns */}
                {[120, 640].map((x) => (
                    <g key={x} fill="#04150B">
                        <rect x={x} y="66" width="34" height="234" />
                        <rect x={x - 8} y="50" width="50" height="18" rx="4" />
                        <rect x={x - 8} y="282" width="50" height="18" rx="4" />
                    </g>
                ))}
                {/* hanging lantern centre */}
                <g stroke="#C9A45C" fill="none" strokeWidth="2.4">
                    <path d="M400 44 v34" />
                    <path d="M378 96 h44 l-8 52 h-28z" fill="#F2B45C" fillOpacity=".32" />
                    <circle cx="400" cy="122" r="9" fill="#FFD98A" stroke="none" />
                </g>
                <circle cx="400" cy="122" r="58" fill="#FFD98A" opacity=".13" />
                {/* prayer rug perspective */}
                <path d="M318 300 L372 214 h56 L482 300Z" fill="#6E1F2A" />
                <path d="M340 300 L382 228 h36 L460 300Z" fill="none" stroke="#C9A45C" strokeWidth="2.4" />
                <path d="M400 240 l16 22 -16 22 -16-22z" fill="#C9A45C" opacity=".85" />
                <path d="M0 300 V284 C260 268 540 290 800 278 V300Z" fill="#020D06" opacity=".8" />
            </svg>
        );
    }
    /* tasbih */
    return (
        <svg {...common}>
            <Sky id="sc-tasbih" stops={[['0%', '#06231B'], ['55%', '#0B3B2E'], ['100%', '#14532D']]} />
            <rect width="800" height="300" fill="url(#sc-tasbih)" />
            <Stars opacity={0.65} />
            <Crescent x={110} y={64} r={26} />
            <Dunes layers={[[DUNE_PATHS[0], '#0A2E22', .85], [DUNE_PATHS[1], '#06231B', .95]]} />
            <Mosque x={168} y={262} scale={0.72} fill="#03120D" lit="#FFC978" />
            {/* tasbih bead loop, foreground right */}
            <g>
                <ellipse cx="592" cy="150" rx="138" ry="112" fill="none" stroke="#C9A45C" strokeWidth="2" opacity=".55" />
                {Array.from({ length: 33 }, (_, i) => {
                    const a = (i / 33) * Math.PI * 2;
                    const x = 592 + Math.cos(a) * 138;
                    const y = 150 + Math.sin(a) * 112;
                    return (
                        <g key={i}>
                            <circle cx={x} cy={y} r="13.5" fill={i % 11 === 0 ? '#C9A45C' : '#0E4230'} stroke="#E7C46A" strokeWidth="1.6" />
                            <circle cx={x - 4} cy={y - 5} r="3.6" fill="#FFF6D8" opacity=".55" />
                        </g>
                    );
                })}
                <path d="M592 262 v22" stroke="#C9A45C" strokeWidth="3" />
                <path d="M578 284 h28 l-6 16 h-16z" fill="#C9A45C" />
            </g>
            <Dunes layers={[[DUNE_PATHS[2], '#020D06', 1]]} />
        </svg>
    );
}

/* Header scene: night mosque skyline inside an arch frame (reference 1). */
export function AdhkarHeaderScene() {
    return (
        <svg className="adhkar-header-svg" viewBox="0 0 1200 300" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
            <Sky id="sc-header" stops={[['0%', '#04120E'], ['55%', '#07231B'], ['100%', '#0B3B2E']]} />
            <rect width="1200" height="300" fill="url(#sc-header)" />
            <g fill="#FFF6D8" opacity=".85">
                {STARS.map(([x, y, r], i) => <circle key={i} cx={x * 1.5} cy={y} r={r} />)}
            </g>
            <Crescent x={330} y={96} r={40} />
            <path d="M0 300 V236 C240 204 420 246 640 224 C860 202 1040 238 1200 218 V300Z" fill="#06231B" opacity=".9" />
            <Mosque x={210} y={286} scale={1.05} fill="#020D08" lit="#FFC978" />
            <Mosque x={1010} y={290} scale={0.82} fill="#020D08" lit="#FFC978" flip />
            <path d="M0 300 V272 C300 248 760 282 1200 260 V300Z" fill="#010805" />
            {/* arch frame */}
            <path d="M26 300 V150 C26 62 300 14 600 14 C900 14 1174 62 1174 150 V300"
                fill="none" stroke="#C9A45C" strokeWidth="3" opacity=".9" />
            <path d="M44 300 V154 C44 76 310 32 600 32 C890 32 1156 76 1156 154 V300"
                fill="none" stroke="#C9A45C" strokeWidth="1.2" opacity=".55" />
        </svg>
    );
}
