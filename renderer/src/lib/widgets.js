/* Stage 4 — home-screen / desktop widget catalog (brief §4.2–4.4).
 * Pure data + pure logic: no imports, testable in node, shared by the
 * studio preview, the desktop widget windows and the mobile studio.
 * Religious text NEVER lives here: ayah/dua entries are references only,
 * resolved at runtime from the bundled datasets (tafseerMouaser). */

export const SIZE_CLASSES = {
    small: { id: 'small', label: 'صغير ٢×١', cols: 2, rows: 1, width: 320, height: 168, minWidth: 260, minHeight: 140 },
    medium: { id: 'medium', label: 'متوسط ٢×٢', cols: 2, rows: 2, width: 320, height: 320, minWidth: 260, minHeight: 260 },
    wide: { id: 'wide', label: 'عريض ٤×٢', cols: 4, rows: 2, width: 560, height: 300, minWidth: 420, minHeight: 240 },
};

/* Twelve design presets from the kit (brief §4.2). Each preset is a full
 * colour system: deep base, raised glass, ink, accent (gold/metal), soft
 * accent wash, and whether the ink is light (for scene contrast). */
export const WIDGET_PRESETS = [
    { id: 'midnight-gold', label: 'ليل ذهبي', base: '#07141f', base2: '#0d2436', glass: 'rgba(13,36,54,.72)', ink: '#f3ead2', ink2: '#b9c4cf', accent: '#e7c46a', accent2: '#f5dd9a', light: true },
    { id: 'emerald-mihrab', label: 'محراب زمردي', base: '#06231b', base2: '#0b3d2e', glass: 'rgba(11,61,46,.72)', ink: '#eef6ec', ink2: '#a9c8b8', accent: '#e7c46a', accent2: '#7fd1ae', light: true },
    { id: 'ivory-manuscript', label: 'مخطوطة عاجية', base: '#f4ecd9', base2: '#e9dcbc', glass: 'rgba(255,252,242,.78)', ink: '#3d2f16', ink2: '#77683f', accent: '#a8842c', accent2: '#7c5f1d', light: false },
    { id: 'royal-indigo', label: 'نيلي ملكي', base: '#141233', base2: '#241d5e', glass: 'rgba(36,29,94,.72)', ink: '#eceaff', ink2: '#b3aede', accent: '#d9b45b', accent2: '#9d8cff', light: true },
    { id: 'turquoise-girih', label: 'فيروزي جيريه', base: '#06333a', base2: '#0a5561', glass: 'rgba(10,85,97,.72)', ink: '#e6f7f5', ink2: '#9fd0cb', accent: '#e8c877', accent2: '#4fd8c8', light: true },
    { id: 'burgundy-copper', label: 'عنابي ونحاس', base: '#2b0f18', base2: '#4a1626', glass: 'rgba(74,22,38,.74)', ink: '#f9ecec', ink2: '#d3a9b2', accent: '#d9905f', accent2: '#f0b27e', light: true },
    { id: 'desert-zellige', label: 'زليج صحراوي', base: '#3a2410', base2: '#5e3c1a', glass: 'rgba(94,60,26,.72)', ink: '#fbf0da', ink2: '#dec49a', accent: '#e7c46a', accent2: '#e08a4c', light: true },
    { id: 'onyx-emerald', label: 'أونيكس زمردي', base: '#0a0f0d', base2: '#14201b', glass: 'rgba(20,32,27,.78)', ink: '#e9f2ec', ink2: '#9db3a8', accent: '#34c98e', accent2: '#e7c46a', light: true },
    { id: 'moon-silver', label: 'فضة القمر', base: '#1b2230', base2: '#2c3850', glass: 'rgba(44,56,80,.74)', ink: '#eef2f8', ink2: '#aebdd2', accent: '#c9d6e8', accent2: '#e7c46a', light: true },
    { id: 'warm-sand', label: 'رمال دافئة', base: '#f0e2c8', base2: '#e2cda3', glass: 'rgba(255,248,232,.8)', ink: '#46351a', ink2: '#857049', accent: '#b07d2b', accent2: '#8a5a1e', light: false },
    { id: 'dawn-rose', label: 'فجر وردي', base: '#33182a', base2: '#57263f', glass: 'rgba(87,38,63,.72)', ink: '#fdf0f3', ink2: '#dfb3c2', accent: '#f2b8c6', accent2: '#e7c46a', light: true },
    { id: 'deep-teal', label: 'تيال عميق', base: '#04262b', base2: '#083f47', glass: 'rgba(8,63,71,.74)', ink: '#e7f6f4', ink2: '#9cc6c2', accent: '#5fd0c0', accent2: '#e7c46a', light: true },
];
export const presetById = (id) => WIDGET_PRESETS.find((p) => p.id === id) || WIDGET_PRESETS[0];

