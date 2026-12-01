/* Rukn 1.1.17 — widgets (الويدجت) + ayah/dhikr of the day + iqama.
 *
 * MOHAMED 2026-12-01: MANY widgets, not one — prayer, dhikr, Quran /
 * ayah of the day, khatmah progress, Hijri date, qibla — on BOTH the
 * mobile home screen (Android AppWidget) and the desktop home screen
 * (small frameless always-on-top Electron windows). 18 premium
 * templates to choose from, each fully customizable: shape (حبر / ورق /
 * شفاف / زجاج سائل / يتبع الجهاز), colour follows the app (toggle),
 * background opacity slider, what it shows (incl. iqama time), size.
 *
 * Pure functions only — no imports, testable in node. The renderer
 * (WidgetView.jsx) and the native Android widget both read this catalog.
 * No religious text is written here: ayah/dhikr text always comes from
 * the repo's own verbatim data files (resources/data/quran.json,
 * resources/data/azkar.json) at runtime; when the data is missing the
 * pickers return null and the UI shows a «افتح التطبيق» state instead
 * of inventing text. */

import { normalizeWidgetShape, resolveWidgetShape } from './app-themes.js';

/* ---------- widget types ---------- */
export const WIDGET_TYPES = [
    { key: 'prayer', label: 'الصلاة', desc: 'الصلاة القادمة والعدّ التنازلي والإقامة' },
    { key: 'dhikr', label: 'الأذكار', desc: 'ذكر اليوم والتسبيح وأذكار الصباح' },
    { key: 'quran', label: 'القرآن', desc: 'آية اليوم ومتابعة التلاوة' },
    { key: 'khatmah', label: 'الختمة', desc: 'تقدّم الختمة والورد اليومي' },
    { key: 'date', label: 'التاريخ والقبلة', desc: 'التاريخ الهجري واتجاه القبلة' },
];
export const WIDGET_TYPE_KEYS = WIDGET_TYPES.map((t) => t.key);

/* ---------- 18 templates ----------
 * id: '<type>-<slug>' — stable; the desktop widget window route and the
 * Android widget both address templates by id. */
export const WIDGET_TEMPLATES = [
    // Prayer (6)
    { id: 'prayer-hero', type: 'prayer', label: 'الصلاة القادمة — كبيرة', desc: 'اسم الصلاة + عدّ تنازلي حي + وقت الإقامة', size: 'm' },
    { id: 'prayer-arc', type: 'prayer', label: 'قوس اليوم', desc: 'قوس يوضح مواضع الصلوات في اليوم والصلاة الحالية', size: 'm' },
    { id: 'prayer-list', type: 'prayer', label: 'قائمة المواقيت', desc: 'كل صلوات اليوم مع وقت كل إقامة', size: 'l' },
    { id: 'prayer-minimal', type: 'prayer', label: 'مصغّرة', desc: 'الصلاة القادمة والعدّ التنازلي فقط', size: 's' },
    { id: 'prayer-glass', type: 'prayer', label: 'زجاج سائل', desc: 'بطاقة زجاجية فاخرة بالعدّ التنازلي والإقامة', size: 'm' },
    { id: 'prayer-ring', type: 'prayer', label: 'حلقة العدّ التنازلي', desc: 'حلقة ذهبية تُظهر الوقت المتبقي حتى الأذان', size: 'm' },
    // Dhikr (3)
    { id: 'dhikr-day', type: 'dhikr', label: 'ذكر اليوم', desc: 'ذكر مختار كل يوم مع عدّاد تسبيح', size: 'm' },
    { id: 'dhikr-morning', type: 'dhikr', label: 'أذكار الصباح', desc: 'تقدّم أذكار الصباح اليوم مع تذكير', size: 'm' },
    { id: 'dhikr-tasbih', type: 'dhikr', label: 'مسبحة', desc: 'عدّاد تسبيح 33 / 99 بلمسة واحدة', size: 's' },
    // Quran (4)
    { id: 'ayah-day', type: 'quran', label: 'آية اليوم', desc: 'آية جديدة كل يوم مع اسم السورة ورقمها', size: 'm' },
    { id: 'ayah-continue', type: 'quran', label: 'متابعة التلاوة', desc: 'آخر صفحة وصلت إليها والجزء — اضغط لتكمل', size: 'm' },
    { id: 'quran-progress', type: 'quran', label: 'تقدّم القراءة', desc: 'شريط تقدّم الأجزاء الثلاثين', size: 's' },
    { id: 'ayah-card', type: 'quran', label: 'بطاقة الآية', desc: 'آية اليوم بخط كبير على بطاقة ذهبية', size: 'l' },
    // Khatmah (3)
    { id: 'khatmah-ring', type: 'khatmah', label: 'حلقة الختمة', desc: 'نسبة إنجاز الختمة والأيام المتبقية', size: 'm' },
    { id: 'khatmah-wird', type: 'khatmah', label: 'ورد اليوم', desc: 'ورد اليوم (صفحات) وزر «أنجزت الورد»', size: 'm' },
    { id: 'khatmah-streak', type: 'khatmah', label: 'سلسلة الأيام', desc: 'عدد أيام القراءة المتتالية', size: 's' },
    // Date & qibla (2)
    { id: 'hijri-date', type: 'date', label: 'التاريخ الهجري', desc: 'التاريخ الهجري والميلادي + الصلاة القادمة', size: 'm' },
    { id: 'qibla-mini', type: 'date', label: 'القبلة', desc: 'اتجاه القبلة بالدرجات + الصلاة القادمة', size: 's' },
];
export const WIDGET_TEMPLATE_IDS = WIDGET_TEMPLATES.map((t) => t.id);

