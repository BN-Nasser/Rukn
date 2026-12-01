# رُكن — نسخة الهاتف: التقييم والبناء الأول (Rukn 1.1.13، البند 8)

التاريخ: 2026-11-30. النطاق: `~/workspace/rukn/source/mobile/` فقط — لم يُعدَّل أي ملف
خارج هذا المجلد، ولم يُدفع أو يُنشر أي شيء.

## الخلاصة

- **بناء الويب نفسه قابل للعمل داخل WebView من حيث المبدأ** — لا يوجد أي
  `import ... from 'electron'` في `renderer/src`، وبناء Vite مستقل (`base: './'`،
  الهدف `chrome130`) وحجمه 5.1MB فقط.
- **لكنه لا يعمل كما هو**: `renderer/src/lib/bridge.js` يستدعي `window.altaqwaa`
  مباشرة دون أي بديل ويب، و`App.jsx` يستدعي `bridge.navigateBus.on(...)` و
  `bridge.updates.onAvailable(...)` دون حماية — عند غياب الجسر يُرمى خطأ متزامن
  ويتعطل التطبيق. لا يوجد بديل ويب في أي مكان.
- **الحل المُنفَّذ**: جسر هاتف `src/capacitor-bridge.js` يحاكي `window.altaqwaa`
  كاملاً (إعدادات + بيانات + صوت بالبث + تقويم هجري حقيقي)، ومشروع Capacitor 8.6.3
  كامل مع مشروع أندرويد مولَّد ومتزامن (`npx cap sync` ناجح).
- **لا يوجد APK بعد** — الآلة الافتراضية بلا Java وبلا Android SDK، و`gradlew`
  يفشل فوراً: `ERROR: JAVA_HOME is not set and no 'java' command could be found
  in your PATH.` تثبيت SDK ليس سريعاً ولا مضموناً هنا (JDK ‏~300MB + أدوات SDK +
  Gradle ‏~130MB)، فلم يُحاوَل؛ التفاصيل في «ما بقي».

## (أ) التقييم

### 1. هل يعمل بناء الويب في WebView؟ — نعم، بعد جسر؛ لا، كما هو

| الفحص | النتيجة |
|---|---|
| استيراد Electron مباشرة في العارض | صفر — `grep` على `renderer/src` لا يعثر على `from 'electron'` أو `require('electron')` |
| الوصول للعملية الرئيسية | حصرياً عبر `window.altaqwaa` (‏`electron/preload.cjs`، ‏`contextBridge`) |
| بناء Vite | `renderer/vite.config.mjs`: ‏`root: 'renderer'`، ‏`base: './'`، ‏`outDir: ../dist/renderer`، ‏`target: 'chrome130'` — مسارات نسبية، يعمل من `file://` أو `https://localhost` |
| حجم البناء | `dist/renderer` ‏5.1MB (حزمة JS ‏+ CSS + خطوط + ‏`pdfjs`) |
| ‏CSP في ‏`renderer/index.html` | ‏`default-src 'self'` — متوافق مع خادم Capacitor (`https://localhost`)؛ ‏`connect-src` يشمل ‏`https:` (بث الصوت يعمل)، و`frame-src` يشمل يوتيوب |
| نقطة الدخول | ‏`main.jsx` يعرض `<App/>` فقط؛ لا اعتماد على Node في بدء التشغيل |

### 2. جرد استدعاءات الجسر (‏`window.altaqwaa` ‏— ‏`preload.cjs` ‏+ ‏`bridge.js`)

‏~70 دالة. التصنيف حسب ما يحتاجه الهاتف:

