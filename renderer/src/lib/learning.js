/* Rukn 1.1.17 — التعلم والمكتبة (فجوات 30–33 من قائمة 2026-12-01):
 * قسم الحديث المخصص، القاعدة النورانية، قسم الأطفال، والدروس المباشرة.
 * Pure functions, no I/O, testable in node. Religious texts here are
 * never written by hand: hadith texts come verbatim from
 * resources/data/hadith.json (hadith-api, with grading attribution);
 * Quran words used in Qaida practice come from resources/data/quran.json
 * at runtime; kids' stories reuse the verbatim Seer entries. */
import { normalizeArabic } from './adhkar-merge.js';

/* ------------------------------------------------------------------ */
/* الحديث: تصنيف الدرجات والبحث والتخريج                              */
/* ------------------------------------------------------------------ */

/* One grader's verdict, e.g. "Sahih" / "Daif" / "Hasan Sahih" /
 * "Isnaad Hasan" / "Very Daif" (as stored in hadith-api) maps to one
 * of four classes. Anything unrecognised is 'other' — never forced
 * into a class it does not claim. */
export function classifyGrade(grade) {
    const g = String(grade || '').toLowerCase();
    if (!g.trim()) return 'other';
    if (g.includes('daif') || g.includes('da`if') || g.includes('ضعيف')) return 'daif';
    if (g.includes('hasan') || g.includes('حسن')) return g.includes('sahih') || g.includes('صحيح') ? 'sahih' : 'hasan';
    if (g.includes('sahih') || g.includes('صحيح')) return 'sahih';
    return 'other';
}

export const GRADE_LABELS = {
    sahih: 'صحيح',
    hasan: 'حسن',
    daif: 'ضعيف',
    other: 'بلا درجة محددة',
};

/* The classes present among a hadith's graders. A sahih-only book
 * (Bukhari / Muslim) stores no grades at all — its hadiths are
 * sahih by the book's own condition, so `bookProfile` may force it. */
export function hadithGradeClasses(hadith, bookProfile) {
    if (bookProfile === 'sahih-only') return ['sahih'];
    const grades = (hadith && Array.isArray(hadith.grades)) ? hadith.grades : [];
    const out = [];
    for (const g of grades) {
        const c = classifyGrade(g && g.grade);
        if (!out.includes(c)) out.push(c);
    }
    return out.length ? out : ['other'];
}

/* Strongest class any grader gave: sahih > hasan > daif > other.
 * Shown as "أقوى درجة" — every grader's verdict is still listed
 * with the hadith, so a disagreement is never hidden. */
export function hadithPrimaryGrade(hadith, bookProfile) {
    const classes = hadithGradeClasses(hadith, bookProfile);
    for (const c of ['sahih', 'hasan', 'daif', 'other']) {
        if (classes.includes(c)) return c;
    }
    return 'other';
}

/* Grade filter: a hadith matches when ANY grader's verdict falls in
 * the chosen class (a disputed hadith therefore appears under each
 * class its graders claimed — honest, and stated in the UI). */
export function matchesGradeFilter(hadith, filter, bookProfile) {
    if (!filter || filter === 'all') return true;
    return hadithGradeClasses(hadith, bookProfile).includes(filter);
}

/* Diacritic-insensitive Arabic search over the hadith text. */
export function searchHadiths(hadiths, query) {
    const q = normalizeArabic(query);
    if (!q) return Array.isArray(hadiths) ? hadiths : [];
    return (Array.isArray(hadiths) ? hadiths : []).filter((h) =>
        normalizeArabic(h && h.text).includes(q));
}

/* التخريج: book + number + sunnah.com link, e.g.
 * "صحيح البخاري — حديث رقم 1". */
export function formatTakhrij(book, hadith) {
    const n = hadith && (hadith.hadithnumber || hadith.arabicnumber);
    const label = book && book.title ? book.title : 'الحديث';
    return n ? `${label} — حديث رقم ${n}` : label;
}

export function hadithSunnahUrl(book, hadith) {
    if (!book || !book.sunnahUrl) return '';
    const n = hadith && (hadith.hadithnumber || hadith.arabicnumber);
    if (!n) return book.sunnahUrl;
    const base = String(book.sunnahUrl).replace(/\/$/, '');
    return `${base}:${n}`;
}

