/* Rukn 1.1.17 — widgets (الويدجت) + ayah/dhikr of the day + iqama.
 *
 * DESIGN SOURCE: ~/workspace/rukn/feature-requests/WIDGET-DESIGNS-2026-12-01.md
 * (research on real apps: Muslim Widget Studio, Pillars, Athan, Islam
 * Pro, Quran Widgets, Widgetsmith/KWGT, GNOME/KDE/macOS desktop widgets).
 * 20 templates in Rukn's own gold identity — prayer ×6, Quran/dhikr ×6,
 * khatmah/recitation ×3, calendar/occasions ×3, night/personal ×2 —
 * on BOTH the mobile home screen (Android AppWidget) and the desktop
 * home screen (small frameless always-on-top Electron windows).
 *
 * Ideas no competitor offers (from the brief): khatmah progress ring,
 * «continue recitation from here», adhkar progress bar on the widget.
 * Also from the brief: Living Sky (background follows prayer times),
 * Smart Rotation (one widget changes content through the day by rules),
 * Islamic patterns + frames drawn in code, spiritual theme names
 * (سكينة، رحمة، نور...), design families (gold / glass / paper / ink /
 * night), Arabic/Western digits, 12/24-hour clock.
 *
 * Pure functions only — no imports except app-themes, testable in node.
 * No religious text is written here: ayah/dhikr/asma/hadith text always
 * comes from the repo's own verbatim data files at runtime; when data
 * is missing the pickers return null and the UI shows an «open the app»
 * state instead of inventing text. */

import { normalizeWidgetShape, resolveWidgetShape } from './app-themes.js';

/* ---------- widget types ---------- */
export const WIDGET_TYPES = [
    { key: 'prayer', label: 'الصلاة', desc: 'الصلاة القادمة والقوس والجدول والمتتبع والقبلة' },
    { key: 'quran', label: 'القرآن والذكر', desc: 'آية اليوم والتسبيح والأسماء الحسنى والحديث والأذكار والحفظ' },
    { key: 'khatmah', label: 'الختمة والتلاوة', desc: 'تقدم الختمة ومتابعة التلاوة وآياتك المحفوظة' },
    { key: 'date', label: 'التقويم والمناسبات', desc: 'التاريخ الهجري وعدّاد رمضان وعدّاد المناسبات' },
    { key: 'night', label: 'الليل والشخصي', desc: 'الثلث الأخير من الليل والويدجت الذكي' },
];
export const WIDGET_TYPE_KEYS = WIDGET_TYPES.map((t) => t.key);

