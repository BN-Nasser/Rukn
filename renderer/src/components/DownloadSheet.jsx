import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    AudioLines, Ban, Clapperboard, Download, FolderOpen, HardDrive, Loader2, TriangleAlert, X,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { arabicNum } from '../lib/courses';
import {
    AUDIO_FORMATS, QUALITY_OPTIONS, buildEnqueueItems, downloadWhatLabelAr,
    formatBytesAr, isDownloadable, lessonUrl, normalizeDownloadDefaults,
    qualityOptionsFromInfo,
} from '../lib/downloads';

/* Download sheet: pick mode (video / audio-only), quality or audio
 * format, and the destination folder, then enqueue.
 *
 * Props:
 *   open, onClose
 *   lessons: [lessonModel]           (lib/courses.js videoModel shape)
 *   courseTitle: string
 *   folder: string | null            (current download folder)
 *   defaults: { mode, quality, afmt } (from الإعدادات ← التنزيلات;
 *                                    preselected on open, still editable)
 *   engineAvailable: boolean         (false → honest notice, no enqueue)
 *   onChooseFolder: () => Promise<string|void>  (parent owns the folder;
 *                                    a returned path is shown immediately)
 *   onEnqueue: (items, opts) => Promise<void>|void
 *        items = buildEnqueueItems(lessons, { courseTitle })
 *        opts  = { mode, quality, afmt, folder, courseTitle }
 *                quality is null in audio mode, afmt null in video mode.
 *   The sheet closes itself after a successful onEnqueue; a rejected
 *   promise keeps it open with the error shown.
 *
 * A single downloadable lesson fetches exact formats/sizes through
 * bridge.downloads.info(url); any failure falls back to the standard
 * qualities. Telegram lessons are listed with their reason and excluded. */

const SOURCE_LABELS = { youtube: 'يوتيوب', soundcloud: 'ساوندكلاود', telegram: 'تيليجرام' };
const MAX_LISTED = 50;
/* Rough audio estimate only (192 kbps) — always labelled «تقريبًا». */
const AUDIO_BYTES_PER_SECOND = 24 * 1024;