/* Grade counts for one downloaded edition — drives the filter chips. */
export function gradeCounts(hadiths, bookProfile) {
    const counts = { all: 0, sahih: 0, hasan: 0, daif: 0, other: 0 };
    for (const h of Array.isArray(hadiths) ? hadiths : []) {
        counts.all += 1;
        for (const c of hadithGradeClasses(h, bookProfile)) counts[c] += 1;
    }
    return counts;
}

/* ------------------------------------------------------------------ */
/* القاعدة النورانية: 27 درسًا                                       */
/* الدروس 1–17 هي القاعدة المطبوعة الكلاسيكية بترتيبها المعروف       */
/* (الحروف المفردة → المركبة → المقطعة → الحركات → التنوين → المد    */
/* واللين → السكون → الشدة → أحكام النون الساكنة والتنوين → الوقف)، */
/* والدروس 18–27 قراءة تطبيقية وتدريبات على الأحكام. أمثلة التدريب   */
/* كلمات عربية عامة أو كلمات من المصحف (تُعرض مع نسبتها للسورة).     */
/* ------------------------------------------------------------------ */

export const QAIDA_LETTERS = [
    'ا', 'ء', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش',
    'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'و', 'ه', 'ي',
];

/* Letters in their joined (initial) form — the "مركبة" presentation. */
export const QAIDA_JOINED = [
    'بـ', 'تـ', 'ثـ', 'جـ', 'حـ', 'خـ', 'سـ', 'شـ', 'صـ', 'ضـ',
    'طـ', 'ظـ', 'عـ', 'غـ', 'فـ', 'قـ', 'كـ', 'لـ', 'مـ', 'نـ', 'هـ', 'يـ',
];

/* أوائل السور كما في المصحف (الحروف المقطعة). */
export const QAIDA_MUQATTAAT = [
    'الٓمٓ', 'الٓمٓصٓ', 'الٓرٓ', 'الٓمٓرٓ', 'كٓهيعٓصٓ', 'طٓهٓ',
    'طٓسٓمٓ', 'طٓسٓ', 'يٓسٓ', 'صٓ', 'حٓمٓ', 'عٓسٓقٓ', 'قٓ', 'نٓ',
];

const FATHA = '\u064E';
const KASRA = '\u0650';
const DAMMA = '\u064F';
const TANWEEN_FATHA = '\u064B';
const TANWEEN_KASRA = '\u064D';
const TANWEEN_DAMMA = '\u064C';
const SHADDA = '\u0651';
const SUKOON = '\u0652';

function withMarks(marks) {
    return QAIDA_LETTERS.map((l) => marks.map((m) => l + m)).flat();
}

