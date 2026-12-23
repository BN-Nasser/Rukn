# سجلّ التغييرات — Changelog

كل الإصدارات المهمة في رُكن موثّقة هنا، بالعربية أولًا ثم بالإنجليزية.
All notable changes to Rukn are documented here, Arabic first, then English.

---

## [1.2.1] — 2026-12-23

### ✨ الجديد

- **تصميمان فاخران لويدجت «الصلاة التالية»** — بدل التصميم السابق، صار
  للويدجت تصميمان مرسومان بالكامل بالكود (SVG/CSS، بلا صور جاهزة)
  تختار بينهما من استوديو الويدجتات أو من إعدادات نافذة الويدجت نفسها،
  وكل نسخة تحفظ تصميمها مستقلًا:
  - **محراب الليل** — قوس محراب مدبّب بإطار ذهبي مزدوج وهلال متوهّج،
    اسم الصلاة كبيرًا بجوار كبسولة زجاجية للعدّ التنازلي، شريط الأذان
    والإقامة، بقية المواقيت الخمسة في شريط زجاجي واحد، وأفق مسجد
    ونخيل عند الغسق في الأسفل مع «أذكارك ... نور لحياتك». كحلي عميق
    وذهبي، والحجم المقترح متوسط.
  - **حلقة الذهب** — دائرة كبيرة بحلقة ذهبية تحمل اسم الصلاة والعدّ
    التنازلي فوق زخرفة جيريه مرسومة، كبسولة زجاجية للأذان والإقامة،
    وبلاطات زجاجية لمواقيت اليوم الستة (التالية مميّزة بإطار ذهبي)
    فوق أفق مساجد. الحجم المقترح عريض.
  - كلا التصميمين ببيانات حقيقية حيّة: الصلاة التالية، عدّ تنازلي من
    لحظة الأذان الفعلية، الأذان، الإقامة المضبوطة لكل صلاة، بقية
    المواقيت، واسم الموقع إن ضُبط — ويعملان بمقاسات صغير ومتوسط
    وعريض دون قصّ أو فراغات.
- تبديل تصميم الويدجت من لوحة إعدادات نافذته يضبط حجم النافذة تلقائيًا
  على الحجم المقترح للتصميم.

### ✨ What's new (English)

- **Two premium next-prayer widget designs** — replacing the previous
  layout, drawn entirely in code (SVG/CSS, no raster assets), chosen in
  the widget studio or the widget window's own settings, saved per copy:
  - **Mihrab of the Night** — pointed mihrab arch in a double gold
    frame, glowing crescent, huge prayer name beside a glass countdown
    capsule, adhan/iqama bar, the other five times in one glass strip,
    and a dusk mosque-and-palms horizon with the tagline. Deep navy and
    gold; medium size recommended.
  - **Golden Ring** — a big gold-ringed circle carrying the prayer name
    and countdown over drawn girih line art, a glass adhan/iqama
    capsule, and glass tiles for all six times (the next one ringed in
    gold) over a mosque horizon. Wide size recommended.
  - Both run on live real data — next prayer, countdown from the actual
    adhan instant, adhan, per-prayer iqama, the other times, and the
    location name when set — at small, medium and wide sizes.
- Switching a widget's design from its window settings resizes the
  window to that design's recommended size.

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
