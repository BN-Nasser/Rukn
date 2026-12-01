// Challenges + private friends/family leaderboard (Rukn 1.1.17).
// Pure logic + localStorage persistence, shared by desktop and mobile.
// Follows the safeStorage + JSON pattern of khatmah.js.
//
// A challenge is a reading goal shared with people the user names
// himself (family / friends). It builds on the group khatmah pattern:
// local-first, no server, shareable as JSON the user sends himself
// (same export/import flow as exportGroupJSON / parseGroupJSON).
//
// PRIVACY: the leaderboard is PRIVATE by design — members are only the
// people the user adds by name, and the data never leaves this device
// except (a) in a JSON export the user copies/sends himself, or (b) in
// the user's own Supabase snapshot (his own devices only, same as the
// khatmah). There is no public board, no discovery, no server ranking.
//
// The owner's own progress is NOT typed in: it is computed automatically
// from the habits reading log over the challenge window. Other members'
// progress is entered by the owner (or imported from their JSON export).
//
// Challenge shape:
//   { id, name, kind: 'daily'|'total', unit: 'pages'|'ayahs'|'minutes',
//     amount, durationDays, startDate, endDate,
//     members: [{ id, name, isMe }],
//     progress: { memberId: { pages, ayahs, minutes } },  // non-me members only
//     hidden: false, createdAt, updatedAt }
// kind 'daily': read `amount` per day for `durationDays` days.
// kind 'total': read `amount` in total by `endDate`.

import { todayStr as habitsTodayStr } from './habits.js';

export const STORAGE_KEY = 'rukn-challenges-v1';
export const CHALLENGES_UPDATED_KEY = 'rukn-challenges-updated-v1';

export const CHALLENGE_KINDS = [
    { id: 'daily', label: 'يومي' },
    { id: 'total', label: 'إجمالي' },
];
export const CHALLENGE_UNITS = [
    { id: 'pages', label: 'صفحات', max: 604 },
    { id: 'ayahs', label: 'آيات', max: 6236 },
    { id: 'minutes', label: 'دقائق', max: 1440 },
];
export const MAX_CHALLENGES = 50;
export const MAX_MEMBERS = 30;
export const MAX_NAME_CHARS = 60;
export const MAX_PROGRESS_VALUE = 1000000;

export function todayStr(date = new Date()) {
    return habitsTodayStr(date);
}

function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function clampInt(n, min, max, fallback) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(v)));
}