/* Next-prayer design presets (owner references 2026-12-23): two full
 * compositions replacing the old single layout, stored per instance in
 * options.nextDesign. `size` is the recommended size class; both
 * designs degrade gracefully at small/medium/wide. */
export const NEXT_PRAYER_DESIGNS = [
    { id: 'mihrab', label: 'الصلاة التالية فقط', desc: 'لوحة المشهد المعتمدة: خلفية تتغير حسب الصلاة، اسمها كبير، عدّ تنازلي وأذان في شريط سفلي', size: 'wide' },
    { id: 'mihrab-all', label: 'التالية وكل الصلوات', desc: 'نفس لوحة المشهد والخلفية حسب الصلاة، مع بلاطات المواقيت الستة تحت والتالية بإطار ذهبي متوهّج', size: 'wide' },
];
/* Legacy 'orbit' copies showed all times, so they migrate to mihrab-all. */
export const nextDesignById = (id) => NEXT_PRAYER_DESIGNS.find((d) => d.id === (id === 'orbit' ? 'mihrab-all' : id)) || NEXT_PRAYER_DESIGNS[0];

/* Eight kit backgrounds + the two adhkar scenes. The kit SVGs were not
 * attached to this tree, so each background is a layered scene drawn in
 * code (WidgetView): sky, celestial body, dune/hill layers, mosque
 * silhouette, lattice. `scene` selects the drawing, colours come from
 * the preset so any preset × background pairing stays coherent. */
export const WIDGET_BACKGROUNDS = [
    { id: 'midnight-gold', label: 'ليل ذهبي', scene: 'night', dark: true },
    { id: 'emerald-mihrab', label: 'محراب زمردي', scene: 'mihrab', dark: true },
    { id: 'ivory-manuscript', label: 'مخطوطة عاجية', scene: 'manuscript', dark: false },
    { id: 'royal-indigo', label: 'نيلي ملكي', scene: 'night', dark: true },
    { id: 'turquoise-girih', label: 'فيروزي جيريه', scene: 'girih', dark: true },
    { id: 'burgundy-copper', label: 'عنابي ونحاس', scene: 'dusk', dark: true },
    { id: 'desert-zellige', label: 'زليج صحراوي', scene: 'desert', dark: true },
    { id: 'onyx-emerald', label: 'أونيكس زمردي', scene: 'mihrab', dark: true },
    { id: 'adhkar-morning', label: 'مشهد الصباح', scene: 'morning', dark: true },
    { id: 'adhkar-evening', label: 'مشهد المساء', scene: 'evening', dark: true },
    { id: 'none', label: 'بدون مشهد', scene: 'none', dark: null },
];
export const backgroundById = (id) => WIDGET_BACKGROUNDS.find((b) => b.id === id) || WIDGET_BACKGROUNDS[0];

/* Catalog. `status`: 'ready' = fully working on real data; 'empty' =
 * honest empty state + tap opens where the data is created (brief §4.3).
 * `tap` = route opened in the main window. `data` = required sources. */
