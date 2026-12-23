# ربط Rukn بـ Snap و FlatHub و APT — خطوة بخطوة (بالراحة)

الفكرة كلها في سطر واحد:
**أنت تحدّث على GitHub بس، وGitHub يوزّع التحديث على التلاتة لوحده.**

الطريقة: كل تحديث تعمله Tag زي `v1.1.4`، وملف `.github/workflows/release.yml`
الموجود في الريبو يبني لينكس وويندوز وSnap وFlatpak، وينشرهم.
الـ APT (PPA) هو الوحيد اللي محتاج خطوة زيادة من جهازك، لأن Launchpad
بيحتاج توقيع بمفتاحك الخاص.

اللي تحت ده بيتعمل **مرة واحدة بس**. بعدها كل تحديث = Tag وبس.

---

## 0. اللي خلص خلاص (متعيدوش)

- الريبو على GitHub: https://github.com/BN-Nasser/Rukn
- الـ Release v1.1.3 منشور، والموقع شغال: https://bn-nasser.github.io/Rukn/
- ملف الأتمتة `.github/workflows/release.yml` موجود في الريبو.
- ملفات الحزم جاهزة في الريبو: `debian/` للـ APT، و`flatpak/org.rukn.Rukn.yml` للـ Flatpak.
- ملف `PUBLISHING.md` فيه حالة كل متجر والأوامر.

---

## 1. Snap Store — مرة واحدة

### الخطوة 1: اعمل حساب Ubuntu One
- افتح https://login.ubuntu.com واعمل حساب (مجاني).
- ده نفس الحساب اللي هتدخل بيه متجر Snap.

### الخطوة 2: سجّل اسم البرنامج
في التيرمينال على جهازك:
```bash
snapcraft login
snapcraft register rukn
```
- الاسم `rukn` لازم يكون فاضي ومتسجلش قبل كده. لو اتاخد، جرّب اسم تاني
  وقول لنا نغيّره في الريبو.
- التسجيل مرة واحدة بس، والاسم مبيتغيرش بعدها.

### الخطوة 3: حط سر المتجر في GitHub
```bash
snapcraft export-login --snaps rukn --channels stable -
```
- الأمر ده هيطلع لك كلمة سر طويلة (توكن). انسخها كلها.
- افتح الريبو على GitHub ← Settings ← Secrets and variables ← Actions ← New repository secret.
- الاسم لازم يكون بالظبط: `SNAPCRAFT_STORE_CREDENTIALS`
- والصق التوكن في الخانة، واحفظ.

### بعد كده (تلقائي)
- أي Tag جديد: GitHub يبني الـ Snap، وينشره على قناة `stable` لوحده.
- المستخدم يثبّت بالأمر:
```bash
sudo snap install rukn
```

---

## 2. APT / Launchpad PPA — مرة واحدة + خطوة صغيرة كل تحديث

### الخطوة 1: الـ PPA موجود خلاص
- أنت عملت الـ PPA والمفتاح GPG وفعّلته على Launchpad.
- اسم الـ PPA هو **`ppa:bn-nasser/apps`** (أكّده MOHAMED 2026-11-28).
  أمر التثبيت بقى جاهز ومتسجّل في كل حتة.

### الخطوة 2: كل تحديث، من جهازك أنت (مش من GitHub)
Launchpad بيبني الحزمة على سيرفراته، ومحتاج توقيع بمفتاحك الخاص،
فالخطوة دي لازم تتعمل من جهازك، مش تلقائي من GitHub:
```bash
cd Rukn
./scripts/ppa-upload.sh
```
- السكربت ده موجود في الريبو. هو بيجهّز حزمة المصدر ويرفعها بـ `dput`.
- أول مرة هيطلب كلمة سر المفتاح GPG بتاعك. اكتبها.
- بعد الرفع، Launchpad يبني الحزمة لوحده (بياخد شوية وقت)، وبعدها
  تظهر في الـ PPA.

### بعد كده (للمستخدم)
```bash
sudo add-apt-repository ppa:bn-nasser/apps
sudo apt update
sudo apt install rukn
```

يتكتب مرة واحدة بس على جهاز كل مستخدم — بعدها أي تحديث جديد يوصله
تلقائياً مع تحديثات جهازه.

---

## 3. FlatHub (Flatpak) — مرة واحدة

### الخطوة 1: جهّز ملفين ناقصين
الملف الأساسي `flatpak/org.rukn.Rukn.yml` موجود في الريبو، بس ناقص:
1. ملف `generated-sources.json` — بيتعمل بأداة `flatpak-builder` من نفس الملف.
2. ملف AppStream metainfo — وصف البرنامج والأيقونة والصور للمتجر.

### الخطوة 2: جرّب البناء على جهازك
```bash
flatpak-builder --install-deps-from=flathub build-dir flatpak/org.rukn.Rukn.yml
flatpak-builder --run build-dir flatpak/org.rukn.Rukn.yml rukn
```
- لو البناء نجح، يبقى الملف سليم.

### الخطوة 3: ابعت طلب لـ Flathub
- اعمل Fork لريبو https://github.com/flathub/flathub
- حط ملفات `flatpak/` بتاعتنا في مجلد جديد باسم `org.rukn.Rukn`
- افتح Pull Request من حسابك.
- فريق Flathub بيراجع (ممكن يطلب تعديلات صغيرة)، وبعد القبول البرنامج
  يظهر على https://flathub.org/apps/org.rukn.Rukn

### بعد كده (تلقائي)
- أي Tag جديد على GitHub: الـ workflow بيبني ملف `.flatpak` ويرفقه
  مع الـ Release.
- المستخدم يثبّت بالأمر (بعد قبول Flathub):
```bash
flatpak install flathub org.rukn.Rukn
```

---

## التحديث بعد كده — كل مرة (نفس الخطوات التلاتة)

```
1) غيّر رقم النسخة في package.json (مثلا 1.1.3 ← 1.1.4)
2) git add .  +  git commit  +  git push origin main
3) git tag v1.1.4  +  git push origin v1.1.4
```

اللي هيحصل لوحده بعد الـ Tag:
- GitHub Actions يبني AppImage و .deb و Windows Portable و Snap و Flatpak.
- يعمل GitHub Release ويرفق الملفات.
- ينشر الـ Snap على متجر Snap (لو سر المتجر محطوط — الخطوة 1).
- يبني ملف Flatpak ويرفقه مع الـ Release.
- الموقع https://bn-nasser.github.io/Rukn/ يتحدّث لوحده.

والخطوة اليدوية الوحيدة اللي بتفضل:
- الـ APT: شغّل `./scripts/ppa-upload.sh` من جهازك بعد كل Tag.

---

## جدول الحالة (2026-11-28)

| المتجر | الحالة | اللي ناقص منك |
|---|---|---|
| Snap Store | البناء جاهز، النشر واقف | حساب Ubuntu One + تسجيل `rukn` + سر `SNAPCRAFT_STORE_CREDENTIALS` |
| APT / PPA | الحزمة جاهزة، الرفع واقف | تشغيل `ppa-upload.sh` من جهازك (الاسم `ppa:bn-nasser/apps` بقى متسجّل) |
| FlatHub | الملف جاهز، التقديم واقف | ملفين ناقصين + تجربة بناء + Pull Request من حسابك |
| GitHub Release | شغال | ولا حاجة — Tag وبس |
| الموقع | شغال | ولا حاجة |
