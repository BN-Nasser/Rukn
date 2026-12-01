// Rukn 1.1.4 — sync status pill: signed-in / syncing / synced / offline / error.
// Rukn 1.1.13 — also shows pending unsynced changes, the last error with a
// retry button, and a conflict notice (both sides edited the same section).
// Theme-aware (CSS vars only), Arabic. Reused in Settings + Account page.
import React from 'react';
import { Cloud, CloudOff, RefreshCw, CheckCircle2, AlertTriangle, LogIn } from 'lucide-react';
import { navigate } from '../lib/router';
import { friendlySyncError } from '../lib/sync';

const LABELS = {
    'signed-out': { text: 'غير مسجّل — يعمل دون اتصال', icon: LogIn, cls: 'off' },
    'not-configured': { text: 'المزامنة غير مفعّلة', icon: CloudOff, cls: 'off' },
    offline: { text: 'غير متصل — ستتم المزامنة عند الاتصال', icon: CloudOff, cls: 'off' },
    syncing: { text: 'جارٍ المزامنة…', icon: RefreshCw, cls: '' },
    synced: { text: 'تمت المزامنة', icon: CheckCircle2, cls: 'ok' },
    error: { text: 'تعذرت المزامنة', icon: AlertTriangle, cls: 'off' },
};

export default function SyncStatus({ status, lastSyncAt, onSync, syncing, pendingCount = 0, lastError = '', conflict = null, onRetry = null }) {
    const s = LABELS[status] || LABELS['signed-out'];
    const Icon = s.icon;
    const time = lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';
    const pending = Number(pendingCount) || 0;
    return (
        <span className="sync-status" role="status" title={status === 'synced' && time ? `آخر مزامنة ${time}` : s.text}>
            <span className={`badge ${s.cls}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}
                onClick={() => navigate('/account')}>
                <Icon size={12} className={syncing ? 'spin' : ''} />
                {s.text}{status === 'synced' && time ? ` · ${time}` : ''}
                {pending > 0 ? ` · ${pending} بانتظار المزامنة` : ''}
            </span>
            {conflict && Array.isArray(conflict.sections) && conflict.sections.length ? (
                <span className="badge off" title="عدّلتَ أنت وجهاز آخر القسم نفسه منذ آخر مزامنة — اعتُمد الأحدث ولم يُحذف شيء" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginInlineStart: 6 }}>
                    <AlertTriangle size={12} /> تعارض — اعتُمد الأحدث
                </span>
            ) : null}
            {status === 'error' && lastError ? (
                <span className="text-2" title={friendlySyncError(lastError)} style={{ fontSize: 12, marginInlineStart: 6 }}>{friendlySyncError(lastError)}</span>
            ) : null}
            {status === 'error' && onRetry ? (
                <button className="btn btn-ghost btn-sm" onClick={onRetry} style={{ marginInlineStart: 6 }}>
                    <RefreshCw size={13} /> إعادة المحاولة
                </button>
            ) : null}
            {onSync && status !== 'signed-out' && status !== 'error' ? (
                <button className="btn btn-ghost btn-sm" disabled={syncing} onClick={onSync} style={{ marginInlineStart: 6 }}>
                    <RefreshCw size={13} className={syncing ? 'spin' : ''} /> زامن الآن
                </button>
            ) : null}
            {status === 'signed-out' ? (
                <button className="btn btn-gold btn-sm" onClick={() => navigate('/account')} style={{ marginInlineStart: 6 }}>
                    <LogIn size={13} /> تسجيل الدخول
                </button>
            ) : null}
        </span>
    );
}
export { Cloud as SyncCloudIcon };
