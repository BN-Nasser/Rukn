/* Rukn 1.1.7 — book "السير": biographies of the Prophet ﷺ and the Companions.
 * Rukn 1.1.8 (verbatim rework) — bundled texts are verbatim excerpts from
 * the classical sources (see lib/seer.js); the detail view is the shared
 * SeerReader (position + bookmark + highlight pen + TOC drawer, same store
 * and IPC as the Books PDF reader). Bundled biographies come from
 * resources/data/seer.json (verified, with sources); the user's own
 * biographies live in the main-process custom-content store (type 'seer')
 * and merge in with a "من إضافاتك" badge. */
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Search, Plus, Pencil, X, Maximize, Minimize, ArrowRight, Crown, User, Sparkles, ScrollText, Share2, ListPlus, Eye, EyeOff, ChevronLeft } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { navigate, goBack } from '../lib/router';
import { useEscape } from '../lib/escape';
import { useReaderFullscreen } from '../lib/fullscreen';
import EmptyState from '../components/EmptyState';
import ViewModeSwitch from '../components/ViewModeSwitch';
import { getViewMode, viewModeClass } from '../lib/view-modes';
import ShareDialog, { ShareStatusBadge } from '../components/ShareDialog';
import SeerReader from '../components/SeerReader';
import { seerKey, visibleCustomItems, hiddenCustomItems } from '../lib/hidden';
import {
    validateSeerData,
    mergeCustomSeer,
    getSeerById,
    searchSeer,
    prophetEntry,
} from '../lib/seer';
import { seerItems } from '../lib/custom-content';

const EMPTY_FORM = { name: '', title: '', dates: '', text: '', source: '' };
const EMPTY_TOC_ROW = { title: '', page: '' };

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

