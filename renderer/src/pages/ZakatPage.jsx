/* Zakat calculator (حاسبة الزكاة) — Rukn 1.1.17.
 * Zakat on money and gold by nisab (85 g gold / 595 g silver).
 * The gold price is entered by the user (today's market price) — the
 * app has no live price feed, and the result is labelled with the
 * price it was computed from. Inputs persist on the device. */

import React, { useEffect, useState } from 'react';
import { Coins, Scale } from 'lucide-react';
import { calcZakat, GOLD_NISAB_GRAMS, SILVER_NISAB_GRAMS } from '../lib/zakat';

const INPUTS_KEY = 'rukn-zakat-inputs-v1';

function loadInputs() {
    try {
        const raw = localStorage.getItem(INPUTS_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        return p && typeof p === 'object' ? p : null;
    } catch (_) {
        return null;
    }
}

const DEFAULTS = { cash: '', goldGrams: '', goldPrice: '', silverGrams: '', silverPrice: '', debts: '', basis: 'gold' };

function fmt(n) {
    try {
        return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(Number(n) || 0);
    } catch (_) {
        return String(n);
    }
}

export default function ZakatPage() {
    const [inputs, setInputs] = useState(() => ({ ...DEFAULTS, ...(loadInputs() || {}) }));

    useEffect(() => {
        try { localStorage.setItem(INPUTS_KEY, JSON.stringify(inputs)); } catch (_) {}
    }, [inputs]);

    const set = (key, value) => setInputs((cur) => ({ ...cur, [key]: value }));

    const result = calcZakat({
        cash: inputs.cash,
        goldGrams: inputs.goldGrams,
        goldPrice: inputs.goldPrice,
        silverGrams: inputs.silverGrams,
        silverPrice: inputs.silverPrice,
        debts: inputs.debts,
        basis: inputs.basis,
    });

    const num = (key) => inputs[key];

    return (
        <div className="zk-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">حاسبة الزكاة</h1>
                <p className="page-sub">زكاة المال والذهب حسب النصاب — 85 غرام ذهب أو 595 غرام فضة، والزكاة 2.5٪ من المال إذا بلغ النصاب</p>
            </div>

            <div className="card zk-form">
                <div className="zk-grid">
                    <label>
                        <span>نقود (كاش + بنك)</span>
                        <input className="input" type="number" min="0" inputMode="decimal" dir="ltr" value={num('cash')} onChange={(e) => set('cash', e.target.value)} placeholder="0" />
                    </label>
                    <label>
                        <span>ذهب (غرام)</span>
                        <input className="input" type="number" min="0" inputMode="decimal" dir="ltr" value={num('goldGrams')} onChange={(e) => set('goldGrams', e.target.value)} placeholder="0" />
                    </label>
                    <label>
                        <span>سعر غرام الذهب اليوم</span>
                        <input className="input" type="number" min="0" inputMode="decimal" dir="ltr" value={num('goldPrice')} onChange={(e) => set('goldPrice', e.target.value)} placeholder="مثال: 6000" />
                    </label>
                    <label>
                        <span>فضة (غرام)</span>
                        <input className="input" type="number" min="0" inputMode="decimal" dir="ltr" value={num('silverGrams')} onChange={(e) => set('silverGrams', e.target.value)} placeholder="0" />
                    </label>
                    <label>
                        <span>سعر غرام الفضة اليوم</span>
                        <input className="input" type="number" min="0" inputMode="decimal" dir="ltr" value={num('silverPrice')} onChange={(e) => set('silverPrice', e.target.value)} placeholder="مثال: 80" />
                    </label>
                    <label>
                        <span>ديون عليك (تُخصم)</span>
                        <input className="input" type="number" min="0" inputMode="decimal" dir="ltr" value={num('debts')} onChange={(e) => set('debts', e.target.value)} placeholder="0" />
                    </label>
                </div>

                <div className="zk-basis">
                    <span><Scale size={15} /> النصاب يُحسب على أساس:</span>
                    <button className={`btn btn-sm ${inputs.basis === 'gold' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => set('basis', 'gold')}>الذهب (85 غ)</button>
                    <button className={`btn btn-sm ${inputs.basis === 'silver' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => set('basis', 'silver')}>الفضة (595 غ)</button>
                </div>
                <p className="ph-hint">سعر الذهب والفضة يُدخل يدوياً حسب سعر اليوم في السوق — راجع سعر اليوم قبل الحساب.</p>
            </div>

            <div className="card zk-result">
                <div className="zk-rows">
                    <div className="zk-row"><span>صافي المال الزكوي</span><b>{fmt(result.wealth)}</b></div>
                    <div className="zk-row"><span>قيمة الذهب</span><b>{fmt(result.goldValue)}</b></div>
                    <div className="zk-row"><span>قيمة الفضة</span><b>{fmt(result.silverValue)}</b></div>
                    <div className="zk-row">
                        <span>النصاب ({result.nisabBasis === 'gold' ? `85 غ ذهب` : `595 غ فضة`})</span>
                        <b>{result.nisabValue != null ? fmt(result.nisabValue) : '— أدخل السعر أولاً'}</b>
                    </div>
                    <div className="zk-row">
                        <span>نصاب الذهب</span><b>{result.goldNisabValue != null ? fmt(result.goldNisabValue) : '—'}</b>
                    </div>
                    <div className="zk-row">
                        <span>نصاب الفضة</span><b>{result.silverNisabValue != null ? fmt(result.silverNisabValue) : '—'}</b>
                    </div>
                </div>
                {result.priceMissing ? (
                    <p className="ph-hint">أدخل سعر غرام الذهب (أو الفضة إن اخترت أساس الفضة) ليُحسب النصاب.</p>
                ) : result.reached ? (
                    <div className="zk-due">
                        <Coins size={22} />
                        <div>
                            <div className="zk-due-label">الزكاة الواجبة (2.5٪)</div>
                            <div className="zk-due-num">{fmt(result.zakat)}</div>
                        </div>
                    </div>
                ) : (
                    <p className="zk-not-reached">مالك لم يبلغ النصاب بعد — لا زكاة عليك في هذا المال، وبارك الله لك فيه.</p>
                )}
                {result.goldGramsReached ? (
                    <p className="ph-hint">ذهبك وحده بلغ النصاب (85 غراماً فأكثر) — زكاته داخلة في الحساب أعلاه.</p>
                ) : null}
            </div>
        </div>
    );
}
