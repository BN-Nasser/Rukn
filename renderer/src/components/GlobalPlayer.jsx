import React, { useEffect, useState } from 'react';
import {
    Play, Pause, X, Music2, SkipBack, SkipForward, Square,
    Repeat, Gauge, ChevronUp, ChevronDown, Hourglass,
} from 'lucide-react';
import { useAudio } from '../lib/audio.jsx';
import { SPEEDS, REPEAT_CHOICES, DELAY_CHOICES } from '../lib/mushaf-audio';
import '../styles/mushaf-audio.css';

/* Fixed global player bar — a pure view over the single AudioProvider
 * element. In ayah-queue mode it carries the full mushaf controls:
 * previous/next ayah, stop, seek, speed, repeat-each, repeat-range
 * and the pause between repeats. */
export default function GlobalPlayer() {
    const {
        track, playing, error, time, duration, queue, speed, waiting,
        toggle, seek, close, next, prev, setSpeed, setQueueOpts,
    } = useAudio();
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        document.body.classList.toggle('has-player', Boolean(track));
        return () => document.body.classList.remove('has-player');
    }, [track]);

    if (!track) return null;

    const fmt = (s) => {
        if (!isFinite(s) || s < 0) return '00:00';
        const m = Math.floor(s / 60);
        const r = Math.floor(s % 60);
        return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    };
    const num = (n) => Number(n).toLocaleString('ar-EG');
    const repeatLabel = (v) => (v === 'inf' ? '∞' : num(v));

    return (
        <div className={`global-player gp-premium fade-in${expanded && queue ? ' gp-open' : ''}`}>
            <div className="gp-row">
                {queue ? (
                    <button className="gp-btn" onClick={prev} aria-label="الآية السابقة" title="الآية السابقة">
                        <SkipForward size={16} />
                    </button>
                ) : null}
                <button className="ab-play" onClick={toggle}
                    aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
                    title={playing ? 'إيقاف مؤقت' : 'تشغيل'}>
                    {playing ? <Pause size={16} /> : <Play size={16} style={{ marginInlineStart: 1 }} />}
                </button>
                {queue ? (
                    <button className="gp-btn" onClick={next} aria-label="الآية التالية" title="الآية التالية">
                        <SkipBack size={16} />
                    </button>
                ) : null}
                <div className="gp-meta">
                    <div className="gp-title">
                        <Music2 size={13} color="var(--gold)" />
                        {track.title}
                        {track.sub ? <span className="gp-sub">{track.sub}</span> : null}
                        {track.local ? <span className="badge ok" style={{ fontSize: 10 }}>محلياً</span> : null}
                        {waiting ? <span className="gp-wait"><Hourglass size={11} /> وقفة التكرار…</span> : null}
                    </div>
                    <div className="gp-time">
                        {fmt(time)} / {fmt(duration)}
                        {queue ? (
                            <span className="gp-queue-pos">
                                {' · '}آية {num(queue.index + 1)} من {num(queue.ayahs.length)}
                                {queue.repeatRange !== 1
                                    ? ` · دورة ${num(queue.round)}${queue.repeatRange === 'inf' ? '' : `/${num(queue.repeatRange)}`}` : ''}
                                {queue.repeatEach !== 1
                                    ? ` · تكرار ${num(queue.eachCount)}${queue.repeatEach === 'inf' ? '' : `/${num(queue.repeatEach)}`}` : ''}
                            </span>
                        ) : null}
                    </div>
                </div>
                <input className="slider ab-progress gp-progress" type="range" min={0}
                    max={duration || 0} step={0.1} value={time}
                    onChange={(e) => seek(Number(e.target.value))} aria-label="تقدم الصوت" />
                <label className="gp-speed" title="سرعة التشغيل">
                    <Gauge size={13} />
                    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}
                        aria-label="سرعة التشغيل">
                        {SPEEDS.map((s) => (
                            <option key={s} value={s}>{s === 1 ? '١×' : `${String(s).replace('.', '٫')}×`}</option>
                        ))}
                    </select>
                </label>
                {queue ? (
                    <button className="gp-btn" onClick={() => setExpanded((v) => !v)}
                        aria-label="إعدادات التكرار" title="التكرار والوقفة">
                        <Repeat size={15} />
                        {expanded ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
                    </button>
                ) : null}
                {queue ? (
                    <button className="gp-btn" onClick={close} aria-label="إيقاف نهائي" title="إيقاف نهائي">
                        <Square size={14} />
                    </button>
                ) : null}
                {error ? <span className="gp-err">تعذر التشغيل — تحقق من الاتصال أو حمّله محلياً</span> : null}
                <button className="btn btn-icon btn-ghost" onClick={close} aria-label="إغلاق المشغل">
                    <X size={16} />
                </button>
            </div>
            {queue && expanded ? (
                <div className="gp-row gp-controls">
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
                    <span className="gp-hint">يقف عند نهاية النطاق المحدد</span>
                </div>
            ) : null}
        </div>
    );
}
