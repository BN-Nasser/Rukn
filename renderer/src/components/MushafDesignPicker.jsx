import React from 'react';
import {
    Check, List, Search, Bookmark, NotebookPen, Palette, Settings2,
    ChevronRight, ChevronLeft,
} from 'lucide-react';
import {
    MUSHAF_DESIGNS, normalizeMushafDesign, normalizeMushafColor,
} from '../lib/mushaf-qcf';
import MushafPreviewLines, { PreviewBasmalaLine, PREVIEW_LINE_ROWS } from './MushafPreviewLines';
import '../styles/mushaf-designs.css';

/* «تصميم عرض المصحف» picker: layout/shape ONLY, fully independent
 * from «لون المصحف». Each card is a miniature of the reader in that
 * design — top chrome bar with its real icons, a two-page spread,
 * the design's own side rails/tools, and the bottom page bar. The
 * pages carry NO Quranic text (Mohamed, 2026-12-24: the real-text
 * miniature was too cramped): elegant line placeholders with
 * ayah-end marker rings and the surah banner SHAPE show the layout
 * instead — and no surah names anywhere in the design miniature
 * (Mohamed, 2026-12-24: «تشيل أسماء الصور من التخمين التصاميم»);
 * where a name would sit there is only a soft gold rule. The
 * ornate named banner belongs to the «لون المصحف» previews. The miniature is tinted with the CURRENTLY chosen mushaf
 * colour (`color` prop), so the user sees the design in their
 * colour and can tell design apart from colour: changing the colour
 * re-tints every preview, changing the design never touches the
 * colour. The reader itself still renders the real text. */

function MiniPage({ side }) {
    return (
        <span className={`md-page ${side}`}>
            <span className="md-frame" aria-hidden />
            <span className="md-page-head">
                <span className="md-name-pill"><i className="md-name-line" /></span>
                <span>الجزء ١</span>
            </span>
            {side === 'right' ? (
                <>
                    <span className="md-plaque">
                        <i aria-hidden>۞</i><i className="md-plaque-line" /><i aria-hidden>۞</i>
                    </span>
                    <PreviewBasmalaLine />
                </>
            ) : null}
            <MushafPreviewLines rows={PREVIEW_LINE_ROWS[side]} />
            <span className="md-page-foot"><span>{side === 'right' ? '٢' : '٣'}</span></span>
        </span>
    );
}

/* The design's real side rails, miniaturised with the same icons,
 * labels and progress shapes the reader shows. */
function MiniRails({ design }) {
    if (design === 'madani-print') {
        return (
            <>
                <span className="md-rail r">
                    <span className="md-rail-card">
                        <i className="orn" aria-hidden>۞</i>
                        <b className="surah"><i className="md-name-line rail" /></b>
                        <span>الجزء ١<br />ص ٢–٣</span>
                        <i className="orn" aria-hidden>۞</i>
                    </span>
                </span>
                <span className="md-rail l">
                    <span className="md-rail-card">
                        <span>تقدم المصحف</span>
                        <b className="big">٤٩٪</b>
                        <span className="md-rail-bar"><i style={{ width: '49%' }} /></span>
                        <span className="md-rail-actions"><i>ملاحظاتي</i><i>بحث</i></span>
                    </span>
                </span>
            </>
        );
    }
    if (design === 'charcoal-night') {
        return (
            <>
                <span className="md-rail r tools">
                    <span className="md-tool"><List />الفهرس</span>
                    <span className="md-tool"><Search />بحث</span>
                    <span className="md-tool"><Bookmark />علامة</span>
                    <span className="md-tool"><NotebookPen />ملاحظة</span>
                </span>
                <span className="md-rail l tools">
                    <span className="md-tool">الجزء<b>١</b></span>
                    <span className="md-tool">
                        <span className="md-vbar"><i style={{ height: '49%' }} /></span>
                        ٤٩٪ من المصحف
                    </span>
                </span>
            </>
        );
    }
    if (design === 'golden-mihrab') {
        return (
            <>
                <span className="md-rail r medal-rail">
                    <span className="md-medal">
                        <b className="surah"><i className="md-name-line rail" /></b>
                        <span>الجزء ١<br />ص ٢–٣</span>
                    </span>
                    <span className="md-cap">۞ علاماتي · ملاحظاتي ۞</span>
                </span>
                <span className="md-rail l medal-rail">
                    <span className="md-ring"><i>٤٩٪</i></span>
                    <span className="md-cap">تقدم المصحف</span>
                </span>
            </>
        );
    }
    return (
        <>
            <span className="md-rail r">
                <span className="md-gchip">
                    <span>الجزء</span><b>١</b><i className="md-name-line rail" />
                </span>
            </span>
            <span className="md-rail l">
                <span className="md-gchip">
                    <span>تقدم المصحف</span><b>٤٩٪</b>
                    <span className="md-rail-bar"><i style={{ width: '49%' }} /></span>
                    <span>ص ٢–٣ من ٦٠٤</span>
                </span>
            </span>
        </>
    );
}

function DesignPreview({ design, color }) {
    return (
        <span className="md-preview" data-design={design} data-mushaf={color} aria-hidden>
            <span className="md-scene" />
            <span className="md-bar top">
                <span className="md-bar-title">
                    <b><i className="md-name-line bar" /></b>
                    <span>صفحتا ٢–٣ · الجزء ١</span>
                </span>
                <span className="md-bar-icons">
                    <Search /><List /><NotebookPen /><Palette /><Settings2 />
                </span>
            </span>
            <MiniRails design={design} />
            <span className="md-book">
                <MiniPage side="right" />
                <MiniPage side="left" />
            </span>
            <span className="md-bar bottom">
                <span className="md-nav"><ChevronRight />السابقة</span>
                <span className="md-slider"><i /></span>
                <span className="md-bar-page">٢–٣ / ٦٠٤</span>
                <span className="md-nav">التالية<ChevronLeft /></span>
            </span>
        </span>
    );
}

export default function MushafDesignPicker({ value, onPick, compact, color }) {
    const current = normalizeMushafDesign(value);
    const tint = normalizeMushafColor(color);
    return (
        <div className={`md-grid${compact ? ' compact' : ''}`} role="radiogroup" aria-label="تصميم عرض المصحف">
            {MUSHAF_DESIGNS.map((d) => (
                <button key={d.value} type="button" role="radio" aria-checked={current === d.value}
                    className={`md-card${current === d.value ? ' on' : ''}`}
                    onClick={() => onPick(d.value)}>
                    <DesignPreview design={d.value} color={tint} />
                    {current === d.value ? <span className="md-check"><Check size={13} /></span> : null}
                    <span className="md-label">{d.label}</span>
                    <span className="md-desc">{d.desc}</span>
                </button>
            ))}
        </div>
    );
}
