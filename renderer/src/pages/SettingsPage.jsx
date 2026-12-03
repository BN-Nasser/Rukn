import { OCCASION_ALERT_ITEMS, normalizeOccasionList } from '../lib/hijri-occasions.js';
import React, { useEffect, useRef, useState } from 'react';
import { Sunset, BellRing, Settings2, Moon, Sun, Volume2, BookOpen, BookOpenText, Languages, ListOrdered, Clock, Info, Download, Wifi, WifiOff, Music, Upload, Play, Trash2, Eraser, AlertTriangle, Loader2, Cloud, Link2, RefreshCw, Maximize, MapPin, Hand, Monitor, Sparkles, Check, ShieldCheck, ArrowRight, Palette, User, Keyboard, FolderOpen, Save, RotateCcw } from 'lucide-react';
import { useRoute, goBack, navigate } from '../lib/router';
import { useSettings, useToasts, useNetwork } from '../lib/hooks';
import * as bridge from '../lib/bridge';
import { requestFullscreenOnNextReader } from '../lib/fullscreen';
import { normalizeCountInputs } from '../lib/adhkar-counter';
import { normalizePopupSettings, POPUP_INTERVALS } from '../lib/popup';
import { normalizeAdhanBells, ADHAN_MODES } from '../lib/prayer-time';
import { APP_THEME_MODES, normalizeAppThemeMode, APP_COLOR_THEMES } from '../lib/app-themes';
import { BG_STYLES, normalizeBgStyle, bgStyleLabel } from '../lib/app-bg-styles';
import { normalizeOnOff, DEFAULT_ACCENT_FOLLOWS_PRAYER, DEFAULT_BG_TIME_OF_DAY } from '../lib/dynamic-looks';
import { ANIMATIONS, normalizeAnimation } from '../lib/app-animations';
import { TAFSEER_MODES, normalizeTafseerMode } from '../lib/tafseer-modes';
import { GENERIC_VIEW_MODES, SECTION_VIEW_LABELS, getViewMode } from '../lib/view-modes';
/* Rukn 1.1.18: user-customizable keyboard shortcuts. */
import {
    SHORTCUT_GROUPS, SHORTCUT_ACTIONS, normalizeShortcutOverrides,
    effectiveShortcuts, findConflicts, builtinConflict, formatBinding,
    actionLabel, eventToBinding, isReservedBinding, setShortcutCapturing,
} from '../lib/keyboard-shortcuts';
import { loadState } from '../lib/khatmah';
import { buildTrayStatus } from '../lib/tray-status';
import { CUSTOM_ADHKAR_CATEGORIES } from '../lib/custom-content';
import { locationStatus } from '../lib/location';
import SyncStatus from '../components/SyncStatus';
import { loadProfile, loadSyncStatus } from '../lib/account';
import { PRAYER_METHODS } from '../lib/prayer-methods';
import { getAccountEmail, isOwnerAccount } from '../lib/drive-books';
import driveBooksConfig from '../lib/drive-books.json';
import { copyText } from '../lib/clipboard';

function Toggle({ on, onChange, disabled }) {
    return (
        <div className={`toggle ${on ? 'on' : ''} ${disabled ? 'disabled' : ''}`} onClick={() => !disabled && onChange(!on)} role="switch" aria-checked={on} tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' && !disabled) onChange(!on); }} />
    );
}

function Row({ icon, name, desc, children }) {
    return (
        <div className="setting-row">
            <div className="s-info">
                <div className="s-name" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{icon ? <span style={{ color: 'var(--accent)', display: 'inline-flex' }}>{icon}</span> : null}{name}</div>
                {desc ? <div className="s-desc">{desc}</div> : null}
            </div>
            {children}
        </div>
    );
}

function Section({ title, children }) {
    return (
        <div className="card mb-16" style={{ padding: '10px 22px 16px' }}>
            <div className="divider" style={{ marginBottom: 6 }} />
            <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--accent)', marginBottom: 4 }}>{title}</div>
            {children}
        </div>
    );
}

/* Rukn 1.1.20: backup folder. Shown only when the platform bridge exposes
 * `backup` (phone build now; desktop uses the same API). The user picks a
 * folder once, the app saves there, and after a reinstall the same folder
 * restores everything. */
const BACKUP_SECTION_LABELS = {
    settings: 'الإعدادات', khatmah: 'الختمة', bookmarks: 'العلامات المرجعية', readerState: 'موضع القراءة',
    searchHistory: 'سجل البحث', quizScores: 'نتائج الاختبارات', coursesUser: 'الدورات المضافة',
    coursesProgress: 'تقدم الدورات', coursesAudioState: 'حالة صوت الدورات', customContent: 'المحتوى المضاف',
    hidden: 'العناصر المخفية', wirdReminder: 'تذكير الورد', athanCustom: 'أصوات الأذان المضافة',
    booksCustom: 'الكتب المضافة', booksDownloads: 'الكتب المنزّلة', audioLocal: 'الصوتيات المنزّلة',
    downloadsManifest: 'سجل التنزيلات',
};
const BACKUP_ERRORS = {
    'no-folder': 'اختر مجلد الحفظ أولاً',
    'no-access': 'لم يعد التطبيق قادراً على الوصول إلى المجلد، اختره من جديد',
    'not-found': 'لا توجد نسخة احتياطية من رُكن في هذا المجلد',
    invalid: 'هذا الملف ليس نسخة احتياطية سليمة من رُكن',
    newer: 'النسخة الاحتياطية من إصدار أحدث من التطبيق، حدّث التطبيق أولاً',
    unsupported: 'النسخ الاحتياطي غير متاح على هذا الجهاز',
};
function backupMessage(e) {
    const code = e && e.code;
    return (code && BACKUP_ERRORS[code]) || (e && e.message) || 'تعذّرت العملية';
}
const DRIVE_ERRORS = {
    'no-client': 'أدخل معرّف العميل وسرّه أولاً',
    'not-connected': 'اربط حساب Google Drive أولاً',
    auth: 'تعذّر الربط. تأكد من معرّف العميل وسرّه',
    drive: 'تعذّر الاتصال بـ Drive. تحقق من الإنترنت',
    'not-found': 'لا توجد نسخة احتياطية من رُكن في Drive',
};
/* Rukn 1.1.25: Google Drive backup (Android). Off by default; the user
 * brings their own OAuth client (no keys ship in the app). */
function DriveBackupSection({ toast, drive }) {
    const [st, setSt] = useState(null);
    const [clientId, setClientId] = useState('');
    const [clientSecret, setClientSecret] = useState('');
    const [busy, setBusy] = useState('');
    const [confirmRestore, setConfirmRestore] = useState(false);
    const refresh = async () => { try { setSt(await drive.getState()); } catch (_) { /* ignore */ } };
    useEffect(() => { refresh(); }, []);
    useEffect(() => {
        if (!st || !st.pending) return undefined;
        const t = setInterval(refresh, 4000);
        return () => clearInterval(t);
    }, [st && st.pending]);
    const msg = (e) => DRIVE_ERRORS[e && e.code] || (e && e.message) || 'تعذّرت العملية';
    const run = async (name, fn) => {
        if (busy) return;
        setBusy(name);
        try { await fn(); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(''); refresh(); }
    };
    const saveClient = () => run('client', async () => { setSt(await drive.saveClient(clientId, clientSecret)); toast('تم حفظ بيانات العميل'); });
    const connect = () => run('connect', async () => { setSt(await drive.connect()); });
    const backupNow = () => run('save', async () => { await drive.backupNow(); toast('تم رفع النسخة إلى Drive'); });
    const doRestore = async () => {
        setBusy('restore');
        try {
            await drive.restore();
            toast('تمت الاستعادة، جارٍ إعادة تشغيل الواجهة');
            setTimeout(() => window.location.reload(), 900);
        } catch (e) { toast(msg(e), 'err'); setBusy(''); setConfirmRestore(false); }
    };
    if (!st) return null;
    return (
        <Section title="نسخ Google Drive الاحتياطي">
            <div className="s-desc" style={{ marginBottom: 8 }}>
                اختياري ومتوقف افتراضياً. أنشئ في Google Cloud معرّف عميل من نوع «التلفاز والأجهزة المحدودة»
                وأدخل معرّفه وسرّه هنا. يرى التطبيق ملف النسخة الوحيد الذي ينشئه فقط، ولا يُرفع إلا الإعدادات والتقدم.
            </div>
            <Row icon={<Cloud size={16} />} name="معرّف العميل" desc={st.hasClient ? 'محفوظ' : 'لم يُدخل بعد'}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 180 }}>
                    <input className="input" dir="ltr" placeholder="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
                    <input className="input" dir="ltr" type="password" placeholder="Client secret" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} />
                    <button className="btn btn-ghost btn-sm" disabled={!!busy || !clientId.trim() || !clientSecret.trim()} onClick={saveClient}>حفظ</button>
                </span>
            </Row>
            <Row icon={<Link2 size={16} />} name="ربط الحساب"
                desc={st.connected ? 'الحساب مربوط' : st.pending ? `افتح الرابط وأدخل الرمز: ${st.userCode}` : (st.lastError === 'denied' ? 'تم رفض الربط' : st.lastError === 'expired' ? 'انتهت مهلة الرمز، أعد المحاولة' : 'غير مربوط')}>
                {st.connected ? (
                    <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => run('off', async () => { setSt(await drive.disconnect()); })}>فصل</button>
                ) : (
                    <span style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-gold btn-sm" disabled={!!busy || !st.hasClient} onClick={connect}>ربط</button>
                        {st.pending ? <button className="btn btn-ghost btn-sm" onClick={() => bridge.openExternal(st.verificationUrl)}>فتح الرابط</button> : null}
                    </span>
                )}
            </Row>
            <Row icon={<RefreshCw size={16} />} name="رفع تلقائي عند التغيير" desc="يرفع النسخة بعد دقيقة من آخر تغيير. متوقف افتراضياً.">
                <Toggle on={st.enabled} disabled={!st.connected || !!busy} onChange={(v) => run('auto', async () => { setSt(await drive.setEnabled(v)); })} />
            </Row>
            <Row icon={<Save size={16} />} name="ارفع الآن" desc={st.lastSavedAt ? 'تم الرفع مرة على الأقل' : 'يرفع الإعدادات والتقدم إلى Drive'}>
                <button className="btn btn-gold btn-sm" disabled={!!busy || !st.connected} onClick={backupNow}>
                    {busy === 'save' ? <Loader2 size={14} className="spinner" /> : <Save size={14} />} ارفع الآن
                </button>
            </Row>
            <Row icon={<RotateCcw size={16} />} name="استعادة من Drive" desc="تستبدل بياناتك الحالية بالنسخة المحفوظة في Drive">
                <button className="btn btn-ghost btn-sm" disabled={!!busy || !st.connected} onClick={() => setConfirmRestore(true)}>استعادة</button>
            </Row>
            <ConfirmModal
                open={confirmRestore}
                title="استعادة النسخة من Drive؟"
                message="ستُستبدل بياناتك الحالية بما في النسخة المحفوظة في Drive."
                details={[]}
                confirmLabel="استعد الآن"
                busy={busy === 'restore'}
                onConfirm={doRestore}
                onCancel={() => { if (busy !== 'restore') setConfirmRestore(false); }}
            />
        </Section>
    );
}