export const WIDGET_CATALOG = [
    { id: 'next', label: 'الصلاة التالية', desc: 'نوعان بنفس لوحة المشهد: الصلاة التالية فقط، أو التالية مع كل الصلوات — خلفية حسب الصلاة وعدّ تنازلي حيّ', size: 'wide', group: 'الصلاة', data: ['prayer', 'settings'], tap: '/prayer', status: 'ready', icon: 'mosque' },
    { id: 'times', label: 'مواقيت اليوم', desc: 'المواقيت الستة في قائمة زجاجية', size: 'medium', group: 'الصلاة', data: ['prayer'], tap: '/prayer', status: 'ready', icon: 'clock' },
    { id: 'wide-prayers', label: 'كل الصلوات (عريض)', desc: 'اليوم والهجري والمواقيت وتقدّم اليوم', size: 'wide', group: 'الصلاة', data: ['prayer', 'calendar'], tap: '/prayer', status: 'ready', icon: 'mosque' },
    { id: 'wird', label: 'حلقة الورد والختمة', desc: 'تقدّم الختمة وورد اليوم', size: 'medium', group: 'القرآن', data: ['khatmah'], tap: '/khatmah', status: 'ready', icon: 'ring' },
    { id: 'adhkar', label: 'أذكار الصباح والمساء', desc: 'مشهد صباحي/مسائي وعدد الأذكار وإتمام اليوم', size: 'medium', group: 'الأذكار', data: ['azkar', 'settings'], tap: '/adhkar', status: 'ready', icon: 'sun' },
    { id: 'tasbih', label: 'المسبحة', desc: 'عدّاد ٣٣/٣٣/٣٤ متزامن مع التطبيق', size: 'medium', group: 'الأذكار', data: ['settings'], tap: '/tasbih', status: 'ready', icon: 'beads' },
    { id: 'ayah', label: 'آية اليوم', desc: 'من بيانات المصحف المدمجة بالمرجع', size: 'medium', group: 'القرآن', data: ['dataset'], tap: '/quran', status: 'ready', icon: 'book' },
    { id: 'qibla', label: 'اتجاه القبلة', desc: 'بوصلة ودرجة ومسافة من موقعك', size: 'small', group: 'الصلاة', data: ['settings'], tap: '/qibla', status: 'ready', icon: 'compass' },
    { id: 'hijri', label: 'التاريخ الهجري', desc: 'اليوم الهجري والميلادي', size: 'small', group: 'اليوم', data: ['calendar'], tap: '/', status: 'ready', icon: 'calendar' },
    { id: 'dhikr', label: 'عدّاد ذكر حر', desc: 'نقرة واحدة، متزامن مع الإعدادات', size: 'small', group: 'الأذكار', data: ['settings'], tap: '/tasbih', status: 'ready', icon: 'beads' },
    { id: 'continue', label: 'متابعة القراءة', desc: 'آخر صفحة وقفت عندها في المصحف', size: 'small', group: 'القرآن', data: ['reader'], tap: '/quran', status: 'ready', icon: 'book' },
    { id: 'summary', label: 'ملخص اليوم', desc: 'الصلوات والأذكار والورد في بطاقة واحدة', size: 'medium', group: 'اليوم', data: ['settings', 'khatmah'], tap: '/', status: 'ready', icon: 'summary' },
    { id: 'dua-day', label: 'دعاء اليوم', desc: 'دعاء قرآني بالمرجع من البيانات المدمجة', size: 'medium', group: 'القرآن', data: ['dataset'], tap: '/duas', status: 'ready', icon: 'hands' },
    { id: 'friday-kahf', label: 'الكهف يوم الجمعة', desc: 'تذكير سورة الكهف وعدّ الأيام للجمعة', size: 'small', group: 'القرآن', data: ['calendar'], tap: '/quran/18', status: 'ready', icon: 'book' },
    { id: 'quran-wird', label: 'ورد القرآن اليومي', desc: 'صفحات ورد اليوم من خطتك', size: 'small', group: 'القرآن', data: ['khatmah'], tap: '/wird', status: 'ready', icon: 'book' },
    { id: 'khatma-card', label: 'كارت الختمة الحالية', desc: 'ختمتك الحالية وورد اليوم من السورة والآية والصفحة مع أول آية في الورد، واقرأ الورد وأتممت القراءة', size: 'wide', group: 'القرآن', data: ['khatmah'], tap: '/khatmah', status: 'ready', icon: 'ring' },
    { id: 'wird-streak', label: 'سلسلة الورد', desc: 'أيام متتالية من سجلّ ختمتك الحقيقي', size: 'small', group: 'القرآن', data: ['khatmah'], tap: '/khatmah', status: 'ready', icon: 'flame' },
    { id: 'fasting-tracker', label: 'متابعة الصيام', desc: 'سجّل صيام اليوم — محفوظ في الإعدادات', size: 'small', group: 'اليوم', data: ['settings'], tap: '/widgets', status: 'ready', icon: 'moon' },
    { id: 'hijri-month', label: 'شهر هجري', desc: 'تقويم الشهر الهجري الحالي', size: 'medium', group: 'اليوم', data: ['calendar'], tap: '/', status: 'ready', icon: 'calendar' },
    { id: 'prayer-streak', label: 'سلسلة الصلوات', desc: 'علّم صلوات اليوم من الويدجت نفسه', size: 'medium', group: 'الصلاة', data: ['settings'], tap: '/prayer', status: 'ready', icon: 'flame' },
    { id: 'daily-intention', label: 'نية اليوم', desc: 'نيّتك مكتوبة ومحفوظة في الإعدادات', size: 'small', group: 'اليوم', data: ['settings'], tap: '/widgets', status: 'ready', icon: 'pen' },
    { id: 'sadaqah-reminder', label: 'صدقة اليوم', desc: 'علّم صدقة اليوم — محفوظة في الإعدادات', size: 'small', group: 'اليوم', data: ['settings'], tap: '/widgets', status: 'ready', icon: 'heart' },
    { id: 'good-deed-checklist', label: 'أعمال اليوم', desc: 'قائمة أعمال تُحفظ في الإعدادات', size: 'medium', group: 'اليوم', data: ['settings'], tap: '/widgets', status: 'ready', icon: 'check' },
    { id: 'quran-listen', label: 'استمع للقرآن', desc: 'يفتح القراء والاستماع — لا سجلّ استماع بعد', size: 'small', group: 'القرآن', data: [], tap: '/reciters', status: 'empty', icon: 'audio' },
    { id: 'dhikr-quick', label: 'ذكر سريع', desc: 'ذكر تختاره وعدّاد خاص بهذه النسخة', size: 'small', group: 'الأذكار', data: ['instance'], tap: '/tasbih', status: 'ready', icon: 'beads' },
];
export const widgetById = (id) => WIDGET_CATALOG.find((w) => w.id === id) || null;
export const WIDGET_GROUPS = [...new Set(WIDGET_CATALOG.map((w) => w.group))];

