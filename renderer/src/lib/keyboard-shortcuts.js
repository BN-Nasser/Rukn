/* Rukn 1.1.18 — user-customizable keyboard shortcuts (الاختصارات).
 *
 * The user picks the keys for every action in Settings → «الاختصارات»
 * (a new tab, next to المظهر / القراءة / ...). Stored as
 * settings.keyboard_shortcuts — OVERRIDES ONLY: the saved object holds
 * just the actions the user changed ({ actionId: 'ctrl+f' }); anything
 * missing falls back to the defaults below, so future default changes
 * still reach users who never touched that action. The key syncs with
 * the rest of settings (see lib/sync.js SYNCABLE_SETTING_KEYS).
 *
 * A binding is one canonical string: modifiers in the fixed order
 * ctrl+alt+shift+meta, then one key, all lowercase, e.g. 'ctrl+f',
 * 'alt+arrowleft', 'f11', 'ctrl+shift+t'. Keys are read from the
 * physical key (event.code) so shortcuts work the same in an Arabic
 * or English keyboard layout — Ctrl+ف is Ctrl+F. Pure functions only
 * (no window/document imports) — testable in node.
 *
 * Conflicts: two actions sharing one binding are DETECTED and shown as
 * a warning in Settings (and a toast on save) — the user may still keep
 * them, the first matching action wins at runtime. Bindings that clash
 * with built-in page shortcuts (PDF search, mushaf arrows, tasbih
 * counting) get the same warning. 'escape' is reserved: the global Esc
 * handler (App.jsx) owns it, and Esc cancels the capture instead.
 */

export const SHORTCUT_GROUPS = [
    { id: 'reading', label: 'القراءة' },
    { id: 'navigation', label: 'التنقل' },
    { id: 'general', label: 'عام' },
];

export const SHORTCUT_ACTIONS = [
    // --- القراءة (handled on the Quran page via `rukn:shortcut`) ---
    { id: 'next-page', group: 'reading', label: 'الصفحة التالية', desc: 'الصفحة التالية في المصحف', default: 'alt+arrowleft' },
    { id: 'prev-page', group: 'reading', label: 'الصفحة السابقة', desc: 'الصفحة السابقة في المصحف', default: 'alt+arrowright' },
    { id: 'next-surah', group: 'reading', label: 'السورة التالية', desc: 'الانتقال إلى السورة التالية', default: 'alt+pagedown' },
    { id: 'prev-surah', group: 'reading', label: 'السورة السابقة', desc: 'الانتقال إلى السورة السابقة', default: 'alt+pageup' },
    { id: 'next-ayah', group: 'reading', label: 'الآية التالية', desc: 'تشغيل الآية التالية بصوت القارئ', default: 'ctrl+arrowleft' },
    { id: 'prev-ayah', group: 'reading', label: 'الآية السابقة', desc: 'تشغيل الآية السابقة بصوت القارئ', default: 'ctrl+arrowright' },
    { id: 'play-pause', group: 'reading', label: 'تشغيل / إيقاف الصوت', desc: 'إيقاف مؤقت للصوت الحالي أو استئنافه', default: 'ctrl+space' },
    { id: 'toggle-tafsir', group: 'reading', label: 'إظهار / إخفاء التفسير', desc: 'فتح أو إغلاق لوحة التفسير في المصحف', default: 'ctrl+t' },
    { id: 'zoom-in', group: 'reading', label: 'تكبير الخط', desc: 'تكبير خط الآيات في المصحف', default: 'ctrl+=' },
    { id: 'zoom-out', group: 'reading', label: 'تصغير الخط', desc: 'تصغير خط الآيات في المصحف', default: 'ctrl+-' },
    // --- التنقل (handled globally in App.jsx) ---
    { id: 'go-home', group: 'navigation', label: 'الرئيسية', desc: 'العودة إلى الصفحة الرئيسية', default: 'alt+home' },
    { id: 'open-search', group: 'navigation', label: 'البحث', desc: 'فتح صفحة البحث', default: 'ctrl+k' },
    { id: 'open-bookmarks', group: 'navigation', label: 'المحفوظات', desc: 'فتح الصفحات والآيات المحفوظة', default: 'ctrl+b' },
    { id: 'open-downloads', group: 'navigation', label: 'التنزيلات', desc: 'فتح صفحة التنزيلات', default: 'ctrl+j' },
    { id: 'open-settings', group: 'navigation', label: 'الإعدادات', desc: 'فتح صفحة الإعدادات', default: 'ctrl+,' },
    { id: 'toggle-sidebar', group: 'navigation', label: 'إظهار / إخفاء الشريط الجانبي', desc: 'إخفاء الشريط الجانبي أو إظهاره', default: 'ctrl+\\' },
    // --- عام (handled globally in App.jsx) ---
    { id: 'toggle-fullscreen', group: 'general', label: 'ملء الشاشة', desc: 'ملء الشاشة أو الخروج منها', default: 'f11' },
    { id: 'toggle-theme', group: 'general', label: 'تبديل السمة', desc: 'التبديل إلى السمة التالية من سمات التطبيق', default: 'ctrl+shift+t' },
];

