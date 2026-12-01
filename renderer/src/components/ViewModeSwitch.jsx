/* ViewModeSwitch — Rukn 1.1.18.
 * A small segmented control (شبكة / قائمة / مدمج) that lives inside a
 * section and persists the choice per section in settings.view_modes.
 * Desktop only. */
import React from 'react';
import { LayoutGrid, List, Rows3 } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import { viewModeOptions, getViewMode } from '../lib/view-modes';

const ICONS = { grid: LayoutGrid, list: List, compact: Rows3 };

export default function ViewModeSwitch({ section, label = 'طريقة العرض' }) {
    const { settings, setSetting } = useSettings();
    const mode = getViewMode(settings, section);
    const options = viewModeOptions(section);

    const change = (id) => {
        const next = { ...(settings?.view_modes || {}), [section]: id };
        setSetting('view_modes', next);
    };

    return (
        <span className="seg" role="group" aria-label={label} title={label}>
            {options.map((o) => {
                const Icon = ICONS[o.id] || LayoutGrid;
                return (
                    <button
                        key={o.id}
                        className={mode === o.id ? 'on' : ''}
                        onClick={() => change(o.id)}
                        title={o.desc}
                    >
                        <Icon size={13} /> {o.name}
                    </button>
                );
            })}
        </span>
    );
}
