/* Stage 4 — widget studio (brief §4.2/4.4): browse the catalog,
 * preview the exact design, configure preset/background/size, and
 * place floating windows on the desktop. No new main tab: reached
 * from Settings, Home and the tray. On mobile the studio previews
 * honestly and says placing happens on the home screen — Android
 * AppWidgetProviders are not built in this stage. */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutGrid, MonitorUp, Trash2, Eye, EyeOff, RefreshCw, Smartphone } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import { useWidgetData } from '../lib/widget-data';
import { useToasts } from '../lib/hooks';
import WidgetView from '../components/WidgetView';
import WidgetScene from '../components/WidgetScenes';
import {
    WIDGET_CATALOG, WIDGET_GROUPS, WIDGET_PRESETS, WIDGET_BACKGROUNDS,
    SIZE_CLASSES, widgetById, presetById, backgroundById, todayKey,
    NEXT_PRAYER_DESIGNS, nextDesignById,
} from '../lib/widgets';

const ar = (n) => Number(n || 0).toLocaleString('ar-EG');

export default function WidgetStudioPage() {
    const mobile = Boolean(window.__RUKN_MOBILE__);
    const { toast } = useToasts();
    const [selectedId, setSelectedId] = useState('next');
    const [preset, setPreset] = useState('midnight-gold');
    const [background, setBackground] = useState('midnight-gold');
    const [size, setSize] = useState('medium');
    const [bgStrength, setBgStrength] = useState(0.85);
    const [nextDesign, setNextDesign] = useState('mihrab');
    const [previewPrayer, setPreviewPrayer] = useState('');
    const [snap, setSnap] = useState({ instances: [], openIds: [], restoreOnLaunch: true });
    const [intention, setIntention] = useState('');
    const data = useWidgetData({ needDataset: true });
    const def = widgetById(selectedId);

    const reload = useCallback(() => {
        bridge.widgets.list().then((s) => { if (s) setSnap(s); }).catch(() => {});
    }, []);
    useEffect(() => {
        reload();
        const off = bridge.widgets.onChanged((s) => { if (s && s.instances) setSnap((cur) => ({ ...cur, ...s })); });
        return off;
    }, [reload]);

    useEffect(() => {
        if (def) setSize(def.size);
    }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const cur = data.settings?.daily_intention;
        if (cur && cur.date === todayKey()) setIntention(cur.text || '');
    }, [data.settings]);

    const previewInstance = useMemo(() => ({
        id: 'preview', widgetId: selectedId, preset, background, size,
        bgStrength, opacity: 1, alwaysOnTop: true, locked: false,
        options: selectedId === 'next' ? { nextDesign } : {},
    }), [selectedId, preset, background, size, bgStrength, nextDesign]);

    const place = async () => {
        const res = await bridge.widgets.create(selectedId, { preset, background, size, bgStrength, options: selectedId === 'next' ? { nextDesign } : {} }).catch(() => null);
        if (res?.instance) {
            toast(`وُضعت «${def.label}» على سطح المكتب`);
            reload();
        } else {
            toast('تعذر وضع الويدجت — الوضع متاح في تطبيق سطح المكتب', 'err');
        }
    };

    const openIds = new Set(snap.openIds || []);

    return (
        <div className="page wg-studio">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><LayoutGrid size={24} color="var(--accent)" /> استوديو الويدجتات</h1>
                <p className="page-sub">
                    {mobile
                        ? 'معاينة الكتالوج كاملًا — وضع الويدجت على الشاشة الرئيسية للأندرويد لم يُبنَ في هذه المرحلة بعد، والوضع الفعلي حاليًا على سطح المكتب.'
                        : 'اختر ويدجتًا وخصّص تصميمه ثم ضعه نافذة عائمة على سطح المكتب — كل نسخة بإعداداتها وموضعها المستقل.'}
                </p>
            </div>

            {mobile ? (
                <div className="card" style={{ padding: '13px 18px', display: 'flex', gap: 11, alignItems: 'center' }}>
                    <Smartphone size={20} color="var(--gold)" />
                    <span style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.8 }}>
                        على الموبايل: المعاينة والتخصيص هنا، أما الوضع فيكون على الشاشة الرئيسية —
                        مزوّدات أندرويد (AppWidgetProviders) خارج نطاق هذه المرحلة ولم تُبنَ بعد.
                    </span>
                </div>
            ) : (
                <div className="card" style={{ padding: '12px 18px', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 900, fontSize: 14 }}>نوافذ الويدجتات</span>
                    <span className="text-2" style={{ fontSize: 13, fontWeight: 700 }}>
                        {ar(snap.instances.length)} نسخة محفوظة · {ar(openIds.size)} مفتوحة الآن
                    </span>
                    <span style={{ flex: 1 }} />
                    <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontWeight: 800, fontSize: 13 }}>
                        استعادة المفتوحة عند تشغيل التطبيق
                        <span className={`toggle ${snap.restoreOnLaunch ? 'on' : ''}`} role="switch"
                            aria-checked={snap.restoreOnLaunch} tabIndex={0}
                            onClick={() => bridge.widgets.setRestoreOnLaunch(!snap.restoreOnLaunch).then(reload).catch(() => {})}
                            onKeyDown={(e) => { if (e.key === 'Enter') bridge.widgets.setRestoreOnLaunch(!snap.restoreOnLaunch).then(reload).catch(() => {}); }} />
                    </label>
                    <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => bridge.widgets.restore().then(() => { reload(); toast('استُعيدت الويدجتات المفتوحة'); }).catch(() => {})}>
                        <RefreshCw size={15} /> استعادة الآن
                    </button>
                </div>
            )}

            <div className="wg-studio-grid">
                <div>
                    {WIDGET_GROUPS.map((group) => (
                        <section key={group} className="wg-catalog-group">
                            <h3>{group}</h3>
                            <div className="wg-catalog">
                                {WIDGET_CATALOG.filter((w) => w.group === group).map((w, wi) => {
                                    const thumbPreset = WIDGET_PRESETS[(WIDGET_CATALOG.indexOf(w) + wi) % WIDGET_PRESETS.length];
                                    const thumbBg = backgroundById(thumbPreset.id) || WIDGET_BACKGROUNDS[0];
                                    return (
                                    <button key={w.id} type="button"
                                        className={`wg-catalog-item${w.id === selectedId ? ' on' : ''}`}
                                        onClick={() => setSelectedId(w.id)} aria-pressed={w.id === selectedId}>
                                        <span className="wg-catalog-scene" aria-hidden="true">
                                            <WidgetScene background={thumbBg} preset={thumbPreset} align="xMidYMax" />
                                            <span className="wg-catalog-scene-label">{w.label}</span>
                                        </span>
                                        <span>{w.desc}</span>
                                        <span className="wg-meta">
                                            <span className="wg-tag">{SIZE_CLASSES[w.size].label}</span>
                                            {w.status === 'empty'
                                                ? <span className="wg-tag warn">حالة فارغة صريحة</span>
                                                : <span className="wg-tag gold">بيانات حقيقية</span>}
                                        </span>
                                    </button>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>

                <aside style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 12 }}>
                    <div className="wg-preview-box">
                        <div className={`wg-preview-frame${size === 'wide' ? ' wide' : ''}`}
                            style={{ height: size === 'small' ? 168 : size === 'wide' ? 300 : 320 }}>
                            <WidgetView instance={previewInstance} preview
                                data={selectedId === 'next' && previewPrayer && data.prayer
                                    ? { ...data, prayer: { ...data.prayer, nextPrayer: previewPrayer } }
                                    : data}
                                onTap={(r) => navigate(r)} />
                        </div>
                    </div>

                    <div className="card" style={{ padding: '15px 18px', display: 'flex', flexDirection: 'column', gap: 13 }}>
                        {selectedId === 'next' ? (
                            <div>
                                <div style={{ fontWeight: 900, fontSize: 13.5, marginBottom: 8 }}>نوع ويدجت الصلاة التالية — {nextDesignById(nextDesign).label}</div>
                                <div className="wg-design-row">
                                    {NEXT_PRAYER_DESIGNS.map((dsg) => (
                                        <button key={dsg.id} type="button"
                                            className={`wg-design-card${nextDesign === dsg.id ? ' on' : ''}`}
                                            aria-pressed={nextDesign === dsg.id}
                                            onClick={() => { setNextDesign(dsg.id); setSize(dsg.size); }}>
                                            <b>{dsg.label}</b>
                                            <span>{dsg.desc}</span>
                                            <span className="wg-tag gold">الحجم المقترح: {SIZE_CLASSES[dsg.size].label}</span>
                                        </button>
                                    ))}
                                </div>
                                <div style={{ fontWeight: 900, fontSize: 13.5, margin: '12px 0 8px' }}>معاينة مشهد الصلاة</div>
                                <div className="wg-swatch-row">
                                    {[['', 'تلقائي'], ['fajr', 'الفجر'], ['sunrise', 'الشروق'], ['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']].map(([k, label]) => (
                                        <button key={k || 'auto'} type="button" className={`wg-swatch${previewPrayer === k ? ' on' : ''}`}
                                            aria-pressed={previewPrayer === k} onClick={() => setPreviewPrayer(k)}>{label}</button>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                        <div>
                            <div style={{ fontWeight: 900, fontSize: 13.5, marginBottom: 8 }}>التصميم — {presetById(preset).label}</div>
                            <div className="wg-swatch-row">
                                {WIDGET_PRESETS.map((p) => (
                                    <button key={p.id} type="button" className={`wg-swatch${preset === p.id ? ' on' : ''}`}
                                        onClick={() => { setPreset(p.id); if (WIDGET_BACKGROUNDS.some((b) => b.id === p.id)) setBackground(p.id); }}
                                        aria-pressed={preset === p.id}>
                                        <i style={{ background: `linear-gradient(135deg, ${p.base2}, ${p.base})`, boxShadow: `inset 0 0 0 2px ${p.accent}` }} />
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <div style={{ fontWeight: 900, fontSize: 13.5, marginBottom: 8 }}>الخلفية والمشهد</div>
                            <div className="wg-swatch-row">
                                {WIDGET_BACKGROUNDS.map((b) => (
                                    <button key={b.id} type="button" className={`wg-bg-thumb${background === b.id ? ' on' : ''}`}
                                        onClick={() => setBackground(b.id)} aria-pressed={background === b.id}
                                        title={b.label}>
                                        <span className="wg-bg-thumb-scene" aria-hidden="true">
                                            <WidgetScene background={b} preset={presetById(preset)} align="xMidYMax" />
                                        </span>
                                        <span>{b.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                            <div>
                                <div style={{ fontWeight: 900, fontSize: 13.5, marginBottom: 7 }}>الحجم</div>
                                <div className="wg-swatch-row">
                                    {Object.values(SIZE_CLASSES).map((s) => (
                                        <button key={s.id} type="button" className={`wg-swatch${size === s.id ? ' on' : ''}`}
                                            onClick={() => setSize(s.id)} aria-pressed={size === s.id}>{s.label}</button>
                                    ))}
                                </div>
                            </div>
                            <label style={{ fontWeight: 900, fontSize: 13.5 }}>
                                قوة الخلفية
                                <input type="range" min="0" max="1" step="0.05" value={bgStrength}
                                    onChange={(e) => setBgStrength(Number(e.target.value))}
                                    style={{ display: 'block', marginTop: 8, accentColor: 'var(--gold)' }} />
                            </label>
                        </div>

                        {selectedId === 'daily-intention' ? (
                            <div>
                                <div style={{ fontWeight: 900, fontSize: 13.5, marginBottom: 7 }}>نية اليوم (تُحفظ في الإعدادات)</div>
                                <div style={{ display: 'flex', gap: 8 }}>
                                    <input className="input" value={intention} maxLength={140}
                                        placeholder="مثال: أقرأ وردي قبل الفجر"
                                        onChange={(e) => setIntention(e.target.value)} style={{ flex: 1 }} />
                                    <button type="button" className="btn btn-primary"
                                        onClick={() => data.setSetting('daily_intention', { date: todayKey(), text: intention.trim() }).then(() => toast('حُفظت نية اليوم'))}>
                                        حفظ
                                    </button>
                                </div>
                            </div>
                        ) : null}

                        {!mobile ? (
                            <button type="button" className="btn btn-gold btn-lg" onClick={place}>
                                <MonitorUp size={18} /> ضع «{def.label}» على سطح المكتب
                            </button>
                        ) : (
                            <div className="text-2" style={{ fontWeight: 800, fontSize: 13, lineHeight: 1.8 }}>
                                الوضع على الشاشة الرئيسية غير متاح بعد في هذه المرحلة — المعاينة أعلاه هي التصميم نفسه الذي سيظهر.
                            </div>
                        )}
                        <div className="text-2" style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.8 }}>
                            كل نسخة مستقلة: تصميمها وموضعها وشفافيتها وقفلها تُحفظ لها وحدها،
                            وإغلاق النافذة لا يحذفها — الحذف من قائمة النسخ بالأسفل.
                        </div>
                    </div>

                    {!mobile && snap.instances.length ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{ fontWeight: 900, fontSize: 14 }}>نسخك المحفوظة</div>
                            {snap.instances.map((inst) => {
                                const w = widgetById(inst.widgetId);
                                const isOpen = openIds.has(inst.id);
                                return (
                                    <div key={inst.id} className="wg-instance-row">
                                        <div className="grow">
                                            <b>{w ? w.label : inst.widgetId}</b>
                                            <span>{inst.widgetId === 'next' ? `${nextDesignById(inst.options?.nextDesign).label} · ` : ''}{presetById(inst.preset).label} · {SIZE_CLASSES[inst.size]?.label} · {isOpen ? 'مفتوحة' : 'مغلقة (إعداداتها محفوظة)'}</span>
                                        </div>
                                        <button type="button" className="btn btn-ghost btn-sm"
                                            onClick={() => (isOpen
                                                ? bridge.widgets.close(inst.id)
                                                : bridge.widgets.open(inst.id)).then(reload).catch(() => {})}>
                                            {isOpen ? <EyeOff size={15} /> : <Eye size={15} />}
                                            {isOpen ? 'إغلاق' : 'فتح'}
                                        </button>
                                        <button type="button" className="btn btn-ghost btn-sm" aria-label="حذف النسخة وإعداداتها"
                                            onClick={() => bridge.widgets.remove(inst.id).then(() => { reload(); toast('حُذفت النسخة وإعداداتها'); }).catch(() => {})}>
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}
                </aside>
            </div>
        </div>
    );
}