export default function DownloadSheet({
    open, onClose, lessons, courseTitle, folder, defaults, engineAvailable, onChooseFolder, onEnqueue,
}) {
    const [mode, setMode] = useState('video');
    const [quality, setQuality] = useState('best');
    const [afmt, setAfmt] = useState('mp3');
    const [localFolder, setLocalFolder] = useState(folder || null);
    const [info, setInfo] = useState({ status: 'idle', options: [], duration: null });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const sheetRef = useRef(null);

    const list = useMemo(() => (Array.isArray(lessons) ? lessons : []), [lessons]);
    const checked = useMemo(
        () => list.map((lesson) => ({ lesson, ...isDownloadable(lesson) })),
        [list],
    );
    const downloadable = checked.filter((c) => c.ok);
    const excluded = checked.filter((c) => !c.ok);
    const localCount = downloadable.filter((c) => c.lesson.localFile).length;
    const single = downloadable.length === 1 ? downloadable[0].lesson : null;
    const lessonsKey = list.map((l) => l && l.key).join('|');
    const engineOff = engineAvailable === false;

    /* Fresh choices every time the sheet opens for a new selection,
     * preselected from the user's download settings (التنزيلات). */
    useEffect(() => {
        if (!open) return;
        const d = normalizeDownloadDefaults({
            courses_download_mode: defaults && defaults.mode,
            courses_download_quality: defaults && defaults.quality,
            courses_download_afmt: defaults && defaults.afmt,
        });
        setMode(d.mode);
        setQuality(d.quality);
        setAfmt(d.afmt);
        setError('');
        setSubmitting(false);
        setLocalFolder(folder || null);
        if (sheetRef.current) sheetRef.current.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, lessonsKey]);

    useEffect(() => { if (folder) setLocalFolder(folder); }, [folder]);

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === 'Escape' && onClose) onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    /* Exact formats for a single lesson; standard qualities otherwise.
     * Keyed by lesson key/URL strings so a parent re-render with a fresh
     * lessons array never refetches. */
    const singleKey = single ? single.key : null;
    const singleUrl = single ? lessonUrl(single) : null;
    useEffect(() => {
        if (!open || !singleUrl || engineOff) {
            setInfo({ status: 'idle', options: [], duration: null });
            return undefined;
        }
        let alive = true;
        setInfo({ status: 'loading', options: [], duration: null });
        const fetchInfo = bridge.downloads && bridge.downloads.info;
        if (typeof fetchInfo !== 'function') {
            setInfo({ status: 'error', options: [], duration: null });
            return undefined;
        }
        Promise.resolve()
            .then(() => fetchInfo(singleUrl))
            .then((raw) => {
                if (!alive) return;
                const options = qualityOptionsFromInfo(raw);
                const duration = raw && Number(raw.duration) > 0 ? Number(raw.duration) : null;
                setInfo({ status: options.length ? 'ready' : 'error', options, duration });
            })
            .catch(() => { if (alive) setInfo({ status: 'error', options: [], duration: null }); });
        return () => { alive = false; };
    }, [open, singleKey, singleUrl, engineOff]);

    const qualityOptions = info.status === 'ready' && info.options.length ? info.options : QUALITY_OPTIONS;

    /* If the exact list lacks the picked height (e.g. the settings
     * default), fall to the nearest available height at or below it —
     * never silently up to the largest file. */
    useEffect(() => {
        if (qualityOptions.some((o) => o.value === quality)) return;
        const heights = qualityOptions.map((o) => o.height).filter(Boolean).sort((a, b) => b - a);
        const wanted = Number(quality);
        const nearest = Number.isFinite(wanted)
            ? (heights.find((h) => h <= wanted) || heights[heights.length - 1])
            : null;
        setQuality(nearest || 'best');
    }, [qualityOptions, quality]);

    if (!open) return null;

    const chosenQuality = qualityOptions.find((o) => o.value === quality) || qualityOptions[0];
    const estimate = mode === 'video'
        ? (single && chosenQuality && chosenQuality.size ? chosenQuality.size : null)
        : (single && info.duration ? info.duration * AUDIO_BYTES_PER_SECOND : null);
    const canStart = !engineOff && !submitting && downloadable.length > 0;

    const chooseFolder = async () => {
        if (!onChooseFolder) return;
        try {
            const picked = await onChooseFolder();
            if (typeof picked === 'string' && picked) setLocalFolder(picked);
        } catch (_) {
            setError('تعذّر تغيير مجلد التنزيلات. حاول مرة أخرى.');
        }
    };

    const start = async () => {
        if (!canStart || !onEnqueue) return;
        setSubmitting(true);
        setError('');
        try {
            await onEnqueue(buildEnqueueItems(list, { courseTitle }), {
                mode,
                quality: mode === 'video' ? quality : null,
                afmt: mode === 'audio' ? afmt : null,
                folder: localFolder || folder || null,
                courseTitle: courseTitle || null,
            });
            if (onClose) onClose();
        } catch (_) {
            setError('تعذّر بدء التنزيل. تحقق من محرك التنزيل والمجلد ثم حاول مرة أخرى.');
            setSubmitting(false);
        }
    };

    const title = list.length <= 1 ? 'تنزيل الدرس' : `تنزيل ${arabicNum(list.length)} دروس`;

    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
            <div
                className="sheet dl-sheet"
                role="dialog"
                aria-modal="true"
                aria-label={title}
                ref={sheetRef}
                tabIndex={-1}
            >
                <div className="dl-head">
                    <span className="dl-head-icon"><Download size={20} /></span>
                    <div className="dl-head-text">
                        <h2 className="dl-title">{title}</h2>
                        <p className="dl-subtitle">
                            {courseTitle ? `${courseTitle} — ` : ''}
                            يُحفظ على جهازك ويُشغَّل منه مباشرة دون إنترنت
                        </p>
                    </div>
                    <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="إغلاق">
                        <X size={17} />
                    </button>
                </div>

                {engineOff ? (
                    <p className="dl-alert" role="alert">
                        <TriangleAlert size={16} />
                        محرك التنزيل غير متاح حاليًا على هذا الجهاز، فلا يمكن بدء تنزيل جديد.
                    </p>
                ) : null}

                <div className="dl-lesson-list" aria-label="الدروس المختارة">
                    {checked.slice(0, MAX_LISTED).map(({ lesson, ok, reason }) => (
                        <div className={`dl-lesson-row${ok ? '' : ' dl-lesson-row-off'}`} key={lesson.key || lesson.title}>
                            {lesson.thumbnail ? (
                                <img className="dl-lesson-thumb" src={lesson.thumbnail} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                            ) : (
                                <span className="dl-lesson-thumb dl-lesson-thumb-fallback">
                                    {ok ? <Clapperboard size={18} /> : <Ban size={18} />}
                                </span>
                            )}
                            <div className="dl-lesson-body">
                                <span className="dl-lesson-title" title={lesson.title || 'درس بلا عنوان'}>{lesson.title || 'درس بلا عنوان'}</span>
                                {ok ? (
                                    <span className="dl-lesson-meta">
                                        {SOURCE_LABELS[lesson.source] || lesson.source || 'مصدر خارجي'}
                                        {lesson.localFile ? (
                                            <span className="badge ok course-badge-local">
                                                <HardDrive size={11} /> محفوظة على الجهاز
                                            </span>
                                        ) : null}
                                    </span>
                                ) : (
                                    <span className="dl-lesson-reason"><Ban size={12} /> {reason}</span>
                                )}
                            </div>
                        </div>
                    ))}
                    {checked.length > MAX_LISTED ? (
                        <p className="dl-section-note">
                            و{arabicNum(checked.length - MAX_LISTED)} درسًا آخر ضمن هذا الاختيار.
                        </p>
                    ) : null}
                    {!checked.length ? (
                        <p className="dl-section-note">لم يُختر أي درس للتنزيل.</p>
                    ) : null}
                </div>

                <div className="dl-section">
                    <div className="dl-section-head">
                        <span className="dl-section-label">نوع التنزيل</span>
                    </div>
                    <div className="dl-segment" role="group" aria-label="نوع التنزيل">
                        <button
                            type="button"
                            className={`dl-segment-btn${mode === 'video' ? ' active' : ''}`}
                            aria-pressed={mode === 'video'}
                            onClick={() => setMode('video')}
                        >
                            <Clapperboard size={16} /> فيديو
                        </button>
                        <button
                            type="button"
                            className={`dl-segment-btn${mode === 'audio' ? ' active' : ''}`}
                            aria-pressed={mode === 'audio'}
                            onClick={() => setMode('audio')}
                        >
                            <AudioLines size={16} /> صوت فقط
                        </button>
                    </div>
                </div>

                {mode === 'video' ? (
                    <div className="dl-section">
                        <div className="dl-section-head">
                            <span className="dl-section-label">الجودة</span>
                            {single && info.status === 'loading' ? (
                                <span className="dl-section-note">
                                    <Loader2 size={13} className="spin" /> جارٍ جلب الجودات الفعلية لهذا الدرس…
                                </span>
                            ) : null}
                            {single && info.status === 'ready' ? (
                                <span className="dl-section-note">جودات وأحجام فعلية من المصدر</span>
                            ) : null}
                            {single && info.status === 'error' ? (
                                <span className="dl-section-note">تعذّر جلب الجودات الفعلية — تُعرض الجودات القياسية</span>
                            ) : null}
                            {!single && downloadable.length > 1 ? (
                                <span className="dl-section-note">تُطبَّق على كل الدروس، وأقرب جودة متاحة لكل درس</span>
                            ) : null}
                        </div>
                        <div className="dl-option-grid" role="radiogroup" aria-label="جودة الفيديو">
                            {qualityOptions.map((option) => (
                                <button
                                    type="button"
                                    key={String(option.value)}
                                    role="radio"
                                    aria-checked={quality === option.value}
                                    className={`dl-option${quality === option.value ? ' active' : ''}`}
                                    onClick={() => setQuality(option.value)}
                                >
                                    <span className="dl-option-label" dir={option.height && option.value !== 'best' ? 'ltr' : undefined}>
                                        {option.label}
                                    </span>
                                    <span className="dl-option-hint">
                                        {option.size ? `نحو ${formatBytesAr(option.size)}` : option.hint || ''}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="dl-section">
                        <div className="dl-section-head">
                            <span className="dl-section-label">صيغة الصوت</span>
                            <span className="dl-section-note">يُستخرج الصوت ويُحوَّل إلى الصيغة المختارة</span>
                        </div>
                        <div className="dl-option-grid dl-option-grid-3" role="radiogroup" aria-label="صيغة الصوت">
                            {AUDIO_FORMATS.map((format) => (
                                <button
                                    type="button"
                                    key={format.value}
                                    role="radio"
                                    aria-checked={afmt === format.value}
                                    className={`dl-option${afmt === format.value ? ' active' : ''}`}
                                    onClick={() => setAfmt(format.value)}
                                >
                                    <span className="dl-option-label" dir="ltr">{format.label}</span>
                                    <span className="dl-option-hint">{format.hint}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="dl-folder-row">
                    <FolderOpen size={18} className="dl-folder-icon" />
                    <div className="dl-folder-body">
                        <span className="dl-section-label">مجلد الحفظ</span>
                        <span className="dl-folder-path" dir="ltr" title={localFolder || ''}>
                            {localFolder || 'المجلد الافتراضي للتنزيلات'}
                        </span>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={chooseFolder} disabled={!onChooseFolder}>
                        تغيير المجلد
                    </button>
                </div>

                <p className="dl-summary" aria-live="polite">
                    {downloadable.length ? (
                        <>
                            {downloadWhatLabelAr({ mode, quality, afmt })}
                            {' — يُحفظ في: '}
                            {(localFolder || folder)
                                ? <bdi dir="ltr">{localFolder || folder}</bdi>
                                : 'المجلد الافتراضي للتنزيلات'}
                            {' — '}سيُضاف {downloadable.length === 1 ? 'درس واحد' : `${arabicNum(downloadable.length)} دروس`}
                            {' '}إلى قائمة التنزيل
                            {estimate ? ` — الحجم التقريبي ${formatBytesAr(estimate)}` : ''}
                            {!estimate && downloadable.length > 1 ? ' — يظهر حجم كل درس أثناء تنزيله' : ''}
                            {localCount ? `، منها ${arabicNum(localCount)} محفوظة على الجهاز بالفعل` : ''}
                            {excluded.length ? `، ويُستثنى ${arabicNum(excluded.length)} غير قابل للتنزيل من هنا` : ''}
                            .
                        </>
                    ) : (
                        'لا يوجد درس قابل للتنزيل من هنا ضمن هذا الاختيار.'
                    )}
                </p>

                {error ? <p className="sheet-error" role="alert">{error}</p> : null}

                <div className="sheet-actions">
                    <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
                        إلغاء
                    </button>
                    <button type="button" className="btn btn-gold" onClick={start} disabled={!canStart}>
                        {submitting ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
                        {downloadable.length > 1
                            ? `بدء تنزيل ${arabicNum(downloadable.length)} دروس`
                            : 'بدء التنزيل'}
                    </button>
                </div>
            </div>
        </div>
    );
}