/* ---------- 20 templates (from the design brief, §4) ---------- */
export const WIDGET_TEMPLATES = [
    // Prayer (6)
    { id: 'prayer-next', type: 'prayer', label: 'الصلاة القادمة — عدّاد حي', desc: 'اسم الصلاة + وقتها + عدّ تنازلي حي بالثواني + وقت الإقامة', size: 'm' },
    { id: 'prayer-arc', type: 'prayer', label: 'قوس اليوم', desc: 'قوس الشمس من الفجر إلى العشاء وموضع الشمس الآن والصلاة القادمة', size: 'm' },
    { id: 'prayer-schedule', type: 'prayer', label: 'جدول اليوم', desc: 'مواقيت الخمس + الشروق + الإقامة لكل صلاة + السنن بعد الفرض', size: 'l' },
    { id: 'prayer-now-next', type: 'prayer', label: 'الآن والقادمة', desc: 'الصلاة الحالية وكم بقي من وقتها + الصلاة القادمة ومتى', size: 's' },
    { id: 'prayer-tracker', type: 'prayer', label: 'متتبع الصلوات', desc: 'المس نقطة لتسجيل الصلاة + شبكة الأسبوع + سلسلة الأيام', size: 'm' },
    { id: 'qibla', type: 'prayer', label: 'القبلة', desc: 'بوصلة القبلة + الدرجات + المسافة إلى الكعبة', size: 'm' },
    // Quran & dhikr (6)
    { id: 'ayah-day', type: 'quran', label: 'آية اليوم', desc: 'آية كاملة بالرسم العثماني + السورة ورقم الآية + استماع', size: 'm' },
    { id: 'tasbih', type: 'quran', label: 'التسبيح', desc: 'عدّاد تسبيح يُعدّ باللمس + حلقة الهدف + الذكر الحالي', size: 's' },
    { id: 'asma-day', type: 'quran', label: 'أسماء الله الحسنى', desc: 'اسم واحد من الأسماء الحسنى + معناه، يتغير يوميًا', size: 'm' },
    { id: 'hadith-day', type: 'quran', label: 'حديث اليوم', desc: 'حديث قصير + مصدره (الأربعون النووية)', size: 'm' },
    { id: 'adhkar-progress', type: 'quran', label: 'أذكار الصباح/المساء', desc: 'الذكر الحالي + عدّ التكرار + شريط تقدم المجموعة', size: 'm' },
    { id: 'ayah-memorize', type: 'quran', label: 'آية الحفظ', desc: 'آية مخفية — المسها لتظهر؛ زر «التالي» للآية بعدها', size: 'm' },
    // Khatmah & recitation (3)
    { id: 'khatmah-progress', type: 'khatmah', label: 'متابعة الختمة', desc: 'حلقة تقدم الختمة + ورد اليوم + الأيام المتبقية', size: 'm' },
    { id: 'recitation-continue', type: 'khatmah', label: 'متابعة التلاوة', desc: 'آخر صفحة قُرئت — المسها لتكمل القراءة من نفس المكان', size: 'm' },
    { id: 'my-ayahs', type: 'khatmah', label: 'آياتي المحفوظة', desc: 'آية من محفوظاتك تتغير يوميًا', size: 'm' },
    // Calendar & occasions (3)
    { id: 'hijri-date', type: 'date', label: 'التاريخ الهجري', desc: 'التاريخ الهجري + طور القمر', size: 's' },
    { id: 'ramadan-countdown', type: 'date', label: 'عدّاد رمضان', desc: 'عدّ تنازلي للسحور/الإفطار + يوم الصيام + مدة الصيام', size: 'm' },
    { id: 'occasion-countdown', type: 'date', label: 'عدّاد المناسبات', desc: 'الأيام المتبقية لأقرب مناسبة (رمضان، العيد، عرفة، عاشوراء)', size: 'm' },
    // Night & personal (2)
    { id: 'last-third', type: 'night', label: 'الثلث الأخير من الليل', desc: 'متى يبدأ التهجد + عدّ تنازلي للفجر', size: 's' },
    { id: 'smart-widget', type: 'night', label: 'الويدجت الذكي', desc: 'يغيّر محتواه تلقائيًا خلال اليوم + سماء حية تتبع الصلاة', size: 'm' },
];
export const WIDGET_TEMPLATE_IDS = WIDGET_TEMPLATES.map((t) => t.id);

export function getWidgetTemplate(id) {
    return WIDGET_TEMPLATES.find((t) => t.id === String(id || '')) || null;
}

export function templatesOfType(type) {
    return WIDGET_TEMPLATES.filter((t) => t.type === type);
}

/* ---------- design families & spiritual themes (brief §5, §7) ---------- */
export const WIDGET_FAMILIES = [
    { key: 'gold', label: 'ذهبي', shape: 'ink', followAppColors: false, pattern: 'khatim', frame: 'star' },
    { key: 'glass', label: 'زجاج سائل', shape: 'glass', followAppColors: true, pattern: 'none', frame: 'none' },
    { key: 'paper', label: 'ورق', shape: 'paper', followAppColors: true, pattern: 'zellige', frame: 'manuscript' },
    { key: 'ink', label: 'حبر', shape: 'ink', followAppColors: false, pattern: 'girih', frame: 'mihrab' },
    { key: 'night', label: 'ليلي', shape: 'ink', followAppColors: true, pattern: 'none', frame: 'none' },
];
export const WIDGET_FAMILY_KEYS = WIDGET_FAMILIES.map((f) => f.key);

