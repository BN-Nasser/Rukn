import React, { useEffect, useMemo, useState } from 'react';
import {
    GraduationCap, Search, X, Play, Download, ExternalLink, ArrowRight,
    Loader2, HardDrive, Wifi, ListVideo, Users, BookOpenCheck, Trash2, CheckSquare, Square, Heart, Sparkles,
} from 'lucide-react';
import DownloadSheet from '../components/DownloadSheet';
import DownloadsPanel from '../components/DownloadsPanel';
import LocalPlayer from '../components/LocalPlayer';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts } from '../lib/hooks';
import { normalizeDownloadDefaults } from '../lib/downloads';
import { navigate, parseHash } from '../lib/router';
import {
    normalizeCatalog, searchCatalog, findPerson, findCourse,
    videoModel, resolveLocalFile, loadLocalIndex, personInitials,
    normalizeCourseText, arabicNum, personAvatarSrc, courseCoverSrcs,
} from '../lib/courses';
import EmptyState from '../components/EmptyState';
import UserCoursesPanel from '../components/UserCourses';
import { mergeUserCatalog, programPeople, ENTRY_STATUS_LABELS, KIND_LABELS } from '../lib/user-courses-core';
import { loadUserCourses } from '../lib/user-courses-store';
import {
    useLibraryTabs, SubTabsBar, CustomTabSheet, CustomTabPanel,
    FavoritesPanel, FavoriteButton, withdrawCustomTab,
} from '../components/LibraryTabs';

/* Courses catalog: people → courses → lessons, with Tuneget-powered
 * downloads (features only): any quality or audio-only into a chosen
 * folder, a premium queue inside this section, and local-first playback
 * from disk («على الجهاز») whenever the download index has the file. */
const RESULT_LIMIT = 60;

function Thumb({ src, srcs, alt, className, fallbackLabel }) {
    const candidates = (srcs && srcs.length ? srcs : [src]).filter(Boolean);
    const [index, setIndex] = useState(0);
    const key = candidates.join('|');
    useEffect(() => { setIndex(0); }, [key]);
    const current = candidates[index];
    if (!current) {
        return (
            <div className={`course-thumb-fallback ${className || ''}`} aria-hidden="true">
                <GraduationCap size={30} />
                {fallbackLabel ? <span>{fallbackLabel}</span> : null}
            </div>
        );
    }
    return <img className={className} src={current} alt={alt || ''} loading="lazy"
        onError={() => setIndex((i) => i + 1)} />;
}

/* Person photo medallion with graceful initials fallback. When the
 * catalog pins an avatar letter (م. أمجد سمير → «م») it rides as a
 * small gold badge on the photo; without a photo it is the avatar. */
function PersonAvatar({ person, className = '' }) {
    const src = personAvatarSrc(person);
    const [failed, setFailed] = useState(false);
    useEffect(() => { setFailed(false); }, [src]);
    const initials = personInitials(person);
    const showPhoto = src && !failed;
    return (
        <span className={`course-person-medallion ${className}`} aria-hidden="true">
            {showPhoto
                ? <img className="course-person-photo" src={src} alt="" loading="lazy"
                    onError={() => setFailed(true)} />
                : initials}
            {showPhoto && person.avatarInitial
                ? <span className="course-person-letter">{person.avatarInitial}</span>
                : null}
        </span>
    );
}

