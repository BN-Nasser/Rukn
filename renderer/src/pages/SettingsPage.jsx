import React, { useEffect, useRef, useState } from 'react';
import { Sunset, BellRing, Settings2, LayoutGrid, MonitorUp, Moon, Sun, Volume2, BookOpen, Clock, Info, Download, Wifi, WifiOff, Music, Upload, Play, Trash2, Eraser, AlertTriangle, Loader2, RefreshCw, Maximize, FolderOpen, HardDrive, Clapperboard, AudioLines } from 'lucide-react';
import { useSettings, useToasts, useNetwork } from '../lib/hooks';
import * as bridge from '../lib/bridge';
import { requestFullscreenOnNextReader } from '../lib/fullscreen';
import { getProfile, updateProfile, changePin } from '../mobile/auth';
import { biometricAvailable, biometricUnlock } from '../mobile/biometric';
import { WALLPAPERS, normalizeWallpaper } from '../lib/wallpapers';
import { WallpaperScene } from '../components/WallpaperScenes';
import { HeroBackgroundPicker } from '../components/HeroScenes';
import { HOME_HEROES, normalizeHomeHero } from '../lib/home-hero';
import { HOME_CARDS, normalizeHomeLayout, homeLayoutReducer } from '../lib/home-layout';
import { ALL_NAV_ITEMS, normalizeBottomItems, MAX_BOTTOM_ITEMS } from '../lib/nav-items';
import AboutPage from './AboutPage';
import { QUALITY_OPTIONS, AUDIO_FORMATS, formatBytesAr, normalizeDownloadDefaults } from '../lib/downloads';
import { arabicNum } from '../lib/courses';
import { navigate } from '../lib/router';
import { OCCASIONS, occasionPrefs, setOccasionPref, upcomingOccasions } from '../lib/hijri-occasions';
import { IQAMA_KEYS, IQAMA_NAMES, normalizeIqama } from '../lib/iqama';
import { ADHAN_PRAYERS, ADHAN_NAMES, adhanKeyFor } from '../lib/adhan-sounds';
import { saveBackupNow } from '../lib/backup-auto';
import { restorePlan, applyLocal } from '../lib/backup';
import { qcfStatusTextAr, QCF_TERMS_URL, QCF_DEV_CONSOLE_URL } from '../lib/qcf-reader';
import SyncSettings from '../components/SyncSettings';
import MushafDesignPicker from '../components/MushafDesignPicker';
import MushafColorPicker from '../components/MushafColorPicker';
import {
    normalizeMushafDesign, mushafDesign, normalizeMushafColor, MUSHAF_THEMES,
} from '../lib/mushaf-qcf';
import OwnerPanel from '../components/OwnerPanel';
import UserCoursesPanel from '../components/UserCourses';

const SETTINGS_TABS = [
    ['account', 'الحساب والمزامنة'], ['appearance', 'المظهر'], ['prayer', 'الصلاة'], ['sound', 'الصوت'],
    ['downloads', 'التنزيلات'], ['mushaf', 'مصحف QCF'], ['widgets', 'الويدجتات'], ['data', 'البيانات'], ['about', 'عن التطبيق'],
];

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
        <div className="card mb-16 settings-section" style={{ padding: '10px 22px 16px' }}>
            <div className="divider" style={{ marginBottom: 6 }} />
            <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--accent)', marginBottom: 4 }}>{title}</div>
            {children}
        </div>
    );
}

function ProfileSection({ settings, t, toast }) {
    const [prof, setProf] = useState(getProfile());
    const [bioOk, setBioOk] = useState(false);
    const [editing, setEditing] = useState(false);
    const [oldPin, setOldPin] = useState('');
    const [newPin, setNewPin] = useState('');
    const [name, setName] = useState(prof ? prof.name : '');
    useEffect(() => { biometricAvailable().then(setBioOk).catch(() => {}); }, []);
    if (!prof) return null;
    const saveName = () => { setProf(updateProfile({ name: name.trim().slice(0, 40) })); toast('تم حفظ الاسم'); };
    const savePin = async () => {
        if (!/^\d{4}$/.test(newPin)) { toast('الرمز الجديد يجب أن يكون 4 أرقام', 'err'); return; }
        const r = await changePin(oldPin, newPin);
        if (r.ok) { toast('تم تغيير الرمز'); setEditing(false); setOldPin(''); setNewPin(''); setProf(getProfile()); }
        else toast(r.error === 'wait' ? 'محاولات كثيرة، انتظر قليلاً' : 'الرمز الحالي غير صحيح', 'err');
    };
    const toggleBio = async (v) => {
        if (v) { try { await biometricUnlock('تفعيل البصمة لفتح رُكن'); } catch (_) { toast('تعذر تفعيل البصمة', 'err'); return; } }
        setProf(updateProfile({ biometric: v }));
    };
    return (
        <Section title="الملف الشخصي والقفل">
            <Row icon={<Settings2 size={16} />} name="الاسم" desc="يظهر في شاشة القفل">
                <div className="row" style={{ gap: 8 }}>
                    <input className="input" style={{ width: 130 }} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
                    <button className="btn btn-primary btn-sm" disabled={!name.trim() || name.trim() === prof.name} onClick={saveName}>حفظ</button>
                </div>
            </Row>
            <Row icon={<Settings2 size={16} />} name="رمز القفل" desc="4 أرقام، يُخزَّن مشفّراً على جهازك فقط">
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing((e) => !e)}>{editing ? 'إلغاء' : 'تغيير الرمز'}</button>
            </Row>
            {editing ? (
                <div className="row" style={{ gap: 8, padding: '6px 0 10px', flexWrap: 'wrap' }}>
                    <input className="input" inputMode="numeric" type="password" maxLength={4} placeholder="الرمز الحالي" style={{ width: 120 }} value={oldPin} onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ''))} />
                    <input className="input" inputMode="numeric" type="password" maxLength={4} placeholder="الرمز الجديد" style={{ width: 120 }} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
                    <button className="btn btn-primary btn-sm" onClick={savePin}>حفظ الرمز</button>
                </div>
            ) : null}
            {bioOk ? (
                <Row icon={<Settings2 size={16} />} name="البصمة" desc="فتح التطبيق بالبصمة أو الوجه">
                    <Toggle on={Boolean(prof.biometric)} onChange={toggleBio} />
                </Row>
            ) : null}
            <Row icon={<Settings2 size={16} />} name="قفل عند العودة للتطبيق" desc="يطلب الرمز بعد ابتعادك عن التطبيق أكثر من نصف دقيقة">
                <Toggle on={prof.lockOnResume !== false} onChange={(v) => setProf(updateProfile({ lockOnResume: v }))} />
            </Row>
            <Row icon={<Settings2 size={16} />} name="إبقاء الشاشة مضاءة أثناء القراءة" desc="في المصحف والورد فقط">
                <Toggle on={Boolean(settings.keep_awake_reading)} onChange={(v) => t('keep_awake_reading', v)} />
            </Row>
            <Row icon={<Settings2 size={16} />} name="قفل الآن" desc="العودة إلى شاشة القفل">
                <button className="btn btn-ghost btn-sm" onClick={() => window.dispatchEvent(new Event('rukn:lock'))}>قفل</button>
            </Row>
        </Section>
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

/* Theme picker: premium family (charcoal-amber first = the default) plus
 * the original eight, stored as settings.theme_name. */