/* Spiritual theme names (states of the heart) → design presets. */
export const SPIRITUAL_THEMES = [
    { key: 'sakina', label: 'سكينة', family: 'glass', pattern: 'zellige', frame: 'mihrab' },
    { key: 'rahma', label: 'رحمة', family: 'paper', pattern: 'none', frame: 'manuscript' },
    { key: 'nur', label: 'نور', family: 'gold', pattern: 'khatim', frame: 'star' },
    { key: 'sabr', label: 'صبر', family: 'ink', pattern: 'khatim', frame: 'none' },
    { key: 'shukr', label: 'شكر', family: 'paper', pattern: 'khatim', frame: 'manuscript' },
    { key: 'tawakkul', label: 'توكل', family: 'glass', pattern: 'girih', frame: 'none' },
    { key: 'ihsan', label: 'إحسان', family: 'gold', pattern: 'girih', frame: 'mihrab' },
    { key: 'taqwa', label: 'تقوى', family: 'ink', pattern: 'girih', frame: 'mihrab' },
    { key: 'yaqin', label: 'يقين', family: 'glass', pattern: 'khatim', frame: 'star' },
];
export function getSpiritualTheme(key) {
    return SPIRITUAL_THEMES.find((t) => t.key === String(key || '')) || null;
}

/* ---------- patterns & frames (Islamic geometry drawn in code) ---------- */
export const WIDGET_PATTERNS = [
    { key: 'none', label: 'بدون نقش' },
    { key: 'khatim', label: 'نجمة خاتم', desc: 'نجمة ثمانية' },
    { key: 'girih', label: 'جيريه', desc: 'شبكة هندسية' },
    { key: 'zellige', label: 'زليج', desc: 'مربعات مغربية' },
];
export const WIDGET_PATTERN_KEYS = WIDGET_PATTERNS.map((p) => p.key);

export const WIDGET_FRAMES = [
    { key: 'none', label: 'بدون إطار' },
    { key: 'mihrab', label: 'قوس محراب', desc: 'قوس علوي' },
    { key: 'star', label: 'زوايا نجمة', desc: 'نجوم في الزوايا' },
    { key: 'manuscript', label: 'إطار مخطوطة', desc: 'إطار مزدوج ذهبي' },
];
export const WIDGET_FRAME_KEYS = WIDGET_FRAMES.map((f) => f.key);

/* ---------- per-widget customization ----------
 * Stored as settings.widgets = { [templateId]: config }.
 *   shape: 'ink' | 'paper' | 'transparent' | 'glass' | 'device'
 *   followAppColors: true → accent/background follow the app theme.
 *   opacity: 0..100 — background opacity %.
 *   showIqama: show the iqama time with each prayer.
 *   size: 's' | 'm' | 'l'.
 *   showAyah: (ayah templates) show the ayah text, not just its ref.
 *   pattern / frame: Islamic pattern + frame (above).
 *   digits: 'western' (123) | 'eastern' (١٢٣).
 *   hour12: true → 12-hour clock, false → 24-hour.
 *   showSunnah: (schedule) show post-prayer sunnah notes.
 *   showSunnahPrayers: (schedule) include tahajjud/duha rows.
 * Desktop: settings.desktop_widgets = [{ templateId }] lists the
 * widget windows the user opened. */
export const WIDGET_SIZES = ['s', 'm', 'l'];
export const DEFAULT_WIDGET_CONFIG = Object.freeze({
    shape: 'device',
    followAppColors: true,
    opacity: 100,
    showIqama: true,
    size: 'm',
    showAyah: true,
    pattern: 'none',
    frame: 'none',
    digits: 'western',
    hour12: true,
    showSunnah: true,
    showSunnahPrayers: false,
});

function normKey(value, keys, fallback) {
    const v = String(value || '').trim().toLowerCase();
    return keys.includes(v) ? v : fallback;
}

