/* Lecture playlists — your own ordered queues across the courses
 * catalog (e.g. «سلسلة الجمعة» mixing lecturers). Items snapshot the
 * lesson's title/source at add-time so a playlist still renders if the
 * catalog changes; playback opens the lesson's real source (YouTube /
 * Telegram / sheikh site) exactly like CoursesPage — nothing fabricated.
 * Pure logic + injectable storage for tests. */

export const PLAYLISTS_KEY = 'rukn-playlists-v1';

const text = (v, max = 160) => String(v == null ? '' : v).trim().slice(0, max);

function makeId() {
    return `pl-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const key = text(raw.key, 200);
    const title = text(raw.title);
    if (!key || !title) return null;
    return {
        key, title,
        personName: text(raw.personName, 80),
        courseTitle: text(raw.courseTitle, 120),
        personId: raw.personId == null ? '' : String(raw.personId),
        courseId: raw.courseId == null ? '' : String(raw.courseId),
        sourceUrl: /^https?:\/\//.test(raw.sourceUrl || '') ? raw.sourceUrl : '',
        thumbnail: /^https?:\/\//.test(raw.thumbnail || '') ? raw.thumbnail : '',
        watched: Boolean(raw.watched),
        addedAt: text(raw.addedAt, 30),
    };
}

export function normalizePlaylist(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = text(raw.name, 60);
    if (!name) return null;
    const seen = new Set();
    const items = (Array.isArray(raw.items) ? raw.items : [])
        .map(normalizeItem)
        .filter((it) => it && !seen.has(it.key) && seen.add(it.key));
    return { id: text(raw.id, 40) || makeId(), name, items };
}

export function createPlaylist(name) {
    return normalizePlaylist({ id: makeId(), name, items: [] });
}

/* Build a playlist item from a courses.js videoModel + names. */
export function itemFromLesson(model, { personName = '', courseTitle = '' } = {}) {
    if (!model) return null;
    return normalizeItem({
        key: model.key, title: model.title, personName, courseTitle,
        personId: model.personId, courseId: model.courseId,
        sourceUrl: model.sourceUrl || '', thumbnail: model.thumbnail || '',
        watched: false, addedAt: new Date().toISOString(),
    });
}

export function addItem(playlist, item) {
    const p = normalizePlaylist(playlist);
    const it = normalizeItem(item);
    if (!p || !it) return { playlist: p, error: 'تعذر إضافة المحاضرة' };
    if (p.items.some((x) => x.key === it.key)) return { playlist: p, error: 'المحاضرة موجودة أصلاً في القائمة دي' };
    return { playlist: { ...p, items: [...p.items, it] }, error: '' };
}

export function removeItem(playlist, key) {
    const p = normalizePlaylist(playlist);
    return p ? { ...p, items: p.items.filter((x) => x.key !== key) } : p;
}

export function moveItem(playlist, key, dir) {
    const p = normalizePlaylist(playlist);
    if (!p) return p;
    const idx = p.items.findIndex((x) => x.key === key);
    const swap = idx + (dir < 0 ? -1 : 1);
    if (idx < 0 || swap < 0 || swap >= p.items.length) return p;
    const items = [...p.items];
    [items[idx], items[swap]] = [items[swap], items[idx]];
    return { ...p, items };
}

export function toggleWatched(playlist, key) {
    const p = normalizePlaylist(playlist);
    if (!p) return p;
    return {
        ...p,
        items: p.items.map((x) => (x.key === key ? { ...x, watched: !x.watched } : x)),
    };
}

export function playlistStats(playlist) {
    const p = normalizePlaylist(playlist) || { items: [] };
    const total = p.items.length;
    const watched = p.items.filter((x) => x.watched).length;
    return {
        total, watched,
        pct: total ? Math.round((watched / total) * 100) : 0,
        next: p.items.find((x) => !x.watched) || null,
        done: total > 0 && watched === total,
    };
}

/* ---- persistence ---- */
function store(storage) {
    if (storage) return storage;
    try { return globalThis.localStorage || null; } catch (_) { return null; }
}
export function loadPlaylists(storage) {
    const st = store(storage);
    if (!st) return [];
    try {
        const parsed = JSON.parse(st.getItem(PLAYLISTS_KEY) || '[]');
        return (Array.isArray(parsed) ? parsed : []).map(normalizePlaylist).filter(Boolean);
    } catch (_) { return []; }
}
export function savePlaylists(list, storage) {
    const clean = (Array.isArray(list) ? list : []).map(normalizePlaylist).filter(Boolean);
    const st = store(storage);
    if (st) { try { st.setItem(PLAYLISTS_KEY, JSON.stringify(clean)); } catch (_) { /* quota */ } }
    return clean;
}
export function upsertPlaylist(list, playlist) {
    const p = normalizePlaylist(playlist);
    if (!p) return list || [];
    const arr = list || [];
    return arr.some((x) => x.id === p.id)
        ? arr.map((x) => (x.id === p.id ? p : x))
        : [p, ...arr];
}
