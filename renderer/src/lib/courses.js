/* Rukn 1.1.10 — Courses: pure catalog + player helpers.
 * Catalog: resources/data/courses.json — people → courses → episodes
 * (episodes are in order, first to last; `order` is authoritative).
 * Sources: 'youtube' | 'soundcloud' | 'telegram'. */

export const COURSE_SOURCES = ['youtube', 'soundcloud', 'telegram'];
export const VIDEO_QUALITIES = ['360', '480', '720', '1080'];

/* Normalize the raw catalog (resources/data/courses.json) into the
 * canonical shape this module validates and the page renders:
 * people → courses → episodes[{ videoId, title, order, duration,
 * source, thumbnail, telegram }]. Raw episodes live under `videos`
 * and use `id`; order = position in the list (first to last). */
export function normalizeCatalog(data) {
    const people = (data?.people || []).map((p) => ({
        id: p.id,
        name: p.name,
        title: p.title || '',
        bio: p.bio || '',
        avatar: p.avatar || '',
        channelUrl: p.channelUrl || '',
        siteUrl: p.siteUrl || '',
        custom: p.custom === true,
        courses: (p.courses || []).map((c) => ({
            id: c.id,
            title: c.title,
            source: c.source || 'youtube',
            description: c.description || '',
            playlistId: c.playlistId || '',
            playlistUrl: c.playlistUrl || '',
            thumbnail: c.thumbnail || '',
            /* Rukn 1.1.11: bundled cover file (resources/courses-covers/…),
             * downloaded at build time — renders offline, always. */
            coverFile: c.coverFile || '',
            custom: c.custom === true,
            episodes: (c.videos || c.episodes || []).map((e, i) => ({
                videoId: String(e.videoId || e.id || ''),
                title: e.title || '',
                order: typeof e.order === 'number' ? e.order : i + 1,
                duration: typeof e.duration === 'number' ? e.duration : null,
                source: e.source || c.source || 'youtube',
                thumbnail: e.thumbnail || c.thumbnail || '',
                telegram: e.telegram || null,
            })),
        })),
    }));
    return { version: data?.version || 1, people };
}

export function validateCoursesCatalog(data) {
    const errors = [];
    if (!data || typeof data !== 'object') return ['catalog is not an object'];
    if (!Array.isArray(data.people) || !data.people.length) return ['catalog has no people'];
    const personIds = new Set();
    const courseIds = new Set();
    const episodeIds = new Set();
    for (const p of data.people) {
        if (!p.id || typeof p.id !== 'string') errors.push('person without id');
        else if (personIds.has(p.id)) errors.push('duplicate person id: ' + p.id);
        else personIds.add(p.id);
        if (!p.name) errors.push('person ' + (p.id || '?') + ' without name');
        if (!Array.isArray(p.courses)) { errors.push('person ' + p.id + ' without courses'); continue; }
        for (const c of p.courses) {
            if (!c.id || typeof c.id !== 'string') errors.push('course without id in ' + p.id);
            else {
                const key = p.id + ':' + c.id;
                if (courseIds.has(key)) errors.push('duplicate course id: ' + key);
                else courseIds.add(key);
            }
            if (!c.title) errors.push('course ' + (c.id || '?') + ' without title');
            if (!Array.isArray(c.episodes) || !c.episodes.length) errors.push('course ' + c.id + ' without episodes');
            for (const e of c.episodes || []) {
                if (!e.videoId || typeof e.videoId !== 'string') errors.push('episode without videoId in ' + c.id);
                else {
                    const ek = p.id + ':' + c.id + ':' + e.videoId;
                    if (episodeIds.has(ek)) errors.push('duplicate episode: ' + ek);
                    else episodeIds.add(ek);
                }
                if (!e.title) errors.push('episode ' + (e.videoId || '?') + ' without title');
                if (!COURSE_SOURCES.includes(e.source)) errors.push('episode ' + e.videoId + ' bad source: ' + e.source);
            }
        }
    }
    return errors;
}

export function personById(data, personId) {
    return (data?.people || []).find((p) => p.id === personId) || null;
}

export function courseById(data, personId, courseId) {
    const p = personById(data, personId);
    return p ? (p.courses || []).find((c) => c.id === courseId) || null : null;
}

export function episodeById(data, personId, courseId, videoId) {
    const c = courseById(data, personId, courseId);
    return c ? (c.episodes || []).find((e) => e.videoId === videoId) || null : null;
}

