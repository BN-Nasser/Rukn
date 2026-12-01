/* Tafsir display modes — Rukn 1.1.18.
 *
 * Research first (MOHAMED, 2026-12-01): other Quran apps do NOT show
 * tafsir in one way only —
 *  - quran.com: per-ayah page, translation + tafsir under each ayah,
 *    and in the app a side card "opened right at your ayah" (Ibn Kathir).
 *  - Ayat (KSU Electronic Mosshaf): printed mushaf pages; tap an ayah
 *    and its tafsir opens in a separate view (6 Arabic tafsirs).
 *  - QuraniX: two explicit reading modes — "Tafsir mode" (the
 *    interpretation under each verse) and "Paper mode" (printed-mushaf
 *    layout).
 *  - Ayaty: tafsir without leaving the page; tap a word for its meaning.
 *  - altafsir.com: the tafsir as continuous running book text.
 * Rukn improves on all of them: FIVE modes in one place, the user
 * picks the one that suits him, saved in settings. Desktop only. */

export const TAFSEER_MODES = [
    {
        id: 'cards',
        name: 'بطاقات',
        desc: 'بطاقة لكل آية: نص الآية وفوقها رقمها، والتفسير تحتها — الوضع الحالي',
    },
    {
        id: 'flow',
        name: 'مصحف متصل',
        desc: 'نص الآيات متصل مثل المصحف، والتفسير تحت كل آية مباشرة بدون بطاقات — مثل وضع «Tafsir mode» في QuraniX',
    },
    {
        id: 'side',
        name: 'جنباً إلى جنب',
        desc: 'عمودان: الآيات في عمود والتفسير في عمود مقابل، والضغط على آية يعلّم تفسيرها ويقفز إليه',
    },
    {
        id: 'panel',
        name: 'مصحف + لوحة',
        desc: 'نص المصحف المتصل، والضغط على أي آية يفتح تفسيرها في لوحة جانبية — مثل Ayat وتطبيق quran.com',
    },
    {
        id: 'book',
        name: 'نص متصل',
        desc: 'التفسير كنص كتاب متصل، كل آية مقتبسة في بداية تفسيرها — مثل altafsir.com',
    },
];

export const TAFSEER_MODE_IDS = TAFSEER_MODES.map((m) => m.id);

export function normalizeTafseerMode(id) {
    return TAFSEER_MODE_IDS.includes(id) ? id : 'cards';
}

export function tafseerMode(id) {
    return TAFSEER_MODES.find((m) => m.id === normalizeTafseerMode(id));
}
