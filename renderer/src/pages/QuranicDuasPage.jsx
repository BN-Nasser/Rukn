import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Copy, Check, ChevronRight } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { navigate } from '../lib/router';
import { copyText } from '../lib/clipboard';
import { resolveDuas, groupDuas } from '../lib/quranic-duas';
import EmptyState from '../components/EmptyState';

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/* أدعية قرآنية — 40 supplications by [surah, ayah] reference only.
 * Ayah text comes from tafseerMouaser (aya_text), surah names from
 * quran.json metadata; nothing religious is hard-coded here. */
export default function QuranicDuasPage() {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const [duas, setDuas] = useState(null);
    const [loading, setLoading] = useState(true);
    const [copiedRef, setCopiedRef] = useState('');

    useEffect(() => {
        let alive = true;
        Promise.all([bridge.data('tafseerMouaser'), bridge.data('quran')])
            .then(([tafseerRows, quranMeta]) => {
                if (!alive) return;
                setDuas(resolveDuas(tafseerRows, quranMeta).filter((d) => d.text));
                setLoading(false);
            })
            .catch(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, []);

    const groups = useMemo(() => groupDuas(duas || []), [duas]);
    const fontSize = settings?.font_size_adhkar || 20;

    const copy = async (dua) => {
        const ref = `${dua.surah}:${dua.ayah}`;
        const ok = await copyText(`${dua.text}\n\n﴿ سورة ${dua.surahName} — الآية ${arabicNum(dua.ayah)} ﴾`);
        if (ok) { setCopiedRef(ref); setTimeout(() => setCopiedRef(''), 1400); }
        else toast('تعذر النسخ', 'err');
    };

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل الأدعية القرآنية…</span></div>;
    }

    if (!duas || !duas.length) {
        return (
            <div className="page quranic-duas-page">
                <div className="row-between mb-16">
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/adhkar')}><ChevronRight size={14} /> الأذكار</button>
                </div>
                <EmptyState icon="search" title="لا توجد أدعية متاحة" />
            </div>
        );
    }

    return (
        <div className="page quranic-duas-page">
            <div className="row-between mb-16">
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/adhkar')}><ChevronRight size={14} /> الأذكار</button>
            </div>
            <div className="page-header page-header-premium">
                <h1 className="page-title"><BookOpen size={24} color="var(--gold)" /> أدعية قرآنية</h1>
                <p className="page-sub">{arabicNum(duas.length)} دعاءً من كتاب الله، مرتبة بحسب موضوعها</p>
            </div>

            {groups.map((group) => (
                <section key={group.theme} className="quranic-duas-group" aria-label={group.theme}>
                    <h2 className="quranic-duas-group-title">{group.theme}</h2>
                    <div className="grid grid-2 quranic-duas-grid">
                        {group.duas.map((dua) => {
                            const ref = `${dua.surah}:${dua.ayah}`;
                            return (
                                <article key={ref} className="card quranic-dua-card">
                                    <div className="row-between" style={{ gap: 8 }}>
                                        <span className="chip quranic-dua-ref">
                                            سورة {dua.surahName} — الآية {arabicNum(dua.ayah)}
                                        </span>
                                        <button
                                            className="btn btn-ghost btn-sm quranic-dua-copy"
                                            onClick={() => copy(dua)}
                                            aria-label={`نسخ دعاء سورة ${dua.surahName} الآية ${dua.ayah}`}
                                            title="نسخ"
                                        >
                                            {copiedRef === ref ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
                                        </button>
                                    </div>
                                    <p className="ayah-font quranic-dua-text" style={{ fontSize, lineHeight: 2.1, userSelect: 'text' }}>
                                        {dua.text}
                                    </p>
                                </article>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
}
