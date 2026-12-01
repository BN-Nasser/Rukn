/* Wudu & prayer guide (دليل الوضوء والصلاة) — Rukn 1.1.17.
 * Steps of wudu and how to pray, with SVG line illustrations
 * (no emoji icons — every icon below is an inline SVG path).
 * The one quoted hadith is VERBATIM with exact attribution
 * (صحيح البخاري 135، verified on sunnah.com 2026-12-01). */

import React, { useState } from 'react';
import { Droplets, BookOpen, AlertTriangle, Quote } from 'lucide-react';
import { WUDU_STEPS, PRAYER_STEPS, WUDU_NULLS, WUDU_HADITH, PRAYER_RAKAHS } from '../lib/wudu-guide';

/* Simple gold line icons, drawn as SVG (stroke only, 24×24). */
function GuideIcon({ id, size = 30 }) {
    const common = {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
    };
    const paths = {
        heart: <path d="M12 20.5 C7 16.5 3.5 13.6 3.5 9.6 C3.5 7 5.5 5 7.9 5 C9.4 5 10.8 5.8 12 7 C13.2 5.8 14.6 5 16.1 5 C18.5 5 20.5 7 20.5 9.6 C20.5 13.6 17 16.5 12 20.5 Z" />,
        hands: <><path d="M12 3 C12 3 6 8 6 12.5 C6 15.5 8.5 18 12 18 C15.5 18 18 15.5 18 12.5 C18 8 12 3 12 3 Z" /><path d="M9.5 13.5 C9.5 13.5 10.5 15.5 12 15.5 C13.5 15.5 14.5 13.5 14.5 13.5" /></>,
        mouth: <><ellipse cx="12" cy="12" rx="8" ry="4.5" /><path d="M4 12 C7 14.5 17 14.5 20 12" /></>,
        nose: <><path d="M12 3 C10 7 8 9.5 8 12 C8 15 9.5 18 12 21 C14.5 18 16 15 16 12 C16 9.5 14 7 12 3 Z" /><path d="M12 8 C12 8 11 11 11 13.5" /></>,
        face: <><circle cx="12" cy="12" r="8.5" /><circle cx="9" cy="10.5" r="0.6" fill="currentColor" /><circle cx="15" cy="10.5" r="0.6" fill="currentColor" /><path d="M9 15 C10.5 16.5 13.5 16.5 15 15" /></>,
        arm: <><path d="M6 20 L10 12 L14 8 L18 6" /><path d="M10 12 L13.5 13.5" /><path d="M4 20 L20 20" /></>,
        head: <><circle cx="12" cy="10" r="6.5" /><path d="M5.5 10 C5.5 6 8 3.5 12 3.5" /><path d="M12 16.5 L12 21" /></>,
        ear: <><path d="M9 4 C13.5 4 16.5 7 16.5 11 C16.5 16 13 20 9.5 20 C6.5 20 5 17.5 5 15 C5 12.5 6.5 11.5 8 12.5 C9.5 13.5 9 16 7.5 16.5" /><path d="M12 8 C13.5 8.5 14 10 13.5 12" /></>,
        foot: <><path d="M4 16 C4 16 5 7 9 7 C11 7 11 9 13 10 C16 11.5 20 12 20 15 C20 17.5 18 19 15 19 L6.5 19 C5 19 4 18 4 16 Z" /><path d="M7 12.5 L7 16" /></>,
        standing: <><circle cx="12" cy="4.5" r="2" /><path d="M12 7.5 L12 14" /><path d="M12 10 L7 12.5 M12 10 L17 12.5" /><path d="M12 14 L8.5 20 M12 14 L15.5 20" /></>,
        bowing: <><circle cx="17" cy="6" r="2" /><path d="M16 8.5 L10 12 L5 15" /><path d="M10 12 L10.5 19 M10 12 L14 19" /></>,
        prostrating: <><circle cx="7" cy="15.5" r="2" /><path d="M9 14 L15 10 L19 10" /><path d="M15 10 L15 17 M19 10 L19 17" /><path d="M15 17 L18 20 M19 17 L19 20" /></>,
        sitting: <><circle cx="11" cy="4.5" r="2" /><path d="M11 7.5 L11 13" /><path d="M11 9.5 L15.5 12 M11 9.5 L6.5 12" /><path d="M11 13 L17 13 L17 20 M11 13 L7 20" /></>,
        book: <><path d="M4 5 C6.5 3.5 9.5 3.5 12 5 C14.5 3.5 17.5 3.5 20 5 L20 19 C17.5 17.5 14.5 17.5 12 19 C9.5 17.5 6.5 17.5 4 19 Z" /><path d="M12 5 L12 19" /></>,
    };
    return <svg {...common}>{paths[id] || paths.book}</svg>;
}

