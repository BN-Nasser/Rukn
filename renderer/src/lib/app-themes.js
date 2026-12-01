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

/* ---------- colour themes (سمة التطبيق) ----------
 * Rukn 1.1.18: 16 premium themes (the original 8 + 8 new ones).
 * Researched from popular Quran apps (eQuran: Emerald / Sapphire /
 * Purple / Sepia / Black-AMOLED / Ruby, each light+dark; Al-Qur'an
 * al-Kareem: OLED Black / Dark Luxury / Mocha Night / Vintage Sepia /
 * Golden Glint / Classic Light; Muslim Pro / iQuran: night mode,
 * sepia, gold accents) — then improved: higher text contrast than
 * the originals, a distinct gold kept in every dark theme, and a
 * live preview swatch per theme. Each value must have a matching
 * `:root[data-theme="…"]` block in styles/theme.css and be listed in
 * App.jsx (applyTheme) — the test themes-animations-1-1-18 checks
 * all three stay in sync. */
export const APP_COLOR_THEMES = [
    { value: 'gold-dark', label: 'ذهبي داكن', swatch: 'linear-gradient(135deg, #0a0908 55%, #d9b45b 55%)' },
    { value: 'dark', label: 'داكن', swatch: 'linear-gradient(135deg, #0c1117 55%, #2dd4bf 55%)' },
    { value: 'light', label: 'فاتح', swatch: 'linear-gradient(135deg, #f6f4ee 55%, #0f766e 55%)' },
    { value: 'emerald', label: 'زمردي', swatch: 'linear-gradient(135deg, #07130e 55%, #34d399 55%)' },
    { value: 'midnight', label: 'ليلي', swatch: 'linear-gradient(135deg, #070d1a 55%, #60a5fa 55%)' },
    { value: 'teal', label: 'فيروزي عميق', swatch: 'linear-gradient(135deg, #06201f 55%, #2dd4bf 55%)' },
    { value: 'rose', label: 'وردي دافئ', swatch: 'linear-gradient(135deg, #1c0a12 55%, #fb7185 55%)' },
    { value: 'sand', label: 'رملي ناعم', swatch: 'linear-gradient(135deg, #f3ead9 55%, #a8842c 55%)' },
    { value: 'royal-gold', label: 'ذهبي ملكي', swatch: 'linear-gradient(135deg, #080604 55%, #eec25e 55%)' },
    { value: 'oled', label: 'أسود خالص', swatch: 'linear-gradient(135deg, #000000 55%, #e3b94e 55%)' },
    { value: 'emerald-night', label: 'زمردي ليلي', swatch: 'linear-gradient(135deg, #04100b 55%, #10b981 55%)' },
    { value: 'sapphire', label: 'ياقوتي', swatch: 'linear-gradient(135deg, #060d24 55%, #7aa2ff 55%)' },
    { value: 'ivory', label: 'عاجي', swatch: 'linear-gradient(135deg, #faf7ef 55%, #8a6d1f 55%)' },
    { value: 'rose-gold', label: 'ذهبي وردي', swatch: 'linear-gradient(135deg, #170b10 55%, #e8a798 55%)' },
    { value: 'mocha', label: 'موكا ليلي', swatch: 'linear-gradient(135deg, #17100b 55%, #d9a05b 55%)' },
    { value: 'sepia', label: 'سيبيا ورقي', swatch: 'linear-gradient(135deg, #efe3c8 55%, #8a6d1f 55%)' },
];
export const APP_COLOR_THEME_KEYS = APP_COLOR_THEMES.map((t) => t.value);
export const DEFAULT_COLOR_THEME = 'gold-dark';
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
