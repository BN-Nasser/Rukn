/* Rukn user courses & playlists — pure logic (no IO, fully unit-tested).
 *
 * Same free-hybrid contract as user books (books-core.js):
 *  - A private course/playlist lives only on the user's device (plus
 *    their own backup/Drive sync metadata). Nobody else can see it.
 *  - Sharing puts it in `pending`: visible to everyone ONLY after the
 *    owner (Mohamed) approves it in the review queue. The owner may
 *    retitle / recategorise / reassign it to a person while approving,
 *    or reject it with a reason the contributor is notified about.
 *  - The owner adding a sheikh/person + course publishes immediately
 *    (status `approved`, origin `owner`) — no queue for the owner.
 *  - Server enforcement (when Supabase is configured) is RLS +
 *    rukn_moderators, exactly like books; the local «owner mode» flag
 *    only reveals admin tools on the owner's device and grants zero
 *    server power. With no backend, sharing records `pending` locally
 *    and the UI says publishing needs the one-time setup — no fake
 *    server, upload, or approval is ever claimed.
 *
 * Status machine:
 *   private --submit--> pending --approve--> approved
 *      ^                   |                     |
 *      +---- withdraw -----+---- withdraw -------+
 *   pending --reject--> rejected --resubmit--> pending
 *   owner create --------------------------> approved
 */

import { normalizeCatalog } from './courses.js';
import { COVER_COLORS, coverOf, httpsUrl } from './books-core.js';

export { COVER_COLORS, coverOf, httpsUrl };

export const ENTRY_KINDS = ['course', 'playlist'];
export const KIND_LABELS = { course: 'دورة', playlist: 'قائمة تشغيل' };
/* The course/playlist distinction, in the user's words — one source
 * of truth for every screen that explains it:
 *  - دورة: ONE ready playlist link; the program fetches ALL its
 *    videos automatically, then extra lessons from another source
 *    may be added at any position during review.
 *  - قائمة تشغيل: no ready playlist — the user picks every video
 *    link individually, from anywhere, and collects them. */
export const KIND_GUIDES = {
    course: {
        label: 'دورة',
        tagline: 'رابط قائمة جاهزة واحد — والبرنامج بيجيب كل فيديوهاتها لوحده',
        how: 'الصق رابط قائمة تشغيل يوتيوب جاهزة واحدة بس، والبرنامج هيجلب كل محاضراتها تلقائيًا بترتيبها. بعدها راجع: عدّل الأسماء، رتّب، واحذف، وضيف أي محاضرة ناقصة أو إضافية من مصدر تاني في المكان اللي تختاره.',
        sourceLabel: 'رابط قائمة الدورة الجاهزة (رابط واحد) *',
        sourcePlaceholder: 'https://www.youtube.com/playlist?list=…',
        fetchLabel: 'اجلب كل محاضرات الدورة',
    },
    playlist: {
        label: 'قائمة تشغيل',
        tagline: 'انت اللي بتجمعها — فيديو فيديو، كل واحد برابطه',
        how: 'مفيش قائمة جاهزة هنا: اختر كل فيديو بنفسك والصق رابطه لوحده، من أي مكان (يوتيوب، تيليجرام، موقع الشيخ…). كل رابط بيضيف محاضرة واحدة، وبعدها رتّبهم وعدّل أسماءهم بحرية.',
        sourceLabel: 'رابط فيديو واحد تضيفه للقائمة',
        sourcePlaceholder: 'https://www.youtube.com/watch?v=…',
        fetchLabel: 'ضيف الفيديو ده',
    },
};
export const ENTRY_CATEGORIES = [
    'قرآن وتفسير', 'حديث', 'فقه', 'عقيدة', 'سيرة وتاريخ', 'أذكار وأدعية',
    'تزكية وأخلاق', 'لغة عربية', 'أسرة وتربية', 'أطفال', 'أخرى',
];
export const ENTRY_STATUSES = ['private', 'pending', 'approved', 'rejected'];
export const ENTRY_STATUS_LABELS = {
    private: 'خاص بيّا',
    pending: 'قيد مراجعة المالك',
    approved: 'منشور في البرنامج',
    rejected: 'مرفوض',
};
export const MAX_LESSONS = 1000;
export const MAX_SOURCE_URLS = 20;

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v, max) => String(v ?? '').trim().slice(0, max);
const asArray = (v) => (Array.isArray(v) ? v : []);

let seq = 0;
export function newEntryId(now = Date.now()) {
    seq = (seq + 1) % 46656;
    return `uc-${now.toString(36)}-${seq.toString(36).padStart(3, '0')}-${Math.random().toString(36).slice(2, 8)}`;
}
export function newPersonId(name = '', now = Date.now()) {
    const slug = clean(name, 60).toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return `person-${slug || 'sheikh'}-${now.toString(36)}`;
}

