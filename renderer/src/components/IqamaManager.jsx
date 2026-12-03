/* Mosque iqama manager — Rukn 1.1.22.
 * Manual per-mosque iqama offsets (minutes after the adhan), saved on
 * the device and shown on the prayer page. Fully offline by design:
 * the user types their mosque's iqama once. */

import React, { useState } from 'react';
import { Plus, Trash2, Check, Clock } from 'lucide-react';
import { useToasts } from '../lib/hooks';
import {
    IQAMA_PRAYERS, DEFAULT_OFFSETS, loadIqama, saveIqama,
    addMosque, removeMosque, selectMosque,
} from '../lib/iqama';

const PRAYER_AR = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };

export default function IqamaManager() {
    const { toast } = useToasts();
    const [state, setState] = useState(() => loadIqama());
    const [adding, setAdding] = useState(false);
    const [name, setName] = useState('');
    const [offsets, setOffsets] = useState({ ...DEFAULT_OFFSETS });

    const persist = (next) => {
        setState(next);
        saveIqama(next);
    };

    const add = () => {
        const r = addMosque(state, { name, offsets });
        if (!r.id) {
            toast('اكتب اسم المسجد أولاً');
            return;
        }
        persist(r.state);
        setAdding(false);
        setName('');
        setOffsets({ ...DEFAULT_OFFSETS });
        toast('اتحفظ المسجد — مواقيت الإقامة هتظهر في صفحة الصلاة');
    };

    return (
        <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}><Clock size={15} /> مواقيت الإقامة في مسجدك</div>
                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>سجّل الإقامة بعد الأذان بدقائق لمسجدك — تظهر في صفحة أوقات الصلاة وتعمل بدون إنترنت</div>
                </div>
                {!adding ? (
                    <button className="btn btn-gold btn-sm" onClick={() => setAdding(true)}><Plus size={15} /> أضف مسجدًا</button>
                ) : null}
            </div>

            {state.mosques.length > 0 ? (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {state.mosques.map((m) => (
                        <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '6px 8px', borderRadius: 8, background: m.id === state.selectedId ? 'rgba(201,162,39,0.14)' : 'transparent' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => persist(selectMosque(state, m.id))} title="اختيار">
                                {m.id === state.selectedId ? <Check size={14} /> : null} {m.name}
                            </button>
                            <span className="text-muted" style={{ fontSize: 11 }}>
                                {IQAMA_PRAYERS.map((p) => `${PRAYER_AR[p]} ${m.offsets[p]}د`).join(' · ')}
                            </span>
                            <button className="btn btn-ghost btn-sm" aria-label="حذف" onClick={() => { persist(removeMosque(state, m.id)); toast('اتحذف المسجد'); }}><Trash2 size={14} /></button>
                        </div>
                    ))}
                </div>
            ) : !adding ? (
                <p className="ph-hint" style={{ marginTop: 8 }}>لا يوجد مسجد مسجل بعد.</p>
            ) : null}

            {adding ? (
                <div style={{ marginTop: 10 }}>
                    <input
                        className="input"
                        placeholder="اسم المسجد (مثال: مسجد النور)"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        style={{ width: '100%', marginBottom: 8 }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 }}>
                        {IQAMA_PRAYERS.map((p) => (
                            <label key={p} style={{ fontSize: 12, fontWeight: 700 }}>
                                {PRAYER_AR[p]} (دقائق)
                                <input
                                    type="number" min="0" max="180" className="input" style={{ width: '100%', textAlign: 'center' }}
                                    value={offsets[p]}
                                    onChange={(e) => setOffsets((cur) => ({ ...cur, [p]: e.target.value }))}
                                />
                            </label>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button className="btn btn-gold btn-sm" onClick={add}>حفظ</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setAdding(false); setName(''); setOffsets({ ...DEFAULT_OFFSETS }); }}>إلغاء</button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
