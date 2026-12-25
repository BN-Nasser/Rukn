import React from 'react';

/* Rukn gold-line icon set (brief §3.3), drawn in code — the asset kit's
 * 31 SVGs were not attached, so these are original geometric drawings on
 * one stroke weight, champagne gold via currentColor. Meanings are fixed
 * by the board: home=house, book=open book, khatma=open mushaf on its
 * rehal stand (the khatma/wird tab), gate=arched mosque gate with
 * dome (adhkar), mosque=dome+minarets (prayer), layers=library stack,
 * courses=graduation cap, knowledge=hanging mishkat lamp,
 * list=menu. `filled` renders the active variant (soft fill + full
 * stroke); the gold ellipse ring/glow is CSS (.nav-ico-ring). */

const PATHS = {
    home: ['M4 11.5 12 4l8 7.5', 'M6 9.5V20h12V9.5', 'M10 20v-5.5h4V20'],
    book: [
        'M12 6.5C9.5 4.8 6 4.3 3.5 5v13.5c2.5-.7 6-.2 8.5 1.5 2.5-1.7 6-2.2 8.5-1.5V5C18 4.3 14.5 4.8 12 6.5Z',
        'M12 6.5V20',
    ],
    khatma: [
        'M12 5.2C10 3.9 7 3.5 4.5 4.1v10.1c2.5-.6 5.5-.2 7.5 1.1 2-1.3 5-1.7 7.5-1.1V4.1C17 3.5 14 3.9 12 5.2Z',
        'M12 5.2v10.1',
        'M4 17.2h16',
        'M6.5 21 15 17.2M17.5 21 9 17.2',
    ],
    gate: [
        'M5 21v-9a7 7 0 0 1 14 0v9',
        'M3.5 21h17',
        'M9 21v-7.5a3 3 0 0 1 6 0V21',
        'M12 5V2.8',
    ],
    mosque: [
        'M12 4a4.6 4.6 0 0 1 4.6 4.6c0 1-.4 1.8-1 2.4H8.4c-.6-.6-1-1.4-1-2.4A4.6 4.6 0 0 1 12 4Z',
        'M12 4V2.2',
        'M6.5 21V11h11v10',
        'M3.5 21V8.5M3.5 8.5 2.4 6.2h2.2L3.5 8.5',
        'M20.5 21V8.5M20.5 8.5l-1.1-2.3h2.2l-1.1 2.3',
        'M10 21v-3.6a2 2 0 0 1 4 0V21',
        'M3.5 21h17',
    ],
    layers: [
        'M12 3.5 21 8l-9 4.5L3 8l9-4.5Z',
        'M3.8 12.5 12 16.6l8.2-4.1',
        'M3.8 16.5 12 20.6l8.2-4.1',
    ],
    courses: [
        'M12 4.5 22 9l-10 4.5L2 9l10-4.5Z',
        'M6 11.2V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.8',
        'M22 9v5',
    ],
    knowledge: [
        'M12 2.8v3.4',
        'M8.5 6.2h7l1.8 4.6H6.7l1.8-4.6Z',
        'M7.6 10.8c-.8 3.4.6 6.2 2.6 7.7.6.5 1.2 1 1.8 1s1.2-.5 1.8-1c2-1.5 3.4-4.3 2.6-7.7',
        'M12 13.2c.9 1 1.3 1.8 1.3 2.6a1.3 1.3 0 1 1-2.6 0c0-.8.4-1.6 1.3-2.6Z',
        'M10 21h4',
    ],
    list: ['M9 6h11M9 12h11M9 18h11', 'M4.5 6h.01M4.5 12h.01M4.5 18h.01'],
    recitation: [
        'M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15',
        'M4.5 15h2.2a1 1 0 0 1 1 1v3.2a1 1 0 0 1-1 1H5.6a1.1 1.1 0 0 1-1.1-1.1Z',
        'M19.5 15h-2.2a1 1 0 0 0-1 1v3.2a1 1 0 0 0 1 1h1.1a1.1 1.1 0 0 0 1.1-1.1Z',
        'M10.2 10.2v4.6l4-2.3Z',
    ],
    ring: ['M12 3.5a8.5 8.5 0 1 0 8.5 8.5', 'M12 8a4 4 0 1 0 4 4'],
    search: ['M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z', 'M15.5 15.5 20 20'],
    shield: ['M12 3.5 5 6v5.5c0 4.4 2.9 7.4 7 9 4.1-1.6 7-4.6 7-9V6l-7-2.5Z', 'M9.2 11.8l2 2 3.6-3.8'],
    hash: ['M9.5 4 8 20M16 4l-1.5 16M4.5 9h16M4 15h16'],
    compass: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z', 'M15.5 8.5 13.4 13.4 8.5 15.5l2.1-4.9 4.9-2.1Z'],
    settings: [
        'M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z',
        'M12 3.8v2.4M12 17.8v2.4M3.8 12h2.4M17.8 12h2.4M6.2 6.2l1.7 1.7M16.1 16.1l1.7 1.7M17.8 6.2l-1.7 1.7M7.9 16.1l-1.7 1.7',
    ],
    info: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z', 'M12 11v5M12 8h.01'],
    mic: ['M12 4a2.6 2.6 0 0 1 2.6 2.6v4.8a2.6 2.6 0 0 1-5.2 0V6.6A2.6 2.6 0 0 1 12 4Z', 'M6 11a6 6 0 0 0 12 0M12 17v3.5'],
    radio: ['M5 12a7 7 0 0 1 14 0', 'M8 12a4 4 0 0 1 8 0', 'M12 12h.01', 'M4 20h16'],
    card: ['M4 6.5h16v11H4z', 'M4 10h16'],
    landmark: ['M4 20h16M5.5 20v-8M10 20v-8M14 20v-8M18.5 20v-8', 'M3 12 12 4.5 21 12H3Z'],
    brain: ['M9 5a3.4 3.4 0 0 0-3.4 3.4c-1.2.5-2 1.7-2 3.1 0 .9.4 1.8 1 2.4-.2.5-.3 1-.3 1.6A3.9 3.9 0 0 0 8.2 19c.3 0 .6 0 .8-.1V6.2C8.7 5.5 8.9 5 9 5Z', 'M15 5a3.4 3.4 0 0 1 3.4 3.4c1.2.5 2 1.7 2 3.1 0 .9-.4 1.8-1 2.4.2.5.3 1 .3 1.6A3.9 3.9 0 0 1 15.8 19c-.3 0-.6 0-.8-.1V6.2c.3-.7.1-1.2 0-1.2Z'],
};

export default function RuknIcon({ name, size = 19, filled = false, className = '' }) {
    const paths = PATHS[name] || PATHS.book;
    return (
        <svg
            className={`rukn-ico ${filled ? 'is-filled' : ''} ${className}`}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? 'currentColor' : 'none'}
            fillOpacity={filled ? 0.22 : 0}
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
        >
            {paths.map((d) => <path key={d} d={d} />)}
            {name === 'gate' ? <circle cx="12" cy="2.4" r="0.9" fill="currentColor" stroke="none" /> : null}
        </svg>
    );
}
