import React from 'react';

/* Elegant line placeholders for the mushaf design/colour picker
 * previews (Mohamed, 2026-12-24): NO Quranic text in the preview
 * cards — the real-text miniature was too cramped to read. Instead
 * each mini page shows the design's structure with soft rounded
 * lines of varying width (like justified mushaf lines), small
 * ayah-end marker rings, and an ornamental centred line where the
 * basmala sits. The lines are drawn with the page's own --ink /
 * --gold tokens, so they recolour with the chosen mushaf colour.
 * The reader itself is untouched and renders the real text. */

/* Row pattern: width % of the text column, plus an ayah-end marker
 * number on some rows (the ring sits at the line's end, RTL). */
export const PREVIEW_LINE_ROWS = {
    /* right page of the spread, under the surah banner */
    right: [
        { w: 94 }, { w: 100 }, { w: 72, end: 1 }, { w: 97 },
        { w: 58, end: 2 }, { w: 100 }, { w: 86 },
    ],
    /* left page of the spread: a full page of lines */
    left: [
        { w: 100 }, { w: 88 }, { w: 64, end: 3 }, { w: 98 },
        { w: 100 }, { w: 76, end: 4 }, { w: 95 }, { w: 100 },
        { w: 52, end: 5 },
    ],
    /* single mini page in the colour picker */
    single: [
        { w: 96 }, { w: 100 }, { w: 70, end: 1 }, { w: 98 },
        { w: 60, end: 2 }, { w: 100 }, { w: 90 }, { w: 66, end: 3 },
        { w: 97 }, { w: 82 }, { w: 100 }, { w: 58, end: 4 },
    ],
};

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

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
                    {row.end ? (
                        <i className="mpl-end">{arabicNum(row.end)}</i>
                    ) : null}
                </span>
            ))}
        </span>
    );
}