**يعمل في الجسر الجديد (نُفّذ وفُحص):**
- ‏`settings.get/set/reset` — ‏`localStorage` (بدل ملف JSON في العملية الرئيسية)
- ‏`data(name)` — ‏`fetch('./data/<name>.json')` — 11 مجموعة (انظر الأحجام أدناه)
- ‏`calendar()` — هجري حقيقي عبر ‏`Intl.DateTimeFormat` بتقويم أم القرى
- ‏`network()` — ‏`navigator.onLine`
- ‏`bookmarks`, ‏`customContent`, ‏`hidden`, ‏`readerState` — ‏`localStorage`
- ‏`courses.userGet/userAddPerson/userAddCourse`, ‏`courses.progressGet/progressSet` — ‏`localStorage`
- ‏`audio.resolve` — يبني رابط ‏`https://serverXX.mp3quran.net/.../NNN.mp3` من ‏`mp3quran.json` (بث عبر الإنترنت)
- ‏`audio.localList` — ‏`{files: []}` (لا ملفات محلية بعد)
- ‏`win.*` — ‏no-op آمنة؛ ‏`setFullscreen/toggleFullscreen` تستعمل ‏Fullscreen API في المتصفح
- ‏`notify.on`, ‏`updates.onAvailable`, ‏`navigate.on`, ‏`courses.onAudioControl`, ‏`onDownloadProgress` — تُرجع دالة إلغاء اشتراك فارغة (لا تكسر ‏`useEffect`)
- ‏`copyText` — ‏`navigator.clipboard` مع بديل ‏`execCommand`
- ‏`openExternal`, ‏`website.open` — ‏`window.open(..., '_blank')`
- ‏`search` — ‏`{results: [], total: 0}` (آمن لصفحة البحث: تعرض «لا نتائج»)
- ‏`searchHistory/clearSearchHistory`, ‏`quiz`, ‏`popup.test`, ‏`widget.*`, ‏`system.*`, ‏`app.version/path`, ‏`version` — بدائل آمنة

**غير متاح بعد (يرفض بوعد برسالة عربية، أو يُرجع قيمة فارغة آمنة):**
- ‏`prayer()` — يُرجع ‏`null` (الصفحات تعالج ‏`null` كـ«لا بيانات») — **يحتاج حساب مواقيت
  (مكتبة ‏`adhan`، مستعملة أصلاً في نسخة سطح المكتب) + موقع الجهاز عبر ‏Geolocation API**
- ‏`library.*` و`search` الكامل — المكتبة ‏508MB (منها ‏`search.json` ‏280MB وحدها) لا يمكن
  تضمينها في ‏APK؛ تحتاج تنزيلاً عند الطلب مع فهرس خفيف، أو بحثاً عبر خادم
- ‏`audio.download/remove`, ‏`books.download/downloadMany/pickPdf/pickCover`,
  ‏`courses.download/downloadMany/stream`, ‏`downloadFile/openFile/saveFileDialog`,
  ‏`athan.import` — تحتاج ‏Capacitor Filesystem + منتقي ملفات + (للدورات) بديل ‏yt-dlp
  لأنه أداة سطح مكتب حصراً
- ‏`athan.list` — يُرجع ‏`[]` الآن؛ ملفات الأذان المضمّنة ‏`resources/audio/الأذان` (‏43MB)
  لم تُنسخ بعد (يمكن نسخها لاحقاً إلى ‏`www/audio/athan/`)
- ‏`updates.check` — يُرجع ‏`null` (تحديث التطبيق على الهاتف يكون عبر المتجر، لا GitHub)

**بروتوكولات ‏`altaqwaa://` الميتة على الهاتف** (يخدمها ‏`electron/window/protocol.mjs`
على سطح المكتب، ولا وجود لها في WebView):
- ‏`altaqwaa://books/...` و`altaqwaa://courses/...` و`altaqwaa://courses-dl/...`
  و`altaqwaa://courses-covers/...` — تُبنى في ‏`lib/books.js` و`lib/courses.js`.
  على الهاتف يجب استبدالها بمسارات ‏`https://localhost/...` أو ‏`Capacitor.convertFileSrc()`.

**واجهة سطح مكتب تحتاج إعادة عمل (خارج نطاق الجسر):**
- ‏`components/Titlebar.jsx` — أزرار تصغير/تكبير/إغلاق + يعرض التاريخ؛ على الهاتف
  يجب إخفاؤه (شريط نظام أندرويد يتولى ذلك).
- ‏`components/Sidebar.jsx` — شريط جانبي لسطح المكتب؛ الهاتف يحتاج تنقلاً سفلياً
  أو قائمة منسدلة + ‏CSS متجاوب (‏media queries).
- ‏`#‏/prayer-widget` — نافذة مصغرة لسطح المكتب؛ لا معنى لها على الهاتف.
- الإشعارات (الأذان وتذكير الورد) عند إغلاق التطبيق: تحتاج ‏Capacitor Local
  Notifications + خدمة خلفية، بدل ‏tray في ‏Electron.
