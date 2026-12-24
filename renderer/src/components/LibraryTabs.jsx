import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Plus, Heart, Lock, Globe2, ShieldCheck, Pencil, Trash2, X, Check,
    BookOpen, GraduationCap, Clock3, Ban, BadgeCheck, LayoutGrid, Search,
} from 'lucide-react';
import {
    TAB_SCOPE_LABELS, createCustomTab, editCustomTab, approveCustomTab,
    rejectCustomTab, withdrawCustomTab, visibleCustomTabs, mergeCustomTabs,
    isFavorite, toggleFavorite,
} from '../lib/library-tabs-core';
import {
    loadCustomTabs, saveCustomTabs, loadFavorites, saveFavorites,
    fetchRemoteTabs, submitTabToBackend, moderateTabBackend, deleteTabBackend,
    tabsBackendConfigured, tabsCurrentUser,
} from '../lib/library-tabs-store';
import { arabicNum } from '../lib/courses';

/* Shared subtab model for الدورات and المكتبة:
 * built-in tabs first (program / mine / favorites), then custom tabs
 * (owner private-or-program, user private-or-pending-until-approved),
 * then «+ تبويب جديد». Owner-only controls render only for the owner
 * (local owner mode or server moderator); the server re-checks. */

export function useLibraryTabs(area, { ownerControls = false, toast } = {}) {
    const [tabs, setTabs] = useState(() => loadCustomTabs());
    const [favorites, setFavorites] = useState(() => loadFavorites());
    const [isModerator, setIsModerator] = useState(false);
    const isOwner = ownerControls || isModerator;
    const viewerId = tabsCurrentUser()?.id || '';

    useEffect(() => {
        let alive = true;
        fetchRemoteTabs().then(({ tabs: remote, isModerator: mod }) => {
            if (!alive) return;
            setIsModerator(mod);
            if (remote.length) {
                setTabs((local) => saveCustomTabs(mergeCustomTabs(local, remote)));
            }
        }).catch(() => { /* offline/local is fine */ });
        return () => { alive = false; };
    }, []);

    const persistTabs = useCallback((next) => {
        const saved = saveCustomTabs(next);
        setTabs(saved);
        return saved;
    }, []);

    const upsertTab = useCallback((tab) => {
        setTabs((prev) => {
            const at = prev.findIndex((t) => t.id === tab.id);
            const next = at >= 0 ? prev.map((t, i) => (i === at ? tab : t)) : [...prev, tab];
            return saveCustomTabs(next);
        });
    }, []);

    /* Local first (offline-safe), then the server when the tab is
     * meant to leave this device. Honest toasts: no fake publishing. */
    const saveTab = useCallback(async (tab) => {
        upsertTab(tab);
        if (tab.scope === 'private') {
            toast?.(`اتحفظ تبويب «${tab.label}» خاص بيك`);
            return tab;
        }
        if (!tabsBackendConfigured()) {
            upsertTab({ ...tab, queuedOffline: true });
            toast?.(tab.scope === 'program'
                ? 'التبويب ظاهر على الجهاز ده بس دلوقتي — نشره لكل المستخدمين محتاج إعداد الخادم المجاني مرة واحدة (docs/COURSES.md)'
                : 'اتسجل طلب النشر على الجهاز — البعت للمالك محتاج إعداد الخادم المجاني مرة واحدة (docs/COURSES.md)', 'info');
            return tab;
        }
        try {
            const saved = await submitTabToBackend(tab);
            upsertTab({ ...saved, queuedOffline: false });
            toast?.(tab.scope === 'program'
                ? `اتنشر تبويب «${tab.label}» في البرنامج لكل المستخدمين ✓`
                : 'اتبعت التبويب لقائمة مراجعة صاحب التطبيق — هيظهر في البرنامج لكل المستخدمين تلقائيًا أول ما يعتمده');
            return saved;
        } catch (e) {
            upsertTab({ ...tab, queuedOffline: true });
            toast?.(`محفوظ محليًا وهايتبعت لما الاتصال يرجع: ${e.message}`, 'err');
            return tab;
        }
    }, [toast, upsertTab]);

    const moderateTab = useCallback(async (tab, action, note = '') => {
        const next = action === 'approve' ? approveCustomTab(tab, { note }) : rejectCustomTab(tab, { note });
        upsertTab(next);
        if (tabsBackendConfigured()) {
            try {
                const saved = await moderateTabBackend(next);
                upsertTab({ ...saved, queuedOffline: false });
            } catch (e) {
                upsertTab({ ...next, queuedOffline: true });
                toast?.(`اتسجل القرار محليًا، وبعته للخادم فشل: ${e.message}`, 'err');
                return next;
            }
        }
        toast?.(action === 'approve'
            ? `اتعتمد تبويب «${tab.label}» وبقى في البرنامج لكل المستخدمين تلقائيًا ✓`
            : `اترفض تبويب «${tab.label}»`);
        return next;
    }, [toast, upsertTab]);

    const removeTab = useCallback(async (tab) => {
        persistTabs(loadCustomTabs().filter((t) => t.id !== tab.id));
        if (tabsBackendConfigured() && tab.scope !== 'private') {
            deleteTabBackend(tab.id).catch(() => {});
        }
        toast?.(`اتحذف تبويب «${tab.label}»`);
    }, [persistTabs, toast]);

    const toggleFav = useCallback((entry) => {
        setFavorites((prev) => {
            const next = toggleFavorite(prev, entry);
            saveFavorites(next);
            const added = next.length > prev.length;
            toast?.(added ? `اتضاف «${entry.title}» للمفضلة ♥` : `اتشال «${entry.title}» من المفضلة`);
            return next;
        });
    }, [toast]);

    const areaTabs = useMemo(
        () => visibleCustomTabs(tabs, { area, viewerId, isOwner }),
        [tabs, area, viewerId, isOwner],
    );
    const pendingCount = useMemo(
        () => (isOwner ? areaTabs.filter((t) => t.scope === 'pending').length : 0),
        [areaTabs, isOwner],
    );

    return {
        tabs, areaTabs, favorites, isOwner, isModerator, viewerId, pendingCount,
        saveTab, moderateTab, removeTab, toggleFav,
        isFav: (kind, id) => isFavorite(favorites, kind, id),
    };
}