export const QAIDA_LESSONS = [
    { n: 1, title: 'الحروف المفردة', goal: 'تعرّف على حروف الهجاء التسعة والعشرين ونطق كل حرف باسمه.', kind: 'rule', items: QAIDA_LETTERS },
    { n: 2, title: 'الحروف المركبة', goal: 'تعلّم شكل الحرف حين يتصل بما بعده — هكذا تُكتب الكلمات.', kind: 'rule', items: QAIDA_JOINED },
    { n: 3, title: 'الحروف المقطعة', goal: 'حروف تُقرأ بأسمائها كما وردت في أوائل بعض السور.', kind: 'rule', sourceNote: 'أوائل السور كما في المصحف.', items: QAIDA_MUQATTAAT },
    { n: 4, title: 'الحركات: الفتحة والضمة والكسرة', goal: 'الحرف المتحرك يُنطق سريعًا دون مدّ: بَ بِ بُ.', kind: 'rule', items: withMarks([FATHA, KASRA, DAMMA]) },
    { n: 5, title: 'التنوين', goal: 'التنوين نون ساكنة تُسمع ولا تُكتب: بً بٍِ بٌ.', kind: 'rule', items: withMarks([TANWEEN_FATHA, TANWEEN_KASRA, TANWEEN_DAMMA]) },
    { n: 6, title: 'تدريبات: الحركات والتنوين', goal: 'اقرأ الكلمة حرفًا حرفًا ثم اجمعها دفعة واحدة.', kind: 'drill', items: ['كَتَبَ', 'سَمِعَ', 'عَلِمَ', 'فَتَحَ', 'نَصَرَ', 'جَلَسَ', 'شَرِبَ', 'كِتَابٌ', 'قَلَمٌ', 'بَيْتٌ', 'مَسْجِدٌ', 'رَجُلٌ'] },
    { n: 7, title: 'الحركات الطويلة', goal: 'الألف الصغيرة والياء الصغيرة والواو الصغيرة تُمدّ بمقدار ألف.', kind: 'rule', items: ['قَالَ', 'كَانَ', 'فِيلٌ', 'نُورٌ', 'بَابٌ', 'عِيدٌ', 'مُوسَى', 'عِيسَى', 'هُدًى', 'صَلَاةٌ'] },
    { n: 8, title: 'حروف المد واللين', goal: 'الألف والواو والياء سواكن بعد حركة تناسبها تُمدّ؛ والواو والياء الساكنتان بعد فتحة حرفا لين.', kind: 'rule', items: ['بَا', 'بُو', 'بِي', 'سَا', 'سُو', 'سِي', 'خَوْ', 'بَيْ', 'قَالَ', 'يَقُولُ', 'قِيلَ', 'خَوْفٌ'] },
    { n: 9, title: 'تدريبات: المد واللين والتنوين', goal: 'كلمات من سورة الفاتحة — اقرأها بالمدّ الصحيح.', kind: 'drill', sourceNote: 'كلمات من سورة الفاتحة كما في المصحف.', items: ['الْحَمْدُ', 'رَبِّ', 'الْعَالَمِينَ', 'الرَّحْمَنِ', 'الرَّحِيمِ', 'مَالِكِ', 'يَوْمِ', 'الدِّينِ'] },
    { n: 10, title: 'السكون والجزم', goal: 'الحرف الساكن يُقرأ مع ما قبله دفعة واحدة دون حركة.', kind: 'rule', items: ['يَكْتُبْ', 'يَسْمَعْ', 'مِنْ', 'عَنْ', 'لَمْ', 'قَدْ', 'بْ', 'تْ', 'يْ', 'كْ'] },
    { n: 11, title: 'تدريبات: السكون', goal: 'كلمات من سورة الفاتحة فيها سكون — اقرأها متصلة.', kind: 'drill', sourceNote: 'كلمات من سورة الفاتحة كما في المصحف.', items: ['الْحَمْدُ', 'اهْدِنَا', 'الصِّرَاطَ', 'أَنْعَمْتَ', 'غَيْرِ', 'الْمَغْضُوبِ', 'عَلَيْهِمْ', 'وَلَا'] },
    { n: 12, title: 'الشدة', goal: 'الحرف المشدّد يُنطق حرفين: الأول ساكن والثاني متحرك.', kind: 'rule', items: ['مُحَمَّدٌ', 'رَبَّنَا', 'إِيَّاكَ', 'الشَّمْسُ', 'النَّاسُ', 'السَّمَاءُ', 'بَّ', 'تَّ', 'مَّ'] },
    { n: 13, title: 'تدريبات: الشدة', goal: 'اقرأ الكلمات المشدّدة واضغط على الحرف المشدّد.', kind: 'drill', items: ['مُحَمَّدٌ', 'السَّلَامُ', 'النَّبِيُّ', 'الْجَنَّةُ', 'الْمُؤْمِنُونَ', 'يُحِبُّ', 'يُعَلِّمُ', 'تَوَلَّى'] },
    { n: 14, title: 'الشدة مع السكون', goal: 'إذا جاء بعد المشدّد ساكن وُقف عليه — درّب لسانك على الجمع بينهما.', kind: 'rule', items: ['بَّتْ', 'تَّمْ', 'سَّلْ', 'حَقٌّ', 'الْحَقُّ', 'الْحَجُّ', 'مَدَّ', 'شَدَّ'] },
    { n: 15, title: 'الشدتان في كلمة', goal: 'كلمة فيها شدتان — أعطِ كل شدة حقها.', kind: 'rule', sourceNote: 'كلمات من المصحف.', items: ['الضَّالِّينَ', 'الْحَاقَّةُ', 'الطَّامَّةُ', 'الصَّاخَّةُ', 'تُحَاجُّونَ', 'دَابَّةٍ'] },
    { n: 16, title: 'الشدة والسكون مع المد', goal: 'المد اللازم: مدّ ست حركات حين يأتي بعد حرف المد سكون لازم أو شدة.', kind: 'rule', sourceNote: 'كلمات من المصحف.', items: ['الضَّالِّينَ', 'الْحَاقَّةُ', 'الطَّامَّةُ', 'الصَّاخَّةُ', 'دَابَّةٍ', 'جَانٌّ'] },
    { n: 17, title: 'أحكام النون الساكنة والتنوين', goal: 'للنون الساكنة والتنوين أربعة أحكام: الإظهار والإدغام والإقلاب والإخفاء.', kind: 'rule', items: ['مَنْ آمَنَ', 'مِنْ رَبِّهِمْ', 'مِنْ بَعْدِ', 'مِنْ شَرِّ'] },
    { n: 18, title: 'الإظهار', goal: 'تظهر النون الساكنة والتنوين واضحة قبل حروف الحلق الستة: ء هـ ع ح غ خ.', kind: 'drill', items: ['مَنْ آمَنَ', 'مِنْ خَوْفٍ', 'مِنْ عِلْمٍ', 'مِنْ هُدًى', 'مِنْ غَيْرِ', 'مِنْ حَقٍّ', 'عَلِيمٌ حَكِيمٌ'] },
    { n: 19, title: 'الإدغام', goal: 'تُدغم النون الساكنة والتنوين في حروف «يرملون» — بغنة مع «ينمو» وبلا غنة مع «ل ر».', kind: 'drill', items: ['مِنْ رَبِّهِمْ', 'مَنْ يَعْمَلْ', 'مِنْ مَالِهِ', 'مِنْ نِعْمَةٍ', 'مِنْ لَدُنْهُ', 'مِنْ وَالِدٍ', 'غَفُورٌ رَحِيمٌ'] },
    { n: 20, title: 'الإخفاء', goal: 'تُخفى النون الساكنة والتنوين بغنة قبل باقي الحروف.', kind: 'drill', items: ['مِنْ شَرِّ', 'مِنْ صَبْرٍ', 'مِنْ قَبْلُ', 'مِنْ كُلِّ', 'مِنْ تَحْتِهَا', 'مِنْ دُونِ', 'عَذَابٌ شَدِيدٌ'] },
    { n: 21, title: 'الإقلاب', goal: 'تُقلب النون الساكنة والتنوين ميمًا مخفاة قبل الباء.', kind: 'drill', items: ['مِنْ بَعْدِ', 'سَمِيعٌ بَصِيرٌ', 'عَلِيمٌ بِذَاتِ', 'أَنْبِتْنَا', 'مِنْ بَيْنِ'] },
    { n: 22, title: 'القلقلة', goal: 'حروف «قطب جد» تقلقل عند سكونها: صوت يرجع في الحرف.', kind: 'drill', items: ['الْحَقُّ', 'أَحَدٌ', 'الصَّمَدُ', 'مِنْ قَبْلُ', 'يَخْرُجُ', 'يَدْخُلُ', 'قُطْبُ جَدٍّ'] },
    { n: 23, title: 'المد اللازم', goal: 'مدّ ست حركات — لازم حين يأتي بعد المد سكون أصلي أو شدة.', kind: 'drill', sourceNote: 'كلمات من المصحف.', items: ['الضَّالِّينَ', 'الْحَاقَّةُ', 'الطَّامَّةُ', 'الصَّاخَّةُ', 'دَابَّةٍ', 'جَانٌّ', 'الْآنَ'] },
    { n: 24, title: 'علامات الوقف', goal: 'علامات في المصحف ترشدك أين تقف وأين تواصل.', kind: 'rule', items: ['م — وقف لازم', 'لا — لا تقف هنا', 'ج — الوقف والوصل جائزان', 'صلى — الوصل أولى', 'قلى — الوقف أولى', '∴ — وقف المعانقة'] },
    { n: 25, title: 'قراءة تطبيقية: سورة الإخلاص', goal: 'اقرأ السورة كاملة بالمدود وأحكام النون والقلقلة.', kind: 'practice', surah: 112, sourceNote: 'سورة الإخلاص — كما في المصحف.' },
    { n: 26, title: 'قراءة تطبيقية: سورة الفلق', goal: 'اقرأ السورة كاملة — لاحظ القلقلة والمد.', kind: 'practice', surah: 113, sourceNote: 'سورة الفلق — كما في المصحف.' },
    { n: 27, title: 'قراءة تطبيقية: سورة الناس', goal: 'اقرأ السورة كاملة — هذه نهاية القاعدة، ومن هنا تبدأ القراءة من المصحف.', kind: 'practice', surah: 114, sourceNote: 'سورة الناس — كما في المصحف.' },
];

