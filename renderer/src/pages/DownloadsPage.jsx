/* Rukn 1.1.17 — Downloads manager (التنزيلات).
 *
 * Two tabs, like the reference: تلاوات (per-reciter full-Quran audio
 * downloads for offline listening) and التفاسير (the two per-ayah
 * tafsirs Rukn actually ships — التفسير الميسر + تفسير الجلالين).
 *
 * تلاوات reuses the exact bridge.audio contract RecitersPage uses:
 *   download({ reciter, surahs: [...] }) -> { done, total, failed }
 *   localList({ reciterId }) -> { files: [...] } (desktop shape)
 *   remove({ reciterId }) — deletes the DOWNLOADED audio files only
 *   (the user's own downloads; never app content — NO-DELETE rule)
 *   onProgress(cb) -> { reciterId, done, total, failed }
 * localList is normalized defensively: the old mobile bridge returned
 * the raw 'rukn:mobile:audio:local' map instead of { files }, so a
 * map shape is still understood here.
 *
 * التفاسير lists ONLY the tafsirs from TAFSIR_OPTIONS
 * (renderer/src/lib/mushaf-fill.js). Ibn Kathir / Al-Qurtubi /
 * At-Tabari are BOOKS in Rukn, not per-ayah data, so they never
 * appear here. Both tafsirs ship bundled with the app and work
 * offline — the card shows "تم تحميل" once its dataset actually
 * loads, "غير متوفر" if it fails to load. There is no download
 * button for a tafsir that does not exist as per-ayah data. */

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Download, Trash2, Mic2, BookOpen, ChevronRight, Loader2, WifiOff, CheckCircle2, Search } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useNetwork } from '../lib/hooks';
import { navigate } from '../lib/router';
import { TAFSIR_OPTIONS } from '../lib/mushaf-fill';
import EmptyState from '../components/EmptyState';

/* Surah numbers this reciter offers ('1,2,3,…' — 114 for most). */
function surahList(reciter) {
    const list = String(reciter.suras || '').split(',').filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 114);
    if (list.length) return list;
    return Array.from({ length: 114 }, (_, i) => i + 1);
}

/* Normalize every localList shape into a file-name array for one reciter:
 *   { files: [...] }            — desktop + fixed mobile bridge
 *   ['001.mp3', …]              — bare array
 *   { '<reciterId>': [...] }    — old mobile raw map (defensive) */
export function filesFromLocalList(r, reciterId) {
    if (!r) return [];
    if (Array.isArray(r)) return r.filter((f) => typeof f === 'string');
    if (Array.isArray(r.files)) return r.files.filter((f) => typeof f === 'string');
    if (reciterId != null) {
        const mine = r[String(reciterId)];
        if (Array.isArray(mine)) return mine.filter((f) => typeof f === 'string');
    }
    return [];
}

function failedCount(r) {
    if (!r) return 0;
    if (Array.isArray(r.failed)) return r.failed.length;
    return Number(r.failed) || 0;
}

const arNum = (n) => Number(n || 0).toLocaleString('ar-EG');

