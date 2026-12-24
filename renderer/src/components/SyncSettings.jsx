/* «الحساب والمزامنة» — premium free-sync account tab.
 * Google/GitHub sign-in (Supabase Auth, PKCE), light data only.
 * Every state is honest: unconfigured explains the one-time free
 * backend setup instead of pretending login works without it. */

import React, { useEffect, useState } from 'react';
import {
    Cloud, RefreshCw, ShieldCheck, Check, Ban, LogOut, Trash2,
    Loader2, WifiOff, MonitorSmartphone, KeyRound, Sparkles,
} from 'lucide-react';
import {
    getStatus, initSyncStatus, signIn, signOut, syncNow, deleteCloudData,
    saveConfig, clearConfig, getConfig, setPrefs, setDeviceName,
} from '../lib/sync-client';
import { SYNC_SECTIONS, SYNC_SECTION_LABELS, SYNC_TIER1_CATALOG, SYNC_TIER1_QUOTA } from '../lib/sync-core';
import DriveSyncCard from './DriveSyncCard';

const STATE_TEXT = {
    unconfigured: ['المزامنة لسه مش مهيّأة', 'محتاجة إعداد مجاني مرة واحدة (تحت) — وبعدها تسجيل الدخول يشتغل على كل أجهزتك'],
    'signed-out': ['مش مسجّل دخولك', 'سجّل بـ Gmail أو GitHub عشان بياناتك الخفيفة تتزامن بين أجهزتك'],
    idle: ['جاهز للمزامنة', 'اضغط «زامن دلوقتي» أو سيب المزامنة التلقائية تشتغل'],
    syncing: ['جاري المزامنة…', 'بنرفع وبننزّل أحدث نسخة من بياناتك الخفيفة'],
    synced: ['متزامن ✓', 'بياناتك الخفيفة محفوظة في حسابك ومحدّثة'],
    offline: ['في انتظار الاتصال', 'تغييراتك محفوظة على الجهاز وهتتزامن تلقائياً لما النت يرجع'],
    quota: ['الخادم المجاني وصل لحده', 'بياناتك محفوظة على الجهاز — ولو Drive موصّل، الخفيف بيتحفظ عنده مؤقتاً'], 
};

const fmtTime = (iso) => {
    if (!iso) return 'لسه ما اتزامنش';
    try {
        return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
    } catch (_) { return iso; }
};

function Toggle({ on, onChange, label }) {
    return (
        <div className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch"
            aria-checked={on} aria-label={label} tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') onChange(!on); }} />
    );
}

