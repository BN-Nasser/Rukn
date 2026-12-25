import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useSettings } from './hooks';
import {
    SPEEDS, createQueueState, advanceQueue, stepQueue, queueCurrent,
    ayahAudioUrl, pushRecent,
} from './mushaf-audio';
import { nextIndex, prevIndex, normalizePlayerSettings } from './recitation-playlists';
import * as bridge from './bridge';

/* Global audio state: ONE <audio> element for the whole app, persists
 * across pages and while the window is hidden in the system tray.
 * Modes:
 *  - track: a single file (full surah / lecture / radio), legacy API.
 *  - queue: per-ayah mushaf playback over an explicit ayah list.
 *  - list:  a recitation playlist (mixed surahs / local files /
 *           downloaded URLs) with shuffle, repeat off/all/one, sleep
 *           timer and resume-position reporting.
 * GlobalPlayer is a pure view over this provider; the tray menu and
 * media keys drive the same controls through IPC / MediaSession. */
const AudioCtx = createContext(null);

export function AudioProvider({ children }) {
    const { settings, setSetting } = useSettings();
    const [track, setTrack] = useState(null);
    const [playing, setPlaying] = useState(false);
    const [error, setError] = useState(false);
    const [buffering, setBuffering] = useState(false);
    const [buffered, setBuffered] = useState(0); // seconds buffered ahead
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [queue, setQueue] = useState(null); // ayah-queue view state
    const [list, setList] = useState(null); // playlist view state
    const [speed, setSpeedState] = useState(1);
    const [volume, setVolumeState] = useState(1);
    const [muted, setMuted] = useState(false);
    const [waiting, setWaiting] = useState(false); // repeat delay pause
    const [sleepEndsAt, setSleepEndsAt] = useState(0);
    const ref = useRef(null);
    const queueRef = useRef(null); // { state, meta }
    const listRef = useRef(null); // { playlistId, items, index, source, onState }
    const delayTimer = useRef(null);
    const sleepTimer = useRef(null);
    const nonce = useRef(0);
    const speedRef = useRef(1);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const lastReport = useRef(0);
    const resumeAt = useRef(0); // seek target once metadata loads

    const playerSettings = normalizePlayerSettings(settings || {});

    useEffect(() => {
        const a = ref.current;
        if (!a) return;
        const v = Number(settings?.volume);
        if (Number.isFinite(v) && v >= 0 && v <= 1) {
            a.volume = v;
            setVolumeState(v);
        }
    }, [settings?.volume]);

    const setVolume = useCallback((v) => {
        const value = Math.min(1, Math.max(0, Number(v) || 0));
        setVolumeState(value);
        if (ref.current) { ref.current.volume = value; ref.current.muted = false; }
        setMuted(false);
        try { setSetting('volume', value); } catch (_) { /* settings not ready */ }
    }, [setSetting]);

    const toggleMute = useCallback(() => {
        setMuted((m) => {
            if (ref.current) ref.current.muted = !m;
            return !m;
        });
    }, []);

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

    const reportListState = useCallback((position) => {
        const l = listRef.current;
        if (!l || !l.onState) return;
        const item = l.items[l.index];
        if (!item) return;
        try {
            l.onState({
                playlistId: l.playlistId, itemId: item.itemId,
                position: Math.max(0, Number(position) || 0), source: l.source,
            });
        } catch (_) { /* persistence is best-effort */ }
    }, []);

    const publishList = useCallback(() => {
        const l = listRef.current;
        if (!l) { setList(null); return; }
        const ps = normalizePlayerSettings(settingsRef.current || {});
        setList({
            playlistId: l.playlistId,
            index: l.index,
            total: l.items.length,
            itemId: l.items[l.index] ? l.items[l.index].itemId : '',
            source: l.source,
            repeat: ps.repeat,
            shuffle: ps.shuffle,
        });
    }, []);

    const loadListItem = useCallback((index, position = 0) => {
        const l = listRef.current;
        if (!l || !l.items[index]) return;
        l.index = index;
        const item = l.items[index];
        resumeAt.current = Math.max(0, Number(position) || 0);
        setError(false);
        setBuffering(true);
        setTime(resumeAt.current);
        setDuration(0);
        setBuffered(0);
        setTrack({
            src: item.src, title: item.title || 'الصوت', sub: item.sub || '',
            local: Boolean(item.local), key: `pl-${l.playlistId}-${item.itemId}-${++nonce.current}`,
            kind: 'list', itemId: item.itemId, playlistId: l.playlistId,
            avatarName: item.avatarName || item.title || '',
            sourceLabel: item.sourceLabel || '',
        });
        publishList();
        reportListState(resumeAt.current);
        const ps = normalizePlayerSettings(settingsRef.current || {});
        if (ps.notifyTrack && document.hidden && typeof Notification !== 'undefined'
            && Notification.permission === 'granted') {
            try { new Notification(item.title || 'رُكن', { body: item.sub || '' }); } catch (_) { /* optional */ }
        }
    }, [publishList, reportListState]);

    /* items: pre-resolved [{itemId, src, title, sub, local, avatarName,
     * sourceLabel}] in play order (already source-filtered by the page,
     * so downloaded-only mode can never reach an online item). */
    const playList = useCallback((opts) => {
        if (!opts || !Array.isArray(opts.items) || !opts.items.length) return false;
        clearDelay();
        queueRef.current = null;
        setQueue(null);
        const start = Math.min(opts.items.length - 1, Math.max(0, Number(opts.startIndex) || 0));
        listRef.current = {
            playlistId: opts.playlistId || '',
            items: opts.items,
            index: start,
            source: opts.source || 'online',
            onState: opts.onState || null,
        };
        loadListItem(start, opts.position || 0);
        return true;
    }, [loadListItem]);

    const play = useCallback((t) => {
        if (!t || !t.src) return;
        clearDelay();
        queueRef.current = null;
        setQueue(null);
        listRef.current = null;
        setList(null);
        resumeAt.current = 0;
        setTrack({
            src: t.src, title: t.title || 'الصوت', sub: t.sub || '',
            local: Boolean(t.local), key: t.key || t.src,
            onEnded: t.onEnded || null, kind: 'track',
            avatarName: t.avatarName || t.title || '',
            sourceLabel: t.sourceLabel || '',
        });
        setError(false);
        setBuffering(true);
        setTime(0);
        setDuration(0);
        setBuffered(0);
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
        setBuffering(true);
        setTime(0);
        setDuration(0);
        setBuffered(0);
        resumeAt.current = 0;
        setTrack({
            src, local, kind: 'ayah',
            title: q.meta.reciter.name,
            sub: q.meta.labelFor ? q.meta.labelFor(ayah) : `سورة ${ayah.s} — الآية ${ayah.a}`,
            key: `ayah-${q.meta.reciter.id}-${ayah.s}-${ayah.a}-${myNonce}`,
            ayah, avatarName: q.meta.reciter.name,
            sourceLabel: local ? 'منزّل' : 'من الإنترنت',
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
        listRef.current = null;
        setList(null);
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

    /* ---- playlist stepping ---- */

    const stepList = useCallback((dir, manual = true) => {
        const l = listRef.current;
        if (!l) return false;
        const ps = normalizePlayerSettings(settingsRef.current || {});
        const order = l.items.map((i) => i.itemId);
        const idx = dir > 0
            ? nextIndex({ order, index: l.index, repeat: ps.repeat, shuffle: ps.shuffle, manual })
            : prevIndex({ order, index: l.index, repeat: ps.repeat });
        if (idx < 0) return false;
        if (idx === l.index && dir > 0 && ps.repeat === 'one' && !manual) {
            const a = ref.current;
            if (a) { a.currentTime = 0; a.play().catch(() => {}); }
            return true;
        }
        loadListItem(idx, 0);
        return true;
    }, [loadListItem]);

    const onListEnded = useCallback(() => {
        const ps = normalizePlayerSettings(settingsRef.current || {});
        if (ps.endBehavior === 'stop' && ps.repeat === 'off') {
            setPlaying(false);
            reportListState(0);
            return;
        }
        if (!stepList(1, false)) {
            setPlaying(false);
            reportListState(0);
        }
    }, [stepList, reportListState]);

    const step = useCallback((dir) => {
        if (listRef.current) { stepList(dir, true); return; }
        const q = queueRef.current;
        if (!q) return;
        clearDelay();
        q.state = stepQueue(q.state, dir);
        loadCurrentAyah();
    }, [loadCurrentAyah, stepList]);
    const next = useCallback(() => step(1), [step]);
    const prev = useCallback(() => step(-1), [step]);

    const setRepeat = useCallback((mode) => {
        try { setSetting('player_repeat', mode); } catch (_) { /* noop */ }
        setTimeout(publishList, 0);
    }, [setSetting, publishList]);
    const setShuffle = useCallback((on) => {
        try { setSetting('player_shuffle', Boolean(on)); } catch (_) { /* noop */ }
        setTimeout(publishList, 0);
    }, [setSetting, publishList]);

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
        const target = Math.max(0, sec);
        try { a.currentTime = target; } catch (_) { resumeAt.current = target; }
        setTime(target);
        reportListState(target);
    }, [reportListState]);

    const seekBy = useCallback((delta) => {
        const a = ref.current;
        if (!a) return;
        seek((a.currentTime || 0) + delta);
    }, [seek]);

    /* Sleep timer: pause when it fires; 0 cancels. */
    const setSleep = useCallback((minutes) => {
        clearTimeout(sleepTimer.current);
        sleepTimer.current = null;
        const mins = Number(minutes) || 0;
        try { setSetting('player_sleep_minutes', mins); } catch (_) { /* noop */ }
        if (mins > 0) {
            setSleepEndsAt(Date.now() + mins * 60 * 1000);
            sleepTimer.current = setTimeout(() => {
                setSleepEndsAt(0);
                if (ref.current && !ref.current.paused) ref.current.pause();
            }, mins * 60 * 1000);
        } else {
            setSleepEndsAt(0);
        }
    }, [setSetting]);

    /* Stop: pause and rewind, keep the track loaded (tray «إيقاف»). */
    const stop = useCallback(() => {
        const a = ref.current;
        clearDelay();
        if (a) { a.pause(); try { a.currentTime = 0; } catch (_) { /* noop */ } }
        setTime(0);
        setPlaying(false);
        reportListState(0);
    }, [reportListState]);

    const close = useCallback(() => {
        const a = ref.current;
        clearDelay();
        queueRef.current = null;
        setQueue(null);
        listRef.current = null;
        setList(null);
        if (a) {
            a.pause();
            a.removeAttribute('src');
            a.load();
        }
        setTrack(null);
        setPlaying(false);
        setError(false);
        setBuffering(false);
        setTime(0);
        setDuration(0);
        setBuffered(0);
    }, []);

    useEffect(() => {
        const a = ref.current;
        if (!a || !track) return;
        a.playbackRate = speedRef.current;
        a.load();
        setPlaying(false);
        setError(false);
        const p = a.play();
        if (p) p.catch(() => { setPlaying(false); setError(true); setBuffering(false); });
    }, [track]);

    /* Tray state + commands (desktop). The main process renders the
     * tray menu from this state and sends commands back. */
    useEffect(() => {
        try {
            bridge.player.state({
                title: track ? track.title : '',
                sub: track ? track.sub : '',
                playing,
                hasTrack: Boolean(track),
                canStep: Boolean(list || queue),
            });
        } catch (_) { /* web/mobile: no tray */ }
    }, [track, playing, list, queue]);

    useEffect(() => {
        let off = null;
        try {
            off = bridge.player.onCommand((cmd) => {
                if (cmd === 'toggle') toggle();
                else if (cmd === 'next') next();
                else if (cmd === 'prev') prev();
                else if (cmd === 'stop') stop();
            });
        } catch (_) { /* no bridge */ }
        return () => { if (off) off(); };
    }, [toggle, next, prev, stop]);

    /* Media keys / OS media session (Windows SMTC, Linux MPRIS via
     * Chromium) — same controls as the tray. */
    useEffect(() => {
        if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
        try {
            navigator.mediaSession.metadata = track
                ? new MediaMetadata({ title: track.title, artist: track.sub || 'رُكن', album: 'رُكن' })
                : null;
            navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
            const ps = normalizePlayerSettings(settingsRef.current || {});
            navigator.mediaSession.setActionHandler('play', () => toggle());
            navigator.mediaSession.setActionHandler('pause', () => toggle());
            navigator.mediaSession.setActionHandler('nexttrack', () => next());
            navigator.mediaSession.setActionHandler('previoustrack', () => prev());
            navigator.mediaSession.setActionHandler('seekforward', () => seekBy(ps.seekStep));
            navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-ps.seekStep));
            navigator.mediaSession.setActionHandler('stop', () => stop());
        } catch (_) { /* unsupported */ }
    }, [track, playing, toggle, next, prev, seekBy, stop]);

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
            track, playing, error, buffering, buffered, time, duration,
            queue, list, speed, volume, muted, waiting, sleepEndsAt,
            playerSettings,
            play, playQueue, playList, toggle, seek, seekBy, close, stop,
            next, prev, setSpeed, setQueueOpts, setVolume, toggleMute,
            setRepeat, setShuffle, setSleep,
        }}>
            <audio
                ref={ref}
                src={track ? track.src : undefined}
                preload="auto"
                onTimeUpdate={(e) => {
                    setTime(e.target.currentTime);
                    const now = Date.now();
                    if (listRef.current && now - lastReport.current > 5000) {
                        lastReport.current = now;
                        reportListState(e.target.currentTime);
                    }
                }}
                onProgress={(e) => {
                    const a = e.target;
                    try {
                        if (a.buffered.length) setBuffered(a.buffered.end(a.buffered.length - 1));
                    } catch (_) { /* noop */ }
                }}
                onLoadedMetadata={(e) => {
                    setDuration(e.target.duration || 0);
                    e.target.playbackRate = speedRef.current;
                    if (resumeAt.current > 0 && resumeAt.current < (e.target.duration || Infinity)) {
                        try { e.target.currentTime = resumeAt.current; } catch (_) { /* noop */ }
                    }
                    resumeAt.current = 0;
                }}
                onDurationChange={(e) => setDuration(e.target.duration || 0)}
                onPlay={() => setPlaying(true)}
                onPause={(e) => {
                    setPlaying(false);
                    if (listRef.current) reportListState(e.target.currentTime);
                }}
                onWaiting={() => { setBuffering(true); setError(false); }}
                onPlaying={() => { setBuffering(false); setError(false); }}
                onCanPlay={() => setBuffering(false)}
                onEnded={() => {
                    setPlaying(false);
                    setBuffering(false);
                    if (queueRef.current) advance();
                    else if (listRef.current) onListEnded();
                    else if (track && track.onEnded) track.onEnded();
                }}
                onError={() => {
                    setPlaying(false);
                    setBuffering(false);
                    setError(true);
                    /* One missing file must not kill the whole queue/list:
                     * skip to the next entry after a short beat. */
                    if (queueRef.current && queueRef.current.state.ayahs.length > 1) {
                        clearTimeout(delayTimer.current);
                        delayTimer.current = setTimeout(() => advance(), 900);
                    } else if (listRef.current && listRef.current.items.length > 1) {
                        clearTimeout(delayTimer.current);
                        delayTimer.current = setTimeout(() => stepList(1, true), 900);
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
