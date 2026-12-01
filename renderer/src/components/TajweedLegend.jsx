/* Tajweed legend + colored ayah text — Rukn 1.1.17.
 * The colors come from TAJWEED_CATEGORIES (lib/tadabbur.js); the
 * per-letter rules come from the quranic-phonemizer engine
 * (scripts/tadabbur-tajweed.py) — real rule markup, never guessed. */
import React from 'react';
import { X } from 'lucide-react';
import { TAJWEED_CATEGORIES, tajweedSpans } from '../lib/tadabbur';

export function TajweedLegend({ onClose }) {
    return (
        <div className="tajweed-legend fade-in" role="region" aria-label="مفتاح ألوان التجويد">
            <div className="tajweed-legend-head">
                <span style={{ fontWeight: 800, fontSize: 13 }}>مفتاح ألوان التجويد</span>
                <span className="text-muted" style={{ fontSize: 11.5, fontWeight: 700 }}>أحكام رواية حفص عن عاصم — طريق الشاطبية</span>
                {onClose ? (
                    <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق المفتاح"><X size={14} /></button>
                ) : null}
            </div>
            <div className="tajweed-legend-items">
                {TAJWEED_CATEGORIES.map((c) => (
                    <span key={c.id} className="tajweed-legend-item" title={c.desc}>
                        <i style={{ background: c.color }} />
                        {c.name}
                    </span>
                ))}
            </div>
            <p className="tajweed-legend-note">
                التلوين من محرك قواعد التجويد (quranic-phonemizer — مبني على كتب التجويد الكلاسيكية)؛
                الحروف غير الملونة لا تحمل حكماً من هذه الأسر.
            </p>
        </div>
    );
}

/* One ayah's text with tajweed colors. Plain spans stay in the mushaf
 * color; colored spans take their family's color + a soft underline. */
export default function TajweedText({ text, runs, className }) {
    const spans = tajweedSpans(text, runs);
    return (
        <span className={className || 'mushaf-ayah'} lang="ar" dir="rtl">
            {spans.map((seg, i) => {
                if (!seg.cat) return <span key={i}>{seg.text}</span>;
                const cat = TAJWEED_CATEGORIES.find((c) => c.id === seg.cat);
                return (
                    <span
                        key={i}
                        className="tajweed-letter"
                        style={{ color: cat ? cat.color : undefined }}
                        title={cat ? cat.name : undefined}
                    >
                        {seg.text}
                    </span>
                );
            })}
        </span>
    );
}
