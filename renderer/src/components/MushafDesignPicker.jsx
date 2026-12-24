import React from 'react';
import { Check } from 'lucide-react';
import { MUSHAF_DESIGNS, normalizeMushafDesign } from '../lib/mushaf-qcf';
import '../styles/mushaf-designs.css';

/* «تصميم عرض المصحف» picker: the four reader designs Mohamed
 * previewed, all shipped — live CSS miniatures of each design
 * (scene, framed spread, side rails, chrome bar, progress), no
 * Quranic text in the preview. Click applies instantly; the caller
 * persists settings.mushaf_design (+ paired colour/background). */
function DesignPreview({ value }) {
    return (
        <span className="md-preview" data-design={value} aria-hidden>
            <span className="md-scene" />
            <span className="md-bar" />
            <span className="md-rail r"><i /><i /></span>
            <span className="md-book">
                <span className="md-page" />
                <span className="md-page" />
            </span>
            <span className="md-rail l"><i /><i /></span>
            <span className="md-progress"><i /></span>
        </span>
    );
}

export default function MushafDesignPicker({ value, onPick, compact }) {
    const current = normalizeMushafDesign(value);
    return (
        <div className={`md-grid${compact ? ' compact' : ''}`} role="radiogroup" aria-label="تصميم عرض المصحف">
            {MUSHAF_DESIGNS.map((d) => (
                <button key={d.value} type="button" role="radio" aria-checked={current === d.value}
                    className={`md-card${current === d.value ? ' on' : ''}`}
                    onClick={() => onPick(d.value)}>
                    <DesignPreview value={d.value} />
                    {current === d.value ? <span className="md-check"><Check size={13} /></span> : null}
                    <span className="md-label">{d.label}</span>
                    <span className="md-desc">{d.desc}</span>
                </button>
            ))}
        </div>
    );
}
