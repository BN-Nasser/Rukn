import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenText, ChevronLeft, ChevronRight, Loader2, ScrollText, Search } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { composeSeerahText, filterSeerah, seerahPeople, seerahStats } from '../lib/seerah-core';
import EmptyState from '../components/EmptyState';
import PremiumReader from '../components/PremiumReader';

/* السير: سيرة النبي ﷺ (ابن هشام) وسير الصحابة (سير أعلام النبلاء) —
 * كل سيرة تُفتح في القارئ المرقّم: صفحات كاملة بتقليب يمين وشمال أو
 * تمرير لتحت، فهرس بالأقسام، بحث، قلم وملاحظات، واستئناف من حيث وقفت.
 * النص حرفي كما هو في الحزمة، لا يُعدَّل. */
export default function SeerahPage() {
    const [people, setPeople] = useState(null);
    const [error, setError] = useState(false);
    const [q, setQ] = useState('');
    const [sel, setSel] = useState(null);

    useEffect(() => {
        bridge.data('seer')
            .then((d) => setPeople(seerahPeople(d)))
            .catch(() => setError(true));
    }, []);

    const shown = useMemo(() => filterSeerah(people || [], q), [people, q]);
    const hero = shown.find((p) => p.category === 'prophet');
    const rest = shown.filter((p) => p !== hero);

    if (sel) {
        return (
            <div className="page reader-page">
                <div className="reader-bar">
                    <button className="btn btn-ghost btn-sm" onClick={() => setSel(null)}>
                        <ChevronRight size={14} /> السير
                    </button>
                    <span className="reader-bar-title">{sel.name} — {sel.title}</span>
                </div>
                <PremiumReader embedded
                    id={`seerah:${sel.id}`}
                    title={sel.name}
                    subtitle={[sel.title, sel.dates].filter(Boolean).join(' · ')}
                    text={composeSeerahText(sel)} />
            </div>
        );
    }

    if (error) {
        return (
            <div className="page">
                <EmptyState icon="search" title="السير غير متوفرة" desc="تعذر تحميل حزمة السير المدمجة." />
            </div>
        );
    }
    if (!people) {
        return <div className="loading-block"><Loader2 size={30} className="spinner" /><span>جاري تحميل السير…</span></div>;
    }

    const card = (p) => {
        const stats = seerahStats(p);
        return (
            <button key={p.id} type="button" className="seerah-card" onClick={() => setSel(p)}>
                <span className="seerah-card-ico"><ScrollText size={24} /></span>
                <span className="seerah-card-body">
                    <b>{p.name}</b>
                    <i>{p.title}{p.dates ? ` · ${p.dates}` : ''}</i>
                    <i>{stats.sections.toLocaleString('ar-EG')} قسم · {stats.words.toLocaleString('ar-EG')} كلمة تقريبًا</i>
                </span>
                <ChevronLeft size={18} className="text-muted" />
            </button>
        );
    };

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpenText size={24} color="var(--accent)" /> السير</h1>
                <p className="page-sub">
                    سيرة النبي ﷺ لابن هشام وسير الصحابة من سير أعلام النبلاء — نصوص كاملة حرفية،
                    تُقرأ صفحاتٍ مرقّمة بتقليب أو تمرير، مع فهرس وبحث واستئناف
                </p>
            </div>

            <div className="search-shell mb-16">
                <Search size={16} className="search-icon" />
                <input className="input" placeholder="ابحث في السير (النبي، أبو بكر، عمر، خالد…)"
                    value={q} onChange={(e) => setQ(e.target.value)} />
            </div>

            {hero ? (
                <button type="button" className="seerah-hero mb-16" onClick={() => setSel(hero)}>
                    <span className="seerah-hero-ico"><BookOpenText size={34} /></span>
                    <span className="seerah-hero-body">
                        <b>سيرة {hero.name}</b>
                        <i>{hero.title} · السيرة النبوية لابن هشام كاملة — {seerahStats(hero).sections.toLocaleString('ar-EG')} قسمًا
                            · {seerahStats(hero).words.toLocaleString('ar-EG')} كلمة تقريبًا، صفحات مرقّمة بفهرس كامل</i>
                    </span>
                    <ChevronLeft size={22} className="text-muted" />
                </button>
            ) : null}

            {rest.length ? (
                <div className="grid grid-2">{rest.map(card)}</div>
            ) : (!hero ? <EmptyState icon="search" title="لا توجد سيرة مطابقة" desc="جرّب اسمًا آخر." /> : null)}
        </div>
    );
}
