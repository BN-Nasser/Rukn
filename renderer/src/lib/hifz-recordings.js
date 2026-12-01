// Self-recordings for Hifz (الحفظ) — IndexedDB storage for the audio
// bytes. Works on desktop (Electron) and mobile (Capacitor WebView);
// localStorage is far too small for audio, so blobs live here while
// only the metadata lives in the hifz state (lib/hifz.js).
// No AI, no scoring, no upload: the user records himself, plays it
// back, and compares it side-by-side with the reciter — he evaluates
// himself. Recordings are hidden, never deleted (NO-DELETE RULE).

const DB_NAME = 'rukn-hifz-db';
const STORE = 'recordings';

export function recordingSupported() {
    try {
        return typeof navigator !== 'undefined'
            && Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
            && typeof window !== 'undefined'
            && typeof window.MediaRecorder !== 'undefined';
    } catch (_) {
        return false;
    }
}

export function preferredMime() {
    try {
        const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', ''];
        for (const t of types) {
            if (!t) return '';
            if (window.MediaRecorder.isTypeSupported(t)) return t;
        }
    } catch (_) { /* ignore */ }
    return '';
}

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('indexeddb-unavailable'));
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('indexeddb-open-failed'));
    });
}

export async function saveRecordingBlob(id, blob) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(blob, String(id));
        tx.oncomplete = () => { try { db.close(); } catch (_) {} resolve(true); };
        tx.onerror = () => reject(tx.error || new Error('indexeddb-save-failed'));
    });
}

export async function getRecordingBlob(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(String(id));
        req.onsuccess = () => { try { db.close(); } catch (_) {} resolve(req.result || null); };
        req.onerror = () => reject(req.error || new Error('indexeddb-read-failed'));
    });
}

/* Blob URL for an <audio> element. Callers revoke it when done. */
export async function recordingUrl(id) {
    const blob = await getRecordingBlob(id);
    if (!blob) return null;
    try { return URL.createObjectURL(blob); } catch (_) { return null; }
}