export default function SyncSettings({ toast, reload }) {
    const [status, setStatus] = useState(() => getStatus());
    const [busy, setBusy] = useState('');
    const [url, setUrl] = useState('');
    const [key, setKey] = useState('');
    const [showSetup, setShowSetup] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deviceName, setDeviceNameInput] = useState(status.device?.name || '');

    useEffect(() => {
        const onStatus = (e) => setStatus(e.detail || getStatus());
        window.addEventListener('rukn:sync-status', onStatus);
        initSyncStatus().then(setStatus).catch(() => {});
        return () => window.removeEventListener('rukn:sync-status', onStatus);
    }, []);

    const act = async (name, fn, okMsg) => {
        setBusy(name);
        try {
            await fn();
            setStatus(getStatus());
            if (okMsg) toast(okMsg);
            if (reload) reload();
        } catch (e) {
            toast(e.code === 'timeout' ? 'انتهت مهلة تسجيل الدخول — جرّب تاني'
                : e.code === 'unconfigured' ? 'هيّئ المزامنة الأول من قسم الإعداد تحت'
                    : 'حصلت مشكلة — جرّب تاني، بياناتك على الجهاز زي ما هي', 'err');
        } finally { setBusy(''); }
    };

    const doSignIn = (provider) => act(`in-${provider}`, async () => {
        const out = await signIn(provider);
        if (out?.redirecting) return;
        await syncNow('sign-in');
    }, 'تم تسجيل الدخول والمزامنة ✓');

    const saveBackend = () => {
        const r = saveConfig(url, key);
        if (!r.ok) { toast(r.error, 'err'); return; }
        setKey('');
        setStatus(getStatus());
        toast('اتحفظ إعداد المزامنة — سجّل دخولك دلوقتي');
    };

    const [stateTitle, stateDesc] = STATE_TEXT[status.state] || STATE_TEXT.idle;
    const user = status.user;
    const config = getConfig();

    return (
        <div className="sync-wrap">
            {/* hero / account */}
            <section className="sync-hero">
                <div className="sync-hero-glow" aria-hidden />
                <div className="sync-hero-main">
                    {user?.avatar
                        ? <img className="sync-avatar" src={user.avatar} alt="" referrerPolicy="no-referrer" />
                        : <div className="sync-avatar sync-avatar-fallback"><Cloud size={30} /></div>}
                    <div className="sync-hero-text">
                        <div className="sync-hero-kicker"><Sparkles size={14} /> مزامنة هجينة مجانية · خفيف على الخادم + Drive بتاعك للكبير</div>
                        <h2>{user ? (user.name || user.email || 'حساب رُكن') : 'حسابك في رُكن'}</h2>
                        <p>{user ? `${user.email}${user.provider ? ` · عبر ${user.provider === 'google' ? 'Google' : 'GitHub'}` : ''}` : stateDesc}</p>
                        <div className="sync-hero-badges">
                            <span className={`badge ${status.state === 'synced' ? 'ok' : status.state === 'offline' ? 'off' : ''}`}>
                                {status.state === 'offline' ? <WifiOff size={12} /> : <Check size={12} />} {stateTitle}
                            </span>
                            <span className="badge"><MonitorSmartphone size={12} /> {status.device?.name}</span>
                            <span className="badge">آخر مزامنة: {fmtTime(status.lastSyncAt)}</span>
                            {status.pending ? <span className="badge off">تغييرات في الانتظار</span> : null}
                            {status.fallback ? <span className="badge ok">احتياطي Drive شغال</span> : null}
                        </div>
                        {status.lastError ? <p className="sync-error">{status.lastError}</p> : null}
                    </div>
                </div>

                {!user ? (
                    <div className="sync-login-row">
                        <button className="sync-login-btn" disabled={Boolean(busy)} onClick={() => doSignIn('google')}>
                            {busy === 'in-google' ? <Loader2 size={18} className="spinner" /> : <span className="sync-g">G</span>}
                            تسجيل الدخول بـ Gmail
                        </button>
                        <button className="sync-login-btn dark" disabled={Boolean(busy)} onClick={() => doSignIn('github')}>
                            {busy === 'in-github' ? <Loader2 size={18} className="spinner" /> : <span className="sync-gh">GH</span>}
                            تسجيل الدخول بـ GitHub
                        </button>
                        {!status.configured ? (
                            <p className="sync-hint">الأزرار دي هتشتغل فوراً بعد إعداد الخادم المجاني مرة واحدة تحت ↓</p>
                        ) : (
                            <p className="sync-hint">هيتفتح متصفحك للتسجيل الآمن، وبعدها ترجع لرُكن تلقائياً. مفيش كلمة سر بتتخزن عندنا.</p>
                        )}
                    </div>
                ) : (
                    <div className="sync-actions-row">
                        <button className="btn btn-gold" disabled={Boolean(busy) || status.state === 'syncing'}
                            onClick={() => act('sync', () => syncNow('manual'), 'اتزامنت بياناتك ✓')}>
                            {busy === 'sync' || status.state === 'syncing'
                                ? <Loader2 size={16} className="spinner" /> : <RefreshCw size={16} />}
                            زامن دلوقتي
                        </button>
                        <button className="btn btn-ghost" disabled={Boolean(busy)}
                            onClick={() => act('out', signOut, 'تم تسجيل الخروج — بياناتك على الجهاز زي ما هي')}>
                            <LogOut size={16} /> تسجيل الخروج
                        </button>
                        {!confirmDelete ? (
                            <button className="btn btn-ghost sync-danger-ghost" disabled={Boolean(busy)}
                                onClick={() => setConfirmDelete(true)}>
                                <Trash2 size={16} /> حذف بياناتي من السحابة
                            </button>
                        ) : (
                            <span className="sync-confirm">
                                متأكد؟ هتتمسح النسخة السحابية بس، وبيانات الجهاز تفضل.
                                <button className="btn btn-danger btn-sm" disabled={Boolean(busy)}
                                    onClick={() => act('del', async () => { await deleteCloudData(); setConfirmDelete(false); }, 'اتمسحت النسخة السحابية')}>
                                    أيوه، احذف
                                </button>
                                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>إلغاء</button>
                            </span>
                        )}
                    </div>
                )}
            </section>

            <div className="sync-grid">
                {/* what syncs / never syncs */}
                <section className="card sync-card">
                    <h3><ShieldCheck size={17} /> الطبقة الأولى: إيه اللي بيروح للخادم المجاني؟</h3>
                    <ul className="sync-catalog">
                        {SYNC_TIER1_CATALOG.map((item) => (
                            <li key={item.section}><span>{item.label}</span><em>{item.typical}</em></li>
                        ))}
                    </ul>
                    <p className="sync-note">{SYNC_TIER1_QUOTA}. كل مستخدم ليه صف واحد محمي بـ Row Level Security — محدش يقدر يقرأ بيانات غيره.</p>
                    <h3 className="sync-never-title"><Ban size={16} /> وإيه اللي عمره ما بيتزامن في أي طبقة؟</h3>
                    <ul className="sync-list never">
                        <li><Ban size={15} /> الفيديوهات والمحاضرات المنزّلة</li>
                        <li><Ban size={15} /> مجلدات التنزيل ومسارات الجهاز</li>
                        <li><Ban size={15} /> رمز القفل والملف الشخصي</li>
                        <li><Ban size={15} /> سجل البحث</li>
                    </ul>
                    <p className="sync-note">
                        ملاحظات الآيات والنسخة الاحتياطية مش بيروحوا للخادم — مكانهم الطبقة التانية
                        (Drive بتاعك) وباختيارك بس. إعدادات الصلاة بتشمل موقعك اللي دخلته بنفسك —
                        اقفل قسم «الصلاة» لو مش عايزها تتزامن.
                    </p>
                </section>

                {/* section toggles + device */}
                <section className="card sync-card">
                    <h3><RefreshCw size={17} /> تحكّم في المزامنة</h3>
                    <div className="sync-toggle-row strong">
                        <div><b>المزامنة التلقائية</b><span>عند التغيير، وعند فتح التطبيق، ولما النت يرجع</span></div>
                        <Toggle label="المزامنة التلقائية" on={status.prefs.auto}
                            onChange={(v) => { setPrefs({ auto: v }); setStatus(getStatus()); }} />
                    </div>
                    {SYNC_SECTIONS.map((s) => (
                        <div className="sync-toggle-row" key={s}>
                            <div><b>{SYNC_SECTION_LABELS[s]}</b></div>
                            <Toggle label={SYNC_SECTION_LABELS[s]} on={status.prefs.enabled[s]}
                                onChange={(v) => {
                                    setPrefs({ enabled: { ...status.prefs.enabled, [s]: v } });
                                    setStatus(getStatus());
                                }} />
                        </div>
                    ))}
                    <div className="sync-device-row">
                        <label htmlFor="sync-device-name">اسم الجهاز ده</label>
                        <div className="row" style={{ gap: 8 }}>
                            <input id="sync-device-name" className="input" style={{ flex: 1 }} maxLength={40}
                                value={deviceName} onChange={(e) => setDeviceNameInput(e.target.value)} />
                            <button className="btn btn-primary btn-sm"
                                onClick={() => { setDeviceName(deviceName); setStatus(getStatus()); toast('اتحفظ اسم الجهاز'); }}>
                                حفظ
                            </button>
                        </div>
                        <span>بيظهر عشان تعرف آخر مزامنة جت منين. عند التعارض: الأحدث يكسب، وعدّادات الأذكار بتتجمع بالأعلى فمفيش ذكر بيضيع.</span>
                    </div>
                </section>
            </div>

            <DriveSyncCard toast={toast} reload={reload} />

            {/* one-time free backend setup */}
            <section className="card sync-card sync-setup">
                <button className="sync-setup-head" onClick={() => setShowSetup((v) => !v)} aria-expanded={showSetup}>
                    <span><KeyRound size={17} /> إعداد الخادم المجاني (مرة واحدة)</span>
                    <span className={`badge ${status.configured ? 'ok' : 'off'}`}>
                        {status.configured
                            ? (status.configSource === 'build' ? 'مهيّأ في النسخة دي ✓' : 'مهيّأ على الجهاز ده ✓')
                            : 'لسه مش مهيّأ'}
                    </span>
                    <span className="sync-chevron">{showSetup ? '▴' : '▾'}</span>
                </button>
                {showSetup ? (
                    <div className="sync-setup-body">
                        <ol className="sync-steps">
                            <li>اعمل مشروع مجاني على <b>Supabase</b> (الخطة المجانية: 500MB و50 ألف مستخدم شهرياً — أكتر من كفاية لبيانات خفيفة).</li>
                            <li>من SQL Editor شغّل ملف <code>supabase/migrations/20261224000000_rukn_sync.sql</code> اللي في مستودع رُكن (بيعمل الجدول وقواعد الخصوصية).</li>
                            <li>فعّل تسجيل الدخول بـ <b>Google</b> و<b>GitHub</b> من Authentication ← Providers، وحط رابط الرجوع اللي Supabase هيعرضه في إعدادات كل مزوّد.</li>
                            <li>من Authentication ← URL Configuration ضيف روابط الرجوع: <code>http://127.0.0.1:*/auth/callback</code> للكمبيوتر و<code>rukn://auth/callback</code> للأندرويد.</li>
                            <li>انسخ <b>Project URL</b> و<b>Publishable key</b> والصقهم تحت — أو حطهم في <code>.env</code> وقت البناء عشان كل المستخدمين يلاقوها جاهزة. المفتاح العام آمن للنشر؛ المفتاح السري <code>service_role</code> ممنوع تماماً والتطبيق بيرفضه.</li>
                        </ol>
                        <p className="sync-note">
                            تنبيه صادق: مشروع Supabase المجاني بيقف مؤقتاً لو مفيش نشاط أسبوع كامل،
                            وبيتصحّى من لوحة التحكم. طول ما فيه مستخدمين بيفتحوا رُكن، مش هيقف.
                            التفاصيل الكاملة في <code>docs/SYNC.md</code>.
                        </p>
                        {status.configSource !== 'build' ? (
                            <>
                                <div className="sync-config-grid">
                                    <input className="input" dir="ltr" placeholder="https://xxxx.supabase.co"
                                        value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Project URL" />
                                    <input className="input" dir="ltr" placeholder="Publishable key (sb_publishable_…)"
                                        value={key} onChange={(e) => setKey(e.target.value)} aria-label="Publishable key" />
                                    <button className="btn btn-gold" onClick={saveBackend} disabled={!url || !key}>
                                        حفظ الإعداد
                                    </button>
                                </div>
                                {config ? (
                                    <p className="sync-note">
                                        الإعداد الحالي: <code dir="ltr">{config.url}</code>
                                        {' · '}
                                        <button className="sync-link-btn" onClick={() => { clearConfig(); setStatus(getStatus()); toast('اتشال إعداد الخادم من الجهاز ده'); }}>
                                            إزالة من الجهاز ده
                                        </button>
                                    </p>
                                ) : null}
                            </>
                        ) : (
                            <p className="sync-note">النسخة دي مبنية بإعداد خادم جاهز — المستخدم مش محتاج يعمل أي خطوة.</p>
                        )}
                    </div>
                ) : null}
            </section>
        </div>
    );
}
