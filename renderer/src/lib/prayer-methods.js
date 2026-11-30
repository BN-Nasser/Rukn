/* Rukn 1.1.16 — prayer calculation methods with Arabic labels.
 * The app is Arabic-only: the dropdown shows the Arabic name of each
 * method while the internal key (UmmAlQura, MuslimWorldLeague, ...)
 * stays unchanged in settings and in the prayer service. Used by the
 * Prayer page and the Settings page so both lists can never drift. */

export const PRAYER_METHODS = [
    { key: 'UmmAlQura', label: 'أم القرى' },
    { key: 'MuslimWorldLeague', label: 'رابطة العالم الإسلامي' },
    { key: 'Egyptian', label: 'الهيئة المصرية' },
    { key: 'Karachi', label: 'جامعة كراتشي' },
    { key: 'Dubai', label: 'دبي' },
    { key: 'Qatar', label: 'قطر' },
    { key: 'Kuwait', label: 'الكويت' },
    { key: 'Singapore', label: 'سنغافورة' },
    { key: 'Turkey', label: 'تركيا' },
    { key: 'Tehran', label: 'طهران' },
    { key: 'France', label: 'فرنسا' },
];

export const PRAYER_METHOD_KEYS = PRAYER_METHODS.map((m) => m.key);

/* Arabic label for a method key; unknown keys fall back to the key
 * itself so an old setting never renders blank. */
export function methodLabel(key) {
    const found = PRAYER_METHODS.find((m) => m.key === String(key || ''));
    return found ? found.label : String(key || '');
}

export function isPrayerMethodKey(key) {
    return PRAYER_METHOD_KEYS.includes(String(key || ''));
}