export function FavoriteButton({ active, onToggle, title }) {
    return (
        <button
            type="button"
            className={`fav-btn${active ? ' on' : ''}`}
            aria-pressed={active}
            aria-label={active ? `إزالة «${title}» من المفضلة` : `إضافة «${title}» للمفضلة`}
            title={active ? 'في المفضلة — اضغط للإزالة' : 'ضيف للمفضلة'}
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); onToggle(); }}
        >
            <Heart size={16} fill={active ? 'currentColor' : 'none'} />
        </button>
    );
}

/* The premium subtab bar: built-ins, then custom tabs, then add. */
export function SubTabsBar({ builtins, customTabs, trailing = [], active, onChange, onAddTab, addLabel = 'تبويب جديد' }) {
    const renderTab = ({ id, label, icon: Icon, count, badge }) => (
        <button
            key={id} type="button" role="tab" aria-selected={active === id}
            className={`subtab${active === id ? ' on' : ''}`}
            onClick={() => onChange(id)}
        >
            {Icon ? <Icon size={16} /> : null}
            <span>{label}</span>
            {count != null ? <span className="subtab-count">{arabicNum(count)}</span> : null}
            {badge ? <span className="subtab-badge">{badge}</span> : null}
        </button>
    );
    return (
        <div className="subtabs" role="tablist" aria-label="أقسام الصفحة">
            {builtins.map(renderTab)}
            {customTabs.map((t) => renderTab({
                id: `tab:${t.id}`,
                label: t.label,
                icon: t.scope === 'program' ? Globe2 : t.scope === 'pending' ? Clock3 : Lock,
                count: t.items.length,
                badge: t.scope === 'pending' ? 'قيد المراجعة' : null,
            }))}
            {trailing.map(renderTab)}
            <button type="button" className="subtab subtab-add" onClick={onAddTab}>
                <Plus size={16} /><span>{addLabel}</span>
            </button>
        </div>
    );
}

const scopeIcon = (scope) => (scope === 'program' ? Globe2 : scope === 'pending' ? Clock3 : Lock);

