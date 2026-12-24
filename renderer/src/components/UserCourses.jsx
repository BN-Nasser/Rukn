import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Plus, Lock, Globe2, ShieldCheck, GraduationCap, ListVideo, Pencil, Trash2,
    ArrowUp, ArrowDown, X, Check, Loader2, Link2, GripVertical, Play,
    BadgeCheck, Ban, Eye, Download, SearchCheck, CircleAlert, Clock3,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import { arabicNum, personInitials, personAvatarSrc } from '../lib/courses';
import { FavoriteButton } from './LibraryTabs';
import { loadFavorites, saveFavorites } from '../lib/library-tabs-store';
import { isFavorite, toggleFavorite } from '../lib/library-tabs-core';
import {
    ENTRY_CATEGORIES, KIND_LABELS, KIND_GUIDES, ENTRY_STATUS_LABELS, COVER_COLORS, coverOf,
    classifyKindSource, mergeFetchedCourseLessons,
    parseSourceUrl, lessonsFromSource, selectPlaylistItems, createEntry, editEntry,
    submitEntry, approveEntry, rejectEntry, withdrawEntry, createPerson, editPerson,
    moveInList, sortByOrder, diffEntryStatuses, publicCoursesCatalog,
    renameLesson, moveLesson, setLessonPosition, removeLesson, insertLessonsAt,
    lessonLinkState, VERIFY_LABELS, makeLesson,
} from '../lib/user-courses-core';
import {
    loadUserCourses, saveUserCourses, listCourseNotifications, saveCourseNotifications,
    seenEntryStatuses, saveSeenEntryStatuses, fetchYouTubePlaylist, fetchYouTubeVideoTitle,
    verifyLessonLink, backendConfigured, currentUser, submitEntryToBackend,
    publishOwnerEntryToBackend, upsertPersonToBackend, fetchApprovedEntries,
    fetchMyEntries, fetchEntryQueue, moderateEntryBackend, deleteEntryBackend,
} from '../lib/user-courses-store';

/* User courses & playlists panel — mirrors the books flow exactly:
 * private (mine only, offline) vs share (owner approval queue).
 * The owner (local owner mode or server moderator) additionally gets:
 * add a new sheikh + course (publishes immediately), edit/delete/
 * reorder owner people & entries, and the review queue with full
 * lesson-level editing before approving. */

const statusClass = (s) => `book-status st-${s}`;

function CoverPreview({ entry, personName }) {
    const cover = coverOf(entry.coverColor);
    if (entry.thumbnail) {
        return <img className="uc-card-thumb" src={entry.thumbnail} alt="" loading="lazy"
            onError={(e) => { e.currentTarget.style.display = 'none'; }} />;
    }
    return (
        <div className="uc-card-thumb uc-card-cover" style={{
            background: `linear-gradient(150deg, ${cover[2]}, ${cover[3]})`, color: cover[4],
        }}>
            {entry.kind === 'playlist' ? <ListVideo size={30} /> : <GraduationCap size={30} />}
            <span>{personInitials(personName || entry.title)}</span>
        </div>
    );
}

/* ---- playlist picker: all / range / checkboxes -------------------- */
function PlaylistPicker({ items, selected, setSelected, onDone, onCancel, busy }) {
    const [from, setFrom] = useState(1);
    const [to, setTo] = useState(items.length);
    const toggle = (id) => setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });
    const applyRange = () => setSelected(new Set(
        selectPlaylistItems(items, { mode: 'range', from, to }).map((i) => i.videoId)));
    return (
        <div className="uc-picker">
            <div className="uc-picker-head">
                <b><ListVideo size={16} /> محاضرات القائمة ({arabicNum(items.length)}) — اختر اللي يدخل</b>
                <span className="text-muted">المحدد: {arabicNum(selected.size)}</span>
            </div>
            <div className="uc-picker-tools">
                <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setSelected(new Set(items.map((i) => i.videoId)))}>الكل</button>
                <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setSelected(new Set())}>ولا واحدة</button>
                <label>من <input className="input uc-num" type="number" min="1" max={items.length}
                    value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                <label>إلى <input className="input uc-num" type="number" min="1" max={items.length}
                    value={to} onChange={(e) => setTo(e.target.value)} /></label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={applyRange}>طبّق النطاق</button>
            </div>
            <div className="uc-picker-list">
                {items.map((item, i) => (
                    <label key={item.videoId} className={`uc-picker-row${selected.has(item.videoId) ? ' on' : ''}`}>
                        <input type="checkbox" checked={selected.has(item.videoId)}
                            onChange={() => toggle(item.videoId)} />
                        <span className="uc-lesson-num">{arabicNum(i + 1)}</span>
                        {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" /> : null}
                        <span className="grow">{item.title}</span>
                    </label>
                ))}
            </div>
            <div className="sheet-actions">
                <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>إلغاء</button>
                <button type="button" className="btn btn-primary" onClick={onDone} disabled={busy || !selected.size}>
                    <Check size={15} /> ضيف المحدد ({arabicNum(selected.size)})
                </button>
            </div>
        </div>
    );
}

