/* Rukn 1.1.10 — Courses tab.
 * THREE people only (for now): Ayman Abdel Rahim, Abdulrahman Zakir
 * Al-Hashimi, Amjad Samir. Each is a folder with their photo on it
 * and their name below; click → their courses; each course is its own
 * folder; click → episodes in order, first to last.
 *
 * Playback: no videos are bundled or downloaded by default — the
 * user watches from YouTube inside the app, through Rukn's own
 * player (yt-dlp streams, no ads). Downloads are optional.
 * NO-DELETE RULE: nothing is deleted — hide instead; hidden items
 * live in the «مخفية» section and can be unhidden (restored). */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    GraduationCap, Folder, ArrowRight, ChevronLeft, Search, Eye, EyeOff,
    Download, DownloadCloud, Settings2, Plus, UserPlus, ListVideo, Play,
    Music, CheckSquare, Square, ExternalLink, CheckCircle2, LayoutGrid, List,
    Loader2, X, ShieldCheck, AlertTriangle,
} from 'lucide-react';
import * as bridge from '../lib/bridge.js';
import { useRoute, navigate } from '../lib/router.js';
import { useToasts } from '../lib/hooks';
import EmptyState from '../components/EmptyState.jsx';
import CoursePlayer from '../components/CoursePlayer.jsx';
import {
    normalizeCatalog, validateCoursesCatalog, personById, courseById,
    sortedEpisodes, courseEpisodeCount, personCourseCount, personEpisodeCount,
    searchCourses, mergeUserCourses, parsePlaylistUrl, personAvatarUrl, courseCoverUrl,
    formatDuration, openOriginalUrl, openOriginalLabel,
    normalizeViewMode, normalizeWatched, isEpisodeWatched, courseProgress, personProgress, watchedKey,
} from '../lib/courses.js';
import { personKey, courseKey, episodeKey,
    isPersonHidden, isCourseHidden, isEpisodeHidden,
} from '../lib/hidden.js';

/* Arabic-Indic digits (same helper as BooksPage). */
const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

function localKey(personId, courseId, videoId) {
    return `${personId}:${courseId}:${videoId}`;
}

