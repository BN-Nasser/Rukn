/* Wallpaper picker model (brief §3.7), desktop-first.
 * The asset kits were not attached, so every wallpaper is drawn in code
 * (CSS gradients + an inline SVG geometric lattice, see theme.css
 * .app-bg[data-wallpaper=…]) — no heavyweight image assets, offline-first.
 * The picture layer is drawn `contain` with a blurred copy filling the
 * leftover area (the ::before layer); readers opt out via body class.
 * Pure resolver — unit-testable in plain Node. */

export const DEFAULT_WALLPAPER = 'midnight-geometric';

export const WALLPAPERS = [
    { key: 'midnight-geometric', label: 'ليل هندسي' },
    { key: 'emerald-mihrab', label: 'محراب زمردي' },
    { key: 'golden-arch', label: 'قوس ذهبي' },
    { key: 'desert-dawn', label: 'فجر صحراوي' },
    { key: 'ivory-manuscript', label: 'مخطوطة عاجية' },
    { key: 'royal-indigo', label: 'نيلي ملكي' },
    { key: 'none', label: 'بلا خلفية' },
];

const KEYS = WALLPAPERS.map((w) => w.key);

/* Resolve a stored setting value to what the shell should render.
 * Unknown/empty -> the kit default («ليل هندسي»); 'none' -> no layer. */
export function resolveWallpaper(value) {
    if (value === 'none') return null;
    if (typeof value === 'string' && KEYS.includes(value)) return value;
    return DEFAULT_WALLPAPER;
}

export function normalizeWallpaper(value) {
    if (value === 'none') return 'none';
    if (typeof value === 'string' && KEYS.includes(value)) return value;
    return DEFAULT_WALLPAPER;
}