/* Ayah-of-the-day references only (text resolved from bundled dataset).
 * Deliberately short, well-known refs; rotation is by day-of-year. */
export const AYAH_REFS = [
    { surah: 13, ayah: 28 }, { surah: 2, ayah: 152 }, { surah: 94, ayah: 6 },
    { surah: 65, ayah: 3 }, { surah: 14, ayah: 7 }, { surah: 40, ayah: 60 },
    { surah: 2, ayah: 186 }, { surah: 3, ayah: 139 }, { surah: 29, ayah: 69 },
    { surah: 8, ayah: 46 }, { surah: 3, ayah: 160 }, { surah: 20, ayah: 114 },
    { surah: 2, ayah: 286 }, { surah: 65, ayah: 2 },
];

export const PRAYER_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_LABELS = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
export const FARD_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const TASBIH_ROUNDS = [
    { name: 'سبحان الله', total: 33 },
    { name: 'الحمد لله', total: 33 },
    { name: 'الله أكبر', total: 34 },
];

/* Good-deed checklist labels are app UI, not quoted religious text. */
export const GOOD_DEEDS = [
    { id: 'fajr-jamaa', label: 'صلاة الفجر' },
    { id: 'morning-adhkar', label: 'أذكار الصباح' },
    { id: 'wird', label: 'ورد القرآن' },
    { id: 'sadaqah', label: 'صدقة' },
    { id: 'evening-adhkar', label: 'أذكار المساء' },
    { id: 'witr', label: 'الوتر' },
];