export function normalizeWidgetConfig(value) {
    const src = value && typeof value === 'object' ? value : {};
    const size = WIDGET_SIZES.includes(src.size) ? src.size : DEFAULT_WIDGET_CONFIG.size;
    let opacity = Number(src.opacity);
    if (!Number.isFinite(opacity)) opacity = DEFAULT_WIDGET_CONFIG.opacity;
    opacity = Math.max(10, Math.min(100, Math.round(opacity)));
    return {
        shape: normalizeWidgetShape(src.shape),
        followAppColors: src.followAppColors !== false,
        opacity,
        showIqama: src.showIqama !== false,
        size,
        showAyah: src.showAyah !== false,
        pattern: normKey(src.pattern, WIDGET_PATTERN_KEYS, 'none'),
        frame: normKey(src.frame, WIDGET_FRAME_KEYS, 'none'),
        digits: normKey(src.digits, ['western', 'eastern'], 'western'),
        hour12: src.hour12 !== false,
        showSunnah: src.showSunnah !== false,
        showSunnahPrayers: src.showSunnahPrayers === true,
    };
}

export function normalizeWidgetSettings(value) {
    const src = value && typeof value === 'object' ? value : {};
    const out = {};
    for (const id of WIDGET_TEMPLATE_IDS) {
        if (src[id] && typeof src[id] === 'object') out[id] = normalizeWidgetConfig(src[id]);
    }
    return out;
}

/** CSS class for a widget surface given its config + the app mode. */
export function widgetSurfaceClass(config, appMode) {
    const cfg = normalizeWidgetConfig(config);
    const shape = resolveWidgetShape(cfg.shape, appMode);
    return `rukn-widget wshape-${shape}${cfg.followAppColors ? ' wfollow' : ''} wsize-${cfg.size}`
        + ` wpattern-${cfg.pattern} wframe-${cfg.frame}`;
}

/** Inline background opacity (0.1..1) for a widget surface. */
export function widgetOpacity(config) {
    return normalizeWidgetConfig(config).opacity / 100;
}

/* ---------- digits ---------- */
const EASTERN_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function toEasternDigits(value) {
    return String(value == null ? '' : value).replace(/[0-9]/g, (d) => EASTERN_DIGITS[Number(d)]);
}
export function formatDigits(value, digits) {
    return digits === 'eastern' ? toEasternDigits(value) : String(value == null ? '' : value);
}

/* ---------- iqama (الإقامة) ---------- */
export const DEFAULT_IQAMA_MINUTES = Object.freeze({
    fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15,
});
export const IQAMA_PRAYERS = Object.keys(DEFAULT_IQAMA_MINUTES);

export function normalizeIqamaMinutes(value) {
    const src = value && typeof value === 'object' ? value : {};
    const out = { ...DEFAULT_IQAMA_MINUTES };
    for (const key of IQAMA_PRAYERS) {
        const n = Number(src[key]);
        if (Number.isFinite(n)) out[key] = Math.max(0, Math.min(60, Math.round(n)));
    }
    return out;
}

/** Iqama instant (ms) = adhan instant + offset minutes, or null. */
export function iqamaAtMs(adhanMs, offsetMinutes) {
    if (adhanMs == null) return null;
    const at = Number(adhanMs);
    const off = Number(offsetMinutes);
    if (!Number.isFinite(at) || !Number.isFinite(off)) return null;
    return at + Math.max(0, off) * 60000;
}

/** Format an instant as a short Arabic clock time (e.g. «٧:٠٥ م»). */
export function formatClockAr(ms, { hour12 = true } = {}) {
    if (!Number.isFinite(Number(ms))) return '';
    try {
        return new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', hour12 }).format(new Date(Number(ms)));
    } catch (_) {
        return '';
    }
}

/**
 * Format an instant as a clock time honouring the widget's digit +
 * 12/24-hour choices. digits: 'western' (7:05 PM) | 'eastern' (٧:٠٥ م).
 */
