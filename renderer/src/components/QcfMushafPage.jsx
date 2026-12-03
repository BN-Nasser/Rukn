/* Rukn 1.1.25 — one authentic Madani page drawn with the KFGQPC QCF V2 page
 * font. Pure presentation: ayah state (playing, highlight, bookmark) comes in
 * through props, taps go out through callbacks, and the Quran words are the
 * verified glyph codes from resources/data/mushaf-qcf.json (never edited).
 * When the page font is not available the caller keeps the Unicode reader. */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    pageModel, basmalahGlyphs, ensureQcfFonts, qcfFontLoaded,
    QCF_FONT_FAMILY, QCF_FIT_BODY, QCF_CENTRE_BELOW, QCF_CENTRE_GAP, QCF_LINE_RATIO,
    SURA_NAMES_FAMILY, SURAH_WORD_GLYPH, surahNameGlyph, BASMALAH_PAGE,
} from '../lib/mushaf-qcf';

/* True once this page's font (and the Basmalah font) can draw. Starts the
 * download when it is missing; a failure just leaves ready=false so the
 * caller shows the local reader. `retry()` tries again on demand. */
export function useQcfReady(page, enabled) {
    const [state, setState] = useState({ page: 0, ok: false, loading: false });
    const [tick, setTick] = useState(0);
    useEffect(() => {
        if (!enabled || !page) { setState({ page, ok: false, loading: false }); return undefined; }
        if (qcfFontLoaded(page) && qcfFontLoaded(BASMALAH_PAGE)) { setState({ page, ok: true, loading: false }); return undefined; }
        let alive = true;
        setState({ page, ok: false, loading: true });
        ensureQcfFonts(page, [page + 1, page - 1])
            .then((ok) => { if (alive) setState({ page, ok: !!ok, loading: false }); })
            .catch(() => { if (alive) setState({ page, ok: false, loading: false }); });
        return () => { alive = false; };
    }, [page, enabled, tick]);
    return {
        ready: enabled && state.page === page && state.ok,
        loading: enabled && (state.page !== page || state.loading),
        retry: () => setTick((t) => t + 1),
    };
}

const ayahOf = (el) => {
    const w = el && el.closest ? el.closest('.qw') : null;
    return w ? { surah: Number(w.dataset.surah), ayah: Number(w.dataset.ayah) } : null;
};

export default function QcfMushafPage({
    page, layout, zoom = 1, surahNameOf,
    playingAyah, isPlaying, highlightAyah, markFor,
    onAyahTap, onAyahPressStart, onAyahPressEnd, onAyahContext,
}) {
    const outerRef = useRef(null);
    const innerRef = useRef(null);
    const [width, setWidth] = useState(0);
    const lines = pageModel(page, layout);
    const bas = basmalahGlyphs(layout);

    useEffect(() => {
        const el = outerRef.current;
        if (!el) return undefined;
        const measure = () => setWidth(el.clientWidth);
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const z = Math.min(1.8, Math.max(0.7, Number(zoom) || 1));
    const innerW = Math.max(0, Math.round(width * Math.max(1, z)));
    const fs = innerW > 0 ? (innerW / QCF_FIT_BODY) * (z < 1 ? z : 1) : 16;

    /* Short lines (under 92% of the measure) are centred, the rest justified
     * word by word — the print's own rule. */
    useLayoutEffect(() => {
        const root = innerRef.current;
        if (!root || !innerW) return;
        root.querySelectorAll('.qcf-line').forEach((ln) => {
            let sum = 0, n = 0;
            ln.querySelectorAll('.qw').forEach((w) => { sum += w.offsetWidth; n++; });
            const natural = sum + Math.max(0, n - 1) * QCF_CENTRE_GAP * fs;
            ln.classList.toggle('qcf-centre', natural < QCF_CENTRE_BELOW * innerW);
        });
    }, [page, innerW, fs, lines]);

    if (!lines) return null;
    const family = QCF_FONT_FAMILY(page);
    const isHl = (a, ref) => ref && Number(ref.surah) === a.surah && Number(ref.ayah) === a.ayah;

    const word = (tok, seg, key, marker) => {
        const cur = playingAyah && isHl(seg, playingAyah);
        const taf = highlightAyah && isHl(seg, highlightAyah);
        const m = markFor ? markFor(seg.surah, seg.ayah) : null;
        const cls = `qw${marker ? ' qw-end' : ''}${cur ? ' qw-playing' : ''}${cur && isPlaying ? ' qw-playing-now' : ''}${taf ? ' qw-tafsir' : ''}${m && m.bg ? ' qw-hl' : ''}${marker && m && (m.saved || m.noted) ? ' qw-marked' : ''}`;
        return (
            <span key={key} className={cls} data-surah={seg.surah} data-ayah={seg.ayah}
                style={m && m.bg ? { '--qw-hl': m.bg } : undefined}>{tok}</span>
        );
    };

    return (
        <div ref={outerRef} className="qcf-page-outer">
            <div
                ref={innerRef}
                className="qcf-page"
                dir="rtl"
                lang="ar"
                style={{ width: innerW || '100%', fontSize: fs, '--qcf-line': `${QCF_LINE_RATIO}em`, '--qcf-gap': `${QCF_CENTRE_GAP}em` }}
                onClick={(e) => { const a = ayahOf(e.target); if (a && onAyahTap) onAyahTap(a.surah, a.ayah); }}
                onPointerDown={(e) => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    const a = ayahOf(e.target); if (a && onAyahPressStart) onAyahPressStart(a.surah, a.ayah);
                }}
                onPointerUp={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                onPointerLeave={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                onPointerCancel={() => { if (onAyahPressEnd) onAyahPressEnd(); }}
                onContextMenu={(e) => { const a = ayahOf(e.target); if (a && onAyahContext) onAyahContext(e, a.surah, a.ayah); }}
            >
                {lines.map((line, li) => {
                    if (line.type === 'surah') {
                        return (
                            <div key={li} className="qcf-surah" role="heading" aria-level={2} aria-label={`سورة ${surahNameOf ? surahNameOf(line.surah) : line.surah}`}>
                                <span className="qs-frame" aria-hidden="true" />
                                <span className="qs-plate" aria-hidden="true">
                                    <span className="qs-name" style={{ fontFamily: `'${SURA_NAMES_FAMILY}'` }}>{surahNameGlyph(line.surah)}{SURAH_WORD_GLYPH}</span>
                                </span>
                            </div>
                        );
                    }
                    if (line.type === 'basmalah') {
                        return (
                            <div key={li} className="qcf-line qcf-basmalah qcf-centre" style={{ fontFamily: `'${QCF_FONT_FAMILY(BASMALAH_PAGE)}'` }}>
                                {bas.map((g, i) => <span key={i} className="qw-b">{g}</span>)}
                            </div>
                        );
                    }
                    return (
                        <div key={li} className="qcf-line" style={{ fontFamily: `'${family}'` }}>
                            {line.segments.flatMap((seg, si) => (
                                seg.marker
                                    ? [word(seg.marker, seg, `${si}m`, true)]
                                    : seg.words.map((g, wi) => word(g, seg, `${si}-${wi}`, false))
                            ))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
