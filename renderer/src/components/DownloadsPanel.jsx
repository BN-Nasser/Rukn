import React from 'react';
import {
    AudioLines, Ban, CheckCircle2, Clapperboard, Download, Eraser, FolderOpen,
    HardDrive, Hourglass, Loader2, Pause, Play, RotateCcw, TriangleAlert, Trash2, X,
} from 'lucide-react';
import { arabicNum } from '../lib/courses';
import {
    formatBytesAr, formatEtaAr, formatSpeedAr, isActiveState, isFinishedState,
    jobErrorLabelAr, jobStateLabelAr, modeLabelAr, qualityLabelAr,
} from '../lib/downloads';

/* Premium download queue section.
 *
 * Props:
 *   snapshot: { jobs, index, folder, usage: {bytes,count}, engine: {available} }
 *             (null/undefined renders the purposeful empty state)
 *   onPause(id), onResume(id), onCancel(id), onRetry(id)
 *   onRemove(id, { deleteFile }) — done jobs pass deleteFile:true
 *             («حذف من الجهاز»), error/cancelled pass false (list only)
 *   onClearFinished(), onOpenFolder(), onReveal(file), onPlay(job)
 * Any missing callback simply hides its button. */

const STATE_RANK = { downloading: 0, queued: 1, paused: 2, error: 3, done: 4, cancelled: 5 };

const STATE_ICONS = {
    queued: Hourglass,
    downloading: Loader2,
    paused: Pause,
    done: CheckCircle2,
    error: TriangleAlert,
    cancelled: Ban,
};

const jobTime = (job) => {
    const n = Number(job.createdAt);
    if (Number.isFinite(n) && n > 0) return n;
    const parsed = Date.parse(job.createdAt); /* service stamps ISO strings */
    return Number.isFinite(parsed) ? parsed : 0;
};

function sortedJobs(jobs) {
    return [...jobs].sort((a, b) => {
        const rank = (STATE_RANK[a.state] ?? 9) - (STATE_RANK[b.state] ?? 9);
        if (rank) return rank;
        const at = jobTime(a);
        const bt = jobTime(b);
        /* Active jobs keep queue order; finished ones newest first. */
        return isActiveState(a.state) ? at - bt : bt - at;
    });
}

function JobActions({ job, handlers }) {
    const { onPause, onResume, onCancel, onRetry, onRemove, onReveal, onPlay } = handlers;
    const btn = (label, Icon, onClick, className = 'btn btn-ghost btn-sm') => (
        onClick ? (
            <button type="button" className={className} onClick={onClick} aria-label={`${label}: ${job.title || ''}`} title={label}>
                <Icon size={14} /> {label}
            </button>
        ) : null
    );

    switch (job.state) {
        case 'downloading':
            return (
                <>
                    {btn('إيقاف مؤقت', Pause, onPause && (() => onPause(job.id)))}
                    {btn('إلغاء', X, onCancel && (() => onCancel(job.id)), 'btn btn-danger btn-sm')}
                </>
            );
        case 'queued':
            return <>{btn('إلغاء', X, onCancel && (() => onCancel(job.id)), 'btn btn-danger btn-sm')}</>;
        case 'paused':
            return (
                <>
                    {btn('استئناف', Play, onResume && (() => onResume(job.id)), 'btn btn-primary btn-sm')}
                    {btn('إلغاء', X, onCancel && (() => onCancel(job.id)), 'btn btn-danger btn-sm')}
                </>
            );
        case 'error':
        case 'cancelled':
            return (
                <>
                    {btn('إعادة المحاولة', RotateCcw, onRetry && (() => onRetry(job.id)), 'btn btn-primary btn-sm')}
                    {btn('إزالة من القائمة', Trash2, onRemove && (() => onRemove(job.id, { deleteFile: false })))}
                </>
            );
        case 'done':
            return (
                <>
                    {job.file ? btn('تشغيل', Play, onPlay && (() => onPlay(job)), 'btn btn-gold btn-sm') : null}
                    {job.file ? btn('إظهار الملف', FolderOpen, onReveal && (() => onReveal(job.file))) : null}
                    {btn('حذف من الجهاز', Trash2, onRemove && (() => onRemove(job.id, { deleteFile: true })), 'btn btn-danger btn-sm')}
                </>
            );
        default:
            return null;
    }
}