export function getWidgetTemplate(id) {
    return WIDGET_TEMPLATES.find((t) => t.id === String(id || '')) || null;
}

export function templatesOfType(type) {
    return WIDGET_TEMPLATES.filter((t) => t.type === type);
}

/* ---------- per-widget customization ----------
 * Stored as settings.widgets = { [templateId]: config }.
 *   shape: 'ink' | 'paper' | 'transparent' | 'glass' | 'device'
 *   followAppColors: true → accent/background follow the app theme;
 *     false → the widget keeps its own fixed gold look.
 *   opacity: 0..100 — background opacity %.
 *   showIqama: show the iqama time with each prayer.
 *   size: 's' | 'm' | 'l'.
 *   showAyah: (ayah templates) show the ayah text, not just its ref.
 * Desktop: settings.desktop_widgets = [{ templateId }] lists the
 * widget windows the user opened (restored on demand, never forced). */
export const WIDGET_SIZES = ['s', 'm', 'l'];
export const DEFAULT_WIDGET_CONFIG = Object.freeze({
    shape: 'device',
    followAppColors: true,
    opacity: 100,
    showIqama: true,
    size: 'm',
    showAyah: true,
});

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
    return `rukn-widget wshape-${shape}${cfg.followAppColors ? ' wfollow' : ''} wsize-${cfg.size}`;
}

/** Inline background opacity (0.1..1) for a widget surface. */
export function widgetOpacity(config) {
    return normalizeWidgetConfig(config).opacity / 100;
}

/* ---------- iqama (الإقامة) ----------
 * Rukn stores no iqama times yet, so iqama = adhan time + a per-prayer
 * offset in minutes (user-editable, settings.iqama_minutes). Defaults
 * are the common mosque practice: Fajr 20, Dhuhr 15, Asr 15,
 * Maghrib 10, Isha 15. Sunrise has no iqama. */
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

/* ---------- ayah of the day (آية اليوم) ----------
 * Deterministic: day number since the epoch, modulo the total ayah
 * count — every ayah of the mushaf gets its day, no repeats until the
 * cycle ends, and every device shows the same ayah on the same day.
 * Input surahs: the repo's quran.json list — each item has Name,
 * Number and Surah (full surah text, ayahs separated by «(n)» markers
 * after ayah 1, e.g. «... (2) ... (3) ...»). */
export function parseSurahAyahs(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    /* Split on «(n)» markers; the text before the first marker is ayah 1. */
    const parts = raw.split(/\s*\(\d+\)\s*/);
    return parts.map((p) => p.trim()).filter(Boolean);
}

export function countAyahs(surahs) {
    if (!Array.isArray(surahs)) return 0;
    let total = 0;
    for (const s of surahs) total += parseSurahAyahs(s && s.Surah).length;
    return total;
}

/**
 * Ayah of the day. Returns { surahNumber, surahName, ayahNumber, text,
 * ref } or null when the data is missing/empty. Never invents text.
 */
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

/* ---------- dhikr of the day (ذكر اليوم) ----------
 * Deterministic daily pick from a flat list of dhikr strings (taken
 * verbatim from azkar.json at runtime). */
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