/* Create/edit a custom tab: name, who sees it, and which items. */
export function CustomTabSheet({ open, area, initial, items, isOwner, onClose, onSave }) {
    const [label, setLabel] = useState('');
    const [description, setDescription] = useState('');
    const [scope, setScope] = useState('private');
    const [picked, setPicked] = useState(() => new Set());
    const [q, setQ] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!open) return undefined;
        setLabel(initial?.label || '');
        setDescription(initial?.description || '');
        setScope(initial?.scope === 'program' ? 'program'
            : initial?.scope === 'pending' ? 'pending' : 'private');
        setPicked(new Set((initial?.items || []).map((i) => i.id)));
        setQ(''); setError('');
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    if (!open) return null;
    const areaLabel = area === 'books' ? 'الكتب' : 'الدورات وقوائم التشغيل';
    const shown = items.filter((i) => !q.trim()
        || i.title.includes(q.trim()) || (i.meta || '').includes(q.trim())).slice(0, 200);
    const toggle = (id) => setPicked((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });
    const save = async () => {
        if (!label.trim()) { setError('اسم التبويب مطلوب'); return; }
        setBusy(true); setError('');
        try {
            const chosen = items.filter((i) => picked.has(i.id))
                .map(({ id, title, meta }) => ({ id, title, meta: meta || '' }));
            const tab = initial
                ? editCustomTab(initial, { label, description, scope, items: chosen }, { owner: isOwner })
                : createCustomTab({ area, label, description, scope, items: chosen },
                    { owner: isOwner, ownerId: tabsCurrentUser()?.id || '', ownerName: tabsCurrentUser()?.name || '' });
            await onSave(tab);
            onClose?.();
        } catch (e) {
            setError(e.message || 'تعذّر حفظ التبويب');
        } finally { setBusy(false); }
    };

    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
            <div className="sheet custom-tab-sheet" role="dialog" aria-modal="true"
                aria-label={initial ? 'تعديل تبويب' : 'تبويب جديد'}>
                <h2 className="sheet-title">
                    <LayoutGrid size={20} /> {initial ? `تعديل تبويب «${initial.label}»` : `تبويب جديد في ${areaLabel}`}
                </h2>
                {isOwner ? (
                    <p className="uc-note"><ShieldCheck size={15} /> انت المالك: التبويب يا خاص بيك انت بس، يا في البرنامج لكل المستخدمين فورًا.</p>
                ) : (
                    <p className="uc-note"><Lock size={15} /> التبويب يا خاص بيك، يا تطلب نشره في البرنامج — ولو صاحب التطبيق اعتمده بيبقى لكل المستخدمين تلقائيًا.</p>
                )}
                <label className="field"><span className="label">اسم التبويب *</span>
                    <input className="input" value={label} autoFocus maxLength={60}
                        placeholder={area === 'books' ? 'مثال: كتب التزكية' : 'مثال: دورات الفقه'}
                        onChange={(e) => setLabel(e.target.value)} /></label>
                <label className="field"><span className="label">وصف قصير (اختياري)</span>
                    <input className="input" value={description} maxLength={500}
                        placeholder="سطر يعرّف اللي هيفتح التبويب ده…"
                        onChange={(e) => setDescription(e.target.value)} /></label>
                <div className="field"><span className="label">مين يقدر يشوف التبويب ده؟</span>
                    <div className="visibility-cards">
                        <button type="button" className={`visibility-card${scope === 'private' ? ' on' : ''}`}
                            onClick={() => setScope('private')}>
                            <Lock size={18} /><b>{isOwner ? 'خاص — ليّا أنا بس' : 'خاص بيّا'}</b>
                            <span>{isOwner ? 'انت بس اللي تشوفه، ومحدش من المستخدمين يعرف عنه حاجة' : 'انت بس اللي تشوفه على جهازك'}</span>
                        </button>
                        <button type="button"
                            className={`visibility-card${scope === 'program' || scope === 'pending' ? ' on' : ''}`}
                            onClick={() => setScope(isOwner ? 'program' : 'pending')}>
                            <Globe2 size={18} /><b>{isOwner ? 'في البرنامج — لكل المستخدمين' : 'اطلب نشره في البرنامج'}</b>
                            <span>{isOwner
                                ? 'بيظهر فورًا لكل المستخدمين في البرنامج'
                                : 'بيروح لمراجعة صاحب التطبيق، وبعد الاعتماد بيظهر لكل المستخدمين تلقائيًا'}</span>
                        </button>
                    </div>
                </div>
                <div className="field">
                    <span className="label">
                        {area === 'books' ? 'الكتب اللي تدخل التبويب' : 'الدورات والقوائم اللي تدخل التبويب'}
                        {' '}({arabicNum(picked.size)} محدد)
                    </span>
                    <div className="search-shell custom-tab-search">
                        <Search size={16} className="search-icon" />
                        <input className="input" placeholder="دوّر بالاسم…" value={q}
                            onChange={(e) => setQ(e.target.value)} />
                    </div>
                    <div className="custom-tab-picker">
                        {shown.map((item) => (
                            <label key={item.id} className={`uc-picker-row${picked.has(item.id) ? ' on' : ''}`}>
                                <input type="checkbox" checked={picked.has(item.id)}
                                    onChange={() => toggle(item.id)} />
                                <span className="grow">{item.title}</span>
                                {item.meta ? <span className="text-muted">{item.meta}</span> : null}
                            </label>
                        ))}
                        {!shown.length ? <p className="text-muted">مفيش عناصر مطابقة — التبويب يقدر يتحفظ فاضي وتضيف له بعدين بالتعديل.</p> : null}
                    </div>
                </div>
                {error ? <p className="sheet-error" role="alert">{error}</p> : null}
                <div className="sheet-actions">
                    <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
                    <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
                        <Check size={15} /> {busy ? 'بيتحفظ…'
                            : initial ? 'حفظ التعديلات'
                                : scope === 'program' ? 'انشر التبويب في البرنامج'
                                    : scope === 'pending' ? 'ابعت لمراجعة المالك' : 'احفظ التبويب'}
                    </button>
                </div>
            </div>
        </div>
    );
}