- ‏`bridge.website.open/repair` (البند 4 في 1.1.13): معرّف في ‏`bridge.js` لكن بلا
  مستدعين في العارض بعد، و‏`preload.cjs` لا يعرّض ‏`website` أصلاً — الجسر الجديد
  يوفّر بديلاً جاهزاً (فتح في المتصفح).

### 3. أحجام الأصول دون اتصال (‏`resources/` ‏— المجموع ‏633MB)

| الأصل | الحجم | قرار الهاتف |
|---|---|---|
| ‏`dist/renderer` (بناء الويب) | 5.1MB | مضمّن في ‏`www` |
| ‏`resources/data` (‏11 JSON: قرآن 5.0MB، تفسير 5.9MB، ‏geo ‏6.5MB، سيرة 4.0MB، أذكار، حصن، راديو، كتب، دورات، بطاقات) | 24MB (‏23.2MB منسوخة) | **مضمّنة** في ‏`www/data` — تعمل دون اتصال |
| ‏`resources/fonts` | 1.3MB | مضمّنة أصلاً داخل ‏`dist/renderer/fonts` |
| ‏`resources/books-seed` | 2.7MB | غير منسوخة بعد (‏`books.seed()` يرجع ‏`{seeded:false}`) — تُنسخ لاحقاً |
| ‏`resources/courses-covers` / ‏`courses-avatars` | 8.1MB / ‏0.6MB | غير منسوخة بعد (صور أغلفة الدورات) — تُنسخ لاحقاً |
| ‏`resources/audio` (أذان ‏43MB + ‏AM/PM ‏29MB + سور ‏13MB + أذكار ‏3.3MB) | 88MB | **لا تُضمَّن** — البث عبر الإنترنت يعمل؛ التنزيل المحلي لاحقاً |
| ‏`resources/library` (‏`search.json` ‏280MB + فتاوى/خطب ‏89MB لكل منهما...) | 508MB | **لا تُضمَّن إطلاقاً** — تنزيل عند الطلب أو خادم بحث |

حجم ‏`www` الناتج: ‏**28.2MB** (‏5.1MB بناء + ‏23.2MB بيانات JSON). ‏APK المتوقع ‏~25–30MB
قبل التحسين (‏`aab` للمتجر أصغر).

## (ب) ما بُني — الملفات والتحقق

```
~/workspace/rukn/source/mobile/
├── package.json                  # rukn-mobile 1.1.13 — @capacitor/{core,cli,android} 8.6.3
├── package-lock.json
├── capacitor.config.json         # appId org.rukn.Rukn — appName Rukn — webDir www
├── .gitignore                    # node_modules, android/app/build, .gradle
├── src/capacitor-bridge.js       # جسر window.altaqwaa للهاتف (مصدر الحقيقة)
├── scripts/sync-web.mjs          # نسخ dist/renderer + data + الجسر إلى www (قابل لإعادة التشغيل)
├── www/                          # 28.2MB — بناء الويب + data/*.json + capacitor-bridge.js (محقون قبل الحزمة)
└── android/                      # مشروع أندرويد مولّد (Gradle) — applicationId org.rukn.Rukn
    └── app/src/main/assets/public/  # 29MB — نسخة متزامنة من www (npx cap sync ناجح)
```

**التحقق الفعلي (لا ادعاءات):**
1. ‏`npm install` في ‏`mobile/` فقط: ‏98 حزمة، ‏Capacitor ‏**8.6.3** (‏core/cli/android).
2. ‏`npx cap init Rukn org.rukn.Rukn --web-dir=www` + ‏`npx cap add android` — نجحا
   (‏`[success] android platform added!`)، و`npx cap sync android` نجح
   (‏`Sync finished`).
3. **اختبار الجسر بتشغيل حقيقي** (`node /tmp/shim-test.mjs` — بدائل ‏DOM‏/‏localStorage‏/‏fetch
   تقرأ من ‏`www/` الفعلي): كل الفحوص نجحت — الإعدادات (حفظ/قراءة)، ‏`data('quran')`
   ‏114 سورة، ‏`data('seer')`، التقويم ‏`{gregorian: "2026/11/30", hijri: "20 جمادى
   الآخرة 1448"}`، ‏`audio.resolve` ‏→ ‏`https://server11.mp3quran.net/hawashi/001.mp3`،
   البحث/المكتبة الفارغة الآمنة، الإشارات المرجعية، حالة القارئ، رفض التنزيلات
   برسائل عربية. **اكتُشف خلال الاختبار وأُصلح خطأ حقيقي**: أرقام ‏Intl العربية
   المشرقية (٢٠) كانت تفشل ‏`parseInt` فأرجع التاريخ الهجري فارغاً — أُضيفت دالة
   ‏`latinDigits()` وأُعيد الاختبار بنجاح.
