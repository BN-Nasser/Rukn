import React, { useEffect, useState } from 'react';
import {
    Play, Pause, X, SkipBack, SkipForward, Square, Repeat, Repeat1,
    Gauge, Settings2, Volume2, VolumeX, Shuffle, Moon, Loader2,
    RotateCcw, RotateCw, ChevronDown,
} from 'lucide-react';
import { useAudio } from '../lib/audio.jsx';
import { useSettings } from '../lib/hooks';
import { SPEEDS, REPEAT_CHOICES, DELAY_CHOICES } from '../lib/mushaf-audio';
import { SLEEP_CHOICES, SEEK_STEPS } from '../lib/recitation-playlists';
import ReciterAvatar from './ReciterAvatar';
import '../styles/mushaf-audio.css';
import '../styles/recitation.css';

/* Premium global player — a pure view over the single AudioProvider
 * element, shared by the mushaf ayah queue, recitation playlists and
 * single tracks (surah / lecture / radio), and mirrored by the tray.
 * Seek (drag + click), current/total/remaining, buffering, ±step,
 * speed, volume/mute, shuffle, repeat off/all/one, sleep timer and
 * player settings, all persisted. */
export default function GlobalPlayer() {
    const {
        track, playing, error, buffering, buffered, time, duration,
        queue, list, speed, volume, muted, waiting, sleepEndsAt, playerSettings,
        toggle, seek, seekBy, close, stop, next, prev, setSpeed, setQueueOpts,
        setVolume, toggleMute, setRepeat, setShuffle, setSleep,
    } = useAudio();
    const { settings, setSetting } = useSettings();
    const [expanded, setExpanded] = useState(false);
    const [scrub, setScrub] = useState(null);
    const [, setTick] = useState(0);

    useEffect(() => {
        document.body.classList.toggle('has-player', Boolean(track));
        return () => document.body.classList.remove('has-player');
    }, [track]);

    useEffect(() => {
        if (!sleepEndsAt) return undefined;
        const id = setInterval(() => setTick((t) => t + 1), 1000);
        return () => clearInterval(id);
    }, [sleepEndsAt]);

    if (!track) return null;

    const fmt = (s) => {
        if (!isFinite(s) || s < 0) return '٠٠:٠٠';
        const total = Math.floor(s);
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const r = total % 60;
        const pad = (n) => String(n).padStart(2, '0');
        const text = h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
        return text.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    };
    const num = (n) => Number(n).toLocaleString('ar-EG');
    const repeatLabel = (v) => (v === 'inf' ? '∞' : num(v));
    const shownTime = scrub != null ? scrub : time;
    const remaining = duration > 0 ? Math.max(0, duration - shownTime) : 0;
    const playedPct = duration > 0 ? Math.min(100, (shownTime / duration) * 100) : 0;
    const bufferedPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;
    const canStep = Boolean(list || queue);
    const sleepLeft = sleepEndsAt ? Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 60000)) : 0;
    const repeatMode = playerSettings.repeat;
    const cycleRepeat = () => setRepeat(repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off');
    const set = (key, value) => { try { setSetting(key, value); } catch (_) { /* noop */ } };

    return (
        <div className={`global-player gp-premium gp-full fade-in${expanded ? ' gp-open' : ''}`} dir="rtl">
            <div className="gp-main">
                <ReciterAvatar name={track.avatarName || track.title} size={46}
                    kind={track.kind === 'list' && !track.local && track.sourceLabel === 'ملف محلي' ? 'file' : 'surah'} />
                <div className="gp-meta">
                    <div className="gp-title" title={`${track.title} — ${track.sub || ''}`}>
                        <span className="gp-title-text">{track.title}</span>
                        {track.sub ? <span className="gp-sub">{track.sub}</span> : null}
                    </div>
                    <div className="gp-badges">
                        {track.local
                            ? <span className="gp-badge ok">منزّل على الجهاز</span>
                            : <span className="gp-badge net">من الإنترنت</span>}
                        {list ? <span className="gp-badge">عنصر {num(list.index + 1)} من {num(list.total)}</span> : null}
                        {queue ? (
                            <span className="gp-badge">
                                آية {num(queue.index + 1)} من {num(queue.ayahs.length)}
                                {queue.repeatRange !== 1 ? ` · دورة ${num(queue.round)}` : ''}
                                {queue.repeatEach !== 1 ? ` · تكرار ${num(queue.eachCount)}` : ''}
                            </span>
                        ) : null}
                        {buffering && !error ? (
                            <span className="gp-badge wait"><Loader2 size={11} className="spinner" /> جاري التحميل…</span>
                        ) : null}
                        {waiting ? <span className="gp-badge wait">وقفة التكرار…</span> : null}
                        {sleepEndsAt ? <span className="gp-badge wait"><Moon size={11} /> نوم بعد {num(sleepLeft)} د</span> : null}
                        {error ? <span className="gp-err">تعذر التشغيل — تحقق من الاتصال أو حمّله محليًا</span> : null}
                    </div>
                </div>
                <div className="gp-seekwrap">
                    <span className="gp-time">{fmt(shownTime)}</span>
                    <div className="gp-seekbox">
                        <div className="gp-seektrack" aria-hidden="true">
                            <div className="gp-seekbuffered" style={{ width: `${bufferedPct}%` }} />
                            <div className="gp-seekplayed" style={{ width: `${playedPct}%` }} />
                        </div>
                        <input
                            className="slider gp-seek" type="range" min={0}
                            max={duration || 0} step={0.1} value={Math.min(shownTime, duration || 0)}
                            disabled={!duration}
                            onChange={(e) => {
                                const value = Number(e.target.value);
                                setScrub(value);
                                seek(value);
                            }}
                            onPointerUp={() => setScrub(null)}
                            onKeyUp={() => setScrub(null)}
                            onBlur={() => setScrub(null)}
                            aria-label="تقدم الصوت — اسحب أو انقر للانتقال"
                        />
                    </div>
                    <span className="gp-time">{fmt(duration)}{duration ? ` · −${fmt(remaining)}` : ''}</span>
                </div>
            </div>
            <div className="gp-controls-row">
                <button className={`gp-btn${playerSettings.shuffle ? ' on' : ''}`}
                    onClick={() => setShuffle(!playerSettings.shuffle)}
                    aria-label="تشغيل عشوائي" title="تشغيل عشوائي (shuffle)" aria-pressed={playerSettings.shuffle}>
                    <Shuffle size={15} />
                </button>
                <button className="gp-btn" onClick={prev} disabled={!canStep}
                    aria-label={queue ? 'الآية السابقة' : 'السابق'}
                    title={queue ? 'الآية السابقة' : 'السابق'}><SkipForward size={16} /></button>
                <button className="gp-btn gp-step" onClick={() => seekBy(-playerSettings.seekStep)}
                    aria-label={`تأخير ${num(playerSettings.seekStep)} ثوانٍ`} title={`تأخير ${num(playerSettings.seekStep)} ث`}>
                    <RotateCw size={15} /><span>{num(playerSettings.seekStep)}</span>
                </button>
                <button className="ab-play gp-play" onClick={toggle}
                    aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
                    title={playing ? 'إيقاف مؤقت' : 'تشغيل'}>
                    {buffering && !playing
                        ? <Loader2 size={17} className="spinner" />
                        : playing ? <Pause size={17} /> : <Play size={17} style={{ marginInlineStart: 1 }} />}
                </button>
                <button className="gp-btn gp-step" onClick={() => seekBy(playerSettings.seekStep)}
                    aria-label={`تقديم ${num(playerSettings.seekStep)} ثوانٍ`} title={`تقديم ${num(playerSettings.seekStep)} ث`}>
                    <RotateCcw size={15} /><span>{num(playerSettings.seekStep)}</span>
                </button>
                <button className="gp-btn" onClick={next} disabled={!canStep}
                    aria-label={queue ? 'الآية التالية' : 'التالي'}
                    title={queue ? 'الآية التالية' : 'التالي'}><SkipBack size={16} /></button>
                <button className="gp-btn" onClick={stop}
                    aria-label={queue ? 'إيقاف نهائي' : 'إيقاف'}
                    title={queue ? 'إيقاف نهائي' : 'إيقاف'}>
                    <Square size={14} />
                </button>
                <button className={`gp-btn${repeatMode !== 'off' ? ' on' : ''}`} onClick={cycleRepeat}
                    aria-label="التكرار" title={repeatMode === 'off' ? 'التكرار: مقفل' : repeatMode === 'all' ? 'تكرار الكل' : 'تكرار العنصر'}>
                    {repeatMode === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
                </button>
                <label className="gp-speed" title="سرعة التشغيل">
                    <Gauge size={13} />
                    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="سرعة التشغيل">
                        {SPEEDS.map((s) => (
                            <option key={s} value={s}>{s === 1 ? '١×' : `${String(s).replace('.', '٫')}×`}</option>
                        ))}
                    </select>
                </label>
                <span className="gp-volume">
                    <button className="gp-btn" onClick={toggleMute}
                        aria-label={muted ? 'إلغاء الكتم' : 'كتم'} title={muted ? 'إلغاء الكتم' : 'كتم'}>
                        {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                    <input className="slider gp-vol" type="range" min={0} max={1} step={0.01}
                        value={muted ? 0 : volume} onChange={(e) => setVolume(Number(e.target.value))}
                        aria-label="مستوى الصوت" />
                </span>
                <label className="gp-speed" title="مؤقت النوم">
                    <Moon size={13} />
                    <select value={sleepEndsAt ? playerSettings.sleepMinutes : 0}
                        onChange={(e) => setSleep(Number(e.target.value))} aria-label="مؤقت النوم">
                        {SLEEP_CHOICES.map((m) => (
                            <option key={m} value={m}>{m === 0 ? 'بدون نوم' : `${num(m)} د`}</option>
                        ))}
                    </select>
                </label>
                <button className={`gp-btn${expanded ? ' on' : ''}`} onClick={() => setExpanded((v) => !v)}
                    aria-label="إعدادات المشغل" title="إعدادات المشغل" aria-expanded={expanded}>
                    <Settings2 size={15} />{expanded ? <ChevronDown size={12} /> : null}
                </button>
                <button className="btn btn-icon btn-ghost" onClick={close} aria-label="إغلاق المشغل">
                    <X size={16} />
                </button>
            </div>
            {expanded ? (
                <div className="gp-settings">
                    {queue ? (
                        <>
                            <span className="gp-range">{queue.rangeText}</span>
                            <label>تكرار كل آية
                                <select value={queue.repeatEach} onChange={(e) => setQueueOpts({
                                    repeatEach: e.target.value === 'inf' ? 'inf' : Number(e.target.value) })}>
                                    {REPEAT_CHOICES.map((v) => (
                                        <option key={v} value={v}>{v === 1 ? 'مرة' : repeatLabel(v)}</option>))}
                                </select>
                            </label>
                            <label>تكرار النطاق
                                <select value={queue.repeatRange} onChange={(e) => setQueueOpts({
                                    repeatRange: e.target.value === 'inf' ? 'inf' : Number(e.target.value) })}>
                                    {REPEAT_CHOICES.map((v) => (
                                        <option key={v} value={v}>{v === 1 ? 'مرة' : repeatLabel(v)}</option>))}
                                </select>
                            </label>
                            <label>وقفة بين التكرار
                                <select value={queue.delaySec}
                                    onChange={(e) => setQueueOpts({ delaySec: Number(e.target.value) })}>
                                    {DELAY_CHOICES.map((v) => (
                                        <option key={v} value={v}>{v === 0 ? 'بدون' : `${num(v)} ث`}</option>))}
                                </select>
                            </label>
                        </>
                    ) : null}
                    <label>السرعة الافتراضية
                        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                            {SPEEDS.map((s) => <option key={s} value={s}>{s === 1 ? '١×' : `${String(s).replace('.', '٫')}×`}</option>)}
                        </select>
                    </label>
                    <label>خطوة التقديم/التأخير
                        <select value={playerSettings.seekStep}
                            onChange={(e) => set('player_seek_step', Number(e.target.value))}>
                            {SEEK_STEPS.map((s) => <option key={s} value={s}>{num(s)} ثوانٍ</option>)}
                        </select>
                    </label>
                    <label>عند نهاية العنصر
                        <select value={playerSettings.endBehavior}
                            onChange={(e) => set('player_end_behavior', e.target.value)}>
                            <option value="next">تشغيل التالي</option>
                            <option value="stop">إيقاف</option>
                        </select>
                    </label>
                    <label className="gp-check">
                        <input type="checkbox" checked={playerSettings.closeToTray}
                            onChange={(e) => set('player_close_to_tray', e.target.checked)} />
                        الإغلاق إلى علبة النظام (الصوت يكمل)
                    </label>
                    <label className="gp-check">
                        <input type="checkbox" checked={playerSettings.notifyTrack}
                            onChange={(e) => set('player_notify_track', e.target.checked)} />
                        إشعار عند تغيّر العنصر والنافذة مخفية
                    </label>
                    <label className="gp-check">
                        <input type="checkbox" checked={playerSettings.mediaKeys}
                            onChange={(e) => set('player_media_keys', e.target.checked)} />
                        مفاتيح الميديا
                    </label>
                    <span className="gp-hint">
                        المصدر: {track.local ? 'ملف منزّل على الجهاز' : 'بث من الإنترنت'}
                        {settings && settings.audio_mode === 'local' ? ' · وضع الصوت المحلي مفعّل' : ''}
                        {' '}· الخروج الكامل من علبة النظام يوقف الصوت
                    </span>
                </div>
            ) : null}
        </div>
    );
}
