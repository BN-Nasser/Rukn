/* Rukn 1.1.18 — view animations (حركات التنقل).
 *
 * The user picks one animation style in Settings → المظهر → «حركة
 * التنقل». Stored as settings.animation_style and applied as
 * `data-animation` on <html> (see theme.css for the keyframes).
 * 'none' is a real choice: it disables view animations and the
 * theme colour cross-fade entirely. Pure functions only — no imports,
 * testable in node. */

export const ANIMATIONS = [
    { key: 'fade', label: 'تلاشي ناعم', desc: 'ظهور هادئ بالتلاشي — الافتراضي' },
    { key: 'slide', label: 'انزلاق', desc: 'الصفحة تنزلق من الجنب' },
    { key: 'zoom', label: 'تكبير خفيف', desc: 'الصفحة تكبر بلطف عند الفتح' },
    { key: 'page-turn', label: 'قلب صفحة', desc: 'إحساس قلب صفحة المصحف' },
    { key: 'shimmer', label: 'لمعة ذهبية', desc: 'تلاشي + لمعة ذهبية نابضة على الأزرار' },
    { key: 'none', label: 'بدون حركة', desc: 'بلا أي حركة — أسرع أداء' },
];
export const ANIMATION_KEYS = ANIMATIONS.map((a) => a.key);
export const DEFAULT_ANIMATION = 'fade';

/** Normalize a stored animation; anything unknown falls back to 'fade'. */
export function normalizeAnimation(value) {
    const v = String(value || '').trim().toLowerCase();
    return ANIMATION_KEYS.includes(v) ? v : DEFAULT_ANIMATION;
}

/** Label for an animation key (Arabic). */
export function animationLabel(key) {
    return (ANIMATIONS.find((a) => a.key === normalizeAnimation(key)) || ANIMATIONS[0]).label;
}

/** Apply the animation to the document root (no-op outside a browser). */
export function applyAnimation(value) {
    try {
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.dataset.animation = normalizeAnimation(value);
        }
    } catch (_) { /* ignore */ }
    return normalizeAnimation(value);
}
