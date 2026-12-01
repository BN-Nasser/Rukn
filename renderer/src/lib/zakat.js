/* Zakat calculator (حاسبة الزكاة) — Rukn 1.1.17.
 * Zakat on money and gold by nisab. Pure functions, no imports,
 * testable in node.
 *
 * Rules (standard, majority view):
 *   - Nisab = 85 g of gold OR 595 g of silver. The user picks the basis
 *     ('gold' default); both thresholds are always shown.
 *   - Zakat = 2.5% of the net zakatable wealth (cash + gold + silver
 *     minus debts) when it reaches the nisab.
 *   - Gold prices come from the user (today's market price per gram) —
 *     the app has no live price feed, so the field is explicit and the
 *     result is labelled with the price it was computed from.
 * Amounts are in the user's currency; the function does not assume EGP.
 */

export const GOLD_NISAB_GRAMS = 85;
export const SILVER_NISAB_GRAMS = 595;
export const ZAKAT_RATE = 0.025;

function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Compute zakat.
 * Input: { cash, goldGrams, goldPrice, silverGrams, silverPrice, debts, basis }
 *   cash/goldPrice/silverPrice/debts: money amounts (same currency).
 *   goldGrams/silverGrams: weights in grams.
 *   basis: 'gold' | 'silver' — which nisab to compare against.
 * Returns { wealth, goldValue, silverValue, goldNisabValue, silverNisabValue,
 *   nisabValue, nisabBasis, reached, zakat, goldGramsReached, priceMissing }.
 */
export function calcZakat(input = {}) {
    const cash = num(input.cash);
    const goldGrams = num(input.goldGrams);
    const goldPrice = num(input.goldPrice);
    const silverGrams = num(input.silverGrams);
    const silverPrice = num(input.silverPrice);
    const debts = num(input.debts);
    const basis = input.basis === 'silver' ? 'silver' : 'gold';

    const goldValue = round2(goldGrams * goldPrice);
    const silverValue = round2(silverGrams * silverPrice);
    const wealth = round2(Math.max(0, cash + goldValue + silverValue - debts));

    const goldNisabValue = goldPrice > 0 ? round2(GOLD_NISAB_GRAMS * goldPrice) : null;
    const silverNisabValue = silverPrice > 0 ? round2(SILVER_NISAB_GRAMS * silverPrice) : null;
    const nisabValue = basis === 'silver' ? silverNisabValue : goldNisabValue;
    const priceMissing = nisabValue == null;

    const reached = !priceMissing && wealth >= nisabValue;
    const zakat = reached ? round2(wealth * ZAKAT_RATE) : 0;

    return {
        wealth,
        goldValue,
        silverValue,
        goldNisabValue,
        silverNisabValue,
        nisabValue,
        nisabBasis: basis,
        reached,
        zakat,
        goldGramsReached: goldGrams >= GOLD_NISAB_GRAMS,
        silverGramsReached: silverGrams >= SILVER_NISAB_GRAMS,
        priceMissing,
    };
}

/** Zakat due on gold alone (holder of gold only): 2.5% of its value when >= 85 g. */
export function zakatOnGoldOnly(goldGrams, goldPrice) {
    const grams = num(goldGrams);
    const price = num(goldPrice);
    if (grams < GOLD_NISAB_GRAMS || price <= 0) {
        return { reached: false, value: round2(grams * price), zakat: 0 };
    }
    const value = round2(grams * price);
    return { reached: true, value, zakat: round2(value * ZAKAT_RATE) };
}
