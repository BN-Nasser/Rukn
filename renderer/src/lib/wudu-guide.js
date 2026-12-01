/* Wudu & prayer guide (دليل الوضوء والصلاة) — Rukn 1.1.17.
 * Step data for the guide pages. The steps are short instructional
 * labels written for the UI (not scripture). The one quoted hadith is
 * VERBATIM with exact attribution (verified on sunnah.com 2026-12-01).
 * The فرض/سنة tags follow the majority teaching; details of scholarly
 * differences belong to the scholars, so the page carries a note to
 * ask أهل العلم. Pure data, no imports, testable in node.
 * Icons are drawn as inline SVG in the page (icon ids below). */

export const WUDU_HADITH = {
    text: 'لَا تُقْبَلُ صَلَاةُ أَحَدِكُمْ إِذَا أَحْدَثَ حَتَّى يَتَوَضَّأَ',
    narrator: 'أبو هريرة رضي الله عنه',
    source: 'صحيح البخاري (135)',
};

/* Wudu steps in order. `kind`: 'فرض' (obligatory) | 'سنة' (recommended). */
export const WUDU_STEPS = [
    { id: 'niyyah', title: 'النية', detail: 'انوِ الطهارة بقلبك، فالنية محلها القلب ولا يُتلفظ بها.', kind: 'فرض', icon: 'heart' },
    { id: 'basmala-hands', title: 'التسمية وغسل الكفين', detail: 'قل «بسم الله»، واغسل كفيك ثلاث مرات.', kind: 'سنة', icon: 'hands' },
    { id: 'mouth', title: 'المضمضة', detail: 'تمضمض بالماء ثلاث مرات، وأدره في فمك ثم امججه.', kind: 'سنة', icon: 'mouth' },
    { id: 'nose', title: 'الاستنشاق والاستنثار', detail: 'استنشق الماء بأنفك ثلاث مرات، ثم استنثره بيدك اليسرى.', kind: 'سنة', icon: 'nose' },
    { id: 'face', title: 'غسل الوجه', detail: 'اغسل وجهك كاملاً من منابت الشعر إلى أسفل الذقن، ومن الأذن إلى الأذن، ثلاث مرات.', kind: 'فرض', icon: 'face' },
    { id: 'arms', title: 'غسل اليدين إلى المرفقين', detail: 'اغسل يدك اليمنى ثم اليسرى إلى المرفقين، ثلاث مرات، وتأكد من وصول الماء بين الأصابع.', kind: 'فرض', icon: 'arm' },
    { id: 'head', title: 'مسح الرأس', detail: 'بلّل يديك وامسح رأسك مرة واحدة من مقدمه إلى مؤخره ثم أعدها.', kind: 'فرض', icon: 'head' },
    { id: 'ears', title: 'مسح الأذنين', detail: 'امسح أذنيك ظاهراً وباطناً بماء جديد أو بما بقي على يديك.', kind: 'سنة', icon: 'ear' },
    { id: 'feet', title: 'غسل الرجلين إلى الكعبين', detail: 'اغسل رجلك اليمنى ثم اليسرى إلى الكعبين، ثلاث مرات، مع تخليل الأصابع.', kind: 'فرض', icon: 'foot' },
];

/* What breaks wudu — the agreed-upon nullifiers, briefly. */
export const WUDU_NULLS = [
    { title: 'الخارج من السبيلين', detail: 'البول والغائط والريح، قليلاً كان أو كثيراً.' },
    { title: 'النوم المستغرق', detail: 'النوم العميق الذي يزول معه الإحساس، لا نعاس الجالس المتمكن.' },
    { title: 'زوال العقل', detail: 'الإغماء والسكر والجنون.' },
    { title: 'مس الفرج بلا حائل', detail: 'بباطن الكف عند جمهور العلماء.' },
];

/* Prayer positions in order. `say` is the standard dhikr said there. */
export const PRAYER_STEPS = [
    { id: 'takbir', title: 'تكبيرة الإحرام والقيام', detail: 'قف مستقبلاً القبلة، وارفع يديك وكبّر «الله أكبر»، ثم ضع يمينك على شمالك على صدرك.', say: 'الله أكبر', icon: 'standing' },
    { id: 'qiraah', title: 'قراءة الفاتحة وما تيسر', detail: 'اقرأ الفاتحة، ثم ما تيسر من القرآن في الركعتين الأوليين.', say: 'الفاتحة ثم سورة', icon: 'book' },
    { id: 'ruku', title: 'الركوع', detail: 'اركع حتى يستوي ظهرك، وضع يديك على ركبتيك.', say: 'سبحان ربي العظيم', icon: 'bowing' },
    { id: 'qawmah', title: 'الرفع من الركوع', detail: 'ارفع رأسك وقل «سمع الله لمن حمده»، فإذا استويت قائماً قل «ربنا ولك الحمد».', say: 'سمع الله لمن حمده', icon: 'standing' },
    { id: 'sujud', title: 'السجود', detail: 'اسجد على سبعة أعضاء: الجبهة والأنف، والكفين، والركبتين، وأطراف القدمين.', say: 'سبحان ربي الأعلى', icon: 'prostrating' },
    { id: 'jalsa', title: 'الجلوس بين السجدتين', detail: 'اجلس مطمئناً وقل «رب اغفر لي، رب اغفر لي».', say: 'رب اغفر لي', icon: 'sitting' },
    { id: 'sujud2', title: 'السجدة الثانية', detail: 'اسجد السجدة الثانية كما الأولى، ثم قم للركعة التالية.', say: 'سبحان ربي الأعلى', icon: 'prostrating' },
    { id: 'tashahhud', title: 'التشهد', detail: 'في آخر الصلاة اجلس للتشهد، واقرأ التحيات والصلوات الإبراهيمية.', say: 'التحيات لله…', icon: 'sitting' },
    { id: 'taslim', title: 'التسليم', detail: 'سلّم عن يمينك ثم عن شمالك: «السلام عليكم ورحمة الله».', say: 'السلام عليكم ورحمة الله', icon: 'standing' },
];

/* Rak'ahs of the five obligatory prayers. */
export const PRAYER_RAKAHS = [
    { key: 'fajr', name: 'الفجر', rakahs: 2, sunnah: 'ركعتان قبل الفرض' },
    { key: 'dhuhr', name: 'الظهر', rakahs: 4, sunnah: 'أربع قبل الفرض وركعتان بعده' },
    { key: 'asr', name: 'العصر', rakahs: 4, sunnah: 'لا سنة راتبة بعدها' },
    { key: 'maghrib', name: 'المغرب', rakahs: 3, sunnah: 'ركعتان بعد الفرض' },
    { key: 'isha', name: 'العشاء', rakahs: 4, sunnah: 'ركعتان بعد الفرض' },
];
