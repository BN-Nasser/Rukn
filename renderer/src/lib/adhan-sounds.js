/* Per-prayer adhan sounds (Stage 5 §5.10): a sound per prayer
 * (athan_fajr, athan_dhuhr, …) with a distinct Fajr if wanted, plus
 * the existing custom import. Resolution order is always:
 * per-prayer -> default (settings.athan) -> bundled fallback.
 * In-app playback uses the chosen sound; the system notification
 * keeps the system tone — the UI says so plainly. Pure logic; the
 * electron athan service mirrors this (parity-tested). */

export const ADHAN_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const ADHAN_NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
export const BUNDLED_FALLBACK = 'عبدالمجيد_السريحي.mp3';

export const adhanKeyFor = (prayer) => `athan_${prayer}`;

/* available: array of file names (bundled + custom) or null when the
 * list is unknown (then the stored name is trusted as-is).
 * Returns { file, source: 'per-prayer'|'default'|'bundled'|null }. */
export function resolveAdhanFile(settings, prayer, available) {
    const known = Array.isArray(available) && available.length
        ? new Set(available.map((f) => String(f && f.file ? f.file : f)))
        : null;
    const usable = (v) => {
        const file = String(v || '').split(/[\\/]/).pop();
        if (!file) return null;
        return !known || known.has(file) ? file : null;
    };
    const per = usable(settings && settings[adhanKeyFor(prayer)]);
    if (per) return { file: per, source: 'per-prayer' };
    const def = usable(settings && settings.athan);
    if (def) return { file: def, source: 'default' };
    if (known && known.has(BUNDLED_FALLBACK)) return { file: BUNDLED_FALLBACK, source: 'bundled' };
    if (known && known.size) return { file: [...known][0], source: 'bundled' };
    return { file: BUNDLED_FALLBACK, source: 'bundled' };
}