/* One custom tab's content + its controls (owner moderation here). */
export function CustomTabPanel({ tab, isOwner, viewerId, onEdit, onDelete, onModerate, onWithdraw, children }) {
    const [note, setNote] = useState('');
    if (!tab) return null;
    const ScopeIcon = scopeIcon(tab.scope);
    const mine = !tab.ownerId || (viewerId && tab.ownerId === viewerId);
    const canManage = isOwner || mine;
    return (
        <section className="custom-tab-panel" aria-label={tab.label}>
            <div className="courses-section-head">
                <h2><LayoutGrid size={20} /> {tab.label}</h2>
                {tab.description ? <p>{tab.description}</p> : null}
                <div className="row wrap mt-12" style={{ gap: 8 }}>
                    <span className={`chip custom-tab-scope st-${tab.scope}`}>
                        <ScopeIcon size={14} /> {TAB_SCOPE_LABELS[tab.scope]}
                    </span>
                    <span className="chip">{arabicNum(tab.items.length)} عنصر</span>
                    {tab.origin === 'owner' ? <span className="chip"><ShieldCheck size={14} /> تبويب من صاحب التطبيق</span> : null}
                    {tab.queuedOffline ? <span className="chip">مستني الاتصال للبعت للخادم</span> : null}
                </div>
                {tab.scope === 'rejected' && tab.decisionNote ? (
                    <p className="uc-reject-note">سبب الرفض: {tab.decisionNote}</p>
                ) : null}
            </div>
            {isOwner && tab.scope === 'pending' ? (
                <div className="card custom-tab-review">
                    <b><ShieldCheck size={16} /> تبويب مستني اعتمادك{tab.ownerName ? ` — من ${tab.ownerName}` : ''}</b>
                    <p className="text-muted">لو اعتمدته هيبقى في البرنامج لكل المستخدمين تلقائيًا على طول.</p>
                    <input className="input" placeholder="سبب الرفض (اختياري — بيوصّل لصاحبه)"
                        value={note} onChange={(e) => setNote(e.target.value)} />
                    <div className="row wrap" style={{ gap: 8 }}>
                        <button type="button" className="btn btn-primary btn-sm"
                            onClick={() => onModerate(tab, 'approve', note)}>
                            <BadgeCheck size={15} /> اعتمد وانشر في البرنامج
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm uc-danger"
                            onClick={() => onModerate(tab, 'reject', note)}>
                            <Ban size={15} /> ارفض
                        </button>
                    </div>
                </div>
            ) : null}
            {tab.items.length ? children : (
                <div className="card books-empty">
                    <LayoutGrid size={34} />
                    <b>التبويب ده لسه فاضي</b>
                    <p>{canManage
                        ? 'عدّله واختار العناصر اللي تدخل فيه.'
                        : 'لسه ما اتضافش فيه حاجة.'}</p>
                </div>
            )}
            {canManage ? (
                <div className="row wrap mt-16" style={{ gap: 8 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(tab)}>
                        <Pencil size={14} /> عدّل التبويب وعناصره
                    </button>
                    {tab.scope !== 'private' ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onWithdraw(tab)}>
                            <Lock size={14} /> خلّيه خاص
                        </button>
                    ) : null}
                    <button type="button" className="btn btn-ghost btn-sm uc-danger"
                        onClick={() => { if (window.confirm(`حذف تبويب «${tab.label}» نهائيًا؟`)) onDelete(tab); }}>
                        <Trash2 size={14} /> احذف التبويب
                    </button>
                </div>
            ) : null}
        </section>
    );
}