/* ---- source URL parsing -------------------------------------------
 * Accepts what people actually paste: a YouTube playlist, a YouTube
 * video, a video INSIDE a playlist (watch?v=…&list=… — detected so the
 * UI can offer importing the rest of the playlist), youtu.be/shorts/
 * live links, Telegram posts/channels, SoundCloud, and sheikh-site
 * audio pages (any https URL). Never fabricates a YouTube URL for a
 * non-YouTube source. */
const YT_ID = /^[A-Za-z0-9_-]{6,20}$/;
const YT_LIST = /^[A-Za-z0-9_-]{10,64}$/;

export function parseSourceUrl(raw) {
    const text = clean(raw, 2000);
    const bad = (error) => ({
        ok: false, error, source: '', videoId: '', playlistId: '', index: null,
        isVideoInPlaylist: false, canonicalUrl: '', playlistUrl: '',
    });
    if (!text) return bad('حط رابط المصدر الأول');
    let url;
    try { url = new URL(text); } catch (_) { return bad('الرابط مش سليم — انسخه كامل من المتصفح'); }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return bad('الرابط لازم يبدأ بـ https');
    }
    const host = url.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    const list = url.searchParams.get('list') || '';
    const playlistId = YT_LIST.test(list) ? list : '';
    const indexRaw = Number(url.searchParams.get('index'));
    const index = Number.isInteger(indexRaw) && indexRaw > 0 ? indexRaw : null;

    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
        let videoId = '';
        if (host === 'youtu.be') videoId = url.pathname.split('/').filter(Boolean)[0] || '';
        else if (url.pathname === '/watch') videoId = url.searchParams.get('v') || '';
        else {
            const m = url.pathname.match(/^\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]+)/);
            if (m) videoId = m[1];
        }
        if (videoId && !YT_ID.test(videoId)) videoId = '';
        if (!videoId && !playlistId) return bad('رابط يوتيوب ده مش لفيديو ولا لقائمة تشغيل');
        return {
            ok: true, error: '', source: 'youtube', videoId, playlistId, index,
            isVideoInPlaylist: Boolean(videoId && playlistId),
            canonicalUrl: videoId
                ? `https://www.youtube.com/watch?v=${videoId}${playlistId ? `&list=${playlistId}` : ''}`
                : `https://www.youtube.com/playlist?list=${playlistId}`,
            playlistUrl: playlistId ? `https://www.youtube.com/playlist?list=${playlistId}` : '',
        };
    }
    if (host === 't.me' || host === 'telegram.me') {
        const path = url.pathname.replace(/^\/+/, '');
        if (!path) return bad('رابط تيليجرام ناقص اسم القناة أو المنشور');
        return {
            ok: true, error: '', source: 'telegram', videoId: '', playlistId: '', index: null,
            isVideoInPlaylist: false, canonicalUrl: `https://t.me/${path}`, playlistUrl: '',
            telegram: path,
        };
    }
    if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
        return {
            ok: true, error: '', source: 'soundcloud', videoId: '', playlistId: '', index: null,
            isVideoInPlaylist: false, canonicalUrl: url.toString(), playlistUrl: '',
        };
    }
    /* Sheikh-site audio / any other https page: kept as-is, labelled
     * honestly as an external source (never dressed up as YouTube). */
    return {
        ok: true, error: '', source: 'site', videoId: '', playlistId: '', index: null,
        isVideoInPlaylist: false, canonicalUrl: url.toString(), playlistUrl: '',
    };
}

