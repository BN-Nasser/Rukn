import React, { useEffect, useMemo, useState } from 'react';
import {
    GraduationCap, Search, X, Play, Download, ExternalLink, ArrowRight,
    Loader2, HardDrive, Wifi, ListVideo, Users, BookOpenCheck,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import {
    normalizeCatalog, searchCatalog, findPerson, findCourse,
    videoModel, resolveLocalFile, loadLocalIndex, personInitials,
    normalizeCourseText, arabicNum,
} from '../lib/courses';
import EmptyState from '../components/EmptyState';

/* Courses catalog (Stage 3): people → courses → lessons.
 * Lessons play from their real online home (YouTube / Telegram / the
 * sheikh's site) and are labelled as needing internet — unless the local
 * index (written later by the Tuneget download engine) has the file on
 * disk, in which case playback is local-first. Downloading itself is NOT
 * implemented yet, so every download button is honestly disabled. */

const DOWNLOAD_LABEL = 'التنزيل قادم مع محرك Tuneget';
const RESULT_LIMIT = 60;

function Thumb({ src, alt, className, fallbackLabel }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => { setFailed(false); }, [src]);
    if (!src || failed) {
        return (
            <div className={`course-thumb-fallback ${className || ''}`} aria-hidden="true">
                <GraduationCap size={30} />
                {fallbackLabel ? <span>{fallbackLabel}</span> : null}
            </div>
        );
    }
    return <img className={className} src={src} alt={alt || ''} loading="lazy" onError={() => setFailed(true)} />;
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

function DownloadButton({ small = false }) {
    return (
        <button
            type="button"
            className={`btn ${small ? 'btn-icon btn-ghost' : 'btn-ghost btn-sm'} course-download-btn`}
            disabled
            title={DOWNLOAD_LABEL}
            aria-label={DOWNLOAD_LABEL}
        >
            <Download size={small ? 15 : 14} />
            {small ? null : DOWNLOAD_LABEL}
        </button>
    );
}

/* Honest destination label, derived from where the lesson actually opens. */
function onlineBadge(model) {
    const url = model.sourceUrl || '';
    if (model.source === 'youtube' || /youtube\.com|youtu\.be/.test(url)) return 'على يوتيوب — يحتاج إنترنت';
    if (/t\.me\//.test(url)) return 'على تيليجرام — يحتاج إنترنت';
    if (model.source === 'soundcloud') return 'صوتيات على موقع الشيخ — يحتاج إنترنت';
    return 'على الإنترنت — يحتاج اتصالاً';
}

export default function CoursesPage({ personId = null, courseId = null } = {}) {
    const [catalog, setCatalog] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [globalQ, setGlobalQ] = useState('');
    const [personQ, setPersonQ] = useState('');
    const [courseQ, setCourseQ] = useState('');

    useEffect(() => {
        let alive = true;
        bridge.data('courses')
            .then((raw) => { if (alive) { setCatalog(normalizeCatalog(raw)); setLoading(false); } })
            .catch((e) => { if (alive) { setError(e?.message || 'تعذّر تحميل الدورات'); setLoading(false); } });
        return () => { alive = false; };
    }, []);

    useEffect(() => { setPersonQ(''); setCourseQ(''); }, [personId, courseId]);

    const localIndex = useMemo(() => loadLocalIndex(), []);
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
    if (error || !catalog || !catalog.people.length) {
        return (
            <div className="page courses-page" dir="rtl">
                <EmptyState icon="offline" title="لا توجد دورات متاحة" desc={error || 'بيانات الدورات غير موجودة في هذه النسخة.'}>
                    <button className="btn btn-primary mt-16" onClick={() => navigate('/library')}>العودة إلى المكتبة</button>
                </EmptyState>
            </div>
        );
    }

    const { totals } = catalog;
    const back = course
        ? { to: `/courses/${personId}`, label: person ? `دورات ${person.name}` : 'كل الدورات' }
        : person
            ? { to: '/courses', label: 'كل الدورات' }
            : { to: '/library', label: 'المكتبة' };

    const header = (
        <div className="page-header courses-header">
            <button className="btn btn-ghost btn-sm course-back-btn mb-12" onClick={() => navigate(back.to)}>
                <ArrowRight size={15} /> {back.label}
            </button>
            <h1 className="page-title">
                <GraduationCap size={26} color="var(--accent)" /> الدورات العلمية
            </h1>
            <p className="page-sub">
                سلاسل علمية مرتّبة بالدروس — التشغيل من مصدرها على الإنترنت ما لم تكن محفوظة على جهازك
            </p>
            <div className="row wrap courses-hero-stats mt-12" style={{ gap: 8 }}>
                <span className="chip courses-stat"><Users size={14} /> {arabicNum(totals.people)} من أهل العلم</span>
                <span className="chip courses-stat"><BookOpenCheck size={14} /> {arabicNum(totals.courses)} دورة</span>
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
        return (
            <div className="page courses-page" dir="rtl">
                {header}
                <div className="card course-head mb-16">
                    <Thumb src={course.thumbnail} alt={course.title} className="course-thumb course-head-thumb" fallbackLabel={personInitials(person.name)} />
                    <div className="grow course-head-body">
                        <h2 className="course-head-title">{course.title}</h2>
                        <p className="text-muted course-head-meta">
                            {person.name} · {arabicNum(course.videoCount)} محاضرة
                            {localCount ? ` · ${arabicNum(localCount)} محفوظة على الجهاز` : ''}
                        </p>
                        <div className="row wrap mt-12" style={{ gap: 8 }}>
                            {course.playlistUrl ? (
                                <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(course.playlistUrl)}>
                                    <ExternalLink size={14} /> صفحة الدورة عند المصدر
                                </button>
                            ) : null}
                            <DownloadButton />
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
                            return (
                                <div key={model.key} className="card course-video-row">
                                    <span className="course-video-num">{arabicNum(index + 1)}</span>
                                    <Thumb src={model.thumbnail} alt="" className="course-video-thumb" />
                                    <div className="grow course-video-body">
                                        <div className="course-video-title">{video.title}</div>
                                        <span className={`badge ${isLocal ? 'ok course-badge-local' : 'badge-khutbah course-badge-online'}`}>
                                            {isLocal
                                                ? <><HardDrive size={12} /> محفوظة على الجهاز</>
                                                : <><Wifi size={12} /> {onlineBadge(model)}</>}
                                        </span>
                                    </div>
                                    <DownloadButton small />
                                    <button
                                        className="btn btn-icon btn-primary course-video-play"
                                        title={isLocal ? 'تشغيل من الجهاز' : 'فتح المحاضرة عند المصدر'}
                                        aria-label={isLocal ? `تشغيل من الجهاز: ${video.title}` : `فتح المحاضرة: ${video.title}`}
                                        onClick={() => (isLocal ? bridge.openFile(model.localFile) : model.sourceUrl && bridge.openExternal(model.sourceUrl))}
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
                    <div className="course-person-medallion" aria-hidden="true">{personInitials(person.name)}</div>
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

                <SearchBox value={personQ} onChange={setPersonQ} placeholder={`ابحث في دورات ومحاضرات ${person.name}…`} />

                {!personCourses.length ? (
                    <EmptyState icon="search" title="لا توجد دورات مطابقة" desc="جرّب كلمة أخرى من عنوان الدورة أو المحاضرة." />
                ) : (
                    <div className="grid grid-3 courses-grid">
                        {personCourses.map(({ course: c, matchedVideos }) => (
                            <button
                                key={c.id}
                                type="button"
                                className="card card-hover course-card"
                                onClick={() => navigate(`/courses/${person.id}/${c.id}`)}
                            >
                                <Thumb src={c.thumbnail} alt={c.title} className="course-thumb" fallbackLabel={personInitials(person.name)} />
                                <span className="course-card-body">
                                    <span className="course-card-title">{c.title}</span>
                                    <span className="text-muted course-card-meta">
                                        <ListVideo size={13} /> {arabicNum(c.videoCount)} محاضرة
                                        {matchedVideos ? ` · طابقت ${arabicNum(matchedVideos)} محاضرة بحثك` : ''}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    /* ---------- people view + global search ---------- */
    const resultCourses = globalResults ? globalResults.courses.slice(0, RESULT_LIMIT) : [];
    const resultVideos = globalResults ? globalResults.videos.slice(0, RESULT_LIMIT) : [];
    const resultTotal = globalResults ? globalResults.courses.length + globalResults.videos.length : 0;

    return (
        <div className="page courses-page" dir="rtl">
            {header}
            <SearchBox value={globalQ} onChange={setGlobalQ} placeholder="ابحث في كل الدورات والمحاضرات…" />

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
                                    {resultCourses.map(({ person: p, course: c }) => (
                                        <button
                                            key={`${p.id}/${c.id}`}
                                            type="button"
                                            className="card card-hover course-card"
                                            onClick={() => navigate(`/courses/${p.id}/${c.id}`)}
                                        >
                                            <Thumb src={c.thumbnail} alt={c.title} className="course-thumb" fallbackLabel={personInitials(p.name)} />
                                            <span className="course-card-body">
                                                <span className="course-card-title">{c.title}</span>
                                                <span className="text-muted course-card-meta">
                                                    {p.name} · {arabicNum(c.videoCount)} محاضرة
                                                </span>
                                            </span>
                                        </button>
                                    ))}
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
                <div className="grid grid-3 courses-people-grid">
                    {catalog.people.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            className="card card-hover course-person-card"
                            onClick={() => navigate(`/courses/${p.id}`)}
                        >
                            <span className="course-person-medallion" aria-hidden="true">{personInitials(p.name)}</span>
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
            )}
            {!globalResults ? (
                <section className="courses-featured">
                    <h2>دورات مختارة للبدء</h2>
                    <div className="grid grid-3 courses-grid">
                        {catalog.people.flatMap((p) => (p.courses || []).slice(0, 2).map((c) => ({ p, c }))).map(({ p, c }) => (
                            <button key={`f-${p.id}/${c.id}`} type="button" className="card card-hover course-card"
                                onClick={() => navigate(`/courses/${p.id}/${c.id}`)}>
                                <Thumb src={c.thumbnail} alt={c.title} className="course-thumb" fallbackLabel={personInitials(p.name)} />
                                <span className="course-card-body">
                                    <span className="course-card-title">{c.title}</span>
                                    <span className="text-muted course-card-meta">{p.name} · {arabicNum(c.videoCount)} محاضرة</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