function BackupSection({ toast }) {
    const backup = typeof window !== 'undefined' && window.rukn ? window.rukn.backup : null;
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState('');
    const [pending, setPending] = useState(null);
    const refresh = async () => { try { setState(await backup.getState()); } catch (_) { /* ignore */ } };
    useEffect(() => { if (backup) refresh(); }, []);
    if (!backup) return null;
    const run = async (name, fn) => {
        if (busy) return;
        setBusy(name);
        try { await fn(); } catch (e) { if (!(e && e.code === 'cancelled')) toast(backupMessage(e), 'err'); }
        finally { setBusy(''); refresh(); }
    };
    const choose = () => run('pick', async () => { setState(await backup.pickFolder()); toast('تم اختيار المجلد'); });
    const saveNow = () => run('save', async () => {
        const r = await backup.backupNow();
        const n = r && r.files ? r.files.copied : 0;
        toast(n ? `تم الحفظ، ونُسخ ${n} ملف` : 'تم الحفظ');
    });
    const startRestore = () => run('inspect', async () => {
        let st = state;
        if (!st || !st.hasFolder || !st.accessOk) { st = await backup.pickFolder(); setState(st); }
        const info = await backup.inspect();
        setPending(info);
    });
    const doRestore = async () => {
        setBusy('restore');
        try {
            await backup.restore();
            toast('تمت الاستعادة، جارٍ إعادة تشغيل الواجهة');
            setTimeout(() => window.location.reload(), 900);
        } catch (e) {
            toast(backupMessage(e), 'err');
            setBusy('');
            setPending(null);
        }
    };
    const hasFolder = !!(state && state.hasFolder);
    const lost = hasFolder && !state.accessOk;
    return (
        <>
            <Section title="النسخ الاحتياطي">
                <div className="s-desc" style={{ marginBottom: 8 }}>
                    اختر مجلداً يحفظ فيه رُكن بياناتك. لو حذفت التطبيق وأعدت تثبيته، اختر المجلد نفسه واستعد كل شيء.
                    لا تُحفظ جلسة Google في المجلد، ستسجّل الدخول من جديد.
                </div>
                <Row icon={<FolderOpen size={16} />} name="مجلد الحفظ"
                    desc={hasFolder ? `${state.folderName || 'مجلد محدد'}${lost ? ' (يحتاج إعادة اختيار)' : ''}` : 'لم يتم اختيار مجلد بعد'}>
                    <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={choose}>
                        {busy === 'pick' ? <Loader2 size={14} className="spinner" /> : <FolderOpen size={14} />}
                        {hasFolder ? 'تغيير المجلد' : 'اختيار مجلد'}
                    </button>
                </Row>
                <Row icon={<Save size={16} />} name="احفظ الآن"
                    desc={state && state.lastSavedAt ? 'آخر حفظ ناجح مسجّل في المجلد' : 'يحفظ الإعدادات والتقدم والملفات المنزّلة'}>
                    <button className="btn btn-gold btn-sm" disabled={!!busy || !hasFolder || lost} onClick={saveNow}>
                        {busy === 'save' ? <Loader2 size={14} className="spinner" /> : <Save size={14} />}
                        {busy === 'save' ? 'جاري الحفظ…' : 'احفظ الآن'}
                    </button>
                </Row>
                <Row icon={<RefreshCw size={16} />} name="حفظ تلقائي عند التغيير"
                    desc="يحفظ الإعدادات والتقدم بعد كل تغيير (خفيف). الملفات الكبيرة تُحفظ بزر احفظ الآن.">
                    <Toggle on={!state || state.auto !== false} disabled={!hasFolder}
                        onChange={async (v) => { try { setState(await backup.setAuto(v)); } catch (_) { /* ignore */ } }} />
                </Row>
                {state && state.lastError ? (
                    <div className="s-desc" style={{ color: 'var(--danger, #e5484d)', marginBottom: 6 }}>
                        آخر حفظ تلقائي لم ينجح: {BACKUP_ERRORS[state.lastError] || 'تحقق من المجلد'}
                    </div>
                ) : null}
                <Row icon={<RotateCcw size={16} />} name="استعادة من المجلد"
                    desc="يستبدل بياناتك الحالية بما في النسخة المحفوظة في المجلد">
                    <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={startRestore}>
                        {busy === 'inspect' ? <Loader2 size={14} className="spinner" /> : <RotateCcw size={14} />}
                        استعادة
                    </button>
                </Row>
            </Section>
            {backup.drive ? <DriveBackupSection toast={toast} drive={backup.drive} /> : null}
            <ConfirmModal
                open={!!pending}
                title="استعادة النسخة الاحتياطية؟"
                message={pending && !pending.sameDevice
                    ? 'هذه النسخة من نسخة أخرى من رُكن (سطح المكتب). ستُستعاد الأقسام المشتركة فقط، والملفات المنزّلة لا تُنقل. بياناتك الحالية في هذه الأقسام ستُستبدل.'
                    : 'ستُستبدل بياناتك الحالية بما في النسخة المحفوظة، وستُنسخ الملفات المنزّلة من المجلد. لا يمكن التراجع من داخل التطبيق.'}
                details={pending ? [
                    `إصدار النسخة: ${pending.appVersion || 'غير معروف'}`,
                    `الأقسام: ${pending.sections.map((n) => BACKUP_SECTION_LABELS[n] || n).join('، ') || 'لا شيء'}`,
                ] : []}
                confirmLabel="استعد الآن"
                busy={busy === 'restore'}
                onConfirm={doRestore}
                onCancel={() => { if (busy !== 'restore') setPending(null); }}
            />
        </>
    );
}

function Slider({ value, min, max, step = 1, onChange, suffix }) {
    return (
        <div className="row" style={{ gap: 10 }}>
            <input type="range" className="range" min={min} max={max} step={step} value={value}
                onChange={(e) => onChange(Number(e.target.value))} />
            <span style={{ fontSize: 13, fontWeight: 800, minWidth: 44, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                {value}{suffix || ''}
            </span>
        </div>
    );
}

/* Font-family picker: a thin wrapper around a <select> wired to the settings store. */
const FONT_FAMILIES = [
    { value: 'Vazirmatn', label: 'وزيرة (Vazirmatn)' },
    { value: 'Cairo',     label: 'القاهرة (Cairo)' },
    { value: 'Tajawal',   label: 'تجوال (Tajawal)' },
    { value: 'Amiri',     label: 'أميري (Amiri)' },
    { value: 'Noto Naskh Arabic', label: 'نوتو نسك عربي' },
];
const CONTENT_FONTS = [
    { value: 'Quran Uthmani', label: 'المصحف (Quran Uthmani)' },
    { value: 'Amiri',         label: 'أميري (Amiri)' },
    { value: 'Noto Naskh Arabic', label: 'نوتو نسك عربي' },
];

/* Theme picker: sixteen premium themes (Rukn 1.1.18), single source of
 * truth in lib/app-themes.js — stored as settings.theme_name. */
const THEMES = APP_COLOR_THEMES;

function FontSelector({ options, value, onChange, label, desc }) {
    return (
        <Row icon={<BookOpen size={16} />} name={label} desc={desc}>
            <select
                className="select"
                style={{ minWidth: 180 }}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            >
                {options.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                ))}
            </select>
        </Row>
    );
}

/* Accessible confirmation dialog: Escape / backdrop close, autofocus on the
 * safe action, busy state while the destructive operation runs. */
