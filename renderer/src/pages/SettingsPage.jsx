import React, { useEffect, useRef, useState } from 'react';
import { Sunset, BellRing, Settings2, Moon, Sun, Volume2, BookOpen, Clock, Info, Download, Wifi, WifiOff, Music, Upload, Play, Trash2, Eraser, AlertTriangle, Loader2, RefreshCw, Maximize, MapPin, Hand, Monitor, Sparkles, Check } from 'lucide-react';
import { useSettings, useToasts, useNetwork } from '../lib/hooks';
import * as bridge from '../lib/bridge';
import { requestFullscreenOnNextReader } from '../lib/fullscreen';
import { normalizeCountInputs } from '../lib/adhkar-counter';
import { normalizePopupSettings, POPUP_INTERVALS } from '../lib/popup';
import { normalizeAdhanBells, ADHAN_MODES } from '../lib/prayer-time';
import { CUSTOM_ADHKAR_CATEGORIES } from '../lib/custom-content';
import { locationStatus } from '../lib/location';
import SyncStatus from '../components/SyncStatus';
import { loadProfile } from '../lib/account';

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

/* Theme picker: eight premium themes, stored as settings.theme_name. */
const THEMES = [
    { value: 'gold-dark', label: 'ذهبي داكن', swatch: 'linear-gradient(135deg, #0a0908 55%, #d9b45b 55%)' },
    { value: 'dark',      label: 'داكن',      swatch: 'linear-gradient(135deg, #0c1117 55%, #2dd4bf 55%)' },
    { value: 'light',     label: 'فاتح',      swatch: 'linear-gradient(135deg, #f6f4ee 55%, #0f766e 55%)' },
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
    /* Rukn 1.1.6: counts of the user's own adhkar/duas (shown as a hint
     * next to the pop-up content toggles). */
    const [customCounts, setCustomCounts] = useState({ adhkar: 0, duas: 0 });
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
     * updates:available event pushed from the main process. The repo is
     * private, so the signed-in GitHub token (if any) is passed along —
     * without it GitHub answers 404 and the UI says so honestly. */
    const checkUpdates = async () => {
        setChecking(true);
        try {
            const profile = loadProfile();
            const res = await bridge.updates.check(profile && profile.token ? { token: profile.token } : {});
            if (res?.authRequired) {
                toast('الريبو خاص — سجّل دخولك بحساب GitHub من صفحة الحساب لفحص التحديثات', 'err');
            } else if (res?.error) {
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
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><Settings2 size={24} color="var(--accent)" /> الإعدادات</h1>
                <p className="page-sub">تخصيص المظهر والأصوات والتنبيهات</p>
            </div>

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

            <Section title="الحساب والمزامنة">
                <Row icon={<Wifi size={16} />} name="الحساب والمزامنة" desc="حسابٌ واحد، وختمتك تتبعك أينما كنت. مجاني واختياري؛ دون حساب يعمل التطبيق كاملاً دون اتصال">
                    <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <SyncStatus status={loadProfile().user ? 'synced' : 'signed-out'} lastSyncAt={loadProfile().lastSyncAt || 0} />
                        <button className="btn btn-gold btn-sm" onClick={() => { window.location.hash = '#/account'; }}>فتح صفحة الحساب</button>
                    </span>
                </Row>
            </Section>

            <Section title="القراءة">
                <Row icon={<BookOpen size={16} />} name="طريقة القراءة" desc="صفحة واحدة فقط — إما التمرير المستمر للأسفل أو تقليب الصفحة بالأسهم الجانبية. تُحفظ وتعمل في كل السور">
                    <span className="seg">
                        <button className={(settings.reading_mode || 'scroll') === 'scroll' ? 'on' : ''} onClick={() => t('reading_mode', 'scroll')}>تمرير للأسفل</button>
                        <button className={settings.reading_mode === 'flip' ? 'on' : ''} onClick={() => t('reading_mode', 'flip')}>تقليب بالأسهم الجانبية</button>
                    </span>
                </Row>
                <Row icon={<Maximize size={16} />} name="ملء الشاشة" desc="قراءة بملء الشاشة على ويندوز ولينكس — تُخفى القوائم ويبقى المصحف فقط. داخل القارئ: F11 أو F للدخول، وEsc للخروج">
                    <button className="btn btn-gold btn-sm" onClick={() => { requestFullscreenOnNextReader(); window.location.hash = '#/quran/1'; }}>
                        <Maximize size={14} /> فتح المصحف بملء الشاشة
                    </button>
                </Row>
            </Section>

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
            </Section>

            <Section title="المواقيت">
                <Row icon={<Sunset size={16} />} name="طريقة حساب المواقيت" desc="تؤثر على دقة مواقيت الصلاة حسب منطقتك">
                    <select className="select" value={settings.Calculation || 'UmmAlQura'} onChange={(e) => t('Calculation', e.target.value)}>
                        {['UmmAlQura', 'MuslimWorldLeague', 'Egyptian', 'Karachi', 'Dubai', 'Qatar', 'Kuwait', 'Singapore', 'Turkey', 'Tehran'].map((m) => (
                            <option key={m} value={m}>{m}</option>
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
                <div className="athan-actions">
                    <button className="btn ghost btn-sm" onClick={importSound}>
                        <Upload size={14} /> إضافة صوت من جهازي
                    </button>
                    <button className="btn primary btn-sm" onClick={testAdhan}>
                        <BellRing size={14} /> تجربة الأذان الآن
                    </button>
                </div>
            </Section>

            {/* Rukn 1.1.6: dedicated notifications area — one group per
                area, each with its own controls. The prayer bells below
                write the same `adhan_bells` setting as the Prayer tab
                bells, so both places stay in sync. */}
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
                    <div className="notif-group-head"><Sparkles size={16} /> الرسائل المنبثقة الدورية</div>
                    <div className="notif-group-desc">رسالة منبثقة كل فترة من الأذكار والأدعية — تظهر أعلى الشاشة، اضغط عليها فتختفي وتفتح التطبيق. تعمل والبرنامج مفتوح (حتى وهو مصغّر)</div>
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

            <Section title="عام">
                <Row icon={<Settings2 size={16} />} name="التشغيل التلقائي" desc="فتح التطبيق مع بدء النظام">
                    <Toggle on={settings.autostart} onChange={(v) => t('autostart', v)} />
                </Row>
                {/* Rukn 1.1.5: mini prayer widget at login */}
                <Row icon={<Monitor size={16} />} name="مصغّر الصلاة عند بدء التشغيل" desc="فتح نافذة الصلاة الصغيرة تلقائياً مع تشغيل الجهاز (تعمل على Linux و Windows)">
                    <Toggle on={settings.prayer_widget_autostart} onChange={(v) => t('prayer_widget_autostart', v)} />
                </Row>
                <Row icon={<Settings2 size={16} />} name="البدء مخفياً" desc="بدء التطبيق في العلبة دون فتح النافذة">
                    <Toggle on={settings.startHidden} onChange={(v) => t('startHidden', v)} />
                </Row>
                <Row icon={<Settings2 size={16} />} name="التصغير إلى العلبة" desc="إخفاء النافذة إلى علبة النظام عند الإغلاق">
                    <Toggle on={settings.minimizeToPanel} onChange={(v) => t('minimizeToPanel', v)} />
                </Row>
            </Section>

            <Section title="التحديثات">
                <Row icon={<BellRing size={16} />} name="التنبيه بالتحديثات" desc="التحقق تلقائياً من إصدار جديد عند تشغيل التطبيق وإشعارك به">
                    <Toggle on={settings.update_notifications !== false} onChange={(v) => t('update_notifications', v)} />
                </Row>
                <Row icon={<RefreshCw size={16} />} name="التحقق الآن" desc="فحص المستودع الرسمي على GitHub بحثاً عن نسخة أحدث">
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
