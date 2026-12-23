/* أدعية قرآنية — 40 well-known Qur'anic supplications, by reference only.
 *
 * IMPORTANT: no religious text lives in this file. Each entry is just a
 * [surah, ayah] reference plus a theme label we assign for grouping.
 * The ayah text itself is resolved at runtime from the bundled dataset
 * (tafseerMouaser.json `aya_text`) and the surah name from quran.json
 * metadata — see resolveDuas(). Verified in test/adhkar-stage3.test.mjs. */

export const QURANIC_DUAS = [
    { surah: 2, ayah: 201, theme: 'خير الدنيا والآخرة' },
    { surah: 2, ayah: 250, theme: 'الثبات والصبر' },
    { surah: 2, ayah: 286, theme: 'طلب المغفرة' },
    { surah: 3, ayah: 8, theme: 'الثبات والصبر' },
    { surah: 3, ayah: 16, theme: 'طلب المغفرة' },
    { surah: 3, ayah: 38, theme: 'الذرية والأهل' },
    { surah: 3, ayah: 147, theme: 'الثبات والصبر' },
    { surah: 3, ayah: 193, theme: 'طلب المغفرة' },
    { surah: 7, ayah: 23, theme: 'طلب المغفرة' },
    { surah: 7, ayah: 89, theme: 'النصر والفرج' },
    { surah: 7, ayah: 126, theme: 'الثبات والصبر' },
    { surah: 10, ayah: 85, theme: 'الحفظ والنجاة' },
    { surah: 11, ayah: 47, theme: 'طلب المغفرة' },
    { surah: 14, ayah: 40, theme: 'الذرية والأهل' },
    { surah: 14, ayah: 41, theme: 'طلب المغفرة' },
    { surah: 17, ayah: 24, theme: 'الذرية والأهل' },
    { surah: 17, ayah: 80, theme: 'الحفظ والنجاة' },
    { surah: 18, ayah: 10, theme: 'الهداية والرحمة' },
    { surah: 20, ayah: 25, theme: 'الهداية والعلم' },
    { surah: 20, ayah: 114, theme: 'الهداية والعلم' },
    { surah: 21, ayah: 83, theme: 'الشفاء والفرج' },
    { surah: 21, ayah: 87, theme: 'النصر والفرج' },
    { surah: 21, ayah: 89, theme: 'الذرية والأهل' },
    { surah: 23, ayah: 97, theme: 'الحفظ والنجاة' },
    { surah: 23, ayah: 109, theme: 'طلب المغفرة' },
    { surah: 23, ayah: 118, theme: 'طلب المغفرة' },
    { surah: 25, ayah: 65, theme: 'الحفظ والنجاة' },
    { surah: 25, ayah: 74, theme: 'الذرية والأهل' },
    { surah: 26, ayah: 83, theme: 'الهداية والعلم' },
    { surah: 28, ayah: 16, theme: 'طلب المغفرة' },
    { surah: 28, ayah: 24, theme: 'الرزق والفرج' },
    { surah: 37, ayah: 100, theme: 'الذرية والأهل' },
    { surah: 40, ayah: 7, theme: 'طلب المغفرة' },
    { surah: 46, ayah: 15, theme: 'الذرية والأهل' },
    { surah: 59, ayah: 10, theme: 'طلب المغفرة' },
    { surah: 60, ayah: 4, theme: 'التوكل والإنابة' },
    { surah: 60, ayah: 5, theme: 'الحفظ والنجاة' },
    { surah: 66, ayah: 8, theme: 'الهداية والعلم' },
    { surah: 66, ayah: 11, theme: 'خير الدنيا والآخرة' },
    { surah: 71, ayah: 28, theme: 'طلب المغفرة' },
];

/**
 * Resolve the 40 references against the bundled datasets.
 * @param {Array} tafseerRows rows of tafseerMouaser.json
 *        ({sura_no, aya_no, aya_text, ...} — numbers may be strings)
 * @param {Array} quranMeta rows of quran.json
 *        ({Number, Name, Number_Verses, ...})
 * @returns {Array<{surah, ayah, theme, text, surahName, reference}>}
 *          text is the dataset's aya_text verbatim ('' if a row is missing,
 *          so the page can hide it instead of showing a blank card).
 */
export function resolveDuas(tafseerRows, quranMeta) {
    const byRef = new Map();
    for (const row of tafseerRows || []) {
        byRef.set(`${Number(row.sura_no)}:${Number(row.aya_no)}`, row);
    }
    const nameBySurah = new Map();
    for (const meta of quranMeta || []) {
        nameBySurah.set(Number(meta.Number ?? meta.number), meta.Name ?? meta.name ?? '');
    }
    return QURANIC_DUAS.map(({ surah, ayah, theme }) => {
        const row = byRef.get(`${surah}:${ayah}`);
        const surahName = nameBySurah.get(surah) || '';
        return {
            surah,
            ayah,
            theme,
            text: row?.aya_text || '',
            surahName,
            reference: surahName ? `سورة ${surahName} — الآية ${ayah}` : `${surah}:${ayah}`,
        };
    });
}

/** Group resolved duas by theme, preserving first-appearance theme order. */
export function groupDuas(resolved) {
    const groups = [];
    const byTheme = new Map();
    for (const dua of resolved || []) {
        if (!byTheme.has(dua.theme)) {
            const group = { theme: dua.theme, duas: [] };
            byTheme.set(dua.theme, group);
            groups.push(group);
        }
        byTheme.get(dua.theme).duas.push(dua);
    }
    return groups;
}
