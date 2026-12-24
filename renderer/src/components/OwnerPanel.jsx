/* «لوحة المالك» — visible ONLY when the server confirms ownership
 * (rukn_am_owner). Aggregates only: the owner never sees users'
 * private tasks/files/notes here. Every action is server-checked
 * and audit-logged; this component grants nothing by itself. */

import React, { useCallback, useEffect, useState } from 'react';
import {
    Crown, Users, Database, Activity, Megaphone, ToggleLeft,
    Ban, ScrollText, ShieldCheck, RefreshCw, Loader2, EyeOff,
} from 'lucide-react';
import {
    amOwner, ownerOverview, listAnnouncements, publishAnnouncement,
    setAnnouncementActive, listFlags, setFlag, listBans, banUser,
    unbanUser, listAudit,
} from '../lib/owner-client';
import { quotaState, syncHealth, formatBytesAr, auditLabel } from '../lib/owner-core';

const num = (n) => new Intl.NumberFormat('ar-EG').format(Number(n) || 0);
const when = (iso) => {
    try {
        return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
            .format(new Date(iso));
    } catch (_) { return iso || ''; }
};

function Stat({ icon, value, label, hint }) {
    return (
        <div className="owner-stat">
            <span className="owner-stat-ico">{icon}</span>
            <b>{value}</b><span>{label}</span>
            {hint ? <small>{hint}</small> : null}
        </div>
    );
}

