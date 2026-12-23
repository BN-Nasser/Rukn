/* Stage 4 — standalone page inside each floating widget window
 * (#/widget-view?instance=<id>). Hover controls (close / minimize /
 * settings), drag-to-move header strip, per-window settings panel.
 * Tap on the card body focuses the main window on the tap target. */

import React, { useCallback, useEffect, useState } from 'react';
import { X, Minus, Settings2 } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useRoute } from '../lib/router';
import { useWidgetData } from '../lib/widget-data';
import WidgetView from '../components/WidgetView';
import {
    widgetById, WIDGET_PRESETS, WIDGET_BACKGROUNDS, SIZE_CLASSES,
    NEXT_PRAYER_DESIGNS, nextDesignById,
} from '../lib/widgets';

export default function WidgetViewPage() {
    const route = useRoute();
    const instanceId = route.query.instance || '';
    const [instance, setInstance] = useState(null);
    const [panel, setPanel] = useState(false);
    const def = instance ? widgetById(instance.widgetId) : null;
    const data = useWidgetData({ needDataset: ['ayah', 'dua-day'].includes(instance?.widgetId) });

    useEffect(() => {
        document.documentElement.classList.add('wg-window-root');
        bridge.widgets.get(instanceId).then(setInstance).catch(() => {});
        const off = bridge.widgets.onInstanceChanged((inst) => {
            if (inst && inst.id === instanceId) setInstance(inst);
        });
        const offAll = bridge.widgets.onChanged((snap) => {
            const mine = snap?.instances?.find((i) => i.id === instanceId);
            if (mine) setInstance(mine);
        });
        return () => {
            document.documentElement.classList.remove('wg-window-root');
            off(); offAll();
        };
    }, [instanceId]);

    const patch = useCallback(async (p) => {
        setInstance((cur) => (cur ? { ...cur, ...p, options: { ...cur.options, ...(p.options || {}) } } : cur));
        const saved = await bridge.widgets.update(instanceId, p).catch(() => null);
        if (saved) setInstance(saved);
    }, [instanceId]);

    if (!instance || !def) {
        return (
            <div className="wg-window">
                <div className="wg-card" style={{ '--wg-base': '#07141f', '--wg-base2': '#0d2436', '--wg-ink': '#f3ead2', '--wg-ink2': '#b9c4cf', '--wg-accent': '#e7c46a', '--wg-accent2': '#f5dd9a', '--wg-glass': 'rgba(13,36,54,.72)' }}>
                    <div className="wg-body"><div className="wg-empty"><b>جارٍ تحميل الويدجت…</b></div></div>
                </div>
            </div>
        );
    }

    return (
        <div className={`wg-window${instance.locked ? ' locked' : ''}`}>
            <WidgetView
                instance={instance}
                data={data}
                onTap={(routeTo) => { data.refresh(); bridge.widgets.tap(routeTo).catch(() => {}); }}
                onOptions={(options) => patch({ options })}
            />
            <div className="wg-drag" title="اسحب لتحريك الويدجت" />
            <div className="wg-controls">
                <button type="button" aria-label="إعدادات الويدجت" title="إعدادات هذه النسخة"
                    onClick={() => setPanel((v) => !v)}><Settings2 size={14} /></button>
                <button type="button" aria-label="تصغير" title="تصغير"
                    onClick={() => bridge.widgets.minimize(instanceId).catch(() => {})}><Minus size={14} /></button>
                <button type="button" aria-label="إغلاق" title="إغلاق (تبقى الإعدادات محفوظة)"
                    onClick={() => bridge.widgets.close(instanceId).catch(() => {})}><X size={14} /></button>
            </div>
            {panel ? (
                <div className="wg-panel" onClick={(e) => e.stopPropagation()}>
                    <h4>إعدادات «{def.label}» — هذه النسخة فقط</h4>
                    {def.id === 'next' ? (
                        <label className="wg-field">تصميم الصلاة التالية
                            <select value={nextDesignById(instance.options?.nextDesign).id}
                                onChange={(e) => patch({ options: { nextDesign: e.target.value }, size: nextDesignById(e.target.value).size })}>
                                {NEXT_PRAYER_DESIGNS.map((dsg) => <option key={dsg.id} value={dsg.id}>{dsg.label}</option>)}
                            </select>
                        </label>
                    ) : null}
                    <label className="wg-field">التصميم
                        <select value={instance.preset} onChange={(e) => patch({ preset: e.target.value })}>
                            {WIDGET_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </select>
                    </label>
                    <label className="wg-field">الخلفية
                        <select value={instance.background} onChange={(e) => patch({ background: e.target.value })}>
                            {WIDGET_BACKGROUNDS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                        </select>
                    </label>
                    <label className="wg-field">الحجم
                        <select value={instance.size} onChange={(e) => patch({ size: e.target.value })}>
                            {Object.values(SIZE_CLASSES).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                    </label>
                    <label className="wg-field">قوة الخلفية
                        <input type="range" min="0" max="1" step="0.05" value={instance.bgStrength}
                            onChange={(e) => patch({ bgStrength: Number(e.target.value) })} />
                    </label>
                    <label className="wg-field">الشفافية
                        <input type="range" min="0.35" max="1" step="0.05" value={instance.opacity}
                            onChange={(e) => patch({ opacity: Number(e.target.value) })} />
                    </label>
                    <div className="wg-field">دائمًا في المقدمة
                        <button type="button" role="switch" aria-checked={instance.alwaysOnTop}
                            className={`wg-switch${instance.alwaysOnTop ? ' on' : ''}`}
                            onClick={() => patch({ alwaysOnTop: !instance.alwaysOnTop })} />
                    </div>
                    <div className="wg-field">قفل الموضع
                        <button type="button" role="switch" aria-checked={instance.locked}
                            className={`wg-switch${instance.locked ? ' on' : ''}`}
                            onClick={() => patch({ locked: !instance.locked })} />
                    </div>
                    <div className="wg-field" style={{ justifyContent: 'flex-start', color: '#b9c4cf', fontSize: 11.5 }}>
                        اسحب من الأعلى للتحريك · الإغلاق لا يحذف الإعدادات
                    </div>
                </div>
            ) : null}
        </div>
    );
}