export function qaidaLesson(n) {
    return QAIDA_LESSONS.find((l) => l.n === Number(n)) || null;
}

/* Progress is a plain array of completed lesson numbers. */
export function toggleLessonDone(done, n) {
    const list = Array.isArray(done) ? [...done] : [];
    const num = Number(n);
    const i = list.indexOf(num);
    if (i >= 0) list.splice(i, 1);
    else list.push(num);
    return list.sort((a, b) => a - b);
}

export function qaidaProgressPercent(done) {
    const list = Array.isArray(done) ? done : [];
    return Math.round((list.length / QAIDA_LESSONS.length) * 100);
}

/* ------------------------------------------------------------------ */
/* قسم الأطفال                                                         */
/* ------------------------------------------------------------------ */

/* Juz Amma (surahs 78–114) — the kids' mushaf starting point. The
 * bundled quran.json is a list of { Number, Name, Number_Verses }. */
export function shortSurahs(quranData) {
    const list = Array.isArray(quranData) ? quranData : [];
    return list
        .filter((s) => s && Number(s.Number) >= 78 && Number(s.Number) <= 114)
        .map((s) => ({ number: Number(s.Number), name: s.Name, verses: Number(s.Number_Verses) }))
        .sort((a, b) => a.number - b.number);
}

/* "رتّب السور": the child orders `count` surahs. Returns the correct
 * order and a shuffled display order (Fisher–Yates with an injected
 * random source so tests stay deterministic). */