function validDateStr(v) {
    if (typeof v !== 'string') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const d = new Date(`${v}T12:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    return todayStr(d) === v ? v : null;
}

function addDays(dateStr, n) {
    const d = new Date(`${dateStr}T12:00:00`);
    d.setDate(d.getDate() + n);
    return todayStr(d);
}

function cleanUnit(v) {
    return CHALLENGE_UNITS.some((u) => u.id === v) ? v : 'pages';
}

function cleanProgress(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {
        pages: clampInt(raw.pages, 0, MAX_PROGRESS_VALUE, 0),
        ayahs: clampInt(raw.ayahs, 0, MAX_PROGRESS_VALUE, 0),
        minutes: clampInt(raw.minutes, 0, MAX_PROGRESS_VALUE, 0),
    };
    if (!out.pages && !out.ayahs && !out.minutes) return null;
    return out;
}

/* --- state --- */

export function emptyChallenges() {
    return { challenges: [], updatedAt: 0 };
}

function sanitizeChallenge(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const kind = raw.kind === 'total' ? 'total' : 'daily';
    const unit = cleanUnit(raw.unit);
    const unitMax = (CHALLENGE_UNITS.find((u) => u.id === unit) || {}).max || 604;
    const durationDays = clampInt(raw.durationDays, 1, 365, 7);
    const startDate = validDateStr(raw.startDate) || todayStr();
    const endDate = validDateStr(raw.endDate) || addDays(startDate, durationDays - 1);
    const members = [];
    const seenIds = new Set();
    let hasMe = false;
    for (const m of Array.isArray(raw.members) ? raw.members : []) {
        if (!m || typeof m !== 'object' || typeof m.name !== 'string' || !m.name.trim()) continue;
        if (seenIds.has(m.id)) continue;
        const id = typeof m.id === 'string' && m.id ? m.id : makeId('m');
        seenIds.add(id);
        const isMe = Boolean(m.isMe) && !hasMe;
        if (isMe) hasMe = true;
        members.push({ id, name: m.name.trim().slice(0, MAX_NAME_CHARS), isMe });
        if (members.length >= MAX_MEMBERS) break;
    }
    if (!members.length) members.push({ id: makeId('m'), name: 'أنا', isMe: true });
    const progress = {};
    if (raw.progress && typeof raw.progress === 'object') {
        for (const [mid, p] of Object.entries(raw.progress)) {
            if (!seenIds.has(mid)) continue;
            const clean = cleanProgress(p);
            if (clean) progress[mid] = clean;
        }
    }
    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('c'),
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, MAX_NAME_CHARS) : 'تحدي قراءة',
        kind,
        unit,
        amount: clampInt(raw.amount, 1, unitMax, 10),
        durationDays,
        startDate,
        endDate,
        members,
        progress,
        hidden: Boolean(raw.hidden),
        createdAt: Number(raw.createdAt) || Date.now(),
        updatedAt: Number(raw.updatedAt) || 0,
    };
}

export function normalizeChallenges(raw) {
    const out = emptyChallenges();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    out.updatedAt = Number(raw.updatedAt) || 0;
    if (!Array.isArray(raw.challenges)) return out;
    const seen = new Set();
    for (const c of raw.challenges) {
        const clean = sanitizeChallenge(c);
        if (!clean || seen.has(clean.id)) continue;
        seen.add(clean.id);
        out.challenges.push(clean);
        if (out.challenges.length >= MAX_CHALLENGES) break;
    }
    return out;
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

export function loadChallenges() {
    const store = safeStorage();
    if (!store) return emptyChallenges();
    let raw;
    try { raw = store.getItem(STORAGE_KEY); } catch (_) { return emptyChallenges(); }
    if (!raw) return emptyChallenges();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyChallenges(); }
    try { return normalizeChallenges(parsed); } catch (_) { return emptyChallenges(); }
}

export function loadChallengesUpdatedAt() {
    const store = safeStorage();
    if (!store) return 0;
    try { return Number(store.getItem(CHALLENGES_UPDATED_KEY)) || 0; } catch (_) { return 0; }
}

export function saveChallenges(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        const clean = normalizeChallenges(state);
        clean.updatedAt = Date.now();
        store.setItem(STORAGE_KEY, JSON.stringify(clean));
        try { store.setItem(CHALLENGES_UPDATED_KEY, String(clean.updatedAt)); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}

/* --- creation / members --- */

/* Pure: create a challenge and append it to the state. Returns new state. */
export function createChallenge(state, { name, kind, unit, amount, durationDays, startDate } = {}) {
    const s = normalizeChallenges(state);
    const start = validDateStr(startDate) || todayStr();
    const duration = clampInt(durationDays, 1, 365, 7);
    const challenge = sanitizeChallenge({
        id: makeId('c'),
        name,
        kind: kind === 'total' ? 'total' : 'daily',
        unit: cleanUnit(unit),
        amount,
        durationDays: duration,
        startDate: start,
        endDate: addDays(start, duration - 1),
        members: [{ id: makeId('m'), name: 'أنا', isMe: true }],
        progress: {},
        hidden: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
    });
    return { ...s, challenges: [challenge, ...s.challenges].slice(0, MAX_CHALLENGES), updatedAt: Date.now() };
}

/* Pure: add a named member (family / friend) to a challenge. */
export function addMember(state, challengeId, name) {
    const s = normalizeChallenges(state);
    const clean = String(name || '').trim().slice(0, MAX_NAME_CHARS);
    if (!clean) return s;
    const challenges = s.challenges.map((c) => {
        if (c.id !== challengeId || c.members.length >= MAX_MEMBERS) return c;
        if (c.members.some((m) => m.name === clean)) return c;
        return { ...c, members: [...c.members, { id: makeId('m'), name: clean, isMe: false }], updatedAt: Date.now() };
    });
    return { ...s, challenges, updatedAt: Date.now() };
}

/* Pure: remove a member (not "me"). Same precedent as unassignJuz in the
 * group khatmah: group membership is user-managed, not app content. */
export function removeMember(state, challengeId, memberId) {
    const s = normalizeChallenges(state);
    const challenges = s.challenges.map((c) => {
        if (c.id !== challengeId) return c;
        const member = c.members.find((m) => m.id === memberId);
        if (!member || member.isMe) return c;
        const progress = { ...c.progress };
        delete progress[memberId];
        return { ...c, members: c.members.filter((m) => m.id !== memberId), progress, updatedAt: Date.now() };
    });
    return { ...s, challenges, updatedAt: Date.now() };
}

/* Pure: set a (non-me) member's total progress in the challenge window. */
export function setMemberProgress(state, challengeId, memberId, { pages = 0, ayahs = 0, minutes = 0 } = {}) {
    const s = normalizeChallenges(state);
    const challenges = s.challenges.map((c) => {
        if (c.id !== challengeId) return c;
        const member = c.members.find((m) => m.id === memberId);
        if (!member || member.isMe) return c;
        const clean = cleanProgress({ pages, ayahs, minutes });
        const progress = { ...c.progress };
        if (clean) progress[memberId] = clean;
        else delete progress[memberId];
        return { ...c, progress, updatedAt: Date.now() };
    });
    return { ...s, challenges, updatedAt: Date.now() };
}

/* Pure: hide / unhide a whole challenge (NO-DELETE RULE: hide, never delete). */
export function setChallengeHidden(state, challengeId, hidden) {
    const s = normalizeChallenges(state);
    const challenges = s.challenges.map((c) => (c.id === challengeId ? { ...c, hidden: Boolean(hidden), updatedAt: Date.now() } : c));
    return { ...s, challenges, updatedAt: Date.now() };
}

export function listChallenges(state, { includeHidden = false } = {}) {
    const s = normalizeChallenges(state);
    return s.challenges.filter((c) => includeHidden || !c.hidden);
}

export function listHiddenChallenges(state) {
    return normalizeChallenges(state).challenges.filter((c) => c.hidden);
}

/* --- progress + leaderboard --- */

/* The target total for one member: daily amount × days, or the total amount. */
export function targetTotal(challenge) {
    const c = sanitizeChallenge(challenge);
    if (!c) return 0;
    return c.kind === 'daily' ? c.amount * c.durationDays : c.amount;
}

/* Owner's total in the challenge unit, summed from the habits log over
 * [startDate, endDate]. Pure — the log is passed in, never read here. */
export function ownerTotalInWindow(challenge, habitsLog) {
    const c = sanitizeChallenge(challenge);
    if (!c) return 0;
    let total = 0;
    if (!habitsLog || typeof habitsLog !== 'object') return 0;
    for (const d of Object.keys(habitsLog)) {
        if (d < c.startDate || d > c.endDate) continue;
        const day = habitsLog[d];
        if (!day || typeof day !== 'object') continue;
        total += Math.max(0, Math.floor(Number(day[c.unit]) || 0));
    }
    return total;
}

/* One member's total in the challenge unit (owner: from the habits log;
 * others: from the stored progress). */
export function memberTotal(challenge, member, habitsLog) {
    const c = sanitizeChallenge(challenge);
    if (!c || !member) return 0;
    if (member.isMe) return ownerTotalInWindow(c, habitsLog);
    const p = (c.progress && c.progress[member.id]) || null;
    return p ? Math.max(0, Math.floor(Number(p[c.unit]) || 0)) : 0;
}

/* Is the challenge still running, upcoming, or finished? */
export function challengeStatus(challenge, today = todayStr()) {
    const c = sanitizeChallenge(challenge);
    if (!c) return 'ended';
    if (today < c.startDate) return 'upcoming';
    if (today > c.endDate) return 'ended';
    return 'active';
}

/* Private leaderboard: members ranked by total read in the window.
 * Returns [{ member, total, target, pct, rank, isMe, auto }] — auto is
 * true for the owner (progress computed from the reading log). */
export function leaderboard(challenge, habitsLog) {
    const c = sanitizeChallenge(challenge);
    if (!c) return [];
    const target = targetTotal(c);
    const rows = c.members.map((m) => {
        const total = memberTotal(c, m, habitsLog);
        return {
            member: { ...m },
            total,
            target,
            pct: target > 0 ? Math.min(100, Math.round((total / target) * 100)) : 0,
            isMe: Boolean(m.isMe),
            auto: Boolean(m.isMe),
        };
    });
    rows.sort((a, b) => b.total - a.total || (a.member.name < b.member.name ? -1 : 1));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return rows;
}

/* --- export / import (JSON the user shares himself, like group khatmah) --- */

export function exportChallengeJSON(challenge) {
    const c = sanitizeChallenge(challenge);
    if (!c) return '';
    try {
        return JSON.stringify(c, null, 2);
    } catch (_) {
        return '';
    }
}

export function parseChallengeJSON(text) {
    if (typeof text !== 'string' || !text.trim()) return { challenge: null, error: 'الصق نص التحدي أولاً' };
    let raw;
    try {
        raw = JSON.parse(text);
    } catch (_) {
        return { challenge: null, error: 'النص ليس بصيغة JSON صحيحة' };
    }
    const clean = sanitizeChallenge(raw);
    if (!clean) return { challenge: null, error: 'هذا النص ليس تحدياً صحيحاً' };
    if (!Array.isArray(raw.members) || !raw.members.length) {
        return { challenge: null, error: 'هذا النص ليس تحدياً صحيحاً' };
    }
    return { challenge: clean, error: '' };
}

/* --- sync merge --- */

/* Merge two challenges states. Pure, never mutates inputs.
 * Union by challenge id; the same challenge on both sides merges:
 * members = union by id, progress = max per counter per member,
 * other fields = latest updatedAt wins. Never subtracts a challenge. */
export function mergeChallenges(local, remote) {
    const L = normalizeChallenges(local);
    const R = normalizeChallenges(remote);
    const byId = new Map();
    for (const c of [...L.challenges, ...R.challenges]) {
        const prev = byId.get(c.id);
        if (!prev) { byId.set(c.id, JSON.parse(JSON.stringify(c))); continue; }
        const newer = (Number(c.updatedAt) || 0) >= (Number(prev.updatedAt) || 0) ? c : prev;
        const members = [...prev.members];
        const seen = new Set(members.map((m) => m.id));
        for (const m of newer.members) {
            if (!seen.has(m.id)) { seen.add(m.id); members.push({ ...m }); }
        }
        // One "me" only: keep the first.
        let meSeen = false;
        const deduped = members.filter((m) => {
            if (!m.isMe) return true;
            if (meSeen) return false;
            meSeen = true;
            return true;
        });
        const progress = {};
        for (const mid of new Set([...Object.keys(prev.progress || {}), ...Object.keys(newer.progress || {})])) {
            const a = prev.progress[mid] || {};
            const b = newer.progress[mid] || {};
            const merged = {
                pages: Math.max(Number(a.pages) || 0, Number(b.pages) || 0),
                ayahs: Math.max(Number(a.ayahs) || 0, Number(b.ayahs) || 0),
                minutes: Math.max(Number(a.minutes) || 0, Number(b.minutes) || 0),
            };
            if (merged.pages || merged.ayahs || merged.minutes) progress[mid] = merged;
        }
        byId.set(c.id, {
            ...JSON.parse(JSON.stringify(newer)),
            members: deduped,
            progress,
            hidden: Boolean(prev.hidden || newer.hidden),
            updatedAt: Math.max(Number(prev.updatedAt) || 0, Number(newer.updatedAt) || 0),
            createdAt: Math.min(Number(prev.createdAt) || Date.now(), Number(newer.createdAt) || Date.now()),
        });
    }
    return {
        challenges: [...byId.values()].slice(0, MAX_CHALLENGES),
        updatedAt: Math.max(Number(L.updatedAt) || 0, Number(R.updatedAt) || 0),
    };
}
