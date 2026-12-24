import React from 'react';

/* Elegant line placeholders for the mushaf design/colour picker
 * previews (Mohamed, 2026-12-24): NO Quranic text in the preview
 * cards — the real-text miniature was too cramped to read. Instead
 * each mini page shows the design's structure with soft rounded
 * lines of varying width (like justified mushaf lines) and an
 * ornamental centred line where the basmala sits. Clean previews
 * (Mohamed, 2026-12-24): NO ayah-end marker rings/numbers either —
 * «ملهاش لازمة» — just the elegant lines. The lines are drawn
 * with the page's own --ink / --gold tokens, so they recolour
 * with the chosen mushaf colour. The reader itself is untouched
 * and renders the real text with its real ayah markers. */

/* Row pattern: width % of the text column. */
export const PREVIEW_LINE_ROWS = {
    /* right page of the spread, under the surah banner shape */
    right: [
        { w: 94 }, { w: 100 }, { w: 84 }, { w: 97 },
        { w: 68 }, { w: 100 }, { w: 90 },
    ],
    /* left page of the spread: a full page of lines */
    left: [
        { w: 100 }, { w: 92 }, { w: 76 }, { w: 98 },
        { w: 100 }, { w: 84 }, { w: 95 }, { w: 100 },
        { w: 64 },
    ],
    /* single mini page in the colour picker */
    single: [
        { w: 96 }, { w: 100 }, { w: 82 }, { w: 98 },
        { w: 70 }, { w: 100 }, { w: 92 }, { w: 78 },
        { w: 97 }, { w: 86 }, { w: 100 }, { w: 68 },
    ],
};

/* Centred ornamental line standing where the basmala would be:
 * a short rule with a diamond at each end — shape only, no text. */
export function PreviewBasmalaLine() {
    return (
        <span className="mpl-basmala" aria-hidden>
            <i className="mpl-diamond" />
            <i className="mpl-rule" />
            <i className="mpl-diamond" />
        </span>
    );
}

export default function MushafPreviewLines({ rows }) {
    return (
        <span className="mpl-lines" aria-hidden>
            {rows.map((row, i) => (
                <span className="mpl-row" key={i}>
                    <i className="mpl-bar" style={{ width: `${row.w}%` }} />
                </span>
            ))}
        </span>
    );
}
