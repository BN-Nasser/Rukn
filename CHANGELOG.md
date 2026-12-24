# سجلّ التغييرات — Changelog

كل الإصدارات المهمة في رُكن موثّقة هنا، بالعربية أولًا ثم بالإنجليزية.
All notable changes to Rukn are documented here, Arabic first, then English.
---

## [غير منشور] — إصلاح: دورات البرنامج تظهر في كل النسخ

### 🐛 إصلاحات

- **تبويب الدورات ما بقاش فاضي في نسخة الويب/الموبايل**: كتالوج
  دورات البرنامج (3 من أهل العلم / 99 دورة) كان بيوصّل لسطح
  المكتب عبر IPC ولأندرويد عبر نسخ الأصول، لكن بناء الويب العادي
  ماكانش فيه `data/courses.json` أصلًا فالتبويب يقول «لا توجد
  دورات متاحة». دلوقتي البناء بيضمّن الكتالوج دايمًا، والصفحة
  بترجع له كاحتياطي لو مسار البيانات الأساسي غاب، وفيه زر
  «إعادة المحاولة»، وإضافاتي والمفضلة يفضلوا شغالين حتى لو
  الكتالوج فشل.

---

## [غير منشور] — إلغاء الفراغات الكبيرة في كل التبويبات

### ✨ الجديد

- **تخطيطات كثيفة تملأ النافذة**: المحتوى بعرض كامل لحد 1480px،
  والهيرو موزّع على العرض (العنوان والقوس في البداية والفانوس في
  الطرف) بدل عمود ضيق في النص وفراغ على الجوانب.
- **كروت على قد محتواها في أعمدة أكثر**: الأذكار 3 أعمدة، المعرفة
  3 أعمدة موحّدة من غير تمديد، الدورات 4 أعمدة، فهرس السور 5
  أعمدة، والمكتبة والختمة والإعدادات أضيق وأكثف.
- **الصلاة**: تحت إعداد الموقع روابط سريعة (الإمساكية، صيام
  التطوع، القبلة، خرائط الحلال) والمناسبات الهجرية القادمة بدل
  الفراغ السفلي.
- **منتقي الخلفيات**: شبكة بعرض كامل من غير قصّ أو ضيق.

---

## [غير منشور] — تبويبات فرعية ومفضلة وتبويبات مخصصة

### ✨ الجديد

- **الدورات بتبويبات فرعية واضحة**: «دورات البرنامج» (الأول
  والافتراضي) ثم «إضافاتي» ثم «المفضلة» اللي بتجمع الكتب
  والدورات المفضلة (قلب على أي كارت) في مكان واحد. المكتبة
  بنفس النموذج: كتب البرنامج / كتبي / المفضلة.
- **تبويبات مخصصة للكتب والدورات**: المالك يعمل تبويب خاص بيه
  أو في البرنامج لكل المستخدمين؛ المستخدم يعمل تبويب خاص أو
  يطلب نشره، وباعتماد المالك بيبقى في البرنامج تلقائيًا.
  الصلاحية على الخادم (Supabase RLS + Trigger في
  `20261224030000_rukn_custom_tabs.sql`)، وأدوات المالك مخفية
  عن غيره.

---

## [غير منشور] — دورات وكتب البرنامج أولاً، والفرق بين الدورة والقائمة

### ✨ الجديد

- **دورات البرنامج / كتب البرنامج أولاً** — تبويب الدورات بيفتح
  على قسم «دورات البرنامج» وتحتَه «دوراتي وقوائمي»، والمكتبة
  بتفتح على تبويب «كتب البرنامج» قبل «كتبي». التسمية القديمة
  اتشالت من الواجهة كلها وحلّت محلها صيغة «البرنامج».
- **الدورة ≠ قائمة التشغيل** — الدورة: رابط قائمة جاهزة واحد
  والبرنامج بيجلب كل فيديوهاتها تلقائيًا، مع إضافة محاضرة من
  مصدر تاني في أي مكان أثناء المراجعة. قائمة التشغيل: المستخدم
  بيجمعها فيديو فيديو، كل واحد برابطه من أي مكان.

---

## [غير منشور] — دورات وقوائم المستخدمين وإضافة المالك

### ✨ الجديد

