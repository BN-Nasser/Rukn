/* Qada tracking (متابعة القضاء) — Rukn 1.1.17.
 * Counter for missed prayers and missed fasts + recording making them up.
 * Follows the NO-DELETE rule: making up only reduces a counter, nothing
 * is ever deleted from the app. */

import React, { useState } from 'react';
import { Plus, Minus, Moon, Sun } from 'lucide-react';
import {
    loadQada, saveQada, addMissedPrayer, makeUpPrayer, addMissedDay, makeUpDay,
    addMissedFast, makeUpFast, qadaSummary, QADA_PRAYERS, QADA_PRAYER_LABELS,
} from '../lib/qada';
import { useToasts } from '../lib/hooks';

export default function QadaPage() {
    const [state, setState] = useState(() => loadQada());
    const { toast } = useToasts();

    const persist = (next) => {
        setState(next);
        saveQada(next);
    };

    const act = (fn, ...args) => {
        const r = fn(state, ...args);
        if (r.applied > 0) persist(r.state);
        else toast('لا يوجد ما يُقضى هنا', 'info');
    };

    const sum = qadaSummary(state);

    return (
        <div className="qd-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">متابعة القضاء</h1>
                <p className="page-sub">عدّاد الصلوات والصيام الفائتة — سجّل ما فاتك، وسجّل قضاءه أولاً بأول</p>
            </div>

            <div className="stat-grid qd-stats">
                <div className="stat">
                    <div className="pt-stat-num">{sum.totalPrayers}</div>
                    <div className="pt-stat-label">صلاة فائتة</div>
                </div>
                <div className="stat">
                    <div className="pt-stat-num">{sum.prayerDays}</div>
                    <div className="pt-stat-label">يوم صلاة فائت</div>
                </div>
                <div className="stat">
                    <div className="pt-stat-num">{sum.fasts}</div>
                    <div className="pt-stat-label">يوم صيام فائت</div>
                </div>
            </div>

            <div className="card qd-card">
                <div className="ph-list-title">الصلوات الفائتة</div>
                {QADA_PRAYERS.map((p) => (
                    <div key={p} className="qd-row">
                        <span className="qd-name">{QADA_PRAYER_LABELS[p]}</span>
                        <span className="qd-count">{state.prayers[p]}</span>
                        <span className="qd-btns">
                            <button className="btn btn-ghost btn-sm" title="قضيت واحدة" onClick={() => act(makeUpPrayer, p, 1)}>
                                <Minus size={14} /> قضيتها
                            </button>
                            <button className="btn btn-ghost btn-sm" title="فاتتني واحدة" onClick={() => act(addMissedPrayer, p, 1)}>
                                <Plus size={14} /> فاتتني
                            </button>
                        </span>
                    </div>
                ))}
                <div className="qd-day-btns">
                    <button className="btn btn-gold btn-sm" onClick={() => act(makeUpDay, 1)}>قضيت يوماً كاملاً</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => act(addMissedDay, 1)}>فاتني يوم كامل</button>
                </div>
            </div>

            <div className="card qd-card">
                <div className="ph-list-title"><Moon size={15} /> الصيام الفائت</div>
                <div className="qd-row">
                    <span className="qd-name">أيام صيام فائتة</span>
                    <span className="qd-count">{state.fasts}</span>
                    <span className="qd-btns">
                        <button className="btn btn-ghost btn-sm" onClick={() => act(makeUpFast, 1)}>
                            <Minus size={14} /> قضيت يوماً
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => act(addMissedFast, 1)}>
                            <Plus size={14} /> فاتني يوم
                        </button>
                    </span>
                </div>
                <p className="ph-hint"><Sun size={13} /> أيام الصيام الفائتة من رمضان تُسجَّل هنا أيضاً من صفحة «رمضان» بزر واحد.</p>
            </div>

            <div className="card qd-card">
                <div className="ph-list-title">آخر النشاطات</div>
                {!state.log.length ? (
                    <p className="ph-hint">لا نشاط بعد — ابدأ بتسجيل أول صلاة أو صيام فائت.</p>
                ) : state.log.slice(0, 20).map((e) => (
                    <div key={e.id} className="qd-log">
                        <span>{e.change > 0 ? '+' : '−'}</span>
                        <span>
                            {e.kind === 'prayer'
                                ? `${e.change > 0 ? 'فاتت' : 'قضيت'} صلاة ${QADA_PRAYER_LABELS[e.prayer] || ''}`
                                : `${e.change > 0 ? 'فات' : 'قضيت'} يوم صيام`}
                        </span>
                        <span className="qd-log-date">{e.date || ''}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
