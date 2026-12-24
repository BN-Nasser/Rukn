import React from 'react';
import { ayahExcerpt } from '../lib/khatma-card';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

/* «أول آية في الورد» (Mohamed, 2026-12-24): the first ayah of the
 * current wird, beside/under its surah/ayah/page details on every
 * surface — Home khatma card, Current Wird page, Khatma page and
 * the khatma-card widget. The text is the bundled quran dataset's
 * verbatim ayah (lib/khatma-card firstAyahFor, the reader's own
 * source); a short ayah shows whole, a long one shows an exact
 * prefix cut at a space (ayahExcerpt) with the «…» rendered
 * OUTSIDE the excerpt, so no Quranic character is ever altered.
 * maxChars is per surface: the wide widget gets a shorter cut. */
export default function WirdFirstAyah({ firstAyah, maxChars = 170, variant = 'home' }) {
    if (!firstAyah || !firstAyah.text) return null;
    const { text, truncated } = ayahExcerpt(firstAyah.text, maxChars);
    if (!text) return null;
    const ref = firstAyah.surahName
        ? `سورة ${firstAyah.surahName} · الآية ${fmt(firstAyah.ayah)}`
        : `السورة ${fmt(firstAyah.surah)} · الآية ${fmt(firstAyah.ayah)}`;
    return (
        <div
            className={`wird-first-ayah wfa-${variant}`}
            data-first-ayah={`${firstAyah.surah}:${firstAyah.ayah}`}
            data-truncated={truncated ? 'true' : 'false'}
        >
            <div className="wfa-head">
                <span className="wfa-label">أول آية في الورد</span>
                <span className="wfa-ref">{ref}</span>
            </div>
            <p className="wfa-text" lang="ar" dir="rtl">
                {text}
                {truncated ? <span className="wfa-ellipsis" aria-hidden="true"> …</span> : null}
                {truncated ? <span className="sr-only"> — مقتطف من أول الآية، وباقيها في المصحف</span> : null}
            </p>
        </div>
    );
}
