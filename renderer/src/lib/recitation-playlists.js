/* Recitation playlists (تاب التلاوة): pure core — no IO, unit-tested.
 *
 * A playlist mixes three item kinds in one ordered list:
 *  - surah:    a full surah by a catalog reciter (mp3quran dataset,
 *              streamed or downloaded through the existing audio store)
 *  - local:    an audio file on this device (path stays on this device)
 *  - download: audio fetched from a URL through the Tuneget engine
 *              (file stays on this device; only its title may sync)
 *
 * Source mode per playlist: 'online' shows/plays everything (local
 * copies still win), 'downloaded' shows/plays ONLY what is already on
 * this device — an online-only item is never played in that mode.
 *
 * Sync projection: metadata only. Local paths and source URLs NEVER
 * leave the device; external items sync as a title-only marker so the
 * other device can honestly show «غير متاح على هذا الجهاز». */

export const RECITATION_STORE_KEY = 'rukn.recitation-playlists.v1';
export const SOURCE_MODES = ['online', 'downloaded'];
export const REPEAT_MODES = ['off', 'all', 'one'];
export const SLEEP_CHOICES = [0, 5, 10, 15, 30, 45, 60, 90];
export const SEEK_STEPS = [5, 10, 15, 30];
export const MAX_PLAYLISTS = 60;
export const MAX_ITEMS = 2000;

