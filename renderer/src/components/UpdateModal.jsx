import React, { useEffect, useState } from 'react';
import { Download, Rocket, Terminal, Clock, AlertTriangle, CheckCircle2, Copy } from 'lucide-react';
import * as bridge from '../lib/bridge';

/* Global "new release available" dialog — Rukn 1.1.13.
 * Premium gold notice with three choices:
 *  - "حدّث الآن": FIRST shows a confirm screen (worker 6) with the
 *    exact steps + commands that will run, then — after the user
 *    confirms — opens a VISIBLE terminal in front of the user and runs
 *    the update interactively (Linux: sudo apt / snap refresh /
 *    flatpak update — the user types their password in that terminal;
 *    Windows: a visible PowerShell window; macOS: the download page).
 *    sudo is never run silently in the background. No terminal on the
 *    machine? The confirm screen offers the direct in-app download
 *    instead (with progress), never a silent failure.
 *  - "نزّلها": opens the release download page.
 *  - "لاحقًا": snoozes this version for 24 hours (at most once a day).
 * The small "لا تظهر مجدداً" link dismisses the version permanently.
 * Every failure is shown in the modal with the exact command, never
 * swallowed silently. */
export default function UpdateModal({ info, onClose, onDismiss, onLater }) {
    const [phase, setPhase] = useState('idle'); // idle | confirm | updating | running | updated | failed | downloading | downloaded
    const [result, setResult] = useState(null);
    const [downloadError, setDownloadError] = useState('');
    const [copied, setCopied] = useState(false);
    const [plan, setPlan] = useState(null);
    const [planBusy, setPlanBusy] = useState(false);
    const [progress, setProgress] = useState({ received: 0, total: 0, percent: 0 });
    const [downloadedPath, setDownloadedPath] = useState('');

    useEffect(() => {
        if (!info) return;
        setPhase('idle');
        setResult(null);
        setDownloadError('');
        setCopied(false);
        setPlan(null);
        setPlanBusy(false);
        setProgress({ received: 0, total: 0, percent: 0 });
        setDownloadedPath('');
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [info, onClose]);

    if (!info) return null;

    // Rukn 1.1.16: the user-facing releases page is the official website
    // (its download section links the latest release) — the app never
    // opens the repository website for the user any more.
    const releaseUrl = info.url || bridge.WEBSITE_URL;
    const dl = info.download || null;
    const store = info.viaStore ? info.storeGuidance : null;

    /* Step 1 — ask main what will happen, then show the confirm screen.
     * The terminal never opens suddenly: the user sees the steps +
     * exact commands first. Falls back to the old direct run when the
     * plan channel is unavailable (old main process). */
    const askToUpdate = async () => {
        setPlanBusy(true);
        setDownloadError('');
        try {
            const p = await bridge.updates.visiblePlan({
                installMethod: info.installMethod || 'unknown',
                download: dl ? { name: dl.name, url: dl.url, kind: dl.kind } : null,
            });
            setPlan(p || null);
            setPhase('confirm');
        } catch (_) {
            updateNow();
        } finally {
            setPlanBusy(false);
        }
    };

    /* Step 2 — user confirmed: open the terminal in front of them. */
    const confirmAndOpenTerminal = async () => {
        setPlanBusy(true);
        try {
            const res = await bridge.updates.runVisible({
                installMethod: info.installMethod || 'unknown',
                download: dl ? { name: dl.name, url: dl.url, kind: dl.kind } : null,
            });
            setResult(res || null);
            if (res && res.ok) {
                setPhase('running');
            } else if (res && res.error === 'no-terminal') {
                setPhase('confirm');
            } else {
                setPhase('failed');
            }
        } catch (_) {
            setResult(null);
            setPhase('failed');
        } finally {
            setPlanBusy(false);
        }
    };

    const updateNow = async () => {
        setPhase('updating');
        setDownloadError('');
        try {
            const res = await bridge.updates.updateNow({
                url: releaseUrl,
                installMethod: info.installMethod || 'unknown',
                download: dl ? { name: dl.name, url: dl.url, kind: dl.kind } : null,
            });
            setResult(res || null);
            setPhase(res && res.ok ? 'updated' : 'failed');
        } catch (_) {
            setResult(null);
            setPhase('failed');
        }
    };

    /* Direct-download fallback (no terminal on this machine): download
     * the picked asset inside the app, with progress, then install it. */
    const downloadDirect = async () => {
        if (!dl || !dl.url) return;
        setPhase('downloading');
        setDownloadError('');
        setProgress({ received: 0, total: dl.size || 0, percent: 0 });
        const off = bridge.updates.onDownloadProgress ? bridge.updates.onDownloadProgress((p) => setProgress(p || {})) : null;
        try {
            const res = await bridge.updates.download({ url: dl.url, filename: dl.name });
            setDownloadedPath(res && res.path ? res.path : '');
            setPhase('downloaded');
        } catch (_) {
            setDownloadError('تعذّر تحميل الملف — تحقق من الاتصال وحاول مجدداً.');
            setPhase('confirm');
        } finally {
            if (off) off();
        }
    };

    const installDownloaded = async () => {
        if (!downloadedPath) return;
        try {
            await bridge.updates.openDownloaded(downloadedPath);
            onClose();
        } catch (_) {
            setDownloadError('اسمح لتطبيق ركن بتثبيت التحديثات من الإعدادات التي فُتحت، ثم ارجع واضغط «تثبيت الآن» مرة أخرى.');
        }
    };

    const download = async () => {
        setDownloadError('');
        try {
            const ok = await bridge.openExternal(releaseUrl);
            if (ok === false) setDownloadError('تعذّر فتح صفحة التحميل في المتصفح.');
            else onClose();
        } catch (_) {
            setDownloadError('تعذّر فتح صفحة التحميل في المتصفح.');
        }
    };

    const copyCommand = async (cmdArg) => {
        const cmd = cmdArg || (result && result.command) || 'sudo apt update && sudo apt install rukn';
        try {
            await navigator.clipboard.writeText(cmd);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (_) { /* clipboard unavailable — the command stays visible */ }
    };

    const later = () => { if (onLater) onLater(); else onClose(); };

    return (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="update-title" aria-describedby="update-desc" style={{ borderColor: 'var(--gold)', boxShadow: '0 18px 50px rgba(0,0,0,.45), 0 0 0 1px var(--gold-soft)' }}>
                <div className="modal-head">
                    <span style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 14, background: 'var(--gold-soft)', color: 'var(--gold)', border: '1px solid var(--gold-soft)' }}>
                        <Rocket size={22} />
                    </span>
                    <div>
                        <h2 id="update-title">يتوفر إصدار جديد</h2>
                        <div className="text-muted" style={{ fontSize: 11.5, fontWeight: 700 }}>
                            نسختك الحالية <span dir="ltr">v{info.currentVersion}</span> ← الإصدار الأحدث <span dir="ltr">v{info.latestVersion}</span>
                        </div>
                    </div>
                </div>
                <p id="update-desc" className="modal-desc" style={{ marginTop: 12 }}>
                    {phase === 'confirm'
                        ? 'سيتم التحديث في نافذة تيرمينال ظاهرة أمامك — راجع ما سيحدث ثم أكّد.'
                        : phase === 'running'
                            ? 'التحديث يعمل الآن في نافذة التيرمينال أمامك — تابعه خطوة بخطوة هناك.'
                            : store
                                ? `${store.note} حدّثها من المتجر الذي ثبّت منه التطبيق.`
                                : 'يمكنك تحديث رُكن الآن من طرفية ظاهرة أمامك، أو تحميل النسخة الجديدة من صفحة الإصدارات.'}
                </p>
                {info.notes ? (
                    <div className="modal-notes">
                        {info.notes.split('\n').filter(Boolean).slice(0, 3).map((line, i) => (
                            <div key={i}>{line}</div>
                        ))}
                    </div>
                ) : null}

                {phase === 'updated' && result ? (
                    <div className="modal-notes" style={{ background: 'var(--gold-soft)', borderColor: 'var(--gold-soft)', color: 'var(--text)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                            <CheckCircle2 size={16} color="var(--gold)" />
                            {result.via === 'download-page'
                                ? 'فُتحت صفحة التحميل — نزّل المثبّت الجديد وثبّته.'
                                : 'فُتحت الطرفية أمامك — اكتب كلمة المرور عند طلبها وتابع التحديث، ثم أغلق الطرفية.'}
                        </div>
                        {result.command ? (
                            <div dir="ltr" style={{ textAlign: 'left', fontSize: 11, marginTop: 8, wordBreak: 'break-all' }}>{result.command}</div>
                        ) : null}
                    </div>
                ) : null}

                {phase === 'failed' ? (
                    <div className="modal-notes" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                            <AlertTriangle size={16} color="var(--danger)" />
                            تعذّر فتح الطرفية تلقائياً{result && result.error ? ` (${result.error})` : ''} — جرّب «نزّلها» أو نفّذ الأمر بنفسك:
                        </div>
                        <div dir="ltr" style={{ textAlign: 'left', fontSize: 11, marginTop: 8, wordBreak: 'break-all' }}>
                            {(result && result.command) || 'sudo apt update && sudo apt install rukn'}
                        </div>
                        <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={copyCommand}>
                            <Copy size={13} /> {copied ? 'تم النسخ' : 'نسخ الأمر'}
                        </button>
                    </div>
                ) : null}

                {downloadError ? (
                    <div className="modal-notes" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                            <AlertTriangle size={16} color="var(--danger)" /> {downloadError}
                        </span>
                        <span dir="ltr" style={{ fontSize: 11, wordBreak: 'break-all' }}>{releaseUrl}</span>
                    </div>
                ) : null}

                {phase === 'confirm' && plan ? (
                    <div className="modal-notes" style={{ background: 'var(--gold-soft)', borderColor: 'var(--gold-soft)', color: 'var(--text)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, marginBottom: 8 }}>
                            <Terminal size={15} color="var(--gold)" /> ماذا سيحدث؟
                            {plan.terminal ? <span style={{ fontWeight: 600 }} className="text-muted">— التيرمينال: <span dir="ltr">{plan.terminal}</span></span> : null}
                        </div>
                        <ol style={{ margin: '0 0 8px', paddingInlineStart: 18, display: 'grid', gap: 4 }}>
                            {(plan.steps || []).map((s, i) => (
                                <li key={i}>{s}</li>
                            ))}
                        </ol>
                        {(plan.commands || []).map((c, i) => (
                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                                <code dir="ltr" style={{ flex: 1, fontSize: 11.5, overflowX: 'auto', whiteSpace: 'nowrap' }}>{c}</code>
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyCommand(c)}>
                                    <Copy size={13} /> {copied ? 'تم النسخ' : 'نسخ'}
                                </button>
                            </div>
                        ))}
                        {!plan.terminal ? (
                            <div style={{ marginTop: 8, fontWeight: 700 }}>
                                لم نعثر على تطبيق تيرمينال على جهازك — يمكنك التحميل المباشر من هنا بدلاً من ذلك.
                            </div>
                        ) : (
                            <div style={{ marginTop: 8 }} className="text-muted">
                                ستبقى نافذة التيرمينال مفتوحة بعد انتهاء التحديث حتى ترى النتيجة.
                            </div>
                        )}
                    </div>
                ) : null}

                {phase === 'running' ? (
                    <div className="modal-notes" style={{ background: 'var(--gold-soft)', borderColor: 'var(--gold-soft)', color: 'var(--text)', display: 'flex', gap: 8, alignItems: 'center' }}>
                        <Terminal size={16} color="var(--gold)" />
                        <span>أكمل الخطوات في نافذة التيرمينال — قد يطلب منك كلمة المرور. بعد الانتهاء، أغلق التيرمينال وستعمل النسخة الجديدة عند إعادة تشغيل رُكن.</span>
                    </div>
                ) : null}

                {phase === 'downloading' ? (
                    <div style={{ marginBottom: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                            <span>جارٍ تحميل {dl ? dl.name : ''}</span>
                            <span dir="ltr">{progress.percent || 0}%</span>
                        </div>
                        <div style={{ height: 8, borderRadius: 99, background: 'var(--gold-soft)', overflow: 'hidden' }} role="progressbar" aria-valuenow={progress.percent || 0} aria-valuemin={0} aria-valuemax={100}>
                            <div style={{ height: '100%', width: `${progress.percent || 0}%`, background: 'var(--gold)', borderRadius: 99, transition: 'width .2s' }} />
                        </div>
                        <div className="text-muted" style={{ fontSize: 11, fontWeight: 600, marginTop: 6 }}>
                            لا تغلق التطبيق أثناء التحميل…
                        </div>
                    </div>
                ) : null}

                {phase === 'downloaded' ? (
                    <div className="modal-notes" style={{ background: 'var(--gold-soft)', borderColor: 'var(--gold-soft)', color: 'var(--text)', display: 'flex', gap: 8, alignItems: 'center' }}>
                        <CheckCircle2 size={16} color="var(--gold)" />
                        <span>اكتمل التحميل. اضغط «تثبيت الآن» ليفتح مثبّت أندرويد ويحدّث ركن مع بقاء بياناتك.</span>
                    </div>
                ) : null}

                {phase === 'updated' || phase === 'running' ? (
                    <div className="modal-actions">
                        <button className="btn btn-primary" onClick={onClose} autoFocus>{phase === 'running' ? 'فهمت — أتابع في التيرمينال' : 'تم، أغلق النافذة'}</button>
                    </div>
                ) : (
                    <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
                        {phase === 'confirm' ? (
                            <>
                                <button className="btn btn-ghost" onClick={() => setPhase('idle')} disabled={planBusy}>إلغاء</button>
                                {plan && plan.terminal ? (
                                    <button className="btn btn-primary" onClick={confirmAndOpenTerminal} disabled={planBusy} autoFocus>
                                        <Terminal size={15} /> {planBusy ? 'جارٍ الفتح…' : 'تأكيد — افتح التيرمينال'}
                                    </button>
                                ) : dl ? (
                                    <button className="btn btn-primary" onClick={downloadDirect} disabled={planBusy} autoFocus>
                                        <Download size={15} /> تحميل مباشر داخل التطبيق
                                    </button>
                                ) : (
                                    <button className="btn btn-primary" onClick={download} autoFocus>
                                        <Download size={15} /> عرض صفحة الإصدارات
                                    </button>
                                )}
                            </>
                        ) : phase === 'downloading' ? (
                            <button className="btn btn-ghost" onClick={onClose} disabled>جارٍ التحميل…</button>
                        ) : phase === 'downloaded' ? (
                            <>
                                <button className="btn btn-ghost" onClick={onClose}>لاحقًا</button>
                                <button className="btn btn-primary" onClick={installDownloaded} autoFocus>
                                    <Download size={15} /> تثبيت الآن
                                </button>
                            </>
                        ) : (
                            <>
                                <button className="btn btn-ghost" onClick={later} disabled={phase === 'updating'}>
                                    <Clock size={15} /> لاحقًا
                                </button>
                                <button className="btn btn-ghost" onClick={download} disabled={phase === 'updating'}>
                                    <Download size={15} /> نزّلها
                                </button>
                                <button className="btn btn-primary" onClick={askToUpdate} disabled={phase === 'updating' || planBusy} autoFocus>
                                    <Terminal size={15} /> {phase === 'updating' || planBusy ? 'جارٍ فتح الطرفية…' : 'حدّث الآن'}
                                </button>
                            </>
                        )}
                    </div>
                )}
                {phase !== 'updated' && phase !== 'running' ? (
                    <button className="modal-link" onClick={onDismiss}>
                        لا تظهر لي هذه النافذة مجدداً
                    </button>
                ) : null}
            </div>
        </div>
    );
}