export default function CoursesPage() {
    const route = useRoute();
    const segs = route.segs; // ['courses', 'p', personId, 'c', courseId]
    const personId = segs[1] === 'p' ? segs[2] : null;
    const courseId = segs[3] === 'c' ? segs[4] : null;
    const selectedVideoId = route.query.v || null;
    const { toast } = useToasts();

    const [catalog, setCatalog] = useState(null);
    const [hiddenState, setHiddenState] = useState({ books: [], bookFolders: [], courses: [] });
    const [courseState, setCourseState] = useState({ local: {}, bytes: 0 });
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('');
    const [downloading, setDownloading] = useState(null); // { videoId, percent, file, batchIndex, batchTotal }
    const [quality, setQuality] = useState('720');
    const [audioOnly, setAudioOnly] = useState(false);
    /* Rukn 1.1.11: episode view mode (list/grid) + watched tracking +
     * background audio — all persisted, all survive a restart. */
    const [viewMode, setViewMode] = useState('list');
    const [watched, setWatched] = useState({});
    const [backgroundAudio, setBackgroundAudio] = useState(false);
    const [manageOpen, setManageOpen] = useState(false);
    const [showHidden, setShowHidden] = useState(false);
    const [selected, setSelected] = useState(new Set());
    const progressUnsub = useRef(null);

    const load = async () => {
        try {
            const [raw, user, hidden, state, settings, progress] = await Promise.all([
                bridge.data('courses').catch(() => null),
                bridge.courses.userGet().catch(() => ({ people: [] })),
                bridge.hidden.get().catch(() => ({ books: [], bookFolders: [], courses: [] })),
                bridge.courses.state().catch(() => ({ local: {}, bytes: 0 })),
                bridge.settings.get().catch(() => ({})),
                bridge.courses.progressGet().catch(() => ({ watched: {} })),
            ]);
            const merged = mergeUserCourses(normalizeCatalog(raw || { people: [] }), user);
            const errors = validateCoursesCatalog(merged);
            if (errors.length) console.warn('courses catalog validation:', errors);
            setCatalog(merged);
            setHiddenState(hidden);
            setCourseState(state);
            if (settings.courses_quality) setQuality(String(settings.courses_quality));
            if (settings.courses_audio_only === true) setAudioOnly(true);
            if (settings.courses_view_mode) setViewMode(normalizeViewMode(settings.courses_view_mode));
            if (settings.courses_background_audio === true) setBackgroundAudio(true);
            setWatched(normalizeWatched(progress && progress.watched));
        } catch (e) {
            console.warn('courses load failed', e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
        progressUnsub.current = bridge.courses.onDownloadProgress((p) => {
            if (p && p.batch) {
                setDownloading({ videoId: p.videoId, percent: p.percent || 0, file: p.file || '', batchIndex: p.index, batchTotal: p.total });
            } else if (p) {
                setDownloading({ videoId: p.videoId, percent: p.percent || 0, file: p.file || '' });
            }
        });
        return () => { if (progressUnsub.current) progressUnsub.current(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { setSelected(new Set()); }, [personId, courseId]);
    useEffect(() => { bridge.settings.set('courses_quality', quality).catch(() => {}); }, [quality]);
    useEffect(() => { bridge.settings.set('courses_audio_only', audioOnly).catch(() => {}); }, [audioOnly]);
    useEffect(() => { bridge.settings.set('courses_view_mode', viewMode).catch(() => {}); }, [viewMode]);
    useEffect(() => { bridge.settings.set('courses_background_audio', backgroundAudio).catch(() => {}); }, [backgroundAudio]);

    /* Rukn 1.1.11: watched tracking — tap the icon to mark/unmark, or
     * the player marks it automatically when playback ends. */
    const toggleWatched = async (pId, cId, ep) => {
        const key = watchedKey(pId, cId, ep.videoId);
        const next = !isEpisodeWatched(watched, pId, cId, ep.videoId);
        try {
            const saved = await bridge.courses.progressSet(key, next);
            setWatched(normalizeWatched(saved && saved.watched));
        } catch { toast('تعذّر حفظ حالة المشاهدة', 'err'); }
    };
    const handlePlayerWatched = (ep) => {
        if (!personId || !courseId || !ep) return;
        bridge.courses.progressSet(watchedKey(personId, courseId, ep.videoId), true)
            .then((saved) => setWatched(normalizeWatched(saved && saved.watched)))
            .catch(() => {});
    };

    const visiblePeople = useMemo(() => {
        if (!catalog) return [];
        return catalog.people.filter((p) => !isPersonHidden(hiddenState, p.id));
    }, [catalog, hiddenState]);

    const person = personId ? personById(catalog, personId) : null;
    const course = person && courseId ? courseById(catalog, personId, courseId) : null;
    const episodes = useMemo(() => (course ? sortedEpisodes(course) : []), [course]);
    const visibleEpisodes = useMemo(
        () => episodes.filter((e) => !isEpisodeHidden(hiddenState, personId, courseId, e.videoId)),
        [episodes, hiddenState, personId, courseId],
    );
    const visibleCourses = useMemo(
        () => (person ? (person.courses || []).filter((c) => !isCourseHidden(hiddenState, personId, c.id)) : []),
        [person, hiddenState, personId],
    );
    const selectedEpisode = useMemo(() => {
        if (!course) return null;
        if (selectedVideoId) return visibleEpisodes.find((e) => e.videoId === selectedVideoId) || episodes.find((e) => e.videoId === selectedVideoId) || null;
        return visibleEpisodes[0] || null;
    }, [course, selectedVideoId, visibleEpisodes, episodes]);

    const searchHits = useMemo(() => {
        if (!filter.trim() || !catalog) return [];
        return searchCourses(catalog, filter.trim()).filter(
            (h) => !isEpisodeHidden(hiddenState, h.person.id, h.course.id, h.episode.videoId)
                && !isCourseHidden(hiddenState, h.person.id, h.course.id)
                && !isPersonHidden(hiddenState, h.person.id),
        );
    }, [filter, catalog, hiddenState]);

    const hiddenItems = useMemo(() => {
        if (!catalog) return [];
        const items = [];
        for (const p of catalog.people) {
            if (isPersonHidden(hiddenState, p.id)) items.push({ kind: 'person', person: p, key: personKey(p.id), label: p.name, sub: `${personCourseCount(p)} دورة · ${arabicNum(personEpisodeCount(p))} حلقة` });
            for (const c of p.courses || []) {
                if (isCourseHidden(hiddenState, p.id, c.id)) items.push({ kind: 'course', person: p, course: c, key: courseKey(p.id, c.id), label: c.title, sub: p.name + ' · ' + arabicNum(courseEpisodeCount(c)) + ' حلقة' });
                for (const e of c.episodes || []) {
                    if (isEpisodeHidden(hiddenState, p.id, c.id, e.videoId)) items.push({ kind: 'episode', person: p, course: c, episode: e, key: episodeKey(p.id, c.id, e.videoId), label: e.title, sub: p.name + ' ← ' + c.title });
                }
            }
        }
        return items;
    }, [catalog, hiddenState]);

    const hide = async (scope, key, label) => {
        try {
            const next = await bridge.hidden.hide(scope, key);
            setHiddenState(next);
            toast(`تم إخفاء ${label} — تجده في «مخفية»`);
        } catch { toast('تعذّر الإخفاء', 'err'); }
    };
    const unhide = async (scope, key) => {
        try {
            const next = await bridge.hidden.unhide(scope, key);
            setHiddenState(next);
            toast('تمت إعادة الإظهار');
        } catch { toast('تعذّر الإظهار', 'err'); }
    };

    const downloadEpisode = async (pId, cId, ep, opts = {}) => {
        const audio = opts.audioOnly !== undefined ? opts.audioOnly : audioOnly;
        try {
            setDownloading({ videoId: ep.videoId, percent: 0, file: '' });
            await bridge.courses.download({
                personId: pId, courseId: cId,
                source: ep.source, videoId: ep.videoId, title: ep.title,
                quality, audioOnly: audio,
            });
            toast('تم تنزيل الحلقة');
            const st = await bridge.courses.state().catch(() => null);
            if (st) setCourseState(st);
        } catch (e) {
            toast(e.message === 'offline' ? 'لا يوجد اتصال بالإنترنت' : 'تعذّر التنزيل', 'err');
        } finally {
            setDownloading(null);
        }
    };

    const downloadManyEpisodes = async (eps, label) => {
        if (!eps.length) return;
        try {
            const res = await bridge.courses.downloadMany({
                personId, courseId,
                episodes: eps.map((e) => ({ source: e.source, videoId: e.videoId, title: e.title })),
                quality, audioOnly,
            });
            const ok = res.filter((r) => r.ok).length;
            if (ok < eps.length) toast(`تم تنزيل ${arabicNum(ok)} من ${arabicNum(eps.length)} حلقة — تحقق من الاتصال للباقي`, 'err');
            else toast(`تم تنزيل ${arabicNum(eps.length)} حلقة — ${label}`);
            const st = await bridge.courses.state().catch(() => null);
            if (st) setCourseState(st);
        } catch (e) {
            toast(e.message === 'offline' ? 'لا يوجد اتصال بالإنترنت' : 'تعذّر التنزيل', 'err');
        } finally {
            setDownloading(null);
        }
    };

    const downloadPerson = async (p) => {
        const all = [];
        for (const c of p.courses || []) {
            for (const e of sortedEpisodes(c)) {
                if (!isEpisodeHidden(hiddenState, p.id, c.id, e.videoId)) all.push(e);
            }
        }
        if (!all.length) { toast('لا حلقات هنا', 'err'); return; }
        try {
            let ok = 0;
            for (const c of p.courses || []) {
                const eps = sortedEpisodes(c).filter((e) => !isEpisodeHidden(hiddenState, p.id, c.id, e.videoId));
                if (!eps.length) continue;
                const res = await bridge.courses.downloadMany({
                    personId: p.id, courseId: c.id,
                    episodes: eps.map((e) => ({ source: e.source, videoId: e.videoId, title: e.title })),
                    quality, audioOnly,
                });
                ok += res.filter((r) => r.ok).length;
            }
            toast(ok === all.length ? `تم تنزيل كل دورات ${p.name}` : `تم تنزيل ${arabicNum(ok)} من ${arabicNum(all.length)} حلقة`, ok === all.length ? undefined : 'err');
            const st = await bridge.courses.state().catch(() => null);
            if (st) setCourseState(st);
        } catch (e) {
            toast(e.message === 'offline' ? 'لا يوجد اتصال بالإنترنت' : 'تعذّر التنزيل', 'err');
        } finally {
            setDownloading(null);
        }
    };

    const toggleSelect = (videoId) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(videoId)) next.delete(videoId); else next.add(videoId);
            return next;
        });
    };

    if (loading || !catalog) {
        return <div className="loading-block"><div className="spinner" /><span>جارٍ تحميل الدورات…</span></div>;
    }

    const totalCourses = catalog.people.reduce((n, p) => n + personCourseCount(p), 0);
    const totalEpisodes = catalog.people.reduce((n, p) => n + personEpisodeCount(p), 0);
    const storageMB = (courseState.bytes / 1048576);

    /* ---------- search results ---------- */
    if (filter.trim()) {
        return (
            <div className="page">
                <div className="page-header page-header-premium">
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setFilter(''); navigate('/courses'); }}><ArrowRight size={15} /> كل الدورات</button>
                        <span style={{ flex: 1 }} />
                    </div>
                    <h1 className="page-title" style={{ marginTop: 12 }}><Search size={24} color="var(--accent)" /> نتائج البحث</h1>
                    <p className="page-sub">«{filter.trim()}» — {arabicNum(searchHits.length)} نتيجة</p>
                </div>
                <div className="row" style={{ gap: 10, marginBottom: 16 }}>
                    <div className="search-box grow">
                        <Search size={16} />
                        <input className="input" placeholder="ابحث في الدورات… (مثال: تأسيس وعي، تفسير)" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus />
                    </div>
                </div>
                {searchHits.length === 0 ? (
                    <EmptyState title="لا نتائج" desc="جرّب كلمة أخرى" />
                ) : (
                    <div className="courses-episodes-list">
                        {searchHits.map((h) => (
                            <EpisodeRow
                                key={h.person.id + ':' + h.course.id + ':' + h.episode.videoId}
                                episode={h.episode} index={h.episode.order}
                                personId={h.person.id} courseId={h.course.id}
                                watched={isEpisodeWatched(watched, h.person.id, h.course.id, h.episode.videoId)}
                                onToggleWatched={() => toggleWatched(h.person.id, h.course.id, h.episode)}
                                localFile={courseState.local[localKey(h.person.id, h.course.id, h.episode.videoId)]?.path || null}
                                downloading={downloading}
                                onPlay={() => { setFilter(''); navigate(`/courses/p/${h.person.id}/c/${h.course.id}?v=${h.episode.videoId}`); }}
                                onDownload={(opts) => downloadEpisode(h.person.id, h.course.id, h.episode, opts)}
                                onHide={() => hide('courses', episodeKey(h.person.id, h.course.id, h.episode.videoId), 'الحلقة')}
                                showCourse={`${h.person.name} ← ${h.course.title}`}
                            />
                        ))}
                    </div>
                )}
            </div>
        );
    }

    /* ---------- course view: player + episodes in order ---------- */
    if (course) {
        const localFile = selectedEpisode ? (courseState.local[localKey(personId, courseId, selectedEpisode.videoId)]?.path || null) : null;
        const selectedForDownload = visibleEpisodes.filter((e) => selected.has(e.videoId));
        return (
            <div className="page">
                <div className="page-header page-header-premium">
                    <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/courses')}><ArrowRight size={15} /> الدورات</button>
                        <ChevronLeft size={14} color="var(--text-muted)" />
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/courses/p/${personId}`)}>{person.name}</button>
                        <span style={{ flex: 1 }} />
                        <button className="btn btn-ghost btn-sm" onClick={() => { hide('courses', courseKey(personId, courseId), 'الدورة'); navigate(`/courses/p/${personId}`); }} title="إخفاء الدورة"><EyeOff size={13} /> إخفاء الدورة</button>
                        <button className="btn btn-gold btn-sm" onClick={() => downloadManyEpisodes(visibleEpisodes, course.title)} disabled={!!downloading}>
                            <DownloadCloud size={14} /> تحميل الدورة كاملة ({arabicNum(visibleEpisodes.length)} حلقة)
                        </button>
                    </div>
                    <h1 className="page-title" style={{ marginTop: 12 }}><ListVideo size={24} color="var(--accent)" /> {course.title}</h1>
                    <p className="page-sub">{person.name} — {arabicNum(visibleEpisodes.length)} حلقة بالترتيب، من الأولى إلى الأخيرة</p>
                    {course.description ? <p className="page-sub" style={{ marginTop: 4 }}>{course.description}</p> : null}
                </div>

                <CoursePlayer
                    episode={selectedEpisode}
                    personId={personId}
                    courseId={courseId}
                    personName={person.name}
                    localFile={localFile}
                    audioOnly={audioOnly}
                    quality={quality}
                    onQualityChange={setQuality}
                    onAudioOnlyChange={setAudioOnly}
                    onDownload={(ep, opts) => downloadEpisode(personId, courseId, ep, opts)}
                    onWatched={handlePlayerWatched}
                    backgroundAudio={backgroundAudio}
                    onBackgroundAudioChange={setBackgroundAudio}
                />

                {/* Rukn 1.1.11: course progress — «خلصت X من Y». */}
                <CourseProgressBar progress={courseProgress(watched, personId, course)} label="حلقة" />

                <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '18px 0 12px' }}>
                    <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>الحلقات</h2>
                    <span style={{ flex: 1 }} />
                    {/* Rukn 1.1.11: episode view mode toggle (list / grid). */}
                    <div className="course-player-toggle" role="group" aria-label="طريقة العرض">
                        <button className={`btn btn-sm ${viewMode === 'list' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setViewMode('list')} title="عرض قائمة"><List size={14} /> قائمة</button>
                        <button className={`btn btn-sm ${viewMode === 'grid' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setViewMode('grid')} title="عرض شبكي"><LayoutGrid size={14} /> شبكة</button>
                    </div>
                    {visibleEpisodes.length > 1 ? (
                        <>
                            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set(visibleEpisodes.map((e) => e.videoId)))}><CheckSquare size={14} /> تحديد الكل</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}><Square size={14} /> إلغاء التحديد</button>
                            {selected.size > 0 ? (
                                <button className="btn btn-gold btn-sm" onClick={() => downloadManyEpisodes(selectedForDownload, 'المحدد')} disabled={!!downloading}>
                                    <Download size={14} /> تحميل المحدد ({arabicNum(selected.size)})
                                </button>
                            ) : null}
                        </>
                    ) : null}
                </div>
                {downloading && downloading.batchTotal > 1 ? (
                    <p className="text-muted" style={{ fontSize: 12, margin: '0 0 8px' }}>جارٍ التنزيل… حلقة {arabicNum((downloading.batchIndex || 0) + 1)} من {arabicNum(downloading.batchTotal)}{downloading.file ? ` — ${downloading.file}` : ''}</p>
                ) : null}
                {visibleEpisodes.length === 0 ? (
                    <EmptyState title="لا حلقات ظاهرة" desc="كل حلقات هذه الدورة مخفية — تجدها في «مخفية»" />
                ) : viewMode === 'grid' ? (
                    <div className="courses-episodes-grid">
                        {visibleEpisodes.map((ep, i) => (
                            <EpisodeCard
                                key={ep.videoId}
                                episode={ep}
                                index={i + 1}
                                personId={personId}
                                courseId={courseId}
                                course={course}
                                isCurrent={selectedEpisode && selectedEpisode.videoId === ep.videoId}
                                watched={isEpisodeWatched(watched, personId, courseId, ep.videoId)}
                                onToggleWatched={() => toggleWatched(personId, courseId, ep)}
                                localFile={courseState.local[localKey(personId, courseId, ep.videoId)]?.path || null}
                                downloading={downloading}
                                onPlay={() => navigate(`/courses/p/${personId}/c/${courseId}?v=${ep.videoId}`)}
                                onDownload={(opts) => downloadEpisode(personId, courseId, ep, opts)}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="courses-episodes-list">
                        {visibleEpisodes.map((ep, i) => (
                            <EpisodeRow
                                key={ep.videoId}
                                episode={ep}
                                index={i + 1}
                                personId={personId}
                                courseId={courseId}
                                isCurrent={selectedEpisode && selectedEpisode.videoId === ep.videoId}
                                watched={isEpisodeWatched(watched, personId, courseId, ep.videoId)}
                                onToggleWatched={() => toggleWatched(personId, courseId, ep)}
                                localFile={courseState.local[localKey(personId, courseId, ep.videoId)]?.path || null}
                                downloading={downloading}
                                onPlay={() => navigate(`/courses/p/${personId}/c/${courseId}?v=${ep.videoId}`)}
                                onDownload={(opts) => downloadEpisode(personId, courseId, ep, opts)}
                                onHide={() => hide('courses', episodeKey(personId, courseId, ep.videoId), 'الحلقة')}
                                selectable
                                isSelected={selected.has(ep.videoId)}
                                onToggleSelect={() => toggleSelect(ep.videoId)}
                            />
                        ))}
                    </div>
                )}
            </div>
        );
    }

    /* ---------- person view: their courses ---------- */
    if (person) {
        return (
            <div className="page">
                <div className="page-header page-header-premium">
                    <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/courses')}><ArrowRight size={15} /> الدورات</button>
                        <span style={{ flex: 1 }} />
                        <button className="btn btn-ghost btn-sm" onClick={() => { hide('courses', personKey(personId), person.name); navigate('/courses'); }} title="إخفاء هذا الشخص"><EyeOff size={13} /> إخفاء</button>
                        <button className="btn btn-gold btn-sm" onClick={() => downloadPerson(person)} disabled={!!downloading}>
                            <DownloadCloud size={14} /> تحميل كل دوراته ({arabicNum(personEpisodeCount(person))} حلقة)
                        </button>
                    </div>
                    <div className="row" style={{ gap: 16, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                        <PersonAvatar person={person} size={84} />
                        <div>
                            <h1 className="page-title" style={{ margin: 0 }}>{person.name}</h1>
                            <p className="page-sub" style={{ marginTop: 4 }}>{person.title} — {arabicNum(visibleCourses.length)} دورة · {arabicNum(personEpisodeCount(person))} حلقة</p>
                            {person.bio ? <p className="page-sub" style={{ marginTop: 4, maxWidth: 640 }}>{person.bio}</p> : null}
                        </div>
                    </div>
                    {/* Rukn 1.1.11: per-person progress across all their courses. */}
                    <CourseProgressBar progress={personProgress(watched, person)} label="حلقة" />
                </div>
                {visibleCourses.length === 0 ? (
                    <EmptyState title="لا دورات ظاهرة" desc="كل دورات هذا الشخص مخفية — تجدها في «مخفية»" />
                ) : (
                    <div className="books-folders-grid">
                        {visibleCourses.map((c) => (
                            <div key={c.id} className="books-folder-card-wrap">
                                <button className="books-folder-card course-folder-card" onClick={() => navigate(`/courses/p/${personId}/c/${c.id}`)}>
                                    <CourseCover course={c} />
                                    <span className="books-folder-title">{c.title}</span>
                                    <span className="books-folder-meta">{arabicNum(courseEpisodeCount(c))} حلقة{courseEpisodeCount(c) === 1 ? '' : ''}</span>
                                    <CourseProgressBar progress={courseProgress(watched, personId, c)} compact />
                                </button>
                                <button className="btn btn-ghost btn-sm books-folder-del" onClick={() => hide('courses', courseKey(personId, c.id), 'الدورة')} title="إخفاء الدورة"><EyeOff size={13} /></button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    /* ---------- root: people folders ---------- */
    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <h1 className="page-title" style={{ margin: 0 }}><GraduationCap size={24} color="var(--accent)" /> الدورات</h1>
                    <span style={{ flex: 1 }} />
                    <button className="btn btn-ghost btn-sm" onClick={() => setManageOpen(true)}><Settings2 size={14} /> إدارة الدورات</button>
                </div>
                <p className="page-sub">دورات العلماء والمشايخ — شاهد من يوتيوب داخل التطبيق بدون إعلانات، أو نزّل ما تريد للاستماع دون اتصال</p>
            </div>

            <div className="adhkar-hero">
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{arabicNum(visiblePeople.length)}</span>
                    <span className="adhkar-hero-label">أشخاص</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{arabicNum(totalCourses)}</span>
                    <span className="adhkar-hero-label">دورة</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{arabicNum(totalEpisodes)}</span>
                    <span className="adhkar-hero-label">حلقة</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{storageMB >= 1024 ? (storageMB / 1024).toFixed(1) + ' غ' : Math.round(storageMB) + ' م'}</span>
                    <span className="adhkar-hero-label">منزّل على جهازك</span>
                </div>
            </div>

            <div className="row" style={{ gap: 10, marginBottom: 16 }}>
                <div className="search-box grow">
                    <Search size={16} />
                    <input className="input" placeholder="ابحث في الدورات… (مثال: تأسيس وعي، تفسير)" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </div>
            </div>

            {hiddenItems.length > 0 ? (
                <div className="card" style={{ marginBottom: 16 }}>
                    <button className="btn btn-ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => setShowHidden(!showHidden)}>
                        <span><EyeOff size={15} color="var(--gold)" /> مخفية ({arabicNum(hiddenItems.length)})</span>
                        <ChevronLeft size={15} style={{ transform: showHidden ? 'rotate(-90deg)' : 'none', transition: 'transform .15s' }} />
                    </button>
                    {showHidden ? (
                        <div style={{ marginTop: 8 }}>
                            {hiddenItems.map((item) => (
                                <div key={item.key} className="row" style={{ gap: 8, alignItems: 'center', padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                    <EyeOff size={14} color="var(--text-muted)" />
                                    <div className="grow" style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>{item.sub}</div>
                                    </div>
                                    <button className="btn btn-gold btn-sm" onClick={() => unhide('courses', item.key)}><Eye size={13} /> إظهار</button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}

            {visiblePeople.length === 0 ? (
                <EmptyState title="لا أشخاص ظاهرون" desc="كل الأشخاص مخفيون — أظهرهم من «مخفية» بالأعلى" />
            ) : (
                <div className="courses-people-grid">
                    {visiblePeople.map((p) => (
                        <div key={p.id} className="course-person-card-wrap">
                            <button className="course-person-card" onClick={() => navigate(`/courses/p/${p.id}`)}>
                                <span className="course-person-photo">
                                    <PersonAvatar person={p} size={120} />
                                </span>
                                <span className="course-person-name">{p.name}</span>
                                <span className="course-person-meta">{p.title} · {arabicNum(personCourseCount(p))} دورة · {arabicNum(personEpisodeCount(p))} حلقة</span>
                                <CourseProgressBar progress={personProgress(watched, p)} compact />
                            </button>
                            <button className="btn btn-ghost btn-sm books-folder-del" onClick={() => hide('courses', personKey(p.id), p.name)} title="إخفاء هذا الشخص"><EyeOff size={13} /></button>
                        </div>
                    ))}
                </div>
            )}

            <p className="text-muted" style={{ fontSize: 12, lineHeight: 1.9, marginTop: 20 }}>
                <ShieldCheck size={13} /> التشغيل داخل التطبيق بدون إعلانات عبر مشغّل رُكن نفسه. إن تعذّر استخراج البث، يُعرض الفيديو عبر مشغّل يوتيوب الاحتياطي وقد تظهر إعلانات هناك.
            </p>

            {manageOpen ? <ManageCourses onClose={() => { setManageOpen(false); load(); }} people={catalog.people} toast={toast} /> : null}
        </div>
    );
}

/* ---------- course folder cover (bundled image, or gold folder when none) ---------- */
function CourseCover({ course }) {
    const url = courseCoverUrl(course);
    const [failed, setFailed] = useState(false);
    if (!url || failed) {
        return (
            <span className="course-folder-cover course-folder-cover-empty">
                <span className="books-folder-icon"><Folder size={34} /></span>
            </span>
        );
    }
    return (
        <span className="course-folder-cover">
            <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
        </span>
    );
}

/* ---------- progress bar — «خلصت X من Y» (gold, encouraging) ---------- */
function CourseProgressBar({ progress, label, compact }) {
    const { done, total, pct } = progress || { done: 0, total: 0, pct: 0 };
    if (!total) return null;
    if (compact) {
        return (
            <span className="course-progress-mini">
                <span className="course-progress-track"><span className="course-progress-fill" style={{ width: pct + '%' }} /></span>
                <span className="course-progress-mini-text">خلصت {arabicNum(done)} من {arabicNum(total)} {label || 'حلقة'}</span>
            </span>
        );
    }
    return (
        <div className="course-progress">
            <div className="course-progress-top">
                <span className="course-progress-text">خلصت {arabicNum(done)} من {arabicNum(total)} {label || 'حلقة'}</span>
                <span className="course-progress-pct">{arabicNum(pct)}٪</span>
            </div>
            <div className="course-progress-track"><span className="course-progress-fill" style={{ width: pct + '%' }} /></div>
            {done === total ? <span className="course-progress-done">ما شاء الله — أكملت الدورة كاملة، واصل التقدم</span> : null}
        </div>
    );
}

/* ---------- one episode card (grid view) ---------- */
function EpisodeCard({ episode: ep, index, personId, courseId, course, isCurrent, watched, onToggleWatched, localFile, downloading, onPlay, onDownload }) {
    const isDl = downloading && downloading.videoId === ep.videoId;
    const srcLabel = ep.source === 'youtube' ? 'يوتيوب' : ep.source === 'soundcloud' ? 'ساوند كلاود' : 'تيليجرام';
    const cover = ep.thumbnail || courseCoverUrl(course);
    return (
        <div className={`course-episode-card${isCurrent ? ' is-current' : ''}${watched ? ' is-watched' : ''}`}>
            <button className="course-episode-card-cover" onClick={onPlay} title="تشغيل">
                {cover ? <img src={cover} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                <span className="course-episode-card-play"><Play size={18} /></span>
                <span className="course-episode-card-num">{arabicNum(index)}</span>
            </button>
            <button className="course-episode-card-body" onClick={onPlay}>
                <span className="course-episode-title">{ep.title}</span>
                <span className="course-episode-meta">
                    {srcLabel}
                    {ep.duration ? ` · ${formatDuration(ep.duration)}` : ''}
                    {localFile ? ' · منزّلة' : ''}
                </span>
            </button>
            <div className="course-episode-card-foot">
                <button className={`course-watched-btn${watched ? ' is-watched' : ''}`} onClick={onToggleWatched} title={watched ? 'إلغاء علامة المشاهدة' : 'تعليم كمُشاهَدة'}>
                    <CheckCircle2 size={20} /> {watched ? 'شاهدتها' : 'لم أشاهدها'}
                </button>
                {localFile ? (
                    <span className="badge badge-custom"><CheckSquare size={11} /> منزّلة</span>
                ) : isDl ? (
                    <span className="text-muted" style={{ fontSize: 12 }}>جارٍ التنزيل…</span>
                ) : (
                    <button className="btn btn-ghost btn-sm" onClick={() => onDownload({ audioOnly: false })} title="تنزيل الفيديو"><Download size={13} /> تنزيل</button>
                )}
            </div>
        </div>
    );
}

/* ---------- person avatar (photo, or gold initial when none) ---------- */
function PersonAvatar({ person, size = 120 }) {
    const url = personAvatarUrl(person);
    const [failed, setFailed] = useState(false);
    if (!url || failed) {
        return (
            <span className="course-person-initial" style={{ width: size, height: size, fontSize: Math.round(size / 2.4) }}>
                {(person.name || '؟').trim().charAt(0)}
            </span>
        );
    }
    return <img className="course-person-img" style={{ width: size, height: size }} src={url} alt={person.name} onError={() => setFailed(true)} />;
}

/* ---------- one episode row ---------- */
function EpisodeRow({ episode: ep, index, personId, courseId, isCurrent, watched, onToggleWatched, localFile, downloading, onPlay, onDownload, onHide, showCourse, selectable, isSelected, onToggleSelect }) {
    const isDl = downloading && downloading.videoId === ep.videoId;
    const srcLabel = ep.source === 'youtube' ? 'يوتيوب' : ep.source === 'soundcloud' ? 'ساوند كلاود' : 'تيليجرام';
    return (
        <div className={`course-episode-row${isCurrent ? ' is-current' : ''}${watched ? ' is-watched' : ''}`}>
            {selectable ? (
                <button className="book-card-select" style={{ position: 'static', flexShrink: 0 }} onClick={onToggleSelect} title={isSelected ? 'إلغاء التحديد' : 'تحديد للتنزيل'}>
                    {isSelected ? <CheckSquare size={20} color="var(--gold)" /> : <Square size={20} color="var(--text-muted)" />}
                </button>
            ) : null}
            {/* Rukn 1.1.11: watched icon — lights up gold when watched;
             * tap it to mark/unmark manually. */}
            <button className={`course-watched-btn course-watched-btn-icon${watched ? ' is-watched' : ''}`} onClick={onToggleWatched} title={watched ? 'شاهدتها — اضغط لإلغاء العلامة' : 'تعليم كمُشاهَدة'}>
                <CheckCircle2 size={22} />
            </button>
            <button className="course-episode-play" onClick={onPlay} title="تشغيل">
                {ep.thumbnail ? (
                    <img src={ep.thumbnail} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                ) : null}
                <span className="course-episode-play-icon"><Play size={16} /></span>
            </button>
            <button className="course-episode-body" onClick={onPlay}>
                <span className="course-episode-num">{arabicNum(index)}</span>
                <span className="course-episode-text">
                    <span className="course-episode-title">{ep.title}</span>
                    <span className="course-episode-meta">
                        {srcLabel}
                        {ep.duration ? ` · ${formatDuration(ep.duration)}` : ''}
                        {showCourse ? ` · ${showCourse}` : ''}
                        {localFile ? ' · منزّلة' : ''}
                    </span>
                </span>
            </button>
            <span className="course-episode-actions">
                {localFile ? (
                    <span className="badge badge-custom"><CheckSquare size={11} /> منزّلة</span>
                ) : isDl ? (
                    <span className="text-muted" style={{ fontSize: 12 }}>جارٍ التنزيل… {downloading.percent ? Math.round(downloading.percent) + '٪' : ''}</span>
                ) : (
                    <button className="btn btn-ghost btn-sm" onClick={() => onDownload({ audioOnly: false })} title="تنزيل الفيديو"><Download size={13} /> تنزيل</button>
                )}
                {ep.source === 'youtube' && !localFile && !isDl ? (
                    <button className="btn btn-ghost btn-sm" onClick={() => onDownload({ audioOnly: true })} title="تنزيل الصوت فقط"><Music size={13} /> صوت</button>
                ) : null}
                <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(openOriginalUrl(ep)).catch(() => {})} title={openOriginalLabel(ep)}><ExternalLink size={13} /></button>
                <button className="btn btn-ghost btn-sm" onClick={onHide} title="إخفاء الحلقة"><EyeOff size={13} /></button>
            </span>
        </div>
    );
}

/* ---------- management dialog: add person / add course ---------- */
function ManageCourses({ onClose, people, toast }) {
    const [tab, setTab] = useState('course');
    const [personName, setPersonName] = useState('');
    const [personTitle, setPersonTitle] = useState('شيخ');
    const [personBio, setPersonBio] = useState('');
    const [personAvatar, setPersonAvatar] = useState('');
    const [coursePersonId, setCoursePersonId] = useState(people[0] ? people[0].id : '');
    const [playlistUrl, setPlaylistUrl] = useState('');
    const [verifying, setVerifying] = useState(false);
    const [verified, setVerified] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const verify = async () => {
        const id = parsePlaylistUrl(playlistUrl);
        if (!id) { setError('الرابط ليس رابط قائمة تشغيل يوتيوب صحيحة — الصقه من يوتيوب (مثال: youtube.com/playlist?list=…)'); return; }
        setVerifying(true); setError(''); setVerified(null);
        try {
            const res = await bridge.courses.verifyPlaylist(playlistUrl);
            setVerified(res);
        } catch (e) {
            setError(e.message === 'offline' ? 'لا يوجد اتصال بالإنترنت' : e.message === 'empty playlist' ? 'القائمة فارغة — لا توجد فيديوهات فيها' : e.message === 'invalid playlist link' ? 'الرابط غير صحيح أو القائمة خاصة/محذوفة' : 'تعذّر التحقق من القائمة — تأكد من الرابط وحاول مجددًا');
        } finally {
            setVerifying(false);
        }
    };

    const addCourse = async () => {
        if (!verified) return;
        setSaving(true);
        try {
            await bridge.courses.userAddCourse({ personId: coursePersonId, url: playlistUrl });
            toast(`تمت إضافة الدورة «${verified.title}» — ${arabicNum(verified.count)} حلقة`);
            onClose();
        } catch (e) {
            setError(e.message === 'course already added' ? 'هذه الدورة مضافة بالفعل' : 'تعذّرت الإضافة');
        } finally {
            setSaving(false);
        }
    };

    const addPerson = async () => {
        if (!personName.trim()) { setError('اكتب اسم الشخص أولاً'); return; }
        setSaving(true);
        try {
            await bridge.courses.userAddPerson({ name: personName, title: personTitle, bio: personBio, avatarUrl: personAvatar });
            toast(`تمت إضافة ${personName}`);
            onClose();
        } catch (e) {
            setError('تعذّرت الإضافة');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}><Settings2 size={18} color="var(--gold)" /> إدارة الدورات</h2>
                    <button className="btn btn-ghost btn-sm" onClick={onClose}><X size={15} /></button>
                </div>
                <div className="row" style={{ gap: 8, marginTop: 14 }}>
                    <button className={`btn btn-sm ${tab === 'course' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('course')}><Plus size={13} /> إضافة دورة</button>
                    <button className={`btn btn-sm ${tab === 'person' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('person')}><UserPlus size={13} /> إضافة شخص</button>
                </div>

                {tab === 'course' ? (
                    <div style={{ marginTop: 14 }}>
                        <label className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>الشخص</label>
                        <select className="input" style={{ width: '100%', marginTop: 4 }} value={coursePersonId} onChange={(e) => { setCoursePersonId(e.target.value); setVerified(null); }}>
                            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <label className="text-muted" style={{ fontSize: 12, fontWeight: 700, display: 'block', marginTop: 12 }}>رابط قائمة التشغيل (يوتيوب)</label>
                        <input className="input" style={{ width: '100%', marginTop: 4 }} placeholder="https://www.youtube.com/playlist?list=…" value={playlistUrl} onChange={(e) => { setPlaylistUrl(e.target.value); setVerified(null); }} dir="ltr" />
                        <div className="row" style={{ gap: 8, marginTop: 10 }}>
                            <button className="btn btn-gold" onClick={verify} disabled={verifying || !playlistUrl.trim()}>
                                {verifying ? <><Loader2 size={14} className="spin" /> جارٍ التحقق من القائمة وكل فيديو فيها…</> : 'تحقق من القائمة'}
                            </button>
                        </div>
                        {verified ? (
                            <div className="card" style={{ marginTop: 12, padding: 12 }}>
                                <div style={{ fontWeight: 800, fontSize: 14 }}><ShieldCheck size={14} color="var(--gold)" /> {verified.title}</div>
                                <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>{arabicNum(verified.count)} حلقة — تم التحقق من كل فيديو فيها</div>
                                <div style={{ marginTop: 8, maxHeight: 140, overflow: 'auto', fontSize: 12, lineHeight: 1.9 }}>
                                    {verified.videos.slice(0, 8).map((v) => <div key={v.videoId}>• {v.title}</div>)}
                                    {verified.videos.length > 8 ? <div className="text-muted">…و{arabicNum(verified.videos.length - 8)} حلقة أخرى</div> : null}
                                </div>
                                <button className="btn btn-gold" style={{ marginTop: 10 }} onClick={addCourse} disabled={saving}>
                                    {saving ? 'جارٍ الإضافة…' : 'أضف الدورة'}
                                </button>
                            </div>
                        ) : null}
                        <p className="text-muted" style={{ fontSize: 12, lineHeight: 1.9, marginTop: 12 }}>
                            تُضاف الدورة فقط بعد التحقق من الرابط ومن كل فيديو فيه. القوائم الخاصة أو المحذوفة أو الفارغة تُرفض برسالة واضحة.
                        </p>
                    </div>
                ) : (
                    <div style={{ marginTop: 14 }}>
                        <label className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>اسم الشخص *</label>
                        <input className="input" style={{ width: '100%', marginTop: 4 }} placeholder="مثال: الشيخ محمد حسان" value={personName} onChange={(e) => setPersonName(e.target.value)} />
                        <div className="row" style={{ gap: 8, marginTop: 10 }}>
                            <select className="input grow" value={personTitle} onChange={(e) => setPersonTitle(e.target.value)}>
                                <option value="شيخ">شيخ</option>
                                <option value="دكتور">دكتور</option>
                                <option value="مهندس">مهندس</option>
                                <option value="أستاذ">أستاذ</option>
                            </select>
                            <input className="input grow" placeholder="رابط صورة الشخص (اختياري)" value={personAvatar} onChange={(e) => setPersonAvatar(e.target.value)} dir="ltr" />
                        </div>
                        <textarea className="input" style={{ width: '100%', marginTop: 10, minHeight: 64 }} placeholder="نبذة قصيرة عنه (اختياري)" value={personBio} onChange={(e) => setPersonBio(e.target.value)} />
                        <div className="row" style={{ gap: 8, marginTop: 12 }}>
                            <button className="btn btn-gold" onClick={addPerson} disabled={saving}>{saving ? 'جارٍ الإضافة…' : 'أضف الشخص'}</button>
                        </div>
                    </div>
                )}
                {error ? (
                    <p style={{ color: 'var(--danger, #c0392b)', fontSize: 13, fontWeight: 700, marginTop: 12, lineHeight: 1.8 }}>
                        <AlertTriangle size={13} /> {error}
                    </p>
                ) : null}
            </div>
        </div>
    );
}