- **دوراتي وقوائمي** — أي مستخدم يضيف **دورة أو قائمة تشغيل** من
  رابط (يوتيوب/تيليجرام/SoundCloud/موقع الشيخ): **خاصة بيه بس**
  (جهازه + نسخته الاحتياطية) أو **مشاركة في البرنامج بعد موافقة
  المالك**، مع إشعار بالاعتماد أو الرفض وسببه. رابط فيديو جوّه
  قائمة (`list=`) بيتكشف وبيتعرض جلب باقي القائمة واختيار الكل
  أو نطاق أو محاضرات بعينها.
- **شاشة مراجعة المحاضرات** قبل الحفظ/النشر/الاعتماد: تعديل اسم
  كل محاضرة، ترتيب بالسحب أو برقم المكان، حذف، إضافة ناقصة من
  أي مصدر (حتى قائمة تانية) في أي مكان، وفحص كل الروابط مع
  تعليم التالف.
- **إدارة المالك** (تبويب مخفي في الإعدادات + أدوات في الدورات):
  إضافة شيخ جديد ودورة **بتنشر فوراً**، تعديل/حذف/ترتيب الشيوخ
  والدورات، قائمة مراجعة المشاركات مع تعديل كامل قبل الاعتماد،
  وتصدير كتالوج البرنامج. النشر بين المستخدمين عبر Supabase
  (RLS + مشرفين) أو كتالوج JSON — `docs/COURSES.md`.

---

## [غير منشور] — كتب المستخدمين وكتب البرنامج

### ✨ الجديد

- **كتبي وكتب البرنامج** — قسم جديد في المكتبة: أضف كتابك
  (PDF/EPUB/TXT، عنوان ومؤلف وتصنيف ونبذة ولون غلاف) في مجلداتك
  الخاصة (إنشاء/تسمية/لون/أيقونة/ترتيب/نقل بالسحب)، واقرأه داخل
  التطبيق. الكتاب **الخاص** على جهازك وبيترفع تلقائياً لمجلد
  `Rukn/books` في Google Drive بتاعك بعد توصيله (والمزامنة والنسخ
  الاحتياطي في `Rukn/sync` في نفس المجلد). **المشاركة في البرنامج**
  بتروح قائمة مراجعة صاحب التطبيق الأول، وبعد الاعتماد بس الكتاب
  بيظهر في كتب البرنامج للتنزيل والقراءة — حتى للضيف من غير
  حساب — مع بلاغات وإشعارات اعتماد وبحث موحد في الكتب والمكتبة.
  المالك بيختار عند الاعتماد: مجلد المستخدم أو رف جاهز، ويدير
  رفوف البرنامج وينقل الكتب بينها (أدوات مخفية عن باقي
  المستخدمين، والحماية على الخادم بـ RLS). الإعداد المجاني مرة
  واحدة في `docs/BOOKS.md`؛ من غيره كل حاجة محلية وبصراحة.

### ✨ What's new (English)

- **My books & community library** — add PDF/EPUB/TXT books with
  metadata, cover colors and your own folders; read in-app. Private
  books stay on your device and auto-upload to `Rukn/books` in your
  own Google Drive (sync/backup in `Rukn/sync`). Sharing goes to the
  owner's approval queue first; only approved books appear in the
  community library for download/reading — guests included — with
  reports, approval notifications and unified books+library search.
  Free one-time setup in `docs/BOOKS.md`.

---

## [غير منشور] — مزامنة هجينة مجانية

### ✨ الجديد

- **الحساب والمزامنة** — تبويب أول في الإعدادات: تسجيل دخول بـ Gmail أو
  GitHub (Supabase Auth + PKCE) ومزامنة بيانات خفيفة بس بين الكمبيوتر
  والأندرويد: الإعدادات، إعدادات الصلاة، تقدّم الختمة، العلامات،
  عدّادات الأذكار، موضع القراءة والأهداف. الملاحظات والتنزيلات
  والفيديوهات عمرها ما بتطلع من الجهاز. مزامنة تلقائية + قائمة انتظار
  أوفلاين + دمج تعارضات (الأحدث يكسب، وعدّادات الأذكار بالأعلى)،
  وكل مستخدم محمي بـ Row Level Security. الإعداد مرة واحدة في
  `docs/SYNC.md`؛ من غيره التطبيق محلي بالكامل وبيقول كده بصراحة.
