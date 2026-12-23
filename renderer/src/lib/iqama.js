/* Mosque iqama times (Stage 5 §5.7): per prayer, either minutes after
 * the adhan or an absolute wall-clock time, stored locally in settings
 * as `iqama: { fajr: {mode:'minutes',value:20} | {mode:'time',value:'05:30'} | null, ... }`.
 * The legacy single `iqama_minutes` (Stage 4) still works as a fallback
 * for every prayer. Every consumer (prayer rows, hero, widget payload)
 * resolves through here so the shape is ONE integer of minutes — or an
 * honest dash when unset, never an invented number. Pure logic. */

export const IQAMA_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const IQAMA_NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };

export function normalizeIqamaEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.mode === 'minutes') {
        const v = Number(raw.value);
        return Number.isFinite(v) && v >= 0 && v <= 180 ? { mode: 'minutes', value: Math.round(v) } : null;
    }
    if (raw.mode === 'time') {
        const m = String(raw.value || '').match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        const h = Number(m[1]); const min = Number(m[2]);
        if (h > 23 || min > 59) return null;
        return { mode: 'time', value: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` };
    }
    return null;
}

export function normalizeIqama(raw) {
    const out = {};
    for (const k of IQAMA_KEYS) out[k] = normalizeIqamaEntry(raw && raw[k]);
    return out;
}

/* Minutes between adhan instant and iqama for one prayer.
 * - minutes mode: the value itself.
 * - time mode: absolute wall clock on the adhan's local day; if that
 *   clock time is before the adhan it is treated as next-day only when
 *   within 3h after the adhan (e.g. isha 23:50 -> iqama 00:10), else
 *   null (a clearly wrong entry yields a dash, not a wrong number).
 * - no per-prayer entry: legacy iqama_minutes fallback.
 * Returns an integer or null. */
export function iqamaMinutesFor(settings, key, adhanMs) {
    const entry = normalizeIqamaEntry(settings && settings.iqama && settings.iqama[key]);
    if (entry && entry.mode === 'minutes') return entry.value;
    if (entry && entry.mode === 'time') {
        if (!Number.isFinite(adhanMs)) return null;
        const [h, min] = entry.value.split(':').map(Number);
        const d = new Date(adhanMs);
        let at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min, 0, 0).getTime();
        if (at < adhanMs) at += 86_400_000;
        const diff = Math.round((at - adhanMs) / 60_000);
        return diff >= 0 && diff <= 180 ? diff : null;
    }
    const legacy = settings ? settings.iqama_minutes : null;
    if (legacy == null || legacy === '') return null;
    const n = Number(legacy);
    return Number.isFinite(n) && n >= 0 && n <= 180 ? Math.round(n) : null;
}

/* Absolute iqama instant (ms) or null. */
export function iqamaAt(settings, key, adhanMs) {
    const mins = iqamaMinutesFor(settings, key, adhanMs);
    if (mins == null || !Number.isFinite(adhanMs)) return null;
    return adhanMs + mins * 60_000;
}

/* Widget payload shape: one integer, or the honest dash. */
export function iqamaPayloadValue(settings, key, adhanMs) {
    const mins = iqamaMinutesFor(settings, key, adhanMs);
    return mins == null ? '—' : mins;
}

const arNum = (n) => Number(n).toLocaleString('ar-EG');
const fmtClock = (ms) => new Date(ms).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });

/* Human label for rows/hero: «الإقامة ٥:٥٠ ص (بعد ٢٠ دقيقة)» or dash. */
export function iqamaLabel(settings, key, adhanMs) {
    const at = iqamaAt(settings, key, adhanMs);
    if (at == null) return 'الإقامة: —';
    const mins = iqamaMinutesFor(settings, key, adhanMs);
    return `الإقامة ${fmtClock(at)} · بعد ${arNum(mins)} دقيقة`;
}
