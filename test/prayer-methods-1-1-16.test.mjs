import { test } from 'node:test';
import assert from 'node:assert';
import { PRAYER_METHODS, PRAYER_METHOD_KEYS, methodLabel, isPrayerMethodKey } from '../renderer/src/lib/prayer-methods.js';

test('1.1.16 prayer methods: all 11 keys present, Arabic labels only', () => {
    assert.deepStrictEqual(PRAYER_METHOD_KEYS, [
        'UmmAlQura', 'MuslimWorldLeague', 'Egyptian', 'Karachi', 'Dubai',
        'Qatar', 'Kuwait', 'Singapore', 'Turkey', 'Tehran', 'France',
    ]);
    for (const m of PRAYER_METHODS) {
        assert.ok(m.label && !/[A-Za-z]/.test(m.label), `label for ${m.key} must be Arabic, got ${m.label}`);
    }
});

test('1.1.16 prayer methods: labels are the correct Arabic names', () => {
    assert.strictEqual(methodLabel('UmmAlQura'), 'أم القرى');
    assert.strictEqual(methodLabel('MuslimWorldLeague'), 'رابطة العالم الإسلامي');
    assert.strictEqual(methodLabel('Egyptian'), 'الهيئة المصرية');
    assert.strictEqual(methodLabel('Karachi'), 'جامعة كراتشي');
    assert.strictEqual(methodLabel('Dubai'), 'دبي');
    assert.strictEqual(methodLabel('France'), 'فرنسا');
});

test('1.1.16 prayer methods: unknown key falls back to the key itself', () => {
    assert.strictEqual(methodLabel('NoSuchMethod'), 'NoSuchMethod');
    assert.strictEqual(methodLabel(''), '');
    assert.ok(isPrayerMethodKey('Tehran'));
    assert.ok(!isPrayerMethodKey('NoSuchMethod'));
});