4. **محاولة بناء ‏APK حقيقية**: ‏`./gradlew assembleDebug` فشل فوراً لسبب واحد موثّق:
   ‏`ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.`
   — لا Java ولا ‏Android SDK في الآلة الافتراضية (`java` غير موجود، ‏`ANDROID_HOME`
   فارغ، ‏`apt-cache` يعرض ‏`openjdk-17-jdk-headless 17.0.21` كمرشح غير مثبّت).
5. **لم يُفحص بعد**: إقلاع التطبيق فعلياً في محاكي/جهاز (يتطلب ‏SDK)، وعرض الواجهة
   على شاشة هاتف (يتطلب إعادة عمل ‏Titlebar/Sidebar).

**ملاحظات عن حالة البناء المنسوخ:**
- ‏`dist/renderer` مؤرخ ‏2026-11-29 19:13 — أي أنه **يسبق تغييرات 1.1.13 الجارية**
  (‏`package.json` يقول ‏1.1.13 لكن البناء أقدم). بعد انتهاء ‏1.1.13 أعد بناء الويب
  (`vite build` من جذر التطبيق) ثم ‏`npm run sync-web` في ‏`mobile/`.
- ‏`android/app/build.gradle`: ‏`versionCode 1` / ‏`versionName "1.0"` (افتراضي ‏Capacitor)
  — يجب مواءمتهما مع ‏1.1.13 قبل النشر. ‏SDK: ‏min 24، ‏target/compile ‏36.
- ‏`android/app/src/main/AndroidManifest.xml` يحمل إذن ‏`INTERNET` فقط — الأذونات
  الأخرى (الموقع، الإشعارات، التخزين) تُضاف لاحقاً حسب الحاجة.
- ملفات ‏`source/` المعدّلة التي يظهرها ‏`git status` (‏`electron/*`، ‏`renderer/*`،
  ‏`package.json`...) كانت معدّلة **قبل** بدء هذه المهمة من عمل ‏1.1.13 الجاري —
  هذه المهمة لم تعدّل أي ملف خارج ‏`mobile/`.

## (ج) ما بقي ولماذا

1. **‏APK** — محظور بغياب ‏JDK + ‏Android SDK في الآلة الافتراضية (الخطأ أعلاه).
2. **مواقيت الصلاة** — محظورة بغياب حساب فلكي في الجسر (تحتاج ‏`adhan` أو حساباً
   مدمجاً + ‏Geolocation)؛ الصفحة تعرض حالة «لا بيانات» حالياً دون كسر.
3. **المكتبة والبحث** — محظورة بحجم ‏508MB؛ تحتاج قرار منتج (تنزيل عند الطلب).
4. **التنزيلات (صوت/كتب/دورات)** — تحتاج ‏Capacitor Filesystem ‏+ منتقي ملفات.
5. **واجهة الهاتف** — ‏Titlebar/Sidebar غير متجاوبة؛ تحتاج تعديلاً في ‏`renderer/src`
   (خارج نطاق هذه المهمة — وصول للقراءة فقط).
6. **الإشعارات عند إغلاق التطبيق** — تحتاج ‏Local Notifications ‏+ خدمة خلفية.
7. **الدورات (يوتيوب)** — ‏yt-dlp أداة سطح مكتب؛ على الهاتف: تضمين مشغل ‏YouTube IFrame
   (‏CSP يسمح به أصلاً) أو ‏YouTube Android Player API.

## (د) الخطوات التالية بالضبط

**1. تثبيت أدوات أندرويد (على جهاز فيه صلاحيات، ‏~1GB تنزيل):**
```bash
sudo apt-get install -y openjdk-17-jdk-headless unzip
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME=$HOME/Android/Sdk
mkdir -p $ANDROID_HOME/cmdline-tools
# حمّل commandlinetools-linux من developer.android.com، وفكّه إلى $ANDROID_HOME/cmdline-tools/latest
yes | $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --licenses
$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0"
```