- **الطبقة التانية (اختيارية): Google Drive بتاعك** — ملاحظات الآيات،
  الأذكار المخصصة، اختيارات الخلفيات، والنسخة الاحتياطية الكاملة في
  مجلد مخفي `appDataFolder` بصلاحية `drive.appdata` بس، مع كوتا حقيقية
  ومفاتيح لكل قسم وقطع اتصال/حذف. والطبقة الأولى اتوسّعت: سجلات
  الصيام/الصلاة/الصدقة/الأعمال والأذكار المخصصة بدمج صحيح.

### ✨ What's new (English)

- **Account & sync** — first Settings tab: Google/GitHub sign-in
  (Supabase Auth + PKCE) syncing light data only across desktop and
  Android. Notes/downloads/videos never leave the device. Auto-sync,
  offline queue, per-section conflict merge, RLS per user. One-time
  free backend setup in `docs/SYNC.md`; without it the app stays fully
  local and says so honestly.

---

## [1.2.1] — 2026-12-23

### ✨ الجديد

- **ويدجت «الصلاة التالية» بنوعين** — بنفس لوحة المشهد المعتمدة، والخلفية
  تتغير حسب الصلاة التالية (فجر، شروق، ظهر، عصر، مغرب، عشاء)، تختار
  النوع من استوديو الويدجتات أو إعدادات نافذة الويدجت، وكل نسخة تحفظ
  نوعها مستقلًا:
  - **الصلاة التالية فقط** — اسم الصلاة كبيرًا فوق المشهد، وشريط سفلي
    فيه العدّ التنازلي ووقت الأذان بخط ذهبي متوهّج.
  - **التالية وكل الصلوات** — نفس اللوحة والمشهد، مع بلاطات المواقيت
    الستة تحت، والصلاة التالية مميّزة بإطار ذهبي متوهّج.
  - بيانات حقيقية حيّة: الصلاة التالية، عدّ تنازلي من لحظة الأذان
    الفعلية، الأذان، واسم الموقع إن ضُبط.

### ✨ What's new (English)

- **Next-prayer widget in two variants** — same approved scene panel,
  background changing with the next prayer (Fajr, Sunrise, Dhuhr, Asr,
  Maghrib, Isha), chosen in the widget studio or the widget window's
  settings and saved per copy:
  - **Next prayer only** — large prayer name over the scene, bottom
    bar with live countdown and adhan time.
  - **Next + all prayers** — same panel and scene, plus glass tiles
    for all six times with the next one ringed in glowing gold.
  - Live real data throughout.

---

## [1.2.0] — 2026-12-23

إصدار كبير: المصحف المدني الكامل، تبويب ختمة مستقل، تنزيل الدروس وتشغيلها محليًا،
ويدجتات سطح مكتب بتصاميم مرسومة، ولمسات المرحلة الخامسة في كل التطبيق.

### ✨ الجديد

- **المصحف المدني ٦٠٤ صفحات** — قراءة بصفحتين متقابلتين (يمين ويسار كما في
  المصحف المطبوع) مع قلبة صفحة، وثيمات للخطة، وفهرس كامل بالسور والأجزاء.
- **تبويب «الختمة» مستقل** — تقويم الختمة ووتيرتها والختمات الجماعية والورد
  اليومي في تبويب رئيسي خاص بها، بدل دفنها داخل صفحات أخرى.
- **تنزيل الدروس وتشغيلها محليًا** — نزّل المحاضرة فيديو بالجودة التي تختارها
  أو صوتًا فقط بالصيغة التي تفضّلها، في مجلد تختاره أنت من
  الإعدادات ← التنزيلات، ثم شغّلها داخل رُكن دون اتصال. الدروس المنزّلة
  تحمل علامة واضحة في قائمة الدروس.
- **ويدجتات سطح المكتب** — استوديو ويدجتات كامل: الصلاة التالية بعدّ تنازلي
  حيّ، المواقيت، حلقة الورد، الأذكار، المسبحة، القبلة، التاريخ الهجري وغيرها،
  في نوافذ عائمة فوق سطح المكتب بمشاهد مرسومة (سماء غسق، هلال، أفق مساجد
  مضيء النوافذ، كثبان). كل نسخة بإعداداتها المستقلة: التصميم والمشهد والحجم
  والموضع، ومتزامنة مع بيانات التطبيق الحقيقية.
