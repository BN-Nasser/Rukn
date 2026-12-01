/* Rukn 1.1.17 — قسم الحديث: تنزيل مجموعات الحديث عند الطلب وتخزينها
 * دون اتصال (IndexedDB). النصوص من مجموعة بيانات hadith-api المفتوحة
 * (jsDelivr) — لا تُحفظ أي نسخة في المستودع؛ المجموعات الكاملة (5–9
 * ميغابايت لكل كتاب) أكبر من أن تُضمّن في التطبيق. الأربعون النووية
 * مضمّنة أصلًا في resources/data/hadith.json وتعمل دون تنزيل. */

const DB_NAME = 'rukn-hadith';
const STORE = 'editions';

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB غير متاح'));
            return;
        }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) {
                req.result.createObjectStore(STORE);
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('تعذر فتح قاعدة البيانات'));
    });
}

function tx(db, mode) {
    return db.transaction(STORE, mode).objectStore(STORE);
}

export async function getCachedEdition(editionId) {
    try {
        const db = await openDb();
        return await new Promise((resolve, reject) => {
            const req = tx(db, 'readonly').get(String(editionId));
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error || new Error('تعذر القراءة'));
        });
    } catch (_) {
        return null;
    }
}

export async function saveEdition(editionId, data) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
        const req = tx(db, 'readwrite').put(
            { edition: String(editionId), downloadedAt: new Date().toISOString(), data },
            String(editionId));
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error || new Error('تعذر الحفظ'));
    });
}

/* إخلاء مساحة: يحذف النسخة المحمّلة فقط — الكتاب يبقى في القائمة
 * ويمكن إعادة تنزيله في أي وقت (لا يُحذف أي محتوى من التطبيق). */
export async function removeEdition(editionId) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
        const req = tx(db, 'readwrite').delete(String(editionId));
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error || new Error('تعذر الحذف'));
    });
}

/* التنزيل من الشبكة ثم التخزين. `onProgress` يُستدعى أثناء التحميل
 * (إن توفر طول المحتوى). */
export async function fetchEdition(book, onProgress) {
    if (!book || !book.editionUrl) throw new Error('هذا الكتاب بلا نسخة رقمية قابلة للتنزيل');
    const res = await fetch(book.editionUrl);
    if (!res.ok) throw new Error('تعذر تنزيل الكتاب — تحقق من الاتصال');
    const total = Number(res.headers.get('content-length') || 0);
    if (!res.body || !onProgress) {
        const data = await res.json();
        await saveEdition(book.edition, data);
        return data;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        if (total > 0) onProgress(Math.round((loaded / total) * 100));
    }
    const blob = new Blob(chunks);
    const data = JSON.parse(await blob.text());
    await saveEdition(book.edition, data);
    return data;
}
