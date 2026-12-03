/* Hijri occasion alerts (تنبيهات المناسبات الهجرية) — Rukn 1.1.24.
 * Reminders for the fixed Islamic occasions (Ramadan start, both Eids,
 * Arafah, Ashura, the white days of every month, and the rest of the
 * occasions the Hijri calendar page already shows). Pure functions, no
 * imports beyond the sibling Hijri converter, testable in plain node.
 *
 * The feature is opt-in: `hijri_occasion_alerts` (boolean, default off).
 * `hijri_occasion_list` holds the enabled occasion keys; when the setting
 * is absent every occasion is enabled, so turning the master switch on
 * subscribes to everything and the user can uncheck single occasions.
 * `hijri_occasion_time` is the morning reminder time (default 08:00);
 * an optional `hijri_occasion_eve` adds an evening-before reminder at
 * `hijri_occasion_eve_time` (default 20:00) so the user hears about an
 * occasion before its day starts. Both events defer out of quiet hours. */

import { hijriParts } from './hijri-calendar.js';

export const OCCASION_ALERT_DEFAULT_TIME = '08:00';
export const OCCASION_ALERT_DEFAULT_EVE_TIME = '20:00';

/* The alertable occasions. `key` is stored in settings, so keys never
 * change. White days are day-range occasions (13-15 of every month). */
export const OCCASION_ALERT_ITEMS = Object.freeze([
    { key: 'ramadan', month: 9, day: 1, name: 'أول رمضان', body: 'غدًا أول أيام شهر الصيام — تقبّل الله طاعتكم', eveBody: 'رمضان يبدأ غدًا بإذن الله — جدّد النية' },
    { key: 'qadr', month: 9, day: 27, name: 'ليلة القدر (تحرٍّ)', body: 'تُتحرّى ليلة القدر الليلة — أحيِها بالقيام والدعاء', eveBody: 'الليلة ليلة 27 من رمضان — أرجى ما تُتحرّى فيه ليلة القدر' },
    { key: 'eid-fitr', month: 10, day: 1, name: 'عيد الفطر المبارك', body: 'عيد فطر مبارك — تقبّل الله منا ومنكم', eveBody: 'غدًا عيد الفطر بإذن الله — لا تنسَ زكاة الفطر والتكبير' },
    { key: 'shawwal-six', month: 10, day: 2, name: 'الست من شوال', body: 'بدأت أيام صيام الست من شوال — من صام رمضان ثم أتبعه ستاً من شوال فكأنما صام الدهر كله', eveBody: '' },
    { key: 'arafah', month: 12, day: 9, name: 'يوم عرفة', body: 'صيام يوم عرفة يكفّر السنة الماضية والقادمة — أفضل الدعاء دعاء يوم عرفة', eveBody: 'غدًا يوم عرفة — استعد للصيام والدعاء' },
    { key: 'eid-adha', month: 12, day: 10, name: 'عيد الأضحى المبارك', body: 'عيد أضحى مبارك — تقبّل الله منا ومنكم', eveBody: 'غدًا عيد الأضحى بإذن الله — أحيِ سُنّة الأضحية والتكبير' },
    { key: 'tashreeq', month: 12, day: 11, name: 'أيام التشريق', body: 'أيام التشريق الثلاثة — أيام أكل وشرب وذكر لله', eveBody: '' },
    { key: 'hijri-new-year', month: 1, day: 1, name: 'رأس السنة الهجرية', body: 'عام هجري جديد — تقبّل الله منا ومنكم', eveBody: 'غدًا أول أيام العام الهجري الجديد' },
    { key: 'ashura', month: 1, day: 10, name: 'يوم عاشوراء', body: 'صيام عاشوراء يكفّر سنة ماضية — يُستحب صيام التاسع معه', eveBody: 'غدًا يوم عاشوراء — استعد للصيام' },
    { key: 'mawlid', month: 3, day: 12, name: 'المولد النبوي الشريف', body: 'ذكرى مولد النبي ﷺ — أكثر من الصلاة عليه', eveBody: '' },
    { key: 'isra', month: 7, day: 27, name: 'الإسراء والمعراج', body: 'ذكرى الإسراء والمعراج — أُسري بالنبي ﷺ إلى المسجد الأقصى', eveBody: '' },
    { key: 'mid-shaban', month: 8, day: 15, name: 'ليلة النصف من شعبان', body: 'ليلة مباركة يُستحب فيها القيام والدعاء', eveBody: 'الليلة ليلة النصف من شعبان — أحيِها بالقيام والدعاء' },
    { key: 'white-days', month: 0, day: 13, name: 'الأيام البيض', body: 'اليوم من الأيام البيض (13-14-15) — يُستحب صيامها', eveBody: 'غدًا أول الأيام البيض — يُستحب صيامها', dayRange: [13, 15] },
]);