- **إعدادات إقامة لكل صلاة** — دقائق بعد الأذان أو وقت ثابت، لكل صلاة على
  حدة، وتظهر في المواقيت وبطاقة الصلاة التالية والويدجتات.
- **متابعة الصيام والإمساكية** — تسجيل صيام اليوم وسلسلته، وإمساكية شهرية
  قابلة للتصدير PDF.
- **بطاقة اليوم للمشاركة** — بطاقة مصممة بمواقيت اليوم والورد، تُحفظ صورةً
  للمشاركة.
- **تخصيص الرئيسية ونسخ احتياطي محلي** — رتّب بطاقات الصفحة الرئيسية كما
  تحب، واحفظ نسخة احتياطية من بياناتك في مجلد تختاره واستعدها منه.
- **تنقّل أنظف** — تبويبات رئيسية مركّزة: الرئيسية، المصحف، الأذكار (وفيها
  حصن المسلم)، الصلاة، الختمة، المكتبة (وفيها الدورات)، الإعدادات — مع
  بطاقات أذكار بمشاهد كاملة بلا فراغات.

### ⚠️ حدود صريحة في هذا الإصدار

- **رسم المصحف حاليًا بالخط العثماني المدمج.** حزمة خطوط صفحات QCF
  (الخط الصفحي المطابق للمصحف المدني حرفًا بحرف) لم تُضمّن بعد، بانتظار
  التحقق من شروط ترخيصها وتوزيعها؛ النص نفسه لم يُمسّ، والترقيم ٦٠٤ صفحات
  كما هو.
- **نسخة ويندوز تُبنى على GitHub Actions ولم تُجرَّب بعد كمستخدم على جهاز
  ويندوز حقيقي.** إن واجهت مشكلة فيها، افتح بلاغًا في المستودع.
- الملفات غير موقّعة رقميًا؛ قد يُظهر Windows SmartScreen تحذيرًا عند
  التشغيل الأول.

---

### ✨ What's new (English)

A major release: the complete Madani Mushaf, a dedicated Khatmah tab,
course downloads with local playback, illustrated desktop widgets, and
Stage 5 polish across the app.

- **604-page Madani Mushaf** — a two-page RTL spread with a page-turn,
  matching the printed mushaf's pagination, with plan themes and a full
  surah/juz index.
- **A dedicated Khatmah tab (الختمة)** — calendar, pace, group khatmahs
  and the daily wird in their own main tab.
- **Course downloads with local playback** — save a lecture as video at
  your chosen quality or audio-only in your chosen format, into a folder
  you pick in Settings → Downloads, then play it inside Rukn offline.
  Downloaded lessons are badged in the course list.
- **Desktop widgets** — a full widget studio: next prayer with a live
  countdown, prayer times, wird ring, adhkar, tasbih, qibla, Hijri date
  and more, as floating always-on-top windows with illustrated scenes
  (dusk sky, crescent, a mosque skyline with lit windows, dunes). Every
  copy keeps its own preset, scene, size and position, synced to the
  app's real data.
- **Per-prayer iqama settings** — minutes after adhan or a fixed time,
  per prayer, shown in the times list, the next-prayer card and widgets.
- **Fasting tracker and imsakiya** — log today's fast and its streak;
  a monthly imsakiya exportable as PDF.
- **Daily share card** — a designed card with today's times and wird,
  saved as an image to share.
- **Home customization and local backup** — arrange the home cards your
  way; back up your data to a folder you choose and restore from it.
- **Cleaner navigation** — focused main tabs: Home, Mushaf, Adhkar
  (including Hisn al-Muslim), Prayer, Khatmah, Library (including
  Courses), Settings — with full-scene adhkar cards and no empty voids.

### ⚠️ Honest limits in this release

- **The Mushaf currently renders with the bundled Uthmani font.** The
  QCF page-font pack (the page-exact Madani mushaf fonts) is not bundled
  yet, pending a check of its licensing and distribution terms; the
  Quranic text itself is untouched and the 604-page pagination stands.
- **The Windows build is produced on GitHub Actions and has not yet
  been user-tested on a real Windows machine.** If you hit a problem,
  please open an issue.
- Release files are not digitally signed; Windows SmartScreen may warn
  on first run.