/* Episodes in order, first to last (order field wins, array order is fallback). */
export function sortedEpisodes(course) {
    return [...(course?.episodes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function courseEpisodeCount(course) {
    return (course?.episodes || []).length;
}

export function personCourseCount(person) {
    return (person?.courses || []).length;
}

export function personEpisodeCount(person) {
    return (person?.courses || []).reduce((n, c) => n + courseEpisodeCount(c), 0);
}

export function searchCourses(data, query) {
    const q = (query || '').trim();
    if (!q) return [];
    const norm = (s) => String(s || '').toLowerCase();
    const hits = [];
    for (const p of data?.people || []) {
        for (const c of p.courses || []) {
            for (const e of c.episodes || []) {
                if (norm(e.title).includes(norm(q)) || norm(c.title).includes(norm(q)) || norm(p.name).includes(norm(q))) {
                    hits.push({ person: p, course: c, episode: e });
                }
            }
        }
    }
    return hits;
}

/* Merge the user-added overlay (courses-user.json) into the bundled catalog. */
export function mergeUserCourses(data, userCatalog) {
    if (!userCatalog || !Array.isArray(userCatalog.people)) return data;
    const merged = JSON.parse(JSON.stringify(data || { people: [] }));
    for (const up of userCatalog.people) {
        const existing = merged.people.find((p) => p.id === up.id);
        if (existing) {
            for (const uc of up.courses || []) {
                if (!existing.courses.some((c) => c.id === uc.id)) existing.courses.push(uc);
            }
        } else if (up.name) {
            merged.people.push({ ...up, custom: true });
        }
    }
    return merged;
}

/* ---- playlist URL parsing (add-course flow, no API key) ---- */
export function parsePlaylistUrl(input) {
    const raw = String(input || '').trim();
    if (!raw) return null;
    const m = raw.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
    if (m) return m[1];
    if (/^(PL|UU|RD|OLAK)[A-Za-z0-9_-]{10,}$/.test(raw)) return raw;
    return null;
}

/* ---- player URLs ---- */
export function youtubeEmbedUrl(videoId) {
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
}

export function soundcloudEmbedUrl(trackId) {
    return `https://w.soundcloud.com/player/?url=${encodeURIComponent('https://api.soundcloud.com/tracks/' + trackId)}&color=%23c9a227&auto_play=true&hide_related=true&show_comments=false&show_user=false&show_reposts=false&show_teaser=false&visual=true`;
}

export function telegramEmbedUrl(postPath) {
    return `https://t.me/${postPath}?embed=1`;
}

export function openOriginalUrl(episode) {
    if (!episode) return null;
    if (episode.source === 'youtube') return `https://www.youtube.com/watch?v=${episode.videoId}`;
    if (episode.source === 'soundcloud') return `https://soundcloud.com/tracks/${episode.videoId}`;
    if (episode.source === 'telegram') return `https://t.me/${episode.videoId}`;
    return null;
}

export function openOriginalLabel(episode) {
    if (!episode) return 'فتح في…';
    if (episode.source === 'youtube') return 'فتح في يوتيوب';
    if (episode.source === 'soundcloud') return 'فتح في ساوند كلاود';
    if (episode.source === 'telegram') return 'فتح في تيليجرام';
    return 'فتح في…';
}

export function formatDuration(seconds) {
    if (typeof seconds !== 'number' || !isFinite(seconds) || seconds <= 0) return '';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/* ---- Rukn 1.1.11: watched tracking + episode view mode (pure) ---- */

/** Episode view mode: 'list' (one below the other) or 'grid' (cards). */
export const EPISODE_VIEW_MODES = ['list', 'grid'];
export function normalizeViewMode(value) {
    const v = String(value || '').trim().toLowerCase();
    return v === 'grid' ? 'grid' : 'list';
}

/** Watched-state key for one episode: 'personId:courseId:videoId'. */
export function watchedKey(personId, courseId, videoId) {
    return `${personId}:${courseId}:${videoId}`;
}

/** Normalize a watched map ({ key: timestamp }) from disk. */
export function normalizeWatched(raw) {
    const out = {};
    const src = raw && typeof raw === 'object' ? raw : {};
    for (const [k, v] of Object.entries(src)) {
        if (typeof k === 'string' && k && Number.isFinite(Number(v))) out[k] = Number(v);
    }
    return out;
}

export function isEpisodeWatched(watched, personId, courseId, videoId) {
    const w = normalizeWatched(watched);
    return Boolean(w[watchedKey(personId, courseId, videoId)]);
}

/** How many episodes of a course are watched. */
export function countWatched(watched, personId, courseId, episodes) {
    const w = normalizeWatched(watched);
    let n = 0;
    for (const e of episodes || []) {
        if (w[watchedKey(personId, courseId, e.videoId)]) n++;
    }
    return n;
}

/** Course progress: { done, total, pct } (pct 0–100). */
export function courseProgress(watched, personId, course) {
    const episodes = course?.episodes || [];
    const total = episodes.length;
    const done = countWatched(watched, personId, course?.id, episodes);
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

/** Person progress across all their courses: { done, total, pct }. */
export function personProgress(watched, person) {
    let done = 0;
    let total = 0;
    for (const c of person?.courses || []) {
        const p = courseProgress(watched, person.id, c);
        done += p.done;
        total += p.total;
    }
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

/* Avatar URL for a person. Bundled avatars ship in the app package
 * (altaqwaa://courses/…); a user-added person may have a remote URL. */
export function personAvatarUrl(person) {
    const a = String(person?.avatar || '').trim();
    if (!a) return '';
    if (/^https?:\/\//i.test(a)) return a;
    if (a.startsWith('courses-avatars/')) return 'altaqwaa://courses/' + a.slice('courses-avatars/'.length);
    if (a.startsWith('altaqwaa://')) return a;
    return '';
}

/* Cover image URL for a course folder. Bundled covers ship in the app
 * package (altaqwaa://courses-covers/…) and render offline; a
 * user-added course without a bundled cover falls back to its remote
 * thumbnail URL (may fail offline — the card then shows the gold
 * folder icon). */
export function courseCoverUrl(course) {
    const f = String(course?.coverFile || '').trim();
    if (f.startsWith('courses-covers/')) return 'altaqwaa://courses-covers/' + f.slice('courses-covers/'.length);
    if (f.startsWith('altaqwaa://')) return f;
    const t = String(course?.thumbnail || '').trim();
    if (/^https?:\/\//i.test(t)) return t;
    return '';
}

/* Downloaded episode file URL — served by the altaqwaa://courses-dl
 * protocol host (USER_DATA_DIR/courses/downloads/…). */
export function localCourseFileUrl(personId, courseId, fileName) {
    return 'altaqwaa://courses-dl/' + [personId, courseId, fileName].map(encodeURIComponent).join('/');
}
