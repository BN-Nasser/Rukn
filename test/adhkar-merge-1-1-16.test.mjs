import { test } from 'node:test';
import assert from 'node:assert';
import { normalizeArabic, isDuplicateDhikr, dedupeHisnChapters } from '../renderer/src/lib/adhkar-merge.js';

test('1.1.16 adhkar merge: normalisation unifies diacritics and alef forms', () => {
    assert.strictEqual(normalizeArabic('أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ'), normalizeArabic('اصبحنا واصبح الملك لله'));
    assert.strictEqual(normalizeArabic('الصَّلاةُ'), normalizeArabic('الصلاه'));
    assert.strictEqual(normalizeArabic('مُوسَىٰ'), normalizeArabic('موسي'));
});

test('1.1.16 adhkar merge: exact duplicate detected, different text is not', () => {
    const adhkar = [{ adhkar: 'أصبحنا وأصبح الملك لله' }];
    assert.ok(isDuplicateDhikr('أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ', adhkar.map((z) => z.adhkar)));
    assert.ok(!isDuplicateDhikr('أمسينا وأمسى الملك لله', adhkar.map((z) => z.adhkar)));
});

test('1.1.16 adhkar merge: long contained text counts as duplicate, short phrase does not', () => {
    const long = 'اللهم إني أسألك علما نافعا ورزقا طيبا وعملا متقبلا في هذا الصباح المبارك';
    assert.ok(isDuplicateDhikr(long, ['قبل ذلك ' + long + ' وبعد ذلك']));
    assert.ok(!isDuplicateDhikr('سبحان الله', ['سبحان الله وبحمده سبحان الله العظيم']));
});

test('1.1.16 adhkar merge: chapters fully duplicated are dropped, partial ones kept trimmed', () => {
    const hisn = [
        { id: 1, category: 'أذكار الصباح', audio: '', array: [{ id: 11, text: 'أصبحنا وأصبح الملك لله' }] },
        {
            id: 2, category: 'أذكار مختلطة', audio: '',
            array: [
                { id: 21, text: 'أصبحنا وأصبح الملك لله' },
                { id: 22, text: 'اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور' },
            ],
        },
    ];
    const adhkar = [{ adhkar: 'أصبحنا وأصبح الملك لله' }];
    const r = dedupeHisnChapters(hisn, adhkar);
    assert.strictEqual(r.totalItems, 3);
    assert.strictEqual(r.removedItems, 2);
    assert.strictEqual(r.removedChapters, 1);
    assert.strictEqual(r.keptItems, 1);
    assert.strictEqual(r.chapters.length, 1);
    assert.strictEqual(r.chapters[0].id, 2);
    assert.strictEqual(r.chapters[0].array.length, 1);
    assert.strictEqual(r.chapters[0].array[0].id, 22);
});

test('1.1.16 adhkar merge: nothing duplicated keeps everything', () => {
    const hisn = [{ id: 1, category: 'باب', audio: '', array: [{ id: 1, text: 'ذكر فريد لا يتكرر أبدا في أي مكان آخر' }] }];
    const r = dedupeHisnChapters(hisn, []);
    assert.strictEqual(r.removedItems, 0);
    assert.strictEqual(r.chapters.length, 1);
});