/* ---- lesson review editor: full freedom before save --------------- */
function LessonReview({ lessons, setLessons, toast, kind = 'course' }) {
    const [verify, setVerify] = useState({}); /* index -> {state,message} */
    const [verifying, setVerifying] = useState(false);
    const [dragAt, setDragAt] = useState(null);
    const [addUrl, setAddUrl] = useState('');
    const [addTitle, setAddTitle] = useState('');
    const [addPos, setAddPos] = useState('');
    const [addBusy, setAddBusy] = useState(false);
    const [picker, setPicker] = useState(null); /* {items, title} from another playlist */

    const verifyAll = async () => {
        setVerifying(true);
        const out = {};
        for (let i = 0; i < lessons.length; i += 1) {
            out[i] = lessonLinkState(lessons[i]) === 'broken'
                ? { state: 'broken', message: 'مفيش رابط سليم للمحاضرة دي' }
                : await verifyLessonLink(lessons[i]).catch(() => ({ state: 'unknown', message: 'تعذّر التحقق' }));
            setVerify({ ...out });
        }
        setVerifying(false);
        const broken = Object.values(out).filter((v) => v.state === 'broken').length;
        toast(broken ? `الفحص خلص: ${arabicNum(broken)} رابط تالف محتاج إصلاح أو حذف` : 'الفحص خلص: كل الروابط شغالة ✓',
            broken ? 'err' : 'ok');
    };

    /* Add a missing lesson from ANY source: video, post, audio page —
     * or another playlist (offer importing some/all at the position). */
    const addMissing = async () => {
        const parsed = parseSourceUrl(addUrl);
        if (!parsed.ok) { toast(parsed.error, 'err'); return; }
        /* A playlist is collected video by video: a bare ready-playlist
         * link never bulk-imports here (that is what a course is). A
         * video-inside-a-playlist link adds just that one video. */
        if (kind === 'playlist' && parsed.playlistId && !parsed.videoId) {
            toast(classifyKindSource('playlist', addUrl).error, 'err'); return;
        }
        setAddBusy(true);
        try {
            if (kind === 'course' && parsed.playlistId) {
                const got = await fetchYouTubePlaylist(parsed.playlistId);
                setPicker({ items: got.items, title: got.title });
                toast(parsed.isVideoInPlaylist
                    ? 'ده فيديو جوّه قائمة — اختر من القائمة اللي يدخل هنا'
                    : 'دي قائمة تشغيل — اختر منها اللي يدخل هنا');
                return;
            }
            let title = addTitle.trim();
            if (!title && parsed.source === 'youtube' && parsed.videoId) {
                title = (await fetchYouTubeVideoTitle(parsed.videoId).catch(() => ({ title: '' }))).title;
            }
            const block = lessonsFromSource(parsed, title);
            if (!block.length) { toast('ما قدرتش أطلّع محاضرة من الرابط ده', 'err'); return; }
            setLessons((prev) => insertLessonsAt(prev, block, Number(addPos) || prev.length + 1));
            setAddUrl(''); setAddTitle(''); setAddPos('');
            toast('اتضافت المحاضرة — رتّبها بحرية بالسحب أو برقم المكان');
        } catch (e) {
            toast(e.message || 'تعذّر جلب المصدر', 'err');
        } finally { setAddBusy(false); }
    };

    const brokenCount = lessons.filter((l, i) => (verify[i]?.state || lessonLinkState(l)) === 'broken').length;

    return (
        <div className="uc-review">
            <div className="uc-review-head">
                <b><SearchCheck size={16} /> مراجعة المحاضرات ({arabicNum(lessons.length)})</b>
                <span className="text-muted">عدّل الاسم، اسحب للترتيب أو اكتب رقم المكان، احذف، وضيف الناقص من أي مصدر</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={verifyAll} disabled={verifying || !lessons.length}>
                    {verifying ? <Loader2 size={14} className="spinner" /> : <BadgeCheck size={14} />} افحص كل الروابط
                </button>
                {brokenCount ? <span className="uc-broken-note"><CircleAlert size={14} /> {arabicNum(brokenCount)} رابط تالف</span> : null}
            </div>
            <div className="uc-lesson-list">
                {lessons.map((lesson, i) => {
                    const v = verify[i] || { state: lessonLinkState(lesson) };
                    const link = lesson.videoId
                        ? `https://www.youtube.com/watch?v=${lesson.videoId}`
                        : lesson.url || (lesson.telegram ? `https://t.me/${lesson.telegram}` : '');
                    return (
                        <div key={`${lesson.videoId || lesson.url || lesson.title}-${i}`}
                            className={`uc-lesson-row${v.state === 'broken' ? ' broken' : ''}${dragAt === i ? ' dragging' : ''}`}
                            draggable
                            onDragStart={() => setDragAt(i)}
                            onDragEnd={() => setDragAt(null)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                                e.preventDefault();
                                if (dragAt != null && dragAt !== i) setLessons((prev) => moveLesson(prev, dragAt, i));
                                setDragAt(null);
                            }}>
                            <span className="uc-drag" title="اسحب للترتيب"><GripVertical size={15} /></span>
                            <input className="input uc-num uc-pos" type="number" min="1" max={lessons.length}
                                value={i + 1} aria-label="رقم المكان"
                                onChange={(e) => setLessons((prev) => setLessonPosition(prev, i, e.target.value))} />
                            {lesson.thumbnail
                                ? <img className="uc-lesson-thumb" src={lesson.thumbnail} alt="" loading="lazy" />
                                : <span className="uc-lesson-thumb uc-lesson-thumb-empty"><Play size={16} /></span>}
                            <div className="grow uc-lesson-body">
                                <input className="input uc-lesson-title" value={lesson.title}
                                    aria-label="اسم المحاضرة"
                                    onChange={(e) => setLessons((prev) => renameLesson(prev, i, e.target.value))} />
                                <span className="uc-lesson-meta">
                                    {lesson.duration ? <span><Clock3 size={12} /> {lesson.duration}</span> : null}
                                    {link ? (
                                        <button type="button" className="uc-link" onClick={() => bridge.openExternal(link)}>
                                            <Link2 size={12} /> {link.replace('https://www.', '').slice(0, 52)}
                                        </button>
                                    ) : <span>بدون رابط</span>}
                                    <span className={`uc-verify st-${v.state}`} title={v.message || ''}>
                                        {VERIFY_LABELS[v.state] || v.state}
                                    </span>
                                </span>
                            </div>
                            <button type="button" className="btn btn-icon btn-ghost" title="حذف المحاضرة"
                                aria-label={`حذف: ${lesson.title}`}
                                onClick={() => setLessons((prev) => removeLesson(prev, i))}>
                                <Trash2 size={15} />
                            </button>
                        </div>
                    );
                })}
                {!lessons.length ? (
                    <p className="text-muted uc-review-empty">
                        {kind === 'playlist'
                            ? 'لسه مفيش فيديوهات — الصق رابط أول فيديو فوق وضيفه، وبعدين كمّل فيديو فيديو.'
                            : 'لسه مفيش محاضرات — الصق رابط قائمة الدورة فوق والبرنامج هيجلبها كلها، وبعدين ضيف أي محاضرة إضافية من مصدر تاني تحت.'}
                    </p>
                ) : null}
            </div>
            <div className="uc-add-missing">
                <b><Plus size={15} /> {kind === 'playlist' ? 'ضيف فيديو تاني برابطه لوحده' : 'ضيف محاضرة إضافية أو ناقصة من مصدر تاني'}</b>
                <div className="uc-add-missing-row">
                    <input className="input grow" dir="ltr" placeholder="https://… (يوتيوب / تيليجرام / موقع الشيخ / قائمة تانية)"
                        value={addUrl} onChange={(e) => setAddUrl(e.target.value)} />
                    <input className="input" placeholder="الاسم (اختياري)" value={addTitle}
                        onChange={(e) => setAddTitle(e.target.value)} />
                    <label>في مكان رقم
                        <input className="input uc-num" type="number" min="1" max={lessons.length + 1}
                            placeholder={String(lessons.length + 1)} value={addPos}
                            onChange={(e) => setAddPos(e.target.value)} />
                    </label>
                    <button type="button" className="btn btn-primary btn-sm" onClick={addMissing} disabled={addBusy || !addUrl.trim()}>
                        {addBusy ? <Loader2 size={14} className="spinner" /> : <Plus size={14} />} ضيف
                    </button>
                </div>
                <span className="text-muted">{kind === 'playlist'
                        ? 'كل رابط بيضيف فيديو واحد بس في المكان اللي تحدده — من يوتيوب أو تيليجرام أو موقع الشيخ، من أي مكان.'
                        : 'المحاضرة الإضافية ممكن تكون من أي مصدر تاني غير قائمة الدورة، وبتدخل في المكان اللي تحدده. ولو الرابط لقائمة تانية هتقدر تختار منها اللي يدخل.'}</span>
            </div>
            {picker ? (
                <PlaylistPicker
                    items={picker.items}
                    selected={picker.selected || new Set(picker.items.map((i) => i.videoId))}
                    setSelected={(fn) => setPicker((p) => ({
                        ...p,
                        selected: typeof fn === 'function'
                            ? fn(p.selected || new Set(p.items.map((i) => i.videoId))) : fn,
                    }))}
                    busy={addBusy}
                    onCancel={() => setPicker(null)}
                    onDone={() => {
                        const chosen = selectPlaylistItems(picker.items, {
                            mode: 'ids', ids: [...(picker.selected || new Set(picker.items.map((i) => i.videoId)))],
                        });
                        setLessons((prev) => insertLessonsAt(prev, chosen, Number(addPos) || prev.length + 1));
                        setPicker(null); setAddUrl(''); setAddTitle(''); setAddPos('');
                        toast(`اتضاف ${arabicNum(chosen.length)} محاضرة — رتّبهم بحرية`);
                    }}
                />
            ) : null}
        </div>
    );
}

