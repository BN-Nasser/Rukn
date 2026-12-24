/* Tier 2 — optional Google Drive appDataFolder card.
 * User's own Drive, hidden app folder, drive.appdata scope only.
 * Honest states: unconfigured explains the one-time OAuth client
 * setup; disconnected is a clear opt-in, never auto-connected. */

import React, { useEffect, useState } from 'react';
import {
    HardDrive, RefreshCw, Loader2, Upload, Download, Unplug,
    Trash2, ShieldCheck, KeyRound,
} from 'lucide-react';
import {
    getDriveStatus, initDriveStatus, connectDrive, disconnectDrive,
    syncDriveNow, uploadDriveBackup, restoreDriveBackup,
    saveDriveConfig, clearDriveConfig, getDriveConfig, setDrivePrefs,
} from '../lib/drive-client';
import { DRIVE_CATALOG, DRIVE_QUOTA, DRIVE_SECTION_LABELS, DRIVE_SECTIONS } from '../lib/drive-core';

const fmtBytes = (n) => {
    if (!n && n !== 0) return '—';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 ** 3).toFixed(2)} GB`;
};
const fmtTime = (iso) => {
    if (!iso) return 'لسه';
    try { return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); }
    catch (_) { return iso; }
};

function Toggle({ on, onChange, label }) {
    return (
        <div className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch"
            aria-checked={on} aria-label={label} tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') onChange(!on); }} />
    );
}

export default function DriveSyncCard({ toast, reload }) {
    const [status, setStatus] = useState(() => getDriveStatus());
    const [busy, setBusy] = useState('');
    const [clientId, setClientId] = useState('');
    const [showSetup, setShowSetup] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    useEffect(() => {
        const onStatus = (e) => setStatus(e.detail || getDriveStatus());
        window.addEventListener('rukn:drive-status', onStatus);
        initDriveStatus().then(setStatus).catch(() => {});
        return () => window.removeEventListener('rukn:drive-status', onStatus);
    }, []);

    const act = async (name, fn, okMsg) => {
        setBusy(name);
        try {
            await fn();
            setStatus(getDriveStatus());
            if (okMsg) toast(okMsg);
            if (reload) reload();
        } catch (e) {
            toast(e.code === 'timeout' ? 'انتهت مهلة التوصيل — جرّب تاني'
                : e.code === 'unconfigured' ? 'هيّئ Drive الأول من قسم الإعداد تحت'
                    : e.code === 'missing' ? 'مفيش نسخة احتياطية في Drive لسه'
                        : 'حصلت مشكلة — بياناتك على الجهاز زي ما هي', 'err');
        } finally { setBusy(''); }
    };

    const quota = status.quota;
    const quotaPct = quota?.limit ? Math.min(100, (quota.usage / quota.limit) * 100) : null;
    const config = getDriveConfig();

    return (
        <section className="card sync-card sync-drive">
            <div className="sync-drive-head">
                <h3><HardDrive size={18} /> الطبقة التانية: Google Drive بتاعك (اختياري)</h3>
                <span className={`badge ${status.state === 'synced' ? 'ok' : status.connected ? '' : 'off'}`}>
                    {!status.configured ? 'لسه مش مهيّأ'
                        : !status.connected ? 'مش متوصّل'
                            : status.state === 'syncing' ? 'جاري المزامنة…'
                                : status.state === 'offline' ? 'في انتظار الاتصال'
                                    : status.state === 'synced' ? 'متزامن ✓' : 'متوصّل'}
                </span>
            </div>
            <p className="sync-note" style={{ marginTop: 0 }}>
                للبيانات الأكبر والأكثر خصوصية: بتتخزن في مجلد مخفي خاص برُكن
                (<code>appDataFolder</code>) في حساب Google بتاعك انت — رُكن ما يقدرش يشوف
                أي ملف تاني في Drive، والمجلد ده مش بيظهر في واجهة Drive.
                التوصيل اختياري تماماً وبصلاحية واحدة بس: <code>drive.appdata</code>.
            </p>

            <ul className="sync-catalog">
                {DRIVE_CATALOG.map((item) => (
                    <li key={item.section}>
                        <span>{item.label}</span>
                        <em>{item.typical}</em>
                    </li>
                ))}
            </ul>
            <p className="sync-note"><ShieldCheck size={13} /> {DRIVE_QUOTA}</p>

            {status.connected ? (
                <>
                    <div className="sync-drive-meta">
                        <span>{status.email || 'حساب Google'}</span>
                        <span>آخر مزامنة Drive: {fmtTime(status.lastSyncAt)}</span>
                        <span>ملف المزامنة: {fmtBytes(status.fileSize)}</span>
                        <span>آخر نسخة احتياطية: {fmtTime(status.lastBackupAt)}</span>
                        {status.pending ? <span className="sync-pending">تغييرات في الانتظار</span> : null}
                        {status.fallbackAt ? <span>آخر حفظ احتياطي للخفيف: {fmtTime(status.fallbackAt)}</span> : null}
                    </div>
                    {quota ? (
                        <div className="sync-quota">
                            <div className="sync-quota-bar"><div style={{ width: `${quotaPct}%` }} /></div>
                            <span>مساحة Google بتاعتك: {fmtBytes(quota.usage)} من {fmtBytes(quota.limit)} مستخدمة (Gmail + Drive + صور)</span>
                        </div>
                    ) : null}
                    {status.lastError ? <p className="sync-error">{status.lastError}</p> : null}

                    <div className="sync-toggle-row strong">
                        <div><b>مزامنة Drive التلقائية</b><span>عند التغيير ولما النت يرجع</span></div>
                        <Toggle label="مزامنة Drive التلقائية" on={status.prefs.auto}
                            onChange={(v) => { setDrivePrefs({ auto: v }); setStatus(getDriveStatus()); }} />
                    </div>
                    {[...DRIVE_SECTIONS, 'backup'].map((s) => (
                        <div className="sync-toggle-row" key={s}>
                            <div><b>{DRIVE_SECTION_LABELS[s]}</b></div>
                            <Toggle label={DRIVE_SECTION_LABELS[s]} on={status.prefs.enabled[s]}
                                onChange={(v) => {
                                    setDrivePrefs({ enabled: { ...status.prefs.enabled, [s]: v } });
                                    setStatus(getDriveStatus());
                                }} />
                        </div>
                    ))}

                    <div className="sync-actions-row">
                        <button className="btn btn-gold" disabled={Boolean(busy)}
                            onClick={() => act('sync', () => syncDriveNow('manual'), 'اتزامنت بيانات Drive ✓')}>
                            {busy === 'sync' ? <Loader2 size={16} className="spinner" /> : <RefreshCw size={16} />}
                            زامن Drive دلوقتي
                        </button>
                        <button className="btn btn-ghost" disabled={Boolean(busy) || !status.prefs.enabled.backup}
                            onClick={() => act('up', uploadDriveBackup, 'اترفعت النسخة الاحتياطية لـ Drive ✓')}>
                            {busy === 'up' ? <Loader2 size={16} className="spinner" /> : <Upload size={16} />}
                            ارفع نسخة احتياطية
                        </button>
                        <button className="btn btn-ghost" disabled={Boolean(busy)}
                            onClick={() => act('down', restoreDriveBackup, 'استرجعت النسخة من Drive — أعد فتح الصفحات')}>
                            {busy === 'down' ? <Loader2 size={16} className="spinner" /> : <Download size={16} />}
                            استرجع من Drive
                        </button>
                        <button className="btn btn-ghost" disabled={Boolean(busy)}
                            onClick={() => act('off', () => disconnectDrive(), 'اتقطع اتصال Drive — بياناتك على الجهاز وDrive زي ما هي')}>
                            <Unplug size={16} /> قطع الاتصال
                        </button>
                        {!confirmDelete ? (
                            <button className="btn btn-ghost sync-danger-ghost" disabled={Boolean(busy)}
                                onClick={() => setConfirmDelete(true)}>
                                <Trash2 size={16} /> حذف بيانات رُكن من Drive
                            </button>
                        ) : (
                            <span className="sync-confirm">
                                هيتمسح ملف المزامنة والنسخة من Drive ويتقطع الاتصال.
                                <button className="btn btn-danger btn-sm" disabled={Boolean(busy)}
                                    onClick={() => act('del', async () => { await disconnectDrive({ deleteData: true }); setConfirmDelete(false); }, 'اتمسحت بيانات رُكن من Drive')}>
                                    أيوه، احذف
                                </button>
                                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>إلغاء</button>
                            </span>
                        )}
                    </div>
                </>
            ) : (
                <div className="sync-actions-row">
                    <button className="sync-login-btn" disabled={Boolean(busy)}
                        onClick={() => act('connect', async () => {
                            const out = await connectDrive();
                            if (out?.redirecting) return;
                            await syncDriveNow('connect');
                        }, 'اتوصّل Drive واتزامنت بياناتك ✓')}>
                        {busy === 'connect' ? <Loader2 size={18} className="spinner" /> : <span className="sync-g">G</span>}
                        توصيل Google Drive (اختياري)
                    </button>
                    <p className="sync-hint">
                        {status.configured
                            ? 'هيتفتح متصفحك لموافقة Google على صلاحية المجلد المخفي بس. تقدر تقطع الاتصال أو تمسح البيانات أي وقت.'
                            : 'زرار التوصيل هيشتغل بعد إعداد OAuth Client مرة واحدة تحت ↓'}
                    </p>
                </div>
            )}

            <button className="sync-setup-head sync-drive-setup-head" onClick={() => setShowSetup((v) => !v)} aria-expanded={showSetup}>
                <span><KeyRound size={16} /> إعداد Drive (مرة واحدة لصاحب المشروع)</span>
                <span className={`badge ${status.configured ? 'ok' : 'off'}`}>
                    {status.configured ? (status.configSource === 'build' ? 'مهيّأ في النسخة دي ✓' : 'مهيّأ على الجهاز ده ✓') : 'لسه مش مهيّأ'}
                </span>
                <span className="sync-chevron">{showSetup ? '▴' : '▾'}</span>
            </button>
            {showSetup ? (
                <div className="sync-setup-body" style={{ padding: '0 0 4px' }}>
                    <ol className="sync-steps">
                        <li>في Google Cloud Console فعّل <b>Google Drive API</b> واعمل OAuth Client نوع <b>Desktop app</b>.</li>
                        <li>انسخ <b>Client ID</b> بس (مفيش Client Secret بيستخدم أو بيتخزن — PKCE) والصقه تحت، أو حطه وقت البناء <code>VITE_GOOGLE_DRIVE_CLIENT_ID</code> عشان كل المستخدمين يلاقوه جاهز.</li>
                        <li>صلاحية واحدة مطلوبة: <code>drive.appdata</code> — مش صلاحية Drive الكاملة.</li>
                    </ol>
                    {status.configSource !== 'build' ? (
                        <>
                            <div className="sync-config-grid" style={{ gridTemplateColumns: '1fr auto' }}>
                                <input className="input" dir="ltr" placeholder="xxxx.apps.googleusercontent.com"
                                    value={clientId} onChange={(e) => setClientId(e.target.value)} aria-label="Google OAuth Client ID" />
                                <button className="btn btn-gold" disabled={!clientId} onClick={() => {
                                    const r = saveDriveConfig(clientId);
                                    if (!r.ok) { toast(r.error, 'err'); return; }
                                    setClientId(''); setStatus(getDriveStatus());
                                    toast('اتحفظ إعداد Drive — وصّل حسابك دلوقتي');
                                }}>حفظ الإعداد</button>
                            </div>
                            {config ? (
                                <p className="sync-note">
                                    الإعداد الحالي: <code dir="ltr">{config.clientId}</code>
                                    {' · '}
                                    <button className="sync-link-btn" onClick={() => { clearDriveConfig(); setStatus(getDriveStatus()); toast('اتشال إعداد Drive من الجهاز ده'); }}>
                                        إزالة من الجهاز ده
                                    </button>
                                </p>
                            ) : null}
                        </>
                    ) : (
                        <p className="sync-note">النسخة دي مبنية بـ Client ID جاهز — المستخدم بيوصّل حسابه بس.</p>
                    )}
                </div>
            ) : null}
        </section>
    );
}