**2. بناء ‏APK (من ‏`mobile/`):**
```bash
npm run sync-web        # بعد أي vite build جديد
npx cap sync android
cd android && ./gradlew assembleDebug
# الناتج: android/app/build/outputs/apk/debug/app-debug.apk
```

**3. قبل النشر على ‏Google Play:**
- ‏`android/app/build.gradle`: ‏`versionCode` ‏11300+ و`versionName "1.1.13"` (أو ما يناسب).
- ‏`./gradlew bundleRelease` ‏+ توقيع بمفتاح رفع (‏keystore جديد — لا تستعمل مفاتيح
  سطح المكتب)؛ أيقونة ‏launcher الذهبية (‏`res/mipmap-*` ما زالت افتراضية)؛ شاشة
  البداية ‏(splash) من شعار ‏رُكن؛ سياسة خصوصية + قائمة متجر عربية؛ اختبار على
  جهاز حقيقي (محاكي ‏API 36): الإقلاع، القرآن، التفسير، الأذكار، التسبيح، البث.
- ‏iOS: يحتاج ‏macOS + ‏Xcode — ‏`npx cap add ios` غير ممكن من هذه الآلة
  الافتراضية (‏Linux)؛ ‏Capacitor يدعمها بالبنية نفسها، والجسر ‏JS يعمل كما هو،
  لكن ‏`Info.plist` يحتاج أذونات الموقع/الإشعارات واختباراً على ‏Mac.

## أوامر إعادة المزامنة

```bash
cd ~/workspace/rukn/source/mobile
npm run sync-web     # يعيد نسخ dist/renderer + data + الجسر إلى www
npx cap sync android # ينسخ www إلى android/app/src/main/assets/public
```

---

## بناء 1.1.16 — تطبيق الهاتف الكامل (Capacitor) — 2026-12-01

**الحالة:** الجسر الكامل + التهيئة + سير عمل GitHub Actions جاهزة؛ أول APK تجريبي (debug) يُبنى عبر Actions (لا keystore في هذه الجولة).

### ما تم
- **جسر كامل** `mobile/src/capacitor-bridge.js` (~2,250 سطر): يطبّق واجهة `window.altaqwaa` نفسها التي يعرّضها preload سطح المكتب، فيعمل عارض الويب دون أي تعديل:
  - **الصلاة:** حساب حقيقي عبر حزمة adhan (UMD) — نفس معادلات سطح المكتب (UmmAlQura افتراضياً، طهران ← NorthAmerica، فرنسا 12/12)؛ القبلة رياضيات خالصة؛ التقويم الهجري عبر Intl.
  - **المكتبة:** ملفات JSON مضغوطة gzip في `www/library/` (meta + 8 ملفات، 41 MB مضغوطة، 36,206 عنصراً) تُفك بـ DecompressionStream؛ قوائم وبحث وتصنيفات ومؤلفون ومرتبطون وأسئلة.
  - **التنزيلات:** عبر Filesystem (fetch + appendFile مجزّأ مع تقدّم) للكتب والصوتيات؛ مدير تنزيلات الكورسات بحالة حقيقية — حلقات يوتيوب تفشل فوراً برسالة عربية واضحة (لا yt-dlp على الهاتف) والبث يعمل.
  - **تسجيل الدخول:** Google عبر Supabase بـ PKCE + رابط عميق `org.rukn.Rukn://auth/callback` (يُفتح في متصفح النظام عبر Browser plugin)؛ المزامنة نفسها تعمل في WebView.
  - **التنبيهات:** مجدول خلفية (أذان + ورد + أذكار + كهف/ملك، ساعات هدوء 22:00–07:00، سماح 3/10 دقائق) عبر LocalNotifications + مؤقتات داخل التطبيق؛ التنبيهات الخلفية مغلقة افتراضياً (opt-in).
  - **التحديثات:** فحص mirror العام، تثبيت مباشر APK من الموقع، تجاهل دائم / تأجيل 24 ساعة.
  - **Drive:** قراءة الـ manifest العام (كتب المالك)؛ الربط/الرفع للمالك فقط (غير متاح على الهاتف حالياً).
  - **الإعدادات:** مرآة كاملة لافتراضيات سطح المكتب؛ `settings.set(key, value)` بصيغتها الثنائية.
