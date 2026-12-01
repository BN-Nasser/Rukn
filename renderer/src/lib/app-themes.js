/* Rukn 1.1.17 — app theme MODES (الأنماط الثلاثة).
 *
 * Three app-wide modes the user picks from (reference: the other «رُكن»
 * app's day / night / liquid-glass screens, MOHAMED 2026-12-01):
 *   'day'   — نهاري: light, airy, paper background.
 *   'night' — ليلي: dark gold (the classic Rukn look).
 *   'glass' — زجاج سائل: dark, translucent frosted panels.
 * These are MODES, not colours: they sit on top of the existing eight
 * colour themes (settings.theme_name — gold-dark, light, emerald, ...),
 * which keep working unchanged. The mode is stored as
 * settings.app_theme_mode and applied as `data-app-mode` on <html>;
 * the widget shapes follow the chosen mode (see widgets.js).
 * Pure functions only — no imports, testable in node. */

export const APP_THEME_MODES = [
    { key: 'day', label: 'نهاري', desc: 'فاتح ومريح للقراءة نهاراً' },
    { key: 'night', label: 'ليلي', desc: 'داكن ذهبي — المظهر الكلاسيكي لرُكن' },
    { key: 'glass', label: 'زجاج سائل', desc: 'ألواح زجاجية شفافة فاخرة' },
];
export const APP_THEME_MODE_KEYS = APP_THEME_MODES.map((m) => m.key);
export const DEFAULT_APP_THEME_MODE = 'night';

/** Normalize a stored mode; anything unknown falls back to 'night'. */
export function normalizeAppThemeMode(value) {
    const v = String(value || '').trim().toLowerCase();
    return APP_THEME_MODE_KEYS.includes(v) ? v : DEFAULT_APP_THEME_MODE;
}

/** Label for a mode key (Arabic). */
export function appThemeModeLabel(key) {
    return (APP_THEME_MODES.find((m) => m.key === normalizeAppThemeMode(key)) || APP_THEME_MODES[1]).label;
}

/** Apply the mode to the document root (no-op outside a browser). */
export function applyAppThemeMode(mode) {
    try {
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.dataset.appMode = normalizeAppThemeMode(mode);
        }
    } catch (_) { /* ignore */ }
    return normalizeAppThemeMode(mode);
}

/* ---------- widget shapes (أشكال الويدجت) ----------
 * From the reference widget-settings picture (MOHAMED 2026-12-01):
 * حبر (ink — solid dark card)، ورق (paper — solid light card)،
 * شفاف (transparent — no background)، زجاج سائل (liquid glass —
 * frosted translucent)، يتبع الجهاز (follow device — the widget
 * follows the app theme mode: day→paper, night→ink, glass→glass). */
export const WIDGET_SHAPES = [
    { key: 'ink', label: 'حبر', desc: 'بطاقة داكنة صلبة' },
    { key: 'paper', label: 'ورق', desc: 'بطاقة فاتحة صلبة' },
    { key: 'transparent', label: 'شفاف', desc: 'بلا خلفية — يظهر خلفية الشاشة' },
    { key: 'glass', label: 'زجاج سائل', desc: 'زجاج مصقول شفاف' },
    { key: 'device', label: 'يتبع الجهاز', desc: 'يتبع نمط التطبيق المختار' },
];
export const WIDGET_SHAPE_KEYS = WIDGET_SHAPES.map((s) => s.key);
export const DEFAULT_WIDGET_SHAPE = 'device';

export function normalizeWidgetShape(value) {
    const v = String(value || '').trim().toLowerCase();
    return WIDGET_SHAPE_KEYS.includes(v) ? v : DEFAULT_WIDGET_SHAPE;
}

/**
 * Resolve the effective shape: 'device' follows the app theme mode
 * (day → paper, night → ink, glass → glass); any other shape is itself.
 */
export function resolveWidgetShape(shape, appMode) {
    const s = normalizeWidgetShape(shape);
    if (s !== 'device') return s;
    const mode = normalizeAppThemeMode(appMode);
    if (mode === 'day') return 'paper';
    if (mode === 'glass') return 'glass';
    return 'ink';
}