let counter = 0;
export function newId(prefix = 'id') {
    counter += 1;
    const rand = Math.random().toString(36).slice(2, 9);
    return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}${rand}`;
}

const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object' || !raw.id) return null;
    const base = {
        id: String(raw.id),
        title: str(raw.title, 300),
        sub: str(raw.sub, 200),
        addedAt: num(raw.addedAt, 0),
    };
    if (raw.kind === 'surah') {
        const surah = Math.round(num(raw.surah, 0));
        if (surah < 1 || surah > 114 || raw.reciterId == null) return null;
        return {
            ...base, kind: 'surah', surah,
            reciterId: raw.reciterId,
            reciterName: str(raw.reciterName, 200),
            rewaya: str(raw.rewaya, 100),
        };
    }
    if (raw.kind === 'local' || raw.kind === 'download') {
        return {
            ...base, kind: raw.kind,
            /* path/url are device-local; absent after a sync round-trip */
            path: str(raw.path, 4096),
            url: raw.kind === 'download' ? str(raw.url, 4096) : '',
            size: Math.max(0, num(raw.size, 0)),
            unavailable: Boolean(raw.unavailable) || !raw.path,
        };
    }
    if (raw.kind === 'external') {
        /* Synced marker for a local/download item from another device. */
        return { ...base, kind: 'external', unavailable: true };
    }
    return null;
}

export function normalizePlaylist(raw) {
    if (!raw || typeof raw !== 'object' || !raw.id) return null;
    const items = (Array.isArray(raw.items) ? raw.items : [])
        .map(normalizeItem).filter(Boolean).slice(0, MAX_ITEMS);
    return {
        id: String(raw.id),
        name: str(raw.name, 120) || 'قائمة تلاوة',
        source: SOURCE_MODES.includes(raw.source) ? raw.source : 'online',
        items,
        createdAt: num(raw.createdAt, 0),
        updatedAt: num(raw.updatedAt, 0),
    };
}

export function normalizeStore(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const playlists = (Array.isArray(src.playlists) ? src.playlists : [])
        .map(normalizePlaylist).filter(Boolean).slice(0, MAX_PLAYLISTS);
    const deleted = {};
    if (src.deleted && typeof src.deleted === 'object') {
        for (const [id, ts] of Object.entries(src.deleted)) {
            if (Number.isFinite(Number(ts))) deleted[String(id)] = Number(ts);
        }
    }
    const last = src.last && typeof src.last === 'object' ? {
        playlistId: str(src.last.playlistId, 100),
        itemId: str(src.last.itemId, 100),
        position: Math.max(0, num(src.last.position, 0)),
        source: SOURCE_MODES.includes(src.last.source) ? src.last.source : 'online',
    } : null;
    return {
        version: 1,
        playlists,
        deleted,
        activeId: playlists.some((p) => p.id === src.activeId)
            ? src.activeId : (playlists[0] ? playlists[0].id : ''),
        last,
    };
}

export function loadStore(storage = globalThis.localStorage) {
    try {
        return normalizeStore(JSON.parse(storage.getItem(RECITATION_STORE_KEY) || 'null'));
    } catch (_) {
        return normalizeStore(null);
    }
}

export function saveStore(store, storage = globalThis.localStorage) {
    const clean = normalizeStore(store);
    try { storage.setItem(RECITATION_STORE_KEY, JSON.stringify(clean)); } catch (_) { /* quota */ }
    return clean;
}

/* ---------------- playlist operations (immutable) ---------------- */

const touch = (p, now) => ({ ...p, updatedAt: now });

export function createPlaylist(store, name, now = Date.now()) {
    const playlist = normalizePlaylist({
        id: newId('pl'), name: name || `قائمة تلاوة ${(store.playlists.length + 1).toLocaleString('ar-EG')}`,
        source: 'online', items: [], createdAt: now, updatedAt: now,
    });
    return {
        store: { ...store, playlists: [...store.playlists, playlist].slice(0, MAX_PLAYLISTS), activeId: playlist.id },
        playlist,
    };
}

export function renamePlaylist(store, id, name, now = Date.now()) {
    return {
        ...store,
        playlists: store.playlists.map((p) => (p.id === id
            ? touch({ ...p, name: str(name, 120) || p.name }, now) : p)),
    };
}

export function deletePlaylist(store, id, now = Date.now()) {
    const playlists = store.playlists.filter((p) => p.id !== id);
    return {
        ...store,
        playlists,
        deleted: { ...store.deleted, [id]: now },
        activeId: store.activeId === id ? (playlists[0] ? playlists[0].id : '') : store.activeId,
    };
}

export function duplicatePlaylist(store, id, now = Date.now()) {
    const src = store.playlists.find((p) => p.id === id);
    if (!src) return { store, playlist: null };
    const playlist = normalizePlaylist({
        ...src,
        id: newId('pl'),
        name: `${src.name} — نسخة`,
        items: src.items.map((item) => ({ ...item, id: newId('it') })),
        createdAt: now, updatedAt: now,
    });
    return {
        store: { ...store, playlists: [...store.playlists, playlist].slice(0, MAX_PLAYLISTS), activeId: playlist.id },
        playlist,
    };
}

export function setPlaylistSource(store, id, source, now = Date.now()) {
    if (!SOURCE_MODES.includes(source)) return store;
    return {
        ...store,
        playlists: store.playlists.map((p) => (p.id === id ? touch({ ...p, source }, now) : p)),
    };
}

export function addItems(store, playlistId, items, now = Date.now()) {
    const clean = (items || []).map(normalizeItem).filter(Boolean);
    if (!clean.length) return store;
    return {
        ...store,
        playlists: store.playlists.map((p) => (p.id === playlistId
            ? touch({ ...p, items: [...p.items, ...clean].slice(0, MAX_ITEMS) }, now) : p)),
    };
}

export function removeItem(store, playlistId, itemId, now = Date.now()) {
    return {
        ...store,
        playlists: store.playlists.map((p) => (p.id === playlistId
            ? touch({ ...p, items: p.items.filter((i) => i.id !== itemId) }, now) : p)),
    };
}

export function moveItem(store, playlistId, itemId, dir, now = Date.now()) {
    return {
        ...store,
        playlists: store.playlists.map((p) => {
            if (p.id !== playlistId) return p;
            const idx = p.items.findIndex((i) => i.id === itemId);
            const next = idx + (dir > 0 ? 1 : -1);
            if (idx < 0 || next < 0 || next >= p.items.length) return p;
            const items = [...p.items];
            [items[idx], items[next]] = [items[next], items[idx]];
            return touch({ ...p, items }, now);
        }),
    };
}

export function patchItem(store, playlistId, itemId, patch, now = Date.now()) {
    return {
        ...store,
        playlists: store.playlists.map((p) => (p.id === playlistId
            ? touch({
                ...p,
                items: p.items.map((i) => (i.id === itemId
                    ? (normalizeItem({ ...i, ...patch, id: i.id, kind: i.kind }) || i) : i)),
            }, now) : p)),
    };
}

/* ---------------- availability / source mode ----------------
 * availability: Map/object itemId -> 'downloaded' | 'online' | 'missing'
 *  downloaded = playable from this device right now
 *  online     = needs the internet (surah not downloaded)
 *  missing    = local file gone / external marker (never playable) */

export function itemAvailability(item, downloadedSurahs) {
    if (!item) return 'missing';
    if (item.kind === 'surah') {
        const key = `${item.reciterId}:${item.surah}`;
        const has = downloadedSurahs instanceof Set
            ? downloadedSurahs.has(key)
            : Boolean(downloadedSurahs && downloadedSurahs[key]);
        return has ? 'downloaded' : 'online';
    }
    if (item.kind === 'local' || item.kind === 'download') {
        return item.path && !item.unavailable ? 'downloaded' : 'missing';
    }
    return 'missing';
}

export function visibleItems(playlist, availabilityOf) {
    if (!playlist) return [];
    if (playlist.source !== 'downloaded') return [...playlist.items];
    return playlist.items.filter((item) => availabilityOf(item) === 'downloaded');
}

export function playableItems(playlist, availabilityOf) {
    return visibleItems(playlist, availabilityOf)
        .filter((item) => availabilityOf(item) !== 'missing');
}

/* ---------------- queue stepping (shuffle / repeat) ----------------
 * order: array of item ids in play order (already source-filtered).
 * Returns the next index into `order`, or -1 when playback should stop.
 * repeat: 'off' | 'all' | 'one'. Manual next ignores repeat-one. */

export function nextIndex({ order, index, repeat = 'off', shuffle = false, manual = false, random = Math.random }) {
    if (!order || !order.length) return -1;
    if (repeat === 'one' && !manual) return index;
    if (shuffle && order.length > 1) {
        let pick = index;
        while (pick === index) pick = Math.floor(random() * order.length);
        return pick;
    }
    if (index < order.length - 1) return index + 1;
    return repeat === 'all' || (manual && repeat === 'one') ? 0 : -1;
}

export function prevIndex({ order, index, repeat = 'off' }) {
    if (!order || !order.length) return -1;
    if (index > 0) return index - 1;
    return repeat === 'all' ? order.length - 1 : 0;
}

/* ---------------- player settings ---------------- */

export function normalizePlayerSettings(settings = {}) {
    const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
    return {
        speed: speeds.includes(Number(settings.mushaf_audio_speed))
            ? Number(settings.mushaf_audio_speed) : 1,
        seekStep: SEEK_STEPS.includes(Number(settings.player_seek_step))
            ? Number(settings.player_seek_step) : 10,
        sleepMinutes: SLEEP_CHOICES.includes(Number(settings.player_sleep_minutes))
            ? Number(settings.player_sleep_minutes) : 0,
        closeToTray: settings.player_close_to_tray !== false,
        background: settings.player_background !== false,
        notifyTrack: settings.player_notify_track === true,
        mediaKeys: settings.player_media_keys !== false,
        repeat: REPEAT_MODES.includes(settings.player_repeat) ? settings.player_repeat : 'off',
        shuffle: settings.player_shuffle === true,
        endBehavior: ['next', 'stop'].includes(settings.player_end_behavior)
            ? settings.player_end_behavior : 'next',
    };
}

/* ---------------- sync: metadata only, never files/paths ---------------- */

export function syncProjection(store) {
    const clean = normalizeStore(store);
    return {
        version: 1,
        playlists: clean.playlists.map((p) => ({
            id: p.id,
            name: p.name,
            source: p.source,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
            items: p.items.map((item) => (item.kind === 'surah'
                ? {
                    id: item.id, kind: 'surah', surah: item.surah,
                    reciterId: item.reciterId, reciterName: item.reciterName,
                    rewaya: item.rewaya, title: item.title, sub: item.sub,
                    addedAt: item.addedAt,
                }
                : {
                    /* title-only marker: no path, no URL, no file bytes */
                    id: item.id, kind: 'external', title: item.title,
                    sub: item.sub, addedAt: item.addedAt,
                })),
        })),
        deleted: { ...clean.deleted },
        last: clean.last ? {
            playlistId: clean.last.playlistId, itemId: clean.last.itemId,
            position: Math.round(clean.last.position), source: clean.last.source,
        } : null,
    };
}

/* Merge two projections (or a projection into a local store shape).
 * Per-playlist last-writer-wins by updatedAt; deletion tombstones win
 * over older copies; a local item that still has its file on THIS
 * device is never downgraded to an external marker by a merge. */
export function mergeRecitation(a, b) {
    const left = normalizeStore(a);
    const right = normalizeStore(b);
    const deleted = { ...left.deleted };
    for (const [id, ts] of Object.entries(right.deleted)) {
        if (!deleted[id] || ts > deleted[id]) deleted[id] = ts;
    }
    const byId = new Map();
    for (const p of [...left.playlists, ...right.playlists]) {
        const prev = byId.get(p.id);
        if (!prev || p.updatedAt >= prev.updatedAt) byId.set(p.id, p);
    }
    /* Preserve device-local file references from either side. */
    const localRefs = new Map();
    for (const p of [...left.playlists, ...right.playlists]) {
        for (const item of p.items) {
            if ((item.kind === 'local' || item.kind === 'download') && item.path) {
                localRefs.set(item.id, item);
            }
        }
    }
    const playlists = [...byId.values()]
        .filter((p) => !(deleted[p.id] && deleted[p.id] >= p.updatedAt))
        .map((p) => ({
            ...p,
            items: p.items.map((item) => {
                const ref = localRefs.get(item.id);
                return ref && item.kind === 'external' ? { ...ref } : item;
            }),
        }))
        .sort((x, y) => x.createdAt - y.createdAt)
        .slice(0, MAX_PLAYLISTS);
    const last = (right.last && left.last)
        ? (playlists.some((p) => p.id === right.last.playlistId) ? right.last : left.last)
        : (right.last || left.last);
    return normalizeStore({
        playlists, deleted, last,
        activeId: playlists.some((p) => p.id === left.activeId)
            ? left.activeId : (playlists[0] ? playlists[0].id : ''),
    });
}

/* Rough size guard so a huge library of playlists cannot blow the
 * 256KB light-sync cap: returns the projection, trimmed oldest-first
 * only if it truly exceeds the budget. */
export function boundedProjection(store, maxBytes = 64 * 1024) {
    let projection = syncProjection(store);
    const size = () => new TextEncoder().encode(JSON.stringify(projection)).length;
    while (size() > maxBytes && projection.playlists.length > 1) {
        projection = { ...projection, playlists: projection.playlists.slice(1) };
    }
    return projection;
}