const THEMES = [
    { value: 'charcoal-amber',   label: 'فحمي أردوازي وعنبري نحاسي', swatch: 'linear-gradient(135deg, #141518 55%, #E09A4E 55%)' },
    { value: 'navy-champagne',   label: 'كحلي وذهبي شامبين', swatch: 'linear-gradient(135deg, #070F1E 55%, #E3C078 55%)' },
    { value: 'ivory-mushaf',     label: 'عاجي المصحف وبني ذهبي', swatch: 'linear-gradient(135deg, #F6EEDC 55%, #8A5A1E 55%)' },
    { value: 'burgundy-rose',    label: 'عنابي وذهبي وردي', swatch: 'linear-gradient(135deg, #1D0A11 55%, #E3AC97 55%)' },
    { value: 'royal-indigo',     label: 'نيلي ملكي وذهبي فضي', swatch: 'linear-gradient(135deg, #100E26 55%, #D8C690 55%)' },
    { value: 'desert-terracotta', label: 'رملي صحراوي وطيني', swatch: 'linear-gradient(135deg, #F4E8D8 55%, #B4552D 55%)' },
    { value: 'gold-dark', label: 'ذهبي داكن', swatch: 'linear-gradient(135deg, #0a0908 55%, #d9b45b 55%)' },
    { value: 'dark',      label: 'داكن',      swatch: 'linear-gradient(135deg, #0c1117 55%, #2dd4bf 55%)' },
    { value: 'light',     label: 'فاتح كريمي', swatch: 'linear-gradient(135deg, #f7efdc 55%, #a8842c 55%)' },
    { value: 'emerald',   label: 'زمردي',     swatch: 'linear-gradient(135deg, #07130e 55%, #34d399 55%)' },
    { value: 'midnight',  label: 'ليلي',      swatch: 'linear-gradient(135deg, #070d1a 55%, #60a5fa 55%)' },
    { value: 'teal',      label: 'فيروزي عميق', swatch: 'linear-gradient(135deg, #06201f 55%, #2dd4bf 55%)' },
    { value: 'rose',      label: 'وردي دافئ', swatch: 'linear-gradient(135deg, #1c0a12 55%, #fb7185 55%)' },
    { value: 'sand',      label: 'رملي ناعم', swatch: 'linear-gradient(135deg, #f3ead9 55%, #a8842c 55%)' },
];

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

/* «التنزيلات» — where course lectures are saved and with what defaults.
 * Wired to courses_download_folder/mode/quality/afmt; the folder picker
 * and usage come from the downloads bridge snapshot (honest states when
 * the bridge/engine is unavailable, e.g. mobile). */
function DownloadsSettings({ settings, t, toast, reload }) {
    const defaults = normalizeDownloadDefaults(settings);
    const [snapshot, setSnapshot] = useState(undefined); /* undefined=loading, null=unavailable */
    const [choosing, setChoosing] = useState(false);
    useEffect(() => {
        let alive = true;
        Promise.resolve()
            .then(() => bridge.downloads.list())
            .then((snap) => { if (alive) setSnapshot(snap || null); })
            .catch(() => { if (alive) setSnapshot(null); });
        return () => { alive = false; };
    }, []);
    const folder = defaults.folder || (snapshot && snapshot.folder) || null;
    const usage = snapshot && snapshot.usage ? snapshot.usage : null;
    const engineAvailable = snapshot ? Boolean(snapshot.engine && snapshot.engine.available) : null;

    const chooseFolder = async () => {
        setChoosing(true);
        try {
            const res = await bridge.downloads.chooseFolder();
            if (res && res.snapshot) setSnapshot(res.snapshot);
            if (res && !res.canceled && res.folder) {
                await reload();
                toast('تم حفظ مجلد التنزيلات');
            }
        } catch (_) {
            toast('تعذّر فتح نافذة اختيار المجلد', 'err');
        } finally {
            setChoosing(false);
        }
    };
    const openFolder = async () => {
        try {
            const res = await bridge.downloads.openFolder();
            if (!res || !res.ok) toast('تعذّر فتح مجلد التنزيلات', 'err');
        } catch (_) {
            toast('تعذّر فتح مجلد التنزيلات', 'err');
        }
    };

    return (<>
        <Section title="مجلد حفظ المحاضرات">
            <div className="dl-settings-folder">
                <span className="dl-folder-icon"><FolderOpen size={18} /></span>
                <div className="dl-folder-body">
                    <span className="dl-section-label">المجلد الحالي</span>
                    <span className="dl-folder-path" dir={folder ? 'ltr' : undefined} title={folder || ''}>
                        {folder || 'المجلد الافتراضي للتنزيلات — اختر مجلدًا خاصًا بك من الزر المجاور'}
                    </span>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-gold btn-sm" disabled={choosing || snapshot === null} onClick={chooseFolder}>
                        {choosing ? <Loader2 size={14} className="spinner" /> : <FolderOpen size={14} />} اختيار مجلد
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!folder} onClick={openFolder}>
                        فتح المجلد
                    </button>
                </div>
            </div>
            <Row icon={<HardDrive size={16} />} name="المساحة المستخدمة"
                desc={snapshot === undefined
                    ? 'جارٍ قراءة حالة التنزيلات…'
                    : snapshot === null
                        ? 'حالة التنزيلات غير متاحة على هذا الجهاز حاليًا'
                        : usage && usage.count
                            ? `${arabicNum(usage.count)} محاضرة محفوظة على الجهاز — تُشغَّل من ملفاتك مباشرة دون إنترنت`
                            : 'لا توجد محاضرات محفوظة على الجهاز بعد — نزّل أي محاضرة من صفحة الدورات'}>
                <span className="badge ok" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {usage ? formatBytesAr(usage.bytes) : '—'}
                </span>
            </Row>
            <Row icon={<Download size={16} />} name="محرك التنزيل"
                desc="يجلب المحاضرات من مصدرها بالجودة أو الصيغة التي تختارها">
                {engineAvailable === null
                    ? <span className="badge off">غير معروف</span>
                    : <span className={`badge ${engineAvailable ? 'ok' : 'off'}`}>{engineAvailable ? 'متاح' : 'غير متاح'}</span>}
            </Row>
        </Section>

        <Section title="الافتراضيات عند تنزيل محاضرة">
            <Row icon={defaults.mode === 'audio' ? <AudioLines size={16} /> : <Clapperboard size={16} />}
                name="نوع التنزيل الافتراضي"
                desc="يظهر مختارًا في نافذة التنزيل، ويمكنك تغييره لكل محاضرة">
                <span className="seg" role="group" aria-label="نوع التنزيل الافتراضي">
                    <button className={defaults.mode === 'video' ? 'on' : ''} aria-pressed={defaults.mode === 'video'}
                        onClick={() => t('courses_download_mode', 'video')}>فيديو</button>
                    <button className={defaults.mode === 'audio' ? 'on' : ''} aria-pressed={defaults.mode === 'audio'}
                        onClick={() => t('courses_download_mode', 'audio')}>صوت فقط</button>
                </span>
            </Row>
            <Row icon={<Clapperboard size={16} />} name="جودة الفيديو الافتراضية"
                desc="تُطبَّق عند تنزيل الفيديو، وتُختار أقرب جودة متاحة إن لم تتوفر عند المصدر">
                <select className="select" style={{ minWidth: 180 }} aria-label="جودة الفيديو الافتراضية"
                    value={String(defaults.quality)}
                    onChange={(e) => t('courses_download_quality', e.target.value)}>
                    {QUALITY_OPTIONS.map((o) => (
                        <option key={String(o.value)} value={String(o.value)}>
                            {o.value === 'best' ? o.label : `${o.label} — ${o.hint}`}
                        </option>
                    ))}
                </select>
            </Row>
            <Row icon={<AudioLines size={16} />} name="صيغة الصوت الافتراضية"
                desc="تُطبَّق عند تنزيل الصوت فقط">
                <span className="seg" role="group" aria-label="صيغة الصوت الافتراضية">
                    {AUDIO_FORMATS.map((f) => (
                        <button key={f.value} className={defaults.afmt === f.value ? 'on' : ''}
                            aria-pressed={defaults.afmt === f.value} title={f.hint}
                            onClick={() => t('courses_download_afmt', f.value)}>
                            <span dir="ltr">{f.label}</span>
                        </button>
                    ))}
                </span>
            </Row>
        </Section>

        <Section title="كيف تُنزَّل محاضرة؟">
            <div className="dl-settings-steps">
                <span className="chip">١ · افتح الدورات واختر محاضرة</span>
                <span className="chip">٢ · اضغط «تنزيل» واختر النوع والجودة والمجلد</span>
                <span className="chip">٣ · بعد اكتمالها تظهر شارة «على الجهاز» وتُشغَّل من ملفك</span>
            </div>
        </Section>
    </>);
}


