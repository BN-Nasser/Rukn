/* Rukn 1.1.17 — Widget Studio (استوديو الويدجت).
 *
 * DESIGN SOURCE: ~/workspace/rukn/feature-requests/WIDGET-DESIGNS-2026-12-01.md
 * One place to browse all 20 widget templates, preview each one live
 * with real data, and design it in an editor with a live preview and
 * three tabs — المحتوى (what it shows) / الشكل (theme, pattern, frame)
 * / النص (digits, clock) — starting from a ready template, never a
 * blank page. Settings persist in settings.widgets / iqama_minutes /
 * smart_widget_rules / prayer_tracker and sync like other settings.
 * Desktop: opens the widget as a small frameless window. Mobile:
 * pushes the latest data to the Android home-screen widget.
 * Route: #/widgets. */

import React, { useEffect, useMemo, useState } from 'react';
import {
    LayoutGrid, Clock, Hand, BookOpen, Target, CalendarDays, MoonStar, Monitor,
    Smartphone, Settings2, CheckCircle2, ChevronRight,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts } from '../lib/hooks';
import { navigate } from '../lib/router';
import WidgetView from '../components/WidgetView';
import {
    WIDGET_TEMPLATES, WIDGET_TYPES, getWidgetTemplate,
    normalizeWidgetConfig, normalizeWidgetSettings, normalizeIqamaMinutes,
    ayahOfDay, dhikrOfDayIndex, flattenAdhkar, dailyPick, myAyahOfDay,
    DEFAULT_IQAMA_MINUTES, IQAMA_PRAYERS,
    WIDGET_FAMILIES, SPIRITUAL_THEMES,
    WIDGET_PATTERNS, WIDGET_FRAMES,
    SMART_SEGMENTS, SMART_KINDS, normalizeSmartRules,
    normalizePrayerTracker, toggleTrackedPrayer,
    qiblaBearing, kaabaDistanceKm,
} from '../lib/widgets';
import { WIDGET_SHAPES } from '../lib/app-themes';
import { PRAYER_NAMES_AR } from '../lib/prayer-time';
import { loadState as loadKhatmahState, surahOfPage } from '../lib/khatmah';
import { loadAdhkarDone } from '../lib/adhkar-done';
import EmptyState from '../components/EmptyState';

const TYPE_ICONS = { prayer: Clock, quran: BookOpen, khatmah: Target, date: CalendarDays, night: MoonStar };

