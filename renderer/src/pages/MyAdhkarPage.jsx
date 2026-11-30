/* Rukn 1.1.6 — "أذكاري وأدعيتي": the user adds their own adhkar & du'as.
 * Stored in the main process (userData/custom-content.json) — never in the
 * bundled azkar.json. Custom adhkar join their category in the Adhkar tab
 * and the reader; custom du'as have their own list here; both can appear
 * in the periodic pop-up notifications. */
import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, Plus, Pencil, Hand, BookOpen, RotateCcw, X, Eye, EyeOff, ChevronLeft } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import {
    CUSTOM_ADHKAR_CATEGORIES,
    ADHKAR_CATEGORY_LABELS,
    customAdhkarItems,
    customDuaItems,
} from '../lib/custom-content';
import { adhkarKey, visibleCustomItems, hiddenCustomItems } from '../lib/hidden';
import EmptyState from '../components/EmptyState';
import { arabicRepeatWord } from '../lib/adhkar-counter';

const EMPTY_FORM = { type: 'adhkar', text: '', category: 'morning', repetition: 3, fadl: '', source: '' };

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/* Rukn 1.1.16: `embedded` renders the section inside the unified
 * الأذكار tab (AdhkarPage) — no outer .page wrapper, no page header
 * (the tab already has them). Standalone (old /my-adhkar route) it
 * still renders as a full page. */
