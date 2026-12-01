/* Full Hijri calendar (التقويم الهجري الكامل) — Rukn 1.1.17.
 * Pure functions, no imports, testable in node.
 *
 * Hijri conversion uses Intl with the islamic-umalqura calendar — the
 * same Umm al-Qura basis the app's calendar service already shows
 * (electron/services/calendar.service.mjs, moment-hijri). All dates are
 * handled as UTC-midnight instants so the conversion is independent of
 * the device timezone. When Intl has no islamic calendar (very old
 * runtimes) the converters return null and the UI shows a fallback.
 *
 * Occasions are fixed Hijri dates (the standard dates every Islamic
 * calendar shows); Laylat al-Qadr is marked as "تحرٍّ" on the 27th of
 * Ramadan because its exact night is not fixed.
 * Disliked prayer times (أوقات الكراهة) are computed from the day's
 * prayer instants: after Fajr until the sun has risen (~15 min after
 * sunrise), the few minutes of zenith before Dhuhr, and after Asr
 * until Maghrib. */

export const HIJRI_MONTHS = [
    'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
    'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة',
];

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/* Fixed-date Islamic occasions: { month (1-12), day, name, note }. */
export const ISLAMIC_OCCASIONS = [
    { month: 1, day: 1, name: 'رأس السنة الهجرية', note: 'أول يوم من العام الهجري الجديد' },
    { month: 1, day: 10, name: 'يوم عاشوراء', note: 'يوم نجاة موسى عليه السلام — يُستحب صيامه' },
    { month: 3, day: 12, name: 'المولد النبوي الشريف', note: 'ذكرى مولد النبي ﷺ' },
    { month: 7, day: 27, name: 'الإسراء والمعراج', note: 'ليلة أُسري بالنبي ﷺ إلى المسجد الأقصى' },
    { month: 8, day: 15, name: 'ليلة النصف من شعبان', note: 'ليلة مباركة يُستحب فيها القيام والدعاء' },
    { month: 9, day: 1, name: 'أول رمضان', note: 'أول أيام شهر الصيام' },
    { month: 9, day: 27, name: 'ليلة القدر (تحرٍّ)', note: 'تُتحرّى في العشر الأواخر، وأرجاها ليلة 27' },
    { month: 10, day: 1, name: 'عيد الفطر المبارك', note: 'أول شوال — عيد الفطر' },
    { month: 12, day: 8, name: 'يوم التروية', note: 'أول أيام الحج' },
    { month: 12, day: 9, name: 'يوم عرفة', note: 'أفضل أيام السنة — يُستحب صيامه لغير الحاج' },
    { month: 12, day: 10, name: 'عيد الأضحى المبارك', note: 'يوم النحر' },
];

const DAY_MS = 86400000;

let hijriFmt;
function getFormatter() {
    if (hijriFmt !== undefined) return hijriFmt;
    try {
        hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
            year: 'numeric', month: 'numeric', day: 'numeric',
        });
    } catch (_) {
        hijriFmt = null;
    }
    return hijriFmt;
}

