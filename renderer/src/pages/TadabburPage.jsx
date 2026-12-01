/* Tadabbur page — Rukn 1.1.17.
 * Root search + topic browsing (reading & tadabbur):
 *  - Search by linguistic root: type a root (e.g. «رحم») and see every
 *    ayah whose words carry that root (Quranic Arabic Corpus).
 *  - Browse ayahs by topic: featured topics first (الصبر، الرزق، ...),
 *    then search over the full topics index (4,577 topics).
 * Tapping an ayah opens its surah at that ayah. */
import React, { useEffect, useMemo, useState } from 'react';
import { Search, BookOpenText, Compass, ChevronLeft } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import EmptyState from '../components/EmptyState';
import { normalizeArabic, normalizeRoot, parseAyahRef, FEATURED_TOPIC_NAMES } from '../lib/tadabbur';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

export default function TadabburPage() {
    const [quran, setQuran] = useState(null);
    const [roots, setRoots] = useState(null);
    const [topics, setTopics] = useState(null);
    const [tab, setTab] = useState('root'); // 'root' | 'topics'
    const [rootQ, setRootQ] = useState('');
    const [topicQ, setTopicQ] = useState('');
    const [openTopic, setOpenTopic] = useState(null);
    const [showAllAyahs, setShowAllAyahs] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let alive = true;
        Promise.all([
            bridge.data('quran').catch(() => null),
            bridge.data('tadabbur-roots').catch(() => null),
            bridge.data('tadabbur-topics').catch(() => null),
        ]).then(([q, r, t]) => {
            if (!alive) return;
            setQuran(q);
            setRoots(r && r.roots ? r.roots : {});
            setTopics(t && t.topics ? t.topics : []);
            setLoading(false);
        });
        return () => { alive = false; };
    }, []);

    const surahName = (n) => {
        const s = (quran || []).find((x) => x.Number === n);
        return s ? s.Name : `سورة ${arabicNum(n)}`;
    };

    /* Rukn 1.1.17: roots are keyed by their original spelling (e.g.
     * «أبب») while the query is normalized — build a normalized index
     * once so «ابب» and «أبب» both find the same ayahs. */
    const rootsNorm = useMemo(() => {
        if (!roots) return {};
        const out = {};
        for (const [k, v] of Object.entries(roots)) {
            const nk = normalizeRoot(k);
            out[nk] = Array.from(new Set([...(out[nk] || []), ...v]));
        }
        return out;
    }, [roots]);

    const rootHits = useMemo(() => {
        const q = normalizeRoot(rootQ);
        if (!q || !rootsNorm) return null;
        const refs = rootsNorm[q] || [];
        return refs.map(parseAyahRef).filter(Boolean);
    }, [rootQ, rootsNorm]);

    const featured = useMemo(() => {
        if (!topics) return [];
        return FEATURED_TOPIC_NAMES
            .map((name) => topics.find((t) => normalizeArabic(t.name).includes(normalizeArabic(name))))
            .filter(Boolean);
    }, [topics]);

    const topicResults = useMemo(() => {
        const q = normalizeArabic(topicQ);
        if (!topics) return [];
        if (!q) return topics.slice(0, 60);
        return topics.filter((t) => normalizeArabic(t.name).includes(q)).slice(0, 60);
    }, [topicQ, topics]);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل التدبر…</span></div>;
    }

    const openAyah = (surah, ayah) => navigate(`/quran/${surah}?ayah=${ayah}`);

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><Compass size={22} color="var(--gold)" /> التدبّر</h1>
                <p className="page-sub">ابحث بالجذر اللغوي، أو تصفّح آيات موضوع معين — ثم افتح الآية في المصحف</p>
            </div>

            <div className="seg" role="group" aria-label="أقسام التدبر" style={{ marginBottom: 16 }}>
                <button className={tab === 'root' ? 'on' : ''} onClick={() => setTab('root')}><BookOpenText size={13} /> البحث بالجذر</button>
                <button className={tab === 'topics' ? 'on' : ''} onClick={() => setTab('topics')}><Compass size={13} /> فهرس المواضيع</button>
            </div>

            {tab === 'root' ? (
                <div className="card" style={{ padding: '18px 20px' }}>
                    <div className="search-box" style={{ marginBottom: 12 }}>
                        <Search size={16} />
                        <input
                            value={rootQ}
                            onChange={(e) => setRootQ(e.target.value)}
                            placeholder="اكتب الجذر… مثال: رحم، صبر، علم"
                            aria-label="ابحث بالجذر اللغوي"
                        />
                    </div>
                    <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.9 }}>
                        الجذر هو أصل الكلمة الثلاثي (أو الرباعي) — مثلاً جذر «الرحمن» و«الرحيم» و«رحمة» واحد: <b>رحم</b>.
                        المصدر: Quranic Arabic Corpus.
                    </p>
                    {rootQ.trim() && rootHits !== null ? (
                        rootHits.length === 0 ? (
                            <EmptyState icon="search" title="لا توجد آيات بهذا الجذر" desc="جرّب جذراً آخر — الجذور حروف عربية بلا تشكيل ولا همزات." />
                        ) : (
                            <>
                                <div style={{ fontWeight: 800, fontSize: 14, margin: '14px 0 8px' }}>
                                    {rootHits.length} آية فيها كلمات من جذر «{normalizeRoot(rootQ)}»
                                </div>
                                <div className="tadabbur-ayah-list">
                                    {rootHits.map((r) => (
                                        <button key={`${r.surah}:${r.ayah}`} className="chip tadabbur-ayah-chip" onClick={() => openAyah(r.surah, r.ayah)}>
                                            {surahName(r.surah)} — آية {arabicNum(r.ayah)}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )
                    ) : (
                        <div style={{ marginTop: 14 }}>
                            <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>جرّب:</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {['رحم', 'صبر', 'علم', 'نور', 'هدى', 'رزق', 'غفر', 'حمد'].map((r) => (
                                    <button key={r} className="chip" onClick={() => setRootQ(r)}>{r}</button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <div className="card" style={{ padding: '18px 20px' }}>
                    {!openTopic ? (
                        <>
                            <div className="search-box" style={{ marginBottom: 12 }}>
                                <Search size={16} />
                                <input
                                    value={topicQ}
                                    onChange={(e) => setTopicQ(e.target.value)}
                                    placeholder="ابحث في المواضيع… مثال: الصبر، الرزق، التقوى"
                                    aria-label="ابحث في المواضيع"
                                />
                            </div>
                            {!topicQ.trim() && featured.length > 0 ? (
                                <>
                                    <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>مواضيع مختارة:</div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
                                        {featured.map((t) => (
                                            <button key={t.id} className="chip" onClick={() => { setOpenTopic(t); setShowAllAyahs(false); }}>{t.name}</button>
                                        ))}
                                    </div>
                                </>
                            ) : null}
                            <div className="tadabbur-topic-list">
                                {topicResults.map((t) => (
                                    <button key={t.id} className="tadabbur-topic-row" onClick={() => { setOpenTopic(t); setShowAllAyahs(false); }}>
                                        <span style={{ fontWeight: 800 }}>{t.name}</span>
                                        {t.parent ? <span className="text-muted" style={{ fontSize: 12 }}>{t.parent}</span> : null}
                                        <span className="chip" style={{ fontSize: 11 }}>{arabicNum(t.ayahs.length)} آية</span>
                                        <ChevronLeft size={14} color="var(--gold)" />
                                    </button>
                                ))}
                            </div>
                            {topicResults.length === 0 ? (
                                <EmptyState icon="search" title="لا توجد مواضيع مطابقة" />
                            ) : null}
                        </>
                    ) : (
                        <>
                            <button className="btn btn-ghost btn-sm" onClick={() => setOpenTopic(null)} style={{ marginBottom: 12 }}>← كل المواضيع</button>
                            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{openTopic.name}</div>
                            {openTopic.parent ? <p className="text-muted" style={{ fontSize: 12.5 }}>ضمن: {openTopic.parent}</p> : null}
                            <p className="text-muted" style={{ fontSize: 12.5 }}>{arabicNum(openTopic.ayahs.length)} آية في هذا الموضوع</p>
                            <div className="tadabbur-ayah-list" style={{ marginTop: 12 }}>
                                {(showAllAyahs ? openTopic.ayahs : openTopic.ayahs.slice(0, 50)).map((ref) => {
                                    const r = parseAyahRef(ref);
                                    if (!r) return null;
                                    return (
                                        <button key={ref} className="chip tadabbur-ayah-chip" onClick={() => openAyah(r.surah, r.ayah)}>
                                            {surahName(r.surah)} — آية {arabicNum(r.ayah)}
                                        </button>
                                    );
                                })}
                            </div>
                            {openTopic.ayahs.length > 50 && !showAllAyahs ? (
                                <div className="row mt-16" style={{ justifyContent: 'center' }}>
                                    <button className="btn btn-ghost" onClick={() => setShowAllAyahs(true)}>
                                        عرض كل الآيات ({arabicNum(openTopic.ayahs.length)})
                                    </button>
                                </div>
                            ) : null}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