export const DHIKR_QUICK_PHRASES = ['سبحان الله وبحمده', 'لا إله إلا الله', 'أستغفر الله', 'اللهم صلِّ على محمد', 'لا حول ولا قوة إلا بالله'];

/* ---------- per-instance settings (never one global blob) ---------- */
let seq = 0;
export function newInstanceId(now = Date.now()) {
    seq += 1;
    return `w-${now.toString(36)}-${seq.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

const clampNum = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/* Normalize one widget instance. Unknown widget ids are rejected (null)
 * so a corrupt store can never spawn a mystery window. */
export function normalizeInstance(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const def = widgetById(raw.widgetId);
    if (!def) return null;
    const size = SIZE_CLASSES[raw.size] ? raw.size : def.size;
    const preset = presetById(raw.preset).id;
    const background = backgroundById(raw.background || preset).id;
    const boundsIn = (raw.bounds && typeof raw.bounds === 'object') ? raw.bounds : {};
    const sc = SIZE_CLASSES[size];
    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : newInstanceId(),
        widgetId: def.id,
        size,
        preset,
        background,
        bgStrength: clampNum(raw.bgStrength, 0, 1, 0.85),
        opacity: clampNum(raw.opacity, 0.35, 1, 1),
        alwaysOnTop: raw.alwaysOnTop !== false,
        locked: raw.locked === true,
        open: raw.open === true,
        bounds: {
            x: Number.isFinite(Number(boundsIn.x)) ? Math.round(Number(boundsIn.x)) : null,
            y: Number.isFinite(Number(boundsIn.y)) ? Math.round(Number(boundsIn.y)) : null,
            width: Math.round(clampNum(boundsIn.width, sc.minWidth, 1400, sc.width)),
            height: Math.round(clampNum(boundsIn.height, sc.minHeight, 1200, sc.height)),
        },
        options: (() => {
            const opts = (raw.options && typeof raw.options === 'object' && !Array.isArray(raw.options)) ? { ...raw.options } : {};
            if (def.id === 'next') opts.nextDesign = nextDesignById(opts.nextDesign).id;
            return opts;
        })(),
        createdAt: Number(raw.createdAt) || Date.now(),
        updatedAt: Number(raw.updatedAt) || Date.now(),
    };
}

export function createInstance(widgetId, patch = {}) {
    const def = widgetById(widgetId);
    if (!def) return null;
    return normalizeInstance({
        id: newInstanceId(),
        widgetId,
        size: def.size,
        preset: 'midnight-gold',
        background: 'midnight-gold',
        open: true,
        createdAt: Date.now(),
        ...patch,
    });
}

/* Pure per-instance store over a plain object — the same shape the
 * Electron service persists to widgets.json. Two copies of one widget
 * keep fully independent settings; deleting one leaves the other. */
export function emptyWidgetStore() {
    return { instances: {} };
}
export function storePut(store, instance) {
    const inst = normalizeInstance(instance);
    if (!inst) return null;
    store.instances[inst.id] = { ...inst, updatedAt: Date.now() };
    return store.instances[inst.id];
}
export function storeGet(store, id) {
    const inst = store && store.instances ? store.instances[id] : null;
    return inst ? normalizeInstance(inst) : null;
}
export function storePatch(store, id, patch) {
    const cur = storeGet(store, id);
    if (!cur) return null;
    const next = normalizeInstance({
        ...cur, ...patch, id: cur.id, widgetId: cur.widgetId,
        bounds: { ...cur.bounds, ...((patch && patch.bounds) || {}) },
        options: { ...cur.options, ...((patch && patch.options) || {}) },
    });
    store.instances[id] = { ...next, updatedAt: Date.now() };
    return store.instances[id];
}
export function storeRemove(store, id) {
    if (!store || !store.instances || !store.instances[id]) return false;
    delete store.instances[id];
    return true;
}
export function storeList(store) {
    return Object.values((store && store.instances) || {})
        .map(normalizeInstance).filter(Boolean)
        .sort((a, b) => a.createdAt - b.createdAt);
}

/* Clamp a window rect inside a display work area (multi-monitor safe:
 * the caller passes the work area of the display nearest the rect). */
export function clampBounds(bounds, workArea) {
    const b = { ...bounds };
    const wa = workArea || { x: 0, y: 0, width: 1920, height: 1080 };
    b.width = Math.min(Math.max(200, b.width || 320), wa.width);
    b.height = Math.min(Math.max(120, b.height || 200), wa.height);
    if (!Number.isFinite(b.x)) b.x = wa.x + wa.width - b.width - 24;
    if (!Number.isFinite(b.y)) b.y = wa.y + 24;
    b.x = Math.min(Math.max(b.x, wa.x), wa.x + wa.width - b.width);
    b.y = Math.min(Math.max(b.y, wa.y), wa.y + wa.height - b.height);
    return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

/* ---------- payload (brief §4.2 data push shape) ---------- */
/* iqama: integer minutes when the user configured it, honest dash
 * otherwise — never an invented number. */
export function iqamaValue(settings, key, adhanMs) {
    /* per-prayer entry first (Stage 5 §5.7), legacy single value as
     * fallback — always ONE integer or the honest dash. */
    const entry = settings && settings.iqama && key ? settings.iqama[key] : null;
    if (entry && entry.mode === 'minutes') {
        const v = Number(entry.value);
        return Number.isFinite(v) && v >= 0 && v <= 180 ? Math.round(v) : '—';
    }
    if (entry && entry.mode === 'time' && Number.isFinite(adhanMs)) {
        const m = String(entry.value || '').match(/^(\d{1,2}):(\d{2})$/);
        if (m) {
            const d = new Date(adhanMs);
            let at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(m[1]) % 24, Number(m[2]), 0, 0).getTime();
            if (at < adhanMs) at += 86_400_000;
            const diff = Math.round((at - adhanMs) / 60_000);
            return diff >= 0 && diff <= 180 ? diff : '—';
        }
        return '—';
    }
    const raw = settings ? settings.iqama_minutes : null;
    if (raw == null || raw === '') return '—';
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 180) return '—';
    return Math.round(n);
}

export function buildWidgetPayload({ prayer, calendar, settings, wird, tasbih, now = Date.now() } = {}) {
    const times = {};
    for (const k of PRAYER_KEYS) times[k] = (prayer && prayer[k]) || '--:--';
    return {
        updatedAt: now,
        times,
        nextPrayer: (prayer && prayer.nextPrayer) || 'none',
        nextPrayerAt: (prayer && prayer.nextPrayerAt) || null,
        iqamaMinutes: iqamaValue(settings, prayer && prayer.nextPrayer, prayer && prayer.nextPrayerAt),
        hijri: (calendar && calendar.hijri) || '',
        weekday: (calendar && calendar.weekday) || '',
        wird: wird || null,
        tasbihCount: tasbih && Number.isFinite(Number(tasbih.count)) ? Number(tasbih.count) : 0,
    };
}

/* Day progress between Fajr and Isha instants (0..1), null without data. */
export function dayProgress(instants, now = Date.now()) {
    if (!instants) return null;
    const start = Number(instants.fajr);
    const end = Number(instants.isha);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

/* ---------- tasbih rounds (33/33/34, synced via settings) ---------- */
export function normalizeTasbihState(raw, today) {
    const counts = [0, 1, 2].map((i) => {
        const n = raw && Array.isArray(raw.counts) ? Number(raw.counts[i]) : 0;
        return Number.isFinite(n) ? Math.min(TASBIH_ROUNDS[i].total, Math.max(0, Math.floor(n))) : 0;
    });
    return { counts, date: (raw && raw.date) || today || '' };
}
export function tasbihCurrent(state) {
    const s = normalizeTasbihState(state);
    const idx = s.counts.findIndex((c, i) => c < TASBIH_ROUNDS[i].total);
    if (idx === -1) return { index: 2, name: TASBIH_ROUNDS[2].name, count: TASBIH_ROUNDS[2].total, total: TASBIH_ROUNDS[2].total, done: true, doneTotal: 100 };
    return {
        index: idx, name: TASBIH_ROUNDS[idx].name, count: s.counts[idx],
        total: TASBIH_ROUNDS[idx].total, done: false,
        doneTotal: s.counts.reduce((a, b) => a + b, 0),
    };
}
export function tasbihStep(state, delta, today) {
    const s = normalizeTasbihState(state, today);
    const counts = [...s.counts];
    if (delta > 0) {
        const i = counts.findIndex((c, idx) => c < TASBIH_ROUNDS[idx].total);
        if (i !== -1) counts[i] += 1;
    } else if (delta < 0) {
        for (let i = 2; i >= 0; i -= 1) {
            if (counts[i] > 0) { counts[i] -= 1; break; }
        }
    }
    return { counts, date: today || s.date };
}

/* ---------- daily rotation (ayah / dua) ---------- */
export function dayOfYear(date = new Date()) {
    const start = new Date(date.getFullYear(), 0, 0);
    return Math.floor((date - start) / 86400000);
}
export function dailyIndex(length, date = new Date()) {
    if (!length) return 0;
    return ((dayOfYear(date) % length) + length) % length;
}
export function ayahOfDay(date = new Date()) {
    return AYAH_REFS[dailyIndex(AYAH_REFS.length, date)];
}

/* ---------- settings-backed daily logs ---------- */
export const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function toggleLogDay(log, key, value) {
    const out = { ...(log && typeof log === 'object' && !Array.isArray(log) ? log : {}) };
    if (value) out[key] = value === true ? true : value;
    else delete out[key];
    return out;
}
export function logStreak(log, today = new Date()) {
    if (!log || typeof log !== 'object') return 0;
    let streak = 0;
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!log[todayKey(d)]) d.setDate(d.getDate() - 1);
    while (log[todayKey(d)]) { streak += 1; d.setDate(d.getDate() - 1); }
    return streak;
}
export function logMonthCount(log, today = new Date()) {
    if (!log || typeof log !== 'object') return 0;
    const prefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-`;
    return Object.keys(log).filter((k) => k.startsWith(prefix) && log[k]).length;
}

