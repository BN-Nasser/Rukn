import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, ExternalLink, HardDrive, TriangleAlert, X } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { fileExtension, fileUrlFor, mediaKindFor } from '../lib/downloads';

/* In-app player for a downloaded lesson (local-first playback).
 *
 * Props:
 *   lesson: { title, file, mode, thumbnail?, courseTitle?, personName? }
 *           (null / no file renders nothing)
 *   onClose
 *
 * mp4/webm/mov/m4v play in a <video>, mp3/m4a/opus/… in an <audio> with
 * artwork. Containers Chromium cannot be trusted with (mkv, avi, …) —
 * and any file the element itself fails to decode — get an honest
 * fallback that opens the file in the system player via
 * bridge.openFile(file) instead of a black rectangle. Esc / overlay
 * click close; the close button receives focus on open. */

export default function LocalPlayer({ lesson, onClose }) {
    const [failed, setFailed] = useState(false);
    const [openError, setOpenError] = useState('');
    const closeRef = useRef(null);

    const file = lesson && lesson.file;
    const kind = file ? mediaKindFor(file, lesson.mode) : null;

    useEffect(() => {
        setFailed(false);
        setOpenError('');
        if (file && closeRef.current) closeRef.current.focus();
    }, [file]);

    useEffect(() => {
        if (!file) return undefined;
        const onKey = (e) => { if (e.key === 'Escape' && onClose) onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [file, onClose]);

    if (!lesson || !file) return null;

    const src = fileUrlFor(file);
    const ext = fileExtension(file);
    const subtitle = [lesson.personName, lesson.courseTitle].filter(Boolean).join(' — ');
    const showFallback = kind === 'external' || failed;

    const openExternally = async () => {
        setOpenError('');
        try {
            if (typeof bridge.openFile !== 'function') throw new Error('unavailable');
            await bridge.openFile(file);
        } catch (_) {
            setOpenError('تعذّر فتح الملف في مشغّل خارجي. جرّب إظهاره في مجلد التنزيلات وفتحه من هناك.');
        }
    };

    return (
        <div className="modal-overlay dl-player-overlay" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
            <div className="modal dl-player" role="dialog" aria-modal="true" aria-label={lesson.title || 'تشغيل الدرس'}>
                <div className="dl-head">
                    <span className="dl-head-icon"><HardDrive size={19} /></span>
                    <div className="dl-head-text">
                        <h2 className="dl-title dl-player-title">{lesson.title || 'درس محفوظ على الجهاز'}</h2>
                        <p className="dl-subtitle">
                            {subtitle ? `${subtitle} — ` : ''}
                            يُشغَّل من جهازك دون إنترنت
                        </p>
                    </div>
                    <button
                        type="button"
                        ref={closeRef}
                        className="btn btn-ghost btn-icon"
                        onClick={onClose}
                        aria-label="إغلاق المشغّل"
                    >
                        <X size={17} />
                    </button>
                </div>

                {showFallback ? (
                    <div className="dl-player-fallback">
                        {lesson.thumbnail ? (
                            <img className="dl-player-art" src={lesson.thumbnail} alt="" />
                        ) : (
                            <span className="dl-player-art dl-player-art-fallback" aria-hidden="true">
                                <TriangleAlert size={30} />
                            </span>
                        )}
                        <p className="dl-player-fallback-text">
                            {kind === 'external'
                                ? `صيغة هذا الملف${ext ? ` (${ext.toUpperCase()})` : ''} لا تُشغَّل داخل التطبيق. افتحه في مشغّل جهازك لمتابعته.`
                                : 'تعذّر تشغيل هذا الملف داخل التطبيق — قد يكون تالفًا أو بصيغة غير مدعومة. جرّب المشغّل الخارجي، أو احذفه ونزّله مجددًا.'}
                        </p>
                        <button type="button" className="btn btn-gold" onClick={openExternally}>
                            <ExternalLink size={16} /> فتح في مشغّل خارجي
                        </button>
                        {openError ? <p className="sheet-error" role="alert">{openError}</p> : null}
                    </div>
                ) : kind === 'video' ? (
                    <>
                        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                        <video
                            className="dl-player-video"
                            src={src}
                            controls
                            autoPlay
                            playsInline
                            poster={lesson.thumbnail || undefined}
                            onError={() => setFailed(true)}
                        />
                        <div className="dl-player-foot">
                            <span className="badge ok course-badge-local">
                                <HardDrive size={11} /> محفوظة على الجهاز
                            </span>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={openExternally}>
                                <ExternalLink size={14} /> فتح في مشغّل خارجي
                            </button>
                        </div>
                        {openError ? <p className="sheet-error" role="alert">{openError}</p> : null}
                    </>
                ) : (
                    <>
                        <div className="dl-player-audio">
                            {lesson.thumbnail ? (
                                <img className="dl-player-art" src={lesson.thumbnail} alt="" />
                            ) : (
                                <span className="dl-player-art dl-player-art-fallback" aria-hidden="true">
                                    <AudioLines size={34} />
                                </span>
                            )}
                            <div className="dl-player-audio-body">
                                <span className="dl-player-audio-title">{lesson.title || 'درس صوتي'}</span>
                                <span className="badge ok course-badge-local">
                                    <HardDrive size={11} /> محفوظة على الجهاز
                                    {ext ? ` · ${ext.toUpperCase()}` : ''}
                                </span>
                            </div>
                        </div>
                        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                        <audio
                            className="dl-player-audio-el"
                            src={src}
                            controls
                            autoPlay
                            onError={() => setFailed(true)}
                        />
                        <div className="dl-player-foot">
                            <span className="dl-section-note">صوت فقط — يُشغَّل من الملف المحفوظ على جهازك</span>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={openExternally}>
                                <ExternalLink size={14} /> فتح في مشغّل خارجي
                            </button>
                        </div>
                        {openError ? <p className="sheet-error" role="alert">{openError}</p> : null}
                    </>
                )}
            </div>
        </div>
    );
}