export function buildOrderGame(surahs, count, random = Math.random) {
    const pool = (Array.isArray(surahs) ? surahs : []).slice(0, count);
    const correct = pool.map((s) => s.number);
    const display = [...pool];
    for (let i = display.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [display[i], display[j]] = [display[j], display[i]];
    }
    return { correct, display };
}

export function isOrderCorrect(selected, correct) {
    return Array.isArray(selected) && Array.isArray(correct)
        && selected.length === correct.length
        && selected.every((n, i) => Number(n) === Number(correct[i]));
}

/* "طابِق": match each surah with its ayah count. */
export function buildMatchGame(surahs, count, random = Math.random) {
    const pool = (Array.isArray(surahs) ? surahs : []).slice(0, count);
    const names = pool.map((s) => ({ number: s.number, name: s.name }));
    const counts = pool.map((s) => ({ number: s.number, verses: s.verses }));
    for (let i = counts.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [counts[i], counts[j]] = [counts[j], counts[i]];
    }
    return { names, counts };
}

/* ------------------------------------------------------------------ */
/* الدروس المباشرة — واجهة فقط (لا معلمين في الكود)                   */
/* ------------------------------------------------------------------ */

export const LIVE_LESSONS = {
    status: 'not-available',
    title: 'دروس مباشرة مع معلمين',
    /* Honest by design: a live class needs real teachers, a schedule
     * and a platform — none of that can be shipped as code alone. */
    note: 'الدروس المباشرة تحتاج معلمين حقيقيين ومواعيد ومنصة بث — لا يمكن بناء ذلك ككود فقط. هذه الصفحة واجهة انتظار: سجّل اهتمامك وستصلك الدروس المسجلة المتاحة الآن ريثما يتوفر معلمون.',
    needs: [
        'معلمون مجازون في القرآن والتجويد',
        'مواعيد ثابتة وجدول حصص',
        'منصة بث وتفاعل مباشر',
    ],
    alternativeRoute: '/courses',
};