export default function MyAdhkarPage({ embedded = false }) {
    const { toast } = useToasts();
    const [items, setItems] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    /* Rukn 1.1.11: NO-DELETE RULE — nothing is deleted; hidden items
     * live in the «مخفية» section below and can be restored. */
    const [hiddenState, setHiddenState] = useState({ adhkar: [] });
    const [showHidden, setShowHidden] = useState(false);

    const load = async () => {
        const [list, hidden] = await Promise.all([
            bridge.customContent.list().catch(() => []),
            bridge.hidden.get().catch(() => ({ adhkar: [] })),
        ]);
        setItems(Array.isArray(list) ? list : []);
        setHiddenState(hidden || { adhkar: [] });
    };
    useEffect(() => { load(); }, []);

    const visibleItems = useMemo(() => visibleCustomItems(hiddenState, 'adhkar', items || []), [items, hiddenState]);
    const hiddenItems = useMemo(() => hiddenCustomItems(hiddenState, 'adhkar', items || []), [items, hiddenState]);
    const adhkar = useMemo(() => customAdhkarItems(visibleItems), [visibleItems]);
    const duas = useMemo(() => customDuaItems(visibleItems), [visibleItems]);
    const byCategory = useMemo(() => {
        const map = {};
        for (const it of adhkar) (map[it.category] = map[it.category] || []).push(it);
        return map;
    }, [adhkar]);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    const submit = async () => {
        if (!form.text.trim()) {
            toast('اكتب نص الذكر أو الدعاء أولاً', 'err');
            return;
        }
        setSaving(true);
        try {
            if (editingId) {
                await bridge.customContent.update(editingId, form);
                toast('تم حفظ التعديل');
            } else {
                await bridge.customContent.add(form);
                toast(form.type === 'dua' ? 'تمت إضافة الدعاء' : 'تمت إضافة الذكر');
            }
            setForm(EMPTY_FORM);
            setEditingId(null);
            await load();
        } catch (e) {
            toast('تعذر الحفظ — تأكد من البيانات', 'err');
        } finally {
            setSaving(false);
        }
    };

    const startEdit = (it) => {
        setForm({
            type: it.type,
            text: it.text,
            category: it.category || 'morning',
            repetition: it.repetition || 3,
            fadl: it.fadl || '',
            source: it.source || '',
        });
        setEditingId(it.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const cancelEdit = () => {
        setForm(EMPTY_FORM);
        setEditingId(null);
    };

    /* NO-DELETE RULE: hide instead of deleting — the item stays on disk
     * and can be restored from «مخفية». */
    const hideItem = async (it) => {
        try {
            const next = await bridge.hidden.hide('adhkar', adhkarKey(it));
            setHiddenState(next);
            toast('تم إخفاء العنصر — تجده في «مخفية»');
        } catch { toast('تعذّر الإخفاء', 'err'); }
    };
    const unhideItem = async (it) => {
        try {
            const next = await bridge.hidden.unhide('adhkar', adhkarKey(it));
            setHiddenState(next);
            toast('تمت إعادة الإظهار');
        } catch { toast('تعذّر الإظهار', 'err'); }
    };

    if (items === null) {
        return <div className="loading-block"><div className="spinner" /><span>جارٍ تحميل إضافاتك…</span></div>;
    }

    const isDua = form.type === 'dua';

    return (
        <div className={embedded ? undefined : 'page'}>
            {!embedded ? (
            <div className="page-header page-header-premium">
                <h1 className="page-title"><Sparkles size={24} color="var(--accent)" /> أذكاري وأدعيتي</h1>
                <p className="page-sub">أضف أذكارك وأدعيتك الخاصة — تظهر مع الأذكار الأصلية، وفي قارئ الأذكار، وفي الرسائل المنبثقة</p>
            </div>
            ) : null}

            <div className="adhkar-hero">
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{adhkar.length.toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">أذكار أضفتها</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{duas.length.toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">أدعية أضفتها</span>
                </div>
                <div className="adhkar-hero-verse ayah-font">﴿ وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ ﴾</div>
            </div>

            {/* add / edit form */}
            <div className="card my-form-card">
                <div className="my-form-head">
                    <span className="my-form-title">{editingId ? 'تعديل' : 'أضف جديداً'}</span>
                    {editingId ? (
                        <button className="btn btn-ghost btn-sm" onClick={cancelEdit}><X size={13} /> إلغاء التعديل</button>
                    ) : null}
                </div>

                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="seg">
                        <button className={!isDua ? 'on' : ''} onClick={() => set({ type: 'adhkar' })}>ذكر</button>
                        <button className={isDua ? 'on' : ''} onClick={() => set({ type: 'dua' })}>دعاء</button>
                    </span>
                    {!isDua ? (
                        <select className="select" value={form.category} onChange={(e) => set({ category: e.target.value })} aria-label="الفئة">
                            {CUSTOM_ADHKAR_CATEGORIES.map((c) => (
                                <option key={c.key} value={c.key}>{c.label}</option>
                            ))}
                        </select>
                    ) : null}
                    {!isDua ? (
                        <label className="my-rep-label">
                            التكرار
                            <input
                                type="number" className="input my-rep-input" min={1} max={1000}
                                value={form.repetition}
                                onChange={(e) => set({ repetition: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })}
                            />
                            <span className="text-muted">{arabicRepeatWord(form.repetition)}</span>
                        </label>
                    ) : null}
                </div>

                <textarea
                    className="input my-textarea"
                    placeholder={isDua ? 'اكتب الدعاء هنا…' : 'اكتب نص الذكر هنا…'}
                    value={form.text}
                    onChange={(e) => set({ text: e.target.value })}
                />
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                    <input className="input grow" placeholder="الفضل / الأجر (اختياري)" value={form.fadl} onChange={(e) => set({ fadl: e.target.value })} />
                    <input className="input grow" placeholder="المصدر (اختياري)" value={form.source} onChange={(e) => set({ source: e.target.value })} />
                </div>
                <div className="row" style={{ gap: 10, marginTop: 4 }}>
                    <button className="btn btn-gold" onClick={submit} disabled={saving}>
                        {editingId ? <Pencil size={15} /> : <Plus size={15} />}
                        {saving ? 'جارٍ الحفظ…' : editingId ? 'حفظ التعديل' : isDua ? 'أضف الدعاء' : 'أضف الذكر'}
                    </button>
                    {!isDua ? (
                        <span className="text-muted" style={{ fontSize: 12, fontWeight: 700, alignSelf: 'center' }}>
                            سيظهر في «{ADHKAR_CATEGORY_LABELS[form.category]}» على صفحة الأذكار
                        </span>
                    ) : (
                        <span className="text-muted" style={{ fontSize: 12, fontWeight: 700, alignSelf: 'center' }}>
                            سيظهر هنا وفي الرسائل المنبثقة
                        </span>
                    )}
                </div>
            </div>

            {/* my adhkar, grouped by category */}
            <h2 style={{ fontSize: 17, fontWeight: 800, margin: '20px 0 10px' }}>أذكاري المضافة</h2>
            {adhkar.length === 0 ? (
                <EmptyState title="لم تضف أي ذكر بعد" desc="اكتب ذكرك في النموذج أعلاه واختر فئته — سيظهر مع أذكار تلك الفئة" />
            ) : (
                CUSTOM_ADHKAR_CATEGORIES.filter((c) => (byCategory[c.key] || []).length).map((c) => (
                    <div key={c.key} style={{ marginBottom: 14 }}>
                        <div className="my-cat-head"><Hand size={15} color="var(--gold)" /> {c.label} <span className="text-muted">· {arabicNum(byCategory[c.key].length)} أذكار</span></div>
                        <div className="grid grid-1" style={{ gap: 10 }}>
                            {byCategory[c.key].map((it) => (
                                <div key={it.id} className="card my-item">
                                    <p className="ayah-font my-item-text">{it.text}</p>
                                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                        <span className="chip">×{arabicNum(it.repetition || 3)} · {arabicRepeatWord(it.repetition || 3)}</span>
                                        {it.fadl ? <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>{it.fadl}</span> : null}
                                        {it.source ? <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>— {it.source}</span> : null}
                                        <span style={{ flex: 1 }} />
                                        <button className="btn btn-ghost btn-sm" onClick={() => startEdit(it)} title="تعديل"><Pencil size={13} /> تعديل</button>
                                        <button className="btn btn-ghost btn-sm" onClick={() => hideItem(it)} title="إخفاء"><EyeOff size={13} /> إخفاء</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))
            )}

            {/* my duas */}
            <h2 style={{ fontSize: 17, fontWeight: 800, margin: '20px 0 10px' }}>أدعيتي</h2>
            {duas.length === 0 ? (
                <EmptyState title="لم تضف أي دعاء بعد" desc="اكتب دعاءك في النموذج أعلاه واختر «دعاء» — سيظهر هنا وفي الرسائل المنبثقة" />
            ) : (
                <div className="grid grid-1" style={{ gap: 10 }}>
                    {duas.map((it) => (
                        <div key={it.id} className="card my-item">
                            <p className="ayah-font my-item-text">{it.text}</p>
                            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                <span className="badge badge-custom"><BookOpen size={11} /> دعاء</span>
                                {it.fadl ? <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>{it.fadl}</span> : null}
                                {it.source ? <span className="text-muted" style={{ fontSize: 12, fontWeight: 700 }}>— {it.source}</span> : null}
                                <span style={{ flex: 1 }} />
                                <button className="btn btn-ghost btn-sm" onClick={() => startEdit(it)} title="تعديل"><Pencil size={13} /> تعديل</button>
                                <button className="btn btn-ghost btn-sm" onClick={() => hideItem(it)} title="إخفاء"><EyeOff size={13} /> إخفاء</button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* hidden items — nothing is ever deleted */}
            {hiddenItems.length > 0 ? (
                <div className="card" style={{ marginTop: 20 }}>
                    <button className="btn btn-ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => setShowHidden(!showHidden)}>
                        <span><EyeOff size={15} color="var(--gold)" /> مخفية ({arabicNum(hiddenItems.length)})</span>
                        <ChevronLeft size={15} style={{ transform: showHidden ? 'rotate(-90deg)' : 'none', transition: 'transform .15s' }} />
                    </button>
                    {showHidden ? (
                        <div style={{ marginTop: 8 }}>
                            {hiddenItems.map((it) => (
                                <div key={it.id} className="row" style={{ gap: 8, alignItems: 'center', padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                    <EyeOff size={14} color="var(--text-muted)" />
                                    <div className="grow" style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.text}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>{it.type === 'dua' ? 'دعاء' : 'ذكر'}</div>
                                    </div>
                                    <button className="btn btn-gold btn-sm" onClick={() => unhideItem(it)}><Eye size={13} /> إظهار</button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            ) : null}

            <div className="row" style={{ justifyContent: 'center', gap: 8, marginTop: 20 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => { setForm({ ...EMPTY_FORM, type: 'adhkar', category: 'morning' }); setEditingId(null); }}><RotateCcw size={13} /> إضافة ذكر صباحي</button>
            </div>
        </div>
    );
}
