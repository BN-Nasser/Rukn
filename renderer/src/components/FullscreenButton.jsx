/* Rukn 1.1.12 — shared fullscreen (تكبير) toolbar button.
 * One gold expand icon, same place (next to the other toolbar buttons)
 * and same look in EVERY reader and content view: Adhkar reader, Seer
 * reader, Books / Library PDF reader, Hisn, Tafseer, Article, Quran,
 * Courses player. Clicking enters the true focus mode (App.jsx hides
 * the titlebar, the sidebar and the player so only the content shows);
 * ESC or clicking again leaves it. SVG icon only (lucide Maximize /
 * Minimize), no emoji. */
import { Maximize, Minimize } from 'lucide-react';
import { useReaderFullscreen } from '../lib/fullscreen';

export default function FullscreenButton({ withLabel = false, className = 'btn btn-ghost btn-sm' }) {
    const { isFullscreen, toggleFullscreen } = useReaderFullscreen();
    return (
        <button
            type="button"
            className={`${className}${isFullscreen ? ' btn-gold' : ''}`}
            onClick={toggleFullscreen}
            title={isFullscreen ? 'خروج من ملء الشاشة (Esc)' : 'ملء الشاشة (تكبير)'}
            aria-label={isFullscreen ? 'خروج من ملء الشاشة' : 'ملء الشاشة'}
            aria-pressed={isFullscreen}
        >
            {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
            {withLabel ? (isFullscreen ? ' خروج من ملء الشاشة' : ' ملء الشاشة') : null}
        </button>
    );
}