/* ---- add / edit / approve sheet ------------------------------------
 * mode: 'user' (private vs share), 'owner' (publish immediately,
 * optional new sheikh), 'edit' (keep status), 'approve' (owner
 * reviewing a submission — full edit + lesson review, then publish). */
function EntrySheet({ open, mode, initial, people, onClose, onSave, toast }) {
    const [form, setForm] = useState(null);
    const [lessons, setLessons] = useState([]);
    const [sourceUrl, setSourceUrl] = useState('');
    const [visibility, setVisibility] = useState('private');
    const [rights, setRights] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [fetching, setFetching] = useState(false);
    const [newPerson, setNewPerson] = useState(false);

    useEffect(() => {
        if (!open) return undefined;
        const e = initial || {};
        setForm({
            kind: e.kind || 'course', title: e.title || '', category: e.category || 'أخرى',
            description: e.description || '', coverColor: e.coverColor || 'emerald',
            personId: e.personId || '', personName: e.personName || '',
            newName: '', newTitle: '', newBio: '', newChannel: '',
        });
        setLessons((e.lessons || []).map((l) => makeLesson(l)));
        setSourceUrl(e.playlistUrl || (e.sourceUrls || [])[0] || '');
        setVisibility(e.visibility === 'community' ? 'community' : 'private');
        setRights(false); setError(''); setNewPerson(false);
        const onKey = (ev) => { if (ev.key === 'Escape') onClose && onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]); /* reset only on open: parent re-renders (toasts) must
                     never wipe a half-filled form */

    if (!open || !form) return null;
    const set = (k) => (ev) => setForm((f) => ({ ...f, [k]: ev.target.value }));
    const guide = KIND_GUIDES[form.kind];
    const initialSource = initial?.playlistUrl || (initial?.sourceUrls || [])[0] || '';

    /* COURSE: one ready playlist link -> ALL its videos, automatically,
     * in playlist order. No picking a subset here; extras from another
     * source are added afterwards in the review list below. */
    const fetchCourse = async () => {
        const check = classifyKindSource('course', sourceUrl);
        if (!check.ok) { setError(check.error); return; }
        setFetching(true); setError('');
        try {
            const got = await fetchYouTubePlaylist(check.parsed.playlistId);
            if (!got.items.length) throw new Error('القائمة دي فاضية أو مش متاحة — اتأكد من الرابط');
            setLessons((prev) => mergeFetchedCourseLessons(prev, got.items));
            if (got.title && !form.title.trim()) setForm((f) => ({ ...f, title: got.title }));
            toast(`اتجلبت كل محاضرات الدورة (${arabicNum(got.items.length)}) تلقائيًا — راجعها تحت، وضيف أي محاضرة إضافية من مصدر تاني لو محتاج`);
        } catch (e) {
            setError(e.message || 'تعذّر جلب محاضرات الدورة');
        } finally { setFetching(false); }
    };

    /* PLAYLIST: every video is picked individually — one link adds
     * exactly one lesson, from anywhere. */
    const addOneVideo = async () => {
        const check = classifyKindSource('playlist', sourceUrl);
        if (!check.ok) { setError(check.error); return; }
        setFetching(true); setError('');
        try {
            const parsed = check.parsed;
            let title = '';
            if (parsed.source === 'youtube' && parsed.videoId) {
                title = (await fetchYouTubeVideoTitle(parsed.videoId).catch(() => ({ title: '' }))).title;
            }
            const block = lessonsFromSource(parsed, title);
            if (!block.length) throw new Error('الرابط ده ما طلّعش فيديو — الصق رابط فيديو واحد مباشر');
            let added = false;
            setLessons((prev) => {
                const next = insertLessonsAt(prev, block, prev.length + 1);
                added = next.length > prev.length;
                return next;
            });
            setSourceUrl('');
            toast(added
                ? `اتضاف الفيديو (${arabicNum(lessons.length + 1)} في القائمة) — الصق رابط الفيديو اللي بعده`
                : 'الفيديو ده موجود في القائمة أصلاً');
        } catch (e) {
            setError(e.message || 'تعذّر إضافة الفيديو');
        } finally { setFetching(false); }
    };

    const save = async () => {
        if (mode === 'user' && visibility === 'community' && !rights) {
            setError('لازم تأكد إن المحتوى متاح للنشر والمشاركة مجاناً'); return;
        }
        if (newPerson && !form.newName.trim()) { setError('اسم الشيخ / الشخص الجديد مطلوب'); return; }
        const isNew = mode === 'user' || mode === 'owner';
        if (isNew && !lessons.length) {
            setError(form.kind === 'course'
                ? 'الصق رابط قائمة الدورة واضغط «اجلب كل محاضرات الدورة» الأول — البرنامج هيجيبها كلها لوحده'
                : 'ضيف فيديو واحد على الأقل: الصق رابطه واضغط «ضيف الفيديو ده»، وكرر لكل فيديو');
            return;
        }
        if (form.kind === 'course' && sourceUrl.trim() && sourceUrl.trim() !== initialSource) {
            const check = classifyKindSource('course', sourceUrl);
            if (!check.ok) { setError(check.error); return; }
        }
        setError(''); setBusy(true);
        try {
            const person = people.find((p) => String(p.id) === String(form.personId));
            await onSave({
                kind: form.kind, title: form.title.trim(), category: form.category,
                description: form.description, coverColor: form.coverColor,
                personId: newPerson ? '' : form.personId,
                personName: newPerson ? form.newName.trim() : (person ? person.name : form.personName),
                newPerson: newPerson ? {
                    name: form.newName.trim(), title: form.newTitle, bio: form.newBio,
                    channelUrl: form.newChannel, coverColor: form.coverColor,
                } : null,
                sourceUrls: form.kind === 'course'
                    ? (sourceUrl.trim() ? [parseSourceUrl(sourceUrl).playlistUrl || sourceUrl.trim()] : (initial?.sourceUrls || []))
                    : (lessons.length
                        ? lessons.map((l) => (l.videoId ? `https://www.youtube.com/watch?v=${l.videoId}` : l.url || (l.telegram ? `https://t.me/${l.telegram}` : ''))).filter(Boolean)
                        : (initial?.sourceUrls || [])),
                lessons, visibility, rightsConfirmed: rights,
            });
            onClose && onClose();
        } catch (e) {
            setError(e.message || 'تعذّر الحفظ');
        } finally { setBusy(false); }
    };

    const cover = coverOf(form.coverColor);
    const heading = mode === 'owner' ? 'إضافة شيخ / دورة — نشر فوري'
        : mode === 'approve' ? 'مراجعة واعتماد — عدّل بحرية قبل النشر'
            : mode === 'edit' ? 'تعديل الدورة / القائمة'
                : form.kind === 'playlist' ? 'أضف قائمة تشغيل' : 'أضف دورة';

    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
            <div className="sheet uc-sheet" role="dialog" aria-modal="true" aria-label={heading}>
                <h2 className="sheet-title">{heading}</h2>
                {mode === 'owner' ? (
                    <p className="uc-note"><ShieldCheck size={15} /> انت المالك: الإضافة بتتنشر للكل فوراً من غير قائمة مراجعة.</p>
                ) : null}
                {mode === 'approve' && initial?.ownerName ? (
                    <p className="uc-note"><Eye size={15} /> مقدّمة من {initial.ownerName} — تقدر تعدّل العنوان والتصنيف والشيخ وكل المحاضرات قبل الاعتماد.</p>
                ) : null}
                <div className="uc-kind-toggle" role="tablist" aria-label="النوع">
                    {['course', 'playlist'].map((k) => (
                        <button key={k} type="button" role="tab" aria-selected={form.kind === k}
                            className={form.kind === k ? 'on' : ''}
                            onClick={() => { setForm((f) => ({ ...f, kind: k })); setError(''); }}>
                            {k === 'course' ? <GraduationCap size={17} /> : <ListVideo size={17} />}
                            <span className="uc-kind-text"><b>{KIND_LABELS[k]}</b><small>{KIND_GUIDES[k].tagline}</small></span>
                        </button>
                    ))}
                </div>
                <p className="uc-kind-guide">
                    {form.kind === 'course' ? <GraduationCap size={16} /> : <ListVideo size={16} />}
                    <span>{guide.how}</span>
                </p>
                <div className="uc-source-box">
                    <label className="field grow"><span className="label">{guide.sourceLabel}</span>
                        <input className="input" dir="ltr" value={sourceUrl}
                            onChange={(e) => setSourceUrl(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); (form.kind === 'course' ? fetchCourse : addOneVideo)(); }
                            }}
                            placeholder={guide.sourcePlaceholder} /></label>
                    <button type="button" className="btn btn-gold uc-source-btn"
                        onClick={form.kind === 'course' ? fetchCourse : addOneVideo}
                        disabled={fetching || !sourceUrl.trim()}>
                        {fetching ? <Loader2 size={15} className="spinner" /> : form.kind === 'course' ? <Download size={15} /> : <Plus size={15} />}
                        {guide.fetchLabel}
                    </button>
                </div>
                <p className="uc-source-hint text-muted">
                    {form.kind === 'course'
                        ? 'رابط واحد بس: قائمة يوتيوب الجاهزة (أو رابط فيديو جوّاها) — والبرنامج بيجلب كل فيديوهاتها بترتيبها. أي محاضرة من مصدر تاني بتتضاف بعد كده من «محاضرة إضافية» تحت، في المكان اللي تختاره.'
                        : `كل ضغطة بتضيف فيديو واحد برابطه — من يوتيوب أو تيليجرام أو موقع الشيخ، من أي مكان. اللي اتجمع لحد دلوقتي: ${arabicNum(lessons.length)} فيديو.`}
                </p>
                <div className="add-book-grid">
                    <div className="add-book-cover-preview" style={{
                        background: `linear-gradient(160deg, ${cover[2]}, ${cover[3]})`, color: cover[4],
                    }}>
                        {form.kind === 'playlist' ? <ListVideo size={22} /> : <GraduationCap size={22} />}
                        <b>{form.title.trim() || (form.kind === 'playlist' ? 'عنوان القائمة' : 'عنوان الدورة')}</b>
                        <span>{newPerson ? form.newName : (people.find((p) => String(p.id) === String(form.personId))?.name || form.personName || 'اسم الشيخ')}</span>
                        <i>{arabicNum(lessons.length)} محاضرة</i>
                    </div>
                    <div className="add-book-fields">
                        <label className="field"><span className="label">العنوان *</span>
                            <input className="input" value={form.title} onChange={set('title')} autoFocus /></label>
                        <label className="field"><span className="label">الشيخ / الشخص</span>
                            <select className="input" value={newPerson ? '__new__' : form.personId}
                                onChange={(e) => {
                                    if (e.target.value === '__new__') setNewPerson(true);
                                    else { setNewPerson(false); setForm((f) => ({ ...f, personId: e.target.value })); }
                                }}>
                                <option value="">بدون شيخ محدد</option>
                                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                <option value="__new__">+ شيخ / شخص جديد…</option>
                            </select></label>
                        <label className="field"><span className="label">التصنيف</span>
                            <select className="input" value={form.category} onChange={set('category')}>
                                {ENTRY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select></label>
                    </div>
                </div>
                {newPerson ? (
                    <div className="uc-new-person">
                        <label className="field"><span className="label">اسم الشيخ / الشخص الجديد *</span>
                            <input className="input" value={form.newName} onChange={set('newName')}
                                placeholder="مثال: الشيخ …" /></label>
                        <label className="field"><span className="label">لقبه / تخصصه</span>
                            <input className="input" value={form.newTitle} onChange={set('newTitle')}
                                placeholder="مثال: أستاذ الفقه المقارن" /></label>
                        <label className="field"><span className="label">نبذة عنه</span>
                            <textarea className="input" rows={2} value={form.newBio} onChange={set('newBio')} /></label>
                        <label className="field"><span className="label">رابط قناته الرسمية</span>
                            <input className="input" dir="ltr" value={form.newChannel} onChange={set('newChannel')}
                                placeholder="https://www.youtube.com/@…" /></label>
                        {mode !== 'owner' ? (
                            <span className="text-muted">الشيخ الجديد هيظهر للكل بس بعد اعتماد المالك للمشاركة؛ لو خليتها خاصة هيظهر لك انت بس.</span>
                        ) : null}
                    </div>
                ) : null}
                <label className="field"><span className="label">نبذة</span>
                    <textarea className="input" rows={2} value={form.description} onChange={set('description')}
                        placeholder={form.kind === 'playlist' ? 'سطرين يعرّفوا الطالب بالقائمة…' : 'سطرين يعرّفوا الطالب بالدورة…'} /></label>
                <div className="field"><span className="label">لون الغلاف</span>
                    <div className="cover-swatches">
                        {COVER_COLORS.map(([id, label, from, to]) => (
                            <button key={id} type="button" title={label} aria-label={label}
                                className={`cover-swatch${form.coverColor === id ? ' on' : ''}`}
                                style={{ background: `linear-gradient(150deg, ${from}, ${to})` }}
                                onClick={() => setForm((f) => ({ ...f, coverColor: id }))} />
                        ))}
                    </div>
                </div>
                <LessonReview lessons={lessons} setLessons={setLessons} toast={toast} kind={form.kind} />
                {mode === 'user' ? (
                    <div className="field"><span className="label">مين يقدر يشوفها؟</span>
                        <div className="visibility-cards">
                            <button type="button" className={`visibility-card${visibility === 'private' ? ' on' : ''}`}
                                onClick={() => setVisibility('private')}>
                                <Lock size={18} /><b>خاصة بيّا</b>
                                <span>على جهازك بس (وبتتزامن بياناتها مع نسختك الاحتياطية) — محدش غيرك يشوفها، وبتشتغل من غير نت في التنظيم والتشغيل المحلي</span>
                            </button>
                            <button type="button" className={`visibility-card${visibility === 'community' ? ' on' : ''}`}
                                onClick={() => setVisibility('community')}>
                                <Globe2 size={18} /><b>شاركها في البرنامج</b>
                                <span>بتروح قائمة مراجعة صاحب التطبيق (محمد) الأول، وبعد الاعتماد بس بتظهر لكل المستخدمين. لو رفضها هيوصلك إشعار بالسبب</span>
                            </button>
                        </div>
                    </div>
                ) : null}
                {mode === 'user' && visibility === 'community' ? (
                    <label className="rights-check">
                        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
                        <span>أؤكد إن المحتوى ده متاح للنشر والمشاركة مجاناً</span>
                    </label>
                ) : null}
                {error ? <p className="sheet-error" role="alert">{error}</p> : null}
                <div className="sheet-actions">
                    <button className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
                    <button className="btn btn-primary" onClick={save} disabled={busy}>
                        {busy ? 'بيتحفظ…'
                            : mode === 'owner' ? 'انشر فوراً'
                                : mode === 'approve' ? 'اعتمد وانشر في البرنامج'
                                    : mode === 'edit' ? 'حفظ التعديلات'
                                        : visibility === 'community' ? 'ابعت لمراجعة المالك' : 'حفظ في دوراتي'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function UserCoursesPanel({ basePeople = [], ownerControls = false, toast, onStateChange, ownerOnly = false }) {
    const [state, setState] = useState(() => loadUserCourses());
    const [remote, setRemote] = useState({ people: [], entries: [] });
    const [queue, setQueue] = useState({ isModerator: false, pending: [] });
    const [notifications, setNotifications] = useState(() => listCourseNotifications());
    const [sheet, setSheet] = useState(null); /* {mode, initial} */
    const [personEdit, setPersonEdit] = useState(null);
    const [rejectNotes, setRejectNotes] = useState({});
    const [favorites, setFavorites] = useState(() => loadFavorites());
    const stateRef = useRef(state);
    stateRef.current = state;

    const isOwner = ownerControls || queue.isModerator;
    const allPeople = useMemo(() => {
        const map = new Map();
        for (const p of basePeople) map.set(String(p.id), { id: p.id, name: p.name });
        for (const p of remote.people) map.set(String(p.id), p);
        for (const p of state.people) map.set(String(p.id), p);
        return [...map.values()];
    }, [basePeople, remote.people, state.people]);

    const emit = useCallback((local, rem) => {
        if (!onStateChange) return;
        const localIds = new Set(local.entries.map((e) => e.id));
        const peopleIds = new Set(local.people.map((p) => String(p.id)));
        onStateChange({
            people: [...local.people, ...rem.people.filter((p) => !peopleIds.has(String(p.id)))],
            entries: [...local.entries, ...rem.entries.filter((e) => !localIds.has(e.id))],
        });
    }, [onStateChange]);

    const persist = useCallback((next) => {
        const saved = saveUserCourses(next);
        setState(saved);
        emit(saved, remote);
        return saved;
    }, [emit, remote]);

    useEffect(() => { emit(stateRef.current, remote); }, [remote, emit]);

    /* Backend: approved community entries + my statuses (notifications)
     * + moderator queue. All best-effort; local works fully offline. */
    useEffect(() => {
        if (!backendConfigured()) {
            const { seen } = diffEntryStatuses(seenEntryStatuses(), stateRef.current.entries);
            saveSeenEntryStatuses(seen);
            return;
        }
        fetchApprovedEntries().then(setRemote).catch(() => {});
        fetchEntryQueue().then(setQueue).catch(() => {});
        fetchMyEntries().then((mine) => {
            if (!mine.length) return;
            const local = stateRef.current;
            let changed = false;
            const entries = local.entries.map((e) => {
                const r = mine.find((x) => x.id === e.id);
                if (r && r.status !== e.status) {
                    changed = true;
                    return { ...e, status: r.status, decisionNote: r.decisionNote, decidedAt: r.decidedAt, queuedOffline: false };
                }
                return e;
            });
            const next = changed ? saveUserCourses({ ...local, entries }) : local;
            if (changed) setState(next);
            const { notifications: fresh, seen } = diffEntryStatuses(seenEntryStatuses(), next.entries);
            saveSeenEntryStatuses(seen);
            if (fresh.length) {
                const all = [...fresh, ...listCourseNotifications()].slice(0, 50);
                saveCourseNotifications(all);
                setNotifications(all);
                fresh.forEach((n) => toast(n.message, n.kind === 'approved' ? 'ok' : 'err'));
            }
        }).catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const upsertEntry = (entry) => {
        const local = stateRef.current;
        const at = local.entries.findIndex((e) => e.id === entry.id);
        const entries = at >= 0
            ? local.entries.map((e, i) => (i === at ? entry : e))
            : [entry, ...local.entries];
        return persist({ ...local, entries });
    };

    const backendSubmit = async (entry, { owner = false } = {}) => {
        if (!backendConfigured()) {
            toast(owner
                ? 'اتنشرت على الجهاز ده — النشر لكل المستخدمين محتاج إعداد الخادم المجاني مرة واحدة (docs/COURSES.md) أو تصدير كتالوج البرنامج'
                : 'اتسجلت قيد المراجعة على الجهاز — البعت للمالك محتاج إعداد الخادم المجاني مرة واحدة (docs/COURSES.md)', 'info');
            return;
        }
        if (!currentUser()?.id) {
            toast('محفوظة محلياً قيد المراجعة — سجّل دخول من الإعدادات عشان توصل للمالك، وهتتبعت لما تسجّل', 'info');
            upsertEntry({ ...entry, queuedOffline: true });
            return;
        }
        try {
            if (owner) await publishOwnerEntryToBackend(entry);
            else await submitEntryToBackend(entry);
            toast(owner ? 'اتنشرت في البرنامج ✓' : 'اتبعتت لقائمة مراجعة صاحب التطبيق — هتظهر في البرنامج بعد الاعتماد بس');
        } catch (e) {
            upsertEntry({ ...entry, queuedOffline: true });
            toast(`محفوظة محلياً وهتتبعت لما الاتصال يرجع: ${e.message}`, 'err');
        }
    };

    /* ---- sheet save handlers ---- */
    const saveFromSheet = async (form) => {
        const user = currentUser();
        let people = stateRef.current.people;
        let personId = form.personId;
        if (form.newPerson) {
            const person = createPerson(form.newPerson);
            personId = person.id;
            people = [...people, { ...person, order: people.length }];
            persist({ ...stateRef.current, people });
            if (sheet.mode === 'owner' && backendConfigured() && user?.id) {
                upsertPersonToBackend(person).catch(() => {});
            }
        }
        const meta = { ...form, personId, ownerId: user?.id || '', ownerName: user?.name || '' };
        if (sheet.mode === 'owner') {
            const entry = createEntry(meta, { owner: true });
            upsertEntry(entry);
            await backendSubmit(entry, { owner: true });
        } else if (sheet.mode === 'approve') {
            const edited = editEntry(sheet.initial, meta);
            const approved = approveEntry(edited, { by: 'المالك' });
            upsertEntry(approved);
            setQueue((q) => ({ ...q, pending: q.pending.filter((e) => e.id !== approved.id) }));
            if (backendConfigured() && user?.id) {
                moderateEntryBackend(approved).then(() => toast('اتعتمدت واتنشرت في البرنامج ✓'))
                    .catch((e) => toast(`اتعتمدت محلياً، وبعت القرار للخادم فشل: ${e.message}`, 'err'));
            } else {
                toast('اتعتمدت واتنشرت على الجهاز ده — صدّر كتالوج البرنامج أو فعّل الخادم عشان توصل للكل', 'info');
            }
            notifyLocalDecision(approved);
        } else if (sheet.mode === 'edit') {
            upsertEntry(editEntry(sheet.initial, meta));
            toast('اتحفظت التعديلات');
        } else {
            const entry = createEntry(meta);
            upsertEntry(entry);
            if (entry.status === 'pending') await backendSubmit(entry);
            else toast('اتحفظت في دوراتك الخاصة — بتظهر لك انت بس');
        }
    };

    const notifyLocalDecision = (entry) => {
        const { notifications: fresh, seen } = diffEntryStatuses(
            { ...seenEntryStatuses(), [entry.id]: 'pending' }, [entry]);
        saveSeenEntryStatuses({ ...seenEntryStatuses(), ...seen });
        if (fresh.length && entry.origin !== 'owner') {
            const all = [...fresh, ...listCourseNotifications()].slice(0, 50);
            saveCourseNotifications(all);
            setNotifications(all);
        }
    };

    const act = async (entry, action) => {
        try {
            if (action === 'share') {
                if (!window.confirm(`مشاركة «${entry.title}» مع الكل؟\nهتروح قائمة مراجعة صاحب التطبيق الأول، وبعد الاعتماد بس هتظهر لكل المستخدمين.\nبتأكيدك انت بتقر إن المحتوى متاح للنشر مجاناً.`)) return;
                const next = submitEntry(entry, { rightsConfirmed: true, queuedOffline: !backendConfigured() });
                upsertEntry(next);
                await backendSubmit(next);
            } else if (action === 'withdraw') {
                upsertEntry(withdrawEntry(entry));
                toast('رجعت خاصة بيك بس');
            } else if (action === 'delete') {
                if (!window.confirm(`حذف «${entry.title}» نهائياً من دوراتك؟`)) return;
                persist({ ...stateRef.current, entries: stateRef.current.entries.filter((e) => e.id !== entry.id) });
                if (backendConfigured() && currentUser()?.id) deleteEntryBackend(entry.id).catch(() => {});
                toast('اتحذفت');
            } else if (action === 'approve') {
                setSheet({ mode: 'approve', initial: entry });
            } else if (action === 'reject') {
                const rejected = rejectEntry(entry, { by: 'المالك', note: rejectNotes[entry.id] || '' });
                upsertEntry(rejected);
                setQueue((q) => ({ ...q, pending: q.pending.filter((e) => e.id !== entry.id) }));
                if (backendConfigured() && currentUser()?.id) {
                    moderateEntryBackend(rejected).catch((e) => toast(`اترفضت محلياً، وبعت القرار فشل: ${e.message}`, 'err'));
                }
                notifyLocalDecision(rejected);
                toast('اترفضت — صاحبها هيوصله إشعار بالسبب');
            }
        } catch (e) {
            toast(e.message || 'تعذّر تنفيذ الإجراء', 'err');
        }
    };

    const moveEntry = (entry, dir) => {
        const mine = sortByOrder(stateRef.current.entries);
        persist({ ...stateRef.current, entries: moveInList(mine, entry.id, dir) });
    };

    const exportCatalog = () => {
        const catalog = publicCoursesCatalog(stateRef.current);
        const blob = new Blob([JSON.stringify(catalog, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'rukn-program-courses.json';
        a.click();
        URL.revokeObjectURL(a.href);
        toast(`اتصدّر كتالوج البرنامج (${arabicNum(catalog.entries.length)} دورة/قائمة منشورة) — ارفعه على استضافة مجانية`);
    };

    const mine = sortByOrder(state.entries);
    const localPending = mine.filter((e) => e.status === 'pending');
    const queueEntries = [
        ...localPending,
        ...queue.pending.filter((e) => !localPending.some((x) => x.id === e.id)),
    ];
    const personNameOf = (e) => e.personName
        || allPeople.find((p) => String(p.id) === String(e.personId))?.name || '';

    const entryCard = (entry, { inQueue = false } = {}) => (
        <article key={entry.id} className="card uc-card">
            <CoverPreview entry={entry} personName={personNameOf(entry)} />
            <div className="uc-card-body">
                <div className="row wrap" style={{ gap: 6 }}>
                    <span className={statusClass(entry.status)}>{ENTRY_STATUS_LABELS[entry.status]}</span>
                    <span className="chip">{KIND_LABELS[entry.kind]}</span>
                    {entry.category ? <span className="chip">{entry.category}</span> : null}
                    {entry.queuedOffline ? <span className="chip">مستنية الاتصال للبعت</span> : null}
                </div>
                <h3 className="uc-card-title">{entry.title}</h3>
                <p className="text-muted uc-card-meta">
                    {personNameOf(entry) ? `${personNameOf(entry)} · ` : ''}
                    {arabicNum((entry.lessons || []).length)} محاضرة
                    {inQueue && entry.ownerName ? ` · من ${entry.ownerName}` : ''}
                </p>
                {entry.description ? <p className="uc-card-desc">{entry.description}</p> : null}
                {entry.status === 'rejected' && entry.decisionNote ? (
                    <p className="uc-reject-note">سبب الرفض: {entry.decisionNote}</p>
                ) : null}
                {inQueue ? (
                    <input className="input" placeholder="سبب الرفض (اختياري — بيوصّل لصاحبها)"
                        value={rejectNotes[entry.id] || ''}
                        onChange={(e) => setRejectNotes((n) => ({ ...n, [entry.id]: e.target.value }))} />
                ) : null}
                <div className="row wrap uc-card-actions">
                    <FavoriteButton
                        active={isFavorite(favorites, 'course', `${entry.personId || (entry.personName ? `person-${entry.id}` : entry.status === 'approved' ? 'community-courses' : 'my-courses')}/${entry.id}`)}
                        title={entry.title}
                        onToggle={() => {
                            const personId = entry.personId || (entry.personName ? `person-${entry.id}`
                                : entry.status === 'approved' ? 'community-courses' : 'my-courses');
                            setFavorites((prev) => saveFavorites(toggleFavorite(prev, {
                                kind: 'course', id: `${personId}/${entry.id}`,
                                title: entry.title, meta: personNameOf(entry),
                                personId, courseId: entry.id,
                            })));
                        }} />
                    <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => navigate(`/courses/${entry.personId || (entry.status === 'approved' ? 'community-courses' : 'my-courses')}/${entry.id}`)}>
                        <Play size={14} /> افتح
                    </button>
                    {inQueue ? (
                        <>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => act(entry, 'approve')}>
                                <BadgeCheck size={14} /> راجع واعتمد
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm uc-danger" onClick={() => act(entry, 'reject')}>
                                <Ban size={14} /> ارفض
                            </button>
                        </>
                    ) : (
                        <>
                            <button type="button" className="btn btn-ghost btn-sm"
                                onClick={() => setSheet({ mode: 'edit', initial: entry })}>
                                <Pencil size={14} /> عدّل
                            </button>
                            {entry.status === 'private' || entry.status === 'rejected' ? (
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(entry, 'share')}>
                                    <Globe2 size={14} /> شارك في البرنامج
                                </button>
                            ) : null}
                            {entry.status === 'pending' || entry.status === 'approved' ? (
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(entry, 'withdraw')}>
                                    <Lock size={14} /> خلّيها خاصة
                                </button>
                            ) : null}
                            <button type="button" className="btn btn-icon btn-ghost" title="قدّم في الترتيب"
                                onClick={() => moveEntry(entry, -1)}><ArrowUp size={15} /></button>
                            <button type="button" className="btn btn-icon btn-ghost" title="أخّر في الترتيب"
                                onClick={() => moveEntry(entry, 1)}><ArrowDown size={15} /></button>
                            <button type="button" className="btn btn-icon btn-ghost uc-danger" title="حذف"
                                onClick={() => act(entry, 'delete')}><Trash2 size={15} /></button>
                        </>
                    )}
                </div>
            </div>
        </article>
    );

    return (
        <section className="uc-panel" dir="rtl">
            <div className="uc-panel-head">
                <div>
                    <h2>{ownerOnly ? 'إدارة المالك — الشيوخ والدورات' : 'إضافاتي — دوراتي وقوائمي'}</h2>
                    <p className="text-muted">
                        {isOwner
                            ? 'انت المالك: ضيف شيخًا ودورة وبتنشر فوراً، وراجع مشاركات المستخدمين قبل ما تظهر في البرنامج.'
                            : 'ضيف دورتك أو قائمة تشغيلك: خاصة بيك بس، أو شاركها في البرنامج بعد موافقة صاحب التطبيق.'}
                    </p>
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                    {isOwner ? (
                        <>
                            <button type="button" className="btn btn-gold btn-sm"
                                onClick={() => setSheet({ mode: 'owner', initial: { kind: 'course' } })}>
                                <ShieldCheck size={15} /> أضف شيخًا ودورة (نشر فوري)
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={exportCatalog}>
                                <Download size={15} /> صدّر كتالوج البرنامج
                            </button>
                        </>
                    ) : null}
                </div>
            </div>

            {!ownerOnly ? (
                <div className="uc-choice-grid">
                    <article className="uc-choice-card">
                        <span className="uc-choice-ico"><GraduationCap size={22} /></span>
                        <h3>دورة</h3>
                        <p><b>{KIND_GUIDES.course.tagline}.</b> {KIND_GUIDES.course.how}</p>
                        <button type="button" className="btn btn-primary btn-sm"
                            onClick={() => setSheet({ mode: 'user', initial: { kind: 'course' } })}>
                            <Plus size={15} /> أضف دورة
                        </button>
                    </article>
                    <article className="uc-choice-card">
                        <span className="uc-choice-ico"><ListVideo size={22} /></span>
                        <h3>قائمة تشغيل</h3>
                        <p><b>{KIND_GUIDES.playlist.tagline}.</b> {KIND_GUIDES.playlist.how}</p>
                        <button type="button" className="btn btn-ghost btn-sm"
                            onClick={() => setSheet({ mode: 'user', initial: { kind: 'playlist' } })}>
                            <ListVideo size={15} /> أضف قائمة تشغيل
                        </button>
                    </article>
                </div>
            ) : null}

            {notifications.length ? (
                <div className="uc-notifications">
                    {notifications.slice(0, 3).map((n) => (
                        <div key={n.id} className={`uc-notification ${n.kind}`}>
                            {n.kind === 'approved' ? <BadgeCheck size={16} /> : <CircleAlert size={16} />}
                            <span className="grow">{n.message}</span>
                            <button type="button" className="btn btn-icon btn-ghost" aria-label="إخفاء الإشعار"
                                onClick={() => {
                                    const next = notifications.filter((x) => x.id !== n.id);
                                    saveCourseNotifications(next);
                                    setNotifications(next);
                                }}><X size={14} /></button>
                        </div>
                    ))}
                </div>
            ) : null}

            {isOwner ? (
                <div className="uc-owner-block">
                    <h3><ShieldCheck size={16} /> قائمة مراجعة المشاركات ({arabicNum(queueEntries.length)})</h3>
                    {!queueEntries.length ? (
                        <p className="text-muted">مفيش مشاركات مستنية مراجعة دلوقتي. أي دورة أو قائمة يشاركها مستخدم هتظهر هنا قبل ما تتنشر للكل.</p>
                    ) : (
                        <div className="grid grid-3 uc-grid">{queueEntries.map((e) => entryCard(e, { inQueue: true }))}</div>
                    )}
                    {state.people.length ? (
                        <>
                            <h3 className="mt-16">الشيوخ اللي ضفتهم ({arabicNum(state.people.length)})</h3>
                            <div className="uc-people-list">
                                {sortByOrder(state.people).map((p) => (
                                    <div key={p.id} className="card uc-person-row">
                                        <span className="course-person-medallion uc-medallion">{personAvatarSrc(p)
                                            ? <img className="course-person-photo" src={personAvatarSrc(p)} alt="" loading="lazy" onError={(e) => { e.currentTarget.remove(); }} />
                                            : personInitials(p)}</span>
                                        <div className="grow">
                                            <b>{p.name}</b>
                                            {p.title ? <span className="text-muted"> · {p.title}</span> : null}
                                            {p.bio ? <p className="text-muted uc-card-desc">{p.bio}</p> : null}
                                        </div>
                                        <button type="button" className="btn btn-icon btn-ghost" title="قدّم"
                                            onClick={() => persist({ ...stateRef.current, people: moveInList(sortByOrder(stateRef.current.people), p.id, -1) })}>
                                            <ArrowUp size={15} /></button>
                                        <button type="button" className="btn btn-icon btn-ghost" title="أخّر"
                                            onClick={() => persist({ ...stateRef.current, people: moveInList(sortByOrder(stateRef.current.people), p.id, 1) })}>
                                            <ArrowDown size={15} /></button>
                                        <button type="button" className="btn btn-icon btn-ghost" title="تعديل"
                                            onClick={() => setPersonEdit(p)}><Pencil size={15} /></button>
                                        <button type="button" className="btn btn-icon btn-ghost uc-danger" title="حذف الشيخ (دوراته بتفضل)"
                                            onClick={() => {
                                                if (!window.confirm(`حذف «${p.name}» من قائمة الشيوخ؟ دوراته المنشورة هتفضل موجودة.`)) return;
                                                persist({ ...stateRef.current, people: stateRef.current.people.filter((x) => x.id !== p.id) });
                                            }}><Trash2 size={15} /></button>
                                    </div>
                                ))}
                            </div>
                        </>
                    ) : null}
                </div>
            ) : null}

            {!ownerOnly || mine.length ? (
                <>
                    <h3 className="uc-mine-head">إضافاتي ({arabicNum(mine.length)})</h3>
                    {!mine.length ? (
                        <p className="text-muted uc-empty">
                            لسه ما ضفتش حاجة — «دورة» برابط قائمة جاهزة واحد والبرنامج بيجيب كل فيديوهاتها،
                            أو «قائمة تشغيل» بتجمعها انت فيديو فيديو من أي مكان. خليها خاصة بيك أو شاركها في البرنامج بعد موافقة المالك.
                        </p>
                    ) : (
                        <div className="grid grid-3 uc-grid">{mine.map((e) => entryCard(e))}</div>
                    )}
                </>
            ) : null}

            <EntrySheet
                open={Boolean(sheet)} mode={sheet?.mode || 'user'} initial={sheet?.initial || null}
                people={allPeople} toast={toast}
                onClose={() => setSheet(null)} onSave={saveFromSheet}
            />
            {personEdit ? (
                <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget) setPersonEdit(null); }}>
                    <div className="sheet uc-sheet" role="dialog" aria-modal="true" aria-label="تعديل شيخ">
                        <h2 className="sheet-title">تعديل {personEdit.name}</h2>
                        {['name', 'title', 'channelUrl'].map((k) => (
                            <label key={k} className="field">
                                <span className="label">{{ name: 'الاسم', title: 'اللقب / التخصص', channelUrl: 'رابط القناة الرسمية' }[k]}</span>
                                <input className="input" dir={k === 'channelUrl' ? 'ltr' : undefined}
                                    value={personEdit[k] || ''}
                                    onChange={(e) => setPersonEdit((p) => ({ ...p, [k]: e.target.value }))} />
                            </label>
                        ))}
                        <label className="field"><span className="label">نبذة</span>
                            <textarea className="input" rows={3} value={personEdit.bio || ''}
                                onChange={(e) => setPersonEdit((p) => ({ ...p, bio: e.target.value }))} /></label>
                        <div className="sheet-actions">
                            <button className="btn btn-ghost" onClick={() => setPersonEdit(null)}>إلغاء</button>
                            <button className="btn btn-primary" onClick={() => {
                                try {
                                    const next = editPerson(
                                        stateRef.current.people.find((p) => p.id === personEdit.id), personEdit);
                                    persist({
                                        ...stateRef.current,
                                        people: stateRef.current.people.map((p) => (p.id === next.id ? next : p)),
                                    });
                                    if (backendConfigured() && currentUser()?.id) upsertPersonToBackend(next).catch(() => {});
                                    setPersonEdit(null);
                                    toast('اتحفظ تعديل الشيخ');
                                } catch (e) { toast(e.message, 'err'); }
                            }}>حفظ</button>
                        </div>
                    </div>
                </div>
            ) : null}
        </section>
    );
}
