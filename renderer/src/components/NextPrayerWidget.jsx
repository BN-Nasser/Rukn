/* Next-prayer widget — two premium design presets (owner references,
 * 2026-12-23), drawn entirely in SVG/CSS (no raster copies):
 *
 *  · "mihrab" (محراب الليل) — vertical composition: pointed mihrab arch
 *    in a double gold frame, glowing crescent, huge prayer name beside a
 *    glass countdown capsule, adhan/iqama bar, the other five times in
 *    one glass strip, and a dusk mosque-and-palms horizon at the foot
 *    with the tagline. Deep navy + gold.
 *  · "orbit" (حلقة الذهب) — wide composition: a big gold-ringed circle
 *    carrying the prayer name + countdown over girih line art, a glass
 *    adhan/iqama capsule and glass prayer tiles, mosque horizon below.
 *
 * Every number is live data from the prayer service (next prayer,
 * countdown from the absolute instant, adhan, per-prayer iqama, the
 * other times, location name when the user set one). Nothing here is
 * decorative text pretending to be data. */

import React, { useId } from 'react';
import {
    MapPin, Clock3, CalendarDays, MoonStar, Sunrise, Sun, CloudSun, Sunset, Moon,
} from 'lucide-react';
import { PRAYER_KEYS, PRAYER_LABELS, iqamaValue } from '../lib/widgets';
import { formatCountdown, remainingSeconds } from '../lib/prayer-countdown';

const ar = (n) => Number(n || 0).toLocaleString('ar-EG');
const PRAYER_ICONS = {
    fajr: MoonStar, sunrise: Sunrise, dhuhr: Sun, asr: CloudSun, maghrib: Sunset, isha: Moon,
};

/* Deterministic star field (no Math.random: stable across re-renders). */
const STARS = [
    [42, 38, 1.5], [96, 84, 1.1], [150, 30, 1.3], [214, 66, 1], [286, 26, 1.6],
    [356, 58, 1.1], [428, 30, 1.4], [498, 74, 1], [562, 36, 1.5], [606, 92, 1.1],
    [70, 138, 1], [540, 142, 1], [330, 104, 0.9], [180, 118, 0.9], [452, 118, 0.9],
];

function StarField({ opacity = 0.85 }) {
    return (
        <g fill="#fff3cf" opacity={opacity}>
            {STARS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}
            {[[118, 52], [392, 88], [584, 58], [252, 40]].map(([x, y], i) => (
                <path key={`s${i}`} opacity=".85"
                    d={`M${x} ${y - 7} l1.9 5.1 5.1 1.9 -5.1 1.9 -1.9 5.1 -1.9 -5.1 -5.1 -1.9 5.1 -1.9z`} />
            ))}
        </g>
    );
}

/* Slim gradient crescent with a soft radial glow — the reference's
 * glowing hilal, never a flat disc. */
function Hilal({ x, y, r, uid }) {
    return (
        <g>
            <circle cx={x} cy={y} r={r * 2.9} fill={`url(#np-glow-${uid})`} />
            <mask id={`np-hilal-${uid}`}>
                <rect x={x - r * 2} y={y - r * 2} width={r * 4} height={r * 4} fill="black" />
                <circle cx={x} cy={y} r={r} fill="white" />
                <circle cx={x + r * 0.5} cy={y - r * 0.24} r={r * 0.83} fill="black" />
            </mask>
            <circle cx={x} cy={y} r={r} fill={`url(#np-gold-${uid})`} mask={`url(#np-hilal-${uid})`} />
            <path opacity=".95" fill="#fff6d8"
                d={`M${x + r * 1.05} ${y - r * 0.85} l2.2 5.8 5.8 2.2 -5.8 2.2 -2.2 5.8 -2.2 -5.8 -5.8 -2.2 5.8 -2.2z`} />
        </g>
    );
}

