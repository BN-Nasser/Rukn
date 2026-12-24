import React from 'react';
import { Check } from 'lucide-react';
import { MUSHAF_THEMES, normalizeMushafColor } from '../lib/mushaf-qcf';
import MushafPreviewLines, { PreviewBasmalaLine, PREVIEW_LINE_ROWS } from './MushafPreviewLines';
import SurahPlaque from './SurahBanner';
import '../styles/mushaf-designs.css';

/* «لون المصحف» picker: colour ONLY, fully independent from
 * «تصميم عرض المصحف» — all five colours work with every design.
 * Each card is a live mini page in that colour (real page/ink/frame
 * tokens and the reader's real ornate surah banner — the shared
 * SurahPlaque, never a plain rectangle) with elegant line
 * placeholders and
 * ayah-end marker rings instead of Quranic text (Mohamed,
 * 2026-12-24: no text in the preview cards). Click applies
 * instantly; the caller persists settings.mushaf_color. Shared by
 * Settings and the reader. */
export default function MushafColorPicker({ tint, onPick, compact }) {
    const current = normalizeMushafColor(tint);
    return (
        <div className={`mr-theme-grid${compact ? ' compact' : ''}`} role="radiogroup" aria-label="لون المصحف">
            {MUSHAF_THEMES.map(({ value, label }) => (
                <button key={value} type="button" role="radio" aria-checked={current === value}
                    className={`mr-theme-card${current === value ? ' on' : ''}`}
                    onClick={() => onPick(value)}>
                    <span className="mr-theme-preview" data-mushaf={value} aria-hidden>
                        <span className="mr-theme-frame">
                            <span className="mr-theme-head"><span>سورة البقرة</span><span>الجزء ١</span></span>
                            <SurahPlaque name="البقرة" variant="madani"
                                className="mr-theme-plaque" decorative />
                            <PreviewBasmalaLine />
                            <MushafPreviewLines rows={PREVIEW_LINE_ROWS.single} />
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