export function formatClock(ms, { hour12 = true, digits = 'western' } = {}) {
    if (ms == null) return '';
    try {
        const s = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12 }).format(new Date(Number(ms)));
        return formatDigits(s, digits);
    } catch (_) {
        return '';
    }
}

/** Qibla bearing (degrees from north) for a lat/lon, or null. */
export function qiblaBearing(lat, lon) {
    if (lat == null || lon == null) return null;
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    const KAABA_LAT = 21.4225;
    const KAABA_LON = 39.8262;
    const toRad = (d) => (d * Math.PI) / 180;
    const toDeg = (r) => (r * 180) / Math.PI;
    const dLon = toRad(KAABA_LON - lo);
    const y = Math.sin(dLon) * Math.cos(toRad(KAABA_LAT));
    const x = Math.cos(toRad(la)) * Math.sin(toRad(KAABA_LAT))
        - Math.sin(toRad(la)) * Math.cos(toRad(KAABA_LAT)) * Math.cos(dLon);
    return Math.round(((toDeg(Math.atan2(y, x)) + 360) % 360) * 10) / 10;
}

/** Great-circle distance in km to the Kaaba, or null. */
export function kaabaDistanceKm(lat, lon) {
    if (lat == null || lon == null) return null;
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(21.4225 - la);
    const dLon = toRad(39.8262 - lo);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(la)) * Math.cos(toRad(21.4225)) * Math.sin(dLon / 2) ** 2;
    return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/* ---------- Living Sky (السماء الحية) ---------- */
