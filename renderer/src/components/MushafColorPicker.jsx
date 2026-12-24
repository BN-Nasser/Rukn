import React from 'react';
import { Check } from 'lucide-react';
import { MUSHAF_THEMES, normalizeMushafColor } from '../lib/mushaf-qcf';
import { useMushafSample } from './mushafSample';
import '../styles/mushaf-designs.css';

/* «لون المصحف» picker: colour ONLY, fully independent from
 * «تصميم عرض المصحف» — all five colours work with every design.
 * Each card is a live mini page in that colour (real page/ink/frame
 * tokens, surah banner, basmala and verbatim ayat text from the
 * embedded data). Click applies instantly; the caller persists
 * settings.mushaf_color. Shared by Settings and the reader. */
export default function MushafColorPicker({ tint, onPick, compact, sample: provided }) {
    const current = normalizeMushafColor(tint);
    const sample = useMushafSample(provided);
    const text = [...sample.right, ...sample.left]
        .map((a) => a.text).filter(Boolean).join(' ');
    return (
        <div className={`mr-theme-grid${compact ? ' compact' : ''}`} role="radiogroup" aria-label="لون المصحف">
            {MUSHAF_THEMES.map(({ value, label }) => (
                <button key={value} type="button" role="radio" aria-checked={current === value}
                    className={`mr-theme-card${current === value ? ' on' : ''}`}
                    onClick={() => onPick(value)}>
                    <span className="mr-theme-preview" data-mushaf={value} aria-hidden>
                        <span className="mr-theme-frame">
                            <span className="mr-theme-head"><span>سورة البقرة</span><span>الجزء ١</span></span>
                            <span className="mr-theme-banner">
                                <i aria-hidden>۞</i><span>سورة البقرة</span><i aria-hidden>۞</i>
                            </span>
                            <span className="mr-theme-basmala">{sample.basmala}</span>
                            <span className="mr-theme-sample">{text}</span>
                            <span className="mr-theme-foot">٢</span>
                        </span>
                    </span>
                    {current === value ? <span className="mr-theme-check"><Check size={13} /></span> : null}
                    <span className="mr-theme-label">{label}</span>
                </button>
            ))}
        </div>
    );
}
