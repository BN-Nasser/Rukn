/* Local persistence + YouTube playlist/video import + link verification.
 * No bridge/sync imports: fully unit-testable in Node with an
 * injected fetch. Innertube browse (no API key) with RSS fallback. */

import {
    parseInnertubePlaylist, parsePlaylistRss, makeLesson, MAX_LESSONS,
} from './user-courses-core.js';

/* ---- YouTube playlist / video import ------------------------------ */
/* Desktop: YouTube refuses the rukn:// origin via CORS, so metadata
 * fetches go through the main-process allowlist proxy
 * (electron/ipc/courses.ipc.mjs). Mobile/web use plain fetch. */
export async function courseFetch(url, opts = {}) {
    const proxy = typeof window !== 'undefined' && window.rukn?.courses?.fetchText;
    if (proxy) {
        const out = await proxy({
            url: String(url),
            method: opts.method || 'GET',
            body: opts.body != null ? String(opts.body) : null,
        });
        return {
            ok: out.ok, status: out.status,
            text: async () => out.text,
            json: async () => JSON.parse(out.text),
        };
    }
    return fetch(url, opts);
}

const INNERTUBE_CONTEXT = {
    client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'ar', gl: 'EG' },
};

async function innertubeBrowse(body, fetchImpl) {
    const res = await fetchImpl('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: INNERTUBE_CONTEXT, ...body }),
    });
    if (!res.ok) throw new Error(`يوتيوب رجّع HTTP ${res.status}`);
    return res.json();
}

/* Full playlist items (paginated, capped). Throws an Arabic error the
 * UI can show verbatim; the caller keeps the pasted link as source. */
export async function fetchYouTubePlaylist(playlistId, { fetchImpl = courseFetch } = {}) {
    const id = String(playlistId || '').trim();
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(id)) throw new Error('معرّف قائمة التشغيل مش سليم');
    try {
        let page = parseInnertubePlaylist(await innertubeBrowse({ browseId: `VL${id}` }, fetchImpl));
        const items = [...page.items];
        let guard = 0;
        while (page.continuation && items.length < MAX_LESSONS && guard < 10) {
            guard += 1;
            page = parseInnertubePlaylist(
                await innertubeBrowse({ continuation: page.continuation }, fetchImpl));
            if (!page.items.length) break;
            items.push(...page.items);
        }
        if (items.length) {
            const seen = new Set();
            return {
                title: page.title,
                items: items.filter((i) => !seen.has(i.videoId) && seen.add(i.videoId)).slice(0, MAX_LESSONS),
                source: 'innertube',
            };
        }
        throw new Error('empty');
    } catch (_) {
        /* RSS fallback (public feed, latest items) */
        const res = await fetchImpl(
            `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error('تعذّر جلب محاضرات القائمة — تأكد إنها عامة وإن النت شغال، أو ضيف الروابط يدوياً');
        const parsed = parsePlaylistRss(await res.text());
        if (!parsed.items.length) {
            throw new Error('القائمة فاضية أو خاصة — تأكد إنها عامة، أو ضيف روابط المحاضرات يدوياً');
        }
        return { title: parsed.title, items: parsed.items, source: 'rss' };
    }
}

/* Real title for one pasted video (oEmbed, no key). */
export async function fetchYouTubeVideoTitle(videoId, { fetchImpl = courseFetch } = {}) {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`يوتيوب رجّع HTTP ${res.status}`);
    const json = await res.json();
    return { title: String(json.title || ''), author: String(json.author_name || '') };
}

/* Verify one lesson link for the review screen: YouTube oEmbed is a
 * real existence check (404 = deleted/private). Other https sources
 * get a HEAD/GET probe; opaque/CORS failures stay honestly
 * «unknown» instead of being dressed up as broken or fine. */
export async function verifyLessonLink(lesson, { fetchImpl = courseFetch } = {}) {
    const l = makeLesson(lesson || {});
    if (l.source === 'youtube' && l.videoId) {
        try {
            const { title, author } = await fetchYouTubeVideoTitle(l.videoId, { fetchImpl });
            return { state: 'ok', title, author, message: 'الرابط شغال' };
        } catch (e) {
            return { state: 'broken', title: '', author: '', message: 'الفيديو مش موجود أو خاص على يوتيوب' };
        }
    }
    const url = l.url || (l.telegram ? `https://t.me/${l.telegram}` : '');
    if (!url) return { state: 'broken', title: '', author: '', message: 'مفيش رابط للمحاضرة دي' };
    try {
        const res = await fetchImpl(url, { method: 'GET', redirect: 'follow' });
        if (res.ok || res.status === 405) return { state: 'ok', title: '', author: '', message: 'الرابط شغال' };
        return { state: 'broken', title: '', author: '', message: `المصدر رجّع HTTP ${res.status}` };
    } catch (_) {
        return { state: 'unknown', title: '', author: '', message: 'تعذّر التحقق (شبكة أو حظر متصفح) — جرّب فتح الرابط' };
    }
}


/* ---- local persistence (offline-first) -------------------------- */
export const USER_COURSES_KEY = 'rukn-user-courses-v1';
const NOTIFICATIONS_KEY = 'rukn-user-courses-notifications-v1';
const SEEN_STATUS_KEY = 'rukn-user-courses-seen-status-v1';

const store = {
    get(key, fallback = null) {
        try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
        catch (_) { return fallback; }
    },
    set(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(value));
        } catch (_) { /* quota */ }
    },
};

export function loadUserCourses(storage) {
    let raw = null;
    try {
        const st = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
        raw = st ? JSON.parse(st.getItem(USER_COURSES_KEY) || 'null') : null;
    } catch (_) { raw = null; }
    return {
        people: Array.isArray(raw?.people) ? raw.people : [],
        entries: Array.isArray(raw?.entries) ? raw.entries : [],
    };
}

export function saveUserCourses(state, storage) {
    const clean = {
        people: Array.isArray(state?.people) ? state.people : [],
        entries: Array.isArray(state?.entries) ? state.entries : [],
    };
    try {
        const st = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
        if (st) st.setItem(USER_COURSES_KEY, JSON.stringify(clean));
    } catch (_) { /* quota */ }
    try { window.dispatchEvent(new CustomEvent('rukn:user-courses-changed')); } catch (_) { /* node */ }
    return clean;
}

export function listCourseNotifications() {
    const list = store.get(NOTIFICATIONS_KEY, []);
    return Array.isArray(list) ? list : [];
}
export function saveCourseNotifications(list) {
    store.set(NOTIFICATIONS_KEY, (list || []).slice(0, 50));
}
export function seenEntryStatuses() { return store.get(SEEN_STATUS_KEY, {}) || {}; }
export function saveSeenEntryStatuses(seen) { store.set(SEEN_STATUS_KEY, seen); }

