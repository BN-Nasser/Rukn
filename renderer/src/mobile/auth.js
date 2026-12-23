/* Local profile + PIN lock. Everything stays on the device: the PIN is stored only as
 * a salted PBKDF2 hash, there is no account and no server. */
const KEY = 'rukn.profile.v1';
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin, saltB64, iter = 150000) {
    const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: iter }, key, 256);
    return b64(bits);
}
export function getProfile() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } }
function put(p) { localStorage.setItem(KEY, JSON.stringify(p)); return p; }

export async function createProfile({ name, pin, biometric = false }) {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    return put({ v: 1, name: String(name || '').trim().slice(0, 40), salt, hash: await derive(pin, salt), iter: 150000, biometric: Boolean(biometric), lockOnResume: true, createdAt: Date.now(), fails: 0, lockedUntil: 0 });
}
export async function verifyPin(pin) {
    const p = getProfile();
    if (!p) return { ok: false, error: 'no_profile' };
    if (p.lockedUntil && Date.now() < p.lockedUntil) return { ok: false, error: 'wait', waitMs: p.lockedUntil - Date.now() };
    const h = await derive(pin, p.salt, p.iter || 150000);
    if (h === p.hash) { put({ ...p, fails: 0, lockedUntil: 0 }); return { ok: true }; }
    const fails = (p.fails || 0) + 1;
    /* slow down guessing: 5 wrong tries -> 30 s, then 60 s, doubling */
    const lockedUntil = fails >= 5 ? Date.now() + 30000 * Math.pow(2, Math.floor((fails - 5) / 5)) : 0;
    put({ ...p, fails, lockedUntil });
    return { ok: false, error: 'wrong', triesLeft: Math.max(0, 5 - (fails % 5 || 5)), waitMs: lockedUntil ? lockedUntil - Date.now() : 0 };
}
export async function changePin(oldPin, newPin) {
    const r = await verifyPin(oldPin);
    if (!r.ok) return r;
    const p = getProfile();
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    put({ ...p, salt, hash: await derive(newPin, salt), iter: 150000 });
    return { ok: true };
}
export function updateProfile(patch) { const p = getProfile(); return p ? put({ ...p, ...patch }) : null; }
export function removeProfile() { localStorage.removeItem(KEY); }
