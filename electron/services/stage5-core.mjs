/* Stage 5 pure core for the main process: tahajjud maths, Hijri
 * occasions, per-prayer adhan resolution, iqama minutes. Mirrors
 * renderer/src/lib/{tahajjud,hijri-occasions,adhan-sounds,iqama}.js
 * (the packaged app only ships electron/**, so the main process
 * cannot import renderer libs) — parity is enforced by tests. */

import moment from 'moment-hijri';

export function lastThirdStart(maghribMs, fajrMs) {
    const m = Number(maghribMs); const f = Number(fajrMs);
    if (!Number.isFinite(m) || !Number.isFinite(f) || f <= m) return null;
    return Math.round(m + (2 / 3) * (f - m));
}

export const OCCASIONS = [
    { id: 'new-year', name: 'رأس السنة الهجرية', month: 1, day: 1 },
    { id: 'ashura', name: 'يوم عاشوراء', month: 1, day: 10 },
    { id: 'mawlid', name: 'المولد النبوي', month: 3, day: 12 },
    { id: 'isra', name: 'الإسراء والمعراج', month: 7, day: 27 },
    { id: 'mid-shaban', name: 'ليلة النصف من شعبان', month: 8, day: 15 },
    { id: 'ramadan', name: 'أول رمضان', month: 9, day: 1 },
    { id: 'badr', name: 'غزوة بدر الكبرى', month: 9, day: 17 },
    { id: 'laylat-al-qadr', name: 'تحرّي ليلة القدر (٢٧ رمضان)', month: 9, day: 27 },
    { id: 'eid-fitr', name: 'عيد الفطر', month: 10, day: 1 },
    { id: 'dhul-hijjah', name: 'بداية عشر ذي الحجة', month: 12, day: 1 },
    { id: 'arafah', name: 'يوم عرفة', month: 12, day: 9 },
    { id: 'eid-adha', name: 'عيد الأضحى', month: 12, day: 10 },
    { id: 'tashreeq', name: 'أيام التشريق', month: 12, day: 11 },
];

export function gregorianOfHijri(year, month, day) {
    const m = moment().iYear(year).iMonth(month - 1).iDate(day);
    if (!m.isValid() || m.iYear() !== year || m.iMonth() + 1 !== month || m.iDate() !== day) return null;
    return new Date(m.year(), m.month(), m.date());
}

export function occasionAlerts(settings, now = new Date(), horizonDays = 400) {
    const year = moment(now).iYear();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const out = [];
    for (const hy of [year, year + 1]) {
        for (const o of OCCASIONS) {
            const date = gregorianOfHijri(hy, o.month, o.day);
            if (!date) continue;
            const daysUntil = Math.round((date - today) / 86_400_000);
            if (daysUntil < 0 || daysUntil > horizonDays) continue;
            const raw = settings && settings.occasions && settings.occasions[o.id];
            if (raw && raw.day) {
                const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8, 0, 0, 0);
                if (at > now) out.push({ id: o.id, name: o.name, kind: 'day', at: at.getTime() });
            }
            if (raw && raw.eve) {
                const eve = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 19, 0, 0, 0);
                if (eve > now) out.push({ id: o.id, name: o.name, kind: 'eve', at: eve.getTime() });
            }
        }
    }
    return out.sort((a, b) => a.at - b.at);
}

export const BUNDLED_FALLBACK = 'عبدالمجيد_السريحي.mp3';

export function resolveAdhanFile(settings, prayer, available) {
    const known = Array.isArray(available) && available.length
        ? new Set(available.map((f) => String(f && f.file ? f.file : f)))
        : null;
    const usable = (v) => {
        const file = String(v || '').split(/[\\/]/).pop();
        if (!file) return null;
        return !known || known.has(file) ? file : null;
    };
    const per = usable(settings && settings[`athan_${prayer}`]);
    if (per) return { file: per, source: 'per-prayer' };
    const def = usable(settings && settings.athan);
    if (def) return { file: def, source: 'default' };
    if (known && known.has(BUNDLED_FALLBACK)) return { file: BUNDLED_FALLBACK, source: 'bundled' };
    if (known && known.size) return { file: [...known][0], source: 'bundled' };
    return { file: BUNDLED_FALLBACK, source: 'bundled' };
}

export function iqamaMinutesFor(settings, key, adhanMs) {
    const entry = settings && settings.iqama && settings.iqama[key];
    if (entry && entry.mode === 'minutes') {
        const v = Number(entry.value);
        return Number.isFinite(v) && v >= 0 && v <= 180 ? Math.round(v) : null;
    }
    if (entry && entry.mode === 'time') {
        const m = String(entry.value || '').match(/^(\d{1,2}):(\d{2})$/);
        if (!m || !Number.isFinite(adhanMs)) return null;
        const d = new Date(adhanMs);
        let at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(m[1]) % 24, Number(m[2]), 0, 0).getTime();
        if (at < adhanMs) at += 86_400_000;
        const diff = Math.round((at - adhanMs) / 60_000);
        return diff >= 0 && diff <= 180 ? diff : null;
    }
    const legacy = settings ? settings.iqama_minutes : null;
    if (legacy == null || legacy === '') return null;
    const n = Number(legacy);
    return Number.isFinite(n) && n >= 0 && n <= 180 ? Math.round(n) : null;
}
