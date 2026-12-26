/* Android home-screen widget data — pure formatting shared by the mobile
 * bridge (which pushes this data to the native widget providers) and the
 * unit tests. The native side only renders strings; all decisions about
 * what a widget shows live here so they are testable without a device. */

export const PRAYER_NAMES = {
    fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر',
    asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء',
};
export const PRAYER_ORDER = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

const pad2 = (n) => String(n).padStart(2, '0');

export function formatClock(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    let h = d.getHours();
    const suffix = h >= 12 ? 'م' : 'ص';
    h = h % 12 || 12;
    return `${h}:${pad2(d.getMinutes())} ${suffix}`;
}

export function formatCountdown(ms) {
    const totalMin = Math.max(0, Math.round((Number(ms) || 0) / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h <= 0) return m <= 1 ? 'الآن' : `بعد ${m} دقيقة`;
    if (m === 0) return h === 1 ? 'بعد ساعة' : `بعد ${h} ساعات`;
    return `بعد ${h}:${pad2(m)}`;
}

/* Next prayer from today's instants; after Isha it wraps to tomorrow's
 * Fajr when provided, otherwise reports Isha as passed. */
export function nextPrayer(instants, now = Date.now(), tomorrowFajr = null) {
    if (!instants) return null;
    for (const key of PRAYER_ORDER) {
        const at = instants[key];
        if (Number.isFinite(at) && at > now) {
            return { key, name: PRAYER_NAMES[key], at, time: formatClock(at), countdown: formatCountdown(at - now) };
        }
    }
    if (Number.isFinite(tomorrowFajr) && tomorrowFajr > now) {
        return { key: 'fajr', name: PRAYER_NAMES.fajr, at: tomorrowFajr, time: formatClock(tomorrowFajr), countdown: formatCountdown(tomorrowFajr - now) };
    }
    return null;
}

/* Morning adhkar before noon, evening adhkar after — matches the app's
 * reminder split closely enough for a glanceable widget. */
export function adhkarPeriod(now = Date.now()) {
    const h = new Date(now).getHours();
    return h < 12
        ? { key: 'morning', title: 'أذكار الصباح', route: '/adhkar?cat=morning' }
        : { key: 'evening', title: 'أذكار المساء', route: '/adhkar?cat=evening' };
}

/* Khatma widget summary from the stored plan (rukn-khatmah-v1 shape). */
export function khatmaSummary(plan) {
    if (!plan || typeof plan !== 'object') {
        return { hasPlan: false, title: 'الختمة', line: 'ابدأ ختمة جديدة', percent: 0, route: '/khatmah' };
    }
    const total = 604;
    const current = Math.min(total, Math.max(1, Number(plan.currentPage) || 1));
    const read = Math.max(0, current - 1);
    const percent = Math.round((read / total) * 100);
    const daily = Number(plan.dailyPages) || 0;
    return {
        hasPlan: true,
        title: 'ورد اليوم',
        line: daily > 0 ? `صفحة ${current} · ${daily} صفحات اليوم` : `صفحة ${current} من ${total}`,
        percent,
        route: '/wird',
    };
}

/* The exact payload pushed to the native widget providers. All values are
 * strings so SharedPreferences storage stays trivial. */
export function buildWidgetData({ instants = null, tomorrowFajr = null, plan = null, now = Date.now() } = {}) {
    const next = nextPrayer(instants, now, tomorrowFajr);
    const adhkar = adhkarPeriod(now);
    const khatma = khatmaSummary(plan);
    return {
        prayer_title: next ? `الصلاة التالية · ${next.name}` : 'مواقيت الصلاة',
        prayer_time: next ? next.time : 'افتح رُكن لتحديد موقعك',
        prayer_countdown: next ? next.countdown : '',
        adhkar_title: adhkar.title,
        adhkar_line: adhkar.key === 'morning' ? 'ابدأ يومك بذكر الله' : 'اختم يومك بذكر الله',
        khatma_title: khatma.title,
        khatma_line: khatma.line,
        khatma_percent: String(khatma.percent),
        updated_at: String(now),
    };
}
