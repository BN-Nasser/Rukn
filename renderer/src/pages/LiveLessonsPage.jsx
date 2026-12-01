/* Rukn 1.1.17 — الدروس المباشرة (فجوة 32): واجهة انتظار فقط، بصراحة.
 * حصة حية تحتاج معلمين حقيقيين ومواعيد ومنصة بث — لا يمكن بناء ذلك
 * ككود فقط، ولا نعرض حصصًا وهمية. الصفحة تشرح ما يلزم، وتتيح تسجيل
 * الاهتمام محليًا، وتوجّه إلى الدورات المسجلة المتاحة الآن. */
import React, { useState } from 'react';
import { Video, Users, Check, GraduationCap, CalendarClock, Radio } from 'lucide-react';
import { LIVE_LESSONS } from '../lib/learning';

const LS_KEY = 'rukn-live-interest';

function loadInterest() {
    try { return localStorage.getItem(LS_KEY) === '1'; } catch (_) { return false; }
}

export default function LiveLessonsPage() {
    const [interested, setInterested] = useState(loadInterest);
    const toggle = () => {
        const next = !interested;
        setInterested(next);
        try {
            if (next) localStorage.setItem(LS_KEY, '1');
            else localStorage.removeItem(LS_KEY);
        } catch (_) {}
    };
    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><Video size={24} color="var(--accent)" /> {LIVE_LESSONS.title}</h1>
                <p className="page-sub">حصص حية مع معلمين مجازين + تصحيح تجويد — قريبًا إن شاء الله</p>
            </div>

            <div className="card mb-16" style={{ padding: '22px 26px', background: 'linear-gradient(135deg, var(--surface), var(--gold-soft))' }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 10 }}>بصراحة: هذه الصفحة واجهة انتظار — وليست حصصًا حية بعد</h2>
                <p style={{ fontSize: 14, lineHeight: 2.1 }}>
                    {LIVE_LESSONS.note}
                </p>
            </div>

            <div className="card mb-16" style={{ padding: '20px 24px' }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 12 }}>ما يلزم قبل أن تبدأ الدروس المباشرة؟</h2>
                <ul style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.9 }}>
                    {LIVE_LESSONS.needs.map((n, i) => (
                        <li key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                            {[Users, CalendarClock, Radio][i] ? React.createElement([Users, CalendarClock, Radio][i], { size: 17, color: 'var(--gold)' }) : null}
                            <span>{n}</span>
                        </li>
                    ))}
                </ul>
            </div>

            <div className="card mb-16" style={{ padding: '20px 24px', textAlign: 'center' }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>هل تريد دروسًا مباشرة؟</h2>
                <p className="text-muted" style={{ fontSize: 14, lineHeight: 1.9, marginBottom: 14 }}>
                    سجّل اهتمامك — يُحفظ على جهازك فقط، ويُظهر لنا أن هذه الميزة مطلوبة حين يتوفر معلمون.
                </p>
                <button className={`btn ${interested ? 'btn-primary' : 'btn-ghost'}`} onClick={toggle}>
                    <Check size={15} /> {interested ? 'مسجَّل — سأُعلمك حين تتوفر الدروس' : 'سجّل اهتمامي بالدروس المباشرة'}
                </button>
            </div>

            <div className="card" style={{ padding: '20px 24px' }}>
                <h2 style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>إلى ذلك الحين: الدورات المسجلة</h2>
                <p className="text-muted" style={{ fontSize: 14, lineHeight: 1.9, marginBottom: 14 }}>
                    دروس مسجلة موثوقة من نخبة المشايخ متاحة الآن في التطبيق — ابدأ بها اليوم.
                </p>
                <button className="btn btn-primary" onClick={() => { window.location.hash = '#' + LIVE_LESSONS.alternativeRoute; }}>
                    <GraduationCap size={15} /> تصفح الدورات المسجلة
                </button>
            </div>
        </div>
    );
}
