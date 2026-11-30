import React, { useEffect, useState } from 'react';
import { Info, BookOpen, Code2, ShieldCheck, Heart, Sparkles, Globe, Terminal, AlertTriangle, CheckCircle2, Copy, RefreshCw } from 'lucide-react';
import * as bridge from '../lib/bridge';
import logo from '../assets/logo.png';

const SOURCES = [
    { name: 'مصحف المدينة النبوية (مجمع الملك فهد)', desc: 'نص المصحف والرسم العثماني' },
    { name: 'موقع نداء الإيمان / المكتبة الشاملة', desc: 'الخطب والفتاوى والمقالات' },
    { name: 'aladhan / prayer-times', desc: 'خوارزميات حساب مواقيت الصلاة (تُحسب محلياً)' },
    { name: 'server11.mp3quran.net', desc: 'تلاوات القرآن الكريم' },
    { name: 'almanac / muslim-library', desc: 'كتب إلكترونية (PDF)' },
];

export default function AboutPage() {
    const [version, setVersion] = useState('4.0.0');
    const [appPath, setAppPath] = useState('');
    /* Rukn 1.1.13 — official website with a repair flow: opening must
     * never fail silently. status: idle | opening | failed | repairing
     * | repaired | repair-failed. */
    const [websiteStatus, setWebsiteStatus] = useState('idle');
    const [websiteError, setWebsiteError] = useState('');
    const [copied, setCopied] = useState(false);

    const openWebsite = async () => {
        setWebsiteStatus('opening');
        setWebsiteError('');
        try {
            const res = await bridge.website.open();
            if (res && res.ok) { setWebsiteStatus('idle'); return; }
            setWebsiteError(res && res.error ? String(res.error) : 'تعذّر فتح المتصفح');
            setWebsiteStatus('failed');
        } catch (e) {
            setWebsiteError('تعذّر فتح المتصفح');
            setWebsiteStatus('failed');
        }
    };

    const repairWebsite = async () => {
        setWebsiteStatus('repairing');
        setWebsiteError('');
        try {
            const res = await bridge.website.repair();
            if (res && res.ok) setWebsiteStatus('repaired');
            else {
                setWebsiteError(res && res.error ? String(res.error) : 'تعذّر فتح الطرفية');
                setWebsiteStatus('repair-failed');
            }
        } catch (_) {
            setWebsiteError('تعذّر فتح الطرفية');
            setWebsiteStatus('repair-failed');
        }
    };

    const copyWebsiteUrl = async () => {
        try {
            await navigator.clipboard.writeText(bridge.WEBSITE_URL);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (_) { /* clipboard unavailable — the URL stays visible */ }
    };

    useEffect(() => {
        bridge.app.version().then(setVersion).catch(() => {});
        bridge.app.path().then(setAppPath).catch(() => {});
    }, []);

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><Info size={24} color="var(--accent)" /> عن التطبيق</h1>
            </div>

            <div className="card fade-in mb-16" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="row" style={{ gap: 12 }}>
                    <span style={{ display: 'grid', placeItems: 'center', width: 56, height: 56, borderRadius: 16, background: 'var(--accent-soft)', boxShadow: '0 4px 14px var(--accent-soft)', overflow: 'hidden' }}>
                        <img src={logo} alt="شعار رُكن" style={{ width: '100%', height: '100%', objectFit: 'contain', userSelect: 'none' }} draggable={false} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 900, fontSize: 20 }}>رُكن</div>
                        <div className="row" style={{ gap: 8, marginTop: 3 }}>
                            <span className="badge ok" style={{ fontSize: 11 }} dir="ltr">v.{version}</span>
                            <span className="badge" style={{ fontSize: 11 }}>نسخة سطح المكتب</span>
                        </div>
                    </div>
                </div>

                <p className="text-2" style={{ fontSize: 13, lineHeight: 2, margin: 0 }}>
                    تطبيق ومكتبة إسلامية تعمل دون اتصال: مصحف بخط عثماني، خطب وفتاوى وكتب، أذكار وتسبيح
                    ومواقيت صلاة — تُحسب كلها محلياً على جهازك. لا يُرسل موقعك أو بياناتك إلى أي جهة خارجية؛
                    الإنترنت يُستخدم فقط لتحميل التلاوات وتحديث المكتبة عند طلبك — وعند استخدام التحديد التلقائي
                    للموقع يُرسل عنوان IP فقط إلى خدمة تحديد الموقع لتحديد مدينتك تقريبياً.
                </p>

                <div className="row wrap" style={{ gap: 8 }}>
                    <span className="badge" style={{ gap: 6, display: 'inline-flex', alignItems: 'center' }}>
                        <ShieldCheck size={12} /> يعمل دون حساب — المزامنة اختيارية ومجانية
                    </span>
                </div>
            </div>

            <div className="grid grid-2 mb-16">
                <div className="card fade-in" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="row" style={{ gap: 8 }}>
                        <Code2 size={17} color="var(--accent)" />
                        <div style={{ fontWeight: 800, fontSize: 14 }}>التقنيات</div>
                    </div>
                    <p className="text-2" style={{ fontSize: 12.5, lineHeight: 1.9, margin: 0 }}>
                        Electron · React · Vite · Node.js — واجهة وخدمات محلية، بدون خادم أو خدمات طرف ثالث.
                    </p>
                </div>
                <div className="card fade-in" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="row" style={{ gap: 8 }}>
                        <ShieldCheck size={17} color="var(--success)" />
                        <div style={{ fontWeight: 800, fontSize: 14 }}>الخصوصية</div>
                    </div>
                    <p className="text-2" style={{ fontSize: 12.5, lineHeight: 1.9, margin: 0 }}>
                        كل بياناتك (المكتبة، التسبيحات، الإحداثيات، الإعدادات) مخزّنة محلياً في:
                        <br /><span dir="ltr" style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>{appPath || '…'}</span>
                    </p>
                </div>
            </div>

            {/* <div className="card fade-in mb-16" style={{ padding: '22px 26px' }}>
                <div className="row" style={{ gap: 8, marginBottom: 12 }}>
                    <BookOpen size={18} color="var(--gold)" />
                    <div style={{ fontWeight: 800, fontSize: 15 }}>المصادر</div>
                </div>
                {SOURCES.map((s) => (
                    <div key={s.name} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                        <div>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{s.name}</div>
                            <div className="text-muted" style={{ fontSize: 11.5, fontWeight: 600 }}>{s.desc}</div>
                        </div>
                    </div>
                ))}
            </div> */}

            <div className="card fade-in mb-16" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--gold)', background: 'var(--gold-soft)' }}>
                <div className="row" style={{ gap: 8 }}>
                    <Globe size={17} color="var(--gold)" />
                    <div style={{ fontWeight: 800, fontSize: 14 }}>الموقع الرسمي</div>
                </div>
                <p className="text-2" style={{ fontSize: 12.5, lineHeight: 1.9, margin: 0 }}>
                    موقع رُكن الرسمي — التحميل وآخر الإصدارات:
                    <br /><span dir="ltr" style={{ fontSize: 12, fontWeight: 700 }}>{bridge.WEBSITE_URL}</span>
                </p>
                <div className="row wrap" style={{ gap: 8 }}>
                    <button className="btn btn-primary btn-sm" onClick={openWebsite} disabled={websiteStatus === 'opening' || websiteStatus === 'repairing'}>
                        <Globe size={14} /> {websiteStatus === 'opening' ? 'جارٍ فتح الموقع…' : 'فتح الموقع الرسمي'}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={copyWebsiteUrl}>
                        <Copy size={14} /> {copied ? 'تم النسخ' : 'نسخ الرابط'}
                    </button>
                </div>
                {websiteStatus === 'failed' || websiteStatus === 'repair-failed' ? (
                    <div style={{ padding: '12px 14px', borderRadius: 10, background: 'color-mix(in srgb, var(--danger) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--danger) 30%, transparent)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 13 }}>
                            <AlertTriangle size={16} color="var(--danger)" />
                            تعذّر فتح الموقع الرسمي في المتصفح{websiteError ? ` (${websiteError})` : ''}
                        </span>
                        <span className="text-2" style={{ fontSize: 12.5, lineHeight: 1.9 }}>
                            يمكنك إعادة المحاولة، أو إصلاح ذلك تلقائياً من الطرفية: ستُفتح نافذة طرفية أمامك تفحص الموقع وتحاول فتحه من جديد.
                        </span>
                        <span className="row wrap" style={{ gap: 8 }}>
                            <button className="btn btn-ghost btn-sm" onClick={openWebsite}>
                                <RefreshCw size={14} /> إعادة المحاولة
                            </button>
                            <button className="btn btn-primary btn-sm" onClick={repairWebsite} disabled={websiteStatus === 'repairing'}>
                                <Terminal size={14} /> {websiteStatus === 'repairing' ? 'جارٍ فتح الطرفية…' : 'إصلاح تلقائي من الطرفية'}
                            </button>
                        </span>
                    </div>
                ) : null}
                {websiteStatus === 'repaired' ? (
                    <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--gold-soft)', border: '1px solid var(--gold-soft)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 13 }}>
                            <CheckCircle2 size={16} color="var(--gold)" />
                            فُتحت الطرفية أمامك ونفّذت فحص الموقع
                        </span>
                        <span className="text-2" style={{ fontSize: 12.5, lineHeight: 1.9 }}>
                            إن ظهر الموقع في المتصفح فقد تم الإصلاح. وإن استمرت المشكلة، انسخ الرابط أعلاه والصقه في متصفحك مباشرة.
                        </span>
                    </div>
                ) : null}
            </div>

            <div className="card fade-in" style={{ padding: '18px 22px', display: 'flex', alignItems: 'center', gap: 10, borderColor: 'var(--gold)', background: 'var(--gold-soft)' }}>
                <Heart size={17} color="var(--gold)" />
                <span style={{ fontWeight: 700, fontSize: 13 }}>
                   هذا التطبيق صدقة جارية لكل من ساهم فيه أو نشره — ولا تحرمونا من دعائكم.
                </span>
            </div>

            <div className="row" style={{ justifyContent: 'center', gap: 6, marginTop: 18, color: 'var(--muted)', fontSize: 12, fontWeight: 700 }}>
                <span>المطوّر: محمد ناصر (بالنصر)</span>
            </div>
        </div>
    );
}