/* «مصحف QCF» — Quran Foundation QCF V2 page fonts (p1..p604 +
 * surah-names), downloaded by the user from the documented QF CDN
 * into userData only (never bundled in the repo/installer: public
 * repo = redistribution under QF Developer Terms §2.2; §3.1 allows
 * in-app caching with an active Developer Console account + credit,
 * shown below). Without the pack — or until code_v2 data is synced
 * with Developer Console credentials — the mushaf renders with the
 * bundled DigitalKhatt Madina. No secret is asked for or stored. */
function QcfSettings({ toast }) {
    const [status, setStatus] = useState(undefined); /* undefined=loading */
    const [progress, setProgress] = useState(null);
    const [busy, setBusy] = useState('');
    const refresh = () => bridge.qcf.status().then(setStatus).catch(() => setStatus(null));
    useEffect(() => {
        refresh();
        const off = bridge.qcf.onProgress((p) => setProgress(p));
        return off;
    }, []);
    const downloading = busy === 'download' || Boolean(status && status.downloading);
    const pct = progress && progress.total
        ? Math.round((progress.done / progress.total) * 100)
        : status && status.totalFiles
            ? Math.round((status.presentFiles / status.totalFiles) * 100) : 0;

    const download = async () => {
        setBusy('download');
        setProgress(null);
        try {
            const res = await bridge.qcf.download();
            setStatus(res);
            if (res && res.cancelled) toast('أُلغي التنزيل — الملفات المكتملة محفوظة ويمكنك الاستكمال لاحقًا');
            else if (res && res.complete) toast('اكتمل تنزيل خطوط QCF V2 والتحقق منها');
            else toast('لم يكتمل التنزيل — تحقق من الاتصال ثم أكمل من حيث توقف', 'err');
        } catch (_) {
            toast('تعذّر تنزيل حزمة QCF — تحقق من الاتصال', 'err');
            refresh();
        } finally {
            setBusy('');
            setProgress(null);
        }
    };
    const cancel = async () => { await bridge.qcf.cancel().catch(() => {}); };
    const remove = async () => {
        setBusy('remove');
        try {
            setStatus(await bridge.qcf.remove());
            toast('حُذفت حزمة QCF — عاد المصحف لخط DigitalKhatt المدينة');
        } catch (_) {
            toast('تعذّر حذف الحزمة', 'err');
        } finally { setBusy(''); }
    };

    return (<>
        <Section title="مصحف QCF — خطوط صفحات المصحف المدني الأصلية">
            <div className="dl-settings-folder">
                <span className="dl-folder-icon"><BookOpen size={18} /></span>
                <div className="dl-folder-body">
                    <span className="dl-section-label">حالة الحزمة</span>
                    <span className="dl-folder-path">{qcfStatusTextAr(status)}</span>
                    {status && !status.unavailable ? (
                        <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                            {`${arabicNum(status.presentFiles)} من ${arabicNum(status.totalFiles)} ملفًا · ${formatBytesAr(status.bytes || 0)} على جهازك فقط`}
                            {status.codeV2 && status.codeV2.present
                                ? ` · بيانات code_v2 لـ ${arabicNum(status.codeV2.pages)} صفحة`
                                : ' · بيانات code_v2 غير مزامَنة بعد'}
                        </span>
                    ) : null}
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    {downloading ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={cancel}>
                            إلغاء التنزيل
                        </button>
                    ) : (
                        <button type="button" className="btn btn-gold btn-sm"
                            disabled={!status || status.unavailable || busy}
                            onClick={download}>
                            <Download size={14} />
                            {status && status.complete ? 'إعادة التحقق والتنزيل'
                                : status && status.presentFiles > 0 ? 'استكمال التنزيل'
                                    : 'تنزيل خطوط QCF V2'}
                        </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm"
                        disabled={!status || status.unavailable || downloading || busy || !status.presentFiles}
                        onClick={remove}>
                        {busy === 'remove' ? <Loader2 size={14} className="spinner" /> : <Trash2 size={14} />}
                        حذف الحزمة
                    </button>
                </div>
            </div>
            {downloading || (status && status.presentFiles > 0 && !status.complete) ? (
                <div className="qcf-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                    aria-label="تقدم تنزيل خطوط QCF">
                    <div className="qcf-progress-bar"><div style={{ width: `${pct}%` }} /></div>
                    <span>
                        {progress
                            ? `${arabicNum(progress.done)} من ${arabicNum(progress.total)} ملفًا · ${formatBytesAr(progress.bytes || 0)} · ${arabicNum(pct)}٪`
                            : `${arabicNum(pct)}٪`}
                    </span>
                </div>
            ) : null}
            <Row icon={<BookOpen size={16} />} name="ماذا تُنزِّل؟"
                desc="٦٠٤ خطوط صفحات (p1–p604) وخط أسماء السور من شبكة Quran Foundation الرسمية (نحو ٩٣ ميغابايت)، تُحفظ في مجلد بيانات رُكن على جهازك فقط — ليست داخل التطبيق ولا تُرفع لأي مكان، ويمكن حذفها في أي وقت">
                <span className={`badge ${status && status.complete ? 'ok' : 'off'}`}>
                    {status && status.complete ? 'منزّلة ومُتحقق منها' : 'غير مكتملة'}
                </span>
            </Row>
            <Row icon={<Info size={16} />} name="الاعتماد والترخيص"
                desc="خطوط QCF V2 من Quran Foundation. تُستخدم داخل رُكن وفق شروط مطوّري Quran Foundation مع بقاء حساب Developer Console فعّالًا، ولا تُوزَّع منفردة">
                <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => bridge.openExternal(QCF_TERMS_URL).catch(() => {})}>
                        شروط المطوّرين
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => bridge.openExternal(QCF_DEV_CONSOLE_URL).catch(() => {})}>
                        Developer Console
                    </button>
                </span>
            </Row>
        </Section>

        <Section title="بيانات code_v2 والمزامنة">
            <Row icon={<RefreshCw size={16} />} name="حالة المزامنة"
                desc={status && status.codeV2 && status.codeV2.present
                    ? 'بيانات الكلمات (code_v2) مزامَنة — كل كلمة قابلة للمس بتظليل الآية والتفسير والاستماع'
                    : 'بانتظار بيانات اعتماد Quran Foundation: بيانات الكلمات تأتي من Content Sync وتحتاج حساب Developer Console. لا تُلصق أي سرّ (client_secret) في التطبيق أو المحادثة أبدًا — حتى تتم المزامنة يعمل المصحف بخط DigitalKhatt المدينة المرفق دون أي نقص في النص أو التخطيط'}>
                <span className={`badge ${status && status.codeV2 && status.codeV2.present ? 'ok' : 'off'}`}>
                    {status && status.codeV2 && status.codeV2.present ? 'مزامَنة' : 'بانتظار الاعتماد'}
                </span>
            </Row>
            <Row icon={<BookOpen size={16} />} name="القراءة التفاعلية"
                desc="بعد اكتمال الحزمة والمزامنة: كل كلمة في الصفحة قابلة للمس — يُظلَّل نص الآية كاملًا عبر الأسطر وتظهر أدوات التفسير والاستماع والعلامة والملاحظة. حذف الحزمة يعيد العرض فورًا لخط DigitalKhatt المدينة دون فقدان موضع القراءة أو العلامات">
                <button type="button" className="btn btn-gold btn-sm" onClick={() => navigate('/quran/2')}>
                    <BookOpen size={14} /> فتح المصحف
                </button>
            </Row>
            <div className="dl-settings-steps">
                <span className="chip">١ · نزّل الخطوط من الزر أعلاه</span>
                <span className="chip">٢ · بعد مزامنة code_v2 تُعرض كل صفحة بخطها الأصلي</span>
                <span className="chip">٣ · المس أي كلمة: تظليل الآية + تفسير + استماع</span>
                <span className="chip">٤ · بدون الحزمة: DigitalKhatt المدينة تلقائيًا</span>
            </div>
        </Section>
    </>);
}

