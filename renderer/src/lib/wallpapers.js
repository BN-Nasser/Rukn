/* Wallpaper picker model (brief §3.7), desktop-first.
 * Each design is a DISTINCT scene/composition drawn in code
 * (components/WallpaperScenes.jsx) — skyline, mihrab interior,
 * geometric medallion, dunes, manuscript, coast, courtyard,
 * mountains, star dome — never one pattern recolored.
 * No heavyweight image assets, offline-first; the same layered
 * SVG renders full-screen and as the light picker preview.
 * Keys of the original six designs are kept so stored settings
 * and sync payloads stay valid; their art is fully redrawn.
 * Pure resolver — unit-testable in plain Node. */

export const DEFAULT_WALLPAPER = 'midnight-geometric';

export const WALLPAPERS = [
    { key: 'midnight-geometric', label: 'أفق المساجد ليلاً' },
    { key: 'emerald-mihrab', label: 'محراب وفوانيس' },
    { key: 'golden-arch', label: 'زخرفة هندسية ذهبية' },
    { key: 'desert-dawn', label: 'كثبان الفجر' },
    { key: 'ivory-manuscript', label: 'مخطوطة مزخرفة' },
    { key: 'royal-indigo', label: 'ساحل تحت القمر' },
    { key: 'garden-courtyard', label: 'فناء الحديقة' },
    { key: 'mountain-dawn', label: 'جبال ومئذنة' },
    { key: 'starry-dome', label: 'قبة النجوم' },
    { key: 'none', label: 'بلا خلفية' },
];

const KEYS = WALLPAPERS.map((w) => w.key);

/* Resolve a stored setting value to what the shell should render.
 * Unknown/empty -> the default («أفق المساجد ليلاً»); 'none' -> no layer. */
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