export default function SeerPage({ personId }) {
    const { settings } = useSettings();
    const viewMode = getViewMode(settings, 'seer');
    const { toast } = useToasts();
    const [bundled, setBundled] = useState(null);
    const [customItems, setCustomItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('');
    const [form, setForm] = useState(EMPTY_FORM);
    const [tocRows, setTocRows] = useState([EMPTY_TOC_ROW]); /* Rukn 1.1.8: optional manual TOC */
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    /* Rukn 1.1.12: shared focus mode — one state for the gold button,
     * the exit bar and the reader toolbar; OS-level exits (Esc / F11)
     * stay in sync through App.jsx, so the sidebar can never get stuck
     * visible (or hidden) after leaving fullscreen. */
    const { isFullscreen, toggleFullscreen } = useReaderFullscreen();
    const [shareItem, setShareItem] = useState(null); /* Rukn 1.1.8: share for review */

    /* Rukn 1.1.16: Esc closes the share dialog, then leaves the person page. */
    useEscape(() => {
        if (shareItem) { setShareItem(null); return; }
        if (personId) goBack();
    });
    /* Rukn 1.1.11: NO-DELETE RULE — hidden biographies live in «مخفية». */
    const [hiddenState, setHiddenState] = useState({ seer: [] });
    const [showHidden, setShowHidden] = useState(false);

    const load = async () => {
        const [data, customs, hidden] = await Promise.all([
            bridge.data('seer').catch(() => null),
            bridge.customContent.list().catch(() => []),
            bridge.hidden.get().catch(() => ({ seer: [] })),
        ]);
        setBundled(data ? validateSeerData(data).people : []);
        setCustomItems(Array.isArray(customs) ? customs : []);
        setHiddenState(hidden || { seer: [] });
        setLoading(false);
    };
    useEffect(() => { load(); }, []);

    const visibleCustom = useMemo(() => visibleCustomItems(hiddenState, 'seer', customItems), [customItems, hiddenState]);
    const hiddenCustom = useMemo(() => hiddenCustomItems(hiddenState, 'seer', customItems), [customItems, hiddenState]);
    const people = useMemo(
        () => (bundled ? mergeCustomSeer(bundled, visibleCustom) : null),
        [bundled, visibleCustom],
    );
    const prophet = useMemo(() => (people ? prophetEntry(people) : null), [people]);
    const companions = useMemo(
        () => (people ? people.filter((p) => p.category === 'companion') : []),
        [people],
    );
    const filtered = useMemo(() => searchSeer(companions, filter), [companions, filter]);
    const person = useMemo(
        () => (personId && people ? getSeerById(people, personId) : null),
        [personId, people],
    );

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    const submit = async () => {
        if (!form.name.trim()) { toast('اكتب اسم صاحب السيرة أولاً', 'err'); return; }
        if (!form.text.trim()) { toast('اكتب محتوى السيرة أولاً', 'err'); return; }
        /* Rukn 1.1.8: optional manual TOC — topic name + target section, skippable. */
        const toc = tocRows
            .map((r) => ({ title: String(r.title || '').trim(), page: Math.floor(Number(r.page)) }))
            .filter((r) => r.title && Number.isFinite(r.page) && r.page >= 1);
        setSaving(true);
        try {
            if (editingId) {
                await bridge.customContent.update(editingId, { ...form, toc, type: 'seer' });
                toast('تم حفظ التعديل');
            } else {
                await bridge.customContent.add({ ...form, toc, type: 'seer' });
                toast('تمت إضافة السيرة');
            }
            setForm(EMPTY_FORM);
            setTocRows([EMPTY_TOC_ROW]);
            setEditingId(null);
            await load();
        } catch (e) {
            toast('تعذر الحفظ — تأكد من البيانات', 'err');
        } finally {
            setSaving(false);
        }
    };

    const startEdit = (p) => {
        setForm({
            name: p.name || '',
            title: p.title || '',
            dates: p.dates || '',
            text: p.sections.map((s) => s.text).join('\n\n'),
            source: p.source || '',
        });
        setTocRows((Array.isArray(p.toc) && p.toc.length ? p.toc : [EMPTY_TOC_ROW]).map((r) => ({ title: r.title || '', page: r.page == null ? '' : String(r.page) })));
        setEditingId(p._customId);
        navigate('/seer');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    /* NO-DELETE RULE: hide instead of deleting — the biography stays
     * on disk and can be restored from «مخفية». */
    const hideItem = async (p) => {
        try {
            const next = await bridge.hidden.hide('seer', seerKey(p));
            setHiddenState(next);
            toast('تم إخفاء السيرة — تجدها في «مخفية»');
            if (personId) navigate('/seer');
        } catch { toast('تعذّر الإخفاء', 'err'); }
    };
    const unhideItem = async (it) => {
        try {
            const next = await bridge.hidden.unhide('seer', seerKey(it));
            setHiddenState(next);
            toast('تمت إعادة الإظهار');
        } catch { toast('تعذّر الإظهار', 'err'); }
    };

    /* Rukn 1.1.8: after a share submit, persist the pending status. */
    const onShared = async (updated) => {
        await bridge.customContent.update(updated.id, {
            shareStatus: updated.shareStatus,
            shareIssueUrl: updated.shareIssueUrl,
            shareIssueNumber: updated.shareIssueNumber,
        }).catch(() => {});
        setShareItem(null);
        await load();
    };

    if (loading || !people) {
        return <div className="loading-block"><div className="spinner" /><span>جارٍ تحميل السير…</span></div>;
    }

    /* ---------- detail view ---------- */
    if (personId) {
        if (!person) {
            return (
                <div className="page">
                    <EmptyState title="السيرة غير موجودة" desc="ربما أُخفيت — تجدها في «مخفية» في صفحة السير" />
                    <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
                        <button className="btn btn-gold" onClick={() => navigate('/seer')}>العودة إلى السير</button>
                    </div>
                </div>
            );
        }
        return (
            <div className={`page${isFullscreen ? ' reader-fullscreen-page' : ''}`}>
                {isFullscreen ? (
                    <div className="reader-fs-bar">
                        <span className="reader-fs-title">{person.name}</span>
                        <button className="btn btn-ghost btn-sm reader-fs-exit" onClick={toggleFullscreen}><Minimize size={15} /> خروج من ملء الشاشة</button>
                    </div>
                ) : (
                    <div className="page-header page-header-premium">
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/seer')}><ArrowRight size={15} /> كل السير</button>
                            <span style={{ flex: 1 }} />
                            {person._custom ? (
                                <>
                                    <ShareStatusBadge status={person.shareStatus} />
                                    <button className="btn btn-ghost btn-sm" onClick={() => setShareItem(customItems.find((x) => x.id === person._customId))}><Share2 size={13} /> مشاركة</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => startEdit(person)}><Pencil size={13} /> تعديل</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => hideItem(person)}><EyeOff size={13} /> إخفاء</button>
                                </>
                            ) : null}
                            <button className="btn btn-gold btn-sm" onClick={toggleFullscreen}><Maximize size={15} /> قراءة بملء الشاشة</button>
                        </div>
                        <h1 className="page-title" style={{ marginTop: 12 }}>
                            {person.category === 'prophet' ? <Crown size={24} color="var(--accent)" /> : <User size={24} color="var(--accent)" />} {person.name}
                        </h1>
                        <p className="page-sub">{person.title}{person.dates ? ` · ${person.dates}` : ''}</p>
                        {person._custom ? <span className="badge badge-custom"><Sparkles size={11} /> من إضافاتك</span> : null}
                    </div>
                )}

                {/* Rukn 1.1.8: the shared text reader — position, bookmark,
                  * highlight pen, TOC drawer; citation line per section. */}
                <SeerReader key={person.id} person={person} manualToc={person.toc || []} />
                <ShareDialog open={!!shareItem} kind="seer" item={shareItem} onClose={() => setShareItem(null)} onShared={onShared} />
            </div>
        );
    }

    /* ---------- grid view ---------- */
    const myCount = seerItems(visibleCustom).length;

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><ScrollText size={24} color="var(--accent)" /> السير</h1>
                <p className="page-sub">سيرة النبي ﷺ وسير أصحابه رضي الله عنهم — نصوص كاملة حرفية من كتب السيرة والتراجم المعتمدة</p>
            </div>

            <div className="adhkar-hero">
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{arabicNum(people.length)}</span>
                    <span className="adhkar-hero-label">سيرة في الكتاب</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{arabicNum(myCount)}</span>
                    <span className="adhkar-hero-label">سيرة أضفتها</span>
                </div>
                <div className="adhkar-hero-verse ayah-font">﴿ لَّقَدْ كَانَ لَكُمْ فِي رَسُولِ اللَّهِ أُسْوَةٌ حَسَنَةٌ ﴾</div>
            </div>

            {/* search */}
            <div className="row" style={{ gap: 10, marginBottom: 16 }}>
                <div className="search-box grow">
                    <Search size={16} />
                    <input
                        className="input"
                        placeholder="ابحث في السير… (مثال: عمر، خالد، عائشة)"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                    />
                </div>
            </div>

            {/* Prophet — featured card */}
            {!filter && prophet ? (
                <button className="seer-prophet-card" onClick={() => navigate('/seer/' + encodeURIComponent(prophet.id))}>
                    <span className="seer-prophet-icon"><Crown size={30} /></span>
                    <span className="seer-prophet-text">
                        <span className="seer-prophet-name">{prophet.name}</span>
                        <span className="seer-prophet-title">{prophet.title} · {prophet.dates}</span>
                        <span className="seer-prophet-cta">اقرأ السيرة النبوية كاملة ←</span>
                    </span>
                </button>
            ) : null}

            {/* companions grid */}
            {/* Rukn 1.1.18: view mode (grid / list / compact), saved per section. */}
            <div className="row mb-16" style={{ gap: 8, alignItems: 'center' }}>
                <span className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>طريقة العرض:</span>
                <ViewModeSwitch section="seer" />
            </div>
            <h2 style={{ fontSize: 17, fontWeight: 800, margin: '20px 0 10px' }}>سير الصحابة</h2>
            {filtered.length === 0 ? (
                <EmptyState title="لا نتائج" desc={filter ? 'جرّب اسمًا آخر — أو أضف هذه السيرة بنفسك من النموذج بالأسفل' : 'لم تُضف سير بعد'} />
            ) : (
                <div className={`adhkar-cat-grid ${viewModeClass(viewMode)}`}>
                    {filtered.map((p) => (
                        <button key={p.id} className="adhkar-cat-grad" onClick={() => navigate('/seer/' + encodeURIComponent(p.id))}>
                            <span className="adhkar-cat-grad-icon"><User size={24} /></span>
                            <span className="adhkar-cat-grad-name">{p.name}</span>
                            <span className="adhkar-cat-grad-meta">{p.title}</span>
                            <span className="adhkar-cat-grad-meta">{p.dates}</span>
                            {p._custom ? <span className="badge badge-custom"><Sparkles size={11} /> من إضافاتك</span> : null}
                            <span className="adhkar-cat-grad-bar"><span style={{ width: '100%' }} /></span>
                        </button>
                    ))}
                </div>
            )}

            {/* add / edit form */}
            <div className="card my-form-card" style={{ marginTop: 24 }}>
                <div className="my-form-head">
                    <span className="my-form-title">{editingId ? 'تعديل سيرة' : 'أضف سيرة جديدة'}</span>
                    {editingId ? (
                        <button className="btn btn-ghost btn-sm" onClick={() => { setForm(EMPTY_FORM); setTocRows([EMPTY_TOC_ROW]); setEditingId(null); }}><X size={13} /> إلغاء التعديل</button>
                    ) : null}
                </div>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                    <input className="input grow" placeholder="اسم صاحب السيرة * (مثال: سعد بن معاذ)" value={form.name} onChange={(e) => set({ name: e.target.value })} />
                    <input className="input grow" placeholder="اللقب / الوصف (اختياري)" value={form.title} onChange={(e) => set({ title: e.target.value })} />
                    <input className="input" placeholder="التواريخ (اختياري)" value={form.dates} onChange={(e) => set({ dates: e.target.value })} />
                </div>
                <textarea
                    className="input my-textarea"
                    placeholder="محتوى السيرة هنا… (قسّمها بأسطر فارغة بين الفقرات)"
                    value={form.text}
                    onChange={(e) => set({ text: e.target.value })}
                />
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                    <input className="input grow" placeholder="المصدر (اختياري — اذكر الكتاب أو الموقع الذي أخذت منه السيرة)" value={form.source} onChange={(e) => set({ source: e.target.value })} />
                </div>

                {/* Rukn 1.1.8: optional TOC — topic name + target section, skippable */}
                <div style={{ marginTop: 14 }}>
                    <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, fontSize: 14 }}><ListPlus size={15} color="var(--gold)" /> إنشاء فهرس (اختياري)</span>
                        <span className="text-muted" style={{ fontSize: 12 }}>أضف مواضيع السيرة ورقم المقطع لكل موضوع — ستظهر في فهرس القارئ</span>
                    </div>
                    {tocRows.map((row, i) => (
                        <div key={i} className="row" style={{ gap: 8, marginTop: 8 }}>
                            <input className="input grow" placeholder="اسم الموضوع (مثال: إسلامه)" value={row.title} onChange={(e) => setTocRows((rows) => rows.map((r, j) => (j === i ? { ...r, title: e.target.value } : r)))} />
                            <input className="input" style={{ width: 110 }} placeholder="رقم المقطع" inputMode="numeric" value={row.page} onChange={(e) => setTocRows((rows) => rows.map((r, j) => (j === i ? { ...r, page: e.target.value.replace(/[^0-9]/g, '') } : r)))} />
                            {tocRows.length > 1 ? (
                                <button className="btn btn-ghost btn-sm" onClick={() => setTocRows((rows) => rows.filter((_, j) => j !== i))}><X size={13} /></button>
                            ) : null}
                        </div>
                    ))}
                    <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setTocRows((rows) => [...rows, EMPTY_TOC_ROW])}><Plus size={13} /> إضافة موضوع للفهرس</button>
                </div>

                <div className="row" style={{ gap: 10, marginTop: 4 }}>
                    <button className="btn btn-gold" onClick={submit} disabled={saving}>
                        {editingId ? <Pencil size={15} /> : <Plus size={15} />}
                        {saving ? 'جارٍ الحفظ…' : editingId ? 'حفظ التعديل' : 'أضف السيرة'}
                    </button>
                    <span className="text-muted" style={{ fontSize: 12, fontWeight: 700, alignSelf: 'center' }}>
                        سيرتك تُحفظ على جهازك فقط وتظهر هنا مع السير الأصلية
                    </span>
                </div>
            </div>

            {/* my added biographies */}
            {myCount > 0 ? (
                <>
                    <h2 style={{ fontSize: 17, fontWeight: 800, margin: '20px 0 10px' }}>سيري المضافة</h2>
                    <div className="grid grid-1" style={{ gap: 10 }}>
                        {seerItems(visibleCustom).map((it) => (
                            <div key={it.id} className="card my-item">
                                <p className="my-item-text" style={{ fontWeight: 800 }}>{it.name}</p>
                                <p className="text-muted" style={{ fontSize: 13, margin: '4px 0 0' }}>{it.title}{it.dates ? ` · ${it.dates}` : ''}</p>
                                <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                                    <span className="badge badge-custom"><Sparkles size={11} /> من إضافاتك</span>
                                    <ShareStatusBadge status={it.shareStatus} />
                                    {it.source ? <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>المصدر: {it.source}</span> : null}
                                    <span style={{ flex: 1 }} />
                                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/seer/custom:' + encodeURIComponent(it.id))}><BookOpen size={13} /> قراءة</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => setShareItem(it)}><Share2 size={13} /> مشاركة</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => startEdit({ ...it, _customId: it.id, sections: [{ text: it.text }] })}><Pencil size={13} /> تعديل</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => hideItem({ _customId: it.id })}><EyeOff size={13} /> إخفاء</button>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            ) : null}
            {/* hidden biographies — nothing is ever deleted */}
            {hiddenCustom.length > 0 ? (
                <div className="card" style={{ marginTop: 20 }}>
                    <button className="btn btn-ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => setShowHidden(!showHidden)}>
                        <span><EyeOff size={15} color="var(--gold)" /> مخفية ({arabicNum(seerItems(hiddenCustom).length)})</span>
                        <ChevronLeft size={15} style={{ transform: showHidden ? 'rotate(-90deg)' : 'none', transition: 'transform .15s' }} />
                    </button>
                    {showHidden ? (
                        <div style={{ marginTop: 8 }}>
                            {seerItems(hiddenCustom).map((it) => (
                                <div key={it.id} className="row" style={{ gap: 8, alignItems: 'center', padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                    <EyeOff size={14} color="var(--text-muted)" />
                                    <div className="grow" style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>{it.title || 'سيرة'}</div>
                                    </div>
                                    <button className="btn btn-gold btn-sm" onClick={() => unhideItem(it)}><Eye size={13} /> إظهار</button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}
            <ShareDialog open={!!shareItem} kind="seer" item={shareItem} onClose={() => setShareItem(null)} onShared={onShared} />
        </div>
    );
}
