/* Focus mode — timed, distraction-free reading sessions. The timer is
 * pure state math (injectable clock) so pause/resume never drifts; a
 * finished session is logged locally and feeds the reading stats.
 * No notifications are promised and nothing leaves the device. */

export const FOCUS_KEY = 'rukn-focus-v1';
export const FOCUS_DURATIONS = [10, 15, 25, 45, 60];

const text = (v, max = 80) => String(v == null ? '' : v).trim().slice(0, max);
const dayStr = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* Timer state: { minutes, intention, startedAt, accumulatedMs, running }
 * elapsed = accumulatedMs + (running ? now - startedAt : 0). */
export function createFocusTimer(minutes = 25, intention = '') {
    const m = FOCUS_DURATIONS.includes(Number(minutes)) ? Number(minutes) : 25;
    return { minutes: m, intention: text(intention), startedAt: null, accumulatedMs: 0, running: false };
}
export function focusElapsedMs(timer, now = Date.now()) {
    if (!timer) return 0;
    return timer.accumulatedMs + (timer.running && timer.startedAt ? Math.max(0, now - timer.startedAt) : 0);
}
export function focusRemainingMs(timer, now = Date.now()) {
    return Math.max(0, timer.minutes * 60000 - focusElapsedMs(timer, now));
}
export function focusProgress(timer, now = Date.now()) {
    const total = timer.minutes * 60000;
    return total ? Math.min(1, focusElapsedMs(timer, now) / total) : 0;
}
export function startFocus(timer, now = Date.now()) {
    return timer.running ? timer : { ...timer, running: true, startedAt: now };
}
export function pauseFocus(timer, now = Date.now()) {
    if (!timer.running) return timer;
    return { ...timer, running: false, startedAt: null, accumulatedMs: focusElapsedMs(timer, now) };
}
export function isFocusDone(timer, now = Date.now()) {
    return focusRemainingMs(timer, now) <= 0 && focusElapsedMs(timer, now) > 0;
}
export function formatClock(ms) {
    const totalSec = Math.ceil(Math.max(0, ms) / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* ---- session log ---- */
export function normalizeSession(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const minutes = Number(raw.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) return null;
    return {
        date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date || '') ? raw.date : dayStr(),
        minutes: Math.min(600, Math.round(minutes)),
        intention: text(raw.intention),
        pages: Math.min(604, Math.max(0, Math.floor(Number(raw.pages) || 0))),
        completed: raw.completed !== false,
    };
}
export function recordSession(list, session) {
    const s = normalizeSession(session);
    const clean = (Array.isArray(list) ? list : []).map(normalizeSession).filter(Boolean);
    return s ? [s, ...clean].slice(0, 365) : clean;
}
export function focusStats(list, now = new Date()) {
    const sessions = (Array.isArray(list) ? list : []).map(normalizeSession).filter(Boolean);
    const today = dayStr(now);
    const weekAgo = dayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    return {
        sessions: sessions.length,
        totalMinutes: sessions.reduce((a, s) => a + s.minutes, 0),
        todayMinutes: sessions.filter((s) => s.date === today).reduce((a, s) => a + s.minutes, 0),
        weekMinutes: sessions.filter((s) => s.date >= weekAgo).reduce((a, s) => a + s.minutes, 0),
        totalPages: sessions.reduce((a, s) => a + s.pages, 0),
        last: sessions[0] || null,
    };
}

function store(storage) {
    if (storage) return storage;
    try { return globalThis.localStorage || null; } catch (_) { return null; }
}
export function loadFocusSessions(storage) {
    const st = store(storage);
    if (!st) return [];
    try {
        const parsed = JSON.parse(st.getItem(FOCUS_KEY) || '[]');
        return (Array.isArray(parsed) ? parsed : []).map(normalizeSession).filter(Boolean);
    } catch (_) { return []; }
}
export function saveFocusSessions(list, storage) {
    const clean = (Array.isArray(list) ? list : []).map(normalizeSession).filter(Boolean).slice(0, 365);
    const st = store(storage);
    if (st) { try { st.setItem(FOCUS_KEY, JSON.stringify(clean)); } catch (_) { /* quota */ } }
    return clean;
}