export const SHORTCUT_ACTION_IDS = SHORTCUT_ACTIONS.map((a) => a.id);
export const DEFAULT_SHORTCUTS = Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a.id, a.default]));

/* Built-in page shortcuts that a user binding would also trigger —
 * shown as a warning in Settings, not a hard block. */
export const BUILT_IN_BINDINGS = {
    'ctrl+f': 'يستخدمه قارئ PDF للبحث داخل الكتاب',
    'ctrl+=': 'يستخدمه قارئ PDF للتكبير',
    'ctrl+-': 'يستخدمه قارئ PDF للتصغير',
    'ctrl+0': 'يستخدمه قارئ PDF لإعادة ضبط التكبير',
    'arrowleft': 'يستخدمه المصحف لتقليب الصفحات (وضع التقليب / الإكمال)',
    'arrowright': 'يستخدمه المصحف لتقليب الصفحات (وضع التقليب / الإكمال)',
    'space': 'يستخدمه التسبيح للعدّ (مسافة)',
};

export const RESERVED_BINDINGS = ['escape'];

/* Named keys the capture accepts (anything else must be one character). */
const NAMED_KEYS = new Set([
    'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
    'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'space', 'pageup',
    'pagedown', 'home', 'end', 'enter', 'tab', 'backspace', 'delete',
    'insert', 'escape',
]);

const CODE_TO_KEY = {
    space: 'space', pageup: 'pageup', pagedown: 'pagedown', home: 'home',
    end: 'end', enter: 'enter', tab: 'tab', backspace: 'backspace',
    delete: 'delete', insert: 'insert', escape: 'escape',
    comma: ',', period: '.', slash: '/', semicolon: ';', quote: "'",
    bracketleft: '[', bracketright: ']', backslash: '\\', minus: '-',
    equal: '=', backquote: '`',
};

const KEY_ALIASES = {
    ' ': 'space', spacebar: 'space', esc: 'escape', return: 'enter',
    del: 'delete', ins: 'insert', left: 'arrowleft', right: 'arrowright',
    up: 'arrowup', down: 'arrowdown', pgup: 'pageup', pgdn: 'pagedown',
    '+': '=', control: 'ctrl', cmd: 'meta', command: 'meta',
};

/** Normalize one key name to its canonical form (or '' when unknown). */
export function normalizeKey(raw) {
    if (raw === undefined || raw === null) return '';
    let k = String(raw).trim().toLowerCase();
    if (KEY_ALIASES[k]) k = KEY_ALIASES[k];
    if (k.length === 1) return k;
    return NAMED_KEYS.has(k) ? k : '';
}

/**
 * Parse a binding string ('ctrl+shift+t', 'f11', 'alt+arrowleft') into
 * { ctrl, alt, shift, meta, key } — or null when invalid (no key, an
 * unknown key, a bare modifier, or the reserved Escape).
 */
export function parseBinding(value) {
    if (typeof value !== 'string') return null;
    const parts = value.split('+').map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return null;
    const out = { ctrl: false, alt: false, shift: false, meta: false, key: '' };
    for (const p of parts) {
        if (p === 'ctrl' || p === 'control') out.ctrl = true;
        else if (p === 'alt') out.alt = true;
        else if (p === 'shift') out.shift = true;
        else if (p === 'meta' || p === 'cmd' || p === 'command') out.meta = true;
        else if (!out.key) out.key = normalizeKey(p);
        else return null; // two non-modifier parts
    }
    if (!out.key) return null;
    if (RESERVED_BINDINGS.includes(out.key)) return null;
    return out;
}

/** Canonical string for a parsed binding. */
export function bindingToString(b) {
    if (!b || !b.key) return '';
    const mods = [];
    if (b.ctrl) mods.push('ctrl');
    if (b.alt) mods.push('alt');
    if (b.shift) mods.push('shift');
    if (b.meta) mods.push('meta');
    return [...mods, b.key].join('+');
}

/** Canonical binding string from a KeyboardEvent (layout-independent:
 * letters/digits come from event.code, so Ctrl+ف is Ctrl+F). */
export function eventToBinding(e) {
    if (!e || typeof e.key !== 'string') return '';
    let key = '';
    const code = typeof e.code === 'string' ? e.code : '';
    if (/^Key[A-Z]$/.test(code)) key = code.slice(3).toLowerCase();
    else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
    else if (/^Numpad[0-9]$/.test(code)) key = code.slice(6);
    else if (/^F[0-9]+$/.test(code)) key = code.toLowerCase();
    else if (code && CODE_TO_KEY[code.toLowerCase()]) key = CODE_TO_KEY[code.toLowerCase()];
    else if (code && code.toLowerCase().startsWith('arrow')) key = code.toLowerCase();
    else key = normalizeKey(e.key);
    if (!key) return '';
    return bindingToString({
        ctrl: Boolean(e.ctrlKey), alt: Boolean(e.altKey),
        shift: Boolean(e.shiftKey), meta: Boolean(e.metaKey), key,
    });
}

