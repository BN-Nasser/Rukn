/* Courses catalog — pure helpers (no bridge, no DOM).
 *
 * Data shape (resources/data/courses.json):
 *   { people: [{ id, name, title, bio, avatar, channelUrl,
 *     courses: [{ id, title, playlistId, playlistUrl, thumbnail, coverFile,
 *       videos: [{ id, title, videoId, thumbnail, source?, telegram? }] }] }] }
 *
 * Playback is honest about where a lesson lives: most lessons are on
 * YouTube, but some are SoundCloud/Telegram audio — those never get a
 * fabricated YouTube URL. When the future Tuneget download stage saves a
 * lesson locally it records { [videoKey]: localFilePath } under
 * LOCAL_INDEX_KEY in storage; resolveLocalFile() then flips that lesson to
 * local-first playback («محفوظة على الجهاز») with no other code change. */

export const LOCAL_INDEX_KEY = 'rukn-course-local-v1';

const asArray = (v) => (Array.isArray(v) ? v : []);
const asText = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/* Arabic-insensitive matching: strip diacritics/tatweel, unify alef forms,
 * ta marbuta, alif maqsura and hamza carriers — same spirit as the library
 * search normalizer, kept local so this module stays dependency-free. */
export function normalizeCourseText(value) {
    return asText(value)
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

export const arabicNum = (n) => String(n ?? 0).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/* Initials for the avatar medallion (avatar files may not resolve in every
 * build, so the UI never renders a possibly-broken <img> for a person).
 * Drops honorifics like «م.» / «د.» / «الشيخ» so «م. أيمن عبد الرحيم» → «أع». */
export function personInitials(name) {
    const words = asText(name)
        .replace(/[.«»"']/g, ' ')
        .split(/\s+/)
        .filter((w) => w && !['الشيخ', 'الدكتور', 'الأستاذ', 'المهندس'].includes(w));
    return words.slice(0, 2).map((w) => w[0]).join('') || '؟';
}

export function normalizeCatalog(raw) {
    const people = asArray(raw && raw.people).map((person) => {
        const courses = asArray(person && person.courses).map((course) => {
            const videos = asArray(course && course.videos).map((video) => ({ ...(video || {}) }));
            return { ...(course || {}), videos, videoCount: videos.length };
        });
        return {
            ...(person || {}),
            courses,
            courseCount: courses.length,
            videoCount: courses.reduce((sum, c) => sum + c.videoCount, 0),
        };
    });
    const courseCount = people.reduce((sum, p) => sum + p.courseCount, 0);
    const videoCount = people.reduce((sum, p) => sum + p.videoCount, 0);
    return {
        people,
        totals: {
            people: people.length,
            courses: courseCount,
            videos: videoCount,
            personCount: people.length,
            courseCount,
            videoCount,
        },
    };
}

/* Matches person names, course titles and video titles.
 * Returns { people: [{person}], courses: [{person, course}],
 *           videos: [{person, course, video}] } — empty query → all empty. */
export function searchCatalog(catalog, query) {
    const empty = { people: [], courses: [], videos: [] };
    const q = normalizeCourseText(query);
    if (!q || !catalog) return empty;
    const out = { people: [], courses: [], videos: [] };
    for (const person of asArray(catalog.people)) {
        if (normalizeCourseText(person.name).includes(q) || normalizeCourseText(person.title).includes(q)) {
            out.people.push({ person });
        }
        for (const course of asArray(person.courses)) {
            if (normalizeCourseText(course.title).includes(q)) out.courses.push({ person, course });
            for (const video of asArray(course.videos)) {
                if (normalizeCourseText(video.title).includes(q)) out.videos.push({ person, course, video });
            }
        }
    }
    return out;
}

export function findPerson(catalog, personId) {
    if (!catalog || personId == null) return null;
    return asArray(catalog.people).find((p) => String(p.id) === String(personId)) || null;
}

/* findCourse(catalog, personId, courseId) — or findCourse(catalog, courseId)
 * to search every person. Returns { person, course } or null. */
export function findCourse(catalog, personId, courseId) {
    if (!catalog || personId == null) return null;
    const people = courseId == null
        ? asArray(catalog.people)
        : [findPerson(catalog, personId)].filter(Boolean);
    const wanted = courseId == null ? personId : courseId;
    for (const person of people) {
        const course = asArray(person.courses).find((c) => String(c.id) === String(wanted));
        if (course) return { person, course };
    }
    return null;
}

/* One lesson as the UI plays it. `source` is 'youtube' unless the data says
 * otherwise (soundcloud/telegram); only YouTube lessons get a youtubeUrl.
 * Non-YouTube lessons point at their real home: the Telegram post when the
 * data carries one, else the course's own page. */
export function videoModel(person, course, video) {
    const p = person || {};
    const c = course || {};
    const v = video || {};
    const videoId = v.videoId || v.id || '';
    const source = asText(v.source || 'youtube').toLowerCase() || 'youtube';
    const isYoutube = source === 'youtube';
    const telegramUrl = v.telegram ? 'https://t.me/' + String(v.telegram).replace(/^\/+/, '') : null;
    const youtubeUrl = isYoutube && videoId
        ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId)
        : null;
    return {
        key: `${p.id}/${c.id}/${videoId}`,
        personId: p.id,
        courseId: c.id,
        videoId,
        title: v.title || '',
        thumbnail: v.thumbnail || c.thumbnail || null,
        source,
        youtubeUrl,
        sourceUrl: youtubeUrl || telegramUrl || c.playlistUrl || p.channelUrl || null,
        localFile: null,
        downloadState: 'none',
    };
}

/* Local-first hook: if the local index (written by the future Tuneget
 * download stage) has a file for this lesson, mark it downloaded so the UI
 * plays it from disk and badges it «محفوظة على الجهاز». Index values may be
 * a path string or { file | path | localFile }. */
export function resolveLocalFile(model, localIndex) {
    if (!model || !localIndex || typeof localIndex !== 'object') return model;
    const entry = localIndex[model.key];
    const localFile = typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object'
            ? entry.file || entry.path || entry.localFile || null
            : null;
    if (!localFile) return model;
    return { ...model, localFile, downloadState: 'downloaded' };
}

/* Reads the local-download index from a localStorage-like storage
 * (defaults to globalThis.localStorage). Corrupt/missing/wrong-shaped data
 * yields {} — the catalog must never break because of a bad index. */
export function loadLocalIndex(storage) {
    try {
        const store = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
        if (!store || typeof store.getItem !== 'function') return {};
        const raw = store.getItem(LOCAL_INDEX_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed;
    } catch (_) {
        return {};
    }
}
