import React from 'react';

/* Reciter artwork: Rukn ships no licensed reciter photos (the three
 * person photos in the project are course lecturers, not reciters),
 * so we never invent or generate a face for a real reciter. When a
 * trusted image exists it is shown; otherwise an elegant
 * charcoal-amber medallion with the reciter's initial. */
export default function ReciterAvatar({ name = '', src = '', size = 44, kind = 'surah' }) {
    const initial = String(name || '').trim().replace(/^(الشيخ|الدكتور|الأستاذ)\s+/, '').charAt(0) || 'ر';
    if (src) {
        return (
            <img
                src={src} alt="" loading="lazy"
                className="reciter-avatar reciter-avatar-img"
                style={{ width: size, height: size }}
                draggable={false}
            />
        );
    }
    return (
        <span
            className={`reciter-avatar${kind !== 'surah' ? ' reciter-avatar-file' : ''}`}
            style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
            aria-hidden="true"
        >
            <span className="reciter-avatar-ring" />
            {kind === 'surah' ? initial : '♪'}
        </span>
    );
}