/* «المفضلة»: favorite books + favorite courses in one place. */
export function FavoritesPanel({ favorites, onOpenBook, onOpenCourse, onRemove, onBrowse }) {
    const books = favorites.filter((f) => f.kind === 'book');
    const courses = favorites.filter((f) => f.kind === 'course');
    if (!favorites.length) {
        return (
            <div className="card books-empty favorites-empty">
                <Heart size={38} />
                <b>لسه ما عندكش مفضلة</b>
                <p>اضغط القلب على أي كتاب أو دورة أو قائمة تشغيل، وهتلاقيهم متجمعين هنا — كتبك ودوراتك المفضلة في مكان واحد.</p>
                {onBrowse ? (
                    <button type="button" className="btn btn-gold" onClick={onBrowse}>
                        <GraduationCap size={16} /> تصفّح دورات البرنامج
                    </button>
                ) : null}
            </div>
        );
    }
    const card = (f, onOpen) => (
        <article key={`${f.kind}:${f.id}`} className="card fav-card">
            <span className="fav-card-ico">
                {f.kind === 'book' ? <BookOpen size={22} /> : <GraduationCap size={22} />}
            </span>
            <div className="grow fav-card-body">
                <b>{f.title}</b>
                {f.meta ? <span className="text-muted">{f.meta}</span> : null}
                <span className="chip">{f.kind === 'book' ? 'كتاب' : 'دورة / قائمة'}</span>
            </div>
            <div className="fav-card-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpen(f)}>افتح</button>
                <button type="button" className="btn btn-icon btn-ghost" title="إزالة من المفضلة"
                    aria-label={`إزالة «${f.title}» من المفضلة`} onClick={() => onRemove(f)}>
                    <X size={15} />
                </button>
            </div>
        </article>
    );
    return (
        <section className="favorites-panel" aria-label="المفضلة">
            <div className="courses-section-head">
                <h2><Heart size={20} /> المفضلة</h2>
                <p>كتبك ودوراتك المفضلة متجمعة هنا — {arabicNum(books.length)} كتاب و{arabicNum(courses.length)} دورة/قائمة.</p>
            </div>
            {courses.length ? (
                <>
                    <h3 className="fav-head"><GraduationCap size={17} /> دورات وقوائم مفضلة ({arabicNum(courses.length)})</h3>
                    <div className="grid grid-3 fav-grid">{courses.map((f) => card(f, onOpenCourse))}</div>
                </>
            ) : null}
            {books.length ? (
                <>
                    <h3 className="fav-head"><BookOpen size={17} /> كتب مفضلة ({arabicNum(books.length)})</h3>
                    <div className="grid grid-3 fav-grid">{books.map((f) => card(f, onOpenBook))}</div>
                </>
            ) : null}
        </section>
    );
}

export { withdrawCustomTab };
