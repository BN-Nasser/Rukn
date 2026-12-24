/* Wallpaper picker model (brief §3.7), desktop-first.
 * Each design is a DISTINCT scene/composition drawn in code
 * (components/WallpaperScenes.jsx) — skyline, mihrab interior,
 * geometric medallion, dunes, manuscript, coast, courtyard,
 * mountains, star dome — never one pattern recolored.
 * No heavyweight image assets, offline-first; the same layered
 * SVG renders full-screen and as the light picker preview.
 * Keys of the original six designs are kept so stored settings
 * and sync payloads stay valid; their art is fully redrawn.
 * The original six lattice designs also return as classic-*
 * choices (original CSS gradients + lattice in theme.css), so
 * nothing the user had is lost: 7 calm + 9 scenes + 6 classics + none.
 * First choice (home critique): 'calm-time' — a quiet dark-green
 * gradient with an 8-point-star lattice at 3-5% opacity that follows
 * the day phase (fajr/duha/maghrib/night); mosque art lives only in
 * the home hero card, never behind every card.
 * Calm designs come first: muted, low-contrast, detail kept to the
 * edges/bottom so icons and UI above them stay clear.
 * Pure resolver — unit-testable in plain Node. */

export const DEFAULT_WALLPAPER = 'calm-time';

export const WALLPAPERS = [
    { key: 'calm-time', label: 'هادئة حسب الوقت', group: 'calm' },
    { key: 'calm-emerald-mist', label: 'ضباب زمردي هادئ', group: 'calm' },
    { key: 'calm-midnight-arc', label: 'قوس ليلي هادئ', group: 'calm' },
    { key: 'calm-sand-horizon', label: 'أفق رملي هادئ', group: 'calm' },
    { key: 'calm-stone-arches', label: 'أقواس حجرية هادئة', group: 'calm' },
    { key: 'calm-slate-dome', label: 'قبة رمادية هادئة', group: 'calm' },
    { key: 'calm-olive-garden', label: 'حديقة زيتونية هادئة', group: 'calm' },
    { key: 'midnight-geometric', label: 'أفق المساجد ليلاً', group: 'scene' },
    { key: 'emerald-mihrab', label: 'محراب وفوانيس', group: 'scene' },
    { key: 'golden-arch', label: 'زخرفة هندسية ذهبية', group: 'scene' },
    { key: 'desert-dawn', label: 'كثبان الفجر', group: 'scene' },
    { key: 'ivory-manuscript', label: 'مخطوطة مزخرفة', group: 'scene' },
    { key: 'royal-indigo', label: 'ساحل تحت القمر', group: 'scene' },
    { key: 'garden-courtyard', label: 'فناء الحديقة', group: 'scene' },
    { key: 'mountain-dawn', label: 'جبال ومئذنة', group: 'scene' },
    { key: 'starry-dome', label: 'قبة النجوم', group: 'scene' },
    { key: 'classic-midnight-geometric', label: 'ليل هندسي كلاسيك', group: 'classic' },
    { key: 'classic-emerald-mihrab', label: 'محراب زمردي كلاسيك', group: 'classic' },
    { key: 'classic-golden-arch', label: 'قوس ذهبي كلاسيك', group: 'classic' },
    { key: 'classic-desert-dawn', label: 'فجر صحراوي كلاسيك', group: 'classic' },
    { key: 'classic-ivory-manuscript', label: 'مخطوطة عاجية كلاسيك', group: 'classic' },
    { key: 'classic-royal-indigo', label: 'نيلي ملكي كلاسيك', group: 'classic' },
    { key: 'none', label: 'بلا خلفية', group: 'none' },
];

const KEYS = WALLPAPERS.map((w) => w.key);

/* Resolve a stored setting value to what the shell should render.
 * Unknown/empty -> the default («هادئة حسب الوقت»); 'none' -> no layer. */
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