export default function WidgetStudioPage() {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const [type, setType] = useState('prayer');
    const [selectedId, setSelectedId] = useState('prayer-next');
    const [tab, setTab] = useState('content');
    const [prayer, setPrayer] = useState(null);
    const [calendar, setCalendar] = useState(null);
    const [surahs, setSurahs] = useState([]);
    const [ayah, setAyah] = useState(null);
    const [dhikr, setDhikr] = useState(null);
    const [asma, setAsma] = useState(null);
    const [hadith, setHadith] = useState(null);
    const [myAyah, setMyAyah] = useState(null);
    const [adhkarProgress, setAdhkarProgress] = useState(null);
    const [opening, setOpening] = useState(false);
    const [pushing, setPushing] = useState(false);

    const widgetSettings = useMemo(() => normalizeWidgetSettings(settings && settings.widgets), [settings]);
    const iqamaMinutes = useMemo(() => normalizeIqamaMinutes(settings && settings.iqama_minutes), [settings]);
    const smartRules = useMemo(() => normalizeSmartRules(settings && settings.smart_widget_rules), [settings]);
    const tracker = useMemo(() => normalizePrayerTracker(settings && settings.prayer_tracker), [settings]);
    const appMode = (settings && settings.app_theme_mode) || 'night';
    const selected = getWidgetTemplate(selectedId) || WIDGET_TEMPLATES[0];
    const selectedConfig = normalizeWidgetConfig(widgetSettings[selected.id]);

    useEffect(() => {
        bridge.prayer().then((d) => { if (d && !d.error) setPrayer(d); }).catch(() => {});
        bridge.calendar().then(setCalendar).catch(() => {});
        bridge.data('quran').then((list) => {
            const arr = Array.isArray(list) ? list : [];
            setSurahs(arr);
            setAyah(ayahOfDay(arr));
            bridge.bookmarks.get().then((ids) => {
                const list = Array.isArray(ids) ? ids : [];
                setMyAyah(myAyahOfDay({ bookmarkIds: list, surahs: arr }));
            }).catch(() => {});
        }).catch(() => {});
        bridge.data('azkar').then((data) => {
            const flat = flattenAdhkar(data);
            if (!flat.length) return;
            setDhikr(flat[dhikrOfDayIndex(flat.length)]);
            /* Adhkar progress: morning set before noon, evening after. */
            const hour = new Date().getHours();
            const cat = hour < 12 ? 'أذكار الصباح' : 'أذكار المساء';
            const group = flat.filter((x) => x.category === cat);
            const done = loadAdhkarDone();
            const doneCount = group.filter((g) => g.id != null && done.ids.map(String).includes(String(g.id))).length;
            const today = group[dhikrOfDayIndex(group.length) || 0];
            setAdhkarProgress({ category: cat, current: today || group[0] || null, done: doneCount, total: group.length });
        }).catch(() => {});
        bridge.data('asma').then((d) => {
            const names = Array.isArray(d) ? d : (d && d.names) || [];
            if (names.length) setAsma(dailyPick(names));
        }).catch(() => {});
        bridge.data('hadith-nawawi').then((d) => {
            const list = Array.isArray(d) ? d : (d && d.hadiths) || [];
            if (list.length) setHadith(dailyPick(list));
        }).catch(() => {});
    }, []);

    const khatmahPlan = useMemo(() => {
        try { return (loadKhatmahState() || {}).plan || null; } catch (_) { return null; }
    }, []);
    const lastPage = useMemo(() => {
        if (!khatmahPlan || !khatmahPlan.currentPage) return null;
        const page = Number(khatmahPlan.currentPage) || 1;
        const surahNum = surahOfPage(page);
        const s = surahs.find((x) => Number(x.Number) === surahNum);
        return { page, surahNumber: surahNum, surahName: s ? String(s.Name || '') : '', juz: Math.ceil(page / 20) };
    }, [khatmahPlan, surahs]);

    const qibla = useMemo(() => {
        const lat = settings && settings.prayer_lat;
        const lon = settings && settings.prayer_lon;
        if (lat == null || lon == null) return null;
        const degrees = qiblaBearing(Number(lat), Number(lon));
        if (degrees == null) return null;
        return { degrees, distanceKm: kaabaDistanceKm(Number(lat), Number(lon)) };
    }, [settings]);

    const updateConfig = (patch) => {
        const next = { ...widgetSettings, [selected.id]: { ...selectedConfig, ...patch } };
        setSetting('widgets', next);
    };

    const applySpiritualTheme = (themeKey) => {
        const th = SPIRITUAL_THEMES.find((t) => t.key === themeKey);
        if (!th) return;
        const fam = WIDGET_FAMILIES.find((f) => f.key === th.family) || WIDGET_FAMILIES[0];
        updateConfig({ shape: fam.shape, followAppColors: fam.followAppColors, pattern: th.pattern, frame: th.frame });
        toast(`تم تطبيق ثيم «${th.label}»`, 'ok');
    };

    const openDesktopWidget = async () => {
        setOpening(true);
        try {
            await bridge.widget.open({ templateId: selected.id, type: selected.type });
            toast('تم فتح الويدجت على سطح المكتب', 'ok');
        } catch (_) {
            toast('الويدجت المكتبي غير متاح هنا — جرّب من نسخة سطح المكتب', 'err');
        }
        setOpening(false);
    };

    const pushToPhoneWidget = async () => {
        setPushing(true);
        try {
            const res = await bridge.widget.push({
                templateId: selected.id,
                nextPrayer: prayer ? prayer.nextPrayer : null,
                nextPrayerAt: prayer ? prayer.nextPrayerAt : null,
                nextPrayerTime: prayer && prayer.nextPrayer ? prayer[prayer.nextPrayer.toLowerCase()] : null,
                iqamaMinutes,
                ayah: ayah ? { text: ayah.text, ref: ayah.ref } : null,
                hijri: calendar ? calendar.hijri : '',
                config: selectedConfig,
            });
            if (res && res.updated) toast('تم تحديث ويدجت الشاشة الرئيسية', 'ok');
            else toast('أضِف الويدجت من الشاشة الرئيسية: اضغط مطولاً ثم «ويدجت» ثم «رُكن»', 'info');
        } catch (_) {
            toast('أضِف الويدجت من الشاشة الرئيسية: اضغط مطولاً ثم «ويدجت» ثم «رُكن»', 'info');
        }
        setPushing(false);
    };

    const onTogglePrayer = (dateStr, key) => {
        setSetting('prayer_tracker', toggleTrackedPrayer(tracker, dateStr, key));
    };

    const viewProps = {
        appMode, prayer, calendar, ayah, dhikr, asma, hadith, myAyah, surahs,
        khatmahPlan, lastPage, qibla, tracker, onTogglePrayer,
        adhkarProgress, smartRules, iqamaMinutes,
        onNavigate: (to) => navigate(to),
        onPlayAyah: (a) => { if (a) navigate('/quran/' + a.surahNumber); },
    };

    const list = WIDGET_TEMPLATES.filter((t) => t.type === type);

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><LayoutGrid size={24} color="var(--gold)" /> استوديو الويدجت</h1>
                <p className="page-sub">20 نموذجاً فاخراً — للصلاة والأذكار والقرآن والختمة والتاريخ — على سطح مكتبك وشاشة هاتفك الرئيسية</p>
            </div>

            {/* type filter */}
            <div className="row wrap mb-16" style={{ gap: 8 }}>
                {WIDGET_TYPES.map((t) => {
                    const Icon = TYPE_ICONS[t.key] || LayoutGrid;
                    return (
                        <button key={t.key} className={`chip ${type === t.key ? 'active' : ''}`} onClick={() => setType(t.key)}>
                            <Icon size={14} /> {t.label} ({WIDGET_TEMPLATES.filter((x) => x.type === t.key).length})
                        </button>
                    );
                })}
            </div>

            <div className="widget-studio">
                {/* gallery */}
                <div className="widget-gallery">
                    {list.map((t) => (
                        <button key={t.id}
                            className={`card card-hover widget-gallery-item ${selectedId === t.id ? 'on' : ''}`}
                            onClick={() => setSelectedId(t.id)}>
                            <div className="widget-gallery-preview">
                                <WidgetView {...viewProps} templateId={t.id} config={widgetSettings[t.id]} />
                            </div>
                            <div className="widget-gallery-label">{t.label}</div>
                            <div className="widget-gallery-desc">{t.desc}</div>
                        </button>
                    ))}
                    {list.length === 0 ? <EmptyState icon="search" title="لا توجد نماذج" /> : null}
                </div>

                {/* editor */}
                <div className="card widget-custom">
                    <h3 className="widget-custom-title"><Settings2 size={18} color="var(--accent)" /> تخصيص «{selected.label}»</h3>

                    <div className="widget-custom-preview">
                        <WidgetView {...viewProps} templateId={selected.id} config={selectedConfig} />
                    </div>

                    {/* editor tabs: Content / Style / Text */}
                    <div className="row mb-16" style={{ gap: 8 }}>
                        {[{ k: 'content', l: 'المحتوى' }, { k: 'style', l: 'الشكل' }, { k: 'text', l: 'النص' }].map((tb) => (
                            <button key={tb.k} className={`chip ${tab === tb.k ? 'active' : ''}`} onClick={() => setTab(tb.k)}>{tb.l}</button>
                        ))}
                    </div>

                    {tab === 'content' ? (
                        <>
                            <div className="widget-field">
                                <label className="widget-toggle">
                                    <input type="checkbox" checked={selectedConfig.showIqama}
                                        onChange={(e) => updateConfig({ showIqama: e.target.checked })} />
                                    <span>إظهار وقت الإقامة مع كل صلاة</span>
                                </label>
                                <label className="widget-toggle">
                                    <input type="checkbox" checked={selectedConfig.showAyah}
                                        onChange={(e) => updateConfig({ showAyah: e.target.checked })} />
                                    <span>إظهار نص آية اليوم (وليس مرجعها فقط)</span>
                                </label>
                                <label className="widget-toggle">
                                    <input type="checkbox" checked={selectedConfig.showSunnah}
                                        onChange={(e) => updateConfig({ showSunnah: e.target.checked })} />
                                    <span>إظهار ملاحظات السنن في جدول اليوم</span>
                                </label>
                                <label className="widget-toggle">
                                    <input type="checkbox" checked={selectedConfig.showSunnahPrayers}
                                        onChange={(e) => updateConfig({ showSunnahPrayers: e.target.checked })} />
                                    <span>إضافة صلاتي الضحى والتهجد للجدول</span>
                                </label>
                            </div>

                            {/* iqama minutes */}
                            <h3 className="widget-custom-title" style={{ marginTop: 8 }}><Clock size={18} color="var(--accent)" /> أوقات الإقامة (دقائق بعد الأذان)</h3>
                            <div className="widget-iqama-grid">
                                {IQAMA_PRAYERS.map((key) => (
                                    <label key={key} className="widget-iqama-row">
                                        <span>{PRAYER_NAMES_AR[key]}</span>
                                        <input type="number" min={0} max={60} value={iqamaMinutes[key]}
                                            onChange={(e) => setSetting('iqama_minutes', { ...iqamaMinutes, [key]: Number(e.target.value) || 0 })} />
                                        <span className="text-muted">دقيقة</span>
                                    </label>
                                ))}
                            </div>
                            <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }}
                                onClick={() => setSetting('iqama_minutes', { ...DEFAULT_IQAMA_MINUTES })}>
                                إعادة للافتراضي
                            </button>

                            {/* smart rotation rules */}
                            <h3 className="widget-custom-title" style={{ marginTop: 22 }}><MoonStar size={18} color="var(--accent)" /> قواعد الويدجت الذكي</h3>
                            <p className="text-muted" style={{ fontSize: 12, marginBottom: 10 }}>ماذا يعرض الويدجت الذكي في كل فترة من اليوم؟</p>
                            {SMART_SEGMENTS.map((seg) => (
                                <label key={seg.key} className="widget-rule-row">
                                    <span>{seg.label}</span>
                                    <select className="select" value={smartRules[seg.key]}
                                        onChange={(e) => setSetting('smart_widget_rules', { ...smartRules, [seg.key]: e.target.value })}>
                                        {SMART_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                                    </select>
                                </label>
                            ))}
                        </>
                    ) : null}

                    {tab === 'style' ? (
                        <>
                            <div className="widget-field">
                                <div className="widget-field-label">الثيم الروحاني</div>
                                <div className="row wrap" style={{ gap: 8 }}>
                                    {SPIRITUAL_THEMES.map((th) => (
                                        <button key={th.key} className="chip" onClick={() => applySpiritualTheme(th.key)}>{th.label}</button>
                                    ))}
                                </div>
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">عائلة التصميم</div>
                                <div className="row wrap" style={{ gap: 8 }}>
                                    {WIDGET_FAMILIES.map((f) => (
                                        <button key={f.key} className="chip"
                                            onClick={() => updateConfig({ shape: f.shape, followAppColors: f.followAppColors, pattern: f.pattern, frame: f.frame })}>{f.label}</button>
                                    ))}
                                </div>
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">الشكل</div>
                                <div className="row wrap" style={{ gap: 8 }}>
                                    {WIDGET_SHAPES.map((s) => (
                                        <button key={s.key}
                                            className={`chip ${selectedConfig.shape === s.key ? 'active' : ''}`}
                                            onClick={() => updateConfig({ shape: s.key })}>{s.label}</button>
                                    ))}
                                </div>
                                <div className="text-muted" style={{ fontSize: 12, marginTop: 6 }}>«يتبع الجهاز» يجعل الويدجت يتبع نمط التطبيق: نهاري ← ورق، ليلي ← حبر، زجاج سائل ← زجاج.</div>
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">النقش الإسلامي</div>
                                <div className="row wrap" style={{ gap: 8 }}>
                                    {WIDGET_PATTERNS.map((p) => (
                                        <button key={p.key} className={`chip ${selectedConfig.pattern === p.key ? 'active' : ''}`}
                                            onClick={() => updateConfig({ pattern: p.key })}>{p.label}</button>
                                    ))}
                                </div>
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">الإطار</div>
                                <div className="row wrap" style={{ gap: 8 }}>
                                    {WIDGET_FRAMES.map((f) => (
                                        <button key={f.key} className={`chip ${selectedConfig.frame === f.key ? 'active' : ''}`}
                                            onClick={() => updateConfig({ frame: f.key })}>{f.label}</button>
                                    ))}
                                </div>
                            </div>
                            <div className="widget-field">
                                <label className="widget-toggle">
                                    <input type="checkbox" checked={selectedConfig.followAppColors}
                                        onChange={(e) => updateConfig({ followAppColors: e.target.checked })} />
                                    <span>اللون يتبع ألوان التطبيق</span>
                                </label>
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">شفافية الخلفية — {selectedConfig.opacity}٪</div>
                                <input type="range" min={10} max={100} step={5} value={selectedConfig.opacity}
                                    onChange={(e) => updateConfig({ opacity: Number(e.target.value) })} className="widget-slider" />
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">الحجم</div>
                                <div className="row" style={{ gap: 8 }}>
                                    {[{ k: 's', l: 'صغير' }, { k: 'm', l: 'متوسط' }, { k: 'l', l: 'كبير' }].map((s) => (
                                        <button key={s.k} className={`chip ${selectedConfig.size === s.k ? 'active' : ''}`}
                                            onClick={() => updateConfig({ size: s.k })}>{s.l}</button>
                                    ))}
                                </div>
                            </div>
                        </>
                    ) : null}

                    {tab === 'text' ? (
                        <>
                            <div className="widget-field">
                                <div className="widget-field-label">الأرقام</div>
                                <div className="row" style={{ gap: 8 }}>
                                    <button className={`chip ${selectedConfig.digits === 'western' ? 'active' : ''}`}
                                        onClick={() => updateConfig({ digits: 'western' })}>غربية (123)</button>
                                    <button className={`chip ${selectedConfig.digits === 'eastern' ? 'active' : ''}`}
                                        onClick={() => updateConfig({ digits: 'eastern' })}>عربية مشرقية (١٢٣)</button>
                                </div>
                            </div>
                            <div className="widget-field">
                                <div className="widget-field-label">الساعة</div>
                                <div className="row" style={{ gap: 8 }}>
                                    <button className={`chip ${selectedConfig.hour12 ? 'active' : ''}`}
                                        onClick={() => updateConfig({ hour12: true })}>12 ساعة</button>
                                    <button className={`chip ${!selectedConfig.hour12 ? 'active' : ''}`}
                                        onClick={() => updateConfig({ hour12: false })}>24 ساعة</button>
                                </div>
                            </div>
                            <p className="text-muted" style={{ fontSize: 12 }}>الآيات تظهر دائمًا بخط المصحف العثماني، والعناوين بخط النسخ — كما في التطبيق.</p>
                        </>
                    ) : null}

                    <div className="row wrap" style={{ gap: 8, marginTop: 14 }}>
                        <button className="btn btn-gold" onClick={openDesktopWidget} disabled={opening}>
                            <Monitor size={15} /> {opening ? 'جارٍ الفتح…' : 'فتح على سطح المكتب'}
                        </button>
                        <button className="btn" onClick={pushToPhoneWidget} disabled={pushing}>
                            <Smartphone size={15} /> {pushing ? 'جارٍ التحديث…' : 'تحديث ويدجت الهاتف'}
                        </button>
                    </div>
                    <p className="text-muted" style={{ fontSize: 12, marginTop: 10 }}>
                        على الهاتف: بعد التحديث، أضِف الويدجت من الشاشة الرئيسية (ضغطة مطوّلة ← «ويدجت» ← «رُكن»).
                        على سطح المكتب: الويدجت نافذة صغيرة فوق النوافذ، ويمكنك سحبها وتغيير حجمها.
                    </p>
                    <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }}
                        onClick={() => navigate('/prayer')}>
                        الصلاة القادمة <ChevronRight size={14} />
                    </button>
                </div>
            </div>
        </div>
    );
}
