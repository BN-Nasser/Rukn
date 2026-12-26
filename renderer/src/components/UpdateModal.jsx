import React, { useEffect, useMemo, useState } from 'react';
import { Download, Rocket, X, CheckCircle2, AlertTriangle, RefreshCw, Copy } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { formatBytes, notesSummary, nextUpdateState } from '../lib/update-core';

/* Premium in-app update dialog (desktop + Android share this renderer).
 * Flow: available -> downloading (progress %, cancel) -> downloaded ->
 * install/restart. Snap installs show honest `snap refresh` guidance;
 * a release without a package for this platform says so plainly and
 * links to the release page instead of faking a download. */
export default function UpdateModal({ info, onClose, onDismiss, onRemind }) {
    const [state, setState] = useState('available');
    const [progress, setProgress] = useState(null);
    const [error, setError] = useState('');
    const [kind, setKind] = useState('');

    const assets = useMemo(() => {
        if (!info) return [];
        return [info.asset, ...(info.alternatives || [])].filter(Boolean);
    }, [info]);
    const asset = assets.find((a) => a.kind === kind) || assets[0] || null;
    const notes = useMemo(() => notesSummary(info && info.notes), [info]);

    useEffect(() => {
        if (!info) return undefined;
        setState('available');
        setProgress(null);
        setError('');
        setKind(info.asset ? info.asset.kind : '');
        const offProgress = bridge.updates.onProgress((p) => {
            setProgress(p);
            setState((s) => nextUpdateState(s, 'downloading'));
        });
        const offDone = bridge.updates.onDownloaded(() => {
            setState((s) => nextUpdateState(s, 'downloaded'));
        });
        const onKey = (e) => { if (e.key === 'Escape' && state !== 'downloading') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => { offProgress(); offDone(); document.removeEventListener('keydown', onKey); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [info]);

    if (!info) return null;

    const startDownload = async () => {
        setError('');
        setProgress({ done: 0, total: asset ? asset.size : 0, percent: 0 });
        setState((s) => nextUpdateState(s, 'downloading'));
        try {
            const res = await bridge.updates.download(asset ? asset.kind : '');
            if (res && res.ok) {
                setState((s) => nextUpdateState(s, 'downloaded'));
            } else if (res && res.canceled) {
                setState('available');
                setProgress(null);
            } else if (res && res.needsPermission) {
                setState('available');
                setError('اسمح لرُكن بتثبيت التطبيقات من الإعدادات التي فُتحت لك، ثم اضغط «تحديث الآن» مرة أخرى.');
            } else {
                setState((s) => nextUpdateState(s, 'error'));
                setError('تعذر إكمال التنزيل — تحقق من الاتصال وحاول مرة أخرى.');
            }
        } catch (_) {
            setState((s) => nextUpdateState(s, 'error'));
            setError('تعذر إكمال التنزيل — تحقق من الاتصال وحاول مرة أخرى.');
        }
    };

    const cancel = async () => {
        await bridge.updates.cancel().catch(() => {});
        setState('available');
        setProgress(null);
    };

    const install = async () => {
        setError('');
        setState((s) => nextUpdateState(s, 'installing'));
        try {
            const res = await bridge.updates.install();
            if (res && res.ok) {
                if (!res.quitting) onClose();
            } else if (res && res.needsPermission) {
                setState('downloaded');
                setError('اسمح لرُكن بتثبيت التطبيقات من الإعدادات التي فُتحت لك، ثم اضغط «تثبيت الآن».');
            } else {
                setState('downloaded');
                setError('تعذر بدء التثبيت — جرّب مرة أخرى أو نزّل الحزمة من صفحة الإصدار.');
            }
        } catch (_) {
            setState('downloaded');
            setError('تعذر بدء التثبيت — جرّب مرة أخرى أو نزّل الحزمة من صفحة الإصدار.');
        }
    };

    const percent = progress ? Math.min(100, Math.max(0, progress.percent || 0)) : 0;
    const busy = state === 'downloading' || state === 'installing';

    return (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <div className="modal update-modal" role="dialog" aria-modal="true" aria-labelledby="update-title" aria-describedby="update-desc">
                <button type="button" className="update-close" aria-label="إغلاق" disabled={busy} onClick={onClose}>
                    <X size={16} />
                </button>
                <div className="modal-head">
                    <span className="update-badge"><Rocket size={20} /></span>
                    <div>
                        <h2 id="update-title">يتوفر إصدار جديد من رُكن</h2>
                        <div className="update-versions">
                            نسختك <span dir="ltr">v{info.currentVersion}</span>
                            <span className="update-arrow" aria-hidden="true">←</span>
                            الجديد <strong dir="ltr">v{info.latestVersion}</strong>
                            {asset && asset.size ? <span className="update-size" dir="ltr">{formatBytes(asset.size)}</span> : null}
                        </div>
                    </div>
                </div>

                {notes.length ? (
                    <div className="modal-notes update-notes" id="update-desc">
                        {notes.map((line, i) => <div key={i}>{line}</div>)}
                    </div>
                ) : (
                    <p id="update-desc" className="modal-desc">تحديث جديد جاهز — نزّله وثبّته من داخل التطبيق مباشرة، وبياناتك وإعداداتك تبقى كما هي.</p>
                )}

                {info.snap ? (
                    <div className="update-snap">
                        <p>نسختك مثبّتة من Snap Store، وSnap يحدّث التطبيق تلقائياً. للتحديث فوراً نفّذ هذا الأمر:</p>
                        <div className="update-command">
                            <code dir="ltr">snap refresh rukn</code>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => bridge.copyText && bridge.copyText('snap refresh rukn')}>
                                <Copy size={13} /> نسخ
                            </button>
                        </div>
                    </div>
                ) : !asset ? (
                    <p className="modal-desc">حزمة التثبيت الخاصة بجهازك لم تُرفق بهذا الإصدار بعد. يمكنك فتح صفحة الإصدار لمتابعتها.</p>
                ) : null}

                {assets.length > 1 && state === 'available' ? (
                    <label className="update-kind">
                        <span>نوع الحزمة</span>
                        <select value={asset.kind} onChange={(e) => setKind(e.target.value)}>
                            {assets.map((a) => (
                                <option key={a.kind} value={a.kind}>{a.name} · {formatBytes(a.size)}</option>
                            ))}
                        </select>
                    </label>
                ) : asset && state === 'available' ? (
                    <div className="update-file" dir="ltr">{asset.name}</div>
                ) : null}

                {state === 'downloading' ? (
                    <div className="update-progress" role="progressbar" aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100">
                        <div className="update-progress-track"><div className="update-progress-bar" style={{ width: `${percent}%` }} /></div>
                        <div className="update-progress-meta">
                            <span>جاري تنزيل التحديث… <strong dir="ltr">{percent}%</strong></span>
                            <span dir="ltr">{formatBytes(progress.done)}{progress.total ? ` / ${formatBytes(progress.total)}` : ''}</span>
                        </div>
                    </div>
                ) : null}

                {state === 'downloaded' ? (
                    <div className="update-done"><CheckCircle2 size={16} /> اكتمل التنزيل وتم التحقق من الحزمة — جاهز للتثبيت.</div>
                ) : null}
                {error ? <div className="update-error"><AlertTriangle size={15} /> {error}</div> : null}

                <div className="modal-actions update-actions">
                    {state === 'downloading' ? (
                        <button type="button" className="btn btn-ghost" onClick={cancel}>إلغاء التنزيل</button>
                    ) : (
                        <>
                            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onRemind || onClose}>لاحقاً</button>
                            {info.snap || !asset ? (
                                <button type="button" className="btn btn-primary" onClick={() => { bridge.openExternal(info.url || 'https://github.com/BN-Nasser/Rukn/releases/latest'); onClose(); }}>
                                    <Download size={15} /> صفحة الإصدار
                                </button>
                            ) : state === 'downloaded' || state === 'installing' ? (
                                <button type="button" className="btn btn-primary" disabled={busy} onClick={install} autoFocus>
                                    <Rocket size={15} /> {state === 'installing' ? 'جاري بدء التثبيت…' : 'تثبيت الآن'}
                                </button>
                            ) : (
                                <button type="button" className="btn btn-primary" onClick={startDownload} autoFocus>
                                    {state === 'error' ? <RefreshCw size={15} /> : <Download size={15} />}
                                    {state === 'error' ? 'حاول مرة أخرى' : 'تحديث الآن'}
                                </button>
                            )}
                        </>
                    )}
                </div>
                {!busy ? (
                    <button type="button" className="modal-link" onClick={onDismiss}>
                        تخطّي هذا الإصدار — لا تُظهره مرة أخرى
                    </button>
                ) : null}
            </div>
        </div>
    );
}
