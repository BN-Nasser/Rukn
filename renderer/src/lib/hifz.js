/* Hifz (الحفظ والتسميع) — pure logic, local-first.
 * Flexible editable plan like the big memorization apps: new lesson
 * (الدرس الجديد) + recent revision (المراجعة القريبة) + old revision
 * (المراجعة البعيدة), spaced repetition per ayah-range, strength
 * buckets (قوي/يحتاج مراجعة/ضعيف/لم يُختبر), streak, quiz scoring.
 * Recordings are NEVER part of sync payloads: they live on device,
 * or in the user's own Drive only when he opts in (see HifzPage). */

export const HIFZ_KEY = 'hifz_state_v1';
export const TOTAL_AYAHS = 6236;
export const STRENGTHS = ['strong', 'need', 'weak', 'untested'];
export const STRENGTH_LABELS = { strong: 'قوي', need: 'يحتاج مراجعة', weak: 'ضعيف', untested: 'لم يُختبر' };

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || lo));
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
export function addDays(key, n) {
    const d = new Date(`${key}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return dayKey(d);
}

/* Plan presets (pages/day new) — user can edit every field after. */
export const PLAN_PRESETS = [
    { id: 'gentle', label: 'هادئة', newPages: 0.25, recentPages: 0.5, oldPages: 1, daysPerWeek: 5 },
    { id: 'steady', label: 'ثابتة', newPages: 0.5, recentPages: 1, oldPages: 2, daysPerWeek: 6 },
    { id: 'strong', label: 'قوية', newPages: 1, recentPages: 2, oldPages: 4, daysPerWeek: 6 },
    { id: 'intensive', label: 'مكثفة', newPages: 2, recentPages: 3, oldPages: 6, daysPerWeek: 7 },
];

export function normalizePlan(p = {}) {
    return {
        preset: PLAN_PRESETS.some((x) => x.id === p.preset) ? p.preset : 'steady',
        startPage: clamp(Math.round(p.startPage) || 1, 1, 604),
        newPages: clamp(p.newPages ?? 0.5, 0.1, 10),
        recentPages: clamp(p.recentPages ?? 1, 0, 20),
        oldPages: clamp(p.oldPages ?? 2, 0, 40),
        daysPerWeek: clamp(Math.round(p.daysPerWeek) || 6, 1, 7),
        restWeekday: clamp(Math.round(p.restWeekday ?? 5), 0, 6), // Friday default
        targetDate: typeof p.targetDate === 'string' ? p.targetDate : '',
        repeatCount: clamp(Math.round(p.repeatCount) || 3, 1, 99),
        recordingStorage: ['local', 'drive', 'off'].includes(p.recordingStorage) ? p.recordingStorage : 'local',
    };
}

/* Estimated finish from pace, honouring rest days. */
export function planEstimate(plan, memorizedPages = 0, fromKey = dayKey()) {
    const p = normalizePlan(plan);
    const remaining = Math.max(0, 604 - p.startPage + 1 - memorizedPages);
    const studyDays = Math.ceil(remaining / p.newPages);
    const weeks = studyDays / p.daysPerWeek;
    const calendarDays = Math.ceil(weeks * 7);
    return { remainingPages: remaining, studyDays, calendarDays, finishKey: addDays(fromKey, calendarDays) };
}

/* One memorized unit = ayah range with SRS state. */
export function createUnit({ surah, fromAyah, toAyah, page }, today = dayKey()) {
    return {
        id: `${surah}:${fromAyah}-${toAyah}`,
        surah: clamp(Math.round(surah), 1, 114),
        fromAyah: Math.max(1, Math.round(fromAyah) || 1),
        toAyah: Math.max(1, Math.round(toAyah) || 1),
        page: clamp(Math.round(page) || 1, 1, 604),
        strength: 'untested', ease: 2.5, intervalDays: 0,
        dueKey: today, lastKey: '', reviews: 0, lapses: 0, createdKey: today,
    };
}

/* Grade a review: again|hard|good|easy (SM-2 lite, bounded). */
export function gradeUnit(unit, grade, today = dayKey()) {
    const u = { ...unit, reviews: (unit.reviews || 0) + 1, lastKey: today };
    if (grade === 'again') {
        u.lapses = (unit.lapses || 0) + 1;
        u.ease = clamp((unit.ease || 2.5) - 0.2, 1.3, 2.8);
        u.intervalDays = 1; u.strength = 'weak';
    } else if (grade === 'hard') {
        u.ease = clamp((unit.ease || 2.5) - 0.05, 1.3, 2.8);
        u.intervalDays = Math.max(1, Math.round((unit.intervalDays || 1) * 1.2));
        u.strength = 'need';
    } else if (grade === 'easy') {
        u.ease = clamp((unit.ease || 2.5) + 0.1, 1.3, 2.8);
        u.intervalDays = Math.max(3, Math.round((unit.intervalDays || 2) * u.ease * 1.3));
        u.strength = 'strong';
    } else {
        u.intervalDays = Math.max(2, Math.round((unit.intervalDays || 1) * (unit.ease || 2.5)));
        u.strength = u.intervalDays >= 14 ? 'strong' : 'need';
    }
    u.dueKey = addDays(today, u.intervalDays);
    return u;
}

export function hifzStats(units = []) {
    const counts = { strong: 0, need: 0, weak: 0, untested: 0 };
    let ayahs = 0;
    const surahs = new Set();
    for (const u of units) {
        counts[STRENGTHS.includes(u.strength) ? u.strength : 'untested'] += 1;
        ayahs += Math.max(0, u.toAyah - u.fromAyah + 1);
        surahs.add(u.surah);
    }
    return {
        counts, ayahs, surahs: surahs.size, units: units.length,
        percent: Math.min(100, Math.round((ayahs / TOTAL_AYAHS) * 100)),
    };
}

/* Today's session: due units split recent (<=14d old) vs old, plus the
 * new-lesson page target from the plan. Rest day => revision only. */
export function todaysSession(state, today = dayKey()) {
    const plan = normalizePlan(state?.plan);
    const units = state?.units || [];
    const due = units.filter((u) => u.dueKey <= today)
        .sort((a, b) => (a.dueKey < b.dueKey ? -1 : 1));
    const recent = due.filter((u) => u.createdKey >= addDays(today, -14));
    const old = due.filter((u) => u.createdKey < addDays(today, -14));
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const isRest = plan.daysPerWeek < 7 && weekday === plan.restWeekday;
    const minutes = Math.round((plan.newPages * 20) + due.length * 3);
    return {
        isRest, due, recent, old,
        newPages: isRest ? 0 : plan.newPages,
        recentPages: plan.recentPages, oldPages: plan.oldPages,
        totalPages: (isRest ? 0 : plan.newPages) + plan.recentPages + plan.oldPages,
        estMinutes: minutes,
    };
}

export function streakOf(log = {}, today = dayKey()) {
    let streak = 0;
    let key = log[today] ? today : addDays(today, -1);
    while (log[key]) { streak += 1; key = addDays(key, -1); }
    return streak;
}

/* Quiz: deterministic shuffle (seeded) so tests are stable. */
export function seededShuffle(items, seed = 1) {
    const out = [...items];
    let s = seed >>> 0 || 1;
    for (let i = out.length - 1; i > 0; i -= 1) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const j = s % (i + 1);
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}
export function quizScore(answers = [], seconds = 0) {
    const correct = answers.filter((a) => a.correct).length;
    const wrong = answers.length - correct;
    const points = correct * 10 + (wrong === 0 && answers.length ? 20 : 0);
    return { correct, wrong, total: answers.length, points, seconds,
        percent: answers.length ? Math.round((correct / answers.length) * 100) : 0 };
}

/* Hide/reveal memorization: reveal count clamped to ayah count. */
export const clampReveal = (n, total) => clamp(Math.round(n) || 0, 0, Math.max(0, total));

/* Sync-safe snapshot: plan + units + log ONLY. Recordings (audio
 * blobs/paths) are stripped by construction — never Supabase. */
export function syncSnapshot(state) {
    return {
        plan: normalizePlan(state?.plan),
        units: (state?.units || []).map((u) => ({ ...u })),
        log: { ...(state?.log || {}) },
        quizBest: state?.quizBest || 0,
    };
}
export function assertNoAttachments(snapshot) {
    const text = JSON.stringify(snapshot || {});
    return !/data:audio|blob:|\.webm|\.m4a|\.mp3|recordingPath|audioBase64/i.test(text);
}

export function loadHifz(storage = globalThis.localStorage) {
    try {
        const raw = storage?.getItem(HIFZ_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (!parsed || typeof parsed !== 'object') throw new Error('empty');
        return { plan: normalizePlan(parsed.plan), units: Array.isArray(parsed.units) ? parsed.units : [],
            log: parsed.log || {}, quizBest: parsed.quizBest || 0, recordings: Array.isArray(parsed.recordings) ? parsed.recordings : [] };
    } catch {
        return { plan: normalizePlan(), units: [], log: {}, quizBest: 0, recordings: [] };
    }
}
export function saveHifz(state, storage = globalThis.localStorage) {
    try { storage?.setItem(HIFZ_KEY, JSON.stringify(state)); } catch { /* full/blocked: keep app alive */ }
}