function JobRow({ job, handlers }) {
    const StateIcon = STATE_ICONS[job.state] || Hourglass;
    const pct = Math.max(0, Math.min(100, Number(job.pct) || 0));
    const showBar = isActiveState(job.state);
    const meta = [];
    if (job.state === 'downloading') {
        meta.push(`اكتمل ${arabicNum(Math.round(pct))}٪`);
        if (job.speed) meta.push(formatSpeedAr(job.speed));
        if (job.eta != null) meta.push(formatEtaAr(job.eta));
        if (job.size) meta.push(`الحجم ${formatBytesAr(job.size)}`);
    } else if (job.state === 'paused') {
        meta.push(`توقف عند ${arabicNum(Math.round(pct))}٪`);
        if (job.size) meta.push(`الحجم ${formatBytesAr(job.size)}`);
    } else if (job.state === 'done') {
        if (job.size) meta.push(formatBytesAr(job.size));
        meta.push('يُشغَّل من الجهاز دون إنترنت');
    } else if (job.state === 'queued') {
        meta.push('سيبدأ تلقائيًا عند دوره');
    }

    return (
        <article className={`dl-job dl-job-${job.state || 'queued'}`}>
            {job.thumbnail ? (
                <img className="dl-job-thumb" src={job.thumbnail} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
            ) : (
                <span className="dl-job-thumb dl-job-thumb-fallback" aria-hidden="true">
                    {job.mode === 'audio' ? <AudioLines size={20} /> : <Clapperboard size={20} />}
                </span>
            )}
            <div className="dl-job-body">
                <div className="dl-job-top">
                    <h3 className="dl-job-title" title={job.title || 'درس بلا عنوان'}>{job.title || 'درس بلا عنوان'}</h3>
                    <span className={`badge dl-state-badge dl-state-${job.state || 'queued'}`}>
                        <StateIcon size={12} className={job.state === 'downloading' ? 'spin' : undefined} />
                        {jobStateLabelAr(job.state)}
                    </span>
                </div>
                <p className="dl-job-meta">
                    {[job.personName, job.courseTitle].filter(Boolean).join(' — ')}
                    {(job.personName || job.courseTitle) ? ' · ' : ''}
                    {modeLabelAr(job.mode)}
                    {job.mode === 'audio'
                        ? (job.afmt ? ` · ${String(job.afmt).toUpperCase()}` : '')
                        : ` · ${qualityLabelAr(job.quality)}`}
                </p>
                {showBar ? (
                    <div
                        className="progress dl-job-progress"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(pct)}
                        aria-label={`تقدم تنزيل ${job.title || 'الدرس'}`}
                    >
                        <div style={{ width: `${job.state === 'queued' ? 0 : pct}%` }} />
                    </div>
                ) : null}
                {meta.length ? <p className="dl-job-stats">{meta.join(' · ')}</p> : null}
                {job.state === 'error' ? (
                    <p className="dl-job-error" role="alert">
                        {jobErrorLabelAr(job.error)}
                        {job.error ? (
                            <span className="dl-job-error-raw" dir="ltr" title={String(job.error)}>
                                {String(job.error)}
                            </span>
                        ) : null}
                    </p>
                ) : null}
            </div>
            <div className="dl-job-actions">
                <JobActions job={job} handlers={handlers} />
            </div>
        </article>
    );
}

export default function DownloadsPanel({
    snapshot, onPause, onResume, onCancel, onRetry, onRemove,
    onClearFinished, onOpenFolder, onReveal, onPlay,
}) {
    const jobs = sortedJobs(snapshot && Array.isArray(snapshot.jobs) ? snapshot.jobs : []);
    const usage = (snapshot && snapshot.usage) || {};
    const folder = snapshot && snapshot.folder;
    const engineOff = Boolean(snapshot && snapshot.engine && snapshot.engine.available === false);
    const activeCount = jobs.filter((j) => isActiveState(j.state)).length;
    const doneCount = jobs.filter((j) => j.state === 'done').length;
    const finishedCount = jobs.filter((j) => isFinishedState(j.state)).length;
    const handlers = { onPause, onResume, onCancel, onRetry, onRemove, onReveal, onPlay };

    return (
        <section className="card dl-panel" aria-label="التنزيلات">
            <header className="dl-panel-head">
                <span className="dl-head-icon"><Download size={20} /></span>
                <div className="dl-head-text">
                    <h2 className="dl-title">التنزيلات</h2>
                    <p className="dl-subtitle">
                        {jobs.length
                            ? [
                                activeCount ? `${arabicNum(activeCount)} قيد التنزيل أو الانتظار` : null,
                                doneCount ? `${arabicNum(doneCount)} محفوظة على الجهاز` : null,
                                usage.bytes ? `تشغل ${formatBytesAr(usage.bytes)}` : null,
                            ].filter(Boolean).join(' · ') || 'قائمة التنزيلات'
                            : 'دروسك المحفوظة على الجهاز، تُشغَّل دون إنترنت'}
                    </p>
                </div>
                <div className="dl-panel-head-actions">
                    {finishedCount && onClearFinished ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={onClearFinished}>
                            <Eraser size={14} /> مسح المنتهية
                        </button>
                    ) : null}
                    {onOpenFolder ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenFolder}>
                            <FolderOpen size={14} /> فتح المجلد
                        </button>
                    ) : null}
                </div>
            </header>

            <div className="dl-panel-folder">
                <HardDrive size={15} className="dl-folder-icon" />
                <span className="dl-folder-path" dir="ltr" title={folder || ''}>
                    {folder || 'المجلد الافتراضي للتنزيلات'}
                </span>
                {usage.count != null ? (
                    <span className="badge badge-khutbah">
                        {arabicNum(usage.count)} ملفًا · {formatBytesAr(usage.bytes || 0)}
                    </span>
                ) : null}
            </div>

            {engineOff ? (
                <p className="dl-alert" role="alert">
                    <TriangleAlert size={16} />
                    محرك التنزيل غير متاح حاليًا على هذا الجهاز — الدروس المحفوظة سابقًا ما تزال قابلة للتشغيل.
                </p>
            ) : null}

            {jobs.length ? (
                <div className="dl-job-list">
                    {jobs.map((job) => (
                        <JobRow key={job.id || job.key} job={job} handlers={handlers} />
                    ))}
                </div>
            ) : (
                <div className="dl-empty">
                    <span className="dl-empty-icon"><Download size={26} /></span>
                    <div className="dl-empty-body">
                        <h3>لا تنزيلات بعد</h3>
                        <p>
                            افتح أي دورة واختر «تنزيل» بجانب الدرس — بالجودة التي تريدها أو صوتًا فقط —
                            وسيُحفظ هنا على جهازك ليُشغَّل مباشرة دون إنترنت.
                        </p>
                        <div className="dl-empty-chips">
                            <span className="chip"><Clapperboard size={13} /> أي جودة فيديو</span>
                            <span className="chip"><AudioLines size={13} /> صوت فقط MP3 / M4A / Opus</span>
                            <span className="chip"><FolderOpen size={13} /> مجلد من اختيارك</span>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
