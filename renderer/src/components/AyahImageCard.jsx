/* Ayah-as-image sharing — Rukn 1.1.17.
 * Renders a premium card (canvas) with the ayah — Arabic text first,
 * optional translation under it — and saves it as PNG or shares it
 * with the system share sheet. Same save/share pattern as the greeting
 * cards (saveFileDialog on desktop, anchor download / navigator.share
 * fallback on mobile). The Quran text is drawn verbatim; nothing is
 * re-typeset by the app beyond line-wrapping. */
import React, { useEffect, useRef, useState } from 'react';
import { X, Download, Share2, Languages } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { translationOption } from '../lib/tadabbur';

const W = 1080;
const H = 1350;

function wrapText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = w;
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);
    return lines;
}

function drawCard(canvas, { ayahText, surahName, ayahNo, surahNo, translation, trLang }) {
    const ctx = canvas.getContext('2d');
    canvas.width = W;
    canvas.height = H;
    // Background: deep dark with a soft gold radial glow.
    ctx.fillStyle = '#1e1d22';
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, 300, 60, W / 2, 300, 700);
    glow.addColorStop(0, 'rgba(212, 175, 105, 0.16)');
    glow.addColorStop(1, 'rgba(212, 175, 105, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    // Gold frame.
    ctx.strokeStyle = '#d4af69';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(212, 175, 105, 0.45)';
    ctx.strokeRect(52, 52, W - 104, H - 104);
    // Ornament + surah name.
    ctx.fillStyle = '#d4af69';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.font = '700 34px "Quran Uthmani", serif';
    ctx.fillText('❖', W / 2, 140);
    ctx.font = '700 54px "Quran Uthmani", serif';
    ctx.fillText(surahName, W / 2, 215);
    ctx.font = '400 30px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(230, 220, 200, 0.75)';
    ctx.fillText(`سورة ${surahName} — الآية ${ayahNo}`, W / 2, 262);
    // Divider.
    ctx.strokeStyle = 'rgba(212, 175, 105, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 130, 292);
    ctx.lineTo(W / 2 + 130, 292);
    ctx.stroke();
    // Ayah text (Quran font, wrapped).
    ctx.direction = 'rtl';
    ctx.fillStyle = '#f5efe0';
    ctx.font = '56px "Quran Uthmani", serif';
    const lines = wrapText(ctx, ayahText, W - 200);
    const lineHeight = 105;
    let y = 292 + 90 + (lines.length > 1 ? 0 : 20);
    const totalH = lines.length * lineHeight;
    y = 330 + Math.max(0, (560 - totalH) / 2) + 56;
    for (const line of lines) {
        ctx.fillText(line, W / 2, y);
        y += lineHeight;
    }
    // Ayah number ornament.
    ctx.font = '700 40px "Quran Uthmani", serif';
    ctx.fillStyle = '#d4af69';
    ctx.fillText(`﴿${ayahNo}﴾`, W / 2, y + 30);
    // Optional translation.
    let footerY = H - 150;
    if (translation) {
        const opt = translationOption(trLang);
        ctx.direction = opt.dir === 'ltr' ? 'ltr' : 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(230, 220, 200, 0.85)';
        ctx.font = opt.dir === 'ltr' ? '400 30px system-ui, sans-serif' : '400 34px system-ui, sans-serif';
        const tLines = wrapText(ctx, translation, W - 220);
        let ty = y + 120;
        for (const line of tLines.slice(0, 4)) {
            ctx.fillText(line, W / 2, ty);
            ty += 48;
        }
        footerY = Math.max(ty + 40, H - 150);
    }
    // Footer.
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d4af69';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.fillText('رُكن', W / 2, footerY + 30);
    ctx.fillStyle = 'rgba(230, 220, 200, 0.55)';
    ctx.font = '400 24px system-ui, sans-serif';
    ctx.fillText('رفيقك الإسلامي اليومي', W / 2, footerY + 70);
}

export default function AyahImageCard({ ayah, surahName, surahNo, ayahNo, translation, trLang, onClose }) {
    const { toast } = useToasts();
    const canvasRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const [showTr, setShowTr] = useState(Boolean(translation));
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let alive = true;
        const draw = () => {
            if (!alive || !canvasRef.current || !ayah) return;
            drawCard(canvasRef.current, {
                ayahText: ayah, surahName, ayahNo, surahNo,
                translation: showTr ? translation : null, trLang,
            });
            setReady(true);
        };
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(draw).catch(draw);
            const t = setTimeout(draw, 600); // re-draw once the Quran font loads
            return () => { alive = false; clearTimeout(t); };
        }
        draw();
        return () => { alive = false; };
    }, [ayah, surahName, ayahNo, surahNo, translation, trLang, showTr]);

    if (!ayah) return null;

    const canvasBlob = () => new Promise((resolve, reject) => {
        const canvas = canvasRef.current;
        if (!canvas || !canvas.toBlob) return reject(new Error('no canvas'));
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png');
    });
    const filename = `rukn-ayah-${surahNo}-${ayahNo}.png`;

    const saveCard = async () => {
        setBusy(true);
        try {
            const blob = await canvasBlob();
            const url = URL.createObjectURL(blob);
            try {
                const result = await bridge.saveFileDialog({ url, filename, ext: 'png' });
                if (result && result.canceled) { toast('تم الإلغاء', 'info'); return; }
                toast('تم حفظ البطاقة', 'ok');
            } catch (_) {
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                a.click();
                toast('تم تنزيل البطاقة', 'ok');
            } finally {
                setTimeout(() => URL.revokeObjectURL(url), 5000);
            }
        } catch (_) {
            toast('تعذّر إنشاء البطاقة', 'err');
        }
        setBusy(false);
    };

    const shareCard = async () => {
        setBusy(true);
        try {
            const blob = await canvasBlob();
            const file = new File([blob], filename, { type: 'image/png' });
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: `آية من سورة ${surahName} — رُكن` });
                toast('تمت المشاركة', 'ok');
            } else {
                await saveCard();
            }
        } catch (_) {
            toast('تعذّرت المشاركة', 'err');
        }
        setBusy(false);
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-card ayah-card-modal" onClick={(e) => e.stopPropagation()}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="my-form-title">بطاقة الآية — سورة {surahName} (آية {ayahNo})</span>
                    <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="إغلاق"><X size={14} /></button>
                </div>
                <div className="ayah-card-preview">
                    <canvas ref={canvasRef} aria-label={`بطاقة الآية ${ayahNo} من سورة ${surahName}`} />
                </div>
                {!ready ? <p className="text-muted" style={{ fontSize: 12 }}>جاري رسم البطاقة…</p> : null}
                {translation ? (
                    <label className="row" style={{ gap: 8, fontSize: 13, fontWeight: 700, marginTop: 10 }}>
                        <input type="checkbox" checked={showTr} onChange={(e) => setShowTr(e.target.checked)} />
                        <Languages size={14} color="var(--gold)" /> إظهار الترجمة في البطاقة
                    </label>
                ) : null}
                <div className="row" style={{ gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                    <button className="btn btn-gold" onClick={saveCard} disabled={busy}>
                        <Download size={15} /> {busy ? 'جارٍ الحفظ…' : 'حفظ البطاقة'}
                    </button>
                    <button className="btn btn-ghost" onClick={shareCard} disabled={busy}>
                        <Share2 size={15} /> مشاركة
                    </button>
                    <button className="btn btn-ghost" onClick={onClose}>إغلاق</button>
                </div>
            </div>
        </div>
    );
}
