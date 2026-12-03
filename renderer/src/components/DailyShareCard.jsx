/* Rukn 1.1.25: share today's prayer times and the day's ayah as an image. */
import React, { useEffect, useRef, useState } from 'react';
import { X, Download, Share2 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { drawDailyCard } from '../lib/daily-share-card.js';

export default function DailyShareCard({ times, ayah, dateText, hijriText, city, onClose }) {
    const { toast } = useToasts();
    const ref = useRef(null);
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        let alive = true;
        const draw = () => {
            if (!alive || !ref.current) return;
            drawDailyCard(ref.current, { ayahText: ayah && ayah.text, ref: ayah && ayah.ref, times, dateText, hijriText, city });
            setReady(true);
        };
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(draw).catch(draw);
            const t = setTimeout(draw, 600);
            return () => { alive = false; clearTimeout(t); };
        }
        draw();
        return () => { alive = false; };
    }, [times, ayah, dateText, hijriText, city]);
    const blob = () => new Promise((res, rej) => {
        const c = ref.current;
        if (!c || !c.toBlob) return rej(new Error('no canvas'));
        c.toBlob((b) => (b ? res(b) : rej(new Error('empty'))), 'image/png');
    });
    const filename = 'rukn-today.png';
    const save = async () => {
        setBusy(true);
        try {
            const b = await blob();
            const url = URL.createObjectURL(b);
            try {
                const r = await bridge.saveFileDialog({ url, filename, ext: 'png' });
                if (r && r.canceled) toast('تم الإلغاء', 'info'); else toast('تم حفظ البطاقة', 'ok');
            } catch (_) {
                const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
                toast('تم تنزيل البطاقة', 'ok');
            } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
        } catch (_) { toast('تعذّر إنشاء البطاقة', 'err'); }
        setBusy(false);
    };
    const share = async () => {
        setBusy(true);
        try {
            const b = await blob();
            const file = new File([b], filename, { type: 'image/png' });
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: 'مواقيت اليوم — رُكن' });
                toast('تمت المشاركة', 'ok');
            } else { await save(); }
        } catch (_) { toast('تعذّرت المشاركة', 'err'); }
        setBusy(false);
    };
    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-card ayah-card-modal" onClick={(e) => e.stopPropagation()}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="my-form-title">بطاقة اليوم — المواقيت وآية اليوم</span>
                    <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="إغلاق"><X size={14} /></button>
                </div>
                <div className="ayah-card-preview"><canvas ref={ref} aria-label="بطاقة مواقيت اليوم وآية اليوم" /></div>
                {!ready ? <p className="text-muted" style={{ fontSize: 12 }}>جاري رسم البطاقة…</p> : null}
                <div className="row" style={{ gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                    <button className="btn btn-gold" onClick={save} disabled={busy}><Download size={15} /> حفظ البطاقة</button>
                    <button className="btn btn-ghost" onClick={share} disabled={busy}><Share2 size={15} /> مشاركة</button>
                    <button className="btn btn-ghost" onClick={onClose}>إغلاق</button>
                </div>
            </div>
        </div>
    );
}