/* «النسخ الاحتياطي» (Stage 5 §5.1): folder + احفظ الآن / استعادة.
 * Desktop writes rukn-backup.json (+ undo snapshot of the previous
 * file); auto-save debounced ~20s after changes. On mobile there is
 * no folder bridge yet — stated plainly, never faked. */
function BackupSection({ settings, t, toast, reload }) {
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState('');
    const available = bridge.backup.available();
    const refresh = () => bridge.backup.status().then(setStatus).catch(() => setStatus(null));
    useEffect(() => { refresh(); }, []);
    const folder = (status && status.folder) || settings.backup_folder || '';
    const lastSaved = (status && status.savedAt) || settings.backup_last_saved || '';

    const choose = async () => {
        setBusy('choose');
        try {
            const res = await bridge.backup.chooseFolder();
            if (res && !res.canceled) { await reload(); toast('تم اختيار مجلد النسخ الاحتياطي'); }
            refresh();
        } catch (_) { toast('تعذّر فتح نافذة اختيار المجلد', 'err'); }
        setBusy('');
    };
    const saveNow = async () => {
        setBusy('save');
        try {
            const res = await saveBackupNow();
            toast('تم حفظ النسخة الاحتياطية الآن');
            setStatus(res);
            await reload();
        } catch (e) {
            toast(e && e.code === 'secret' ? 'رُفض الحفظ: وُجد نمط سرّي في البيانات' : 'تعذّر الحفظ — اختر مجلداً أولاً', 'err');
        }
        setBusy('');
    };
    const restore = async () => {
        setBusy('restore');
        try {
            const payload = await bridge.backup.restore();
            const plan = restorePlan(payload);
            for (const [k, v] of Object.entries(plan.settings)) {
                if (k !== 'backup_folder') await bridge.settings.set(k, v).catch(() => {});
            }
            applyLocal(plan);
            const current = await bridge.bookmarks.list().catch(() => []);
            const have = new Set((Array.isArray(current) ? current : []).map((b) => String(b && b.id != null ? b.id : b)));
            for (const b of plan.bookmarks) {
                const id = b && b.id != null ? b.id : b;
                if (id != null && !have.has(String(id))) await bridge.bookmarks.toggle(id).catch(() => {});
            }
            for (const w of plan.widgets) {
                if (w && w.widgetId) await bridge.widgets.create(w.widgetId, w).catch(() => {});
            }
            await reload();
            toast('تمت الاستعادة — أعد فتح الصفحات لترى بياناتك');
        } catch (_) { toast('تعذّرت الاستعادة — تأكد من وجود ملف النسخة في المجلد', 'err'); }
        setBusy('');
    };

    return (
        <Section title="النسخ الاحتياطي">
            {!available ? (
                <Row icon={<HardDrive size={16} />} name="مجلد النسخ الاحتياطي"
                    desc="على سطح المكتب تختار مجلداً ويحفظ رُكن نسختك فيه تلقائياً. على الموبايل لم تُبنَ هذه الميزة بعد — بياناتك محفوظة على الجهاز فقط حالياً">
                    <span className="badge off">سطح المكتب فقط حالياً</span>
                </Row>
            ) : (<>
                <div className="dl-settings-folder">
                    <span className="dl-folder-icon"><FolderOpen size={18} /></span>
                    <div className="dl-folder-body">
                        <span className="dl-section-label">مجلد النسخ الاحتياطي</span>
                        <span className="dl-folder-path" dir={folder ? 'ltr' : undefined} title={folder}>
                            {folder || 'لم يُختر مجلد بعد — اختر مجلداً وسيحفظ رُكن نسختك فيه'}
                        </span>
                        <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                            {lastSaved
                                ? `آخر حفظ: ${new Date(lastSaved).toLocaleString('ar-EG')}${status && status.prevExists ? ' · توجد نسخة سابقة للتراجع' : ''}`
                                : 'لا توجد نسخة محفوظة بعد'}
                        </span>
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={choose}>
                            <FolderOpen size={14} /> اختيار مجلد
                        </button>
                        <button type="button" className="btn btn-gold btn-sm" disabled={busy || !folder} onClick={saveNow}>
                            {busy === 'save' ? <Loader2 size={14} className="spinner" /> : <HardDrive size={14} />} احفظ الآن
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !folder} onClick={restore}>
                            {busy === 'restore' ? <Loader2 size={14} className="spinner" /> : <RefreshCw size={14} />} استعادة
                        </button>
                    </div>
                </div>
                <Row icon={<HardDrive size={16} />} name="الحفظ التلقائي"
                    desc="بعد أي تغيير بنحو ٢٠ ثانية تُحدَّث النسخة في مجلدك، مع الاحتفاظ بالملف السابق كنسخة تراجع. النسخة لا تحتوي كلمات مرور أو مفاتيح أبداً">
                    <Toggle on={settings.backup_auto !== false} onChange={(v) => t('backup_auto', v)} />
                </Row>
            </>)}
        </Section>
    );
}

/* Per-prayer iqama editor (§5.7): minutes after adhan OR absolute time. */
function IqamaSection({ settings, save }) {
    const iqama = normalizeIqama(settings.iqama);
    const setEntry = (key, entry) => save('iqama', { ...iqama, [key]: entry });
    return (
        <Section title="مواقيت إقامة المسجد">
            <p className="text-muted stage5-note" style={{ marginTop: 2 }}>
                لكل صلاة: دقائق بعد الأذان أو وقت ثابت — تظهر في صفوف المواقيت وبطاقة الصلاة التالية والويدجتات.
                اتركها فارغة لتظهر شرطة صريحة بدل رقم غير مضبوط. تُحفظ محلياً دون أي خدمة بحث.
            </p>
            {IQAMA_KEYS.map((key) => {
                const entry = iqama[key];
                const mode = entry ? entry.mode : 'none';
                return (
                    <Row key={key} icon={<Clock size={16} />} name={`إقامة ${IQAMA_NAMES[key]}`}
                        desc={entry ? (entry.mode === 'minutes' ? `بعد الأذان بـ ${entry.value.toLocaleString('ar-EG')} دقيقة` : `الساعة ${entry.value}`) : 'غير مضبوطة — تظهر شرطة'}>
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                            <span className="seg" role="group" aria-label={`طريقة إقامة ${IQAMA_NAMES[key]}`}>
                                <button className={mode === 'none' ? 'on' : ''} onClick={() => setEntry(key, null)}>بدون</button>
                                <button className={mode === 'minutes' ? 'on' : ''}
                                    onClick={() => setEntry(key, { mode: 'minutes', value: entry && entry.mode === 'minutes' ? entry.value : 20 })}>دقائق</button>
                                <button className={mode === 'time' ? 'on' : ''}
                                    onClick={() => setEntry(key, { mode: 'time', value: entry && entry.mode === 'time' ? entry.value : '05:30' })}>وقت ثابت</button>
                            </span>
                            {mode === 'minutes' ? (
                                <input className="input" type="number" min="0" max="180" style={{ width: 90 }}
                                    aria-label={`دقائق إقامة ${IQAMA_NAMES[key]}`} value={entry.value}
                                    onChange={(e) => setEntry(key, { mode: 'minutes', value: Number(e.target.value) || 0 })} />
                            ) : null}
                            {mode === 'time' ? (
                                <input className="input" type="time" style={{ width: 130 }}
                                    aria-label={`وقت إقامة ${IQAMA_NAMES[key]}`} value={entry.value}
                                    onChange={(e) => { if (e.target.value) setEntry(key, { mode: 'time', value: e.target.value }); }} />
                            ) : null}
                        </div>
                    </Row>
                );
            })}
        </Section>
    );
}

