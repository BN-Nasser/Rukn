/* أسماء الله الحسنى — الأسماء التسعة والتسعون.
 * Arabic names + transliteration: AlAdhan API (api.aladhan.com/v1/asmaAlHusna),
 * the standard enumeration as in Jami` at-Tirmidhi 3507. Arabic meanings are
 * concise standard glosses (one line each). No hadith text is reproduced here.
 * Audio: one full recitation stream (see ASMA_AUDIO_URL) — per-name audio
 * has no reliable free source with clear rights yet (see the page).
 * Pure data + helpers, no imports, testable in node. */

export const ASMA_AUDIO_URL = 'https://islam.hasnats.com/api/asma-ul-husna/audio';
export const ASMA_AUDIO_NOTE = 'تسجيل كامل للأسماء التسعة والتسعين — المصدر: islam.hasnats.com (تسجيل wahiduddin.net)';

export const ASMA_HUSNA = [
    { number: 1, name: "الرَّحْمَنُ", transliteration: "Ar Rahmaan", meaning: "واسع الرحمة لجميع خلقه", meaningEn: "The Beneficent" },
    { number: 2, name: "الرَّحِيمُ", transliteration: "Ar Raheem", meaning: "الراحم بعباده المؤمنين", meaningEn: "The Merciful" },
    { number: 3, name: "الْمَلِكُ", transliteration: "Al Malik", meaning: "مالك الملك كله", meaningEn: "The King / Eternal Lord" },
    { number: 4, name: "الْقُدُّوسُ", transliteration: "Al Quddus", meaning: "المنزَّه عن كل نقص وعيب", meaningEn: "The Purest" },
    { number: 5, name: "السَّلاَمُ", transliteration: "As Salaam", meaning: "السالم من كل عيب، واهب السلام", meaningEn: "The Source of Peace" },
    { number: 6, name: "الْمُؤْمِنُ", transliteration: "Al Mu'min", meaning: "واهب الأمن والإيمان", meaningEn: "The inspirer of faith" },
    { number: 7, name: "الْمُهَيْمِنُ", transliteration: "Al Muhaymin", meaning: "الرقيب الحافظ لكل شيء", meaningEn: "The Guardian" },
    { number: 8, name: "الْعَزِيزُ", transliteration: "Al Azeez", meaning: "الغالب الذي لا يُغلَب", meaningEn: "The Precious / The Most Mighty" },
    { number: 9, name: "الْجَبَّارُ", transliteration: "Al Jabbaar", meaning: "القاهر لخلقه، جابر الكسر", meaningEn: "The Compeller" },
    { number: 10, name: "الْمُتَكَبِّرُ", transliteration: "Al Mutakabbir", meaning: "المتعالي عن صفات الخلق", meaningEn: "The Greatest" },
    { number: 11, name: "الْخَالِقُ", transliteration: "Al Khaaliq", meaning: "موجد الأشياء من العدم", meaningEn: "The Creator" },
    { number: 12, name: "الْبَارِئُ", transliteration: "Al Baari", meaning: "خالق الخلق على غير مثال", meaningEn: "The Maker of Order" },
    { number: 13, name: "الْمُصَوِّرُ", transliteration: "Al Musawwir", meaning: "خالق الصور على ما يشاء", meaningEn: "The Shaper of Beauty" },
    { number: 14, name: "الْغَفَّارُ", transliteration: "Al Ghaffaar", meaning: "كثير المغفرة", meaningEn: "The Forgiving" },
    { number: 15, name: "الْقَهَّارُ", transliteration: "Al Qahhaar", meaning: "الغالب لكل شيء", meaningEn: "The Subduer" },
    { number: 16, name: "الْوَهَّابُ", transliteration: "Al Wahhaab", meaning: "كثير العطاء بلا مقابل", meaningEn: "The Giver of All" },
    { number: 17, name: "الرَّزَّاقُ", transliteration: "Ar Razzaaq", meaning: "رازق جميع المخلوقات", meaningEn: "The Sustainer" },
    { number: 18, name: "الْفَتَّاحُ", transliteration: "Al Fattaah", meaning: "فاتح أبواب الرزق والرحمة", meaningEn: "The Opener" },
    { number: 19, name: "اَلْعَلِيْمُ", transliteration: "Al 'Aleem", meaning: "يعلم كل شيء", meaningEn: "The Knower of all" },
    { number: 20, name: "الْقَابِضُ", transliteration: "Al Qaabid", meaning: "قابض الأرزاق والأرواح", meaningEn: "The Constrictor" },
    { number: 21, name: "الْبَاسِطُ", transliteration: "Al Baasit", meaning: "باسط الرزق لمن يشاء", meaningEn: "The Reliever" },
    { number: 22, name: "الْخَافِضُ", transliteration: "Al Khaafid", meaning: "خافض الجبارين والمتكبرين", meaningEn: "The Abaser" },
    { number: 23, name: "الرَّافِعُ", transliteration: "Ar Raafi'", meaning: "رافع المؤمنين وأوليائه", meaningEn: "The Exalter" },
    { number: 24, name: "الْمُعِزُّ", transliteration: "Al Mu'iz", meaning: "مُعزّ من يشاء بطاعته", meaningEn: "The Bestower of Honour" },
    { number: 25, name: "المُذِلُّ", transliteration: "Al Mudhil", meaning: "مُذلّ من يشاء بمعصيته", meaningEn: "The Humiliator" },
    { number: 26, name: "السَّمِيعُ", transliteration: "As Samee'", meaning: "يسمع كل شيء", meaningEn: "The Hearer of all" },
    { number: 27, name: "الْبَصِيرُ", transliteration: "Al Baseer", meaning: "يبصر كل شيء", meaningEn: "The Seer of all" },
    { number: 28, name: "الْحَكَمُ", transliteration: "Al Hakam", meaning: "الحاكم العادل بين عباده", meaningEn: "The Judge" },
    { number: 29, name: "الْعَدْلُ", transliteration: "Al 'Adl", meaning: "المنزَّه عن الظلم", meaningEn: "The Just" },
    { number: 30, name: "اللَّطِيفُ", transliteration: "Al Lateef", meaning: "الرفيق بعباده، الخبير بأحوالهم", meaningEn: "The Subtle One" },
    { number: 31, name: "الْخَبِيرُ", transliteration: "Al Khabeer", meaning: "العالم ببواطن الأمور", meaningEn: "The All Aware" },
    { number: 32, name: "الْحَلِيمُ", transliteration: "Al Haleem", meaning: "لا يعجّل بالعقوبة", meaningEn: "The Forebearing" },
    { number: 33, name: "الْعَظِيمُ", transliteration: "Al 'Azeem", meaning: "ذو العظمة والجلال", meaningEn: "The Maginificent" },
    { number: 34, name: "الْغَفُورُ", transliteration: "Al Ghafoor", meaning: "كثير المغفرة والستر", meaningEn: "The Great Forgiver" },
    { number: 35, name: "الشَّكُورُ", transliteration: "Ash Shakoor", meaning: "يجزي على القليل الكثير", meaningEn: "The Rewarder of Thankfulness" },
    { number: 36, name: "الْعَلِيُّ", transliteration: "Al 'Aliyy", meaning: "المتعالي فوق خلقه", meaningEn: "The Highest" },
    { number: 37, name: "الْكَبِيرُ", transliteration: "Al Kabeer", meaning: "أكبر من كل شيء", meaningEn: "The Greatest" },
    { number: 38, name: "الْحَفِيظُ", transliteration: "Al Hafeez", meaning: "الحافظ لعباده", meaningEn: "The Preserver" },
    { number: 39, name: "المُقيِت", transliteration: "Al Muqeet", meaning: "خالق الأقوات وموصلها", meaningEn: "The Nourisher" },
    { number: 40, name: "الْحسِيبُ", transliteration: "Al Haseeb", meaning: "الكافي لعباده", meaningEn: "The Reckoner" },
    { number: 41, name: "الْجَلِيلُ", transliteration: "Al Jaleel", meaning: "ذو الجلال والعظمة", meaningEn: "The Majestic" },
    { number: 42, name: "الْكَرِيمُ", transliteration: "Al Kareem", meaning: "كثير الجود والعطاء", meaningEn: "The Generous" },
    { number: 43, name: "الرَّقِيبُ", transliteration: "Ar Raqeeb", meaning: "المطّلع على كل شيء", meaningEn: "The Watchful One" },
    { number: 44, name: "الْمُجِيبُ", transliteration: "Al Mujeeb ", meaning: "مجيب دعاء من دعاه", meaningEn: "The Responder to Prayer" },
    { number: 45, name: "الْوَاسِعُ", transliteration: "Al Waasi'", meaning: "واسع الرحمة والعلم والرزق", meaningEn: "The All Comprehending" },
    { number: 46, name: "الْحَكِيمُ", transliteration: "Al Hakeem", meaning: "واضع كل شيء في موضعه", meaningEn: "The Perfectly Wise" },
    { number: 47, name: "الْوَدُودُ", transliteration: "Al Wudood", meaning: "المحبّ لأوليائه", meaningEn: "The Loving One" },
    { number: 48, name: "الْمَجِيدُ", transliteration: "Al Majeed", meaning: "ذو المجد والكرم", meaningEn: "The Most Glorious One" },
    { number: 49, name: "الْبَاعِثُ", transliteration: "Al Baa'ith", meaning: "باعث الموتى للحساب", meaningEn: "The Resurrector" },
    { number: 50, name: "الشَّهِيدُ", transliteration: "Ash Shaheed", meaning: "المطّلع على كل شيء", meaningEn: "The Witness" },
    { number: 51, name: "الْحَقُّ", transliteration: "Al Haqq", meaning: "الثابت الوجود", meaningEn: "The Truth" },
    { number: 52, name: "الْوَكِيلُ", transliteration: "Al Wakeel", meaning: "المتولّي أمور عباده", meaningEn: "The Trustee" },
    { number: 53, name: "الْقَوِيُّ", transliteration: "Al Qawiyy", meaning: "ذو القوة التامة", meaningEn: "The Possessor of all strength" },
    { number: 54, name: "الْمَتِينُ", transliteration: "Al Mateen", meaning: "شديد القوة", meaningEn: "The Forceful" },
    { number: 55, name: "الْوَلِيُّ", transliteration: "Al Waliyy", meaning: "ناصر المؤمنين ومتولّيهم", meaningEn: "The Protector" },
    { number: 56, name: "الْحَمِيدُ", transliteration: "Al Hameed", meaning: "المستحق للحمد", meaningEn: "The Praised" },
    { number: 57, name: "الْمُحْصِي", transliteration: "Al Muhsi", meaning: "أحصى كل شيء عدداً", meaningEn: "The Appraiser" },
    { number: 58, name: "الْمُبْدِئُ", transliteration: "Al Mubdi", meaning: "مبدئ الخلق من العدم", meaningEn: "The Originator" },
    { number: 59, name: "الْمُعِيدُ", transliteration: "Al Mu'eed", meaning: "معيد الخلق بعد الموت", meaningEn: "The Restorer" },
    { number: 60, name: "الْمُحْيِي", transliteration: "Al Muhiy", meaning: "واهب الحياة", meaningEn: "The Giver of life" },
    { number: 61, name: "اَلْمُمِيتُ", transliteration: "Al Mumeet", meaning: "خالق الموت", meaningEn: "The Taker of life" },
    { number: 62, name: "الْحَيُّ", transliteration: "Al Haiyy", meaning: "الباقي بلا موت", meaningEn: "The Ever Living" },
    { number: 63, name: "الْقَيُّومُ", transliteration: "Al Qayyoom", meaning: "القائم بأمور خلقه", meaningEn: "The Self Existing" },
    { number: 64, name: "الْوَاجِدُ", transliteration: "Al Waajid", meaning: "الغني الذي لا يفتقر", meaningEn: "The Finder" },
    { number: 65, name: "الْمَاجِدُ", transliteration: "Al Maajid", meaning: "ذو المجد والكرم", meaningEn: "The Glorious" },
    { number: 66, name: "الْواحِدُ", transliteration: "Al Waahid", meaning: "لا شريك له", meaningEn: "The Only One" },
    { number: 67, name: "اَلاَحَدُ", transliteration: "Al Ahad", meaning: "الواحد في ذاته وصفاته، لا شريك له", meaningEn: "The One" },
    { number: 68, name: "الصَّمَدُ", transliteration: "As Samad", meaning: "المقصود في الحوائج", meaningEn: "The Supreme Provider" },
    { number: 69, name: "الْقَادِرُ", transliteration: "Al Qaadir", meaning: "ذو القدرة التامة", meaningEn: "The Powerful" },
    { number: 70, name: "الْمُقْتَدِرُ", transliteration: "Al Muqtadir", meaning: "التام القدرة", meaningEn: "The Creator of all power" },
    { number: 71, name: "الْمُقَدِّمُ", transliteration: "Al Muqaddim", meaning: "مقدّم من يشاء", meaningEn: "The Expediter" },
    { number: 72, name: "الْمُؤَخِّرُ", transliteration: "Al Mu’akhir", meaning: "مؤخّر من يشاء", meaningEn: "The Delayer" },
    { number: 73, name: "الأوَّلُ", transliteration: "Al Awwal", meaning: "لا شيء قبله", meaningEn: "The First" },
    { number: 74, name: "الآخِرُ", transliteration: "Al Aakhir", meaning: "لا شيء بعده", meaningEn: "The Last" },
    { number: 75, name: "الظَّاهِرُ", transliteration: "Az Zaahir", meaning: "الظاهر بآياته ودلائله", meaningEn: "The Manifest" },
    { number: 76, name: "الْبَاطِنُ", transliteration: "Al Baatin", meaning: "الخفي عن الأبصار", meaningEn: "The Hidden" },
    { number: 77, name: "الْوَالِي", transliteration: "Al Waali", meaning: "مالك الأشياء ومدبّرها", meaningEn: "The Governor" },
    { number: 78, name: "الْمُتَعَالِي", transliteration: "Al Muta’ali", meaning: "المتعالي عن كل نقص", meaningEn: "The Supreme One" },
    { number: 79, name: "الْبَرُّ", transliteration: "Al Barr", meaning: "المحسن إلى عباده", meaningEn: "The Doer of Good" },
    { number: 80, name: "التَّوَابُ", transliteration: "At Tawwaab", meaning: "يقبل توبة عباده", meaningEn: "The Guide to Repentence" },
    { number: 81, name: "الْمُنْتَقِمُ", transliteration: "Al Muntaqim", meaning: "المنتقم من المجرمين بعدله", meaningEn: "The Avenger" },
    { number: 82, name: "العَفُوُّ", transliteration: "Al Afuww", meaning: "يعفو عن السيئات", meaningEn: "The Forgiver" },
    { number: 83, name: "الرَّؤُوفُ", transliteration: "Ar Ra’oof", meaning: "شديد الرأفة بعباده", meaningEn: "The Clement" },
    { number: 84, name: "مَالِكُ الْمُلْكِ", transliteration: "Maalik Ul Mulk", meaning: "مالك الملك يؤتيه من يشاء", meaningEn: "The Owner / Soverign of All" },
    { number: 85, name: "ذُوالْجَلاَلِ وَالإكْرَامِ", transliteration: "Dhu Al Jalaali Wa Al Ikraam", meaning: "ذو العظمة والكرم", meaningEn: "Possessor of Majesty and Bounty" },
    { number: 86, name: "الْمُقْسِطُ", transliteration: "Al Muqsit", meaning: "العادل المنصف", meaningEn: "The Equitable One" },
    { number: 87, name: "الْجَامِعُ", transliteration: "Al Jaami'", meaning: "جامع الخلق ليوم الحساب", meaningEn: "The Gatherer" },
    { number: 88, name: "الْغَنِيُّ", transliteration: "Al Ghaniyy", meaning: "المستغني عن خلقه", meaningEn: "The Rich One" },
    { number: 89, name: "الْمُغْنِي", transliteration: "Al Mughi", meaning: "مغنٍ من يشاء من عباده", meaningEn: "The Enricher" },
    { number: 90, name: "اَلْمَانِعُ", transliteration: "Al Maani'", meaning: "مانع ما يشاء عمّن يشاء", meaningEn: "The Preventer of harm" },
    { number: 91, name: "الضَّارَّ", transliteration: "Ad Daaarr", meaning: "خالق الضرّ بحكمته", meaningEn: "The Creator of the harmful" },
    { number: 92, name: "النَّافِعُ", transliteration: "An Naafi’", meaning: "خالق النفع برحمته", meaningEn: "The Bestower of Benefits" },
    { number: 93, name: "النُّورُ", transliteration: "An Noor", meaning: "هادي القلوب بنوره", meaningEn: "The Light" },
    { number: 94, name: "الْهَادِي", transliteration: "Al Haadi", meaning: "هادي عباده إلى الحق", meaningEn: "The Guider" },
    { number: 95, name: "الْبَدِيعُ", transliteration: "Al Badi'", meaning: "مبدع الخلق على غير مثال", meaningEn: "The Originator" },
    { number: 96, name: "اَلْبَاقِي", transliteration: "Al Baaqi", meaning: "الدائم بلا زوال", meaningEn: "The Everlasting One" },
    { number: 97, name: "الْوَارِثُ", transliteration: "Al Waarith", meaning: "الباقي بعد فناء خلقه", meaningEn: "The Inhertior" },
    { number: 98, name: "الرَّشِيدُ", transliteration: "Ar Rasheed", meaning: "مرشد عباده إلى الصواب", meaningEn: "The Most Righteous Guide" },
    { number: 99, name: "الصَّبُورُ", transliteration: "As Saboor", meaning: "لا يعجّل بعقوبة عباده", meaningEn: "The Patient One" },
];

/** Name by number (1..99), or null. */
export function nameByNumber(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return null;
    return ASMA_HUSNA.find((e) => e.number === num) || null;
}

/* Arabic-aware normalization for search: strip diacritics, unify alef/taa/yaa. */
export function normalizeArabic(s) {
    return String(s || '')
        .replace(/[ً-ٓ ٰـ]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/[ىئ]/g, 'ي')
        .toLowerCase().trim();
}

/** Search by Arabic name, transliteration or meaning (substring, case-insensitive, diacritic-insensitive). */
export function searchNames(query) {
    const q = normalizeArabic(query);
    if (!q) return ASMA_HUSNA.slice();
    return ASMA_HUSNA.filter((e) =>
        normalizeArabic(e.name).includes(q)
        || e.transliteration.toLowerCase().includes(q)
        || normalizeArabic(e.meaning).includes(q)
        || e.meaningEn.toLowerCase().includes(q));
}

/** Deterministic name of the day (rotates through all 99). */
export function nameOfDay(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return ASMA_HUSNA[0];
    const dayNumber = Math.floor(d.getTime() / 86400000);
    return ASMA_HUSNA[((dayNumber % 99) + 99) % 99];
}