/* Mosque silhouette with lit arched windows, drawn for these scenes:
 * central dome + two side domes, twin minarets with balconies. */
function MosqueSilhouette({ x, y, scale = 1, fill = '#040d18', lit = '#ffc978' }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`} fill={fill}>
            <path d="M-132 0 v-104 h11 v104z M-138 -104 h23 l-11.5 -36z" />
            <path d="M121 0 v-104 h11 v104z M116 -104 h23 l-11.5 -36z" />
            <rect x="-141" y="-86" width="29" height="7" rx="3" />
            <rect x="112" y="-86" width="29" height="7" rx="3" />
            <circle cx="-126.5" cy="-146" r="4" /><circle cx="126.5" cy="-146" r="4" />
            <rect x="-104" y="-54" width="208" height="54" />
            <path d="M-104 -54 C-104 -76 -90 -84 -76 -96 L-76 -54Z M104 -54 C104 -76 90 -84 76 -96 L76 -54Z" />
            <path d="M-84 -54 C-84 -82 -70 -90 -58 -102 C-46 -90 -32 -82 -32 -54Z" />
            <path d="M32 -54 C32 -82 46 -90 58 -102 C70 -90 84 -82 84 -54Z" />
            <path d="M-52 -54 C-52 -104 -24 -120 0 -146 C24 -120 52 -104 52 -54Z" />
            <rect x="-2.4" y="-170" width="4.8" height="26" />
            <circle cx="0" cy="-176" r="5.5" />
            <g fill={lit}>
                {[-88, -62, -36, 24, 50, 76].map((wx) => (
                    <path key={wx} d={`M${wx} -7 v-24 a6.5 8.5 0 0 1 13 0 v24z`} opacity=".94" />
                ))}
                <path d="M-11 0 v-38 a11 14 0 0 1 22 0 v38z" />
                {[-42, -24, -6, 12, 30].map((wx) => (
                    <path key={`u${wx}`} d={`M${wx} -58 v-10 a4.5 6 0 0 1 9 0 v10z`} opacity=".9" />
                ))}
                <rect x="-130" y="-72" width="6" height="13" rx="3" />
                <rect x="124" y="-72" width="6" height="13" rx="3" />
            </g>
        </g>
    );
}

function Palm({ x, y, s = 1, color = '#040d18', flip = false }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}
            stroke={color} fill="none" strokeLinecap="round">
            <path d="M0 0 C3 -30 0 -52 -8 -68" strokeWidth="5" />
            <g strokeWidth="3.4">
                <path d="M-8 -68 q-28 -15 -47 -6" />
                <path d="M-8 -68 q-11 -26 -32 -32" />
                <path d="M-8 -68 q3 -28 21 -38" />
                <path d="M-8 -68 q21 -19 42 -14" />
                <path d="M-8 -68 q28 -7 42 7" />
                <path d="M-8 -68 q-20 -20 -40 -18" />
            </g>
        </g>
    );
}

/* Faint girih lattice for the upper corners. */
function Lattice({ uid, opacity = 0.1 }) {
    return (
        <>
            <defs>
                <pattern id={`np-lat-${uid}`} width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <path d="M23 2 L44 23 L23 44 L2 23Z" fill="none" stroke="#e7c46a" strokeWidth="1" />
                    <circle cx="23" cy="23" r="3.4" fill="none" stroke="#e7c46a" strokeWidth="0.9" />
                </pattern>
            </defs>
            <rect width="640" height="300" fill={`url(#np-lat-${uid})`} opacity={opacity} />
        </>
    );
}