/* Prayer log: { 'YYYY-MM-DD': { fajr:true, ... } } */
export function prayerDayDone(log, key) {
    const day = (log && log[key]) || {};
    return FARD_KEYS.filter((k) => day[k]).length;
}
export function prayerStreak(log, today = new Date()) {
    if (!log || typeof log !== 'object') return 0;
    let streak = 0;
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (prayerDayDone(log, todayKey(d)) < 5) d.setDate(d.getDate() - 1);
    while (prayerDayDone(log, todayKey(d)) >= 5) { streak += 1; d.setDate(d.getDate() - 1); }
    return streak;
}

/* Hijri month grid via Intl islamic calendar (Chromium + Node ICU).
 * Returns { label, days:[{hijriDay, gregorian, today}], firstWeekday }
 * or null when the calendar is unavailable — caller shows empty state. */
export function hijriMonthGrid(now = new Date()) {
    try {
        const fmt = new Intl.DateTimeFormat('en-u-ca-islamic', { day: 'numeric', month: 'numeric', year: 'numeric' });
        const parts = (d) => {
            const o = {};
            for (const p of fmt.formatToParts(d)) o[p.type] = Number(p.value);
            return o;
        };
        const cur = parts(now);
        if (!cur.month || !cur.year) return null;
        const days = [];
        for (let off = -40; off <= 40; off += 1) {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
            const p = parts(d);
            if (p.month === cur.month && p.year === cur.year) {
                days.push({ hijriDay: p.day, gregorian: todayKey(d), weekday: d.getDay(), today: off === 0 });
            }
        }
        if (!days.length) return null;
        days.sort((a, b) => a.hijriDay - b.hijriDay);
        const monthName = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', { month: 'long' }).format(now);
        return { label: `${monthName} ${cur.year}هـ`, days, firstWeekday: days[0].weekday, todayHijriDay: cur.day };
    } catch (_) {
        return null;
    }
}