/* Hijri occasions (§5.9): 13 occasions, day + evening-before, off default. */
function OccasionsSection({ settings, save }) {
    const upcoming = upcomingOccasions(new Date(), 13);
    const dateOf = Object.fromEntries(upcoming.map((o) => [o.id, o]));
    return (
        <Section title="تنبيهات المناسبات الهجرية">
            <p className="text-muted stage5-note" style={{ marginTop: 2 }}>
                ثلاث عشرة مناسبة — كلها مُعطَّلة افتراضياً. فعّل ما تريده: تنبيه يوم المناسبة و/أو مساء اليوم السابق.
            </p>
            <div className="occasions-grid">
                {OCCASIONS.map((o) => {
                    const prefs = occasionPrefs(settings, o.id);
                    const next = dateOf[o.id];
                    return (
                        <div key={o.id} className={`occasion-row ${prefs.day || prefs.eve ? 'on' : ''}`}>
                            <div className="occasion-info">
                                <span className="occasion-name">{o.name}</span>
                                <span className="text-muted">
                                    {next ? next.date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
                                </span>
                            </div>
                            <label className="occasion-check">
                                <input type="checkbox" checked={prefs.day}
                                    onChange={(e) => save('occasions', setOccasionPref(settings, o.id, { day: e.target.checked }))} />
                                يومها
                            </label>
                            <label className="occasion-check">
                                <input type="checkbox" checked={prefs.eve}
                                    onChange={(e) => save('occasions', setOccasionPref(settings, o.id, { eve: e.target.checked }))} />
                                مساء قبلها
                            </label>
                        </div>
                    );
                })}
            </div>
        </Section>
    );
}

export default function SettingsPage({ initialTab = 'appearance' }) {
    const [tab, setTab] = useState(initialTab);
    const { settings, setSetting, reload } = useSettings();
    const { toast } = useToasts();
    const online = useNetwork();
    const [appVersion, setAppVersion] = useState('');
    const [sounds, setSounds] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [checking, setChecking] = useState(false);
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

    /* Manual update check: the update modal appears automatically via the
     * updates:available event pushed from the main process. */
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
            reload().catch(() => {});
        }
    };
    const lastUpdateCheck = settings.last_update_check
        ? new Date(settings.last_update_check).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
        : 'لم يتم التحقق بعد';

    return (
        <>
        <div className="page settings-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><Settings2 size={24} color="var(--accent)" /> الإعدادات</h1>
                <p className="page-sub">تخصيص المظهر والأصوات والتنبيهات وتنزيلات المحاضرات</p>
            </div>
            <div className="settings-tabs" role="tablist" aria-label="أقسام الإعدادات">
                {/* Owner-only tab: hidden from everyone else. Local owner
                    mode reveals tools on this device; server power stays
                    with rukn_moderators + RLS (docs/COURSES.md). */}
                {[...SETTINGS_TABS, ...(settings?.books_owner_mode === true ? [['owner', 'إدارة المالك']] : [])].map(([id, label]) => (
                    <button key={id} role="tab" aria-selected={tab === id}
                        className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
                ))}
            </div>
            {tab === 'account' ? <><SyncSettings toast={toast} reload={reload} /><OwnerPanel toast={toast} /></> : null}
            {tab === 'owner' && settings?.books_owner_mode === true ? (
                <><OwnerPanel toast={toast} /><UserCoursesPanel basePeople={[]} ownerControls toast={toast} ownerOnly /></>
            ) : null}
            {tab === 'about' ? <AboutPage embedded /> : null}
            {tab === 'widgets' ? (<>
            <Section title="ويدجتات سطح المكتب">
                <Row icon={<LayoutGrid size={16} />} name="استوديو الويدجتات"
                    desc="كتالوج كامل بمعاينة حية: الصلاة التالية، المواقيت، الورد، الأذكار، المسبحة وغيرها — كل نسخة بتصميمها وموضعها المستقل على سطح المكتب">
                    <button type="button" className="btn btn-gold" onClick={() => navigate('/widgets')}>
                        <MonitorUp size={16} /> فتح الاستوديو
                    </button>
                </Row>
                <Row icon={<LayoutGrid size={16} />} name="استعادة الويدجتات عند التشغيل"
                    desc="إعادة فتح نوافذ الويدجتات التي كانت مفتوحة في الجلسة السابقة بمواضعها وإعداداتها">
                    <Toggle on={settings.widgets_restore_on_launch !== false}
                        onChange={(v) => t('widgets_restore_on_launch', v)} />
                </Row>
                <Row icon={<Clock size={16} />} name="دقائق الإقامة بعد الأذان"
                    desc="تظهر في ويدجت الصلاة التالية — اتركها فارغة لتظهر شرطة صريحة بدل رقم غير مضبوط">
                    <input className="input" type="number" min="0" max="180" style={{ width: 110 }}
                        placeholder="—"
                        value={settings.iqama_minutes == null ? '' : settings.iqama_minutes}
                        onChange={(e) => save('iqama_minutes', e.target.value === '' ? null : Number(e.target.value))} />
                </Row>
            </Section>
            <Section title="أنواع الويدجتات">
                <div className="home-plan-chips" style={{ justifyContent: 'flex-start' }} aria-label="أنواع الويدجتات">
                    {['الصلاة التالية', 'المواقيت', 'الورد', 'الأذكار', 'المسبحة', 'التاريخ الهجري'].map((label) => (
                        <button key={label} type="button" className="chip" onClick={() => navigate('/widgets')}>{label}</button>
                    ))}
                </div>
                <p className="text-2" style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.9, marginTop: 10 }}>
                    الويدجتات هنا في الإعدادات عشان الرئيسية تفضل لعبادتك اليومية: الصلاة التالية والورد وبطاقة اليوم.
                </p>
            </Section>
            </>) : null}
            {tab === 'appearance' ? (<>

            <Section title="المظهر">
                <Row icon={settings.dark_mode ? <Moon size={16} /> : <Sun size={16} />} name="الوضع الليلي" desc="تبديل ألوان التطبيق بين الداكن والفاتح">
                    <Toggle on={settings.dark_mode} onChange={(v) => t('dark_mode', v)} />
                </Row>
                <div style={{ padding: '14px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>سمة التطبيق</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 4 }}>
                        اختر المظهر — السمة الحالية: <b style={{ color: 'var(--accent)' }}>{(THEMES.find((x) => x.value === (settings.theme_name || 'charcoal-amber')) || THEMES[0]).label}</b>
                    </div>
                    <div className="theme-grid" role="radiogroup" aria-label="سمة التطبيق">
                        {THEMES.map((th) => {
                            const active = (settings.theme_name || 'charcoal-amber') === th.value;
                            return (
                                <button key={th.value} type="button" role="radio" aria-checked={active}
                                    className={`theme-swatch ${active ? 'on' : ''}`}
                                    onClick={() => {
                                        t('theme_name', th.value);
                                        /* theme changes every surface: the mushaf
                                           default follows (dark <-> cream-gold);
                                           a deliberate white/blue/olive pick stays */
                                        const lightTheme = ['light', 'sand', 'ivory-mushaf', 'desert-terracotta'].includes(th.value);
                                        if (lightTheme && (settings.mushaf_color || 'dark') === 'dark') save('mushaf_color', 'sepia');
                                        if (!lightTheme && settings.mushaf_color === 'sepia') save('mushaf_color', 'dark');
                                    }}>
                                    <span className="swatch-dot" style={{ background: th.swatch }} />
                                    <span className="swatch-name">{th.label}</span>
                                    {active ? <span className="swatch-check">✓</span> : null}
                                </button>
                            );
                        })}
                    </div>
                </div>
                <div style={{ padding: '14px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>خلفية هيرو الرئيسية</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 8 }}>
                        تصميم بطاقة التحية والصلاة التالية أعلى الرئيسية — سبعة تصميمات مختلفة هادئة تتكيّف مع السمة (كريمي في الفاتح، داكنة مطفية في الليلي). الحالية: <b style={{ color: 'var(--accent)' }}>{(HOME_HEROES.find((h) => h.key === normalizeHomeHero(settings.home_hero_bg)) || HOME_HEROES[0]).label}</b>
                    </div>
                    <HeroBackgroundPicker
                        value={settings.home_hero_bg}
                        light={['light', 'sand', 'ivory-mushaf', 'desert-terracotta'].includes(settings.theme_name)}
                        onPick={(key) => t('home_hero_bg', key)}
                    />
                </div>
                <div style={{ padding: '14px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>أقسام الرئيسية</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 4 }}>
                        الرئيسية افتراضياً لعبادتك اليومية فقط: الصلاة التالية وورد اليوم وبكرة وتقدم الختمة وأذكار الوقت.
                        «تصفح التطبيق» مخفي افتراضياً — فعّله هنا لو تحبه.
                    </div>
                    {HOME_CARDS.map((card) => {
                        const layout = normalizeHomeLayout(settings.home_layout);
                        const on = !layout.hidden.includes(card.id);
                        return (
                            <Row key={card.id} icon={<LayoutGrid size={16} />} name={card.label} desc={card.desc}>
                                <Toggle on={on} onChange={(v) => t('home_layout', homeLayoutReducer(layout, { type: 'setHidden', id: card.id, hidden: !v }))} />
                            </Row>
                        );
                    })}
                </div>
                <div style={{ padding: '14px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>خلفية التطبيق</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 4 }}>
                        تظهر خلف الشاشات — صفحات القراءة تبقى نظيفة. الافتراضية «هادئة حسب الوقت»: أخضر غامق هادئ يتغير مع الفجر والضحى والمغرب والليل، وفي السمة الفاتحة كريمي دافئ كورق المصحف. «الهادئة» ألوانها مطفية عشان الأيقونات تبقى واضحة فوقها، وكل الخلفيات القديمة موجودة كما هي. الحالية: <b style={{ color: 'var(--accent)' }}>{(WALLPAPERS.find((w) => w.key === normalizeWallpaper(settings.bg_wallpaper)) || WALLPAPERS[0]).label}</b>
                    </div>
                    {/* Each group is its own full-width block: a single shared
                        grid squeezed groups of 6/9/6/1 into fixed columns and
                        left empty cells (voids) beside the tiles. Per-group
                        flex rows stretch every row edge-to-edge instead. */}
                    <div className="wallpaper-picker" role="radiogroup" aria-label="خلفية التطبيق">
                        {[['calm', 'هادئة — تحت الأيقونات', 'مطفية ومن غير تفاصيل مزعجة في النص'], ['scene', 'مشاهد', ''], ['classic', 'كلاسيك', ''], ['none', 'بسيطة', '']].map(([group, title, hint]) => (
                            <div key={group} className={`wallpaper-group-block wallpaper-group-${group}`}>
                                <div className="wallpaper-group">{title}{hint ? <small>{hint}</small> : null}</div>
                                <div className="wallpaper-grid">
                                    {WALLPAPERS.filter((w) => w.group === group).map((w) => {
                                        const active = normalizeWallpaper(settings.bg_wallpaper) === w.key;
                                        return (
                                            <button key={w.key} type="button" role="radio" aria-checked={active}
                                                className={`wallpaper-tile ${active ? 'on' : ''}`}
                                                onClick={() => t('bg_wallpaper', w.key)}>
                                                <span className={`wp-art wp-${w.key}`}>
                                                    {w.key !== 'none' ? <WallpaperScene wallpaper={w.key} className="wp-scene" light={['light', 'sand', 'ivory-mushaf', 'desert-terracotta'].includes(settings.theme_name)} /> : null}
                                                </span>
                                                <span className="wp-label">{w.label}</span>
                                                {active ? <span className="wp-check">✓</span> : null}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                <div style={{ padding: '10px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>شريط التنقل السفلي (الموبايل)</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 8 }}>
                        اختر حتى {MAX_BOTTOM_ITEMS.toLocaleString('ar-EG')} وجهات — «القائمة» ثابتة وتفتح الدرج.
                    </div>
                    <div className="row settings-nav-chips" style={{ flexWrap: 'wrap', gap: 8 }}>
                        {ALL_NAV_ITEMS.map((it) => {
                            const current = normalizeBottomItems(settings.nav_bottom_items);
                            const on = current.includes(it.to);
                            return (
                                <button key={it.to} type="button" aria-pressed={on}
                                    className={`chip ${on ? 'active' : ''}`}
                                    onClick={() => {
                                        const next = on
                                            ? current.filter((r) => r !== it.to)
                                            : [...current, it.to].slice(0, MAX_BOTTOM_ITEMS);
                                        if (next.length) t('nav_bottom_items', next);
                                    }}>
                                    {it.label}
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

            <Section title="القراءة">
                <div style={{ padding: '14px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>تصميم عرض المصحف</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 8 }}>
                        ده اختيار الشكل والتخطيط بس — شكل الصفحتين والإطار والأدوات والكروت الجانبية — ومالوش علاقة باللون.
                        المعاينة مرسومة بلون المصحف اللي مختاره تحت، فهتشوف كل تصميم بلونك. بيتطبق فوراً وبيتحفظ.
                        الحالي: <b style={{ color: 'var(--accent)' }}>{mushafDesign(settings.mushaf_design).label}</b>
                    </div>
                    <MushafDesignPicker
                        value={normalizeMushafDesign(settings.mushaf_design)}
                        color={normalizeMushafColor(settings.mushaf_color)}
                        onPick={(v) => {
                            const d = mushafDesign(v);
                            t('mushaf_design', d.value);
                            toast(`تصميم المصحف: ${d.label}`);
                        }}
                    />
                </div>
                <div style={{ padding: '14px 4px 6px' }}>
                    <div className="s-name" style={{ fontSize: 'var(--font-md)', fontWeight: 700, marginBottom: 4 }}>لون المصحف</div>
                    <div className="s-desc" style={{ fontSize: 'var(--font-xs)', color: 'var(--muted)', marginBottom: 8 }}>
                        ده اختيار اللون بس — لون الصفحة والنص والإطار — وكل الألوان الخمسة بتشتغل مع أي تصميم من الأربعة.
                        تغيير اللون مش بيغيّر التصميم، وتغيير التصميم مش بيغيّر اللون. بيتطبق فوراً وبيتحفظ.
                        الحالي: <b style={{ color: 'var(--accent)' }}>{(MUSHAF_THEMES.find((x) => x.value === normalizeMushafColor(settings.mushaf_color)) || MUSHAF_THEMES[0]).label}</b>
                    </div>
                    <MushafColorPicker
                        tint={normalizeMushafColor(settings.mushaf_color)}
                        onPick={(v) => {
                            save('mushaf_color', v);
                            toast(`لون المصحف: ${(MUSHAF_THEMES.find((x) => x.value === v) || {}).label || v}`);
                        }}
                    />
                </div>
                <Row icon={<BookOpen size={16} />} name="طريقة القراءة" desc="تقليب صفحات المصحف المدني أو التمرير المستمر للأسفل. تُحفظ وتعمل في كل السور">
                    <span className="seg">
                        <button className={(settings.reading_mode || 'scroll') === 'scroll' ? 'on' : ''} onClick={() => t('reading_mode', 'scroll')}>تمرير للأسفل</button>
                        <button className={settings.reading_mode === 'flip' ? 'on' : ''} onClick={() => t('reading_mode', 'flip')}>تقليب الصفحات</button>
                    </span>
                </Row>
                <Row icon={<BookOpen size={16} />} name="عرض المصحف" desc="صفحتان متقابلتان كالكتاب المفتوح، أو صفحة واحدة، أو تلقائي حسب عرض النافذة">
                    <span className="seg">
                        {[['auto', 'تلقائي'], ['spread', 'صفحتان'], ['single', 'صفحة']].map(([v, label]) => (
                            <button key={v} className={(settings.mushaf_view || 'auto') === v ? 'on' : ''} onClick={() => t('mushaf_view', v)}>{label}</button>
                        ))}
                    </span>
                </Row>
                <Row icon={<BookOpen size={16} />} name="إبقاء الشاشة مستيقظة" desc="منع إطفاء الشاشة أثناء قراءة المصحف">
                    <Toggle on={Boolean(settings.keep_awake_reading)} onChange={(v) => t('keep_awake_reading', v)} />
                </Row>
                <Row icon={<Maximize size={16} />} name="ملء الشاشة" desc="قراءة بملء الشاشة على ويندوز ولينكس — تُخفى القوائم ويبقى المصحف فقط. داخل القارئ: F11 أو F للدخول، وEsc للخروج">
                    <button className="btn btn-gold btn-sm" onClick={() => { requestFullscreenOnNextReader(); window.location.hash = '#/quran/1'; }}>
                        <Maximize size={14} /> فتح المصحف بملء الشاشة
                    </button>
                </Row>
            </Section>

            <Section title="إمكانية الوصول والتمرير التلقائي">
                <Row icon={<BookOpen size={16} />} name="تمرير تلقائي أثناء القراءة" desc="في وضع تمرير المصحف: الصفحة تنزل لوحدها بالسرعة اللي تختارها، وتقدر توقفها من شريط أدوات السورة">
                    <Toggle on={Boolean(settings.reading_auto_scroll)} onChange={(v) => t('reading_auto_scroll', v)} />
                </Row>
                <Row icon={<BookOpen size={16} />} name="سرعة التمرير التلقائي" desc="من ١ (بطيئة جدًا) إلى ١٠ (سريعة)">
                    <Slider value={settings.reading_auto_scroll_speed || 3} min={1} max={10}
                        onChange={(v) => save('reading_auto_scroll_speed', v)} />
                </Row>
                <Row icon={<BookOpen size={16} />} name="خط كبير" desc="تكبير خطوط الواجهة كلها لقراءة أريح">
                    <Toggle on={Boolean(settings.accessibility_large_print)} onChange={(v) => t('accessibility_large_print', v)} />
                </Row>
                <Row icon={<BookOpen size={16} />} name="تباين عالٍ" desc="نصوص وحدود أوضح وإطار تركيز ظاهر عند التنقل بلوحة المفاتيح">
                    <Toggle on={Boolean(settings.accessibility_high_contrast)} onChange={(v) => t('accessibility_high_contrast', v)} />
                </Row>
            </Section>

            </>) : null}
            {tab === 'sound' ? (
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
            ) : null}
            {tab === 'sound' && !window.__RUKN_MOBILE__ ? (
            <Section title="الخلفية وعلبة النظام">
                <Row icon={<Music size={16} />} name="التشغيل في الخلفية" desc="يبقى رُكن في علبة النظام (الشريط العلوي في Linux / منطقة الإشعارات في Windows) والصوت يكمل والنافذة مخفية">
                    <Toggle on={settings.player_background !== false} onChange={(v) => t('player_background', v)} />
                </Row>
                <Row icon={<Music size={16} />} name="الإغلاق إلى علبة النظام" desc="زر إغلاق النافذة يخفيها فقط والتلاوة تكمل — الخروج الحقيقي من أيقونة العلبة «الخروج من رُكن» وهو ما يوقف الصوت">
                    <Toggle on={settings.player_close_to_tray !== false} onChange={(v) => t('player_close_to_tray', v)} />
                </Row>
                <Row icon={<Music size={16} />} name="البدء في علبة النظام" desc="فتح رُكن مخفيًا في العلبة دون إظهار النافذة عند بدء التشغيل">
                    <Toggle on={settings.startHidden} onChange={(v) => t('startHidden', v)} />
                </Row>
                <Row icon={<BellRing size={16} />} name="إشعار عند تغيّر العنصر" desc="إشعار نظام عند انتقال التلاوة لعنصر جديد والنافذة مخفية في العلبة">
                    <Toggle on={settings.player_notify_track === true} onChange={(v) => t('player_notify_track', v)} />
                </Row>
                <Row icon={<Music size={16} />} name="مفاتيح الميديا" desc="تشغيل/إيقاف والتالي/السابق من مفاتيح الميديا في لوحة المفاتيح (يسري عند إعادة تشغيل رُكن)">
                    <Toggle on={settings.player_media_keys !== false} onChange={(v) => t('player_media_keys', v)} />
                </Row>
            </Section>
            ) : null}
            {tab === 'prayer' ? (<>
            <Section title="المواقيت">
                <Row icon={<Sunset size={16} />} name="طريقة حساب المواقيت" desc="تؤثر على دقة مواقيت الصلاة حسب منطقتك">
                    <select className="select" value={settings.Calculation || 'UmmAlQura'} onChange={(e) => t('Calculation', e.target.value)}>
                        {['UmmAlQura', 'MuslimWorldLeague', 'Egyptian', 'Karachi', 'Dubai', 'Qatar', 'Kuwait', 'Singapore', 'Turkey', 'Tehran'].map((m) => (
                            <option key={m} value={m}>{m}</option>
                        ))}
                    </select>
                </Row>
            </Section>

            <Section title="الأذان">
                <Row icon={<BellRing size={16} />} name="تنبيه الأذان" desc="إشعار داخل التطبيق عند دخول وقت كل صلاة">
                    <Toggle on={settings.notifications_adhan} onChange={(v) => t('notifications_adhan', v)} />
                </Row>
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
                <div className="athan-actions">
                    <button className="btn ghost btn-sm" onClick={importSound}>
                        <Upload size={14} /> إضافة صوت من جهازي
                    </button>
                    <button className="btn primary btn-sm" onClick={testAdhan}>
                        <BellRing size={14} /> تجربة الأذان الآن
                    </button>
                </div>
            </Section>

            <Section title="الأذكار">
                <Row icon={<BellRing size={16} />} name="تذكير الأذكار" desc="عرض ذكر عشوائي في الأوقات المحددة مع إشعار">
                    <Toggle on={settings.notifications_adhkar} onChange={(v) => t('notifications_adhkar', v)} />
                </Row>
                <Row icon={<Volume2 size={16} />} name="صوت التذكير" desc="تشغيل صوت مع تذكير أذكار الصباح والمساء">
                    <Toggle on={settings.adhkar_sound !== false} onChange={(v) => t('adhkar_sound', v)} />
                </Row>
                <Row icon={<Clock size={16} />} name="وقت أذكار الصباح" desc="إشعار وصوت عند دخول الوقت — صيغة 24 ساعة">
                    <input type="time" className="input" style={{ width: 140, textAlign: 'center' }}
                        defaultValue={settings.morning_adhkar_time ? settings.morning_adhkar_time.slice(0, 5) : ''}
                        onChange={(e) => { const v = e.target.value; if (v) save('morning_adhkar_time', v.slice(0, 5)); }} />
                </Row>
                <Row icon={<Clock size={20} />} name="وقت أذكار المساء" desc="إشعار وصوت عند التذكير — وقت (24:00)">
                    <input type="time" className="input" style={{ width: 140, textAlign: 'center' }}
                        defaultValue={settings.evening_adhkar_time ? settings.evening_adhkar_time.slice(0, 5) : ''}
                        onChange={(e) => { const v = e.target.value; if (v) save('evening_adhkar_time', v.slice(0, 5)); }} />
                </Row>
            </Section>

            <Section title="التنبيهات والقيام">
                <Row icon={<BellRing size={16} />} name="تذكير الورد اليومي" desc="إشعار سطح مكتب في الوقت الذي تختاره لقراءة ورد الختمة">
                    <div className="row" style={{ gap: 8 }}>
                        <input type="time" className="input" style={{ width: 130, textAlign: 'center' }}
                            aria-label="وقت تذكير الورد"
                            defaultValue={settings.wird_reminder_time ? settings.wird_reminder_time.slice(0, 5) : ''}
                            onChange={(e) => { if (e.target.value) save('wird_reminder_time', e.target.value.slice(0, 5)); }} />
                        <Toggle on={Boolean(settings.notifications_wird)} onChange={(v) => t('notifications_wird', v)} />
                    </div>
                </Row>
                <Row icon={<Moon size={16} />} name="تنبيه الثلث الأخير (قيام الليل)"
                    desc="إشعار عند بدء الثلث الأخير من الليل، محسوباً من المغرب إلى الفجر — مُعطَّل افتراضياً">
                    <Toggle on={Boolean(settings.qiyam_alarm)} onChange={(v) => t('qiyam_alarm', v)} />
                </Row>
                <Row icon={<BellRing size={16} />} name="تجربة إشعار" desc="إشعار نظام فوري للتأكد أن إشعارات سطح المكتب تعمل">
                    <button className="btn btn-ghost btn-sm" onClick={testAdhan}>
                        <BellRing size={14} /> إرسال إشعار تجريبي
                    </button>
                </Row>
                <Row icon={<Volume2 size={16} />} name="كتم صوت التطبيق أثناء الأذان"
                    desc="على الموبايل يُصمت رنين الهاتف تلقائياً وقت الأذان — سطح المكتب لا يتحكم في صوت النظام، فهذا الخيار يكتم أصوات رُكن الداخلية فقط أثناء الأذان">
                    <Toggle on={Boolean(settings.mute_inapp_during_adhan)} onChange={(v) => t('mute_inapp_during_adhan', v)} />
                </Row>
            </Section>

            <IqamaSection settings={settings} save={save} />

            <Section title="صوت أذان لكل صلاة">
                <p className="text-muted stage5-note" style={{ marginTop: 2 }}>
                    اختر صوتاً مختلفاً لكل صلاة (للفجر مثلاً) من الأصوات المرفقة أو التي أضفتها من جهازك.
                    «الافتراضي» يعني صوت الأذان العام أعلاه. التشغيل داخل التطبيق بالصوت المختار،
                    أما إشعار النظام فيبقى بنغمة النظام.
                </p>
                {ADHAN_PRAYERS.map((key) => (
                    <Row key={key} icon={<Music size={16} />} name={`أذان ${ADHAN_NAMES[key]}`}
                        desc={settings[adhanKeyFor(key)] ? `الصوت: ${String(settings[adhanKeyFor(key)]).replace(/\.[^.]+$/, '').replace(/_/g, ' ')}` : 'يستخدم الصوت الافتراضي'}>
                        <select className="select" style={{ minWidth: 200 }} aria-label={`صوت أذان ${ADHAN_NAMES[key]}`}
                            value={settings[adhanKeyFor(key)] || ''}
                            onChange={(e) => t(adhanKeyFor(key), e.target.value)}>
                            <option value="">الافتراضي</option>
                            {(sounds || []).map((snd) => (
                                <option key={snd.id} value={snd.file}>{snd.name}{snd.custom ? ' (خاص بي)' : ''}</option>
                            ))}
                        </select>
                    </Row>
                ))}
            </Section>

            <OccasionsSection settings={settings} save={save} />
            </>) : null}
            {tab === 'downloads' ? (
                <DownloadsSettings settings={settings} t={t} toast={toast} reload={reload} />
            ) : null}
            {tab === 'mushaf' ? <QcfSettings toast={toast} /> : null}
            {tab === 'data' ? (<>
            {window.__RUKN_MOBILE__ ? <ProfileSection settings={settings} t={t} toast={toast} /> : null}
            {!window.__RUKN_MOBILE__ ? <Section title="عام">
                <Row icon={<Settings2 size={16} />} name="التشغيل التلقائي" desc="فتح التطبيق مع بدء النظام">
                    <Toggle on={settings.autostart} onChange={(v) => t('autostart', v)} />
                </Row>
                <Row icon={<Settings2 size={16} />} name="البدء مخفياً" desc="بدء التطبيق في العلبة دون فتح النافذة">
                    <Toggle on={settings.startHidden} onChange={(v) => t('startHidden', v)} />
                </Row>
                <Row icon={<Settings2 size={16} />} name="التصغير إلى العلبة" desc="إخفاء النافذة إلى علبة النظام عند تصغيرها">
                    <Toggle on={settings.minimizeToPanel} onChange={(v) => t('minimizeToPanel', v)} />
                </Row>
            </Section> : null}

            <BackupSection settings={settings} t={t} toast={toast} reload={reload} />

            <Section title="التحديثات">
                <Row icon={<BellRing size={16} />} name="التحديث التلقائي والتنبيه" desc="يفحص رُكن الإصدارات الرسمية دورياً، ويعرض التحديث داخل التطبيق مع إشعار خارجي عند توفر إصدار جديد — التنزيل والتثبيت من داخل التطبيق">
                    <Toggle on={settings.update_notifications !== false} onChange={(v) => t('update_notifications', v)} />
                </Row>
                <Row icon={<RefreshCw size={16} />} name="كل كم يتحقق؟" desc={`الإصدار الحالي v${appVersion || '…'} · آخر تحقق: ${lastUpdateCheck}`}>
                    <select className="select" value={String(settings.update_check_interval_hours || 24)}
                        disabled={settings.update_notifications === false}
                        onChange={(e) => t('update_check_interval_hours', Number(e.target.value))}>
                        <option value="6">كل 6 ساعات</option>
                        <option value="24">يومياً</option>
                        <option value="168">أسبوعياً</option>
                    </select>
                </Row>
                <Row icon={<Download size={16} />} name="التحقق الآن" desc="فحص فوري — لو فيه إصدار جديد هتفتح نافذة التحديث للتنزيل والتثبيت من داخل التطبيق">
                    <button className="btn btn-ghost btn-sm" disabled={checking} onClick={checkUpdates}>
                        {checking ? <Loader2 size={14} className="spinner" /> : <RefreshCw size={14} />}
                        {checking ? 'جاري التحقق…' : 'تحقق الآن'}
                    </button>
                </Row>
            </Section>

            <Section title="الصيانة">
                <Row icon={<Eraser size={16} />} name="إعادة تعيين التطبيق" desc="مسح سجل البحث والعلامات المرجعية والملفات الصوتية المحمّلة وإعداداتك الشخصية — يعود التطبيق كأنه جديد">
                    <button className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
                        <Eraser size={14} /> تنظيف الآن
                    </button>
                </Row>
            </Section>

            </>) : null}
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
