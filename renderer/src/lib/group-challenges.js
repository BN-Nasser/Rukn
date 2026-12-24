/* Group khatma challenges — a friendly race with a deadline, on top of
 * the existing local group khatmah (juz assignment in khatmah.js).
 * Local-first and honest: no server, no accounts. A challenge travels
 * between friends as a copyable code (RUKN-CH1.<base64url JSON>) that
 * anyone can paste back in; check-ins are recorded on this device.
 * Pure logic + injectable storage/clock for tests. */

export const CHALLENGES_KEY = 'rukn-challenges-v1';
export const CODE_PREFIX = 'RUKN-CH1.';

const text = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
const int = (v, min, max, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};
export const dayStr = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function makeId() {
    return `ch-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function normalizeChallenge(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = text(raw.name);
    if (!name) return null;
    const days = int(raw.days, 1, 365, 30);
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate || '') ? raw.startDate : dayStr();
    const members = (Array.isArray(raw.members) ? raw.members : [])
        .map((m) => {
            const memberName = text(m && m.name, 40);
            if (!memberName) return null;
            const checkins = {};
            if (m.checkins && typeof m.checkins === 'object' && !Array.isArray(m.checkins)) {
                for (const [k, v] of Object.entries(m.checkins)) {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) checkins[k] = int(v, 0, 604, 0);
                }
            }
            return { name: memberName, checkins };
        })
        .filter(Boolean)
        .slice(0, 50);
    return {
        id: text(raw.id, 40) || makeId(),
        name,
        days,
        dailyPages: int(raw.dailyPages, 1, 604, 20),
        startDate,
        members,
    };
}

export function createChallenge({ name, days = 30, dailyPages = 20, memberNames = [], now = new Date() } = {}) {
    return normalizeChallenge({
        id: makeId(), name, days, dailyPages,
        startDate: dayStr(now),
        members: memberNames.map((n) => ({ name: n, checkins: {} })),
    });
}

export function deadlineOf(challenge) {
    const start = new Date(`${challenge.startDate}T12:00:00`);
    start.setDate(start.getDate() + challenge.days - 1);
    return dayStr(start);
}

export function memberPages(member) {
    return Object.values(member.checkins || {}).reduce((a, b) => a + b, 0);
}

/* Leaderboard + pace: expected pages by today vs actual, per member. */
export function challengeStandings(challenge, now = new Date()) {
    const c = normalizeChallenge(challenge);
    if (!c) return null;
    const today = dayStr(now);
    const elapsed = Math.min(c.days, Math.max(1,
        Math.floor((new Date(`${today}T12:00:00`) - new Date(`${c.startDate}T12:00:00`)) / 86400000) + 1));
    const target = c.days * c.dailyPages;
    const expectedByNow = Math.min(target, elapsed * c.dailyPages);
    const rows = c.members.map((m) => {
        const pages = memberPages(m);
        return {
            name: m.name, pages,
            todayPages: m.checkins[today] || 0,
            pct: target ? Math.min(100, Math.round((pages / target) * 100)) : 0,
            delta: pages - expectedByNow, /* + ahead, − behind */
            finished: pages >= target,
        };
    }).sort((a, b) => b.pages - a.pages || a.name.localeCompare(b.name, 'ar'));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return {
        challenge: c, target, expectedByNow, elapsed,
        daysLeft: Math.max(0, c.days - elapsed),
        deadline: deadlineOf(c),
        ended: today > deadlineOf(c),
        rows,
        leader: rows[0] || null,
        groupPages: rows.reduce((a, r) => a + r.pages, 0),
    };
}

export function addMember(challenge, name) {
    const c = normalizeChallenge(challenge);
    const memberName = text(name, 40);
    if (!c || !memberName) return { challenge: c, error: 'اكتب اسم العضو أولاً' };
    if (c.members.some((m) => m.name === memberName)) return { challenge: c, error: 'العضو موجود أصلاً في التحدي' };
    return { challenge: { ...c, members: [...c.members, { name: memberName, checkins: {} }] }, error: '' };
}

/* Record today's pages for a member (additive, clamped to the mushaf). */
export function checkIn(challenge, memberName, pages, now = new Date()) {
    const c = normalizeChallenge(challenge);
    const n = int(pages, 0, 604, 0);
    if (!c || n <= 0) return { challenge: c, error: 'اكتب عدد صفحات أكبر من صفر' };
    const today = dayStr(now);
    let found = false;
    const members = c.members.map((m) => {
        if (m.name !== memberName) return m;
        found = true;
        return { ...m, checkins: { ...m.checkins, [today]: Math.min(604, (m.checkins[today] || 0) + n) } };
    });
    if (!found) return { challenge: c, error: 'العضو غير موجود في التحدي' };
    return { challenge: { ...c, members }, error: '' };
}

/* ---- share code (offline, copy/paste — no server involved) ---- */
function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(code) {
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

export function encodeChallenge(challenge) {
    const c = normalizeChallenge(challenge);
    return c ? CODE_PREFIX + toBase64Url(JSON.stringify(c)) : '';
}

export function decodeChallenge(code) {
    const raw = String(code || '').trim();
    if (!raw.startsWith(CODE_PREFIX)) return { challenge: null, error: 'الكود غير صحيح — لازم يبدأ بـ RUKN-CH1.' };
    try {
        const challenge = normalizeChallenge(JSON.parse(fromBase64Url(raw.slice(CODE_PREFIX.length))));
        return challenge ? { challenge, error: '' } : { challenge: null, error: 'الكود ناقص أو تالف' };
    } catch (_) {
        return { challenge: null, error: 'تعذر قراءة الكود — انسخه كاملاً وجرّب تاني' };
    }
}

/* ---- persistence ---- */
function store(storage) {
    if (storage) return storage;
    try { return globalThis.localStorage || null; } catch (_) { return null; }
}
export function loadChallenges(storage) {
    const st = store(storage);
    if (!st) return [];
    try {
        const parsed = JSON.parse(st.getItem(CHALLENGES_KEY) || '[]');
        return (Array.isArray(parsed) ? parsed : []).map(normalizeChallenge).filter(Boolean);
    } catch (_) { return []; }
}
export function saveChallenges(list, storage) {
    const clean = (Array.isArray(list) ? list : []).map(normalizeChallenge).filter(Boolean);
    const st = store(storage);
    if (st) { try { st.setItem(CHALLENGES_KEY, JSON.stringify(clean)); } catch (_) { /* quota */ } }
    return clean;
}
/* Insert or replace by id (importing an updated code refreshes standings). */
export function upsertChallenge(list, challenge) {
    const c = normalizeChallenge(challenge);
    if (!c) return list;
    const rest = (list || []).filter((x) => x.id !== c.id);
    return [c, ...rest];
}