function SearchBox({ value, onChange, placeholder }) {
    return (
        <div className="search-shell courses-search mb-16">
            <Search size={19} className="search-icon" />
            <input
                className="input"
                style={{ padding: '13px 48px', fontSize: 15.5, borderRadius: 16 }}
                placeholder={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
            {value ? (
                <button
                    className="btn btn-icon btn-ghost"
                    style={{ position: 'absolute', insetInlineEnd: 10, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30 }}
                    onClick={() => onChange('')}
                    aria-label="مسح البحث"
                >
                    <X size={14} />
                </button>
            ) : null}
        </div>
    );
}

function DownloadButton({ small = false, onClick, label = 'تنزيل' }) {
    return (
        <button
            type="button"
            className={`btn ${small ? 'btn-icon btn-ghost' : 'btn-ghost btn-sm'} course-download-btn`}
            onClick={onClick}
            title={label}
            aria-label={label}
        >
            <Download size={small ? 15 : 14} />
            {small ? null : label}
        </button>
    );
}

/* Honest destination label, derived from where the lesson actually opens. */
function onlineBadge(model) {
    const url = model.sourceUrl || '';
    if (model.source === 'youtube' || /youtube\.com|youtu\.be/.test(url)) return 'على يوتيوب — يحتاج إنترنت';
    if (/t\.me\//.test(url)) return 'على تيليجرام — يحتاج إنترنت';
    if (model.source === 'soundcloud') return 'صوتيات من المصدر — يحتاج إنترنت';
    return 'على الإنترنت — يحتاج اتصالاً';
}

export default function CoursesPage({ personId = null, courseId = null } = {}) {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const [rawCatalog, setRawCatalog] = useState(null);
    const [userState, setUserState] = useState(() => loadUserCourses());
    /* Published owner/program entries + my own private/pending ones
     * join the catalog so they play/download like any built-in course. */
    /* Even if the program catalog fails to load, my own additions and
     * favorites stay reachable — merge over an empty base instead of
     * nulling the whole page. */
    const catalog = useMemo(
        () => mergeUserCatalog(rawCatalog || { people: [] }, userState),
        [rawCatalog, userState]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [globalQ, setGlobalQ] = useState('');
    const [personQ, setPersonQ] = useState('');
    const [courseQ, setCourseQ] = useState('');
    const [snapshot, setSnapshot] = useState(null);
    const [sheet, setSheet] = useState(null); /* { lessons, courseTitle } */
    const [player, setPlayer] = useState(null); /* { title, file, mode, thumbnail, courseTitle, personName } */
    const [selected, setSelected] = useState(() => new Set());
    /* Subtabs: «دورات البرنامج» first/default, then «إضافاتي», then
     * «المفضلة», then any custom tabs. The choice lives in the hash
     * query (?tab=mine|favorites|tab:<id>) so it survives navigation. */
    const [subtab, setSubtab] = useState(() => {
        try { return parseHash().query.tab || 'program'; } catch (_) { return 'program'; }
    });
    const [tabSheet, setTabSheet] = useState(null); /* {initial|null} */
    const lib = useLibraryTabs('courses', {
        ownerControls: settings?.books_owner_mode === true, toast,
    });
    const switchSubtab = (id) => {
        setSubtab(id);
        setGlobalQ('');
        window.location.hash = id === 'program' ? '/courses' : `/courses?tab=${encodeURIComponent(id)}`;
    };

    useEffect(() => {
        let alive = true;
        const refresh = () => bridge.downloads.list()
            .then((snap) => { if (alive) setSnapshot(snap); })
            .catch(() => { if (alive) setSnapshot({ jobs: [], index: {}, folder: null, usage: { bytes: 0, count: 0 }, engine: { available: false } }); });
        refresh();
        let off = null;
        try { off = bridge.downloads.onChanged((snap) => { if (alive) setSnapshot(snap); }); } catch (_) { /* older bridge */ }
        return () => { alive = false; if (off) off(); };
    }, []);
    useEffect(() => { setSelected(new Set()); }, [personId, courseId]);

    const dl = {
        pause: (id) => bridge.downloads.pause(id).then(setSnapshot).catch(() => {}),
        resume: (id) => bridge.downloads.resume(id).then(setSnapshot).catch(() => {}),
        cancel: (id) => bridge.downloads.cancel(id).then(setSnapshot).catch(() => {}),
        retry: (id) => bridge.downloads.retry(id).then(setSnapshot).catch(() => {}),
        remove: (id, opts) => bridge.downloads.remove(id, opts).then(setSnapshot).catch(() => {}),
        clearFinished: () => bridge.downloads.clearFinished().then(setSnapshot).catch(() => {}),
        openFolder: () => bridge.downloads.openFolder().catch(() => {}),
        reveal: (file) => bridge.downloads.reveal(file).catch(() => {}),
        play: (job) => setPlayer({
            title: job.title, file: job.file, mode: job.mode,
            thumbnail: job.thumbnail, courseTitle: job.courseTitle, personName: job.personName,
        }),
    };
    const chooseFolder = async () => {
        const res = await bridge.downloads.chooseFolder();
        if (res && res.snapshot) setSnapshot(res.snapshot);
        return res && !res.canceled ? res.folder : null;
    };
    const enqueue = async (items, opts) => {
        const res = await bridge.downloads.enqueue(items, opts);
        const snap = await bridge.downloads.list().catch(() => null);
        if (snap) setSnapshot(snap);
        if (res && res.rejected && res.rejected.length && !(res.added || []).length) {
            throw new Error(res.rejected[0].reason || 'تعذّر بدء التنزيل');
        }
        return res;
    };
    const downloadsPanel = (
        <DownloadsPanel
            snapshot={snapshot}
            onPause={dl.pause} onResume={dl.resume} onCancel={dl.cancel}
            onRetry={dl.retry} onRemove={dl.remove} onClearFinished={dl.clearFinished}
            onOpenFolder={dl.openFolder} onReveal={dl.reveal} onPlay={dl.play}
        />
    );
    const overlays = (
        <>
            <DownloadSheet
                open={Boolean(sheet)}
                onClose={() => setSheet(null)}
                lessons={sheet ? sheet.lessons : []}
                courseTitle={sheet ? sheet.courseTitle : ''}
                folder={snapshot ? snapshot.folder : null}
                defaults={normalizeDownloadDefaults(settings)}
                engineAvailable={snapshot ? Boolean(snapshot.engine && snapshot.engine.available) : false}
                onChooseFolder={chooseFolder}
                onEnqueue={enqueue}
            />
            <LocalPlayer lesson={player} onClose={() => setPlayer(null)} />
        </>
    );

    useEffect(() => {
        let alive = true;
        /* Program catalog first: desktop IPC / mobile bridge, and if
         * that path is missing (web build, dataset not bundled), fall
         * back to the catalog asset shipped with the renderer
         * (data/courses.json) before declaring the tab empty. */
        const hasPeople = (raw) => Boolean(raw && Array.isArray(raw.people) && raw.people.length);
        const fromAsset = () => fetch('./data/courses.json')
            .then((res) => { if (!res.ok) throw new Error('dataset missing: courses'); return res.json(); });
        bridge.data('courses')
            .then((raw) => (hasPeople(raw) ? raw : fromAsset()))
            .catch(() => fromAsset())
            .then((raw) => {
                if (!alive) return;
                if (!hasPeople(raw)) throw new Error('بيانات الدورات غير موجودة في هذه النسخة.');
                setRawCatalog(raw); setError(''); setLoading(false);
            })
            .catch((e) => { if (alive) { setError(e?.message || 'تعذّر تحميل الدورات'); setLoading(false); } });
        return () => { alive = false; };
    }, [loadAttempt]);

    useEffect(() => { setPersonQ(''); setCourseQ(''); }, [personId, courseId]);

    const localIndex = useMemo(() => ({ ...loadLocalIndex(), ...((snapshot && snapshot.index) || {}) }), [snapshot]);
    const person = catalog && personId ? findPerson(catalog, personId) : null;
    const found = catalog && personId && courseId ? findCourse(catalog, personId, courseId) : null;
    const course = found ? found.course : null;

    const globalResults = useMemo(
        () => (catalog && globalQ.trim() ? searchCatalog(catalog, globalQ) : null),
        [catalog, globalQ],
    );

    const personCourses = useMemo(() => {
        if (!person) return [];
        const q = normalizeCourseText(personQ);
        if (!q) return person.courses.map((c) => ({ course: c, matchedVideos: 0 }));
        return person.courses
            .map((c) => ({
                course: c,
                titleHit: normalizeCourseText(c.title).includes(q),
                matchedVideos: c.videos.filter((v) => normalizeCourseText(v.title).includes(q)).length,
            }))
            .filter((r) => r.titleHit || r.matchedVideos > 0);
    }, [person, personQ]);

    const courseVideos = useMemo(() => {
        if (!person || !course) return [];
        const q = normalizeCourseText(courseQ);
        return course.videos
            .map((video, i) => ({ video, index: i, model: resolveLocalFile(videoModel(person, course, video), localIndex) }))
            .filter((r) => !q || normalizeCourseText(r.video.title).includes(q));
    }, [person, course, courseQ, localIndex]);

    if (loading) {
        return <div className="loading-block"><Loader2 size={30} className="spinner" /><span>جاري تحميل الدورات…</span></div>;
    }
    /* «دورات البرنامج» first: built-in catalog + owner-published/
     * approved entries. My private/pending additions live below in
     * «دوراتي وقوائمي» and never mix into the program section. */
    const progPeople = programPeople(catalog.people);
    const totals = {
        people: progPeople.length,
        courses: progPeople.reduce((n, p) => n + p.courseCount, 0),
        videos: progPeople.reduce((n, p) => n + p.videoCount, 0),
    };
    /* الدورات is a main tab of its own now: no back-to-المكتبة at the top
     * level, only person/course breadcrumbs inside the tab. */
    const back = course
        ? { to: `/courses/${personId}`, label: person ? `دورات ${person.name}` : 'كل الدورات' }
        : person
            ? { to: '/courses', label: 'كل الدورات' }
            : null;

    const header = (
        <div className="page-header courses-header">
            {back ? (
                <button className="btn btn-ghost btn-sm course-back-btn mb-12" onClick={() => navigate(back.to)}>
                    <ArrowRight size={15} /> {back.label}
                </button>
            ) : null}
            <h1 className="page-title">
                <GraduationCap size={26} color="var(--accent)" /> الدورات العلمية
            </h1>
            <p className="page-sub">
                دورات البرنامج الأول، وبعدها إضافاتك الخاصة، والمفضلة — وتبويباتك اللي تعملها بنفسك
            </p>
            <div className="row wrap courses-hero-stats mt-12" style={{ gap: 8 }}>
                <span className="chip courses-stat"><Users size={14} /> {arabicNum(totals.people)} من أهل العلم</span>
                <span className="chip courses-stat"><BookOpenCheck size={14} /> {arabicNum(totals.courses)} دورة في البرنامج</span>
                <span className="chip courses-stat"><ListVideo size={14} /> {arabicNum(totals.videos)} محاضرة</span>
            </div>
        </div>
    );

    /* ---------- course view: lessons ---------- */
    if (personId && courseId) {
        if (!person || !course) {
            return (
                <div className="page courses-page" dir="rtl">
                    {header}
                    <EmptyState icon="search" title="هذه الدورة غير موجودة" desc="ربما تغيّر رابطها أو حُذفت من الكتالوج." />
                </div>
            );
        }
        const localCount = courseVideos.filter((r) => r.model.downloadState === 'downloaded').length;
        const allModels = course.videos.map((v) => resolveLocalFile(
            { ...videoModel(person, course, v), courseTitle: course.title, personName: person.name }, localIndex));
        const selectedModels = allModels.filter((m) => selected.has(m.key));
        const jobByKey = new Map(((snapshot && snapshot.jobs) || []).map((j) => [j.key, j]));
        return (
            <div className="page courses-page" dir="rtl">
                {header}
                {((snapshot && snapshot.jobs) || []).some((j) => ['queued', 'downloading', 'paused'].includes(j.state)) ? downloadsPanel : null}
                {overlays}
                <div className="card course-head mb-16">
                    <Thumb srcs={courseCoverSrcs(course)} alt={course.title} className="course-thumb course-head-thumb" fallbackLabel={personInitials(person)} />
                    <div className="grow course-head-body">
                        <h2 className="course-head-title">{course.title}</h2>
                        <p className="text-muted course-head-meta">
                            {person.name}{person.title ? ` · ${person.title}` : ''} · {arabicNum(course.videoCount)} محاضرة
                            {course.status ? ` · ${KIND_LABELS[course.kind] || 'دورة'} ${ENTRY_STATUS_LABELS[course.status] || ''}` : ''}
                            {course.category ? ` · ${course.category}` : ''}
                            {localCount ? ` · ${arabicNum(localCount)} محفوظة على الجهاز` : ''}
                        </p>
                        {course.description ? <p className="text-muted course-head-meta">{course.description}</p> : null}
                        <div className="row wrap mt-12" style={{ gap: 8 }}>
                            <FavoriteButton
                                active={lib.isFav('course', `${person.id}/${course.id}`)}
                                title={course.title}
                                onToggle={() => lib.toggleFav({
                                    kind: 'course', id: `${person.id}/${course.id}`,
                                    title: course.title, meta: person.name,
                                    personId: person.id, courseId: course.id,
                                })}
                            />
                            {course.playlistUrl ? (
                                <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(course.playlistUrl)}>
                                    <ExternalLink size={14} /> صفحة الدورة عند المصدر
                                </button>
                            ) : null}
                            <DownloadButton
                                label="تنزيل الدورة كلها"
                                onClick={() => setSheet({ lessons: allModels, courseTitle: course.title })}
                            />
                            {selectedModels.length ? (
                                <DownloadButton
                                    label={`تنزيل المحدد (${arabicNum(selectedModels.length)})`}
                                    onClick={() => setSheet({ lessons: selectedModels, courseTitle: course.title })}
                                />
                            ) : null}
                        </div>
                    </div>
                </div>

                <SearchBox value={courseQ} onChange={setCourseQ} placeholder="ابحث داخل محاضرات هذه الدورة…" />

                {!courseVideos.length ? (
                    <EmptyState icon="search" title="لا توجد محاضرات مطابقة" desc="جرّب كلمة أخرى من عنوان المحاضرة." />
                ) : (
                    <div className="course-video-list">
                        {courseVideos.map(({ video, index, model }) => {
                            const isLocal = model.downloadState === 'downloaded' && model.localFile;
                            const job = jobByKey.get(model.key);
                            const isSelected = selected.has(model.key);
                            return (
                                <div key={model.key} className="card course-video-row">
                                    <button
                                        type="button"
                                        className="btn btn-icon btn-ghost course-select-btn"
                                        aria-label={isSelected ? 'إلغاء تحديد المحاضرة' : 'تحديد المحاضرة للتنزيل'}
                                        title={isSelected ? 'إلغاء التحديد' : 'تحديد للتنزيل'}
                                        onClick={() => setSelected((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(model.key)) next.delete(model.key); else next.add(model.key);
                                            return next;
                                        })}
                                    >
                                        {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                                    </button>
                                    <span className="course-video-num">{arabicNum(index + 1)}</span>
                                    <Thumb src={model.thumbnail} alt="" className="course-video-thumb" />
                                    <div className="grow course-video-body">
                                        <div className="course-video-title">{video.title}</div>
                                        <span className={`badge ${isLocal ? 'ok course-badge-local' : 'badge-khutbah course-badge-online'}`}>
                                            {isLocal
                                                ? <><HardDrive size={12} /> على الجهاز — تُشغَّل من ملفك</>
                                                : <><Wifi size={12} /> {onlineBadge(model)}</>}
                                        </span>
                                    </div>
                                    {isLocal && job ? (
                                        <button
                                            type="button"
                                            className="btn btn-icon btn-ghost course-delete-btn"
                                            title="حذف الملف من الجهاز"
                                            aria-label={`حذف من الجهاز: ${video.title}`}
                                            onClick={() => dl.remove(job.id, { deleteFile: true })}
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    ) : (
                                        <DownloadButton
                                            small
                                            label={`تنزيل: ${video.title}`}
                                            onClick={() => setSheet({
                                                lessons: [{ ...model, courseTitle: course.title, personName: person.name }],
                                                courseTitle: course.title,
                                            })}
                                        />
                                    )}
                                    <button
                                        className="btn btn-icon btn-primary course-video-play"
                                        title={isLocal ? 'تشغيل من الجهاز' : 'فتح المحاضرة عند المصدر'}
                                        aria-label={isLocal ? `تشغيل من الجهاز: ${video.title}` : `فتح المحاضرة: ${video.title}`}
                                        onClick={() => (isLocal
                                            ? setPlayer({
                                                title: video.title, file: model.localFile,
                                                mode: job ? job.mode : undefined,
                                                thumbnail: model.thumbnail,
                                                courseTitle: course.title, personName: person.name,
                                            })
                                            : model.sourceUrl && bridge.openExternal(model.sourceUrl))}
                                    >
                                        {isLocal ? <Play size={16} /> : <ExternalLink size={15} />}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        );
    }

    /* ---------- person view: their courses ---------- */
    if (personId) {
        if (!person) {
            return (
                <div className="page courses-page" dir="rtl">
                    {header}
                    <EmptyState icon="search" title="هذا الاسم غير موجود" desc="ربما تغيّر رابطه أو حُذف من الكتالوج." />
                </div>
            );
        }
        return (
            <div className="page courses-page" dir="rtl">
                {header}
                <div className="card course-person-head mb-16">
                    <PersonAvatar person={person} />
                    <div className="grow">
                        <h2 className="course-person-name">{person.name}</h2>
                        {person.title ? <div className="course-person-title">{person.title}</div> : null}
                        {person.bio ? <p className="text-muted course-person-bio">{person.bio}</p> : null}
                        <div className="course-person-meta">
                            {arabicNum(person.courseCount)} دورة · {arabicNum(person.videoCount)} محاضرة
                        </div>
                    </div>
                    {person.channelUrl ? (
                        <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(person.channelUrl)}>
                            <ExternalLink size={14} /> القناة الرسمية
                        </button>
                    ) : null}
                </div>

                {downloadsPanel}
                {overlays}
                <SearchBox value={personQ} onChange={setPersonQ} placeholder={`ابحث في دورات ومحاضرات ${person.name}…`} />

                {!personCourses.length ? (
                    <EmptyState icon="search" title="لا توجد دورات مطابقة" desc="جرّب كلمة أخرى من عنوان الدورة أو المحاضرة." />
                ) : (
                    <div className="grid grid-3 courses-grid">
                        {personCourses.map(({ course: c, matchedVideos }) => (
                            <div
                                key={c.id}
                                role="button" tabIndex={0}
                                className="card card-hover course-card"
                                onClick={() => navigate(`/courses/${person.id}/${c.id}`)}
                                onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/courses/${person.id}/${c.id}`); }}
                            >
                                <span className="course-fav-corner">
                                    <FavoriteButton
                                        active={lib.isFav('course', `${person.id}/${c.id}`)}
                                        title={c.title}
                                        onToggle={() => lib.toggleFav({
                                            kind: 'course', id: `${person.id}/${c.id}`,
                                            title: c.title, meta: person.name,
                                            personId: person.id, courseId: c.id,
                                        })}
                                    />
                                </span>
                                <Thumb srcs={courseCoverSrcs(c)} alt={c.title} className="course-thumb" fallbackLabel={personInitials(person)} />
                                <span className="course-card-body">
                                    <span className="course-card-title">{c.title}</span>
                                    <span className="text-muted course-card-meta">
                                        <ListVideo size={13} /> {arabicNum(c.videoCount)} محاضرة
                                        {matchedVideos ? ` · طابقت ${arabicNum(matchedVideos)} محاضرة بحثك` : ''}
                                    </span>
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    /* ---------- subtabs: program / mine / favorites / custom ---------- */
    const resultCourses = globalResults ? globalResults.courses.slice(0, RESULT_LIMIT) : [];
    const resultVideos = globalResults ? globalResults.videos.slice(0, RESULT_LIMIT) : [];
    const resultTotal = globalResults ? globalResults.courses.length + globalResults.videos.length : 0;
    const activeCustom = subtab.startsWith('tab:')
        ? lib.areaTabs.find((t) => `tab:${t.id}` === subtab) : null;
    const effectiveSubtab = activeCustom || ['program', 'mine', 'favorites'].includes(subtab)
        ? subtab : 'program';
    /* Every course/playlist that can go into a custom tab or favorites. */
    const allCourseItems = catalog.people.flatMap((p) => p.courses.map((c) => ({
        id: `${p.id}/${c.id}`, title: c.title, meta: p.name, person: p, course: c,
    })));
    const courseItemById = new Map(allCourseItems.map((i) => [i.id, i]));
    const courseCard = (item) => (
        <div key={item.id} role="button" tabIndex={0}
            className="card card-hover course-card"
            onClick={() => navigate(`/courses/${item.person.id}/${item.course.id}`)}
            onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/courses/${item.person.id}/${item.course.id}`); }}>
            <span className="course-fav-corner">
                <FavoriteButton
                    active={lib.isFav('course', item.id)} title={item.title}
                    onToggle={() => lib.toggleFav({
                        kind: 'course', id: item.id, title: item.title, meta: item.meta,
                        personId: item.person.id, courseId: item.course.id,
                    })} />
            </span>
            <Thumb srcs={courseCoverSrcs(item.course)} alt={item.title} className="course-thumb"
                fallbackLabel={personInitials(item.person)} />
            <span className="course-card-body">
                <span className="course-card-title">{item.title}</span>
                <span className="text-muted course-card-meta">
                    {item.person.name}{item.person.title ? ` · ${item.person.title}` : ''} · {arabicNum(item.course.videoCount)} محاضرة
                </span>
            </span>
        </div>
    );

    return (
        <div className="page courses-page" dir="rtl">
            {header}
            {overlays}
            <SubTabsBar
                builtins={[
                    { id: 'program', label: 'دورات البرنامج', icon: BookOpenCheck, count: totals.courses },
                    { id: 'mine', label: 'إضافاتي', icon: Sparkles, count: userState.entries.length },
                    { id: 'favorites', label: 'المفضلة', icon: Heart, count: lib.favorites.length },
                ]}
                customTabs={lib.areaTabs}
                active={effectiveSubtab}
                onChange={switchSubtab}
                onAddTab={() => setTabSheet({ initial: null })}
            />
            <CustomTabSheet
                open={Boolean(tabSheet)} area="courses"
                initial={tabSheet?.initial || null}
                items={allCourseItems} isOwner={lib.isOwner}
                onClose={() => setTabSheet(null)}
                onSave={async (tab) => { await lib.saveTab(tab); switchSubtab(`tab:${tab.id}`); }}
            />

            {effectiveSubtab === 'program' ? (
                <>
                    <SearchBox value={globalQ} onChange={setGlobalQ} placeholder="ابحث في دورات البرنامج والمحاضرات…" />
                    {globalResults ? (
                        !resultTotal ? (
                            <EmptyState icon="search" title="لا توجد نتائج" desc={`لا دورة ولا محاضرة تطابق «${globalQ.trim()}».`} />
                        ) : (
                            <div className="courses-results">
                                <p className="text-muted mb-12" style={{ fontSize: 12.5, fontWeight: 700 }}>
                                    {arabicNum(globalResults.courses.length)} دورة و{arabicNum(globalResults.videos.length)} محاضرة تطابق «{globalQ.trim()}»
                                    {resultTotal > resultCourses.length + resultVideos.length ? ` — تُعرض أول ${arabicNum(RESULT_LIMIT)} من كل نوع` : ''}
                                </p>
                                {resultCourses.length ? (
                                    <>
                                        <h2 className="courses-results-head">الدورات</h2>
                                        <div className="grid grid-3 courses-grid mb-16">
                                            {resultCourses.map(({ person: p, course: c }) => courseCard({
                                                id: `${p.id}/${c.id}`, title: c.title, meta: p.name, person: p, course: c,
                                            }))}
                                        </div>
                                    </>
                                ) : null}
                                {resultVideos.length ? (
                                    <>
                                        <h2 className="courses-results-head">المحاضرات</h2>
                                        <div className="course-video-list">
                                            {resultVideos.map(({ person: p, course: c, video }) => (
                                                <button
                                                    key={`${p.id}/${c.id}/${video.videoId || video.id}`}
                                                    type="button"
                                                    className="card card-hover course-result-row"
                                                    onClick={() => navigate(`/courses/${p.id}/${c.id}`)}
                                                >
                                                    <Thumb src={video.thumbnail} alt="" className="course-video-thumb" />
                                                    <span className="grow course-video-body">
                                                        <span className="course-video-title">{video.title}</span>
                                                        <span className="text-muted course-card-meta">{c.title} · {p.name}</span>
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                ) : null}
                            </div>
                        )
                    ) : (
                        <section className="courses-program" aria-label="دورات البرنامج">
                            <div className="courses-section-head">
                                <h2><BookOpenCheck size={20} /> دورات البرنامج</h2>
                                <p>الدورات اللي بيقدمها البرنامج جاهزة ومرتّبة بأهل العلم — ومعاها أي دورة أو قائمة اعتمدها صاحب التطبيق ونشرها للكل.</p>
                            </div>
                            {!progPeople.length ? (
                                <EmptyState icon="offline" title="لا توجد دورات متاحة" desc={error || 'بيانات الدورات غير موجودة في هذه النسخة.'}>
                                    <button
                                        className="btn btn-primary mt-16"
                                        onClick={() => { setLoading(true); setLoadAttempt((n) => n + 1); }}
                                    >
                                        إعادة المحاولة
                                    </button>
                                </EmptyState>
                            ) : null}
                            <div className="grid grid-3 courses-people-grid">
                                {progPeople.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className="card card-hover course-person-card"
                                        onClick={() => navigate(`/courses/${p.id}`)}
                                    >
                                        <PersonAvatar person={p} />
                                        <span className="course-person-name">{p.name}</span>
                                        {p.title ? <span className="course-person-title">{p.title}</span> : null}
                                        {p.bio ? <span className="text-muted course-person-bio">{p.bio}</span> : null}
                                        <span className="course-person-meta">
                                            <BookOpenCheck size={13} /> {arabicNum(p.courseCount)} دورة
                                            <ListVideo size={13} /> {arabicNum(p.videoCount)} محاضرة
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            ) : null}

            {effectiveSubtab === 'mine' ? (
                <>
                    <div className="courses-section-head">
                        <h2><Sparkles size={20} /> إضافاتي</h2>
                        <p>دوراتك وقوائمك اللي ضفتها بنفسك وحالتها — الدورة برابط قائمة جاهزة واحد والبرنامج بيجلب كل فيديوهاتها، والقائمة بتجمعها فيديو فيديو.</p>
                    </div>
                    <UserCoursesPanel
                        basePeople={catalog.people}
                        ownerControls={settings?.books_owner_mode === true}
                        toast={toast}
                        onStateChange={setUserState}
                    />
                </>
            ) : null}

            {effectiveSubtab === 'favorites' ? (
                <FavoritesPanel
                    favorites={lib.favorites}
                    onOpenCourse={(f) => navigate(f.personId && f.courseId
                        ? `/courses/${f.personId}/${f.courseId}` : '/courses')}
                    onOpenBook={() => navigate('/library')}
                    onRemove={(f) => lib.toggleFav(f)}
                    onBrowse={() => switchSubtab('program')}
                />
            ) : null}

            {activeCustom ? (
                <CustomTabPanel
                    tab={activeCustom} isOwner={lib.isOwner} viewerId={lib.viewerId}
                    onEdit={(t) => setTabSheet({ initial: t })}
                    onDelete={async (t) => { await lib.removeTab(t); switchSubtab('program'); }}
                    onModerate={lib.moderateTab}
                    onWithdraw={async (t) => { await lib.saveTab(withdrawCustomTab(t)); }}
                >
                    <div className="grid grid-3 courses-grid">
                        {activeCustom.items.map((ref) => {
                            const item = courseItemById.get(ref.id);
                            return item ? courseCard(item) : (
                                <div key={ref.id} className="card course-card course-card-missing">
                                    <span className="course-card-body">
                                        <span className="course-card-title">{ref.title}</span>
                                        <span className="text-muted course-card-meta">
                                            {ref.meta ? `${ref.meta} · ` : ''}مش متاحة في الكتالوج الحالي
                                        </span>
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </CustomTabPanel>
            ) : null}

            {downloadsPanel}
        </div>
    );
}
