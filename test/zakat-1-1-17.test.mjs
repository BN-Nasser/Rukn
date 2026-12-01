/* Rukn 1.1.17 — zakat calculator (pure lib).
 * Run: node --test test/zakat-1-1-17.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcZakat, zakatOnGoldOnly, GOLD_NISAB_GRAMS, SILVER_NISAB_GRAMS } from '../renderer/src/lib/zakat.js';

test('nisab constants', () => {
    assert.equal(GOLD_NISAB_GRAMS, 85);
    assert.equal(SILVER_NISAB_GRAMS, 595);
});

test('no zakat below the nisab', () => {
    // 100,000 cash, gold price 6,000/g → nisab 510,000 → not reached
    const r = calcZakat({ cash: 100000, goldPrice: 6000 });
    assert.equal(r.nisabValue, 510000);
    assert.equal(r.reached, false);
    assert.equal(r.zakat, 0);
    assert.equal(r.wealth, 100000);
});

test('zakat is 2.5% of net wealth at/above the nisab', () => {
    // wealth 600,000 → zakat 15,000
    const r = calcZakat({ cash: 600000, goldPrice: 6000 });
    assert.equal(r.reached, true);
    assert.equal(r.zakat, 15000);
    // debts reduce the wealth
    const r2 = calcZakat({ cash: 600000, debts: 100000, goldPrice: 6000 });
    assert.equal(r2.wealth, 500000);
    assert.equal(r2.reached, false);
    assert.equal(r2.zakat, 0);
});

test('gold and silver holdings count toward the wealth', () => {
    // 50 g gold at 6,000 = 300,000 + 300,000 cash = 600,000 → zakat 15,000
    const r = calcZakat({ cash: 300000, goldGrams: 50, goldPrice: 6000 });
    assert.equal(r.goldValue, 300000);
    assert.equal(r.wealth, 600000);
    assert.equal(r.zakat, 15000);
    assert.equal(r.goldGramsReached, false);
    // silver basis: 595 g silver at 80/g = 47,600 nisab
    const r2 = calcZakat({ cash: 50000, silverPrice: 80, basis: 'silver' });
    assert.equal(r2.nisabBasis, 'silver');
    assert.equal(r2.nisabValue, 47600);
    assert.equal(r2.reached, true);
    assert.equal(r2.zakat, 1250);
});

test('missing price → no nisab, no zakat, priceMissing flag', () => {
    const r = calcZakat({ cash: 1000000 });
    assert.equal(r.priceMissing, true);
    assert.equal(r.nisabValue, null);
    assert.equal(r.reached, false);
    assert.equal(r.zakat, 0);
});

test('zakatOnGoldOnly needs 85 g', () => {
    assert.deepEqual(zakatOnGoldOnly(100, 6000), { reached: true, value: 600000, zakat: 15000 });
    assert.deepEqual(zakatOnGoldOnly(84, 6000), { reached: false, value: 504000, zakat: 0 });
    assert.deepEqual(zakatOnGoldOnly(100, 0), { reached: false, value: 0, zakat: 0 });
});
