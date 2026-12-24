import React from 'react';
import { RotateCcw } from 'lucide-react';
import { undoWirdLabel } from '../lib/khatmah';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

/* «تراجع عن آخر ورد» — the one undo control, placed BESIDE the wird
 * details on every surface (Home khatma card, Current Wird page,
 * Khatma page, khatma-card widget) at Mohamed's request
 * (2026-12-24). It is always rendered when a plan exists so its
 * state is visible and the layout never shifts: completing two
 * awrad in a row shows «متبقي تراجعان» with a ٢ badge, each undo
 * steps it down («متبقي تراجع واحد»), and at zero it disables as
 * «لا يوجد ورد للتراجع عنه». Native <button>: keyboard focus +
 * Enter/Space work everywhere; the remaining count is in the
 * accessible name and announced via aria-live on the detail. */
export default function WirdUndoControl({ undoable = 0, onUndo, compact = false, className = '' }) {
    const label = undoWirdLabel(undoable, fmt);
    return (
        <button
            type="button"
            className={`wird-undo${compact ? ' compact' : ''}${label.disabled ? ' is-empty' : ''}${className ? ` ${className}` : ''}`}
            onClick={onUndo}
            disabled={label.disabled}
            aria-label={label.aria}
            aria-disabled={label.disabled || undefined}
            data-undoable={label.count}
            title={label.disabled
                ? 'لا يوجد ورد مكتمل للتراجع عنه بعد'
                : 'رجّع آخر ورد مكتمل لغير مكتمل — اضغط مرة لكل ورد عايز ترجع فيه'}
        >
            <span className="wird-undo-icon" aria-hidden="true"><RotateCcw size={compact ? 15 : 17} /></span>
            <span className="wird-undo-text">
                <span className="wird-undo-title">{label.title}</span>
                <span className="wird-undo-detail" aria-live="polite">{label.detail}</span>
            </span>
            {label.count > 0 ? (
                <span className="wird-undo-badge" aria-hidden="true">{fmt(label.count)}</span>
            ) : null}
        </button>
    );
}
