/* Rukn 1.1.8 — shared "share for review" dialog + status badge.
 * Used by the Books page (user books) and the Seer page (user
 * biographies). The item stays on the user's device; sharing exports a
 * share file the user sends to MOHAMED for review.
 *
 * Rukn 1.1.16: the issue-submission path is GONE (the old sign-in was
 * cancelled) — the dialog is export-only now. A successful export marks the item
 * «قيد المراجعة» (pending): the user sends the file to the developer,
 * who publishes or rejects it; the status badge keeps showing the
 * review state for items shared earlier.
 *
 * Props: { open, kind: 'book'|'seer', item, onClose, onShared(item) }
 * onShared is called with the updated item (shareStatus 'pending') after
 * a successful export — the caller persists it via
 * bridge.customContent.update. */
import React, { useState } from 'react';
import { Share2, X, Download, CheckCircle2 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { buildShareExport } from '../lib/share';
import { SHARE_STATUS_LABELS } from '../lib/books';

export function ShareStatusBadge({ status }) {
    const s = status || 'private';
    const cls = s === 'pending' ? 'badge badge-pending' : s === 'published' ? 'badge badge-published' : s === 'rejected' ? 'badge badge-rejected' : 'badge badge-custom';
    return <span className={cls}>{SHARE_STATUS_LABELS[s] || s}</span>;
}

export default function ShareDialog({ open, kind, item, onClose, onShared }) {
    const { toast } = useToasts();
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);
    if (!open || !item) return null;

    const title = kind === 'book' ? (item.name || item.title) : item.name;

    const exportFile = async () => {
        setBusy(true);
        try {
            const exp = buildShareExport(kind, item);
            const res = await bridge.books.exportShare({ filename: exp.filename, content: exp.content });
            if (res && !res.canceled) {
                // The user now sends the file to the developer themselves;
                // the item is «قيد المراجعة» until he publishes or rejects it.
                const updated = { ...item, shareStatus: 'pending', shareIssueUrl: item.shareIssueUrl, shareIssueNumber: item.shareIssueNumber };
                setDone(true);
                toast('تم حفظ ملف المشاركة — أرسله إلى مطوّر التطبيق');
                if (onShared) onShared(updated);
            }
        } catch (_) {
            toast('تعذر حفظ ملف المشاركة', 'err');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="my-form-title"><Share2 size={16} color="var(--gold)" /> مشاركة «{title}»</span>
                    <button className="btn btn-ghost btn-sm" onClick={onClose}><X size={14} /></button>
                </div>
                {done ? (
                    <div style={{ marginTop: 12 }}>
                        <p style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 800, color: 'var(--gold)' }}>
                            <CheckCircle2 size={18} /> تم التصدير — الحالة الآن «قيد المراجعة»
                        </p>
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
                            أرسل ملف المشاركة المحفوظ إلى محمد؛ إن وافق عليه ستُنشر المشاركة لكل المستخدمين في التحديث التالي.
                        </p>
                        <div className="row" style={{ marginTop: 14 }}>
                            <button className="btn btn-gold" onClick={onClose}>حسنًا</button>
                        </div>
                    </div>
                ) : (
                    <div style={{ marginTop: 12 }}>
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                            مشاركتك تُصدَّر كملف ترسله إلى محمد للمراجعة — وبعد الموافقة تُضاف إلى التطبيق
                            وتصل لكل المستخدمين في التحديث التالي. تبقى نسختك على جهازك فقط حتى يوافق عليها.
                        </p>
                        <div className="row" style={{ gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                            <button className="btn btn-gold" onClick={exportFile} disabled={busy}>
                                <Download size={15} /> {busy ? 'جارٍ التصدير…' : 'تصدير ملف مشاركة'}
                            </button>
                            <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