export const youtubeThumb = (videoId) => (YT_ID.test(videoId || '')
    ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');

/* One lesson record in the catalog's video shape. */
export function makeLesson({ title = '', videoId = '', source = 'youtube', url = '', telegram = '', thumbnail = '', duration = '' } = {}) {
    const vid = YT_ID.test(videoId || '') ? videoId : '';
    return {
        id: vid || clean(url, 300) || clean(title, 160),
        title: clean(title, 240) || 'محاضرة بدون عنوان',
        videoId: vid,
        source: ['youtube', 'telegram', 'soundcloud', 'site'].includes(source) ? source : 'site',
        thumbnail: httpsUrl(thumbnail) || youtubeThumb(vid),
        ...(clean(duration, 20) ? { duration: clean(duration, 20) } : {}),
        ...(telegram ? { telegram: clean(telegram, 200) } : {}),
        ...(url && source !== 'youtube' ? { url: httpsUrl(url) || clean(url, 500) } : {}),
    };
}

export function dedupeLessons(lessons) {
    const seen = new Set();
    const out = [];
    for (const lesson of asArray(lessons)) {
        const l = makeLesson(lesson || {});
        const key = l.videoId || l.url || l.telegram || l.title;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(l);
        if (out.length >= MAX_LESSONS) break;
    }
    return out;
}

/* Lessons implied by a single pasted URL before any playlist fetch:
 * a lone video/post becomes one lesson; a bare playlist becomes none
 * (the UI fetches its items, or keeps the playlist link as source). */
export function lessonsFromSource(parsed, title = '') {
    if (!parsed || !parsed.ok) return [];
    if (parsed.source === 'youtube' && parsed.videoId) {
        return [makeLesson({ title: title || 'محاضرة', videoId: parsed.videoId })];
    }
    if (parsed.source === 'telegram') {
        return [makeLesson({ title: title || 'منشور تيليجرام', source: 'telegram', telegram: parsed.telegram, url: parsed.canonicalUrl })];
    }
    if (parsed.source === 'soundcloud' || parsed.source === 'site') {
        return [makeLesson({ title: title || 'محاضرة صوتية', source: parsed.source, url: parsed.canonicalUrl })];
    }
    return [];
}

/* Playlist picker selection: all / a 1-based inclusive range / an
 * explicit id set. Order is always playlist order. */
export function selectPlaylistItems(items, { mode = 'all', from = 1, to = null, ids = null } = {}) {
    const list = asArray(items);
    if (mode === 'ids') {
        const wanted = new Set(asArray(ids).map(String));
        return list.filter((it) => wanted.has(String(it.videoId || it.id)));
    }
    if (mode === 'range') {
        const start = Math.max(1, Number(from) || 1);
        const end = Math.min(list.length, Number(to) || list.length);
        if (end < start) return [];
        return list.slice(start - 1, end);
    }
    return [...list];
}

/* Does this pasted link fit the chosen kind? A course is built from
 * ONE ready playlist link (a video-inside-a-playlist link counts —
 * its playlist is fetched whole); a playlist is built video by
 * video, so a bare playlist link is refused there with the reason.
 * Returns { ok, parsed, error } — the UI shows `error` verbatim. */
export function classifyKindSource(kind, rawUrl) {
    const parsed = parseSourceUrl(rawUrl);
    if (!parsed.ok) return { ok: false, parsed, error: parsed.error };
    if (kind === 'course') {
        if (!parsed.playlistId) {
            return {
                ok: false, parsed,
                error: 'الدورة بتتبني من رابط قائمة تشغيل جاهزة واحد — الرابط ده لفيديو لوحده. لو عايز تجمع فيديوهات بنفسك اختر «قائمة تشغيل»، ولو الفيديو ده جزء من دورة هات رابط قائمتها.',
            };
        }
        return { ok: true, parsed, error: '' };
    }
    if (parsed.playlistId && !parsed.videoId) {
        return {
            ok: false, parsed,
            error: 'ده رابط قائمة جاهزة كاملة — دي «دورة» والبرنامج بيجيب كل فيديوهاتها لوحده. قائمة التشغيل بتتجمع فيديو فيديو: الصق رابط كل فيديو لوحده، أو بدّل النوع لـ«دورة».',
        };
    }
    return { ok: true, parsed, error: '' };
}

/* A course fetch brings ALL playlist videos in playlist order.
 * Lessons the user already added from another source (extras whose
 * key is not in the fetched set) survive after them, and a title the
 * user already renamed during review is never overwritten. */
export function mergeFetchedCourseLessons(existing, fetched) {
    const before = dedupeLessons(existing);
    const fresh = dedupeLessons(fetched);
    const keyOf = (l) => l.videoId || l.url || l.telegram || l.title;
    const beforeByKey = new Map(before.map((l) => [keyOf(l), l]));
    const fetchedKeys = new Set(fresh.map(keyOf));
    const merged = fresh.map((l) => {
        const old = beforeByKey.get(keyOf(l));
        return old && old.title !== l.title ? { ...l, title: old.title } : l;
    });
    for (const l of before) if (!fetchedKeys.has(keyOf(l))) merged.push(l);
    return merged.slice(0, MAX_LESSONS);
}

/* ---- lesson review editor ops (full freedom before save) ----------
 * Pure list transforms behind the review screen: rename any lesson,
 * reorder by drag (moveLesson) or numeric position (setLessonPosition,
 * 1-based), delete, and insert a missing lesson at any chosen
 * position. All clamp safely and never mutate the input. */
export function renameLesson(lessons, index, title) {
    return asArray(lessons).map((l, i) => (i === index
        ? { ...makeLesson(l), title: clean(title, 240) || makeLesson(l).title }
        : makeLesson(l)));
}

export function moveLesson(lessons, from, to) {
    const list = asArray(lessons).map((l) => makeLesson(l));
    if (from < 0 || from >= list.length) return list;
    const target = Math.max(0, Math.min(list.length - 1, Number(to) || 0));
    const [item] = list.splice(from, 1);
    list.splice(target, 0, item);
    return list;
}

/* Numeric position as the user types it: 1 = first lesson. */
export function setLessonPosition(lessons, index, position1Based) {
    const list = asArray(lessons);
    const target = Math.max(1, Math.min(list.length, Number(position1Based) || index + 1)) - 1;
    return moveLesson(list, index, target);
}

export function removeLesson(lessons, index) {
    return asArray(lessons).filter((_, i) => i !== index).map((l) => makeLesson(l));
}

/* Insert at a 1-based position (1 = before everything,
 * length+1 = append). Dedupes against the existing lessons. */
export function insertLessonAt(lessons, lesson, position1Based) {
    const list = asArray(lessons).map((l) => makeLesson(l));
    const item = makeLesson(lesson || {});
    const key = item.videoId || item.url || item.telegram || item.title;
    if (list.some((l) => (l.videoId || l.url || l.telegram || l.title) === key)) return list;
    const at = Math.max(0, Math.min(list.length, (Number(position1Based) || list.length + 1) - 1));
    list.splice(at, 0, item);
    return list.slice(0, MAX_LESSONS);
}

/* Insert a BLOCK of lessons (e.g. some/all imported from another
 * playlist or post) at a 1-based position, preserving their order
 * and skipping duplicates of lessons already present. */
export function insertLessonsAt(lessons, block, position1Based) {
    const list = asArray(lessons).map((l) => makeLesson(l));
    const keys = new Set(list.map((l) => l.videoId || l.url || l.telegram || l.title));
    const fresh = [];
    for (const raw of asArray(block)) {
        const item = makeLesson(raw || {});
        const key = item.videoId || item.url || item.telegram || item.title;
        if (keys.has(key)) continue;
        keys.add(key);
        fresh.push(item);
    }
    const at = Math.max(0, Math.min(list.length, (Number(position1Based) || list.length + 1) - 1));
    list.splice(at, 0, ...fresh);
    return list.slice(0, MAX_LESSONS);
}

/* Offline shape check for the review screen's verify badges; the
 * store adds the real network probe on top of this. */
export function lessonLinkState(lesson) {
    const l = makeLesson(lesson || {});
    if (l.source === 'youtube') return l.videoId ? 'unchecked' : 'broken';
    if (l.source === 'telegram') return l.telegram || l.url ? 'unchecked' : 'broken';
    return l.url && httpsUrl(l.url) ? 'unchecked' : 'broken';
}

export const VERIFY_LABELS = {
    ok: 'الرابط شغال ✓',
    broken: 'رابط تالف ✕',
    unknown: 'تعذّر التحقق',
    unchecked: 'لسه ما اتفحصش',
};

/* ---- people (owner-added sheikhs) --------------------------------- */
export function validatePersonMeta(meta = {}) {
    const errors = [];
    if (!clean(meta.name, 120)) errors.push('اسم الشيخ / الشخص مطلوب');
    return { ok: errors.length === 0, errors };
}

export function createPerson(meta = {}, { now = new Date(), id = null } = {}) {
    const v = validatePersonMeta(meta);
    if (!v.ok) { const e = new Error(v.errors[0]); e.code = 'invalid'; e.errors = v.errors; throw e; }
    const ts = now.toISOString();
    return {
        id: id || clean(meta.id, 120) || newPersonId(meta.name, now.getTime()),
        name: clean(meta.name, 120),
        title: clean(meta.title, 160),
        bio: cleanLong(meta.bio, 2000),
        avatar: httpsUrl(meta.avatar),
        channelUrl: httpsUrl(meta.channelUrl),
        coverColor: coverOf(meta.coverColor)[0],
        origin: 'owner',
        order: Number.isFinite(Number(meta.order)) ? Number(meta.order) : 0,
        createdAt: ts, updatedAt: ts,
    };
}

export function editPerson(person, patch = {}, { now = new Date() } = {}) {
    if (!person) throw new Error('الشخص مش موجود');
    const next = createPerson({ ...person, ...patch, id: person.id }, { now, id: person.id });
    return { ...next, createdAt: person.createdAt || next.createdAt };
}

/* ---- entries (course / playlist) ---------------------------------- */
export function validateEntryMeta(meta = {}, { share = false } = {}) {
    const errors = [];
    if (!clean(meta.title, 180)) errors.push('العنوان مطلوب');
    const urls = asArray(meta.sourceUrls).map((u) => clean(u, 2000)).filter(Boolean);
    if (!urls.length && !asArray(meta.lessons).length) {
        errors.push('حط رابط مصدر واحد على الأقل (يوتيوب / تيليجرام / موقع الشيخ)');
    }
    if (urls.length > MAX_SOURCE_URLS) errors.push(`أقصى عدد روابط ${MAX_SOURCE_URLS}`);
    for (const u of urls) {
        const parsed = parseSourceUrl(u);
        if (!parsed.ok) { errors.push(parsed.error); break; }
    }
    if (asArray(meta.lessons).length > MAX_LESSONS) errors.push(`أقصى عدد محاضرات ${MAX_LESSONS}`);
    if (share && meta.rightsConfirmed !== true) {
        errors.push('لازم تأكد إن المحتوى متاح للنشر والمشاركة مجاناً');
    }
    return { ok: errors.length === 0, errors };
}

/* owner=true publishes immediately; visibility 'community' queues for
 * owner approval; anything else stays private to the contributor. */
export function createEntry(meta = {}, { now = new Date(), id = null, owner = false } = {}) {
    const share = !owner && meta.visibility === 'community';
    const v = validateEntryMeta(meta, { share });
    if (!v.ok) { const e = new Error(v.errors[0]); e.code = 'invalid'; e.errors = v.errors; throw e; }
    const ts = now.toISOString();
    const sourceUrls = asArray(meta.sourceUrls).map((u) => parseSourceUrl(u).canonicalUrl).filter(Boolean);
    const first = sourceUrls.length ? parseSourceUrl(sourceUrls[0]) : null;
    let lessons = dedupeLessons(meta.lessons);
    if (!lessons.length) {
        for (const u of sourceUrls) lessons = dedupeLessons([...lessons, ...lessonsFromSource(parseSourceUrl(u), meta.title)]);
    }
    return {
        id: id || clean(meta.id, 120) || newEntryId(now.getTime()),
        kind: ENTRY_KINDS.includes(meta.kind) ? meta.kind : 'course',
        title: clean(meta.title, 180),
        category: clean(meta.category, 60) || 'أخرى',
        description: cleanLong(meta.description, 2000),
        coverColor: coverOf(meta.coverColor)[0],
        thumbnail: httpsUrl(meta.thumbnail) || (lessons[0] ? lessons[0].thumbnail : ''),
        personId: clean(meta.personId, 120),
        personName: clean(meta.personName, 120),
        sourceUrls,
        playlistId: clean(meta.playlistId, 80) || (first ? first.playlistId : ''),
        playlistUrl: httpsUrl(meta.playlistUrl) || (first ? first.playlistUrl : ''),
        source: first ? first.source : (lessons[0] ? lessons[0].source : 'youtube'),
        lessons,
        visibility: owner || share ? 'community' : 'private',
        status: owner ? 'approved' : share ? 'pending' : 'private',
        origin: owner ? 'owner' : 'user',
        ownerId: clean(meta.ownerId, 120),
        ownerName: clean(meta.ownerName, 80),
        order: Number.isFinite(Number(meta.order)) ? Number(meta.order) : 0,
        submittedAt: share ? ts : '',
        decidedAt: owner ? ts : '',
        decisionNote: '',
        queuedOffline: Boolean(meta.queuedOffline),
        createdAt: ts, updatedAt: ts,
    };
}

const touch = (entry, now) => ({ ...entry, updatedAt: now.toISOString() });

function transition(entry, from, patch, now = new Date()) {
    if (!entry || !from.includes(entry.status)) {
        const e = new Error(`لا يمكن تنفيذ الإجراء والحالة «${ENTRY_STATUS_LABELS[entry?.status] || entry?.status || '؟'}»`);
        e.code = 'bad-transition';
        throw e;
    }
    return touch({ ...entry, ...patch }, now);
}

export function submitEntry(entry, { now = new Date(), rightsConfirmed = false, queuedOffline = false } = {}) {
    if (rightsConfirmed !== true) {
        const e = new Error('لازم تأكد إن المحتوى متاح للنشر والمشاركة مجاناً');
        e.code = 'rights';
        throw e;
    }
    return transition(entry, ['private', 'rejected'], {
        visibility: 'community', status: 'pending',
        submittedAt: now.toISOString(), decidedAt: '', decisionNote: '',
        queuedOffline: Boolean(queuedOffline),
    }, now);
}

/* Owner approval; may retitle / recategorise / reassign the person. */
export function approveEntry(entry, { now = new Date(), by = '', title = '', category = '', personId = null, personName = null, coverColor = '' } = {}) {
    return transition(entry, ['pending'], {
        status: 'approved', visibility: 'community',
        decidedAt: now.toISOString(), queuedOffline: false,
        decisionNote: by ? `اعتمده ${clean(by, 80)}` : '',
        ...(clean(title, 180) ? { title: clean(title, 180) } : {}),
        ...(clean(category, 60) ? { category: clean(category, 60) } : {}),
        ...(personId != null ? { personId: clean(personId, 120) } : {}),
        ...(personName != null ? { personName: clean(personName, 120) } : {}),
        ...(coverColor ? { coverColor: coverOf(coverColor)[0] } : {}),
    }, now);
}

export function rejectEntry(entry, { now = new Date(), by = '', note = '' } = {}) {
    return transition(entry, ['pending', 'approved'], {
        status: 'rejected', decidedAt: now.toISOString(), queuedOffline: false,
        decisionNote: cleanLong(note, 500) || (by ? `رفضه ${clean(by, 80)}` : 'مرفوض من المراجعة'),
    }, now);
}

export function withdrawEntry(entry, { now = new Date() } = {}) {
    return transition(entry, ['pending', 'approved', 'rejected'], {
        visibility: 'private', status: 'private',
        submittedAt: '', decidedAt: '', decisionNote: '', queuedOffline: false,
    }, now);
}

/* Editing keeps the status: a pending entry stays in the queue with
 * its new metadata; an approved one stays published. */
export function editEntry(entry, patch = {}, { now = new Date() } = {}) {
    if (!entry) throw new Error('الدورة / القائمة مش موجودة');
    const merged = { ...entry, ...patch, id: entry.id };
    const v = validateEntryMeta(merged, { share: false });
    if (!v.ok) { const e = new Error(v.errors[0]); e.code = 'invalid'; e.errors = v.errors; throw e; }
    const rebuilt = createEntry({ ...merged, rightsConfirmed: true }, { now, id: entry.id, owner: entry.origin === 'owner' });
    return {
        ...rebuilt,
        status: entry.status, visibility: entry.visibility, origin: entry.origin,
        ownerId: entry.ownerId, ownerName: entry.ownerName,
        submittedAt: entry.submittedAt, decidedAt: entry.decidedAt,
        decisionNote: entry.decisionNote, createdAt: entry.createdAt,
    };
}

/* Reorder within a list (owner people, or entries of one person). */
export function moveInList(list, id, dir) {
    const items = [...asArray(list)];
    const at = items.findIndex((x) => String(x.id) === String(id));
    const to = at + (dir < 0 ? -1 : 1);
    if (at < 0 || to < 0 || to >= items.length) return items;
    [items[at], items[to]] = [items[to], items[at]];
    return items.map((x, i) => ({ ...x, order: i }));
}

export const sortByOrder = (list) => [...asArray(list)]
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
        || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

/* ---- catalog merge --------------------------------------------------
 * Published (approved: owner + community) entries join the public
 * catalog under their person — creating the person card when the
 * owner added a new sheikh. My private/pending/rejected entries join
 * only my own view (includeMine), badged with their status, so they
 * play/download through the exact same course screens. Entries with
 * no person land under a synthetic contributor person. */
export const MINE_PERSON_ID = 'my-courses';
export const COMMUNITY_PERSON_ID = 'community-courses';

export function entryAsCourse(entry) {
    return {
        id: entry.id,
        title: entry.title,
        source: entry.source || 'youtube',
        playlistId: entry.playlistId || '',
        playlistUrl: entry.playlistUrl || (entry.sourceUrls || [])[0] || '',
        thumbnail: entry.thumbnail || (entry.lessons?.[0]?.thumbnail) || '',
        coverColor: entry.coverColor || 'emerald',
        category: entry.category || '',
        description: entry.description || '',
        kind: entry.kind || 'course',
        status: entry.status,
        origin: entry.origin || 'user',
        ownerName: entry.ownerName || '',
        decisionNote: entry.decisionNote || '',
        videos: dedupeLessons(entry.lessons),
    };
}

export function mergeUserCatalog(base, state = {}, { includeMine = true } = {}) {
    const people = asArray(base?.people).map((p) => ({
        ...p, courses: asArray(p.courses).map((c) => ({ ...c, videos: asArray(c.videos) })),
    }));
    const byId = new Map(people.map((p) => [String(p.id), p]));
    const ensurePerson = (id, name, extra = {}) => {
        const key = String(id);
        if (!byId.has(key)) {
            const person = {
                id: key, name: name || 'منشورات البرنامج', title: '', bio: '',
                avatar: '', channelUrl: '', courses: [], ...extra,
            };
            byId.set(key, person);
            people.push(person);
        }
        return byId.get(key);
    };
    for (const person of sortByOrder(state.people)) {
        const existing = byId.get(String(person.id));
        if (existing) Object.assign(existing, {
            name: person.name, title: person.title, bio: person.bio,
            channelUrl: person.channelUrl || existing.channelUrl, origin: 'owner',
        });
        else ensurePerson(person.id, person.name, {
            title: person.title, bio: person.bio, avatar: person.avatar,
            channelUrl: person.channelUrl, coverColor: person.coverColor, origin: 'owner',
        });
    }
    const entries = sortByOrder(state.entries);
    for (const entry of entries) {
        const published = entry.status === 'approved';
        if (!published && !includeMine) continue;
        let person;
        if (entry.personId && byId.has(String(entry.personId))) person = byId.get(String(entry.personId));
        else if (entry.personName) person = ensurePerson(entry.personId || `person-${entry.id}`, entry.personName);
        else if (published) person = ensurePerson(COMMUNITY_PERSON_ID, 'منشورات البرنامج', { title: 'دورات وقوائم اعتمدها صاحب التطبيق ونشرها البرنامج للكل' });
        else person = ensurePerson(MINE_PERSON_ID, 'دوراتي وقوائمي', { title: 'إضافاتك الخاصة — بتظهر لك انت بس' });
        if (!person.courses.some((c) => String(c.id) === String(entry.id))) {
            person.courses.push(entryAsCourse(entry));
        }
    }
    /* Owner-added people with no published course yet stay visible to
     * the owner (includeMine) but never as empty public cards. */
    const visible = people.filter((p) => p.courses.length || includeMine);
    return normalizeCatalog({ people: visible });
}

/* «دورات البرنامج»: the built-in catalog plus everything the owner
 * published/approved — shown FIRST. My private/pending/rejected
 * entries never appear here, even when filed under a program
 * sheikh; they live in «دوراتي وقوائمي» below. People left with no
 * program course are dropped from this section only. */
export const isProgramCourse = (course) => !course?.status || course.status === 'approved';
export function programPeople(people) {
    return asArray(people)
        .filter((p) => String(p.id) !== MINE_PERSON_ID)
        .map((p) => {
            const courses = asArray(p.courses).filter(isProgramCourse);
            return {
                ...p, courses,
                courseCount: courses.length,
                videoCount: courses.reduce((n, c) => n + asArray(c.videos).length, 0),
            };
        })
        .filter((p) => p.courses.length);
}

/* Public catalog JSON the owner can host free (like books): approved
 * entries + owner people only, no contributor ids, no local fields. */
export function publicCoursesCatalog(state = {}, { now = new Date() } = {}) {
    const entries = sortByOrder(state.entries).filter((e) => e.status === 'approved');
    const usedPeople = new Set(entries.map((e) => String(e.personId)).filter(Boolean));
    return {
        format: 'rukn-community-courses', version: 1, exportedAt: now.toISOString(),
        people: sortByOrder(state.people)
            .filter((p) => usedPeople.has(String(p.id)))
            .map((p) => ({
                id: p.id, name: p.name, title: p.title, bio: p.bio,
                avatar: p.avatar, channelUrl: p.channelUrl, coverColor: p.coverColor, order: p.order,
            })),
        entries: entries.map((e) => ({
            id: e.id, kind: e.kind, title: e.title, category: e.category,
            description: e.description, coverColor: e.coverColor, thumbnail: e.thumbnail,
            personId: e.personId, personName: e.personName,
            sourceUrls: e.sourceUrls, playlistId: e.playlistId, playlistUrl: e.playlistUrl,
            source: e.source, lessons: dedupeLessons(e.lessons), order: e.order,
            ownerName: e.ownerName, status: 'approved', origin: e.origin,
        })),
    };
}

export function parseCoursesCatalog(raw) {
    if (!raw || raw.format !== 'rukn-community-courses' || !Array.isArray(raw.entries)) {
        const e = new Error('ملف كتالوج الدورات مش سليم');
        e.code = 'invalid';
        throw e;
    }
    return {
        people: asArray(raw.people).map((p) => createPerson(p, { id: clean(p.id, 120) || null })),
        entries: raw.entries.map((e) => ({
            ...createEntry({ ...e, visibility: 'community' }, { id: clean(e.id, 120) || null, owner: e.origin === 'owner' }),
            status: 'approved', visibility: 'community',
        })),
    };
}

/* Sync/backup projection: metadata + lesson titles/ids only — never
 * local file paths, never anything large. */
export function lightCoursesState(state = {}) {
    return {
        people: sortByOrder(state.people).map((p) => ({ ...p })),
        entries: sortByOrder(state.entries).map((e) => ({
            ...e, lessons: dedupeLessons(e.lessons),
        })),
    };
}

/* Approval notifications: pending -> approved/rejected transitions
 * since the last seen statuses (same pattern as books). */
export function diffEntryStatuses(seen = {}, entries = []) {
    const nextSeen = { ...seen };
    const notifications = [];
    for (const entry of asArray(entries)) {
        const before = seen[entry.id];
        nextSeen[entry.id] = entry.status;
        if (before === 'pending' && entry.status === 'approved') {
            notifications.push({
                id: `${entry.id}-approved`, entryId: entry.id, kind: 'approved',
                message: `«${entry.title}» اتعتمدت وبقت منشورة في البرنامج 🎉`,
                at: entry.decidedAt || new Date().toISOString(),
            });
        } else if (before === 'pending' && entry.status === 'rejected') {
            notifications.push({
                id: `${entry.id}-rejected`, entryId: entry.id, kind: 'rejected',
                message: `«${entry.title}» ما اتعتمدتش${entry.decisionNote ? `: ${entry.decisionNote}` : ''}`,
                at: entry.decidedAt || new Date().toISOString(),
            });
        }
    }
    return { notifications, seen: nextSeen };
}

/* ---- Supabase row mapping (rukn_user_courses / rukn_course_people) - */
export function entryToRow(entry, userId) {
    return {
        id: entry.id, owner_id: userId, kind: entry.kind, title: entry.title,
        category: entry.category, description: entry.description,
        cover_color: entry.coverColor, thumbnail: entry.thumbnail || null,
        person_id: entry.personId || null, person_name: entry.personName || null,
        source_urls: entry.sourceUrls, playlist_id: entry.playlistId || null,
        playlist_url: entry.playlistUrl || null, source: entry.source,
        lessons: dedupeLessons(entry.lessons),
        visibility: entry.visibility, status: entry.status, origin: entry.origin,
        owner_name: entry.ownerName || null, sort_order: entry.order || 0,
        submitted_at: entry.submittedAt || null,
    };
}

export function rowToEntry(row = {}) {
    return {
        id: row.id, kind: row.kind || 'course', title: row.title || '',
        category: row.category || 'أخرى', description: row.description || '',
        coverColor: coverOf(row.cover_color)[0], thumbnail: row.thumbnail || '',
        personId: row.person_id || '', personName: row.person_name || '',
        sourceUrls: asArray(row.source_urls), playlistId: row.playlist_id || '',
        playlistUrl: row.playlist_url || '', source: row.source || 'youtube',
        lessons: dedupeLessons(row.lessons),
        visibility: row.visibility || 'private', status: row.status || 'private',
        origin: row.origin || 'user', ownerId: row.owner_id || '',
        ownerName: row.owner_name || '', order: Number(row.sort_order) || 0,
        submittedAt: row.submitted_at || '', decidedAt: row.decided_at || '',
        decisionNote: row.decision_note || '', queuedOffline: false,
        createdAt: row.created_at || '', updatedAt: row.updated_at || '',
    };
}

export function personToRow(person, userId) {
    return {
        id: person.id, created_by: userId, name: person.name, title: person.title,
        bio: person.bio, avatar: person.avatar || null,
        channel_url: person.channelUrl || null, cover_color: person.coverColor,
        sort_order: person.order || 0,
    };
}

export function rowToPerson(row = {}) {
    return {
        id: row.id, name: row.name || '', title: row.title || '', bio: row.bio || '',
        avatar: row.avatar || '', channelUrl: row.channel_url || '',
        coverColor: coverOf(row.cover_color)[0], origin: 'owner',
        order: Number(row.sort_order) || 0,
        createdAt: row.created_at || '', updatedAt: row.updated_at || '',
    };
}

/* ---- YouTube playlist fetch parsing (pure; IO in the store) ------- */
/* Innertube browse response → { title, items, continuation } */
export function parseInnertubePlaylist(json) {
    const items = [];
    let title = '';
    let continuation = '';
    const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const v = node.playlistVideoRenderer;
        if (v && v.videoId) {
            const runs = v.title?.runs || [];
            items.push({
                videoId: v.videoId,
                title: clean(runs.map((r) => r.text || '').join('') || v.title?.simpleText || '', 240),
                thumbnail: youtubeThumb(v.videoId),
                duration: clean(v.lengthText?.simpleText || '', 20),
            });
        }
        /* Current Innertube shape: lockupViewModel per playlist item,
         * duration in the thumbnail badge, title in lockup metadata. */
        const lock = node.lockupViewModel;
        if (lock && YT_ID.test(lock.contentId || '')) {
            const badge = lock.contentImage?.thumbnailViewModel?.overlays
                ?.flatMap((o) => o.thumbnailBottomOverlayViewModel?.badges || [])
                .map((b) => b.thumbnailBadgeViewModel?.text || '')
                .find((t) => /^\d+:\d{2}(:\d{2})?$/.test(t)) || '';
            items.push({
                videoId: lock.contentId,
                title: clean(lock.metadata?.lockupMetadataViewModel?.title?.content || '', 240),
                thumbnail: youtubeThumb(lock.contentId),
                duration: badge,
            });
        }
        if (node.playlistHeaderRenderer?.title?.simpleText) title = node.playlistHeaderRenderer.title.simpleText;
        if (node.playlistSidebarPrimaryInfoRenderer?.title?.runs?.length) {
            title = node.playlistSidebarPrimaryInfoRenderer.title.runs.map((r) => r.text || '').join('');
        }
        const cont = node.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
        if (cont) continuation = cont;
        Object.values(node).forEach(walk);
    };
    walk(json);
    return { title: clean(title, 180), items: dedupeLessons(items.map((i) => makeLesson(i))), continuation };
}

/* Public playlist RSS feed → items (fallback when Innertube refuses). */
export function parsePlaylistRss(xml) {
    const items = [];
    const text = String(xml || '');
    const titleMatch = text.match(/<title>([^<]*)<\/title>/);
    for (const m of text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
        const block = m[1];
        const videoId = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1] || '';
        const rawTitle = (block.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
        if (!YT_ID.test(videoId)) continue;
        items.push(makeLesson({
            videoId,
            title: rawTitle.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
        }));
    }
    return { title: clean(titleMatch ? titleMatch[1] : '', 180), items: dedupeLessons(items), continuation: '' };
}