function ConfirmModal({ open, title, message, details, confirmLabel, busy, onConfirm, onCancel }) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onCancel]);

    if (!open) return null;
    return (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-desc">
                <div className="modal-head">
                    <AlertTriangle size={20} color="var(--danger)" aria-hidden />
                    <h2 id="confirm-title">{title}</h2>
                </div>
                <p id="confirm-desc" className="modal-desc">{message}</p>
                {Array.isArray(details) && details.length ? (
                    <ul className="modal-list">
                        {details.map((d) => <li key={d}>{d}</li>)}
                    </ul>
                ) : null}
                <div className="modal-actions">
                    <button className="btn btn-ghost" onClick={onCancel} autoFocus disabled={busy}>إلغاء</button>
                    <button className="btn btn-danger" onClick={onConfirm} disabled={busy}>
                        {busy ? <Loader2 size={15} className="spinner" /> : <Eraser size={15} />}
                        {busy ? 'جاري التنظيف…' : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function SettingsPage() {
    const { settings, setSetting, reload } = useSettings();
    const { toast } = useToasts();
    const online = useNetwork();
    const [appVersion, setAppVersion] = useState('');
    const [sounds, setSounds] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [checking, setChecking] = useState(false);
    const [locSettingsBusy, setLocSettingsBusy] = useState(false);
    /* Rukn 1.1.17: tabbed Settings — one tab per area, each its own
     * page (no more long scroll). Deep-linkable: #/settings/<tab> or
     * #/settings?tab=<tab>; unknown tabs fall back to appearance. */
    const route = useRoute();
    const TABS = [
        { id: 'appearance', label: 'المظهر', icon: Palette },
        { id: 'reading', label: 'القراءة', icon: BookOpen },
        { id: 'prayer', label: 'الصلاة والأذان', icon: Sunset },
        { id: 'notifications', label: 'التنبيهات', icon: BellRing },
        { id: 'sound', label: 'الصوت والدورات', icon: Volume2 },
        { id: 'account', label: 'الحساب', icon: User },
        { id: 'general', label: 'عام', icon: Settings2 },
        { id: 'shortcuts', label: 'الاختصارات', icon: Keyboard },
    ];
    const tabIds = TABS.map((t) => t.id);
    const requestedTab = (route.segs && route.segs[1]) || (route.query && route.query.tab) || 'appearance';
    const activeTab = tabIds.includes(requestedTab) ? requestedTab : 'appearance';
    /* Switching tabs returns to the top of the panel. */
    useEffect(() => {
        const c = document.querySelector('.content');
        if (c) c.scrollTop = 0;
    }, [activeTab]);
    /* Esc steps back out of Settings (the global handler dispatches
     * `rukn:escape`) — unless the reset dialog is open, which owns Esc. */
    useEffect(() => {
        const onEscape = () => { if (!confirmOpen) goBack(); };
        window.addEventListener('rukn:escape', onEscape);
        return () => window.removeEventListener('rukn:escape', onEscape);
    }, [confirmOpen]);
    /* Rukn 1.1.13: health-check state (diagnostics + yt-dlp update). */
    const [diag, setDiag] = useState(null);
    const [diagRunning, setDiagRunning] = useState(false);
    const [updating, setUpdating] = useState(false);
    /* Rukn 1.1.6: counts of the user's own adhkar/duas (shown as a hint
     * next to the pop-up content toggles). */
    const [customCounts, setCustomCounts] = useState({ adhkar: 0, duas: 0 });
    /* Rukn 1.1.16: Google Drive for owner-uploaded books — this section
     * (and the upload icon on book cards) shows only for the owner
     * account (signed-in email === manifest owner, or any signed-in
     * user before the first upload — first upload wins). */
    const [driveStatus, setDriveStatus] = useState({ connected: false, email: '', hasClientId: false, manifestFileId: '' });
    const [driveManifest, setDriveManifest] = useState(null);
    const [driveChecked, setDriveChecked] = useState(false);
    const [driveClientId, setDriveClientId] = useState('');
    const [driveConnecting, setDriveConnecting] = useState(false);
    const loadDrive = async () => {
        try {
            const [st, man, s] = await Promise.all([
                bridge.drive.status().catch(() => ({ connected: false, email: '', hasClientId: false, manifestFileId: '' })),
                bridge.drive.manifest((driveBooksConfig && driveBooksConfig.manifestFileId) || '').catch(() => null),
                bridge.settings.get().catch(() => null),
            ]);
            setDriveStatus(st || { connected: false, email: '', hasClientId: false, manifestFileId: '' });
            setDriveManifest(man);
            setDriveClientId((s && s.drive_client_id) || '');
        } catch (_) {}
        setDriveChecked(true);
    };
    useEffect(() => { loadDrive(); }, []);
    const accountEmail = getAccountEmail(loadProfile());
    const isDriveOwner = driveChecked && Boolean(accountEmail) && (!driveManifest || isOwnerAccount(accountEmail, driveManifest.ownerEmail));
    const connectDrive = async () => {
        const id = driveClientId.trim();
        if (!id) { toast('أدخل معرّف عميل Google أولاً', 'err'); return; }
        setDriveConnecting(true);
        try {
            await setSetting('drive_client_id', id);
            toast('افتح المتصفح واختر حساب Drive — أكمل الربط هناك');
            const res = await bridge.drive.connect(id);
            if (res && res.ok) toast('تم ربط حساب Drive');
            else toast('تعذّر الربط — جرّب مرة أخرى', 'err');
            await loadDrive();
        } catch (_) {
            toast('تعذّر الربط — تحقق من معرّف العميل', 'err');
        } finally {
            setDriveConnecting(false);
        }
    };
    const disconnectDrive = async () => {
        try { await bridge.drive.disconnect(); toast('تم فصل حساب Drive'); } catch (_) { toast('تعذّر الفصل', 'err'); }
        await loadDrive();
    };
    useEffect(() => {
        bridge.customContent.list()
            .then((list) => {
                const arr = Array.isArray(list) ? list : [];
                setCustomCounts({
                    adhkar: arr.filter((x) => x && x.type === 'adhkar').length,
                    duas: arr.filter((x) => x && x.type === 'dua').length,
                });
            })
            .catch(() => {});
    }, []);
    const previewRef = useRef(null);
    useEffect(() => { bridge.version().then(setAppVersion).catch(() => {}); }, []);
    useEffect(() => { bridge.athan.list().then(setSounds).catch(() => setSounds([])); }, []);

    if (!settings) return <div className="loading-block"><div className="spinner" /><span>جاري تحميل الإعدادات…</span></div>;

    const save = (key, value, okMsg) => {
        setSetting(key, value).then((s) => {
            if (s && okMsg) toast(okMsg);
        });
    };

    const t = (key, val) => save(key, val, 'تم الحفظ');

    /* Rukn 1.1.18: keyboard shortcuts — the effective map (defaults +
     * the user's saved overrides) and its conflicts, recomputed from
     * settings on every render. */
    const shortcutOverrides = normalizeShortcutOverrides(settings.keyboard_shortcuts);
    const shortcutEffective = effectiveShortcuts(shortcutOverrides);
    const shortcutConflicts = findConflicts(shortcutEffective);
    const resetShortcut = (id) => {
        const next = { ...shortcutOverrides };
        delete next[id];
        save('keyboard_shortcuts', next, 'تمت استعادة الاختصار الافتراضي');
    };

    /* Rukn 1.1.18: shortcut capture — when the user clicks a binding
     * chip, the next keys they press become that action's shortcut.
     * Esc cancels; the reserved Escape binding is refused with a
     * toast. The global handler in App.jsx is paused while capturing
     * (see isShortcutCapturing) so the action never fires mid-capture. */
    const [capturingShortcut, setCapturingShortcut] = useState(null);
    useEffect(() => {
        if (!capturingShortcut) return undefined;
        setShortcutCapturing(true);
        const onKey = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') { setCapturingShortcut(null); return; }
            if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
            const binding = eventToBinding(e);
            if (!binding || isReservedBinding(binding)) {
                toast('مفتاح Esc محجوز — اختر مفاتيح أخرى', 'err');
                setCapturingShortcut(null);
                return;
            }
            const next = normalizeShortcutOverrides({ ...shortcutOverrides, [capturingShortcut]: binding });
            save('keyboard_shortcuts', next, 'تم حفظ الاختصار');
            const clash = findConflicts(effectiveShortcuts(next)).find((c) => c.binding === binding);
            if (clash) {
                const others = clash.actions.filter((id) => id !== capturingShortcut).map(actionLabel);
                toast('تنبيه: هذا الاختصار مستخدم أيضاً في: ' + others.join('، '), 'err');
            }
            const builtin = builtinConflict(binding);
            if (builtin) toast('تنبيه: ' + builtin, 'err');
            setCapturingShortcut(null);
        };
        window.addEventListener('keydown', onKey, true);
        return () => { window.removeEventListener('keydown', onKey, true); setShortcutCapturing(false); };
    }, [capturingShortcut]); // eslint-disable-line react-hooks/exhaustive-deps

    /* Rukn 1.1.6: notification-area helpers — the pop-up settings object
     * and the per-prayer adhan bells (the same setting the Prayer tab
     * bells write, so both places stay in sync). */
    const popup = normalizePopupSettings(settings.popup_notifications);
    const setPopup = (patch, msg) => save('popup_notifications', { ...popup, ...patch }, msg || 'تم الحفظ');
    const bells = normalizeAdhanBells(settings.adhan_bells);
    const PRAYER_BELLS = [
        { key: 'fajr', label: 'الفجر' },
        { key: 'dhuhr', label: 'الظهر' },
        { key: 'asr', label: 'العصر' },
        { key: 'maghrib', label: 'المغرب' },
        { key: 'isha', label: 'العشاء' },
    ];
    const togglePopupCategory = (key) => {
        const cats = popup.categories.includes(key)
            ? popup.categories.filter((k) => k !== key)
            : [...popup.categories, key];
        setPopup({ categories: cats });
    };

    /* the file name of the selected adhan sound (handles legacy paths) */
    const selectedAthan = (() => {
        const v = settings.athan || '';
        const base = String(v).split(/[\\/]/).pop();
        return base ? decodeURIComponent(base) : '';
    })();
    const isSelected = (snd) => snd.file === selectedAthan || snd.name === selectedAthan || snd.file === settings.athan;

    const preview = (snd) => {
        try {
            if (previewRef.current) previewRef.current.pause();
            const a = new Audio(snd.url);
            a.volume = Math.min(1, Math.max(0, Number(settings.adhanVolume) || 1));
            a.play().catch(() => {});
            previewRef.current = a;
            setPreviewUrl(snd.url);
        } catch (_) { /* preview not available */ }
    };

    /* Rukn 1.1.13: «فحص صحة التشغيل» + تحديث أداة التحميل. */
    const runDiagnosticsCheck = async () => {
        setDiagRunning(true);
        try {
            const res = await bridge.courses.diagnosticsRun();
            setDiag(res);
        } catch { toast('تعذّر تشغيل الفحص', 'err'); }
        finally { setDiagRunning(false); }
    };
    const updateYtDlp = async () => {
        setUpdating(true);
        try {
            const res = await bridge.courses.ytdlpUpdate();
            toast(`تم تحديث أداة التحميل إلى ${res.version}`);
            runDiagnosticsCheck();
        } catch { toast('تعذّر التحديث — تحقق من الاتصال', 'err'); }
        finally { setUpdating(false); }
    };

    const importSound = async () => {
        const res = await bridge.athan.import().catch(() => null);
        if (!res) { toast('تعذر فتح نافذة إضافة الصوت', 'err'); return; }
        if (res.canceled) return;
        if (Array.isArray(res.sounds)) setSounds(res.sounds);
        if (res.file) save('athan', res.file, 'تمت إضافة الصوت وتفعيله');
    };

    const removeSound = async (snd) => {
        const next = await bridge.athan.remove(snd.id).catch(() => null);
        if (!next || !Array.isArray(next)) return;
        setSounds(next);
        if (isSelected(snd)) {
            const first = next.find((x) => !x.custom);
            if (first) save('athan', first.file, 'تم حذف الصوت واختار بديلا');
            else toast('تم حذف الصوت');
        } else {
            toast('تم حذف الصوت');
        }
    };

    const testAdhan = async () => {
        const ok = await bridge.notify.test().catch(() => false);
        toast(ok ? 'تم تشغيل تجربة الأذان — راقب النافذة والصوت' : 'تعذر تشغيل التجربة', ok ? 'info' : 'err');
    };

    /* Rukn 1.1.13: background notifications — status of the closed-app
     * helper (systemd / autostart / scheduled task) + a test button that
     * sends one OS notification through the helper's own path. */
    const [bgStatus, setBgStatus] = useState(null);
    const loadBgStatus = async () => {
        const s = await bridge.background.status().catch(() => null);
        if (s) setBgStatus(s);
    };
    useEffect(() => { loadBgStatus(); }, []);
    const testBackground = async () => {
        const res = await bridge.background.test().catch(() => null);
        if (res && res.ok) toast('تم إرسال إشعار تجريبي من خدمة الخلفية — أغلق التطبيق وسيصلك مثله في وقته', 'info');
        else toast('تعذّر إرسال إشعار الخلفية — تأكد من تفعيلها ومن مدير إشعارات النظام', 'err');
        loadBgStatus();
    };

    /* Rukn 1.1.13 (tray): live status line for the tray section — the
     * same tooltip text the system-tray icon shows (next prayer +
     * countdown + today's wird), computed here from the existing
     * prayer bridge + the khatmah plan in localStorage. No new IPC. */
    const [trayStatus, setTrayStatus] = useState('');
    const loadTrayStatus = async () => {
        try {
            const times = await bridge.prayer().catch(() => null);
            const plan = loadState().plan;
            const st = buildTrayStatus({ times, plan, paused: settings.notifications_paused === true });
            setTrayStatus(st.tooltip);
        } catch (_) { setTrayStatus('رُكن'); }
    };
    useEffect(() => {
        loadTrayStatus();
        const id = setInterval(loadTrayStatus, 30_000);
        return () => clearInterval(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings.notifications_paused]);

    /* Rukn 1.1.6: send one pop-up notification right now (ignores the
     * master switch and quiet hours — the user asked for it). */
    const testPopup = async () => {
        const res = await bridge.popup.test().catch(() => null);
        if (res && res.ok) {
            toast(res.fallback === 'in-app' ? 'تم إرسال الإشعار داخل التطبيق (لا يوجد مدير إشعارات نظام)' : 'تم إرسال إشعار تجريبي — راقب أعلى الشاشة', 'info');
        } else if (res && res.reason === 'empty') {
            toast('لا يوجد محتوى مفعّل للإشعارات — فعّل نوعاً من المحتوى أولاً', 'err');
        } else {
            toast('تعذر إرسال الإشعار التجريبي', 'err');
        }
    };

    const doReset = async () => {
        setResetting(true);
        try {
            const res = await bridge.settings.reset();
            await reload();
            bridge.athan.list().then(setSounds).catch(() => setSounds([]));
            const mb = ((Number(res?.freedBytes) || 0) / 1024 / 1024).toFixed(1);
            const soundsCount = Number(res?.customSounds) || 0;
            const filesCount = Number(res?.deletedFiles) || 0;
            const parts = [];
            if (Number(mb) > 0) parts.push(`${mb} ميغابايت من الصوتيات`);
            if (soundsCount) parts.push(`${soundsCount} صوت أذان`);
            if (filesCount) parts.push(`${filesCount} ملف محمل`);
            toast(parts.length ? `تمت إعادة تعيين التطبيق — حُذف ${parts.join(' و')}` : 'تمت إعادة تعيين التطبيق');
        } catch (_) {
            toast('تعذر إعادة تعيين التطبيق', 'err');
        } finally {
            setResetting(false);
            setConfirmOpen(false);
        }
    };

    /* Rukn 1.1.5: open the OS location settings panel — the OS itself may
     * ask for the system password there; Rukn never handles it. */
    const openOsLocationSettings = async () => {
        setLocSettingsBusy(true);
        const res = await bridge.system.openLocationSettings().catch(() => null);
        setLocSettingsBusy(false);
        if (res && res.ok) toast('تم فتح إعدادات موقع النظام');
        else toast('تعذر فتح إعدادات موقع النظام تلقائياً', 'err');
    };

    /* Manual update check: the update modal appears automatically via the
     * updates:available event pushed from the main process. Rukn 1.1.13:
     * the check runs against the PUBLIC releases mirror — no token,
     * no private-repo case any more. */
    const checkUpdates = async () => {
        setChecking(true);
        try {
            const res = await bridge.updates.check();
            if (res?.error) {
                toast('تعذر الاتصال بخادم التحديثات', 'err');
            } else if (res?.updateAvailable) {
                toast(`يتوفر إصدار جديد v${res.latestVersion}`);
            } else {
                toast('أنت على أحدث إصدار');
            }
        } catch (_) {
            toast('تعذر الاتصال بخادم التحديثات', 'err');
        } finally {
            setChecking(false);
        }
    };

    return (
        <>
        <div className="page settings-page">
            <div className="page-header page-header-premium settings-header">
                <button type="button" className="btn btn-gold settings-back" onClick={goBack} title="العودة إلى الصفحة السابقة">
                    <ArrowRight size={18} />
                    <span>رجوع</span>
                </button>
                <div>
                    <h1 className="page-title"><Settings2 size={24} color="var(--accent)" /> الإعدادات</h1>
                    <p className="page-sub">تخصيص المظهر والأصوات والتنبيهات والاختصارات</p>
                </div>
            </div>

            <nav className="settings-tabs" role="tablist" aria-label="أقسام الإعدادات">
                {TABS.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                        <button key={tab.id} type="button" role="tab" aria-selected={active}
                            className={`settings-tab ${active ? 'on' : ''}`}
                            onClick={() => navigate(`/settings/${tab.id}`)}>
                            <Icon size={17} />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </nav>

                        {activeTab === 'appearance' && (
            <div className="settings-panel" key="appearance">
    <Section title="المظهر">
                    <Row icon={settings.dark_mode ? <Moon size={16} /> : <Sun size={16} />} name="الوضع الليلي" desc="تبديل ألوان التطبيق بين الداكن والفاتح">
                        <Toggle on={settings.dark_mode} onChange={(v) => t('dark_mode', v)} />
                    </Row>
                    <div style={{ padding: '14px 4px 6px' }}>
                        <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>سمة التطبيق</div>
                        <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 4 }}>
                            اختر المظهر — السمة الحالية: <b style={{ color: 'var(--accent)' }}>{(THEMES.find((x) => x.value === (settings.theme_name || 'gold-dark')) || THEMES[0]).label}</b>
                        </div>
                        <div className="theme-grid" role="radiogroup" aria-label="سمة التطبيق">
                            {THEMES.map((th) => {
                                const active = (settings.theme_name || 'gold-dark') === th.value;
                                return (
                                    <button key={th.value} type="button" role="radio" aria-checked={active}
                                        className={`theme-swatch ${active ? 'on' : ''}`}
                                        onClick={() => t('theme_name', th.value)}>
                                        <span className="swatch-dot" style={{ background: th.swatch }} />
                                        <span className="swatch-name">{th.label}</span>
                                        {active ? <span className="swatch-check"><Check size={13} /></span> : null}
                                    </button>
                                );
                            })}
                        </div>
                        {/* Rukn 1.1.17: three app theme modes — day / night / liquid
                         * glass. The mode sits on top of the colour theme above;
                         * widget shapes follow the chosen mode. */}
                        <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4, marginTop: 14 }}>نمط التطبيق</div>
                        <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 8 }}>
                            ثلاثة أنماط للتطبيق كله — والويدجت يتبع النمط المختار (نهاري ← ورق، ليلي ← حبر، زجاج سائل ← زجاج)
                        </div>
                        <div className="row wrap" style={{ gap: 8 }} role="radiogroup" aria-label="نمط التطبيق">
                            {APP_THEME_MODES.map((m) => {
                                const active = normalizeAppThemeMode(settings.app_theme_mode) === m.key;
                                return (
                                    <button key={m.key} type="button" role="radio" aria-checked={active}
                                        className={`chip ${active ? 'active' : ''}`}
                                        onClick={() => t('app_theme_mode', m.key)}>
                                        {m.label} — {m.desc}
                                    </button>
                                );
                            })}
                        </div>
                        {/* Rukn 1.1.21: premium Islamic background styles.
                         * Runtime-drawn SVG patterns on the fixed .app-bg
                         * layer — no image assets, no size cost. 'plain'
                         * keeps the original look. Default: star. */}
                        <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4, marginTop: 14 }}>نقشة الخلفية</div>
                        <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 4 }}>
                            نقوش إسلامية تُرسم وقت التشغيل — لا تزيد حجم التطبيق — النقشة الحالية: <b style={{ color: 'var(--accent)' }}>{bgStyleLabel(settings.bg_style)}</b>
                        </div>
                        <div className="theme-grid" role="radiogroup" aria-label="نقشة الخلفية">
                            {BG_STYLES.map((s) => {
                                const active = normalizeBgStyle(settings.bg_style) === s.key;
                                return (
                                    <button key={s.key} type="button" role="radio" aria-checked={active}
                                        className={`theme-swatch ${active ? 'on' : ''}`}
                                        onClick={() => t('bg_style', s.key)}>
                                        <span className="swatch-dot" style={{ background: s.swatch }} />
                                        <span className="swatch-name">{s.label}</span>
                                        {active ? <span className="swatch-check"><Check size={13} /></span> : null}
                                    </button>
                                );
                            })}
                        </div>
                        {/* Rukn 1.1.21: dynamic premium touches (MOHAMED
                         * approved both 2026-12-03): Muslim Pro's accent
                         * that follows the current prayer + Athan's
                         * time-of-day palette shift. */}
                        <div style={{ marginTop: 10 }}>
                            <Row icon={<Sun size={16} />} name="لون يتبع الصلاة الحالية" desc="لون التمييز يتغير مع الصلاة الحالية — أزرق الفجر، عنبر الشروق، فيروزي الظهر، برتقالي العصر، وردي المغرب، نيلي العشاء">
                                <Toggle on={normalizeOnOff(settings.accent_follows_prayer, DEFAULT_ACCENT_FOLLOWS_PRAYER)} onChange={(v) => t('accent_follows_prayer', v)} />
                            </Row>
                            <Row icon={<Moon size={16} />} name="ألوان تتبع وقت اليوم" desc="مسحة لونية خفيفة للخلفية تتغير مع الفجر والنهار والمغرب والليل">
                                <Toggle on={normalizeOnOff(settings.bg_time_of_day, DEFAULT_BG_TIME_OF_DAY)} onChange={(v) => t('bg_time_of_day', v)} />
                            </Row>
                        </div>
                        {/* Rukn 1.1.18: view animations — the user picks one
                         * animation style (or none); it applies app-wide
                         * to theme switching and page transitions. */}
                        <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4, marginTop: 14 }}>حركة التنقل</div>
                        <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 8 }}>
                            اختر حركة التنقل بين الصفحات — الحركة الحالية: <b style={{ color: 'var(--accent)' }}>{(ANIMATIONS.find((a) => a.key === normalizeAnimation(settings.animation_style)) || ANIMATIONS[0]).label}</b> — خفيفة وسريعة على كل الأجهزة
                        </div>
                        <div className="row wrap" style={{ gap: 8 }} role="radiogroup" aria-label="حركة التنقل">
                            {ANIMATIONS.map((a) => {
                                const active = normalizeAnimation(settings.animation_style) === a.key;
                                return (
                                    <button key={a.key} type="button" role="radio" aria-checked={active}
                                        className={`chip ${active ? 'active' : ''}`}
                                        onClick={() => t('animation_style', a.key)}>
                                        {a.label} — {a.desc}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <Row icon={<BookOpen size={16} />} name="حجم خط القرآن" desc="ضبط حجم الآيات في صفحة المصحف">
                        <Slider value={settings.font_size_quran} min={20} max={44} onChange={(v) => save('font_size_quran', v)} />
                    </Row>
                    <Row icon={<BookOpen size={16} />} name="حجم خط الأذكار" desc="ضبط حجم النصوص في صفحة الأذكار">
                        <Slider value={settings.font_size_adhkar} min={14} max={32} onChange={(v) => save('font_size_adhkar', v)} />
                    </Row>
                    <FontSelector
                        options={FONT_FAMILIES}
                        value={settings.font_family_ui || 'Vazirmatn'}
                        onChange={(v) => t('font_family_ui', v)}
                        label="خط الواجهة"
                        desc="الخط المستخدم في النصوص العامة: القوائم، الأزرار، العناوين"
                    />
                    <FontSelector
                        options={CONTENT_FONTS}
                        value={settings.font_family_content || 'Quran Uthmani'}
                        onChange={(v) => t('font_family_content', v)}
                        label="خط المحتوى (القرآن والأذكار)"
                        desc="الخط المستخدم في الآيات والأذكار"
                    />
                </Section>
            </div>
            )}

                        {activeTab === 'account' && (
            <div className="settings-panel" key="account">
    <Section title="الحساب والمزامنة">
                    <Row icon={<Wifi size={16} />} name="الحساب والمزامنة" desc="حسابٌ واحد، وختمتك تتبعك أينما كنت. مجاني واختياري؛ دون حساب يعمل التطبيق كاملاً دون اتصال">
                        <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            {/* Rukn 1.1.13: 1.1.4 hardcoded "signed in = synced" here,
                             * so the pill claimed success even when the last sync
                             * had failed or never run. Read the persisted real
                             * status (Account page writes it after every sync). */}
                            <SyncStatus status={loadSyncStatus().status} lastSyncAt={loadSyncStatus().lastSyncAt || 0} />
                            <button className="btn btn-gold btn-sm" onClick={() => { window.location.hash = '#/account'; }}>فتح صفحة الحساب</button>
                        </span>
                    </Row>
                </Section>

                {/* Rukn 1.1.16: Google Drive — owner-only. The owner uploads
                 * book files himself to his public Drive; everyone else
                 * downloads them from there. Shows only on the owner account. */}
                {isDriveOwner ? (
                <Section title="مكتبة Drive — رفع الكتب (للمالك فقط)">
                    <Row icon={<Upload size={16} />} name="حساب Google Drive" desc="اربط حساب Drive الذي تُرفع إليه الكتب. الملفات تُرفع عامةً (Public) ليحمّلها أي مستخدم من Drive — لا يحتاجون حساب Drive. أنشئ عميل OAuth «تطبيق سطح مكتب» مجاني في Google Cloud وألصق معرّف العميل (Client ID) هنا — لا حاجة لأي سرّ.">
                        {driveStatus.connected ? (
                            <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                <span className="badge ok">{driveStatus.email || 'متصل'}</span>
                                <button className="btn btn-ghost btn-sm" onClick={disconnectDrive}>فصل الحساب</button>
                            </span>
                        ) : (
                            <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                <input className="input" style={{ width: 320, direction: 'ltr' }} placeholder="معرّف عميل Google (Client ID)" value={driveClientId} onChange={(e) => setDriveClientId(e.target.value)} />
                                <button className="btn btn-gold btn-sm" onClick={connectDrive} disabled={driveConnecting || !driveClientId.trim()}>{driveConnecting ? 'جارٍ الربط…' : 'ربط حساب Drive'}</button>
                            </span>
                        )}
                    </Row>
                    {driveStatus.connected && driveManifest && driveManifest.books && driveManifest.books.length ? (
                        <div style={{ marginTop: 10 }}>
                            <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>الكتب المرفوعة إلى Drive ({driveManifest.books.length.toLocaleString('ar-EG')})</div>
                            {driveManifest.books.slice(0, 100).map((b) => (
                                <div key={b.bookId} className="row" style={{ gap: 8, alignItems: 'center', padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                    <BookOpen size={14} color="var(--gold)" />
                                    <div className="grow" style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.title}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>{b.fileName}{b.sizeMB ? ` · ${b.sizeMB.toFixed(1)} ميغابايت` : ''}</div>
                                    </div>
                                    <span className="badge ok">عام</span>
                                </div>
                            ))}
                        </div>
                    ) : null}
                    {driveStatus.manifestFileId ? (
                        <Row icon={<Info size={16} />} name="معرّف ملف الفهرس" desc="أرسل هذا المعرّف إلى رفيق مرة واحدة ليضمّنه في الإصدار القادم، فيصل الفهرس لكل المستخدمين.">
                            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <code style={{ direction: 'ltr', fontSize: 12, wordBreak: 'break-all' }}>{driveStatus.manifestFileId}</code>
                                <button className="btn btn-ghost btn-sm" onClick={async () => { const ok = await copyText(driveStatus.manifestFileId); toast(ok ? 'تم نسخ المعرّف' : 'تعذّر النسخ', ok ? undefined : 'err'); }}>نسخ</button>
                            </span>
                        </Row>
                    ) : null}
                </Section>
                ) : null}
            </div>
            )}

                        {activeTab === 'reading' && (
            <div className="settings-panel" key="reading">
    <Section title="القراءة">
                    <Row icon={<BookOpen size={16} />} name="طريقة القراءة" desc="إما التمرير المستمر للأسفل أو تقليب الصفحة بالأسهم الجانبية. تُحفظ وتعمل في كل السور">
                        <span className="seg">
                            <button className={(settings.reading_mode || 'scroll') === 'scroll' ? 'on' : ''} onClick={() => t('reading_mode', 'scroll')}>تمرير للأسفل</button>
                            <button className={settings.reading_mode === 'flip' ? 'on' : ''} onClick={() => t('reading_mode', 'flip')}>تقليب بالأسهم الجانبية</button>
                        </span>
                    </Row>
                    {/* Rukn 1.1.16: one real mushaf page per screen, or two
                     * pages side by side — the user chooses. */}
                    <Row icon={<BookOpen size={16} />} name="صفحات المصحف في الشاشة" desc="صفحة واحدة تملأ الشاشة — مثل صفحة المصحف الحقيقية — أو صفحتان جنباً إلى جنب. تُحفظ وتعمل في كل السور">
                        <span className="seg">
                            <button className={(settings.mushaf_pages || '1') === '1' ? 'on' : ''} onClick={() => t('mushaf_pages', '1')}>صفحة واحدة</button>
                            <button className={settings.mushaf_pages === '2' ? 'on' : ''} onClick={() => t('mushaf_pages', '2')}>صفحتان</button>
                        </span>
                    </Row>
                    {/* Rukn 1.1.17: fill mode — dynamic pages that adapt to the
                     * screen and font size; the classic 604-page mode stays
                     * the default. Khatmah progress follows the ayah. */}
                    <Row icon={<BookOpen size={16} />} name="إكمال الصفحة" desc="صفحات ديناميكية تملأ الشاشة وتتكيف مع حجمها والخط — عدد الصفحات يتغير، وموضعك يُحفظ بالآية نفسها عند التبديل مع صفحات المصحف (٦٠٤)">
                        <span className="seg">
                            <button className={settings.mushaf_fill_page !== true ? 'on' : ''} onClick={() => t('mushaf_fill_page', false)}>صفحات المصحف (٦٠٤)</button>
                            <button className={settings.mushaf_fill_page === true ? 'on' : ''} onClick={() => t('mushaf_fill_page', true)}>إكمال الصفحة</button>
                        </span>
                    </Row>
                    <Row icon={<Maximize size={16} />} name="ملء الشاشة" desc="قراءة بملء الشاشة على ويندوز ولينكس — تُخفى القوائم ويبقى المصحف فقط. داخل القارئ: F11 أو F للدخول، وEsc للخروج">
                        <button className="btn btn-gold btn-sm" onClick={() => { requestFullscreenOnNextReader(); window.location.hash = '#/quran/1'; }}>
                            <Maximize size={14} /> فتح المصحف بملء الشاشة
                        </button>
                    </Row>
                </Section>

                {/* Rukn 1.1.18: display layout — the user chooses where
                 * each reader panel appears (below the ayah, or in a
                 * side panel) and where the page number sits. Every
                 * panel with more than one possible place is a setting
                 * here, not fixed. */}
                <Section title="شكل العرض — مكان اللوحات">
                    {/* Rukn 1.1.18: five tafsir display modes (cards / flow /
                     * side-by-side / mushaf+panel / book text) — the same
                     * switch also lives on the Tafsir page itself. */}
                    <Row icon={<BookOpenText size={16} />} name="طريقة عرض التفسير" desc="خمس طرق لعرض التفسير: بطاقات، مصحف متصل، جنباً إلى جنب، مصحف + لوحة جانبية، أو نص كتاب متصل — اختر اللي يريحك">
                        <span className="seg" style={{ flexWrap: 'wrap' }}>
                            {TAFSEER_MODES.map((m) => (
                                <button key={m.id} className={normalizeTafseerMode(settings.tafseer_display_mode) === m.id ? 'on' : ''} onClick={() => t('tafseer_display_mode', m.id)} title={m.desc}>{m.name}</button>
                            ))}
                        </span>
                    </Row>
                    <Row icon={<BookOpenText size={16} />} name="مكان التفسير" desc="لوحة التفسير تظهر تحت الآيات، أو في لوحة جانبية ثابتة على جانب الشاشة">
                        <span className="seg">
                            <button className={(settings.tafsir_position || 'below') === 'below' ? 'on' : ''} onClick={() => t('tafsir_position', 'below')}>تحت الآية</button>
                            <button className={settings.tafsir_position === 'side' ? 'on' : ''} onClick={() => t('tafsir_position', 'side')}>لوحة جانبية</button>
                        </span>
                    </Row>
                    <Row icon={<Languages size={16} />} name="مكان الترجمة" desc="ترجمة الآيات تظهر تحت الآيات، أو في اللوحة الجانبية">
                        <span className="seg">
                            <button className={(settings.translation_position || 'below') === 'below' ? 'on' : ''} onClick={() => t('translation_position', 'below')}>تحت الآية</button>
                            <button className={settings.translation_position === 'side' ? 'on' : ''} onClick={() => t('translation_position', 'side')}>لوحة جانبية</button>
                        </span>
                    </Row>
                    <Row icon={<Sparkles size={16} />} name="مكان لوحة التدبّر" desc="لوحة معاني الكلمات والإعراب وأسباب النزول تظهر تحت الآيات، أو في اللوحة الجانبية">
                        <span className="seg">
                            <button className={(settings.tadabbur_position || 'below') === 'below' ? 'on' : ''} onClick={() => t('tadabbur_position', 'below')}>تحت الآية</button>
                            <button className={settings.tadabbur_position === 'side' ? 'on' : ''} onClick={() => t('tadabbur_position', 'side')}>لوحة جانبية</button>
                        </span>
                    </Row>
                    <Row icon={<ListOrdered size={16} />} name="مكان رقم الصفحة" desc="رقم صفحة المصحف يظهر أسفل الصفحة كالمعتاد، أو أعلى الصفحة">
                        <span className="seg">
                            <button className={(settings.page_number_position || 'bottom') === 'bottom' ? 'on' : ''} onClick={() => t('page_number_position', 'bottom')}>أسفل الصفحة</button>
                            <button className={settings.page_number_position === 'top' ? 'on' : ''} onClick={() => t('page_number_position', 'top')}>أعلى الصفحة</button>
                        </span>
                    </Row>
                </Section>

                {/* Rukn 1.1.18: view modes per section — grid / list /
                 * compact, saved per section in settings.view_modes.
                 * The same switch also lives inside each section. */}
                <Section title="طرق عرض الأقسام">
                    {Object.keys(SECTION_VIEW_LABELS).map((section) => (
                        <Row key={section} icon={<BookOpen size={16} />} name={SECTION_VIEW_LABELS[section]} desc="شبكة بطاقات، أو قائمة، أو عرض مدمج — تُحفظ لكل قسم على حدة">
                            <span className="seg">
                                {GENERIC_VIEW_MODES.map((m) => (
                                    <button key={m.id} className={getViewMode(settings, section) === m.id ? 'on' : ''} onClick={() => t('view_modes', { ...(settings.view_modes || {}), [section]: m.id })} title={m.desc}>{m.name}</button>
                                ))}
                            </span>
                        </Row>
                    ))}
                </Section>

                {/* Rukn 1.1.5: customizable counter inputs for the adhkar reader */}
                <Section title="طريقة العدّ">
                    <Row icon={<Hand size={16} />} name="النقر بالماوس" desc="اضغط على الذكر أو زر العدّ بالماوس أو لوحة اللمس">
                        <Toggle on={normalizeCountInputs(settings.count_inputs).mouse} onChange={(v) => save('count_inputs', { ...normalizeCountInputs(settings.count_inputs), mouse: v }, 'تم الحفظ')} />
                    </Row>
                    <Row icon={<Hand size={16} />} name="مسطرة المسافة (Space)" desc="اضغط مسطرة المسافة للعدّ أثناء القراءة">
                        <Toggle on={normalizeCountInputs(settings.count_inputs).space} onChange={(v) => save('count_inputs', { ...normalizeCountInputs(settings.count_inputs), space: v }, 'تم الحفظ')} />
                    </Row>
                    <Row icon={<Hand size={16} />} name="زر Enter" desc="اضغط Enter للعدّ أثناء القراءة">
                        <Toggle on={normalizeCountInputs(settings.count_inputs).enter} onChange={(v) => save('count_inputs', { ...normalizeCountInputs(settings.count_inputs), enter: v }, 'تم الحفظ')} />
                    </Row>
                </Section>
            </div>
            )}

                        {activeTab === 'sound' && (
            <div className="settings-panel" key="sound">
    <Section title="الصوت">
                    <Row icon={online ? <Wifi size={16} /> : <WifiOff size={16} />} name={online ? 'متصل بالإنترنت' : 'وضع عدم الاتصال'} desc="القرآن والأذكار والمكتبة تعمل محلياً دائماً — الإنترنت مطلوب فقط للبث المباشر والتحميل">
                        <span className={`badge ${online ? 'ok' : 'off'}`}>{online ? 'متصل' : 'غير متصل'}</span>
                    </Row>
                    <Row icon={<Download size={16} />} name="وضع الصوت المحلي" desc="شغّل الاستماع من الملفات المحلية بعد تحميلها من صفحة القراء — يعمل بدون إنترنت">
                        <select className="select" value={settings.audio_mode === 'local' ? 'local' : 'online'} onChange={(e) => t('audio_mode', e.target.value)}>
                            <option value="online">بث مباشر (أنترنت)</option>
                            <option value="local">محلي (بدون أنترنت)</option>
                        </select>
                    </Row>
                    <Row icon={<Volume2 size={16} />} name="صوت التطبيق" desc="مستوى الصوت العام للقراءات والمداخل">
                        <Slider value={Math.round((settings.volume ?? 1) * 100)} min={0} max={100} suffix="٪" onChange={(v) => save('volume', v / 100)} />
                    </Row>
                    <Row icon={<Clock size={16} />} name="مدة ذكر التنبيه" desc="مدة عرض تذكير الأذكار داخل التطبيق (ثوانٍ)">
                        <Slider value={settings.zekr_duration ?? 20} min={5} max={60} suffix="ث" onChange={(v) => save('zekr_duration', v)} />
                    </Row>
                </Section>

                {/* Rukn 1.1.11: courses — background audio. */}
                <Section title="الدورات">
                    <Row icon={<Music size={16} />} name="تشغيل الصوت في الخلفية" desc="عند تفعيله، يستمر صوت الدورة إذا أغلقت نافذة التطبيق أثناء التشغيل — يصغّر التطبيق إلى شريط النظام بدل إغلاقه، وتتحكم في التشغيل من أيقونة رُكن هناك">
                        <Toggle on={settings.courses_background_audio === true} onChange={(v) => t('courses_background_audio', v)} />
                    </Row>
                    {/* Rukn 1.1.13: YouTube cookies — third fallback when the
                      * bot-check blocks playback/downloads. OPT-IN only. */}
                    <Row icon={<ShieldCheck size={16} />} name="كوكيز يوتيوب" desc="عندما يطلب يوتيوب تأكيد أنك لست روبوتًا، يعيد التطبيق المحاولة بجلسة يوتيوب المسجلة في متصفحك. تبقى على جهازك ولا تُرفع لأي مكان — فعّلها فقط إن واجهت هذه المشكلة.">
                        <div className="course-player-toggle" role="group" aria-label="كوكيز يوتيوب">
                            {[
                                { key: 'off', label: 'مغلقة' },
                                { key: 'chrome', label: 'كروم' },
                                { key: 'firefox', label: 'فايرفوكس' },
                                { key: 'edge', label: 'إيدج' },
                                { key: 'brave', label: 'بريف' },
                                { key: 'file', label: 'ملف' },
                            ].map((m) => (
                                <button key={m.key} className={`btn btn-sm ${(settings.courses_youtube_cookies || 'off') === m.key ? 'btn-gold' : 'btn-ghost'}`} onClick={() => t('courses_youtube_cookies', m.key)}>{m.label}</button>
                            ))}
                        </div>
                    </Row>
                    {settings.courses_youtube_cookies === 'file' ? (
                        <Row icon={<Upload size={16} />} name="ملف الكوكيز" desc="مسار ملف cookies.txt (من إضافة Get cookies.txt في متصفحك). يُستخدم فقط للتحميل والبث من يوتيوب.">
                            <input className="input" dir="ltr" style={{ minWidth: 220 }} placeholder="/home/mo/cookies.txt" value={settings.courses_youtube_cookies_file || ''} onChange={(e) => save('courses_youtube_cookies_file', e.target.value)} />
                        </Row>
                    ) : null}
                    <Row icon={<Download size={16} />} name="الحد الأقصى لسرعة التنزيل" desc="يُبطئ التنزيل ليترك إنترنت لباقي البيت — ٠ تعني بلا حد.">
                        <select className="select" value={String(settings.courses_download_ratelimit_kbps ?? 0)} onChange={(e) => t('courses_download_ratelimit_kbps', Number(e.target.value))}>
                            <option value="0">بلا حد</option>
                            <option value="500">٥٠٠ ك.ب/ث</option>
                            <option value="1000">١ م.ب/ث</option>
                            <option value="2000">٢ م.ب/ث</option>
                            <option value="5000">٥ م.ب/ث</option>
                        </select>
                    </Row>
                    <Row icon={<Music size={16} />} name="صيغة الصوت عند التنزيل" desc="الصيغة التي يُحوَّل إليها صوت الحلقة عند تنزيل «الصوت فقط» — mp3 الأكثر توافقًا، وopus أصغر حجمًا.">
                        <select className="select" value={settings.courses_audio_format || 'mp3'} onChange={(e) => t('courses_audio_format', e.target.value)}>
                            <option value="mp3">mp3 (الأكثر توافقًا)</option>
                            <option value="m4a">m4a</option>
                            <option value="opus">opus (أصغر حجمًا)</option>
                        </select>
                    </Row>
                    <Row icon={<BookOpen size={16} />} name="تضمين الترجمة في التنزيل" desc="يحفظ الترجمة العربية والإنجليزية (إن وُجدت) داخل ملف الفيديو — الترجمة الآلية المترجمة تُتخطى لأنها رديئة.">
                        <Toggle on={settings.courses_download_subs === true} onChange={(v) => t('courses_download_subs', v)} />
                    </Row>
                    <Row icon={<Settings2 size={16} />} name="خيارات إضافية (للمتقدمين)" desc="أوامر yt-dlp إضافية تُضاف لكل تنزيل (مثال: ‎--no-check-formats). اتركها فارغة إن لم تكن تعرفها.">
                        <input className="input" dir="ltr" style={{ minWidth: 220 }} placeholder="--no-check-formats" value={settings.courses_ytdlp_extra_args || ''} onChange={(e) => save('courses_ytdlp_extra_args', e.target.value)} />
                    </Row>
                    <Row icon={<RefreshCw size={16} />} name="تحديث أداة التحميل تلقائيًا" desc="يفحص مرة أسبوعيًا إن صدر إصدار أحدث من yt-dlp ويحدّثه — الإصدارات الأحدث تصلح مشاكل الاستخراج من يوتيوب.">
                        <Toggle on={settings.courses_ytdlp_auto_update !== false} onChange={(v) => t('courses_ytdlp_auto_update', v)} />
                    </Row>
                </Section>

                {/* Rukn 1.1.13: «فحص صحة التشغيل» — diagnostics (Tuneget's self-test). */}
                <Section title="صحة التشغيل">
                    <Row icon={<Check size={16} />} name="فحص صحة التشغيل" desc="يفحص أداة التحميل وffmpeg والاتصال، ويجرّب استخراج بث حقيقي من يوتيوب — ويخبرك بالحل إن وُجدت مشكلة.">
                        <button className="btn btn-gold btn-sm" disabled={diagRunning} onClick={runDiagnosticsCheck}>
                            {diagRunning ? <><Loader2 size={14} className="spin" /> جارٍ الفحص…</> : 'تشغيل الفحص'}
                        </button>
                    </Row>
                    {diag ? (
                        <div style={{ marginTop: 8 }}>
                            {diag.checks.map((c) => (
                                <div key={c.id} style={{ padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                                        {c.status === 'pass' ? <Check size={15} color="var(--gold)" /> : c.status === 'fail' ? <AlertTriangle size={15} color="var(--danger, #c0392b)" /> : <Info size={15} color="var(--text-muted)" />}
                                        <div className="grow">
                                            <div style={{ fontWeight: 700, fontSize: 13 }}>{c.name}</div>
                                            <div className="text-muted" style={{ fontSize: 12 }}>{c.detail}</div>
                                            {c.hint ? <div style={{ fontSize: 12, lineHeight: 1.8, marginTop: 2 }}>{c.hint}</div> : null}
                                        </div>
                                        <span className={`badge ${c.status === 'pass' ? 'ok' : c.status === 'fail' ? 'off' : ''}`}>{c.status === 'pass' ? 'سليم' : c.status === 'fail' ? 'مشكلة' : 'معلومة'}</span>
                                    </div>
                                </div>
                            ))}
                            {diag.checks.some((c) => c.id === 'ytdlp-update' && c.updateAvailable) ? (
                                <div className="row" style={{ marginTop: 10 }}>
                                    <button className="btn btn-gold btn-sm" disabled={updating} onClick={updateYtDlp}>{updating ? 'جارٍ التحديث…' : 'تحديث أداة التحميل'}</button>
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </Section>
            </div>
            )}

                        {activeTab === 'prayer' && (
            <div className="settings-panel" key="prayer">
    <Section title="المواقيت">
                    <Row icon={<Sunset size={16} />} name="طريقة حساب المواقيت" desc="تؤثر على دقة مواقيت الصلاة حسب منطقتك">
                        <select className="select" value={settings.Calculation || 'UmmAlQura'} onChange={(e) => t('Calculation', e.target.value)}>
                            {PRAYER_METHODS.map((m) => (
                                <option key={m.key} value={m.key}>{m.label}</option>
                            ))}
                        </select>
                    </Row>
                    {/* Rukn 1.1.5: revocable location permission */}
                    <Row icon={<MapPin size={16} />} name="حالة الموقع" desc={`الموقع يُستخدم فقط لحساب مواقيت الصلاة — الحالة الآن: ${locationStatus(settings).label}. عند الإيقاف تعود لاختيار المدينة أو الإحداثيات يدوياً`}>
                        <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                            <span className={`badge ${locationStatus(settings).allowed ? 'ok' : 'off'}`}>{locationStatus(settings).label}</span>
                            <Toggle on={locationStatus(settings).allowed} onChange={(v) => t('location_permission', v ? 'granted' : 'denied')} />
                        </span>
                    </Row>
                    <Row icon={<Settings2 size={16} />} name="فتح إعدادات موقع النظام" desc="لو خدمات الموقع متوقفة على مستوى النظام (GNOME / KDE / Windows)، فعّلها من إعدادات النظام — قد يطلب النظام كلمة المرور هناك">
                        <button className="btn btn-ghost btn-sm" disabled={locSettingsBusy} onClick={openOsLocationSettings}>
                            {locSettingsBusy ? 'جارٍ الفتح…' : 'فتح الإعدادات'}
                        </button>
                    </Row>
                </Section>

                <Section title="الأذان">
                    {/* Rukn 1.1.11: adhan mode — full / notify-only / silent. */}
                    <Row icon={<BellRing size={16} />} name="نمط الأذان" desc="كيف ينبهك التطبيق عند دخول وقت الصلاة — جرّب النمط بزر «تجربة الأذان الآن» بالأسفل">
                        <div className="course-player-toggle" role="group" aria-label="نمط الأذان">
                            {ADHAN_MODES.map((m) => (
                                <button key={m.key} className={`btn btn-sm ${settings.adhan_mode === m.key ? 'btn-gold' : 'btn-ghost'}`} onClick={() => t('adhan_mode', m.key)} title={m.desc}>{m.label}</button>
                            ))}
                        </div>
                    </Row>
                    <p className="text-muted" style={{ fontSize: 12, fontWeight: 700, margin: '-4px 0 4px' }}>
                        {(ADHAN_MODES.find((m) => m.key === settings.adhan_mode) || ADHAN_MODES[0]).desc}
                    </p>
                    <Row icon={<Volume2 size={16} />} name="صوت الأذان" desc="تشغيل صوت الأذان عند دخول الوقت">
                        <Toggle on={settings.adhan_sound !== false} onChange={(v) => t('adhan_sound', v)} />
                    </Row>
                    <Row icon={<Volume2 size={16} />} name="مستوى صوت الأذان" desc="مستوى صوت الأذان عند دخول الوقت">
                        <Slider value={Math.round((settings.adhanVolume ?? 1) * 100)} min={0} max={100} suffix="٪" onChange={(v) => save('adhanVolume', v / 100)} />
                    </Row>
                    <Row icon={<Music size={16} />} name="اختيار صوت الأذان" desc={`الصوت الحالي: ${selectedAthan || '—'} — اضغط على أي صوت لتفعيله وتشغيله عند دخول الوقت`}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>{sounds?.length ?? 0} صوت</span>
                    </Row>
                    {sounds === null ? (
                        <p className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>جارٍ تحميل الأصوات…</p>
                    ) : sounds.length === 0 ? (
                        <p className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>لا توجد أصوات متاحة</p>
                    ) : (
                        <div className="athan-grid">
                            {sounds.map((snd) => (
                                <div key={snd.id} className={`athan-item ${isSelected(snd) ? 'on' : ''}`} onClick={() => t('athan', snd.file)} role="button" tabIndex={0}
                                    onKeyDown={(e) => { if (e.key === 'Enter') t('athan', snd.file); }}>
                                    <button
                                        className="athan-play"
                                        title="استماع"
                                        onClick={(e) => { e.stopPropagation(); preview(snd); }}
                                        style={previewUrl === snd.url ? { background: 'var(--accent)', color: '#fff' } : undefined}
                                    >
                                        <Play size={12} />
                                    </button>
                                    <span className="athan-name">{snd.name}</span>
                                    <span className={`athan-badge ${snd.custom ? 'custom' : ''}`}>{snd.custom ? 'خاص بي' : 'مرفق'}</span>
                                    {snd.custom ? (
                                        <button className="athan-del" title="حذف الصوت" onClick={(e) => { e.stopPropagation(); removeSound(snd); }}>
                                            <Trash2 size={13} />
                                        </button>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="notif-group-desc" style={{ marginTop: 12 }}>صوت مختلف لكل صلاة — «الصوت العام» يعني استخدام الصوت المحدد أعلاه. يُشغَّل الصوت المخصص عند فتح التطبيق؛ إشعار النظام في الخلفية يستخدم نغمة الإشعار.</div>
                    <div className="athan-per-prayer" style={{ display: 'grid', gap: 8, marginTop: 6 }}>
                        {[['fajr', 'الفجر'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']].map(([k, label]) => (
                            <label key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                                <span>{label}</span>
                                <select className="input" style={{ maxWidth: 220 }} value={settings['athan_' + k] || ''}
                                    onChange={(e) => save('athan_' + k, e.target.value)}>
                                    <option value="">الصوت العام</option>
                                    {sounds.map((snd) => <option key={snd.id} value={snd.file}>{snd.name}</option>)}
                                </select>
                            </label>
                        ))}
                    </div>
                    <div className="athan-actions">
                        <button className="btn ghost btn-sm" onClick={importSound}>
                            <Upload size={14} /> إضافة صوت من جهازي
                        </button>
                        <button className="btn primary btn-sm" onClick={testAdhan}>
                            <BellRing size={14} /> تجربة الأذان الآن
                        </button>
                    </div>
                </Section>
            </div>
            )}

            {/* Rukn 1.1.6: dedicated notifications area — one group per
                area, each with its own controls. The prayer bells below
                write the same `adhan_bells` setting as the Prayer tab
                bells, so both places stay in sync. */}
                        {activeTab === 'notifications' && (
            <div className="settings-panel" key="notifications">
    <Section title="التنبيهات">
                    <div className="notif-group">
                        <div className="notif-group-head"><BellRing size={16} /> تنبيهات الصلاة</div>
                        <div className="notif-group-desc">إشعار عند دخول وقت كل صلاة — فعّل الصلوات التي تريدها، واختر تذكيراً مبكراً إن أردت</div>
                        <Row icon={<BellRing size={16} />} name="تنبيهات الصلاة" desc="إيقافها يوقف كل تنبيهات الأذان (وأجراس الصلوات أدناه)">
                            <Toggle on={settings.notifications_adhan} onChange={(v) => t('notifications_adhan', v)} />
                        </Row>
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', padding: '6px 4px 10px' }}>
                            {PRAYER_BELLS.map((p) => (
                                <button
                                    key={p.key}
                                    type="button"
                                    className={`chip ${bells[p.key] !== false ? 'active' : ''}`}
                                    onClick={() => t('adhan_bells', { ...bells, [p.key]: !(bells[p.key] !== false) })}
                                    aria-pressed={bells[p.key] !== false}
                                >
                                    {p.label}
                                </button>
                            ))}
                            <span className="text-muted" style={{ fontSize: 12, fontWeight: 700, alignSelf: 'center' }}>الشروق ليس صلاة — لا أذان له</span>
                        </div>
                        <Row icon={<Clock size={16} />} name="ذكّرني قبل الأذان بـ" desc="تنبيه صامت قبل دخول الوقت لتستعد للصلاة">
                            <select className="select" value={settings.adhan_remind_minutes ?? 0} onChange={(e) => t('adhan_remind_minutes', Number(e.target.value))}>
                                <option value={0}>بدون تذكير مبكر</option>
                                <option value={5}>قبل 5 دقائق</option>
                                <option value={10}>قبل 10 دقائق</option>
                                <option value={15}>قبل 15 دقيقة</option>
                            </select>
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><Sun size={16} /> تذكير أذكار الصباح</div>
                        <div className="notif-group-desc">إشعار وصوت عند دخول الوقت — يختار ذكراً عشوائياً من أذكار الصباح (ومن أذكارك المضافة فيها)</div>
                        <Row icon={<BellRing size={16} />} name="تذكير أذكار الصباح" desc="إيقافه يوقف تذكير الصباح فقط">
                            <Toggle on={settings.morning_adhkar_enabled !== false} onChange={(v) => t('morning_adhkar_enabled', v)} />
                        </Row>
                        <Row icon={<Clock size={16} />} name="وقت أذكار الصباح" desc="صيغة 24 ساعة">
                            <input type="time" className="input" style={{ width: 140, textAlign: 'center' }}
                                defaultValue={settings.morning_adhkar_time ? settings.morning_adhkar_time.slice(0, 5) : '06:00'}
                                onChange={(e) => { const v = e.target.value; if (v) save('morning_adhkar_time', v.slice(0, 5)); }} />
                        </Row>
                        <Row icon={<Volume2 size={16} />} name="صوت التذكير" desc="تشغيل صوت مع تذكير أذكار الصباح والمساء">
                            <Toggle on={settings.adhkar_sound !== false} onChange={(v) => t('adhkar_sound', v)} />
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><Moon size={16} /> تذكير أذكار المساء</div>
                        <div className="notif-group-desc">إشعار وصوت عند دخول الوقت — يختار ذكراً عشوائياً من أذكار المساء (ومن أذكارك المضافة فيها)</div>
                        <Row icon={<BellRing size={16} />} name="تذكير أذكار المساء" desc="إيقافه يوقف تذكير المساء فقط">
                            <Toggle on={settings.evening_adhkar_enabled !== false} onChange={(v) => t('evening_adhkar_enabled', v)} />
                        </Row>
                        <Row icon={<Clock size={16} />} name="وقت أذكار المساء" desc="صيغة 24 ساعة">
                            <input type="time" className="input" style={{ width: 140, textAlign: 'center' }}
                                defaultValue={settings.evening_adhkar_time ? settings.evening_adhkar_time.slice(0, 5) : '16:30'}
                                onChange={(e) => { const v = e.target.value; if (v) save('evening_adhkar_time', v.slice(0, 5)); }} />
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><BookOpen size={16} /> تذكير السور</div>
                        <div className="notif-group-desc">بطاقات ذهبية على الرئيسية في وقتها، مع تنبيه</div>
                        <Row icon={<BookOpen size={16} />} name="تذكير سورة الكهف" desc="بطاقة على الرئيسية يوم الجمعة فقط + تنبيه صباح الجمعة">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.kahf_reminder !== false} onChange={(v) => t('kahf_reminder', v)} />
                                <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="وقت تنبيه الجمعة"
                                    defaultValue={settings.kahf_reminder_time ? settings.kahf_reminder_time.slice(0, 5) : '08:00'}
                                    onChange={(e) => { const v = e.target.value; if (v) save('kahf_reminder_time', v.slice(0, 5)); }} />
                            </span>
                        </Row>
                        <Row icon={<BookOpen size={16} />} name="تذكير سورة الملك" desc="بطاقة على الرئيسية كل مساء + تنبيه مسائي">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.mulk_reminder !== false} onChange={(v) => t('mulk_reminder', v)} />
                                <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="وقت التنبيه المسائي"
                                    defaultValue={settings.mulk_reminder_time ? settings.mulk_reminder_time.slice(0, 5) : '21:00'}
                                    onChange={(e) => { const v = e.target.value; if (v) save('mulk_reminder_time', v.slice(0, 5)); }} />
                            </span>
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><BookOpen size={16} /> آية اليوم وحديث اليوم</div>
                        <div className="notif-group-desc">آية وحديث جديدان كل يوم، مع تنبيه — نفس الآية والحديث في صفحة الأذكار وعلى الرئيسية</div>
                        <Row icon={<BookOpen size={16} />} name="تذكير آية اليوم وحديث اليوم" desc="تنبيه يومي يفتح صفحة آية اليوم وحديث اليوم">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.daily_reminder !== false} onChange={(v) => t('daily_reminder', v)} />
                                <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="وقت التنبيه اليومي"
                                    defaultValue={settings.daily_reminder_time ? settings.daily_reminder_time.slice(0, 5) : '08:00'}
                                    onChange={(e) => { const v = e.target.value; if (v) save('daily_reminder_time', v.slice(0, 5)); }} />
                            </span>
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><Moon size={16} /> المناسبات الهجرية</div>
                        <div className="notif-group-desc">تنبيه في يوم المناسبة (رمضان، العيدان، عرفة، عاشوراء، الأيام البيض وغيرها) — اختياري ومغلق افتراضيًا</div>
                        <Row icon={<Moon size={16} />} name="تنبيهات المناسبات الهجرية" desc="تنبيه صباحي في يوم كل مناسبة مفعّلة">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.hijri_occasion_alerts === true} onChange={(v) => t('hijri_occasion_alerts', v)} />
                                <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="وقت تنبيه المناسبة"
                                    defaultValue={settings.hijri_occasion_time ? settings.hijri_occasion_time.slice(0, 5) : '08:00'}
                                    onChange={(e) => { const v = e.target.value; if (v) save('hijri_occasion_time', v.slice(0, 5)); }} />
                            </span>
                        </Row>
                        {settings.hijri_occasion_alerts === true && (
                            <>
                                <Row icon={<Moon size={16} />} name="تنبيه مساء اليوم السابق" desc="يُنبّهك مساء اليوم الذي قبل المناسبة">
                                    <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                        <Toggle on={settings.hijri_occasion_eve === true} onChange={(v) => t('hijri_occasion_eve', v)} />
                                        <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="وقت تنبيه المساء"
                                            defaultValue={settings.hijri_occasion_eve_time ? settings.hijri_occasion_eve_time.slice(0, 5) : '20:00'}
                                            onChange={(e) => { const v = e.target.value; if (v) save('hijri_occasion_eve_time', v.slice(0, 5)); }} />
                                    </span>
                                </Row>
                                <div className="occasion-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '6px 2px 2px' }}>
                                    {OCCASION_ALERT_ITEMS.map((o) => {
                                        const list = normalizeOccasionList(settings.hijri_occasion_list);
                                        const on = list.includes(o.key);
                                        return (
                                            <button key={o.key} type="button" className={'chip' + (on ? ' active' : '')} aria-pressed={on}
                                                onClick={() => save('hijri_occasion_list', on ? list.filter((k) => k !== o.key) : [...list, o.key])}>
                                                {o.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><Moon size={16} /> السنن والنوافل</div>
                        <div className="notif-group-desc">تنبيهات السنن الرواتب وصلاة الضحى وقيام الليل — كل واحدة اختيارية</div>
                        <Row icon={<Moon size={16} />} name="تذكير السنن الرواتب" desc="بعد الأذان بدقائق — سنة كل صلاة قبل الفرض أو بعده">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.rawatib_reminder === true} onChange={(v) => t('rawatib_reminder', v)} />
                                <input type="number" min="1" max="30" className="input" style={{ width: 90, textAlign: 'center' }} title="بعد الأذان (دقائق)"
                                    defaultValue={settings.rawatib_after_minutes || 5}
                                    onChange={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 30) save('rawatib_after_minutes', v); }} />
                            </span>
                        </Row>
                        <Row icon={<Moon size={16} />} name="تذكير صلاة الضحى" desc="بعد الشروق بعشرين دقيقة، أو في وقت ثابت تختاره">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.duha_reminder === true} onChange={(v) => t('duha_reminder', v)} />
                                <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="وقت ثابت (اختياري)"
                                    defaultValue={settings.duha_time ? settings.duha_time.slice(0, 5) : ''}
                                    onChange={(e) => { const v = e.target.value; save('duha_time', v ? v.slice(0, 5) : ''); }} />
                            </span>
                        </Row>
                        <Row icon={<Moon size={16} />} name="منبه قيام الليل" desc="في بداية الثلث الأخير من الليل — أفضل وقت للتهجد والدعاء">
                            <Toggle on={settings.tahajjud_alarm === true} onChange={(v) => t('tahajjud_alarm', v)} />
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><BellRing size={16} /> تنبيهات الموبايل</div>
                        <div className="notif-group-desc">ميزتان لنسخة الأندرويد — إشعار دائم للصلاة القادمة وكتم الصوت تلقائيًا وقت الأذان</div>
                        <Row icon={<BellRing size={16} />} name="إشعار الصلاة القادمة" desc="إشعار ثابت في شاشة القفل مع عدّاد تنازلي حتى الأذان التالي">
                            <Toggle on={settings.nextprayer_alert === true} onChange={(v) => t('nextprayer_alert', v)} />
                        </Row>
                        <Row icon={<BellRing size={16} />} name="كتم الصوت وقت الأذان" desc="يصمت الموبايل عند الأذان ويرجع تلقائيًا بعد المدة التي تختارها">
                            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Toggle on={settings.auto_silent === true} onChange={async (v) => {
                                    t('auto_silent', v);
                                    if (v) {
                                        try {
                                            const res = await bridge.prayerTools.hasDndAccess();
                                            if (res && res.granted === false) bridge.prayerTools.requestDndAccess();
                                        } catch (_) {}
                                    }
                                }} />
                                <input type="number" min="5" max="180" className="input" style={{ width: 90, textAlign: 'center' }} title="يرجع الصوت بعد (دقائق)"
                                    defaultValue={settings.auto_silent_restore_minutes || 30}
                                    onChange={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 5 && v <= 180) save('auto_silent_restore_minutes', v); }} />
                            </span>
                        </Row>
                    </div>

                    <div className="notif-group">
                        <div className="notif-group-head"><Sparkles size={16} /> الرسائل المنبثقة الدورية</div>
                        <div className="notif-group-desc">رسالة منبثقة كل فترة من الأذكار والأدعية — تظهر أعلى الشاشة، اضغط عليها فتختفي وتفتح التطبيق. تعمل والبرنامج مفتوح أو في علبة النظام (حتى وهو مصغّر)</div>
                        <Row icon={<Sparkles size={16} />} name="الرسائل المنبثقة" desc="إيقافها يوقف الرسائل الدورية فقط — تنبيهات الصلاة والأذكار أعلاه لا تتأثر">
                            <Toggle on={popup.enabled} onChange={(v) => setPopup({ enabled: v })} />
                        </Row>
                        <div className={popup.enabled ? '' : 'dim'}>
                            <div className="row" style={{ gap: 8, flexWrap: 'wrap', padding: '6px 4px 4px' }}>
                                <button type="button" className={`chip ${popup.adhkar ? 'active' : ''}`} onClick={() => setPopup({ adhkar: !popup.adhkar })} aria-pressed={popup.adhkar}>أذكار</button>
                                <button type="button" className={`chip ${popup.duas ? 'active' : ''}`} onClick={() => setPopup({ duas: !popup.duas })} aria-pressed={popup.duas}>أدعية (حصن المسلم)</button>
                                <button type="button" className={`chip ${popup.customAdhkar ? 'active' : ''}`} onClick={() => setPopup({ customAdhkar: !popup.customAdhkar })} aria-pressed={popup.customAdhkar}>أذكارك المضافة</button>
                                <button type="button" className={`chip ${popup.customDuas ? 'active' : ''}`} onClick={() => setPopup({ customDuas: !popup.customDuas })} aria-pressed={popup.customDuas}>أدعيتك</button>
                            </div>
                            <div className="text-muted" style={{ fontSize: 12, fontWeight: 700, padding: '0 4px 6px' }}>
                                لديك {customCounts.adhkar.toLocaleString('ar-EG')} أذكار مضافة و {customCounts.duas.toLocaleString('ar-EG')} أدعية — أضف المزيد من صفحة «أذكاري وأدعيتي»
                            </div>
                            <div className="row" style={{ gap: 8, flexWrap: 'wrap', padding: '0 4px 10px' }}>
                                {CUSTOM_ADHKAR_CATEGORIES.map((c) => (
                                    <button
                                        key={c.key}
                                        type="button"
                                        className={`chip ${popup.categories.includes(c.key) ? 'active' : ''}`}
                                        onClick={() => togglePopupCategory(c.key)}
                                        aria-pressed={popup.categories.includes(c.key)}
                                    >
                                        {c.label}
                                    </button>
                                ))}
                            </div>
                            <Row icon={<Clock size={16} />} name="كل كم دقيقة؟" desc="الفترة بين رسالة وأخرى">
                                <select className="select" value={popup.intervalMin} onChange={(e) => setPopup({ intervalMin: Number(e.target.value) })}>
                                    {POPUP_INTERVALS.map((m) => (
                                        <option key={m} value={m}>كل {m} دقيقة</option>
                                    ))}
                                </select>
                            </Row>
                            <Row icon={<Moon size={16} />} name="أوقات الهدوء" desc="لا تظهر أي رسالة منبثقة في هذه الفترة — من الساعة إلى الساعة">
                                <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="من"
                                        defaultValue={popup.quietFrom}
                                        onChange={(e) => { const v = e.target.value; if (v) setPopup({ quietFrom: v.slice(0, 5) }); }} />
                                    <span className="text-muted" style={{ fontSize: 12, fontWeight: 800 }}>إلى</span>
                                    <input type="time" className="input" style={{ width: 120, textAlign: 'center' }} title="إلى"
                                        defaultValue={popup.quietTo}
                                        onChange={(e) => { const v = e.target.value; if (v) setPopup({ quietTo: v.slice(0, 5) }); }} />
                                </span>
                            </Row>
                            <Row icon={<Sparkles size={16} />} name="إرسال إشعار تجريبي الآن" desc="أرسل رسالة منبثقة فوراً لترى شكلها — لا ينتظر الفترة ولا أوقات الهدوء">
                                <button className="btn btn-gold btn-sm" onClick={testPopup}>
                                    <Sparkles size={14} /> إرسال الآن
                                </button>
                            </Row>
                        </div>
                    </div>
                </Section>

                {/* Rukn 1.1.13: background notifications — adhan / adhkar /
                    wird / surah reminders that work EVEN WHEN THE APP IS
                    CLOSED. Default OFF (opt-in): closing the window then
                    hides the app to the tray instead of quitting, and on
                    Linux a lightweight helper service starts at login.
                    Adhan itself never obeys quiet hours (Fajr is inside
                    them); adhkar / wird / surah reminders inside quiet
                    hours are deferred to 07:00, never dropped. In silent
                    adhan mode nothing arrives while closed (in-app only).
                    On Windows the helper sends a toast only — full adhan
                    sound while fully closed needs the tray mode above. */}
                <Section title="التنبيهات والتطبيق مغلق">
                    <Row icon={<BellRing size={16} />} name="التنبيهات تعمل والتطبيق مغلق" desc="الأذان والأذكار والورد وسورة الكهف/الملك تصلك حتى بعد إغلاق التطبيق — إغلاق النافذة يُخفي التطبيق في العلبة بدلاً من إنهائه، وخدمة خفيفة تبدأ مع تشغيل الجهاز">
                        <Toggle on={settings.background_notifications === true} onChange={(v) => { t('background_notifications', v); setTimeout(loadBgStatus, 800); }} />
                    </Row>
                    <Row icon={<Clock size={16} />} name="حالة خدمة الخلفية" desc={bgStatus ? (bgStatus.enabled ? `مفعّلة — الطريقة: ${bgStatus.method === 'systemd' ? 'خدمة نظام (systemd)' : bgStatus.method === 'autostart' ? 'تشغيل تلقائي عند الدخول' : bgStatus.method === 'scheduled-task' ? 'مهمة مجدولة عند الدخول' : 'التطبيق في العلبة فقط'} · ${bgStatus.scheduleEvents} تنبيهاً مجدولاً خلال 48 ساعة` : 'غير مفعّلة — فعّل الخيار أعلاه') : 'جاري التحقق…'}>
                        <button className="btn btn-ghost btn-sm" onClick={loadBgStatus}>
                            <RefreshCw size={14} /> تحديث الحالة
                        </button>
                    </Row>
                    <Row icon={<BellRing size={16} />} name="تجربة إشعار الخلفية" desc="أرسل إشعاراً واحداً من خدمة الخلفية نفسها — إذا وصل فالتنبيهات ستصلك والتطبيق مغلق">
                        <button className="btn btn-gold btn-sm" onClick={testBackground}>
                            <BellRing size={14} /> إرسال الآن
                        </button>
                    </Row>
                </Section>

                {/* Rukn 1.1.13: premium tray icon + startup. The tray icon is
                    the gold Rukn icon in the system tray (Windows: the
                    notification area by the clock; Linux: the top bar).
                    Closing the window hides the app to the tray instead of
                    quitting; Quit happens only from the tray menu. The
                    tooltip shows the next prayer + countdown + today's wird,
                    live. «تشغيل مع بدء الجهاز» is OPT-IN (default OFF):
                    when on, Rukn starts at login hidden to the tray — no
                    window pops up — through ONE mechanism: the XDG autostart
                    entry on Linux, the login item on Windows. The background
                    helper (systemd / scheduled task) belongs to «التنبيهات
                    والتطبيق مغلق» above, not to this toggle. */}
                <Section title="أيقونة العلبة وبدء التشغيل">
                    <Row icon={<Monitor size={16} />} name="أيقونة رُكن في شريط النظام" desc="أيقونة ذهبية صغيرة تظهر حال التطبيق: الصلاة التالية والعدّ التنازلي وورد اليوم — وإغلاق النافذة يُخفي التطبيق فيها بدل إنهائه، ولا يُنهى التطبيق إلا من قائمتها">
                        <Toggle on={settings.tray_mode !== false} onChange={(v) => t('tray_mode', v)} />
                    </Row>
                    <Row icon={<Clock size={16} />} name="الحالة الآن" desc={trayStatus || 'جاري التحقق…'}>
                        <button className="btn btn-ghost btn-sm" onClick={loadTrayStatus}>
                            <RefreshCw size={14} /> تحديث
                        </button>
                    </Row>
                    <Row icon={<Settings2 size={16} />} name="تشغيل مع بدء الجهاز" desc="عند تفعيله يبدأ رُكن مع تشغيل الجهاز مخفياً في العلبة دون فتح النافذة — افتحه بالضغط على الأيقونة. متوقف افتراضياً: أنت تختاره بنفسك، ويمكنك إيقافه في أي وقت من هنا">
                        <Toggle on={settings.autostart === true} onChange={(v) => t('autostart', v)} />
                    </Row>
                    <Row icon={<BellRing size={16} />} name="إيقاف التنبيهات مؤقتاً" desc="يوقف الأذان والأذكار والورد وسورة الكهف/الملك — داخل التطبيق والتطبيق مغلق — حتى تستأنفها من هنا أو من قائمة الأيقونة">
                        <Toggle on={settings.notifications_paused === true} onChange={(v) => t('notifications_paused', v)} />
                    </Row>
                    <div className="s-desc" style={{ padding: '2px 0 6px' }}>أين الأيقونة؟ في Windows بجانب الساعة أسفل الشاشة، وفي Linux في الشريط العلوي. إذا لم تظهر فتأكد أن شريط النظام مفعّل في إعدادات سطح المكتب. إغلاق النافذة لا يُنهي رُكن: اضغط بزر الفأرة الأيمن على الأيقونة ثم «إنهاء رُكن».</div>
                </Section>
            </div>
            )}

                        {activeTab === 'general' && (
            <div className="settings-panel" key="general">
    <Section title="عام">
                    {/* Rukn 1.1.13: the autostart toggle moved to the tray
                        section above («أيقونة العلبة وبدء التشغيل») with its
                        new label «تشغيل مع بدء الجهاز» — same setting. */}
                    {/* Rukn 1.1.5: mini prayer widget at login */}
                    <Row icon={<Monitor size={16} />} name="مصغّر الصلاة عند بدء التشغيل" desc="فتح نافذة الصلاة الصغيرة تلقائياً مع تشغيل الجهاز (تعمل على Linux و Windows)">
                        <Toggle on={settings.prayer_widget_autostart} onChange={(v) => t('prayer_widget_autostart', v)} />
                    </Row>
                    <Row icon={<Settings2 size={16} />} name="البدء مخفياً" desc="بدء التطبيق في العلبة دون فتح النافذة">
                        <Toggle on={settings.startHidden} onChange={(v) => t('startHidden', v)} />
                    </Row>
                    {/* Rukn 1.1.13: close-to-tray — ON by default. Closing the
                        window hides the app to the system tray instead of
                        quitting, so the adhan + wird reminders keep firing
                        in the background; quit only via «إنهاء رُكن» in the
                        tray menu. The login entry is re-applied too, so an
                        autostart boot follows this choice. */}
                    <Row icon={<Settings2 size={16} />} name="التصغير إلى علبة النظام" desc="عند إغلاق النافذة يبقى رُكن يعمل في الخلفية في علبة النظام — تستمر تنبيهات الأذان والورد اليومي حتى والنافذة مغلقة. للإنهاء الكامل اختر «إنهاء رُكن» من أيقونة العلبة">
                        <Toggle on={settings.minimize_to_tray !== false} onChange={(v) => { t('minimize_to_tray', v); bridge.tray.applyAutostart().catch(() => {}); }} />
                    </Row>
                </Section>

                <Section title="التحديثات">
                    <Row icon={<BellRing size={16} />} name="التنبيه بالتحديثات" desc="التحقق تلقائياً من إصدار جديد عند تشغيل التطبيق وإشعارك به">
                        <Toggle on={settings.update_notifications !== false} onChange={(v) => t('update_notifications', v)} />
                    </Row>
                    <Row icon={<RefreshCw size={16} />} name="التحقق الآن" desc="فحص وجود نسخة أحدث من التطبيق">
                        <button className="btn btn-ghost btn-sm" disabled={checking} onClick={checkUpdates}>
                            {checking ? <Loader2 size={14} className="spinner" /> : <RefreshCw size={14} />}
                            {checking ? 'جاري التحقق…' : 'تحقق الآن'}
                        </button>
                    </Row>
                </Section>

                <BackupSection toast={toast} />

                <Section title="الصيانة">
                    <Row icon={<Eraser size={16} />} name="إعادة تعيين التطبيق" desc="مسح سجل البحث والعلامات المرجعية والملفات الصوتية المحمّلة وإعداداتك الشخصية — يعود التطبيق كأنه جديد">
                        <button className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
                            <Eraser size={14} /> تنظيف الآن
                        </button>
                    </Row>
                </Section>
            </div>
            )}

                        {activeTab === 'shortcuts' && (
            <div className="settings-panel" key="shortcuts">
    <Section title="الاختصارات">
                    <div className="s-desc" style={{ marginBottom: 10 }}>
                        اضغط على أي اختصار، ثم اضغط المفاتيح التي تريدها — مثلاً Ctrl + F لملء الشاشة. الاختصارات تُحفظ فوراً وتتزامن بين أجهزتك. مفتاح Esc محجوز ولا يمكن تعيينه.
                    </div>
                    {SHORTCUT_GROUPS.map((g) => (
                        <div key={g.id} style={{ marginBottom: 6 }}>
                            <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 800, margin: '12px 0 4px', color: 'var(--accent)' }}>{g.label}</div>
                            {SHORTCUT_ACTIONS.filter((a) => a.group === g.id).map((a) => {
                                const binding = shortcutEffective[a.id];
                                const clash = shortcutConflicts.find((c) => c.binding === binding);
                                const builtin = builtinConflict(binding);
                                const capturing = capturingShortcut === a.id;
                                const isDefault = binding === a.default;
                                return (
                                    <div key={a.id} className="setting-row shortcut-row">
                                        <div className="s-info">
                                            <div className="s-name">{a.label}</div>
                                            <div className="s-desc">{a.desc}</div>
                                            {clash && clash.actions.length > 1 ? (
                                                <div className="shortcut-warn"><AlertTriangle size={13} /> نفس الاختصار مستخدم في: {clash.actions.filter((id) => id !== a.id).map(actionLabel).join('، ')}</div>
                                            ) : null}
                                            {builtin ? (
                                                <div className="shortcut-warn"><AlertTriangle size={13} /> {builtin}</div>
                                            ) : null}
                                        </div>
                                        <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                                            {!isDefault ? (
                                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => resetShortcut(a.id)}>الافتراضي</button>
                                            ) : null}
                                            <button type="button" className={`kbd-key${capturing ? ' capturing' : ''}`} onClick={() => setCapturingShortcut(a.id)} aria-label={`تعيين اختصار ${a.label}`}>
                                                {capturing ? 'اضغط المفاتيح…' : formatBinding(binding)}
                                            </button>
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                    <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
                        <button type="button" className="btn btn-ghost" onClick={() => save('keyboard_shortcuts', {}, 'تمت استعادة كل الاختصارات الافتراضية')}>
                            <RefreshCw size={14} /> استعادة الافتراضي للكل
                        </button>
                    </div>
                </Section>
            </div>
            )}

            <div className="row" style={{ justifyContent: 'center', gap: 8, color: 'var(--muted)', fontSize: 12, fontWeight: 700 }}>
                <Info size={13} /> رُكن · الإصدار {appVersion || '…'}
            </div>
        </div>

        <ConfirmModal
            open={confirmOpen}
            title="إعادة تعيين التطبيق؟"
            message="سيتم حذف كل بياناتك الشخصية وإعادة ضبط الإعدادات على الوضع الافتراضي. لا يمكن التراجع عن هذا الإجراء. محتوى المكتبة نفسه يبقى كما هو."
            details={[
                'سجل البحث والعلامات المرجعية',
                'الملفات الصوتية المحمّلة (القراء + بطاقات القرآن)',
                'ملفات المستندات المحملة (بطاقات القرآن PDF)',
                'أصوات الأذان المضافة يدوياً',
                'نتائج الاختبارات الإسلامية',
                'الإعدادات: المنطقة الزمنية، طريقة الحساب، حجم الخط، بيانات السبحة وغيرها',
            ]}
            confirmLabel="تنظيف وإعادة تعيين"
            busy={resetting}
            onConfirm={doReset}
            onCancel={() => { if (!resetting) setConfirmOpen(false); }}
        />
    </>
    );
}


