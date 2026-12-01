/* Rukn 1.1.17 — Greeting Cards (بطاقات تهنئة إسلامية).
 *
 * Pick an occasion (Eid al-Fitr / Eid al-Adha / Ramadan), pick one of
 * the premium designs, add a name + a message, preview the card live
 * on canvas, then save it as a PNG or share it. Route: #/greeting-cards.
 * Saving: desktop → save-file dialog; mobile → Web Share (file) when
 * available, otherwise a download. No religious verse is quoted on a
 * card — only the standard occasion greeting + the user's own words. */

import React, { useEffect, useRef, useState } from 'react';
import {
    Gift, Download, Share2, CheckCircle2, Loader2,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import {
    CARD_OCCASIONS, CARD_DESIGNS, designsForOccasion, getCardDesign,
    normalizeCardOptions, renderGreetingCard, cardFileName,
    EID_DUA, RAMADAN_DUA,
} from '../lib/greeting-cards';

export default function GreetingCardsPage() {
    const { toast } = useToasts();
    const canvasRef = useRef(null);
    const [occasion, setOccasion] = useState('fitr');
    const [designId, setDesignId] = useState('gold-night');
    const [name, setName] = useState('');
    const [message, setMessage] = useState('');
    const [showDua, setShowDua] = useState(true);
    const [busy, setBusy] = useState(false);

    const opts = normalizeCardOptions({ occasion, designId, name, message, showDua });
    const designs = designsForOccasion(occasion);
    const design = getCardDesign(opts.designId);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        try { renderGreetingCard(canvas, opts); } catch (_) { /* canvas unavailable */ }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [occasion, designId, name, message, showDua]);

    const pickOccasion = (key) => {
        setOccasion(key);
        const first = designsForOccasion(key)[0];
        if (first) setDesignId(first.id);
    };

    const canvasBlob = () => new Promise((resolve, reject) => {
        const canvas = canvasRef.current;
        if (!canvas || !canvas.toBlob) return reject(new Error('no canvas'));
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png');
    });

    const saveCard = async () => {
        setBusy(true);
        try {
            const blob = await canvasBlob();
            const filename = cardFileName(opts);
            const url = URL.createObjectURL(blob);
            try {
                const result = await bridge.saveFileDialog({ url, filename, ext: 'png' });
                if (result && result.canceled) { toast('تم الإلغاء', 'info'); return; }
                toast('تم حفظ البطاقة', 'ok');
            } catch (_) {
                /* Mobile / no save dialog: plain download. */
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
            const filename = cardFileName(opts);
            const file = new File([blob], filename, { type: 'image/png' });
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: 'بطاقة تهنئة — رُكن' });
                toast('تمت المشاركة', 'ok');
            } else if (navigator.share) {
                await navigator.share({ title: 'بطاقة تهنئة — رُكن', text: `${opts.name ? `${opts.name} — ` : ''}بطاقة تهنئة من تطبيق رُكن` });
            } else {
                await saveCard();
            }
        } catch (e) {
            if (e && e.name !== 'AbortError') toast('تعذّرت المشاركة — جرّب الحفظ', 'err');
        }
        setBusy(false);
    };

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><Gift size={24} color="var(--gold)" /> بطاقات تهنئة إسلامية</h1>
                <p className="page-sub">بطاقات عيد ورمضان جاهزة — اختر تصميماً، أضف اسماً ورسالة، ثم احفظ البطاقة أو شاركها كصورة</p>
            </div>

            <div className="greeting-layout">
                {/* editor */}
                <div className="card greeting-editor">
                    <div className="widget-field">
                        <div className="widget-field-label">المناسبة</div>
                        <div className="row wrap" style={{ gap: 8 }}>
                            {CARD_OCCASIONS.map((o) => (
                                <button key={o.key} className={`chip ${occasion === o.key ? 'active' : ''}`}
                                    onClick={() => pickOccasion(o.key)}>{o.label} — {o.greeting}</button>
                            ))}
                        </div>
                    </div>

                    <div className="widget-field">
                        <div className="widget-field-label">التصميم</div>
                        <div className="greeting-designs">
                            {designs.map((d) => (
                                <button key={d.id}
                                    className={`greeting-design ${designId === d.id ? 'on' : ''}`}
                                    style={{ background: `linear-gradient(135deg, ${d.bg[0]}, ${d.bg[1]})`, color: d.text, borderColor: d.accent }}
                                    onClick={() => setDesignId(d.id)}>
                                    <span className="greeting-design-name">{d.label}</span>
                                    <span className="greeting-design-greet">{CARD_OCCASIONS.find((o) => o.key === occasion)?.greeting}</span>
                                </button>
                            ))}
                        </div>
                        <div className="text-muted" style={{ fontSize: 12, marginTop: 6 }}>
                            كل التصاميم متوفرة لكل المناسبات قريباً — حالياً تصميمان لكل مناسبة.
                        </div>
                    </div>

                    <div className="widget-field">
                        <div className="widget-field-label">الاسم (اختياري)</div>
                        <input className="input" value={name} maxLength={60}
                            placeholder="مثال: محمد"
                            onChange={(e) => setName(e.target.value)} />
                    </div>

                    <div className="widget-field">
                        <div className="widget-field-label">رسالتك (اختياري)</div>
                        <textarea className="input" value={message} maxLength={200} rows={3}
                            placeholder="مثال: عيد سعيد عليك وعلى عائلتك"
                            onChange={(e) => setMessage(e.target.value)} />
                    </div>

                    <div className="widget-field">
                        <label className="widget-toggle">
                            <input type="checkbox" checked={showDua} onChange={(e) => setShowDua(e.target.checked)} />
                            <span>إظهار عبارة التهنئة ({occasion === 'ramadan' ? RAMADAN_DUA : EID_DUA})</span>
                        </label>
                    </div>

                    <div className="row wrap" style={{ gap: 8, marginTop: 14 }}>
                        <button className="btn btn-gold" onClick={saveCard} disabled={busy}>
                            {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} حفظ البطاقة (PNG)
                        </button>
                        <button className="btn" onClick={shareCard} disabled={busy}>
                            <Share2 size={15} /> مشاركة
                        </button>
                    </div>
                    <p className="text-muted" style={{ fontSize: 12, marginTop: 10 }}>
                        <CheckCircle2 size={13} /> البطاقة تُنشأ داخل التطبيق دون اتصال، بجودة عالية (1080×1350) مناسبة للمشاركة.
                    </p>
                </div>

                {/* live preview */}
                <div className="greeting-preview">
                    <canvas ref={canvasRef} className="greeting-canvas" aria-label="معاينة البطاقة" />
                    <div className="text-muted" style={{ fontSize: 12, marginTop: 8, textAlign: 'center' }}>
                        معاينة حية — {design.label}
                    </div>
                </div>
            </div>
        </div>
    );
}
