/* Home hero background model.
 * The hero card (greeting + next prayer) has its OWN background choice,
 * independent of the app wallpaper (lib/wallpapers.js — all of those
 * stay untouched). Each option is a distinct composition drawn in code
 * (components/HeroScenes.jsx): mihrab + lantern, geometric medallion,
 * dunes + crescent, manuscript frame, arcade of arches, olive garden,
 * and a plain calm frame — never one pattern recolored.
 * Every design is theme-aware: deep muted tones in dark themes, warm
 * cream (mushaf paper) with emerald/gold ink in light/sand themes,
 * always calm and low-contrast behind the text.
 * Pure resolver — unit-testable in plain Node. */

export const DEFAULT_HOME_HERO = 'mihrab-lantern';

export const HOME_HEROES = [
    { key: 'mihrab-lantern', label: 'محراب وفانوس', hint: 'قوس وفانوس معلّق وأفق مساجد' },
    { key: 'medallion', label: 'نجمة هندسية', hint: 'ميدالية ثمانية وحلقات متحدة' },
    { key: 'dunes-crescent', label: 'كثبان وهلال', hint: 'طبقات رمل وهلال هادئ' },
    { key: 'manuscript', label: 'مخطوطة مزخرفة', hint: 'إطار مخطوطة وأركان مزخرفة' },
    { key: 'arcade', label: 'رواق الأقواس', hint: 'صف أقواس كرواق مسجد' },
    { key: 'olive-garden', label: 'حديقة الزيتون', hint: 'أغصان زيتون ونافورة' },
    { key: 'plain-calm', label: 'هادئة بسيطة', hint: 'إطار ذهبي رفيع بلا مشهد' },
];

const KEYS = HOME_HEROES.map((h) => h.key);

/* Unknown/empty stored value -> the default design. */
export function normalizeHomeHero(value) {
    if (typeof value === 'string' && KEYS.includes(value)) return value;
    return DEFAULT_HOME_HERO;
}