export default function DownloadsPage() {
    const { toast } = useToasts();
    const online = useNetwork();
    const [tab, setTab] = useState('reciters');
    const [reciters, setReciters] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [counts, setCounts] = useState({}); // reciterId -> downloaded surah count
    const [downloadingId, setDownloadingId] = useState(null);
    const [progress, setProgress] = useState({}); // reciterId -> { done, total, failed }
    const [tafsirs, setTafsirs] = useState({}); // dataset -> { status: 'loading'|'ready'|'missing', count }
    const [tafsirsLoaded, setTafsirsLoaded] = useState(false);

    useEffect(() => {
        let alive = true;
        bridge.data('mp3quran')
            .then((r) => {
                if (!alive) return;
                const list = Array.isArray(r) ? r : (r && Array.isArray(r.reciters) ? r.reciters : []);
                setReciters(list);
                setLoading(false);
            })
            .catch(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, []);

    const refreshCounts = useCallback(() => {
        if (!reciters.length) return;
        let alive = true;
        Promise.all(reciters.map((r) =>
            bridge.audio.localList({ reciterId: r.id })
                .then((res) => [r.id, filesFromLocalList(res, r.id).length])
                .catch(() => [r.id, 0]),
        )).then((pairs) => {
            if (!alive) return;
            const next = {};
            for (const [id, n] of pairs) next[id] = n;
            setCounts(next);
        });
        return () => { alive = false; };
    }, [reciters]);

    useEffect(() => { refreshCounts(); }, [refreshCounts]);

    /* Live download progress (desktop IPC 'audio:progress' + the
     * mobile bridge emit the same { reciterId, done, total, failed }). */
    useEffect(() => {
        if (typeof bridge.audio.onProgress !== 'function') return undefined;
        const off = bridge.audio.onProgress((p) => {
            if (p && p.reciterId != null) {
                setProgress((m) => ({ ...m, [p.reciterId]: { done: Number(p.done) || 0, total: Number(p.total) || 0, failed: failedCount(p) } }));
            }
        });
        return () => { if (typeof off === 'function') off(); };
    }, []);

    /* Tafsir datasets load lazily, the first time the tab opens —
     * they are megabytes; the reciters tab must not pay for them. */
    useEffect(() => {
        if (tab !== 'tafsirs' || tafsirsLoaded) return undefined;
        let alive = true;
        setTafsirsLoaded(true);
        const next = {};
        for (const opt of TAFSIR_OPTIONS) next[opt.dataset] = { status: 'loading', count: 0 };
        setTafsirs(next);
        Promise.all(TAFSIR_OPTIONS.map((opt) =>
            bridge.data(opt.dataset)
                .then((d) => {
                    const entries = Array.isArray(d) ? d : (d && (d.entries || d.data)) || [];
                    return [opt.dataset, { status: 'ready', count: entries.length }];
                })
                .catch(() => [opt.dataset, { status: 'missing', count: 0 }]),
        )).then((pairs) => {
            if (!alive) return;
            const done = {};
            for (const [dataset, info] of pairs) done[dataset] = info;
            setTafsirs(done);
        });
        return () => { alive = false; };
    }, [tab, tafsirsLoaded]);

    const filtered = useMemo(() => {
        const f = search.trim();
        if (!f) return reciters;
        return reciters.filter((r) => (r.name || '').includes(f) || (r.rewaya || '').includes(f));
    }, [reciters, search]);

    const totalDownloaded = useMemo(
        () => Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0),
        [counts],
    );
    const recitersWithDownloads = useMemo(
        () => Object.values(counts).filter((n) => Number(n) > 0).length,
        [counts],
    );

    const downloadAll = (reciter) => {
        if (online === false) { toast('لا يوجد اتصال بالإنترنت', 'err'); return; }
        const surahs = surahList(reciter);
        setDownloadingId(reciter.id);
        setProgress((m) => ({ ...m, [reciter.id]: { done: 0, total: surahs.length, failed: 0 } }));
        bridge.audio.download({ reciter, surahs }).then((r) => {
            const failed = failedCount(r);
            const done = Number((r && r.done) || 0);
            toast(
                failed ? `اكتمل التحميل مع ${arNum(failed)} فشل — يمكنك إعادة المحاولة` : `تم تحميل ${arNum(done)} سورة محلياً`,
                failed ? 'info' : 'ok',
            );
            refreshCounts();
        }).catch((e) => toast(String((e && e.message) || 'فشل التحميل'), 'err'))
            .finally(() => setDownloadingId(null));
    };

    const removeLocal = (reciter) => {
        const done = Number(counts[reciter.id] || 0);
        if (!done) return;
        if (!window.confirm(`حذف ${arNum(done)} سورة محمّلة بصوت ${reciter.name} من الجهاز؟\nيمكنك تحميلها مرة أخرى في أي وقت.`)) return;
        bridge.audio.remove({ reciterId: reciter.id }).then(() => {
            setCounts((m) => ({ ...m, [reciter.id]: 0 }));
            toast('حُذفت الصوتيات المحلية', 'ok');
        }).catch(() => toast('تعذر الحذف', 'err'));
    };

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل التنزيلات…</span></div>;
    }

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><Download size={24} color="var(--accent)" /> التنزيلات</h1>
                <p className="page-sub">حمّل المصحف كاملاً بصوت قارئك المفضل واستمع دون إنترنت</p>
            </div>

            {online === false ? (
                <div className="card mb-16" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 10, borderColor: 'var(--danger-soft)', color: 'var(--danger)', fontWeight: 800, fontSize: 13 }}>
                    <WifiOff size={16} /> وضع عدم الاتصال — {totalDownloaded > 0 ? `${arNum(totalDownloaded)} سورة متاحة محلياً` : 'لا توجد تنزيلات بعد'}
                </div>
            ) : null}

            {totalDownloaded > 0 ? (
                <div className="card mb-16" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 800 }}>
                    <CheckCircle2 size={16} color="var(--success)" />
                    <span>{arNum(totalDownloaded)} سورة محمّلة لدى {arNum(recitersWithDownloads)} {recitersWithDownloads === 1 ? 'قارئ' : 'قارئاً'} — متاحة دون إنترنت</span>
                </div>
            ) : null}

            <div className="mb-16" style={{ display: 'flex', gap: 8 }}>
                <button className={`btn btn-sm ${tab === 'reciters' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('reciters')}>
                    <Mic2 size={13} /> تلاوات
                </button>
                <button className={`btn btn-sm ${tab === 'tafsirs' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTab('tafsirs')}>
                    <BookOpen size={13} /> التفاسير
                </button>
            </div>

            {tab === 'reciters' ? (
                <>
                    <div className="search-shell mb-16">
                        <Search size={16} className="search-icon" style={{ transform: 'translateY(-50%)', opacity: .5 }} />
                        <input className="input" placeholder="ابحث عن قارئ…" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>

                    {!filtered.length ? (
                        <EmptyState icon="search" title="لا يوجد قارئ بهذا الاسم" desc="جرّب اسماً آخر" />
                    ) : (
                        <div className="grid grid-3">
                            {filtered.map((r) => {
                                const surahs = surahList(r);
                                const total = surahs.length;
                                const done = Math.min(Number(counts[r.id] || 0), total);
                                const pct = total ? Math.round((done / total) * 100) : 0;
                                const prog = progress[r.id];
                                const busy = downloadingId === r.id;
                                return (
                                    <div key={r.id} className="card card-hover" style={{ padding: '16px 18px', cursor: 'pointer' }} onClick={() => navigate('/reciters/' + r.id)}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                            <div style={{ width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 800, fontSize: 16 }}>
                                                {r.letter || 'أ'}
                                            </div>
                                            <div className="grow" style={{ minWidth: 0 }}>
                                                <div style={{ fontWeight: 800, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</div>
                                                <div className="text-muted" style={{ fontSize: 11, fontWeight: 600 }}>{r.rewaya || ''}</div>
                                            </div>
                                            <ChevronRight size={15} className="text-muted" />
                                        </div>

                                        <div className="row-between mb-8" style={{ marginTop: 14, fontSize: 12, fontWeight: 800 }}>
                                            <span className={done > 0 ? '' : 'text-muted'}>
                                                {done > 0 ? `تم تحميل ${arNum(done)}/${arNum(total)} سورة` : 'لم يتم تحميل أي سور'}
                                            </span>
                                            <span className="text-muted">{arNum(pct)}٪</span>
                                        </div>
                                        <div className="bar"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>

                                        {busy && prog ? (
                                            <div style={{ marginTop: 10, fontSize: 12, fontWeight: 800, color: 'var(--accent)' }}>
                                                جاري التحميل… {arNum(prog.done)}/{arNum(prog.total)}{prog.failed ? ` · فشل ${arNum(prog.failed)}` : ''}
                                            </div>
                                        ) : null}

                                        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                                            <button
                                                className="btn btn-primary btn-sm grow"
                                                disabled={online === false || busy}
                                                onClick={(e) => { e.stopPropagation(); downloadAll(r); }}
                                            >
                                                {busy ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                                                {done > 0 && done >= total ? 'إعادة تحميل الكل' : 'تحميل الكل'}
                                            </button>
                                            {done > 0 ? (
                                                <button
                                                    className="btn btn-danger btn-sm"
                                                    disabled={busy}
                                                    title="حذف الصوتيات المحمّلة فقط"
                                                    onClick={(e) => { e.stopPropagation(); removeLocal(r); }}
                                                >
                                                    <Trash2 size={13} /> حذف المحلي
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </>
            ) : (
                <>
                    <p className="text-muted mb-16" style={{ fontSize: 13, fontWeight: 700 }}>
                        التفاسير مضمّنة في التطبيق وتعمل دون إنترنت — لا حاجة لتنزيلها.
                    </p>
                    <div className="grid grid-2">
                        {TAFSIR_OPTIONS.map((opt) => {
                            const info = tafsirs[opt.dataset] || { status: 'loading', count: 0 };
                            return (
                                <div key={opt.id} className="card" style={{ padding: '18px 20px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                        <div style={{ width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                                            <BookOpen size={22} />
                                        </div>
                                        <div className="grow">
                                            <div style={{ fontWeight: 800, fontSize: 15 }}>{opt.name}</div>
                                            <div className="text-muted" style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{opt.source}</div>
                                        </div>
                                    </div>
                                    <div className="row-between" style={{ marginTop: 14, fontSize: 13, fontWeight: 800 }}>
                                        {info.status === 'ready' ? (
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--success)' }}>
                                                <CheckCircle2 size={15} /> تم تحميل · {arNum(info.count)} آية
                                            </span>
                                        ) : info.status === 'missing' ? (
                                            <span style={{ color: 'var(--danger)' }}>غير متوفر</span>
                                        ) : (
                                            <span className="text-muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Loader2 size={14} className="spin" /> جاري التحقق…
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        className="btn btn-gold btn-sm"
                                        style={{ marginTop: 14 }}
                                        disabled={info.status !== 'ready'}
                                        onClick={() => navigate('/tafseer')}
                                    >
                                        <BookOpen size={13} /> فتح التفسير
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
}
