/* Rukn 1.1.10 — Course player.
 * Layout mirrors the video player on amgadsamir.com: a large 16:9
 * player on top, title + controls below it.
 *
 * Playback order (ad-free first):
 *   1. Local download (offline, never any ads).
 *   2. Rukn's own player fed by a yt-dlp stream URL (YouTube /
 *      SoundCloud) — no YouTube ads, because it is not the YouTube
 *      player at all. Any quality can come back as separate
 *      video+audio streams, played with a synced <audio> element.
 *   3. SoundCloud episodes: official SoundCloud widget embed.
 *   4. Telegram episodes: t.me embed.
 *   5. LAST RESORT: plain youtube-nocookie iframe embed — the UI
 *      says honestly that ads may appear on this path.
 */
import { useEffect, useRef, useState } from 'react';
import { Play, AlertTriangle, Loader2, RefreshCw, Video, Music, Download, ExternalLink, Maximize, Minimize, Headphones } from 'lucide-react';
import * as bridge from '../lib/bridge.js';
import { useReaderFullscreen } from '../lib/fullscreen.js';
import { youtubeEmbedUrl, soundcloudEmbedUrl, telegramEmbedUrl, openOriginalUrl, openOriginalLabel, localCourseFileUrl } from '../lib/courses.js';

export default function CoursePlayer({ episode, personId, courseId, personName, localFile, audioOnly, quality, onQualityChange, onAudioOnlyChange, onDownload, onWatched, backgroundAudio, onBackgroundAudioChange }) {
    const [status, setStatus] = useState('idle'); // idle | resolving | native | embed | error
    const [stream, setStream] = useState(null); // { urls: [...] } when native
    const [error, setError] = useState('');
    /* Rukn 1.1.16: fullscreen uses the shared reader hook (the same true
     * focus mode as the readers) — the old parallel local implementation
     * (own state + own Escape handler + own OS subscription) could
     * desync from the app state, so the button appeared to do nothing.
     * The player drives it through enterFullscreen/exitFullscreen, the
     * same functions the readers use (1.1.11 contract). */
    const { isFullscreen, enterFullscreen, exitFullscreen } = useReaderFullscreen();
    const togglePlayerFullscreen = () => {
        if (isFullscreen) { exitFullscreen(); } else { enterFullscreen(); }
    };
    /* Rukn 1.1.12: is yt-dlp already cached? null = not asked yet.
     * The loading note only mentions downloading yt-dlp when it is
     * genuinely not on disk — the old text said it on EVERY play,
     * which is why users thought it re-downloaded each time. */
    const [ytDlpFirstRun, setYtDlpFirstRun] = useState(null);
    const videoRef = useRef(null);
    const audioRef = useRef(null);
    const requestRef = useRef(0);
    const playingRef = useRef(false);

    const isLocal = !!localFile;
    const localUrl = isLocal ? localCourseFileUrl(personId, courseId, localFile.split('/').pop()) : '';
    /* A local download is audio only when its file is an audio file
     * (mp3/m4a/opus); a local mp4 video always plays as video. */
    const localIsAudio = isLocal && /\.(mp3|m4a|opus|ogg|wav)$/i.test(localFile || '');

    useEffect(() => {
        if (!episode) return;
        const req = ++requestRef.current;
        setError('');
        setStream(null);
        if (isLocal) { setStatus('native'); return; }
        if (episode.source === 'soundcloud') { setStatus('embed'); return; }
        if (episode.source === 'telegram') { setStatus('embed'); return; }
        /* YouTube: extract a stream URL (ad-free own player). The main
         * process tries the android player client first (the web client
         * is bot-blocked) and retries once with the default client. */
        setStatus('resolving');
        /* Rukn 1.1.12: ask once whether yt-dlp is cached, so the loading
         * note is honest — it only mentions a first-time download when
         * the binary really is not on disk yet. */
        bridge.courses.ytdlpStatus()
            .then((s) => { if (requestRef.current === req) setYtDlpFirstRun(s && s.ready === false); })
            .catch(() => { if (requestRef.current === req) setYtDlpFirstRun(false); });
        bridge.courses.stream({ source: episode.source, videoId: episode.videoId, quality, audioOnly })
            .then((res) => {
                if (requestRef.current !== req) return;
                if (res && res.kind === 'native' && res.urls && res.urls.length) {
                    setStream(res);
                    setStatus('native');
                } else {
                    setStatus('embed');
                }
            })
            .catch((e) => {
                if (requestRef.current !== req) return;
                setError(e && e.message ? String(e.message) : 'تعذر استخراج البث');
                setStatus('error');
            });
    }, [episode?.videoId, episode?.source, quality, audioOnly, isLocal]);

    /* 1080p dual-stream sync: the <audio> follows the <video>. */
    const syncAudio = () => {
        const v = videoRef.current; const a = audioRef.current;
        if (!v || !a) return;
        if (Math.abs(a.currentTime - v.currentTime) > 0.5) a.currentTime = v.currentTime;
        if (v.paused) a.pause(); else a.play().catch(() => {});
    };

    /* Rukn 1.1.11: background audio + tray controls. The player reports
     * its real playback state to main (tray menu + close-to-tray), and
     * main can drive it back from the tray (play/pause/stop). */
    const reportAudio = (playing) => {
        playingRef.current = playing;
        try { bridge.courses.audioState({ playing: Boolean(playing), title: episode ? episode.title : '', personName: personName || '' }).catch(() => {}); } catch (_) { /* bridge absent */ }
        try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch (_) { /* ignore */ }
    };
    const activeMedia = () => {
        const isAudioMode = (audioOnly && !localFile) || (localFile && /\.(mp3|m4a|opus|ogg|wav)$/i.test(localFile || ''));
        return isAudioMode ? audioRef.current : videoRef.current;
    };
    useEffect(() => {
        /* Tray control (Linux tray / Windows notification area). */
        let unsub = null;
        try {
            unsub = bridge.courses.onAudioControl((a) => {
                const m = activeMedia();
                if (!m) return;
                if (a && a.action === 'toggle') { if (m.paused) m.play().catch(() => {}); else m.pause(); }
                else if (a && a.action === 'stop') { m.pause(); try { m.currentTime = 0; } catch (_) { /* ignore */ } reportAudio(false); }
            });
        } catch (_) { /* bridge absent */ }
        return () => { if (unsub) unsub(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [episode?.videoId, audioOnly, localFile, status]);
    useEffect(() => {
        /* Report "stopped" when the episode changes or the player unmounts. */
        return () => { if (playingRef.current) reportAudio(false); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [episode?.videoId]);
    useEffect(() => {
        /* OS media controls (MPRIS on Linux / SMTC on Windows) via the
         * Media Session API — metadata + play/pause/stop handlers. */
        try {
            if (!('mediaSession' in navigator) || !episode) return undefined;
            navigator.mediaSession.metadata = new MediaMetadata({ title: episode.title, artist: personName || 'رُكن — الدورات', album: 'الدورات' });
            navigator.mediaSession.setActionHandler('play', () => { const m = activeMedia(); if (m) m.play().catch(() => {}); });
            navigator.mediaSession.setActionHandler('pause', () => { const m = activeMedia(); if (m) m.pause(); });
            navigator.mediaSession.setActionHandler('stop', () => { const m = activeMedia(); if (m) { m.pause(); try { m.currentTime = 0; } catch (_) { /* ignore */ } } reportAudio(false); });
        } catch (_) { /* Media Session unavailable */ }
        return () => {
            try { if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.setActionHandler('play', null); navigator.mediaSession.setActionHandler('pause', null); navigator.mediaSession.setActionHandler('stop', null); } } catch (_) { /* ignore */ }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [episode?.videoId]);

    /* Rukn 1.1.11: fullscreen playback — the same whole-window pattern
     * the readers use (lib/fullscreen.js), so the sidebar/titlebar hide
     * and the video fills the screen. Esc exits (global handler in
     * App.jsx); double-click on the frame toggles too. A double-click
     * on the <video> itself is left to its native fullscreen button
     * (now synced into the app state by fullscreen.js). */
    const onVideoPlay = () => { if (audioRef.current) audioRef.current.play().catch(() => {}); reportAudio(true); };
    const onVideoPause = () => { if (audioRef.current) audioRef.current.pause(); reportAudio(false); };

    /* Rukn 1.1.11: the episode counts as watched when native playback
     * reaches its natural end (video or audio-only). Embeds (YouTube /
     * SoundCloud / Telegram iframes) cannot report completion, so they
     * never auto-mark — the user can still tap the watched icon. */
    const onMediaEnded = () => { reportAudio(false); if (onWatched && episode) onWatched(episode); };

    if (!episode) {
        return (
            <div className="course-player-empty">
                <Play size={36} color="var(--gold)" />
                <p>اختر حلقة من القائمة لتشغيلها</p>
            </div>
        );
    }

    const isAudio = (audioOnly && !isLocal) || localIsAudio || (stream && stream.audioOnly);
    const videoUrl = isLocal ? localUrl : (stream?.urls?.[0] || '');
    const audioUrl = !isLocal && stream?.urls?.[1] ? stream.urls[1] : null;
    const embedUrl = episode.source === 'soundcloud'
        ? soundcloudEmbedUrl(episode.videoId)
        : episode.source === 'telegram'
            ? telegramEmbedUrl(episode.videoId)
            : youtubeEmbedUrl(episode.videoId);
    const originalUrl = openOriginalUrl(episode);

    return (
        <div className="course-player">
            <div className="course-player-frame" onDoubleClick={(e) => { if (e.target && e.target.tagName === 'VIDEO') return; togglePlayerFullscreen(); }}>
                {status === 'resolving' ? (
                    <div className="course-player-loading">
                        <Loader2 size={32} color="var(--gold)" className="spin" />
                        <p>جارٍ تجهيز البث بدون إعلانات…</p>
                        <span className="text-muted" style={{ fontSize: 12 }}>
                            {ytDlpFirstRun === true
                                ? 'أول تشغيل: جارٍ تحميل yt-dlp لأول مرة (مرة واحدة فقط، ثم يُحفظ على جهازك)'
                                : 'جارٍ استخراج رابط البث من المصدر…'}
                        </span>
                    </div>
                ) : status === 'error' ? (
                    <div className="course-player-error">
                        <AlertTriangle size={32} color="var(--gold)" />
                        <p style={{ fontWeight: 800 }}>تعذّر التشغيل بدون إعلانات</p>
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>{error === 'offline' ? 'لا يوجد اتصال بالإنترنت' : String(error || '').includes('روبوت') ? 'يوتيوب طلب تأكيد أنك لست روبوتًا — فعّل «كوكيز يوتيوب» من إعدادات الدورات ثم جرّب مرة أخرى، أو شاهد عبر المشغّل الاحتياطي' : 'تعذّر استخراج البث من المصدر بعد كل المحاولات — جرّب مرة أخرى أو شاهد عبر المشغّل الاحتياطي'}</p>
                        <div className="row" style={{ gap: 8, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                            <button className="btn btn-gold btn-sm" onClick={() => { setStatus('resolving'); setError(''); bridge.courses.stream({ source: episode.source, videoId: episode.videoId, quality, audioOnly }).then((res) => { if (res && res.urls && res.urls.length) { setStream(res); setStatus('native'); } else setStatus('embed'); }).catch((e) => { setError(String(e.message || e)); setStatus('error'); }); }}>
                                <RefreshCw size={13} /> إعادة المحاولة
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setStatus('embed')}>تشغيل عبر مشغّل يوتيوب (قد تظهر إعلانات)</button>
                        </div>
                    </div>
                ) : status === 'embed' ? (
                    <iframe
                        key={embedUrl}
                        className="course-player-iframe"
                        src={embedUrl}
                        title={episode.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                    />
                ) : isAudio ? (
                    <div className="course-player-audio">
                        {episode.thumbnail ? <img className="course-player-audio-thumb" src={episode.thumbnail} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                        <div className="course-player-audio-body">
                            <span className="course-player-audio-title">{episode.title}</span>
                            <span className="text-muted" style={{ fontSize: 12 }}>{isLocal ? 'تشغيل من النسخة المنزّلة (دون اتصال)' : 'صوت فقط — بدون إعلانات'}</span>
                            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                            <audio
                                ref={audioRef}
                                key={isLocal ? localUrl : (stream?.urls?.[0] || '')}
                                src={isLocal ? localUrl : (stream?.urls?.[0] || '')}
                                controls
                                autoPlay
                                className="course-player-audio-el"
                                onPlay={() => reportAudio(true)}
                                onPause={() => reportAudio(false)}
                                onEnded={onMediaEnded}
                            />
                        </div>
                    </div>
                ) : (
                    <>
                        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                        <video
                            ref={videoRef}
                            key={videoUrl}
                            src={videoUrl}
                            className="course-player-video"
                            controls
                            autoPlay
                            playsInline
                            onPlay={onVideoPlay}
                            onPause={onVideoPause}
                            onSeeked={syncAudio}
                            onTimeUpdate={syncAudio}
                            onEnded={onMediaEnded}
                            poster={episode.thumbnail || undefined}
                        />
                        {audioUrl ? (
                            /* eslint-disable-next-line jsx-a11y/media-has-caption */
                            <audio ref={audioRef} src={audioUrl} preload="auto" style={{ display: 'none' }} />
                        ) : null}
                    </>
                )}
            </div>

            {status === 'embed' ? (
                <p className="course-player-note">
                    <AlertTriangle size={13} /> يُعرض الآن عبر مشغّل يوتيوب الاحتياطي — قد تظهر إعلانات هنا. التشغيل بدون إعلانات يكون عبر مشغّل رُكن نفسه.
                </p>
            ) : null}
            {isLocal ? (
                <p className="course-player-note"><Download size={13} /> تشغيل من النسخة المنزّلة على جهازك — يعمل دون اتصال وبدون إعلانات.</p>
            ) : null}

            <div className="course-player-bar">
                <div className="course-player-title">
                    <span className="course-player-ep-title">{episode.title}</span>
                    <span className="course-player-ep-src">{episode.source === 'youtube' ? 'يوتيوب' : episode.source === 'soundcloud' ? 'ساوند كلاود' : 'تيليجرام'}</span>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {episode.source === 'youtube' && !isLocal ? (
                        <>
                            <div className="course-player-toggle" role="group" aria-label="طريقة التشغيل">
                                <button className={`btn btn-sm ${!audioOnly ? 'btn-gold' : 'btn-ghost'}`} onClick={() => onAudioOnlyChange(false)} title="صوت وصورة"><Video size={14} /> فيديو</button>
                                <button className={`btn btn-sm ${audioOnly ? 'btn-gold' : 'btn-ghost'}`} onClick={() => onAudioOnlyChange(true)} title="صوت فقط"><Music size={14} /> صوت فقط</button>
                            </div>
                            {!audioOnly ? (
                                <select className="input course-player-quality" value={quality} onChange={(e) => onQualityChange(e.target.value)} title="جودة الفيديو">
                                    <option value="360">360p</option>
                                    <option value="480">480p</option>
                                    <option value="720">720p</option>
                                    <option value="1080">1080p</option>
                                </select>
                            ) : null}
                        </>
                    ) : null}
                    <button className="btn btn-ghost btn-sm" onClick={() => onDownload && onDownload(episode, { audioOnly })}><Download size={13} /> تنزيل</button>
                    {originalUrl ? (
                        <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(originalUrl).catch(() => {})}><ExternalLink size={13} /> {openOriginalLabel(episode)}</button>
                    ) : null}
                    {/* Rukn 1.1.11: fullscreen + background audio. */}
                    {status === 'native' || status === 'embed' ? (
                        <button className="btn btn-ghost btn-sm" onClick={togglePlayerFullscreen} title={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}>
                            {isFullscreen ? <Minimize size={13} /> : <Maximize size={13} />} {isFullscreen ? 'خروج من ملء الشاشة' : 'ملء الشاشة'}
                        </button>
                    ) : null}
                    {status === 'native' ? (
                        <button className={`btn btn-sm ${backgroundAudio ? 'btn-gold' : 'btn-ghost'}`} onClick={() => onBackgroundAudioChange && onBackgroundAudioChange(!backgroundAudio)} title="الصوت يستمر في الخلفية — إغلاق النافذة أثناء التشغيل يصغّر التطبيق إلى شريط النظام">
                            <Headphones size={13} /> تشغيل في الخلفية
                        </button>
                    ) : null}
                </div>
            </div>
            {backgroundAudio && status === 'native' ? (
                <p className="course-player-note"><Headphones size={13} /> التشغيل في الخلفية مفعّل — الصوت يستمر إذا أغلقت النافذة، وستجد زر الإيقاف والتشغيل في أيقونة رُكن بشريط النظام.</p>
            ) : null}
        </div>
    );
}


