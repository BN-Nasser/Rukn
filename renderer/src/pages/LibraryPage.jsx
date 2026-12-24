import React, { useEffect, useState } from 'react';
import { GraduationCap, ScrollText, Scale, Landmark, HelpCircle, ChevronLeft, BookOpen, BookOpenText } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';

const SECTIONS = [
    { to: '/books', label: 'كتبي ومكتبة المجتمع', desc: 'كتبك الخاصة ومجلداتك، وكتب المجتمع المعتمدة للتنزيل والقراءة', icon: BookOpen },
    { to: '/courses', label: 'الدورات', desc: 'دورات ومحاضرات مصوّرة بأقسامها', icon: GraduationCap, key: 'courses' },
    { to: '/khutbah', label: 'الخطب', desc: 'خطب ومحاضرات مكتوبة', icon: ScrollText },
    { to: '/fatwas', label: 'الفتاوى', desc: 'فتاوى موثّقة بمصادرها', icon: Scale },
    { to: '/seerah', label: 'السير', desc: 'سيرة النبي ﷺ لابن هشام وسير الصحابة — صفحات مرقّمة بفهرس', icon: BookOpenText },
    { to: '/history', label: 'التاريخ الإسلامي', desc: 'أحداث من سيرة النبي ﷺ والصحابة والعلماء', icon: Landmark },
    { to: '/questions', label: 'أسئلة إسلامية', desc: 'أسئلة وأجوبة واختبارات', icon: HelpCircle },
];

/* المكتبة hub (Stage 3): one tab, sections inside. */
export default function LibraryPage() {
    const [courseStats, setCourseStats] = useState(null);
    const [featured, setFeatured] = useState([]);
    useEffect(() => {
        bridge.data('courses').then((d) => {
            const people = d.people || [];
            setCourseStats({
                people: people.length,
                courses: people.reduce((n, p) => n + (p.courses || []).length, 0),
                videos: people.reduce((n, p) => n + (p.courses || []).reduce((m, c) => m + (c.videos || []).length, 0), 0),
            });
            /* 9 featured = three full rows on desktop, no orphan row/void */
            setFeatured(people.flatMap((p) => (p.courses || []).slice(0, 3).map((c) => ({ p, c }))).slice(0, 9));
        }).catch(() => {});
    }, []);
    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">المكتبة</h1>
                <p className="page-sub">الدورات والخطب والفتاوى والتاريخ والأسئلة — كلها في مكان واحد</p>
            </div>
            <div className="library-grid">
                {SECTIONS.map((s) => {
                    const Icon = s.icon;
                    return (
                        <button key={s.to} className="library-card" onClick={() => navigate(s.to)}>
                            <span className="library-card-ico"><Icon size={24} /></span>
                            <span className="library-card-body">
                                <b>{s.label}</b>
                                <i>{s.key === 'courses' && courseStats
                                    ? `${courseStats.courses.toLocaleString('ar-EG')} دورة · ${courseStats.videos.toLocaleString('ar-EG')} محاضرة · ${courseStats.people.toLocaleString('ar-EG')} محاضرين`
                                    : s.desc}</i>
                            </span>
                            <ChevronLeft size={18} className="text-muted" />
                        </button>
                    );
                })}
            </div>
            {featured.length ? (
                <section className="library-featured">
                    <h2>دورات مختارة</h2>
                    <div className="grid grid-3 courses-grid">
                        {featured.map(({ p, c }) => (
                            <button key={`${p.id}/${c.id}`} type="button" className="card card-hover course-card"
                                onClick={() => navigate(`/courses/${p.id}/${c.id}`)}>
                                {c.thumbnail ? <img className="course-thumb" src={c.thumbnail} alt="" loading="lazy"
                                    onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                                <span className="course-card-body">
                                    <span className="course-card-title">{c.title}</span>
                                    <span className="text-muted course-card-meta">{p.name} · {(c.videos || []).length.toLocaleString('ar-EG')} محاضرة</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
