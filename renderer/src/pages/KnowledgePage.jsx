import React, { useEffect, useState } from 'react';
import { ScrollText, Scale, Landmark, HelpCircle, ChevronLeft, BookOpenText, Search, Sparkles } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';

/* المعرفة hub: everything that used to sit under المكتبة besides the
 * books themselves and الدورات (both now main tabs of their own) —
 * الخطب والفتاوى والسير والتاريخ الإسلامي والأسئلة, grouped in one tab.
 * Counts come live from the bundled library, never hard-coded. */
const SECTIONS = [
    { to: '/khutbah', label: 'الخطب', desc: 'خطب ومحاضرات مكتوبة بملحقاتها ومصادرها', icon: ScrollText, type: 'khutbahs', unit: 'خطبة' },
    { to: '/fatwas', label: 'الفتاوى', desc: 'فتاوى موثّقة بمصادرها، مرتّبة بتصنيفاتها', icon: Scale, type: 'fatwa', unit: 'فتوى' },
    { to: '/seerah', label: 'السير', desc: 'سيرة النبي ﷺ لابن هشام وسير الصحابة — صفحات مرقّمة بفهرس وبحث', icon: BookOpenText },
    { to: '/history', label: 'التاريخ الإسلامي', desc: 'أحداث من سيرة النبي ﷺ والصحابة والعلماء عبر القرون', icon: Landmark, type: 'history', unit: 'حدثًا ومقالًا' },
    { to: '/questions', label: 'أسئلة إسلامية', desc: 'أسئلة وأجوبة واختبارات تفاعلية بمستويات متدرجة', icon: HelpCircle, type: 'quiz', unit: 'سؤالًا' },
    { to: '/companion', label: 'رفيق اليوم', desc: 'قضاء الصلوات والزكاة وأسماء الله الحسنى وقصص الأنبياء والحج والسفر والبحث الصوتي', icon: Sparkles },
];

export default function KnowledgePage() {
    const [counts, setCounts] = useState({});
    useEffect(() => {
        let alive = true;
        for (const s of SECTIONS) {
            if (!s.type) continue;
            bridge.library.list({ type: s.type, page: 1, perPage: 1 })
                .then((d) => { if (alive && d && typeof d.total === 'number') setCounts((c) => ({ ...c, [s.type]: d.total })); })
                .catch(() => {});
        }
        return () => { alive = false; };
    }, []);
    return (
        <div className="page knowledge-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">المعرفة</h1>
                <p className="page-sub">الخطب والفتاوى والسير والتاريخ الإسلامي والأسئلة — كنوز مكتوبة تقرأها وتدوّر فيها من مكان واحد</p>
            </div>
            <div className="library-grid knowledge-grid">
                {SECTIONS.map((s) => {
                    const Icon = s.icon;
                    const n = s.type ? counts[s.type] : null;
                    return (
                        <button key={s.to} className="library-card knowledge-card" onClick={() => navigate(s.to)}>
                            <span className="library-card-ico"><Icon size={24} /></span>
                            <span className="library-card-body">
                                <b>{s.label}</b>
                                <i>{s.desc}</i>
                                {n ? <em className="knowledge-count">{n.toLocaleString('ar-EG')} {s.unit}</em> : null}
                            </span>
                            <ChevronLeft size={18} className="text-muted" />
                        </button>
                    );
                })}
            </div>
            <button type="button" className="knowledge-search-strip" onClick={() => navigate('/search')}>
                <span className="library-card-ico"><Search size={22} /></span>
                <span className="library-card-body">
                    <b>ابحث في المعرفة كلها</b>
                    <i>بحث عربي ذكي عبر الخطب والفتاوى والتاريخ والأسئلة — بتصحيح إملائي وترجيح دلالي</i>
                </span>
                <ChevronLeft size={18} className="text-muted" />
            </button>
            <section className="card knowledge-stats" aria-label="مكتبة المعرفة بالأرقام">
                <h3>مكتبة المعرفة بالأرقام</h3>
                <div className="knowledge-stats-grid">
                    {SECTIONS.filter((x) => x.type).map((x) => (
                        <button key={x.to} type="button" className="knowledge-stat" onClick={() => navigate(x.to)}>
                            <b>{counts[x.type] ? counts[x.type].toLocaleString('ar-EG') : '…'}</b>
                            <span>{x.unit} في {x.label}</span>
                        </button>
                    ))}
                </div>
                <p>كلها مكتوبة ومحفوظة على جهازك — تقرأ وتدوّر فيها من غير إنترنت، وبحث واحد بيجمعها كلها.</p>
            </section>
        </div>
    );
}