function utcMidnight(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return null;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Hijri parts of a date: { year, month (1-12), day } or null when the
 * islamic calendar is unavailable.
 */
export function hijriParts(date) {
    const fmt = getFormatter();
    const mid = utcMidnight(date);
    if (!fmt || !mid) return null;
    try {
        const parts = fmt.formatToParts(mid);
        const get = (t) => {
            const p = parts.find((x) => x.type === t);
            return p ? Number(p.value) : NaN;
        };
        const year = get('year');
        const month = get('month');
        const day = get('day');
        if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
        return { year, month, day };
    } catch (_) {
        return null;
    }
}

/** Gregorian 'YYYY-MM-DD' (UTC) for a Hijri date, via binary search. */
export function gregorianFromHijri(year, month, day) {
    const y = Number(year);
    const m = Number(month);
    const d = Number(day);
    if (![y, m, d].every(Number.isFinite) || m < 1 || m > 12 || d < 1 || d > 30) return null;
    const target = (h) => (h && h.year === y && h.month === m && h.day === d ? 0
        : !h ? -1
        : (h.year > y || (h.year === y && (h.month > m || (h.month === m && h.day > d)))) ? 1 : -1);
    let lo = Date.UTC(2000, 0, 1);
    let hi = Date.UTC(2100, 11, 31);
    /* The Hijri date is monotonic in the Gregorian date, so binary search works. */
    while (lo <= hi) {
        const mid = lo + Math.floor((hi - lo) / 2 / DAY_MS) * DAY_MS;
        const cmp = target(hijriParts(new Date(mid)));
        if (cmp === 0) return new Date(mid);
        if (cmp < 0) lo = mid + DAY_MS;
        else hi = mid - DAY_MS;
    }
    return null;
}

/** Number of days in a Hijri month (29 or 30). */
export function hijriMonthLength(year, month) {
    const first = gregorianFromHijri(year, month, 1);
    if (!first) return 30;
    for (let d = 30; d >= 29; d--) {
        const probe = new Date(first.getTime() + (d - 1) * DAY_MS);
        const h = hijriParts(probe);
        if (h && h.month === month && h.day === d) return d;
    }
    return 29;
}

/**
 * Month grid for a Hijri month: { year, month, daysInMonth, weeks }.
 * Weeks start on Sunday (Egyptian week). Each cell is either null
 * (padding) or { hijriDay, gregorian: Date, isToday, occasion }.
 */
export function hijriMonthGrid(year, month, todayDate = new Date()) {
    const daysInMonth = hijriMonthLength(year, month);
    const first = gregorianFromHijri(year, month, 1);
    const todayH = hijriParts(todayDate);
    const weeks = [];
    let week = [];
    const startDow = first ? first.getUTCDay() : 0;
    for (let i = 0; i < startDow; i++) week.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
        const g = first ? new Date(first.getTime() + (d - 1) * DAY_MS) : null;
        const isToday = Boolean(todayH && todayH.year === year && todayH.month === month && todayH.day === d);
        week.push({ hijriDay: d, gregorian: g, isToday, occasion: occasionOn(month, d) });
        if (week.length === 7) { weeks.push(week); week = []; }
    }
    if (week.length) {
        while (week.length < 7) week.push(null);
        weeks.push(week);
    }
    return { year, month, daysInMonth, weeks };
}

/** Occasion on a Hijri month/day, or null. */
export function occasionOn(month, day) {
    return ISLAMIC_OCCASIONS.find((o) => o.month === month && o.day === day) || null;
}

/** All occasions in a Hijri month, with their Gregorian dates. */
export function occasionsInMonth(year, month) {
    return ISLAMIC_OCCASIONS
        .filter((o) => o.month === month)
        .map((o) => ({ ...o, gregorian: gregorianFromHijri(year, month, o.day) }));
}

/** Previous / next Hijri month. */
export function shiftHijriMonth(year, month, delta) {
    let y = Number(year);
    let m = Number(month) + Number(delta || 0);
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return { year: y, month: m };
}

/** Arabic label for a Hijri month (1-12). */
export function hijriMonthName(month) {
    return HIJRI_MONTHS[(Number(month) - 1 + 12) % 12] || '';
}

/** Format a Gregorian date as «الجمعة 1 ديسمبر 2026» (Arabic). */
export function formatGregorianAr(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    try {
        return new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (_) {
        return '';
    }
}

/* ---------- disliked prayer times (أوقات الكراهة) ----------
 * From today's prayer instants (ms): fajr, sunrise, dhuhr, asr, maghrib.
 * Windows: (1) after Fajr until the sun rises (~15 min after sunrise),
 * (2) the zenith minutes just before Dhuhr, (3) after Asr until Maghrib.
 * Returns [{ key, name, fromMs, toMs, note }] — empty when instants are missing. */
export function dislikedTimes(instants) {
    if (!instants || typeof instants !== 'object') return [];
    const n = (k) => {
        const v = Number(instants[k]);
        return Number.isFinite(v) ? v : null;
    };
    const fajr = n('fajr');
    const sunrise = n('sunrise');
    const dhuhr = n('dhuhr');
    const asr = n('asr');
    const maghrib = n('maghrib');
    const out = [];
    if (fajr != null && sunrise != null) {
        out.push({
            key: 'after-fajr',
            name: 'بعد الفجر حتى الشروق',
            fromMs: fajr,
            toMs: sunrise + 15 * 60000,
            note: 'من بعد صلاة الفجر حتى ترتفع الشمس قيد رمح (نحو 15 دقيقة بعد الشروق)',
        });
    }
    if (dhuhr != null) {
        out.push({
            key: 'zawal',
            name: 'وقت الزوال',
            fromMs: dhuhr - 10 * 60000,
            toMs: dhuhr,
            note: 'الدقائق التي تستوي فيها الشمس في كبد السماء قبل أذان الظهر بقليل',
        });
    }
    if (asr != null && maghrib != null) {
        out.push({
            key: 'after-asr',
            name: 'بعد العصر حتى المغرب',
            fromMs: asr,
            toMs: maghrib,
            note: 'من بعد صلاة العصر حتى تغرب الشمس',
        });
    }
    return out;
}
