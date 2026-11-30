/* مزامنة بناء الويب إلى مجلد www الخاص بـ Capacitor.
 * قراءة فقط من شجرة التطبيق الأصلية — لا يعدّل أي ملف خارج mobile/.
 * الخطوات:
 *   1. ينسخ ../dist/renderer (بناء Vite الحالي) إلى mobile/www
 *   2. ينسخ ملفات resources/data/*.json إلى www/data (تعمل دون اتصال)
 *   3. ينسخ src/capacitor-bridge.js إلى www/capacitor-bridge.js
 *   4. يحقن وسم الجسر في www/index.html قبل حزمة التطبيق
 * الاستخدام: npm run sync-web   ثم   npx cap sync android
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.resolve(mobileRoot, '..');
const webBuild = path.join(sourceRoot, 'dist', 'renderer');
const dataDir = path.join(sourceRoot, 'resources', 'data');
const wwwDir = path.join(mobileRoot, 'www');

const DATASETS = ['quran', 'azkar', 'hisnmuslim', 'mp3quran', 'tafseerMouaser', 'radio', 'geo', 'seer', 'books', 'courses'];

function mustExist(p, label) {
    if (!fs.existsSync(p)) {
        console.error('مفقود: ' + label + ' ← ' + p);
        process.exit(1);
    }
}

mustExist(webBuild, 'بناء الويب (dist/renderer) — شغّل vite build من جذر التطبيق أولاً');
mustExist(dataDir, 'بيانات resources/data');

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.cpSync(webBuild, wwwDir, { recursive: true });

const wwwData = path.join(wwwDir, 'data');
fs.mkdirSync(wwwData, { recursive: true });
let dataBytes = 0;
for (const name of DATASETS) {
    const file = name === 'albitaqat_quran' ? null : path.join(dataDir, name + '.json');
    if (file) {
        mustExist(file, 'مجموعة البيانات ' + name);
        fs.copyFileSync(file, path.join(wwwData, name + '.json'));
        dataBytes += fs.statSync(file).size;
    }
}
/* albitaqat_quran يعيش في مجلد فرعي */
const cardsSrc = path.join(dataDir, 'albitaqat_quran', 'quran_cards.json');
mustExist(cardsSrc, 'بطاقات القرآن');
fs.mkdirSync(path.join(wwwData, 'albitaqat_quran'), { recursive: true });
fs.copyFileSync(cardsSrc, path.join(wwwData, 'albitaqat_quran', 'quran_cards.json'));
dataBytes += fs.statSync(cardsSrc).size;

/* الجسر */
const bridgeSrc = path.join(mobileRoot, 'src', 'capacitor-bridge.js');
mustExist(bridgeSrc, 'جسر الهاتف');
fs.copyFileSync(bridgeSrc, path.join(wwwDir, 'capacitor-bridge.js'));

/* الحقن قبل حزمة التطبيق مباشرة */
const indexPath = path.join(wwwDir, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
const anchor = '<script type="module" crossorigin src="./assets/';
if (!html.includes(anchor)) {
    console.error('لم أجد وسم حزمة التطبيق في www/index.html — توقف دون تعديل.');
    process.exit(1);
}
if (!html.includes('capacitor-bridge.js')) {
    html = html.replace(anchor, '<script src="./capacitor-bridge.js"></script>\n    <script type="module" crossorigin src="./assets/');
    fs.writeFileSync(indexPath, html);
}

const wwwBytes = (() => {
    let total = 0;
    const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else total += fs.statSync(p).size;
        }
    };
    walk(wwwDir);
    return total;
})();

console.log('تمت المزامنة:');
console.log('  www: ' + (wwwBytes / 1048576).toFixed(1) + ' MB (منها بيانات JSON: ' + (dataBytes / 1048576).toFixed(1) + ' MB)');
console.log('  الجسر: www/capacitor-bridge.js (محقون قبل الحزمة)');
