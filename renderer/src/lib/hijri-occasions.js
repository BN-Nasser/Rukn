/* Hijri occasion alerts (Stage 5 §5.9): thirteen occasions, an alert
 * on the day and optionally the evening before, each independently
 * switchable, all OFF by default. Pure calendar logic on moment-hijri
 * (the same Umm al-Qura calendar the app header shows); scheduling
 * lives in the desktop notification service / mobile notifier, which
 * receive the computed dates from here (mirrored in stage5-core). */

import moment from 'moment-hijri';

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

export const occasionById = (id) => OCCASIONS.find((o) => o.id === id) || null;

export function hijriParts(date = new Date()) {
    const m = moment(date);
    return { year: m.iYear(), month: m.iMonth() + 1, day: m.iDate() };
}

/* Gregorian date (local midnight) of a Hijri date, or null. */
export function gregorianOfHijri(year, month, day) {
    const m = moment().iYear(year).iMonth(month - 1).iDate(day);
    if (!m.isValid() || m.iYear() !== year || m.iMonth() + 1 !== month || m.iDate() !== day) return null;
    return new Date(m.year(), m.month(), m.date());
}

export function occasionDatesForYear(hijriYear) {
    return OCCASIONS.map((o) => ({ ...o, hijriYear, date: gregorianOfHijri(hijriYear, o.month, o.day) }))
        .filter((o) => o.date)
        .sort((a, b) => a.date - b.date);
}

/* Settings shape: occasions: { [id]: { day: bool, eve: bool } }.
 * Missing = off (the default for every occasion). */
export function occasionPrefs(settings, id) {
    const raw = settings && settings.occasions && settings.occasions[id];
    return { day: Boolean(raw && raw.day), eve: Boolean(raw && raw.eve) };
}

export function setOccasionPref(settings, id, patch) {
    const out = { ...((settings && settings.occasions) || {}) };
    out[id] = { ...occasionPrefs(settings, id), ...patch };
    return out;
}

/* Upcoming occasions from `now` (this Hijri year + next), each with
 * daysUntil (0 = today). */
export function upcomingOccasions(now = new Date(), count = 13) {
    const { year } = hijriParts(now);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const all = [...occasionDatesForYear(year), ...occasionDatesForYear(year + 1)];
    return all
        .map((o) => ({ ...o, daysUntil: Math.round((o.date - today) / 86_400_000) }))
        .filter((o) => o.daysUntil >= 0)
        .slice(0, count);
}

/* Alert instants to schedule: day alert at 08:00 local on the day,
 * evening-before at 19:00 local the day before. Only enabled prefs,
 * only future instants, within `horizonDays`. */
export function occasionAlerts(settings, now = new Date(), horizonDays = 400) {
    const out = [];
    for (const o of upcomingOccasions(now, 26)) {
        if (o.daysUntil > horizonDays) continue;
        const prefs = occasionPrefs(settings, o.id);
        if (prefs.day) {
            const at = new Date(o.date.getFullYear(), o.date.getMonth(), o.date.getDate(), 8, 0, 0, 0);
            if (at > now) out.push({ id: o.id, name: o.name, kind: 'day', at: at.getTime(), date: o.date });
        }
        if (prefs.eve) {
            const eve = new Date(o.date.getFullYear(), o.date.getMonth(), o.date.getDate() - 1, 19, 0, 0, 0);
            if (eve > now) out.push({ id: o.id, name: o.name, kind: 'eve', at: eve.getTime(), date: o.date });
        }
    }
    return out.sort((a, b) => a.at - b.at);
}
