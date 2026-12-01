/* Rukn 1.1.18: Tafsir — FIVE display modes (research first, MOHAMED
 * 2026-12-01): quran.com shows tafsir under each ayah + a side card
 * "opened right at your ayah"; Ayat (KSU) shows the printed mushaf
 * and opens the tapped ayah's tafsir in a separate view; QuraniX has
 * two explicit modes — "Tafsir mode" (interpretation under each verse)
 * and "Paper mode"; Ayaty shows tafsir without leaving the page;
 * altafsir.com shows the tafsir as continuous book text. Rukn has all
 * five in one place; the user picks the mode (saved in
 * settings.tafseer_display_mode) and the source (التفاسير السبعة،
 * shared with the reader via settings.mushaf_tafsir). All tafsir text
 * is verbatim from its source. Desktop only. */
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenText, Search, ChevronRight, ChevronLeft, Loader2, Copy, Check } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { copyText } from '../lib/clipboard';
import { navigate, goBack } from '../lib/router';
import { useEscape } from '../lib/escape';
import EmptyState from '../components/EmptyState';
import FullscreenButton from '../components/FullscreenButton';
import { TAFSIR_OPTIONS, normalizeTafsirId, tafsirOption } from '../lib/mushaf-fill';
import { TAFSEER_MODES, normalizeTafseerMode } from '../lib/tafseer-modes';

