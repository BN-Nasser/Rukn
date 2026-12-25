import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useSettings } from './hooks';
import {
    SPEEDS, createQueueState, advanceQueue, stepQueue, queueCurrent,
    ayahAudioUrl, pushRecent,
} from './mushaf-audio';

/* Global audio state: ONE <audio> element for the whole app, persists
 * across pages. Two modes:
 *  - track: a single file (full surah / lecture / radio), legacy API.
 *  - queue: per-ayah mushaf playback over an explicit ayah list, so
 *    "play the selected ayahs only" plays exactly that range and stops
 *    at its end (repeat-each / repeat-range / delay / speed on top).
 * GlobalPlayer is a pure view over this provider. */
const AudioCtx = createContext(null);

export function AudioProvider({ children }) {
    const { settings, setSetting } = useSettings();
    const [track, setTrack] = useState(null);
    const [playing, setPlaying] = useState(false);
    const [error, setError] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [queue, setQueue] = useState(null); // view state for the player bar
    const [speed, setSpeedState] = useState(1);
    const [waiting, setWaiting] = useState(false); // repeat delay pause
    const ref = useRef(null);
    const queueRef = useRef(null); // { state, meta }
    const delayTimer = useRef(null);
    const nonce = useRef(0);
    const speedRef = useRef(1);

    useEffect(() => {
        const a = ref.current;
        if (!a) return;
        const v = Number(settings?.volume);
        if (Number.isFinite(v) && v >= 0 && v <= 1) a.volume = v;
    }, [settings?.volume]);

    /* Default speed comes from settings; changing it in the player
     * writes back so it persists across sessions. */
    useEffect(() => {
        const s = Number(settings?.mushaf_audio_speed);
        if (SPEEDS.includes(s) && s !== speedRef.current) {
            speedRef.current = s;
            setSpeedState(s);
            if (ref.current) ref.current.playbackRate = s;
        }
    }, [settings?.mushaf_audio_speed]);

    const setSpeed = useCallback((s) => {
        if (!SPEEDS.includes(s)) return;
        speedRef.current = s;
        setSpeedState(s);
        if (ref.current) ref.current.playbackRate = s;
        try { setSetting('mushaf_audio_speed', s); } catch (_) { /* settings not ready */ }
    }, [setSetting]);

    /* Optionally pause in-app audio while the adhan plays. */
    useEffect(() => {
        const onAdhan = () => {
            if (settings?.mute_inapp_during_adhan && ref.current && !ref.current.paused) ref.current.pause();
        };
        window.addEventListener('rukn:adhan-start', onAdhan);
        return () => window.removeEventListener('rukn:adhan-start', onAdhan);
    }, [settings?.mute_inapp_during_adhan]);

    const clearDelay = () => {
        clearTimeout(delayTimer.current);
        delayTimer.current = null;
        setWaiting(false);
    };

    const play = useCallback((t) => {
        if (!t || !t.src) return;
        clearDelay();
        queueRef.current = null;
        setQueue(null);
        setTrack({
            src: t.src, title: t.title || 'الصوت', sub: t.sub || '',
            local: Boolean(t.local), key: t.key || t.src,
            onEnded: t.onEnded || null, kind: 'track',
        });
        setError(false);
        setTime(0);
        setDuration(0);
    }, []);

    /* ---- ayah queue ---- */

    const publishQueue = useCallback(() => {
        const q = queueRef.current;
        if (!q) { setQueue(null); return; }
        const st = q.state;
        setQueue({
            ayahs: st.ayahs, index: st.index, round: st.round,
            eachCount: st.eachCount, repeatEach: st.repeatEach,
            repeatRange: st.repeatRange, delaySec: st.delaySec,
            current: queueCurrent(st), reciter: q.meta.reciter,
            rangeText: q.meta.rangeText || '',
        });
    }, []);

    const loadCurrentAyah = useCallback(async () => {
        const q = queueRef.current;
        if (!q) return;
        const ayah = queueCurrent(q.state);
        if (!ayah) return;
        const myNonce = ++nonce.current;
        let src = ayahAudioUrl(q.meta.reciter, q.meta.bitrate, ayah.s, ayah.a);
        let local = false;
        if (q.meta.resolveSrc) {
            try {
                const r = await q.meta.resolveSrc(ayah);
                if (r && r.url) { src = r.url; local = Boolean(r.local); }
            } catch (_) { /* fall back to the CDN URL */ }
        }
        if (!queueRef.current || nonce.current !== myNonce) return; // superseded
        setError(false);
        setTime(0);
        setDuration(0);
        setTrack({
            src, local, kind: 'ayah',
            title: q.meta.reciter.name,
            sub: q.meta.labelFor ? q.meta.labelFor(ayah) : `سورة ${ayah.s} — الآية ${ayah.a}`,
            key: `ayah-${q.meta.reciter.id}-${ayah.s}-${ayah.a}-${myNonce}`,
            ayah,
        });
        publishQueue();
        try {
            window.dispatchEvent(new CustomEvent('rukn:ayah-playing', {
                detail: { s: ayah.s, a: ayah.a, reciterId: q.meta.reciter.id },
            }));
        } catch (_) { /* non-DOM */ }
    }, [publishQueue]);

    const playQueue = useCallback((opts) => {
        if (!opts || !opts.reciter || !Array.isArray(opts.ayahs) || !opts.ayahs.length) return false;
        clearDelay();
        const state = createQueueState(opts.ayahs, opts);
        if (!state.ayahs.length) return false;
        queueRef.current = {
            state,
            meta: {
                reciter: opts.reciter,
                bitrate: opts.bitrate || 0,
                labelFor: opts.labelFor || null,
                rangeText: opts.rangeText || '',
                resolveSrc: opts.resolveSrc || null,
                onDone: opts.onDone || null,
            },
        };
        if (opts.speed && SPEEDS.includes(opts.speed)) setSpeed(opts.speed);
        pushRecent(opts.reciter.id);
        loadCurrentAyah();
        return true;
    }, [loadCurrentAyah, setSpeed]);

    const finishQueue = useCallback(() => {
        const q = queueRef.current;
        const onDone = q && q.meta.onDone;
        queueRef.current = null;
        setQueue(null);
        setPlaying(false);
        try { window.dispatchEvent(new CustomEvent('rukn:ayah-done')); } catch (_) { /* noop */ }
        if (onDone) onDone();
    }, []);

    const advance = useCallback(() => {
        const q = queueRef.current;
        if (!q) return;
        const { state, action } = advanceQueue(q.state);
        q.state = state;
        if (action === 'done') { finishQueue(); return; }
        publishQueue();
        const delay = state.delaySec;
        if (delay > 0) {
            setWaiting(true);
            setPlaying(false);
            delayTimer.current = setTimeout(() => {
                setWaiting(false);
                loadCurrentAyah();
            }, delay * 1000);
        } else {
            loadCurrentAyah();
        }
    }, [finishQueue, loadCurrentAyah, publishQueue]);

    const step = useCallback((dir) => {
        const q = queueRef.current;
        if (!q) return;
        clearDelay();
        q.state = stepQueue(q.state, dir);
        loadCurrentAyah();
    }, [loadCurrentAyah]);
    const next = useCallback(() => step(1), [step]);
    const prev = useCallback(() => step(-1), [step]);

    /* Live-edit repeat/delay from the player bar without restarting. */
    const setQueueOpts = useCallback((opts) => {
        const q = queueRef.current;
        if (!q) return;
        if (opts.repeatEach !== undefined) {
            q.state.repeatEach = opts.repeatEach === 'inf' ? 'inf'
                : Math.max(1, Math.round(Number(opts.repeatEach)) || 1);
        }
        if (opts.repeatRange !== undefined) {
            q.state.repeatRange = opts.repeatRange === 'inf' ? 'inf'
                : Math.max(1, Math.round(Number(opts.repeatRange)) || 1);
        }
        if (opts.delaySec !== undefined) {
            q.state.delaySec = Math.min(10, Math.max(0, Number(opts.delaySec) || 0));
        }
        publishQueue();
    }, [publishQueue]);

    const toggle = useCallback(() => {
        const a = ref.current;
        if (!a) return;
        if (waiting) { // cancel the repeat delay and play now
            clearDelay();
            loadCurrentAyah();
            return;
        }
        if (a.paused) a.play().catch(() => { setPlaying(false); setError(true); });
        else a.pause();
    }, [waiting, loadCurrentAyah]);

    const seek = useCallback((sec) => {
        const a = ref.current;
        if (!a || !isFinite(sec)) return;
        a.currentTime = sec;
        setTime(sec);
    }, []);

    const close = useCallback(() => {
        const a = ref.current;
        clearDelay();
        queueRef.current = null;
        setQueue(null);
        if (a) {
            a.pause();
            a.removeAttribute('src');
            a.load();
        }
        setTrack(null);
        setPlaying(false);
        setError(false);
        setTime(0);
        setDuration(0);
    }, []);

    useEffect(() => {
        const a = ref.current;
        if (!a || !track) return;
        a.playbackRate = speedRef.current;
        a.load();
        setPlaying(false);
        setError(false);
        const p = a.play();
        if (p) p.catch(() => { setPlaying(false); setError(true); });
    }, [track]);

    /* Space = play/pause outside the mushaf reader (there Space turns
     * the page) and outside form fields/buttons. */
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
            const tag = (e.target && e.target.tagName) || '';
            if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;
            if (!track) return;
            if (document.querySelector('.mr-reader')) return;
            e.preventDefault();
            toggle();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [track, toggle]);

    return (
        <AudioCtx.Provider value={{
            track, playing, error, time, duration, queue, speed, waiting,
            play, playQueue, toggle, seek, close, stop: close,
            next, prev, setSpeed, setQueueOpts,
        }}>
            <audio
                ref={ref}
                src={track ? track.src : undefined}
                preload="auto"
                onTimeUpdate={(e) => setTime(e.target.currentTime)}
                onLoadedMetadata={(e) => {
                    setDuration(e.target.duration || 0);
                    e.target.playbackRate = speedRef.current;
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onWaiting={() => setError(false)}
                onPlaying={() => setError(false)}
                onEnded={() => {
                    setPlaying(false);
                    if (queueRef.current) advance();
                    else if (track && track.onEnded) track.onEnded();
                }}
                onError={() => {
                    setPlaying(false);
                    setError(true);
                    /* One missing ayah file must not kill the whole range:
                     * skip to the next ayah after a short beat. */
                    if (queueRef.current && queueRef.current.state.ayahs.length > 1) {
                        clearTimeout(delayTimer.current);
                        delayTimer.current = setTimeout(() => advance(), 900);
                    }
                }}
            />
            {children}
        </AudioCtx.Provider>
    );
}

export function useAudio() {
    const ctx = useContext(AudioCtx);
    if (!ctx) throw new Error('useAudio outside AudioProvider');
    return ctx;
}
