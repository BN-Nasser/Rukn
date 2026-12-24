/* Stage 4 desktop widgets — main-process core (brief §4.4).
 * Pure logic, no Electron imports, unit-testable in node.
 * The renderer catalog (renderer/src/lib/widgets.js) is the design
 * source of truth; this file mirrors only the ids / size classes the
 * main process must validate before spawning a window, because the
 * packaged app ships electron/** + dist, not renderer/src.
 * test/widgets.test.mjs asserts the two lists stay in parity. */

export const WIDGET_IDS = [
    'next', 'times', 'wide-prayers', 'wird', 'adhkar', 'tasbih', 'ayah',
    'qibla', 'hijri', 'dhikr', 'continue', 'summary', 'dua-day',
    'friday-kahf', 'quran-wird', 'khatma-card', 'wird-streak', 'fasting-tracker',
    'hijri-month', 'prayer-streak', 'daily-intention', 'sadaqah-reminder',
    'good-deed-checklist', 'quran-listen', 'dhikr-quick',
];

export const SIZE_CLASSES = {
    small: { width: 320, height: 168, minWidth: 260, minHeight: 140 },
    medium: { width: 320, height: 320, minWidth: 260, minHeight: 260 },
    wide: { width: 560, height: 300, minWidth: 420, minHeight: 240 },
};
export const DEFAULT_SIZE = {
    next: 'wide', times: 'medium', 'wide-prayers': 'wide', wird: 'medium',
    adhkar: 'medium', tasbih: 'medium', ayah: 'medium', qibla: 'small',
    hijri: 'small', dhikr: 'small', continue: 'small', summary: 'medium',
    'dua-day': 'medium', 'friday-kahf': 'small', 'quran-wird': 'small', 'khatma-card': 'wide',
    'wird-streak': 'small', 'fasting-tracker': 'small', 'hijri-month': 'medium',
    'prayer-streak': 'medium', 'daily-intention': 'small',
    'sadaqah-reminder': 'small', 'good-deed-checklist': 'medium',
    'quran-listen': 'small', 'dhikr-quick': 'small',
};

/* Next-prayer design presets (renderer NEXT_PRAYER_DESIGNS parity). */
export const NEXT_PRAYER_DESIGNS = ['mihrab', 'mihrab-all'];

const clampNum = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const cleanId = (v, fallback) => (typeof v === 'string' && /^[a-z0-9-]{1,64}$/i.test(v) ? v : fallback);

let seq = 0;
export function newInstanceId(now = Date.now()) {
    seq += 1;
    return `w-${now.toString(36)}-${seq.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/* Normalize one persisted instance; null for unknown widget ids so a
 * corrupt store never spawns a mystery window. Settings are strictly
 * per instance — there is no shared/global widget settings blob. */
export function normalizeInstance(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!WIDGET_IDS.includes(raw.widgetId)) return null;
    const size = SIZE_CLASSES[raw.size] ? raw.size : (DEFAULT_SIZE[raw.widgetId] || 'medium');
    const sc = SIZE_CLASSES[size];
    const b = (raw.bounds && typeof raw.bounds === 'object') ? raw.bounds : {};
    return {
        id: cleanId(raw.id, newInstanceId()),
        widgetId: raw.widgetId,
        size,
        preset: cleanId(raw.preset, 'midnight-gold'),
        background: cleanId(raw.background, 'midnight-gold'),
        bgStrength: clampNum(raw.bgStrength, 0, 1, 0.85),
        opacity: clampNum(raw.opacity, 0.35, 1, 1),
        alwaysOnTop: raw.alwaysOnTop !== false,
        locked: raw.locked === true,
        open: raw.open === true,
        bounds: {
            x: Number.isFinite(Number(b.x)) && b.x !== null ? Math.round(Number(b.x)) : null,
            y: Number.isFinite(Number(b.y)) && b.y !== null ? Math.round(Number(b.y)) : null,
            width: Math.round(clampNum(b.width, sc.minWidth, 1400, sc.width)),
            height: Math.round(clampNum(b.height, sc.minHeight, 1200, sc.height)),
        },
        options: (() => {
            const opts = (raw.options && typeof raw.options === 'object' && !Array.isArray(raw.options)) ? { ...raw.options } : {};
            if (raw.widgetId === 'next') {
                opts.nextDesign = opts.nextDesign === 'orbit' ? 'mihrab-all' : (NEXT_PRAYER_DESIGNS.includes(opts.nextDesign) ? opts.nextDesign : 'mihrab');
            }
            return opts;
        })(),
        createdAt: Number(raw.createdAt) || Date.now(),
        updatedAt: Number(raw.updatedAt) || Date.now(),
    };
}

export function createInstance(widgetId, patch = {}) {
    if (!WIDGET_IDS.includes(widgetId)) return null;
    return normalizeInstance({
        id: newInstanceId(), widgetId, size: DEFAULT_SIZE[widgetId],
        preset: 'midnight-gold', background: 'midnight-gold',
        open: true, createdAt: Date.now(), ...patch,
    });
}

/* Per-instance store over a plain object (persisted as widgets.json).
 * Two copies keep independent values; deleting one leaves the other. */
export function emptyWidgetStore() { return { instances: {} }; }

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
        ...cur, ...(patch || {}), id: cur.id, widgetId: cur.widgetId,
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

/* Clamp a rect into a display work area. The caller picks the work
 * area of the display nearest the rect (multi-monitor). A rect with
 * no position lands at the top-end corner of the primary work area. */
export function clampBounds(bounds, workArea) {
    const b = { ...(bounds || {}) };
    const wa = workArea || { x: 0, y: 0, width: 1920, height: 1080 };
    b.width = Math.min(Math.max(200, b.width || 320), wa.width);
    b.height = Math.min(Math.max(120, b.height || 200), wa.height);
    if (!Number.isFinite(b.x)) b.x = wa.x + wa.width - b.width - 24;
    if (!Number.isFinite(b.y)) b.y = wa.y + 24;
    b.x = Math.min(Math.max(b.x, wa.x), wa.x + wa.width - b.width);
    b.y = Math.min(Math.max(b.y, wa.y), wa.y + wa.height - b.height);
    return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

/* Window options for one instance (pure; widget-window.mjs adds the
 * Electron-only bits). Frameless, always-on-top by default, not in
 * the taskbar — the desktop equivalent of a home-screen widget. */
export function widgetWindowOptions(instance, workArea) {
    const inst = normalizeInstance(instance);
    if (!inst) return null;
    const sc = SIZE_CLASSES[inst.size];
    const bounds = clampBounds(inst.bounds, workArea);
    return {
        ...bounds,
        minWidth: sc.minWidth,
        minHeight: sc.minHeight,
        frame: false,
        transparent: true,
        resizable: !inst.locked,
        movable: !inst.locked,
        alwaysOnTop: inst.alwaysOnTop,
        skipTaskbar: true,
        opacity: inst.opacity,
        hasShadow: false,
        title: `رُكن — ${inst.widgetId}`,
    };
}