export function livingSkySegment(prayer, nowMs = Date.now()) {
    if (prayer && typeof prayer === 'object') {
        const cur = String(prayer.currentPrayer || '').toLowerCase();
        if (['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(cur)) return cur;
        const next = String(prayer.nextPrayer || '').toLowerCase();
        if (next === 'sunrise') return 'fajr';
        if (['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(next)) return next;
    }
    void nowMs;
    return 'dhuhr';
}

/* ---------- Smart Rotation (التبديل الذكي) ---------- */
export const SMART_KINDS = [
    { key: 'adhkar-morning', label: 'أذكار الصباح' },
    { key: 'adhkar-evening', label: 'أذكار المساء' },
    { key: 'ayah-day', label: 'آية اليوم' },
    { key: 'asma-day', label: 'أسماء الله الحسنى' },
    { key: 'kahf', label: 'تذكير بقراءة الكهف' },
    { key: 'ramadan-countdown', label: 'عدّاد رمضان' },
    { key: 'khatmah-progress', label: 'متابعة الختمة' },
];
export const SMART_KIND_KEYS = SMART_KINDS.map((k) => k.key);
export const SMART_SEGMENTS = [
    { key: 'fajr', label: 'الفجر ← الشروق' },
    { key: 'sunrise', label: 'الشروق ← الظهر' },
    { key: 'dhuhr', label: 'الظهر ← العصر' },
    { key: 'asr', label: 'العصر ← المغرب' },
    { key: 'maghrib', label: 'المغرب ← العشاء' },
    { key: 'isha', label: 'العشاء ← الفجر' },
    { key: 'friday', label: 'صباح الجمعة' },
    { key: 'ramadan', label: 'شهر رمضان' },
];
export const DEFAULT_SMART_RULES = Object.freeze({
    fajr: 'adhkar-morning',
    sunrise: 'ayah-day',
    dhuhr: 'ayah-day',
    asr: 'adhkar-evening',
    maghrib: 'asma-day',
    isha: 'asma-day',
    friday: 'kahf',
    ramadan: 'ramadan-countdown',
});

export function normalizeSmartRules(value) {
    const src = value && typeof value === 'object' ? value : {};
    const out = { ...DEFAULT_SMART_RULES };
    for (const seg of SMART_SEGMENTS) {
        if (SMART_KIND_KEYS.includes(src[seg.key])) out[seg.key] = src[seg.key];
    }
    return out;
}

export function resolveSmartWidget({ now = new Date(), prayer = null, hijriMonth = 0, rules = null } = {}) {
    const r = normalizeSmartRules(rules);
    const d = now instanceof Date ? now : new Date(now);
    if (Number(hijriMonth) === 9) return { kind: r.ramadan, segment: 'ramadan' };
    if (d.getDay() === 5 && d.getHours() < 12) return { kind: r.friday, segment: 'friday' };
    const seg = livingSkySegment(prayer, d.getTime());
    const next = prayer && String(prayer.nextPrayer || '').toLowerCase();
    const segment = next === 'sunrise' ? 'sunrise' : seg;
    const kind = r[segment] || r.dhuhr;
    return { kind, segment };
}

/* ---------- Hijri occasions (via Intl Islamic calendar) ---------- */
export const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
export const OCCASIONS = [
    { key: 'ramadan', month: 9, day: 1, label: 'رمضان' },
    { key: 'eid-fitr', month: 10, day: 1, label: 'عيد الفطر' },
    { key: 'arafah', month: 12, day: 9, label: 'يوم عرفة' },
    { key: 'eid-adha', month: 12, day: 10, label: 'عيد الأضحى' },
    { key: 'ashura', month: 1, day: 10, label: 'عاشوراء' },
];

/** Hijri { day, month, year } for a date, or null when Intl lacks it. */
export function getHijriParts(date = new Date()) {
    try {
        const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' });
        const parts = fmt.formatToParts(date instanceof Date ? date : new Date(date));
        let day = 0;
        let month = 0;
        let year = 0;
        for (const p of parts) {
            if (p.type === 'day') day = Number(p.value);
            if (p.type === 'month') month = Number(p.value);
            if (p.type === 'year') year = Number(p.value);
        }
        if (day >= 1 && month >= 1 && month <= 12 && year > 0) return { day, month, year };
        return null;
    } catch (_) {
        return null;
    }
}

/** Days from `from` until the next occurrence of a Hijri month/day. */
export function daysUntilHijri(month, day, from = new Date()) {
    const start = from instanceof Date ? new Date(from) : new Date(from);
    start.setHours(0, 0, 0, 0);
    for (let i = 0; i < 400; i++) {
        const probe = new Date(start.getTime() + i * 86400000);
        const h = getHijriParts(probe);
        if (h && h.month === month && h.day === day) return i;
    }
    return -1;
}

/** The nearest upcoming occasion + days left, or null. */
export function nextOccasion(from = new Date()) {
    let best = null;
    for (const o of OCCASIONS) {
        const days = daysUntilHijri(o.month, o.day, from);
        if (days < 0) continue;
        if (!best || days < best.daysLeft) best = { ...o, daysLeft: days };
    }
    return best;
}

/**
 * Ramadan status for today: { inRamadan, fastingDay (1..30 when in
 * Ramadan), daysUntilRamadan }. Fasting day = Hijri day of Ramadan.
 */
export function ramadanStatus(from = new Date()) {
    const h = getHijriParts(from);
    if (h && h.month === 9) return { inRamadan: true, fastingDay: h.day, daysUntilRamadan: 0 };
    return { inRamadan: false, fastingDay: 0, daysUntilRamadan: daysUntilHijri(9, 1, from) };
}

/** Moon phase label from the Hijri day (approx). */
export function moonPhaseLabel(hijriDay) {
    const d = Number(hijriDay);
    if (!Number.isFinite(d)) return '';
    if (d <= 1 || d >= 29) return 'محاق';
    if (d <= 7) return 'هلال';
    if (d <= 13) return 'تربيع أول';
    if (d <= 16) return 'بدر';
    if (d <= 22) return 'تربيع آخر';
    return 'هلال آخر الشهر';
}

/** Last-third-of-the-night start = maghrib + 2/3 of (fajr − maghrib). */
export function lastThirdStartMs(maghribMs, fajrMs) {
    const m = Number(maghribMs);
    const f = Number(fajrMs);
    if (!Number.isFinite(m) || !Number.isFinite(f) || f <= m) return null;
    return Math.round(m + ((f - m) * 2) / 3);
}

/* ---------- prayer tracker (متتبع الصلوات) ---------- */
export const TRACKED_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export function normalizePrayerTracker(value) {
    const src = value && typeof value === 'object' ? value : {};
    const days = src.days && typeof src.days === 'object' ? src.days : {};
    const out = {};
    for (const [date, list] of Object.entries(days)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) continue;
        out[date] = [...new Set(list.map(String))].filter((k) => TRACKED_PRAYERS.includes(k));
    }
    return { days: out };
}

export function todayStrLocal(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}

/** Toggle one prayer for one day; returns a NEW tracker object. */
export function toggleTrackedPrayer(tracker, dateStr, key) {
    const t = normalizePrayerTracker(tracker);
    if (!TRACKED_PRAYERS.includes(key)) return t;
    const day = [...(t.days[dateStr] || [])];
    const i = day.indexOf(key);
    if (i === -1) day.push(key);
    else day.splice(i, 1);
    const days = { ...t.days };
    if (day.length) days[dateStr] = day;
    else delete days[dateStr];
    return { days };
}

/** Last 7 days (oldest→newest): [{ dateStr, done, total }]. */
export function trackerWeek(tracker, today = new Date()) {
    const t = normalizePrayerTracker(tracker);
    const base = today instanceof Date ? new Date(today) : new Date(today);
    base.setHours(0, 0, 0, 0);
    const out = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date(base.getTime() - i * 86400000);
        const ds = todayStrLocal(d);
        const done = (t.days[ds] || []).length;
        out.push({ dateStr: ds, done, total: TRACKED_PRAYERS.length });
    }
    return out;
}

/** Consecutive days (ending today) with all 5 prayers tracked. */
export function trackerStreak(tracker, today = new Date()) {
    const t = normalizePrayerTracker(tracker);
    const base = today instanceof Date ? new Date(today) : new Date(today);
    base.setHours(0, 0, 0, 0);
    let streak = 0;
    for (let i = 0; i < 365; i++) {
        const d = new Date(base.getTime() - i * 86400000);
        const done = (t.days[todayStrLocal(d)] || []).length;
        if (done >= TRACKED_PRAYERS.length) streak++;
        else break;
    }
    return streak;
}

/* ---------- ayah of the day (آية اليوم) ---------- */
export function parseSurahAyahs(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    const parts = raw.split(/\s*\(\d+\)\s*/);
    return parts.map((p) => p.trim()).filter(Boolean);
}

export function countAyahs(surahs) {
    if (!Array.isArray(surahs)) return 0;
    let total = 0;
    for (const s of surahs) total += parseSurahAyahs(s && s.Surah).length;
    return total;
}

export function ayahOfDay(surahs, date = new Date()) {
    if (!Array.isArray(surahs) || !surahs.length) return null;
    const total = countAyahs(surahs);
    if (total <= 0) return null;
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return null;
    const dayNumber = Math.floor(d.getTime() / 86400000);
    let idx = ((dayNumber % total) + total) % total;
    for (const s of surahs) {
        const ayahs = parseSurahAyahs(s && s.Surah);
        if (idx < ayahs.length) {
            return {
                surahNumber: Number(s.Number) || 0,
                surahName: String(s.Name || ''),
                ayahNumber: idx + 1,
                text: ayahs[idx],
                ref: `سورة ${String(s.Name || '')} — الآية ${idx + 1}`,
            };
        }
        idx -= ayahs.length;
    }
    return null;
}

/** Resolve one ayah by surah+ayah numbers from quran.json. */
export function resolveAyah(surahs, surahNumber, ayahNumber) {
    if (!Array.isArray(surahs)) return null;
    const s = surahs.find((x) => Number(x.Number) === Number(surahNumber));
    if (!s) return null;
    const ayahs = parseSurahAyahs(s.Surah);
    const text = ayahs[Number(ayahNumber) - 1];
    if (!text) return null;
    return {
        surahNumber: Number(s.Number),
        surahName: String(s.Name || ''),
        ayahNumber: Number(ayahNumber),
        text,
        ref: `سورة ${String(s.Name || '')} — الآية ${ayahNumber}`,
    };
}

/** Parse a saved-ayah id («ayah:3:5», «3:5», «ayah-3-5») → {surah, ayah}. */
export function parseSavedAyahId(id) {
    const m = String(id || '').match(/(\d+)[^0-9]+(\d+)/);
    if (!m) return null;
    const surah = Number(m[1]);
    const ayah = Number(m[2]);
    if (surah < 1 || surah > 114 || ayah < 1) return null;
    return { surah, ayah };
}

/**
 * Daily pick from the user's saved ayahs (my-ayahs widget).
 * Sources, in order: settings.my_ayahs [{surah, ayah, text?}] and
 * bookmark ids (bridge.bookmarks.get) resolved against quran.json.
 * Returns an ayah object or null (empty state: «احفظ آيات من المصحف»).
 */
export function myAyahOfDay({ savedAyahs = [], bookmarkIds = [], surahs = [], date = new Date() } = {}) {
    const pool = [];
    const seen = new Set();
    const push = (a) => {
        if (!a || !a.text) return;
        const k = `${a.surahNumber}:${a.ayahNumber}`;
        if (seen.has(k)) return;
        seen.add(k);
        pool.push(a);
    };
    if (Array.isArray(savedAyahs)) {
        for (const it of savedAyahs) {
            if (!it) continue;
            if (it.text) push({ surahNumber: Number(it.surah), surahName: String(it.surahName || ''), ayahNumber: Number(it.ayah), text: String(it.text), ref: `سورة ${it.surahName || ''} — الآية ${it.ayah}` });
            else push(resolveAyah(surahs, it.surah, it.ayah));
        }
    }
    if (Array.isArray(bookmarkIds)) {
        for (const id of bookmarkIds) {
            const p = parseSavedAyahId(id);
            if (p) push(resolveAyah(surahs, p.surah, p.ayah));
        }
    }
    if (!pool.length) return null;
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return pool[0];
    return pool[Math.floor(d.getTime() / 86400000) % pool.length];
}

/* ---------- dhikr of the day (ذكر اليوم) ---------- */
export function dhikrOfDayIndex(count, date = new Date()) {
    const n = Number(count);
    if (!Number.isFinite(n) || n <= 0) return -1;
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return -1;
    const dayNumber = Math.floor(d.getTime() / 86400000);
    return ((dayNumber % n) + n) % n;
}

/** Flatten azkar.json into [{ title, text, category }] (verbatim). */
export function flattenAdhkar(data) {
    const out = [];
    if (!Array.isArray(data)) return out;
    for (const cat of data) {
        const items = Array.isArray(cat && cat.array) ? cat.array : [];
        for (const it of items) {
            const text = String((it && it.adhkar) || '').trim();
            if (!text) continue;
            out.push({ title: String((it && it.title) || ''), text, category: String((cat && cat.category) || '') });
        }
    }
    return out;
}

/** Daily pick from a list (asma 99, hadith 5, ...). */
export function dailyPick(list, date = new Date()) {
    if (!Array.isArray(list) || !list.length) return null;
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return list[0];
    return list[Math.floor(d.getTime() / 86400000) % list.length];
}

/* ---------- khatmah progress for widgets ---------- */
export function khatmahWidgetProgress(plan) {
    if (!plan || typeof plan !== 'object') return null;
    const total = 604;
    const start = Number(plan.startPage) || 1;
    const current = Number(plan.currentPage) || start;
    const span = Math.max(1, total - start + 1);
    const done = Math.max(0, Math.min(span, current - start));
    return {
        percent: Math.round((done / span) * 100),
        currentPage: Math.max(1, Math.min(total, current)),
        pagesLeft: Math.max(0, total - current + 1),
        durationDays: Number(plan.durationDays) || 0,
    };
}