- **تهيئة الهاتف** `mobile/src/mobile-shim.js`: إعادة كتابة روابط `altaqwaa://` (fetch + MutationObserver)، شريط تنقّل سفلي من روابط الشريط الجانبي + الشريط الجانبي كدرج، `window.open` ← Browser plugin، إعادة توجيه `#/prayer-widget` ← `#/prayer`، زر الرجوع في أندرويد.
- **تنسيق الهاتف** `mobile/src/mobile.css`: إخفاء شريط العنوان، درج جانبي، مشغّل عام فوق شريط التنقّل، أهداف لمس ≥44px، مدخلات 16px، التفاف شريط أدوات PDF.
- **sync-web أعيدت كتابته** `mobile/scripts/sync-web.mjs`: ينسخ بناء Vite + 11 مجموعة بيانات + المكتبة مضغوطة + أغلفة/صور الكورسات + الكتب المبدئية (+ index.json لكل كتاب) + حزمة adhan + 8 أصوات أذان + صوتيات الأذكار؛ يحقن adhan + الجسر + التهيئة + CSS في index.html قبل حزمة التطبيق. حجم www/ ≈ **126 MB** (المكتبة 41 + البيانات 23 + الصوت 46 + الأغلفة 9 + الباقي).
  - **ملاحظة:** ملفات `resources/audio/001.mp3, 002.mp3, AM.mp3, PM.mp3` (42 MB) **لا** تُنسخ — لا شيء في العارض أو main يشير إليها (تم التحقق بـ grep في 2026-12-01).
- **الحزمة:** `mobile/package.json` أضاف 7 إضافات Capacitor 8 (`filesystem`, `geolocation`, `local-notifications`, `app`, `browser`, `share`)؛ `build.gradle`: versionCode **11600** / versionName **1.1.16**؛ `AndroidManifest`: أذونات الموقع + POST_NOTIFICATIONS + رابط عميق `org.rukn.Rukn://auth/callback`.
- **سير العمل** `.github/workflows/android.yml`: وظيفة `fetch-library` (LFS مرة واحدة ← artifact) + بناء (Node 22، Vite build، اختبارات الجسر، sync-web، cap sync، نسخ صوت الأذان الافتراضي إلى `res/raw/athan_default.mp3`، JDK 21، **تثبيت SDK يدوياً عبر cmdline-tools — لا setup-android@v3** لأنه يفشل بـ 'Failed to find package tools' كما في TunegetPlus)، ثم `./gradlew assembleDebug` ورفع الـ APK (احتفاظ 30 يوماً).
- **الاختبارات** `test/mobile-bridge-1-1-16.test.mjs`: **19/19** تمر محلياً (Node 24) — الإعدادات، الصلاة للقاهرة 2026-12-01 مقابل lib adhan الحقيقية، القبلة ≈136.5°، المكتبة (gz + fallback JSON عادي)، PKCE، مقارنة الإصدارات، مدير التنزيلات (فشل يوتيوب + إعادة المحاولة)، المجدول (10 أحداث أذان/يومين)، البحث، الأسئلة، جولة العلامات/المخفي/المحتوى المخصص/حالة القارئ.

### ما زال ناقصاً قبل إصدار موقّع
- **keystore** (خطوة المالك لمرة واحدة) + وظيفة release موقّعة.
- **Supabase:** إضافة `org.rukn.Rukn://auth/callback` إلى Redirect URLs في لوحة التحكم (وإلا فشل تسجيل Google على الهاتف برسالة عربية؛ وضع الضيف يعمل).
- **رابط APK المباشر** على الموقع (زر الهاتف حالياً «قريباً»).
- **اختبار على جهاز حقيقي** (Samsung المالك): التثبيت، الصلاة/الأذان، المكتبة، الكورسات (بث)، الأذكار/التسبيح، المزامنة بحساب Google نفسه.
- **ملاحظات معروفة:** تنزيل حلقات يوتيوب غير متاح على الهاتف (بث فقط)؛ تطبيق Google OAuth ما زال في وضع Testing (حساب المالك فقط)؛ الأيقونة وsplash ما زالا افتراضيين؛ لا iOS في هذه الجولة.
