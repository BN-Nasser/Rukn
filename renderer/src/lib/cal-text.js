/* Calendar text coercion — Rukn 1.1.24.
 * bridge.calendar() comes from two implementations (Electron service,
 * Android bridge) whose field shapes have drifted once already: the
 * Android bridge returned {day, month, year, formatted} objects for
 * hijri/gregorian in 1.1.20-1.1.23 while the renderer printed them
 * directly, and React error #31 unmounted the whole app (black screen).
 * Render calendar fields only through calText so a shape mismatch shows
 * a fallback string instead of crashing the tree. */

export function calText(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return String(v);
    if (typeof v === 'object' && typeof v.formatted === 'string') return v.formatted;
    return '';
}
