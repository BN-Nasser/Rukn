/* Rukn 1.1.8 — shared "share for review" dialog + status badge.
 * Used by the Books page (user books) and the Seer page (user
 * biographies). The item stays on the user's device; sharing opens a
 * GitHub Issue for MOHAMED to review. If the user is not signed in
 * with GitHub, the dialog offers exporting a share file instead.
 *
 * Props: { open, kind: 'book'|'seer', item, onClose, onShared(item) }
 * onShared is called with the updated item (shareStatus 'pending' +
 * issue URL) after a successful submit — the caller persists it via
 * bridge.customContent.update. */
import React, { useState } from 'react';
import { Share2, X, ExternalLink, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { loadProfile } from '../lib/account';
import { useToasts } from '../lib/hooks';
import { buildShareIssue, submitGitHubIssue, buildShareExport, SHARE_REPO_OWNER, SHARE_REPO_NAME } from '../lib/share';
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

    const profile = loadProfile();
    const signedIn = Boolean(profile.user && profile.token);
    const title = kind === 'book' ? (item.name || item.title) : item.name;

    const submit = async () => {
        if (!signedIn) { toast('سجّل دخولك عبر GitHub أولاً', 'err'); return; }
        setBusy(true);
        try {
            const issue = buildShareIssue(kind, item);
            const res = await submitGitHubIssue({ token: profile.token, title: issue.title, body: issue.body, labels: issue.labels });
            const updated = { ...item, shareStatus: 'pending', shareIssueUrl: res.htmlUrl, shareIssueNumber: res.number };
            setDone(res);
            toast('تم إرسال المشاركة للمراجعة');
            if (onShared) onShared(updated);
        } catch (e) {
            toast(e.message || 'تعذر إرسال المشاركة', 'err');
        } finally {
            setBusy(false);
        }
    };

    const exportFile = async () => {
        try {
            const exp = buildShareExport(kind, item);
            const res = await bridge.books.exportShare({ filename: exp.filename, content: exp.content });
            if (res && !res.canceled) toast('تم حفظ ملف المشاركة — أرسله إلى مطوّر التطبيق');
        } catch (_) {
            toast('تعذر حفظ ملف المشاركة', 'err');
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
                            <CheckCircle2 size={18} /> تم الإرسال — الحالة الآن «قيد المراجعة»
                        </p>
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
                            سيقرأ محمد المشاركة؛ إن وافق عليها ستُنشر لكل المستخدمين في التحديث التالي.
                        </p>
                        {done.htmlUrl ? (
                            <a className="btn btn-ghost btn-sm" href={done.htmlUrl} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); bridge.openExternal(done.htmlUrl); }}>
                                <ExternalLink size={13} /> عرض طلب المراجعة #{done.number}
                            </a>
                        ) : null}
                        <div className="row" style={{ marginTop: 14 }}>
                            <button className="btn btn-gold" onClick={onClose}>حسنًا</button>
                        </div>
                    </div>
                ) : (
                    <div style={{ marginTop: 12 }}>
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                            مشاركتك تُرسل إلى محمد كطلب مراجعة على GitHub ({SHARE_REPO_OWNER}/{SHARE_REPO_NAME}).
                            تبقى نسختك على جهازك فقط حتى يوافق عليها — وعند الموافقة تُضاف إلى التطبيق
                            وتصل لكل المستخدمين في التحديث التالي.
                        </p>
                        {!signedIn ? (
                            <p style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700, fontSize: 13, color: 'var(--gold)' }}>
                                <AlertTriangle size={15} /> أنت غير مسجّل دخول عبر GitHub — يمكنك تصدير ملف مشاركة وإرساله يدويًا.
                            </p>
                        ) : null}
                        <div className="row" style={{ gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                            <button className="btn btn-gold" onClick={submit} disabled={busy || !signedIn}>
                                <Share2 size={15} /> {busy ? 'جارٍ الإرسال…' : 'إرسال للمشاركة والمراجعة'}
                            </button>
                            <button className="btn btn-ghost" onClick={exportFile}>
                                <Download size={15} /> تصدير ملف مشاركة
                            </button>
                            <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
