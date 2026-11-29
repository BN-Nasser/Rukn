/* Rukn 1.1.11 — background audio playback state (main process).
 *
 * The renderer (CoursePlayer) reports when course audio is actually
 * playing; main uses that state for two things:
 *   1. While audio is playing AND the user enabled background audio
 *      (settings.courses_background_audio), closing the main window
 *      hides it to the system tray instead of quitting — the audio
 *      keeps playing because the renderer stays alive.
 *   2. The tray menu shows the current episode + play/pause/stop
 *      controls, so playback can be driven from the tray on Linux
 *      and Windows alike.
 *
 * No Electron imports — plain state + listeners, unit-testable in node.
 * MPRIS (Linux) / SMTC (Windows) are NOT wired here: Electron exposes
 * neither, and adding a native D-Bus dependency is out of scope for
 * 1.1.11. The renderer also sets navigator.mediaSession metadata, so
 * OS media controls appear where Chromium surfaces them. */

export class AudioPlaybackService {
    constructor() {
        this.state = { playing: false, title: '', personName: '' };
        this._listeners = new Set();
    }

    get() {
        return { ...this.state };
    }

    setState(patch = {}) {
        const next = {
            playing: patch.playing === true,
            title: typeof patch.title === 'string' ? patch.title.slice(0, 200) : '',
            personName: typeof patch.personName === 'string' ? patch.personName.slice(0, 200) : '',
        };
        const changed = next.playing !== this.state.playing
            || next.title !== this.state.title
            || next.personName !== this.state.personName;
        this.state = next;
        if (changed) {
            for (const fn of Array.from(this._listeners)) {
                try { fn(this.get()); } catch (_) { /* listener must not break playback */ }
            }
        }
        return this.get();
    }

    onChange(fn) {
        this._listeners.add(fn);
        return () => this._listeners.delete(fn);
    }
}

export default AudioPlaybackService;