export const OCCASION_ALERT_KEYS = Object.freeze(OCCASION_ALERT_ITEMS.map((o) => o.key));

/** Enabled occasion keys; absent setting means all of them. */
export function normalizeOccasionList(value) {
    if (value === undefined || value === null) return [...OCCASION_ALERT_KEYS];
    if (!Array.isArray(value)) return [...OCCASION_ALERT_KEYS];
    const out = [];
    for (const v of value) {
        const k = String(v || '');
        if (OCCASION_ALERT_KEYS.includes(k) && !out.includes(k)) out.push(k);
    }
    return out;
}

/** 'HH:MM' validation shared with popup.js semantics (kept local to stay pure). */
export function isValidOccasionTime(v) {
    return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

/**
 * Which enabled occasions fall on `date` (Gregorian Date or ms)?
 * Returns the OCCASION_ALERT_ITEMS entries whose month/day matches the
 * date's Hijri parts. White days match days 13-15 of every month.
 */
export function occasionsOnDate(date, enabledKeys = OCCASION_ALERT_KEYS) {
    const h = hijriParts(date);
    if (!h) return [];
    const keys = Array.isArray(enabledKeys) ? enabledKeys : [...OCCASION_ALERT_KEYS];
    return OCCASION_ALERT_ITEMS.filter((o) => {
        if (!keys.includes(o.key)) return false;
        if (o.key === 'white-days') return h.day >= o.dayRange[0] && h.day <= o.dayRange[1];
        return o.month === h.month && o.day === h.day;
    });
}

/**
 * Reminder instants for the enabled occasions around `now`: day-of
 * reminders at `time` for each of the next `spanDays` days, plus
 * evening-before reminders at `eveTime` (the eve of each occasion day)
 * when `withEve` is on. `atLocal(date, hhmm)` builds a local-time Date —
 * injectable so tests stay timezone-stable; defaults to the device's
 * local clock.
 */
export function occasionReminderTimes({
    now = new Date(),
    enabledKeys = OCCASION_ALERT_KEYS,
    time = OCCASION_ALERT_DEFAULT_TIME,
    withEve = false,
    eveTime = OCCASION_ALERT_DEFAULT_EVE_TIME,
    spanDays = 2,
    atLocal = null,
} = {}) {
    const at = typeof atLocal === 'function'
        ? atLocal
        : (date, hhmm) => {
            const [hh, mm] = String(hhmm).split(':').map(Number);
            const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm, 0, 0);
            return d;
        };
    const out = [];
    const base = now instanceof Date ? now : new Date(now);
    const mainTime = isValidOccasionTime(time) ? time : OCCASION_ALERT_DEFAULT_TIME;
    const evTime = isValidOccasionTime(eveTime) ? eveTime : OCCASION_ALERT_DEFAULT_EVE_TIME;
    for (let i = 0; i < spanDays; i += 1) {
        const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, 12, 0, 0);
        const occs = occasionsOnDate(day, enabledKeys);
        for (const o of occs) {
            out.push({ occasion: o, date: day, atMs: at(day, mainTime).getTime(), eve: false });
            if (withEve && o.eveBody) {
                const eve = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, 12, 0, 0);
                out.push({ occasion: o, date: day, atMs: at(eve, evTime).getTime(), eve: true });
            }
        }
    }
    return out.sort((a, b) => a.atMs - b.atMs);
}
