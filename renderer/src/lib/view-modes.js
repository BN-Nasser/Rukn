/* Generic section view modes — Rukn 1.1.18.
 *
 * Every main section offers more than one way to browse it and the
 * user picks the one that suits him; the choice is saved per section
 * in settings.view_modes (an object: { books: 'grid', fatwas: 'list',
 * ... }) so each section remembers its own mode. Desktop only.
 *
 * The three generic modes fit every card-list section (library,
 * adhkar categories, courses, seer, fatwas, khutbahs, questions):
 *  - grid: شبكة بطاقات (the classic 2-column card grid)
 *  - list: قائمة (one full-width row per item)
 *  - compact: مدمج (dense 3-column grid, small cards)
 * Sections whose layout cannot take all three modes declare a subset
 * in SECTION_VIEW_MODES. */

export const GENERIC_VIEW_MODES = [
    { id: 'grid', name: 'شبكة', desc: 'بطاقات في شبكة' },
    { id: 'list', name: 'قائمة', desc: 'صف كامل لكل عنصر' },
    { id: 'compact', name: 'مدمج', desc: 'شبكة كثيفة ببطاقات صغيرة' },
];

export const GENERIC_VIEW_MODE_IDS = GENERIC_VIEW_MODES.map((m) => m.id);

/* Which generic modes each section offers (default: all three). */
export const SECTION_VIEW_MODES = {
    books: ['grid', 'list', 'compact'],
    adhkar: ['grid', 'list', 'compact'],
    courses: ['grid', 'list', 'compact'],
    seer: ['grid', 'list', 'compact'],
    fatwas: ['grid', 'list', 'compact'],
    khutbahs: ['grid', 'list', 'compact'],
    questions: ['grid', 'list', 'compact'],
};

export const SECTION_VIEW_LABELS = {
    books: 'طريقة عرض المكتبة',
    adhkar: 'طريقة عرض الأذكار',
    courses: 'طريقة عرض الدورات',
    seer: 'طريقة عرض السير',
    fatwas: 'طريقة عرض الفتاوى',
    khutbahs: 'طريقة عرض الخطب',
    questions: 'طريقة عرض الأسئلة',
};

export function viewModeOptions(section) {
    const ids = SECTION_VIEW_MODES[section] || GENERIC_VIEW_MODE_IDS;
    return GENERIC_VIEW_MODES.filter((m) => ids.includes(m.id));
}

export function normalizeViewMode(section, value) {
    const ids = (SECTION_VIEW_MODES[section] || GENERIC_VIEW_MODE_IDS);
    return ids.includes(value) ? value : 'grid';
}

/* Read one section's saved mode from the settings object. */
export function getViewMode(settings, section, fallback = 'grid') {
    const saved = settings && settings.view_modes ? settings.view_modes[section] : undefined;
    const ids = (SECTION_VIEW_MODES[section] || GENERIC_VIEW_MODE_IDS);
    return ids.includes(saved) ? saved : (ids.includes(fallback) ? fallback : 'grid');
}

/* The CSS class a list container takes for a mode ('' for the default
 * grid — the container keeps its own grid class). */
export function viewModeClass(mode) {
    if (mode === 'list') return 'vm-list';
    if (mode === 'compact') return 'vm-compact';
    return '';
}