export default function OwnerPanel({ toast, preview = null }) {
    const [isOwner, setIsOwner] = useState(Boolean(preview));
    const [data, setData] = useState(preview);
    const [busy, setBusy] = useState('');
    const [ann, setAnn] = useState({ title: '', body: '', level: 'info', days: '' });
    const [ban, setBan] = useState({ userId: '', reason: '', days: '' });

    const load = useCallback(async () => {
        if (preview) return;
        setBusy('load');
        try {
            const [overview, announcements, flags, bans, audit] = await Promise.all([
                ownerOverview(), listAnnouncements(), listFlags(), listBans(), listAudit(30),
            ]);
            setData({ overview, announcements, flags, bans, audit });
        } catch (_) {
            toast?.('تعذّر تحميل لوحة المالك — جرّب تاني', 'err');
        } finally { setBusy(''); }
    }, [preview, toast]);

    useEffect(() => {
        if (preview) return;
        let live = true;
        amOwner().then((ok) => {
            if (!live) return;
            setIsOwner(ok);
            if (ok) load();
        });
        return () => { live = false; };
    }, [preview, load]);

    if (!isOwner) return null;
    const o = data?.overview || {};
    const quota = quotaState(o.db_bytes, o.db_quota_bytes);
    const health = syncHealth(o);

    const act = async (name, fn, okMsg) => {
        if (preview) { toast?.('دي معاينة — الإجراءات بتشتغل بحساب المالك الحقيقي'); return; }
        setBusy(name);
        try { await fn(); toast?.(okMsg); await load(); }
        catch (e) { toast?.(e.code === 'invalid' ? e.message : 'الخادم رفض الإجراء أو حصلت مشكلة', 'err'); }
        finally { setBusy(''); }
    };

    return (
        <section className="owner-panel" aria-label="لوحة المالك">
            <header className="owner-head">
                <div>
                    <div className="owner-kicker"><Crown size={15} /> لوحة المالك · صلاحية من الخادم</div>
                    <h2>إدارة رُكن</h2>
                    <p>أرقام مجمّعة بس — بيانات المستخدمين الخاصة مش ظاهرة هنا أبدًا،
                        وأي إجراء بيتسجل في سجل التدقيق.</p>
                </div>
                <button className="btn" disabled={busy === 'load'} onClick={load}>
                    {busy === 'load' ? <Loader2 size={16} className="spinner" /> : <RefreshCw size={16} />} تحديث
                </button>
            </header>

            <div className="owner-stats">
                <Stat icon={<Users size={19} />} value={num(o.users_total)} label="مستخدم مسجل"
                    hint={`+${num(o.users_new_7d)} آخر أسبوع`} />
                <Stat icon={<Activity size={19} />} value={num(o.sync_active_24h)} label="زامنوا آخر 24 ساعة"
                    hint={`${num(o.sync_users)} عندهم مزامنة`} />
                <Stat icon={<Database size={19} />} value={formatBytesAr(o.sync_bytes_total)}
                    label="بيانات مزامنة خفيفة" hint={`متوسط ${formatBytesAr(o.sync_bytes_avg)} للمستخدم`} />
                <Stat icon={<ShieldCheck size={19} />} value={num(o.pending_books)} label="كتب بانتظار المراجعة"
                    hint={`${num(o.open_reports)} بلاغ مفتوح`} />
            </div>

            <div className="owner-grid">
                <div className="card sync-card">
                    <h3><Database size={17} /> الكوتا وحالة المزامنة</h3>
                    <div className="sync-quota">
                        قاعدة البيانات {formatBytesAr(o.db_bytes)} من {formatBytesAr(o.db_quota_bytes)}
                        {' '}({quota.pct.toFixed(1)}٪) — {quota.label}
                        <div className="sync-quota-bar owner-quota-bar">
                            <div className={quota.level} style={{ width: `${Math.max(1, quota.pct)}%` }} />
                        </div>
                    </div>
                    <ul className="sync-catalog">
                        <li><span>حالة المزامنة العامة</span><em>{health.label}</em></li>
                        <li><span>كتابات النهارده</span><em>{num(o.today_writes)} من {num(o.today_users)} مستخدم</em></li>
                        <li><span>حجم كتابات النهارده</span><em>{formatBytesAr(o.today_bytes)}</em></li>
                        <li><span>أكبر صف مزامنة</span><em>{formatBytesAr(o.sync_bytes_max)} / 256 ك.ب</em></li>
                        <li><span>حسابات محظورة</span><em>{num(o.bans_active)}</em></li>
                        <li><span>موافقات دعم نشيطة</span><em>{num(o.support_grants_active)}</em></li>
                    </ul>
                    <p className="sync-note"><EyeOff size={13} /> الخصوصية صلبة: مفيش هنا مهام أو ملفات
                        أو ملاحظات أي مستخدم. الوصول للدعم محتاج موافقة المستخدم نفسه،
                        بيوري بيانات وصفية بس، وبيتسجل.</p>
                </div>

                <div className="card sync-card">
                    <h3><ToggleLeft size={17} /> مفاتيح المزايا</h3>
                    <p className="sync-note" style={{ marginTop: 0 }}>تفعيل أو إيقاف من غير تحديث جديد للبرنامج.</p>
                    {(data?.flags || []).map((f) => (
                        <div className="sync-toggle-row" key={f.key}>
                            <div><b>{f.label || f.key}</b><span dir="ltr">{f.key}</span></div>
                            <div className={`toggle ${f.enabled ? 'on' : ''}`} role="switch"
                                aria-checked={f.enabled} aria-label={f.label || f.key} tabIndex={0}
                                onClick={() => act(`flag-${f.key}`, () => setFlag(f.key, !f.enabled),
                                    f.enabled ? 'اتوقفت الميزة' : 'اتفعّلت الميزة')} />
                        </div>
                    ))}
                </div>
            </div>

            <div className="owner-grid">
                <div className="card sync-card">
                    <h3><Megaphone size={17} /> إعلان لكل المستخدمين</h3>
                    <div className="owner-form">
                        <input className="input" placeholder="عنوان الإعلان" value={ann.title}
                            onChange={(e) => setAnn({ ...ann, title: e.target.value })} />
                        <textarea className="input" rows={3} placeholder="نص الإعلان (اختياري)"
                            value={ann.body} onChange={(e) => setAnn({ ...ann, body: e.target.value })} />
                        <div className="owner-form-row">
                            <select className="input" value={ann.level}
                                onChange={(e) => setAnn({ ...ann, level: e.target.value })}>
                                <option value="info">معلومة</option>
                                <option value="success">خبر حلو</option>
                                <option value="warning">تنبيه</option>
                            </select>
                            <input className="input" type="number" min="1" max="365"
                                placeholder="يظهر كام يوم؟ (فاضي = دائم)" value={ann.days}
                                onChange={(e) => setAnn({ ...ann, days: e.target.value })} />
                            <button className="btn primary" disabled={Boolean(busy)}
                                onClick={() => act('ann', async () => {
                                    await publishAnnouncement(ann);
                                    setAnn({ title: '', body: '', level: 'info', days: '' });
                                }, 'اتنشر الإعلان ✓')}>نشر</button>
                        </div>
                    </div>
                    {(data?.announcements || []).slice(0, 5).map((a) => (
                        <div className="sync-toggle-row" key={a.id}>
                            <div><b>{a.title}</b><span>{a.active ? 'ظاهر دلوقتي' : 'موقوف'} · {when(a.created_at)}</span></div>
                            <button className="btn" onClick={() => act(`ann-${a.id}`,
                                () => setAnnouncementActive(a.id, !a.active),
                                a.active ? 'اتوقف الإعلان' : 'رجع الإعلان')}>
                                {a.active ? 'إيقاف' : 'تفعيل'}
                            </button>
                        </div>
                    ))}
                </div>

                <div className="card sync-card">
                    <h3><Ban size={17} /> حظر حساب مسيء</h3>
                    <div className="owner-form">
                        <input className="input" dir="ltr" placeholder="User UUID (من بلاغ أو كتاب)"
                            value={ban.userId} onChange={(e) => setBan({ ...ban, userId: e.target.value })} />
                        <div className="owner-form-row">
                            <input className="input" placeholder="السبب" value={ban.reason}
                                onChange={(e) => setBan({ ...ban, reason: e.target.value })} />
                            <input className="input" type="number" min="1"
                                placeholder="أيام (فاضي = دائم)" value={ban.days}
                                onChange={(e) => setBan({ ...ban, days: e.target.value })} />
                            <button className="btn danger" disabled={Boolean(busy)}
                                onClick={() => act('ban', async () => {
                                    await banUser(ban);
                                    setBan({ userId: '', reason: '', days: '' });
                                }, 'اتحظر الحساب')}>حظر</button>
                        </div>
                    </div>
                    {(data?.bans || []).slice(0, 5).map((b) => (
                        <div className="sync-toggle-row" key={b.user_id}>
                            <div><b dir="ltr" className="owner-uuid">{b.user_id}</b>
                                <span>{b.reason || 'من غير سبب'} · {b.expires_at ? `لحد ${when(b.expires_at)}` : 'دائم'}</span></div>
                            <button className="btn" onClick={() => act(`unban-${b.user_id}`,
                                () => unbanUser(b.user_id), 'اترفع الحظر')}>رفع الحظر</button>
                        </div>
                    ))}
                    {!(data?.bans || []).length
                        ? <p className="sync-note">مفيش حسابات محظورة.</p> : null}
                </div>
            </div>

            <div className="card sync-card">
                <h3><ScrollText size={17} /> سجل التدقيق</h3>
                {(data?.audit || []).slice(0, 12).map((row) => (
                    <div className="owner-audit-row" key={row.id}>
                        <b>{auditLabel(row.action)}</b>
                        <span dir="ltr" className="owner-uuid">{row.target_id || '—'}</span>
                        <time>{when(row.created_at)}</time>
                    </div>
                ))}
                {!(data?.audit || []).length
                    ? <p className="sync-note">لسه مفيش إجراءات مالك متسجلة.</p> : null}
            </div>
        </section>
    );
}