function SceneDefs({ uid }) {
    return (
        <defs>
            <linearGradient id={`np-sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#020a18" />
                <stop offset="38%" stopColor="#071a30" />
                <stop offset="68%" stopColor="#0e2c47" />
                <stop offset="86%" stopColor="#3d4a55" />
                <stop offset="100%" stopColor="#8a6438" />
            </linearGradient>
            <radialGradient id={`np-glow-${uid}`} cx=".5" cy=".5" r=".5">
                <stop offset="0%" stopColor="#f2c169" stopOpacity=".55" />
                <stop offset="55%" stopColor="#f2c169" stopOpacity=".16" />
                <stop offset="100%" stopColor="#f2c169" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`np-gold-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fff0c2" />
                <stop offset="55%" stopColor="#f0cd7e" />
                <stop offset="100%" stopColor="#c9963c" />
            </linearGradient>
            <linearGradient id={`np-frame-${uid}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#f5dd9a" />
                <stop offset="50%" stopColor="#c9963c" />
                <stop offset="100%" stopColor="#f0cd7e" />
            </linearGradient>
        </defs>
    );
}

/* Mihrab scene: arch frame with pointed apex, crescent, dusk horizon
 * with mountains, mosque and palms along the foot. viewBox 640×560,
 * anchored to the bottom so the horizon survives every aspect ratio. */
function MihrabScene() {
    const uid = useId().replace(/[:]/g, '');
    return (
        <svg className="np-scene" viewBox="0 0 640 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <SceneDefs uid={uid} />
            <rect width="640" height="560" fill={`url(#np-sky-${uid})`} />
            <Lattice uid={uid} opacity={0.07} />
            <StarField />
            {/* soft cloud bands */}
            <g fill="#ffffff">
                <ellipse cx="180" cy="210" rx="190" ry="13" opacity=".05" />
                <ellipse cx="470" cy="258" rx="220" ry="15" opacity=".06" />
                <ellipse cx="300" cy="318" rx="260" ry="17" opacity=".055" />
            </g>
            <Hilal x={368} y={86} r={30} uid={uid} />
            {/* dusk glow behind the mosque */}
            <ellipse cx="320" cy="492" rx="330" ry="120" fill={`url(#np-glow-${uid})`} />
            {/* mountain layers */}
            <path d="M0 470 C90 424 170 452 260 432 C360 410 440 448 530 428 C580 417 616 430 640 422 L640 560 L0 560Z" fill="#16304a" opacity=".85" />
            <path d="M0 500 C110 466 230 496 350 478 C460 462 560 490 640 474 L640 560 L0 560Z" fill="#0a1e33" opacity=".95" />
            <MosqueSilhouette x={320} y={518} scale={0.78} />
            <path d="M0 518 C160 506 480 506 640 518 L640 560 L0 560Z" fill="#030b16" />
            <Palm x={62} y={524} s={1.0} />
            <Palm x={128} y={528} s={0.62} />
            <Palm x={578} y={524} s={1.0} flip />
            <Palm x={514} y={528} s={0.58} flip />
            {/* pointed mihrab arch, double gold line */}
            <path d="M22 556 V238 C22 128 150 74 252 46 C286 37 306 24 320 6 C334 24 354 37 388 46 C490 74 618 128 618 238 V556"
                fill="none" stroke={`url(#np-frame-${uid})`} strokeWidth="2.4" opacity=".9" />
            <path d="M36 556 V242 C36 140 156 88 256 60 C288 51 308 39 320 22 C332 39 352 51 384 60 C484 88 604 140 604 242 V556"
                fill="none" stroke="#e7c46a" strokeWidth="1" opacity=".45" />
        </svg>
    );
}

/* Orbit scene: girih medallion line art behind the ring (left in the
 * reference), stars, dune horizon + mosque at the lower right. */
function OrbitScene() {
    const uid = useId().replace(/[:]/g, '');
    const cx = 168; const cy = 210;
    const poly = (r, n, rot = 0) => Array.from({ length: n }, (_, i) => {
        const a = ((i / n) * 360 + rot) * (Math.PI / 180);
        return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return (
        <svg className="np-scene" viewBox="0 0 800 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <SceneDefs uid={uid} />
            <rect width="800" height="420" fill={`url(#np-sky-${uid})`} />
            <g transform="scale(1.25 0.75)"><StarField opacity={0.8} /></g>
            {/* girih medallion: rotated squares + octagons, gold hairlines */}
            <g fill="none" stroke="#e7c46a">
                {[196, 172, 148].map((r, i) => (
                    <g key={r} opacity={0.34 - i * 0.07}>
                        <polygon points={poly(r, 4, 0)} strokeWidth="1.4" />
                        <polygon points={poly(r, 4, 45)} strokeWidth="1.4" />
                        <polygon points={poly(r * 0.92, 8, 22.5)} strokeWidth="1" />
                    </g>
                ))}
                <circle cx={cx} cy={cy} r="206" strokeWidth="1" opacity=".22" />
                <circle cx={cx} cy={cy} r="136" strokeWidth="1" opacity=".3" />
                {Array.from({ length: 16 }, (_, i) => {
                    const a = (i / 16) * Math.PI * 2;
                    return (
                        <line key={i} opacity=".28" strokeWidth="1"
                            x1={cx + 148 * Math.cos(a)} y1={cy + 148 * Math.sin(a)}
                            x2={cx + 196 * Math.cos(a)} y2={cy + 196 * Math.sin(a)} />
                    );
                })}
            </g>
            {/* dusk horizon, lower band */}
            <ellipse cx="640" cy="392" rx="300" ry="96" fill={`url(#np-glow-${uid})`} />
            <path d="M0 356 C160 330 320 362 480 344 C620 328 720 352 800 340 L800 420 L0 420Z" fill="#0d2742" opacity=".9" />
            <path d="M0 388 C180 364 380 394 560 378 C680 368 750 384 800 376 L800 420 L0 420Z" fill="#06182b" />
            <MosqueSilhouette x={656} y={420} scale={0.46} />
            <MosqueSilhouette x={452} y={416} scale={0.3} fill="#081c30" />
            <Palm x={548} y={416} s={0.5} />
            <Palm x={752} y={416} s={0.55} flip />
            <path d="M0 410 C220 398 580 398 800 410 L800 420 L0 420Z" fill="#030b16" />
        </svg>
    );
}

function useNextData(prayer, settings) {
    const rem = remainingSeconds(prayer.nextPrayerAt);
    const iq = iqamaValue(settings, prayer.nextPrayer, prayer.nextPrayerAt);
    const at = PRAYER_KEYS.indexOf(prayer.nextPrayer);
    const rest = at >= 0
        ? [...PRAYER_KEYS.slice(at + 1), ...PRAYER_KEYS.slice(0, at)]
        : PRAYER_KEYS.filter((k) => k !== prayer.nextPrayer);
    return {
        rem,
        countdown: rem == null ? '--:--:--' : formatCountdown(rem).text,
        iq,
        iqamaText: iq === '—' ? 'الإقامة —' : `الإقامة بعد ${ar(iq)} دقيقة`,
        rest,
        name: PRAYER_LABELS[prayer.nextPrayer] || '—',
        adhan: prayer[prayer.nextPrayer] || '--:--',
        location: (settings && settings.prayer_location_name) || '',
    };
}

function MihrabDesign({ prayer, settings, calendar }) {
    const d = useNextData(prayer, settings);
    return (
        <div className="np np-mihrab">
            <MihrabScene />
            <div className="np-content">
                <div className="np-topbar">
                    <span className="np-eyebrow"><span className="np-rule" aria-hidden="true" />الصلاة التالية</span>
                    {d.location
                        ? <span className="np-location"><MapPin size={14} />{d.location}</span>
                        : (calendar?.hijri
                            ? <span className="np-location"><CalendarDays size={14} />{calendar.hijri}</span>
                            : null)}
                </div>
                <div className="np-hero">
                    <div className="np-name">{d.name}</div>
                    <div className="np-capsule" aria-label={`المتبقي ${d.countdown}`}>
                        <span className="np-count" dir="ltr">{d.countdown}</span>
                        <Clock3 size={21} className="np-capsule-icon" aria-hidden="true" />
                    </div>
                </div>
                <div className="np-bar">
                    <span className="np-bar-adhan">
                        <CalendarDays size={16} aria-hidden="true" />
                        <small>الأذان</small>
                        <b dir="ltr">{d.adhan}</b>
                    </span>
                    <span className="np-bar-sep" aria-hidden="true" />
                    <span className="np-bar-iqama">
                        {d.iq === '—'
                            ? <>الإقامة <b>—</b></>
                            : <>الإقامة بعد <b className="np-iqama-num">{ar(d.iq)}</b> دقيقة</>}
                    </span>
                </div>
                <div className="np-strip" aria-label="بقية مواقيت اليوم">
                    {d.rest.slice(0, 5).map((k) => (
                        <span key={k} className="np-strip-cell">
                            <small>{PRAYER_LABELS[k]}</small>
                            <b dir="ltr">{prayer[k]}</b>
                        </span>
                    ))}
                </div>
                <div className="np-scene-space" aria-hidden="true" />
                <div className="np-tagline">
                    <span className="np-tagline-rule" aria-hidden="true" />
                    أذكارك ... نور لحياتك
                    <span className="np-tagline-rule" aria-hidden="true" />
                </div>
            </div>
        </div>
    );
}

function OrbitDesign({ prayer, settings, calendar, updatedAt }) {
    const d = useNextData(prayer, settings);
    const updated = updatedAt
        ? new Date(updatedAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })
        : '—';
    return (
        <div className="np np-orbit">
            <OrbitScene />
            <div className="np-content np-orbit-content">
                <div className="np-orbit-main">
                    <div className="np-orbit-capsule">
                        <span className="np-orbit-capsule-icon" aria-hidden="true"><Moon size={15} /></span>
                        <span>الأذان <b dir="ltr">{d.adhan}</b></span>
                        <span className="np-dot" aria-hidden="true" />
                        <span>{d.iqamaText}</span>
                    </div>
                    <div className="np-tiles" aria-label="مواقيت اليوم">
                        {PRAYER_KEYS.map((k) => {
                            const Icon = PRAYER_ICONS[k];
                            const isNext = k === prayer.nextPrayer;
                            return (
                                <span key={k} className={`np-tile${isNext ? ' next' : ''}`}>
                                    <Icon size={17} className="np-tile-icon" aria-hidden="true" />
                                    <small>{PRAYER_LABELS[k]}{isNext ? ' · التالية' : ''}</small>
                                    <b dir="ltr">{prayer[k]}</b>
                                </span>
                            );
                        })}
                    </div>
                    <div className="np-orbit-foot">
                        <span className="np-orbit-location">
                            {d.location ? <><MapPin size={12} />{d.location} · </> : null}{calendar?.hijri || ''}
                        </span>
                        <span>آخر تحديث {updated}</span>
                    </div>
                </div>
                <div className="np-ring" aria-label={`الصلاة التالية ${d.name}، المتبقي ${d.countdown}`}>
                    <div className="np-ring-inner">
                        <span className="np-ring-eyebrow">الصلاة التالية</span>
                        <span className="np-ring-name">{d.name}</span>
                        <span className="np-ring-count" dir="ltr">{d.countdown}</span>
                        <span className="np-ring-sub">المتبقّي</span>
                        <MoonStar size={20} className="np-ring-moon" aria-hidden="true" />
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function NextPrayerWidget({ design, prayer, settings, calendar, updatedAt }) {
    if (design === 'orbit') {
        return <OrbitDesign prayer={prayer} settings={settings} calendar={calendar} updatedAt={updatedAt} />;
    }
    return <MihrabDesign prayer={prayer} settings={settings} calendar={calendar} />;
}