function TafseerSurah({ surahNo, tafseer, ayahText, surahs, sourceOpt }) {
    const [copied, setCopied] = useState(null);
    const [selectedAyah, setSelectedAyah] = useState(null);

    /* Rukn 1.1.16: Esc leaves the surah tafsir (back to the index). */
    useEscape(() => { goBack(); });
    const { toast } = useToasts();
    const { settings, setSetting } = useSettings();
    const mode = normalizeTafseerMode(settings?.tafseer_display_mode);
    const meta = surahs?.find((s) => s.Number === surahNo);
    const ayahs = useMemo(() => tafseer.filter((t) => Number(t.sura_no) === surahNo).sort((a, b) => Number(a.aya_no) - Number(b.aya_no)), [tafseer, surahNo]);

    /* The selected ayah follows the surah (panel / side-by-side modes). */
    useEffect(() => { setSelectedAyah(ayahs.length ? Number(ayahs[0].aya_no) : null); }, [surahNo]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!ayahs.length) return <div className="page"><EmptyState icon="search" title="لا يوجد تفسير لهذه السورة" /></div>;

    const textOf = (t) => t.aya_text || ayahText.get(`${surahNo}:${Number(t.aya_no)}`) || '';
    const copy = async (t, i) => {
        const ok = await copyText(`${textOf(t)}\n\n${t.aya_tafseer}`);
        if (ok) { setCopied(i); setTimeout(() => setCopied(null), 1400); }
        else toast('تعذر النسخ', 'err');
    };
    const copyBtn = (t, i) => (
        <button className="btn btn-ghost btn-sm" onClick={() => copy(t, i)} aria-label="نسخ الآية وتفسيرها">
            {copied === i ? <Check size={13} color="var(--success)" /> : <Copy size={13} />}
        </button>
    );

    const pages = useMemo(() => {
        const set = new Map();
        for (const a of ayahs) set.set(a.page, (set.get(a.page) || 0) + 1);
        return [...set.keys()];
    }, [ayahs]);

    const selected = ayahs.find((a) => Number(a.aya_no) === Number(selectedAyah)) || ayahs[0];
    const selectAyah = (no) => {
        setSelectedAyah(Number(no));
        const el = document.getElementById(`taf-side-${no}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    const modeBar = (
        <div className="row wrap mb-16" style={{ gap: 8, alignItems: 'center' }}>
            <span className="seg" role="group" aria-label="مصدر التفسير">
                {TAFSIR_OPTIONS.map((o) => (
                    <button key={o.id} className={sourceOpt.id === o.id ? 'on' : ''} onClick={() => setSetting('mushaf_tafsir', o.id)}>{o.name}</button>
                ))}
            </span>
            <span className="seg" role="group" aria-label="طريقة عرض التفسير" style={{ flexWrap: 'wrap' }}>
                {TAFSEER_MODES.map((m) => (
                    <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => setSetting('tafseer_display_mode', m.id)} title={m.desc}>{m.name}</button>
                ))}
            </span>
        </div>
    );

    return (
        <div className="page">
            <div className="row-between mb-16">
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tafseer')}><ChevronRight size={14} /> السور</button>
                <div className="row" style={{ gap: 8 }}>
                    {surahNo > 1 ? (
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tafseer/' + (surahNo - 1))}>
                            <ChevronRight size={14} /> {surahs?.find((s) => s.Number === surahNo - 1)?.Name || ''}
                        </button>
                    ) : null}
                    {surahNo < 114 ? (
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tafseer/' + (surahNo + 1))}>
                            {surahs?.find((s) => s.Number === surahNo + 1)?.Name || ''} <ChevronLeft size={14} />
                        </button>
                    ) : null}
                    {/* Rukn 1.1.12: true focus mode */}
                    <FullscreenButton />
                </div>
            </div>

            <div className="card fade-in mb-16" style={{ padding: '22px 26px', textAlign: 'center', background: 'linear-gradient(135deg, var(--surface), var(--gold-soft))' }}>
                <h1 className="ayah-font" style={{ fontSize: 24, fontWeight: 700 }}>{meta?.Name || `سورة ${surahNo}`}</h1>
                <p className="text-muted mt-8" style={{ fontSize: 12.5, fontWeight: 700 }}>
                    {sourceOpt.name} · {ayahs.length} آية{meta?.Descent ? ` · ${meta.Descent}` : ''}{pages.length ? ` · صفحات ${pages[0]}–${pages[pages.length - 1]}` : ''}
                </p>
                <p className="text-muted" style={{ fontSize: 11, fontWeight: 600, marginTop: 4 }}>{sourceOpt.source}</p>
            </div>

            {modeBar}

            {/* ---- mode 1: cards (the classic view) ---- */}
            {mode === 'cards' && ayahs.map((t, i) => (
                <div key={t.id} className="card mb-16 fade-in" style={{ padding: '20px 22px' }}>
                    <div className="row-between mb-10">
                        <span className="chip" style={{ fontSize: 11 }}>الآية {t.aya_no} · صفحة {t.page} · جزء {t.jozz}</span>
                        {copyBtn(t, i)}
                    </div>
                    <p className="ayah-font" style={{ fontSize: 22, lineHeight: 2.3, userSelect: 'text' }}>{textOf(t)}</p>
                    <div className="divider" style={{ margin: '14px 0' }} />
                    <p className="text-2" style={{ fontSize: 14.5, lineHeight: 2.2 }}>{t.aya_tafseer}</p>
                </div>
            ))}

            {/* ---- mode 2: continuous mushaf flow, tafsir under each ayah ---- */}
            {mode === 'flow' && (
                <div className="card fade-in tafseer-flow" style={{ padding: '24px 26px' }}>
                    {ayahs.map((t, i) => (
                        <div key={t.id} className="tafseer-flow-item">
                            <div className="row-between">
                                <span className="chip" style={{ fontSize: 11 }}>الآية {t.aya_no} · صفحة {t.page}</span>
                                {copyBtn(t, i)}
                            </div>
                            <p className="ayah-font" style={{ fontSize: 23, lineHeight: 2.3, userSelect: 'text', marginTop: 8 }}>{textOf(t)} <span className="tafseer-flow-num">﴿{t.aya_no}﴾</span></p>
                            <p className="text-2 tafseer-flow-text">{t.aya_tafseer}</p>
                        </div>
                    ))}
                </div>
            )}

            {/* ---- mode 3: side by side — ayahs in one column, tafsir in the other ---- */}
            {mode === 'side' && (
                <div className="tafseer-side-grid fade-in">
                    <div className="tafseer-side-col">
                        {ayahs.map((t) => (
                            <button key={t.id} type="button" className={`card tafseer-side-ayah${Number(selectedAyah) === Number(t.aya_no) ? ' on' : ''}`} onClick={() => selectAyah(t.aya_no)}>
                                <span className="chip" style={{ fontSize: 11 }}>الآية {t.aya_no}</span>
                                <span className="ayah-font" style={{ fontSize: 19, lineHeight: 2.1 }}>{textOf(t)}</span>
                            </button>
                        ))}
                    </div>
                    <div className="tafseer-side-col">
                        {ayahs.map((t, i) => (
                            <div key={t.id} id={`taf-side-${t.aya_no}`} className={`card tafseer-side-tafseer${Number(selectedAyah) === Number(t.aya_no) ? ' on' : ''}`} onClick={() => setSelectedAyah(Number(t.aya_no))}>
                                <div className="row-between mb-8">
                                    <span className="chip" style={{ fontSize: 11 }}>تفسير الآية {t.aya_no}</span>
                                    {copyBtn(t, i)}
                                </div>
                                <p className="text-2" style={{ fontSize: 14, lineHeight: 2.1 }}>{t.aya_tafseer}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ---- mode 4: mushaf text + side panel for the tapped ayah ---- */}
            {mode === 'panel' && (
                <div className="tafseer-panel-layout fade-in">
                    <div className="card tafseer-panel-mushaf" style={{ padding: '24px 26px' }}>
                        <p className="ayah-font" style={{ fontSize: 23, lineHeight: 2.4, userSelect: 'text' }}>
                            {ayahs.map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    className={`tafseer-panel-ayah${Number(selectedAyah) === Number(t.aya_no) ? ' on' : ''}`}
                                    onClick={() => setSelectedAyah(Number(t.aya_no))}
                                    title={`تفسير الآية ${t.aya_no}`}
                                >
                                    {textOf(t)} <span className="tafseer-flow-num">﴿{t.aya_no}﴾</span>
                                </button>
                            ))}
                        </p>
                        <p className="text-muted mt-16" style={{ fontSize: 12, fontWeight: 700, textAlign: 'center' }}>اضغط أي آية لعرض تفسيرها في اللوحة الجانبية</p>
                    </div>
                    <aside className="card tafseer-panel-side" aria-label={`تفسير الآية ${selected.aya_no}`}>
                        <div className="row-between mb-10">
                            <span className="chip" style={{ fontSize: 11 }}>تفسير الآية {selected.aya_no} · صفحة {selected.page}</span>
                            {copyBtn(selected, ayahs.indexOf(selected))}
                        </div>
                        <p className="ayah-font" style={{ fontSize: 20, lineHeight: 2.2 }}>{textOf(selected)}</p>
                        <div className="divider" style={{ margin: '12px 0' }} />
                        <p className="text-2" style={{ fontSize: 14.5, lineHeight: 2.2 }}>{selected.aya_tafseer}</p>
                        <div className="row" style={{ gap: 8, marginTop: 16 }}>
                            <button className="btn btn-ghost btn-sm" disabled={ayahs.indexOf(selected) <= 0} onClick={() => setSelectedAyah(Number(ayahs[ayahs.indexOf(selected) - 1].aya_no))}><ChevronRight size={14} /> الآية السابقة</button>
                            <button className="btn btn-ghost btn-sm" disabled={ayahs.indexOf(selected) >= ayahs.length - 1} onClick={() => setSelectedAyah(Number(ayahs[ayahs.indexOf(selected) + 1].aya_no))}>الآية التالية <ChevronLeft size={14} /></button>
                        </div>
                    </aside>
                </div>
            )}

            {/* ---- mode 5: the tafsir as continuous book text ---- */}
            {mode === 'book' && (
                <div className="card fade-in tafseer-book" style={{ padding: '26px 30px' }}>
                    <p className="text-muted mb-16" style={{ fontSize: 12, fontWeight: 700 }}>{sourceOpt.name} — {sourceOpt.source}</p>
                    {ayahs.map((t, i) => (
                        <div key={t.id} className="tafseer-book-item">
                            <div className="row-between">
                                <span className="ayah-font tafseer-book-ayah">{textOf(t)} <span className="tafseer-flow-num">﴿{t.aya_no}﴾</span></span>
                                {copyBtn(t, i)}
                            </div>
                            <p className="text-2 tafseer-book-text">{t.aya_tafseer}</p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function TafseerPage({ surah }) {
    const [data, setData] = useState(null);
    const [surahs, setSurahs] = useState(null);
    const [q, setQ] = useState('');
    const [loading, setLoading] = useState(true);
    const { settings } = useSettings();
    const sourceOpt = tafsirOption(normalizeTafsirId(settings?.mushaf_tafsir));

    /* Rukn 1.1.19: all seven tafsir sources (TAFSIR_OPTIONS — the one
     * list, shared with the reader) + quran. Datasets load lazily by
     * name; data.service must allow each dataset name (see DATASETS). */
    useEffect(() => {
        Promise.all([...TAFSIR_OPTIONS.map((o) => bridge.data(o.dataset)), bridge.data('quran')])
            .then((results) => {
                const byId = {};
                TAFSIR_OPTIONS.forEach((o, i) => { byId[o.id] = results[i] || []; });
                setData(byId);
                setSurahs(results[TAFSIR_OPTIONS.length]);
                setLoading(false);
            })
            .catch(() => setLoading(false));
    }, []);

    /* Ayah text comes from الميسر entries; الجلالين entries carry no
     * aya_text, so the same Quran text is reused for them. */
    const ayahText = useMemo(() => {
        const map = new Map();
        for (const t of (data?.mouaser || [])) {
            if (t && t.sura_no != null && t.aya_no != null && t.aya_text) map.set(`${Number(t.sura_no)}:${Number(t.aya_no)}`, t.aya_text);
        }
        return map;
    }, [data]);

    if (loading) {
        return <div className="loading-block"><Loader2 size={30} className="spinner" /><span>جاري تحميل التفسير…</span></div>;
    }
    if (!data) return <div className="page"><EmptyState icon="search" title="التفسير غير متوفر" /></div>;

    /* Rukn 1.1.19: the chosen source's entries — one list, keyed by the
     * same TAFSIR_OPTIONS id the switcher uses. */
    const tafseer = (data && (data[sourceOpt.id] || data.mouaser)) || [];
    if (surah) return <TafseerSurah surahNo={surah} tafseer={tafseer} ayahText={ayahText} surahs={surahs} sourceOpt={sourceOpt} />;

    const f = q.trim();
    const list = surahs.filter((s) => !f || s.Name.includes(f) || (s.Name_Translation || '').toLowerCase().includes(f.toLowerCase()));
    /* Rukn 1.1.19: total across all seven tafsir sources. */
    const total = TAFSIR_OPTIONS.reduce((n, o) => n + ((data && data[o.id]) || []).length, 0).toLocaleString('ar-EG');

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><BookOpenText size={24} color="var(--accent)" /> التفسير</h1>
                <p className="page-sub">التفاسير السبعة — {total} آية مفسّرة</p>
            </div>

            <div className="search-shell mb-16">
                <Search size={16} className="search-icon" />
                <input className="input" placeholder="ابحث عن سورة…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>

            <div className="grid grid-3">
                {list.map((s) => (
                    <button key={s.Number} className="card card-hover" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start' }} onClick={() => navigate('/tafseer/' + s.Number)}>
                        <span style={{ width: 38, height: 38, flex: '0 0 auto', display: 'grid', placeItems: 'center', borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 800, fontSize: 12 }}>
                            {s.Number}
                        </span>
                        <div className="grow">
                            <div className="ayah-font" style={{ fontSize: 15, fontWeight: 700 }}>{s.Name}</div>
                            <div className="text-muted" style={{ fontSize: 10.5, fontWeight: 600 }}>{s.Name_Translation} · {s.Number_Verses} آية</div>
                        </div>
                        <ChevronLeft size={14} className="text-muted" />
                    </button>
                ))}
            </div>
        </div>
    );
}