export default function WuduGuidePage() {
    const [tab, setTab] = useState('wudu');

    return (
        <div className="wg-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">دليل الوضوء والصلاة</h1>
                <p className="page-sub">خطوات الوضوء وكيفية الصلاة خطوة بخطوة — بلا حذف وبلا اختصار مخلّ</p>
            </div>

            <div className="wg-tabs">
                <button className={`btn btn-sm ${tab === 'wudu' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('wudu')}>
                    <Droplets size={14} /> الوضوء
                </button>
                <button className={`btn btn-sm ${tab === 'prayer' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('prayer')}>
                    <BookOpen size={14} /> الصلاة
                </button>
                <button className={`btn btn-sm ${tab === 'nulls' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('nulls')}>
                    <AlertTriangle size={14} /> نواقض الوضوء
                </button>
            </div>

            {tab === 'wudu' ? (
                <>
                    <div className="card wg-hadith">
                        <Quote size={18} />
                        <p className="wg-hadith-text">«{WUDU_HADITH.text}»</p>
                        <p className="wg-hadith-src">{WUDU_HADITH.narrator} — {WUDU_HADITH.source}</p>
                    </div>
                    <div className="wg-steps">
                        {WUDU_STEPS.map((s, i) => (
                            <div key={s.id} className="card wg-step">
                                <span className="wg-num">{i + 1}</span>
                                <span className="wg-icon"><GuideIcon id={s.icon} /></span>
                                <span className="wg-step-body">
                                    <span className="wg-step-title">{s.title} <span className={`chip ${s.kind === 'فرض' ? 'wg-fard' : ''}`}>{s.kind}</span></span>
                                    <span className="wg-step-detail">{s.detail}</span>
                                </span>
                            </div>
                        ))}
                    </div>
                    <p className="ph-hint">الفرض ما لا يصح الوضوء بدونه، والسنة ما يُستحب فعله. وفي مسائل الخلاف يُرجع إلى أهل العلم.</p>
                </>
            ) : null}

            {tab === 'prayer' ? (
                <>
                    <div className="card wg-rakahs">
                        <div className="ph-list-title">عدد ركعات الفرائض وسننها الراتبة</div>
                        {PRAYER_RAKAHS.map((p) => (
                            <div key={p.key} className="wg-rakah-row">
                                <span className="wg-rakah-name">{p.name}</span>
                                <span className="wg-rakah-num">{p.rakahs} ركعات</span>
                                <span className="wg-rakah-sunnah">{p.sunnah}</span>
                            </div>
                        ))}
                    </div>
                    <div className="wg-steps">
                        {PRAYER_STEPS.map((s, i) => (
                            <div key={s.id} className="card wg-step">
                                <span className="wg-num">{i + 1}</span>
                                <span className="wg-icon"><GuideIcon id={s.icon} /></span>
                                <span className="wg-step-body">
                                    <span className="wg-step-title">{s.title}</span>
                                    <span className="wg-step-detail">{s.detail}</span>
                                    <span className="wg-say">«{s.say}»</span>
                                </span>
                            </div>
                        ))}
                    </div>
                    <p className="ph-hint">هذا مختصر لكيفية الصلاة — للتعلم الكامل راجع كتب الفقه أو اسأل أهل العلم.</p>
                </>
            ) : null}

            {tab === 'nulls' ? (
                <div className="card wg-nulls">
                    <div className="ph-list-title">ما ينقض الوضوء</div>
                    {WUDU_NULLS.map((n) => (
                        <div key={n.title} className="wg-null">
                            <AlertTriangle size={16} />
                            <span>
                                <b>{n.title}</b>
                                <span className="wg-step-detail">{n.detail}</span>
                            </span>
                        </div>
                    ))}
                    <p className="ph-hint">هذه النواقض المتفق عليها إجمالاً، وفي بعضها تفصيل وخلاف بين العلماء — فاسأل أهل العلم عند الشك.</p>
                </div>
            ) : null}
        </div>
    );
}
