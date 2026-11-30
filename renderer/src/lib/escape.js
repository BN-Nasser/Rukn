/* Rukn 1.1.16 — global Esc support.
 *
 * App.jsx dispatches a `rukn:escape` event when Esc is pressed outside
 * fullscreen (fullscreen exits first, then the update dialog, then this
 * event). Pages with a sub-view (detail, reader, quiz, drawer) listen
 * with this hook and go back one level; pages without one ignore it.
 *
 * No dependency array on purpose: the listener is re-registered every
 * render so the handler always sees fresh state (a stale closure would
 * close the wrong level). */
import { useEffect } from 'react';

export function useEscape(handler) {
    useEffect(() => {
        if (typeof handler !== 'function') return undefined;
        const onEscape = () => {
            try { handler(); } catch (_) { /* ignore */ }
        };
        window.addEventListener('rukn:escape', onEscape);
        return () => window.removeEventListener('rukn:escape', onEscape);
    });
}