/** Does this KeyboardEvent match the stored binding string? */
export function eventMatches(e, binding) {
    const want = parseBinding(binding);
    if (!want) return false;
    const got = eventToBinding(e);
    return got === bindingToString(want);
}

/** Action id whose effective binding matches this event, or null. */
export function matchShortcut(e, effective) {
    if (!e || !effective) return null;
    const got = eventToBinding(e);
    if (!got) return null;
    for (const a of SHORTCUT_ACTIONS) {
        if (effective[a.id] === got) return a.id;
    }
    return null;
}

const KEY_DISPLAY = {
    arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓',
    space: 'مسافة', pageup: 'PgUp', pagedown: 'PgDn', home: 'Home',
    end: 'End', enter: 'Enter', tab: 'Tab', backspace: '⌫', delete: 'Del',
    insert: 'Ins', escape: 'Esc',
};

/** Human-readable binding for the UI, e.g. 'ctrl+arrowleft' → 'Ctrl + ←'. */
export function formatBinding(binding) {
    const b = parseBinding(binding);
    if (!b) return '—';
    const parts = [];
    if (b.ctrl) parts.push('Ctrl');
    if (b.alt) parts.push('Alt');
    if (b.shift) parts.push('Shift');
    if (b.meta) parts.push('Meta');
    parts.push(KEY_DISPLAY[b.key] || (b.key.length === 1 ? b.key.toUpperCase() : b.key.toUpperCase()));
    return parts.join(' + ');
}

/** Arabic label for an action id. */
export function actionLabel(id) {
    return (SHORTCUT_ACTIONS.find((a) => a.id === id) || {}).label || id;
}

/** Default binding string for an action id. */
export function defaultBinding(id) {
    return DEFAULT_SHORTCUTS[id] || '';
}

/**
 * Normalize a stored overrides object: keep only known action ids with
 * valid bindings that differ from the default. Anything else (unknown
 * ids, invalid or reserved bindings, default-equal values) is dropped.
 */
export function normalizeShortcutOverrides(stored) {
    const out = {};
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return out;
    for (const [id, value] of Object.entries(stored)) {
        if (!SHORTCUT_ACTION_IDS.includes(id)) continue;
        const parsed = parseBinding(value);
        if (!parsed) continue;
        const canonical = bindingToString(parsed);
        if (canonical === DEFAULT_SHORTCUTS[id]) continue;
        out[id] = canonical;
    }
    return out;
}

/** Effective map: defaults + the user's valid overrides. */
export function effectiveShortcuts(stored) {
    return { ...DEFAULT_SHORTCUTS, ...normalizeShortcutOverrides(stored) };
}

/**
 * Conflicts in an effective map: [{ binding, actions: [ids...] }] for
 * every binding shared by two or more actions.
 */
export function findConflicts(effective) {
    const byBinding = new Map();
    for (const a of SHORTCUT_ACTIONS) {
        const b = effective && effective[a.id];
        if (!b) continue;
        if (!byBinding.has(b)) byBinding.set(b, []);
        byBinding.get(b).push(a.id);
    }
    return [...byBinding.entries()]
        .filter(([, ids]) => ids.length > 1)
        .map(([binding, actions]) => ({ binding, actions }));
}

/** Built-in page shortcut this binding would also trigger, or null. */
export function builtinConflict(binding) {
    const parsed = parseBinding(binding);
    if (!parsed) return null;
    return BUILT_IN_BINDINGS[bindingToString(parsed)] || null;
}

/** True when the binding uses the reserved Escape key (owned by the
 * global Esc handler) — 'escape' itself or any combo ending in it. */
export function isReservedBinding(binding) {
    if (typeof binding !== 'string') return false;
    const key = binding.trim().toLowerCase();
    if (key === 'escape' || key === 'esc' || key.endsWith('+escape') || key.endsWith('+esc')) return true;
    const parsed = parseBinding(binding);
    return Boolean(parsed && RESERVED_BINDINGS.includes(parsed.key));
}

/* While the Settings capture is listening for the next keys, the global
 * handler must not fire the action at the same time. */
let capturing = false;
export function setShortcutCapturing(v) { capturing = Boolean(v); }
export function isShortcutCapturing() { return capturing; }

/** Dispatch a matched reading action to the current page (QuranPage /
 * GlobalPlayer listen for `rukn:shortcut`). No-op outside a browser. */
export function dispatchShortcutAction(action) {
    try {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('rukn:shortcut', { detail: { action } }));
        }
    } catch (_) { /* ignore */ }
}

/** Action id carried by a `rukn:shortcut` event, or ''. */
export function shortcutActionFromEvent(e) {
    return (e && e.detail && typeof e.detail.action === 'string') ? e.detail.action : '';
}
