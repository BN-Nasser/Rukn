/* Remaining offline features — pure logic, local-first.
 * Mutashabihat (similar ayahs), error notebook, sabq/sabqi/manzil
 * division, advanced hifz tests, prayer analytics, fasting qada +
 * Ramadan checklist, fidya / zakat al-fitr calculators, and reading
 * accessibility settings. Quranic text is NEVER edited here:
 * normalization only feeds similarity matching, display always uses
 * the original bundled text verbatim. */

import { addDays, dayKey, seededShuffle } from './hifz.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || lo));
const num = (v) => Math.max(0, Number(v) || 0);

/* ---------- ayah flattening + similarity (mutashabihat) ---------- */

export function versesOf(surah) {
    const holder = Array.isArray(surah?.Array_Verses) ? surah.Array_Verses[0] : surah?.Array_Verses;
    if (Array.isArray(holder)) return holder;
    return Object.values(holder || {}).sort((a, b) => a.id - b.id);
}

/* Flat [{surah, ayah, surahName, text}] from the bundled quran data. */
export function flattenAyahs(quran = []) {
    const out = [];
    for (const s of quran) {
        for (const v of versesOf(s)) {
            if (v && v.ar) out.push({ surah: s.Number, ayah: v.id, surahName: s.Name, text: v.ar });
        }
    }
    return out;
}

/* Matching-only normalization: strip diacritics/tatweel, unify alef
 * forms. The result is never displayed as Quranic text. */
export function normalizeForMatch(text) {
    return String(text || '')
        .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/[ىئ]/g, 'ي')
        .replace(/[^\u0621-\u064A\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
export const matchTokens = (text) => normalizeForMatch(text).split(' ').filter(Boolean);

/* Token-set Jaccard + containment, so a short ayah fully inside a
 * long one still scores high. 0..1. */
export function ayahSimilarity(aText, bText) {
    const a = new Set(matchTokens(aText));
    const b = new Set(matchTokens(bText));
    if (!a.size || !b.size) return 0;
    let common = 0;
    for (const t of a) if (b.has(t)) common += 1;
    const jaccard = common / (a.size + b.size - common);
    const containment = common / Math.min(a.size, b.size);
    return Math.round(((jaccard + containment) / 2) * 1000) / 1000;
}

/* Most similar ayahs to a target, computed locally from bundled text.
 * Identical repeated ayahs (e.g. ar-Rahman refrain) score 1. */
/* Token-set cache per ayahs array: repeated similarity scans
 * (mutashabihat quiz) stay fast without re-tokenizing 6236 ayahs. */
const tokenCache = new WeakMap();
function tokenSets(ayahs) {
    let sets = tokenCache.get(ayahs);
    if (!sets) {
        sets = ayahs.map((x) => new Set(matchTokens(x.text)));
        tokenCache.set(ayahs, sets);
    }
    return sets;
}
function similarityOfSets(a, b) {
    if (!a.size || !b.size) return 0;
    let common = 0;
    for (const t of a) if (b.has(t)) common += 1;
    const jaccard = common / (a.size + b.size - common);
    const containment = common / Math.min(a.size, b.size);
    return Math.round(((jaccard + containment) / 2) * 1000) / 1000;
}

export function findSimilarAyahs(ayahs = [], target, { limit = 6, minScore = 0.35 } = {}) {
    if (!target) return [];
    const sets = tokenSets(ayahs);
    const targetSet = new Set(matchTokens(target.text));
    return ayahs
        .map((x, i) => ({ ...x, score: similarityOfSets(targetSet, sets[i]) }))
        .filter((x) => !(x.surah === target.surah && x.ayah === target.ayah))
        .filter((x) => x.score >= minScore)
        .sort((a, b) => b.score - a.score || a.surah - b.surah || a.ayah - b.ayah)
        .slice(0, limit);
}

/* Word-level diff for side-by-side display: original words kept
 * verbatim, each flagged common/different by normalized form. */
export function wordDiff(aText, bText) {
    const aWords = String(aText || '').split(/\s+/).filter(Boolean);
    const bWords = String(bText || '').split(/\s+/).filter(Boolean);
    const aNorm = aWords.map(normalizeForMatch);
    const bNorm = bWords.map(normalizeForMatch);
    /* LCS over normalized tokens */
    const m = aNorm.length; const n = bNorm.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i -= 1) {
        for (let j = n - 1; j >= 0; j -= 1) {
            dp[i][j] = aNorm[i] && aNorm[i] === bNorm[j]
                ? dp[i + 1][j + 1] + 1
                : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const aCommon = new Array(m).fill(false);
    const bCommon = new Array(n).fill(false);
    let i = 0; let j = 0;
    while (i < m && j < n) {
        if (aNorm[i] && aNorm[i] === bNorm[j]) { aCommon[i] = true; bCommon[j] = true; i += 1; j += 1; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) i += 1;
        else j += 1;
    }
    return {
        a: aWords.map((w, k) => ({ word: w, common: aCommon[k] })),
        b: bWords.map((w, k) => ({ word: w, common: bCommon[k] })),
    };
}

/* «فرّق بين المتشابهين» quiz: pairs of similar ayahs, ask which one
 * belongs to a named surah. Deterministic for a seed. */
export function mutashabihatQuiz(ayahs = [], { seed = 1, count = 5 } = {}) {
    const pool = ayahs.filter((x) => matchTokens(x.text).length >= 4);
    const picked = seededShuffle(pool, seed);
    const questions = [];
    for (const target of picked) {
        if (questions.length >= count) break;
        const [similar] = findSimilarAyahs(ayahs, target, { limit: 1, minScore: 0.45 });
        if (!similar || similar.surah === target.surah) continue;
        if (questions.some((q) => q.target.surah === target.surah && q.target.ayah === target.ayah)) continue;
        const options = seededShuffle([target, similar], seed + questions.length * 31);
        questions.push({
            target, similar, options,
            answerKey: `${target.surah}:${target.ayah}`,
            prompt: `أيّ الآيتين من سورة ${target.surahName}؟`,
        });
    }
    return questions;
}

/* ---------- error notebook (دفتر الأخطاء) ---------- */

export const ERROR_TYPES = [
    { id: 'forget', label: 'نسيان' },
    { id: 'tashkeel', label: 'تشكيل' },
    { id: 'waqf', label: 'وقف وابتداء' },
    { id: 'mutashabih', label: 'متشابه' },
    { id: 'other', label: 'أخرى' },
];
export const errorTypeLabel = (id) => ERROR_TYPES.find((t) => t.id === id)?.label || 'أخرى';
export const ERRORS_KEY = 'hifz_errors_v1';

export function createErrorEntry({ surah, ayah, word = '', type = 'forget', note = '' }, today = dayKey()) {
    return {
        id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
        surah: clamp(Math.round(surah) || 1, 1, 114),
        ayah: Math.max(1, Math.round(ayah) || 1),
        word: String(word || '').slice(0, 80),
        type: ERROR_TYPES.some((t) => t.id === type) ? type : 'other',
        note: String(note || '').slice(0, 300),
        createdKey: today, reviews: 0, lastReviewKey: '', resolved: false,
    };
}
export function normalizeErrors(list) {
    if (!Array.isArray(list)) return [];
    return list.filter((e) => e && e.surah && e.ayah).map((e) => ({
        ...createErrorEntry(e, e.createdKey || dayKey()),
        id: String(e.id || `${e.surah}:${e.ayah}`),
        reviews: Math.max(0, Math.round(e.reviews) || 0),
        lastReviewKey: e.lastReviewKey || '',
        resolved: Boolean(e.resolved),
    }));
}
export function errorStats(errors = []) {
    const byType = Object.fromEntries(ERROR_TYPES.map((t) => [t.id, 0]));
    for (const e of errors) if (!e.resolved) byType[e.type] = (byType[e.type] || 0) + 1;
    return {
        total: errors.length,
        open: errors.filter((e) => !e.resolved).length,
        resolved: errors.filter((e) => e.resolved).length,
        byType,
    };
}
/* Focused review: open errors, least-reviewed / oldest first. */
export function errorReviewQueue(errors = [], limit = 10) {
    return errors.filter((e) => !e.resolved)
        .sort((a, b) => (a.reviews - b.reviews)
            || String(a.lastReviewKey || a.createdKey).localeCompare(String(b.lastReviewKey || b.createdKey)))
        .slice(0, limit);
}
export function exportErrorsText(errors = [], surahNameOf = (n) => `سورة ${n}`) {
    const lines = ['دفتر أخطاء الحفظ — رُكن', ''];
    for (const e of errors) {
        lines.push(`- ${surahNameOf(e.surah)}، الآية ${e.ayah}`
            + `${e.word ? ` — الكلمة: ${e.word}` : ''}`
            + ` — نوع الخطأ: ${errorTypeLabel(e.type)}`
            + `${e.note ? ` — ملاحظة: ${e.note}` : ''}`
            + ` — مراجعات: ${e.reviews}${e.resolved ? ' — تم إتقانها ✓' : ''}`);
    }
    return lines.join('\n');
}
export function loadErrors(storage = globalThis.localStorage) {
    try { return normalizeErrors(JSON.parse(storage?.getItem(ERRORS_KEY) || '[]')); }
    catch { return []; }
}
export function saveErrors(errors, storage = globalThis.localStorage) {
    try { storage?.setItem(ERRORS_KEY, JSON.stringify(errors)); } catch { /* keep app alive */ }
}

/* ---------- sabq / sabqi / manzil division ---------- */

/* Daily division built on the existing plan + units:
 *  - sabq (السبق): today's new lesson pages.
 *  - sabqi (السبقي): units memorized in the last 7 days, due or not.
 *  - manzil (المنزل): older units rotated by day so the whole old
 *    memorization cycles; today's slice is deterministic per date. */
export function dailyDivision(state, today = dayKey()) {
    const units = state?.units || [];
    const plan = state?.plan || {};
    const weekAgo = addDays(today, -7);
    const sabqi = units.filter((u) => u.createdKey > weekAgo)
        .sort((a, b) => String(a.createdKey).localeCompare(String(b.createdKey)));
    const older = units.filter((u) => u.createdKey <= weekAgo)
        .sort((a, b) => a.surah - b.surah || a.fromAyah - b.fromAyah);
    const manzilPages = num(plan.oldPages ?? 2);
    /* rotate: one slice per day, sized by oldPages (min 1 unit) */
    const sliceSize = Math.max(1, Math.round(manzilPages));
    const dayIndex = Math.floor(Date.parse(`${today}T12:00:00Z`) / 86_400_000);
    const start = older.length ? (dayIndex * sliceSize) % older.length : 0;
    const manzil = [];
    for (let k = 0; k < Math.min(sliceSize, older.length); k += 1) {
        manzil.push(older[(start + k) % older.length]);
    }
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const isRest = (plan.daysPerWeek ?? 6) < 7 && weekday === (plan.restWeekday ?? 5);
    return {
        isRest,
        sabq: { pages: isRest ? 0 : num(plan.newPages ?? 0.5), startPage: plan.startPage || 1 },
        sabqi: { units: sabqi, pages: num(plan.recentPages ?? 1) },
        manzil: { units: manzil, pages: manzilPages, cycleDays: older.length ? Math.ceil(older.length / sliceSize) : 0 },
    };
}

/* «حافظ قبل كده» entry: whole surahs already memorized become units
 * flagged memorizedBefore, due for manzil rotation from today. */
export function memorizedSurahUnits(surahNumbers = [], quran = [], today = dayKey()) {
    const byNumber = new Map(quran.map((s) => [s.Number, s]));
    return [...new Set(surahNumbers.map((n) => clamp(Math.round(n), 1, 114)))]
        .sort((a, b) => a - b)
        .map((n) => {
            const verses = versesOf(byNumber.get(n));
            const count = verses.length || byNumber.get(n)?.Number_Verses || 1;
            return {
                id: `${n}:1-${count}`, surah: n, fromAyah: 1, toAyah: count,
                page: 1, strength: 'untested', ease: 2.5, intervalDays: 7,
                dueKey: today, lastKey: '', reviews: 0, lapses: 0,
                createdKey: addDays(today, -30), memorizedBefore: true,
            };
        });
}

/* ---------- advanced hifz tests ---------- */

export const ADVANCED_TESTS = [
    { id: 'complete', label: 'أكمل الآية' },
    { id: 'next', label: 'ما الآية التالية' },
    { id: 'random-start', label: 'بداية عشوائية' },
    { id: 'missing-word', label: 'الكلمة الناقصة' },
    { id: 'audio-only', label: 'اختبار سمعي فقط' },
];

const wordsOf = (text) => String(text || '').split(/\s+/).filter(Boolean);

/* Build questions from flat ayahs (usually the user's memorized
 * ranges; caller falls back to short surahs). Each question:
 * {type, prompt, promptRef, options:[{key,text}], answerKey, audioRef}
 * audio-only hides the text: prompt is empty, audioRef identifies the
 * ayah to play with the existing mushaf audio engine. */
export function buildAdvancedQuiz(ayahs = [], type = 'complete', { seed = 1, count = 5 } = {}) {
    const usable = ayahs.filter((x) => wordsOf(x.text).length >= 3);
    if (usable.length < 4) return [];
    const byKey = new Map(ayahs.map((x) => [`${x.surah}:${x.ayah}`, x]));
    const picked = seededShuffle(usable, seed);
    const questions = [];
    for (const target of picked) {
        if (questions.length >= count) break;
        const key = `${target.surah}:${target.ayah}`;
        const ref = `سورة ${target.surahName} — الآية ${target.ayah}`;
        const distract = (excludeKey, pickText) => seededShuffle(
            usable.filter((x) => `${x.surah}:${x.ayah}` !== excludeKey), seed + questions.length * 17 + target.ayah,
        ).slice(0, 3).map((x) => ({ key: `${x.surah}:${x.ayah}`, text: pickText(x) }));
        if (type === 'next' || type === 'audio-only') {
            const next = byKey.get(`${target.surah}:${target.ayah + 1}`);
            if (!next) continue;
            const answerKey = `${next.surah}:${next.ayah}`;
            questions.push({
                type, promptRef: ref, audioRef: { surah: target.surah, ayah: target.ayah },
                prompt: type === 'audio-only' ? '' : target.text,
                ask: type === 'audio-only' ? 'اسمع الآية واختر الآية اللي بعدها' : 'ما الآية التالية؟',
                answerKey,
                options: seededShuffle(
                    [{ key: answerKey, text: next.text }, ...distract(answerKey, (x) => x.text)],
                    seed + target.ayah * 3,
                ),
            });
        } else if (type === 'missing-word') {
            const words = wordsOf(target.text);
            if (words.length < 4) continue;
            const idx = 1 + ((seed + target.ayah) % (words.length - 2));
            const missing = words[idx];
            const promptWords = [...words];
            promptWords[idx] = '……';
            const wrongWords = seededShuffle(
                usable.flatMap((x) => wordsOf(x.text)).filter((w) => normalizeForMatch(w) !== normalizeForMatch(missing)),
                seed + idx * 7,
            ).filter((w, i, arr) => arr.indexOf(w) === i).slice(0, 3);
            if (wrongWords.length < 3) continue;
            questions.push({
                type, promptRef: ref, audioRef: { surah: target.surah, ayah: target.ayah },
                prompt: promptWords.join(' '), ask: 'ما الكلمة الناقصة؟', answerKey: key,
                options: seededShuffle(
                    [{ key, text: missing }, ...wrongWords.map((w, i) => ({ key: `w${i}`, text: w }))],
                    seed + idx,
                ),
            });
        } else { /* complete | random-start */
            const words = wordsOf(target.text);
            const cut = type === 'random-start'
                ? Math.max(1, Math.floor(words.length / 3))
                : Math.max(1, Math.ceil(words.length / 2));
            const prompt = words.slice(0, cut).join(' ');
            const answer = words.slice(cut).join(' ');
            if (!answer) continue;
            questions.push({
                type, promptRef: ref, audioRef: { surah: target.surah, ayah: target.ayah },
                prompt: `${prompt} …`, ask: 'أكمل الآية', answerKey: key,
                options: seededShuffle(
                    [{ key, text: answer },
                     ...distract(key, (x) => wordsOf(x.text).slice(Math.ceil(wordsOf(x.text).length / 2)).join(' '))],
                    seed + target.ayah * 5,
                ),
            });
        }
    }
    return questions;
}

export function advancedReport(answers = [], seconds = 0) {
    const correct = answers.filter((a) => a.correct).length;
    return {
        correct, wrong: answers.length - correct, total: answers.length,
        percent: answers.length ? Math.round((correct / answers.length) * 100) : 0,
        seconds,
        wrongRefs: answers.filter((a) => !a.correct).map((a) => a.promptRef).filter(Boolean),
    };
}

/* ---------- prayer analytics ---------- */

export const PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_LABELS = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
export const PRAYER_STATES = [
    { id: 'ontime', label: 'في وقتها' },
    { id: 'late', label: 'متأخرة' },
    { id: 'qada', label: 'قضاء' },
];

/* Legacy log values are `true` (= prayed); new values are state ids.
 * Returns null when not logged. */
export function prayerStateOf(log, dateKey, prayer) {
    const v = log?.[dateKey]?.[prayer];
    if (v === true) return 'ontime';
    return PRAYER_STATES.some((s) => s.id === v) ? v : null;
}
export function setPrayerState(log, dateKey, prayer, state) {
    const out = { ...(log || {}) };
    const day = { ...(out[dateKey] || {}) };
    if (state && PRAYER_STATES.some((s) => s.id === state)) day[prayer] = state;
    else delete day[prayer];
    if (Object.keys(day).length) out[dateKey] = day;
    else delete out[dateKey];
    return out;
}
export function prayerDayComplete(log, dateKey) {
    return PRAYER_KEYS.every((p) => prayerStateOf(log, dateKey, p));
}

/* Stats over the last `days` days ending today (inclusive).
 * Excuse days (عذر) are excluded from rates and never break streak. */
export function prayerAnalytics(log = {}, excuseDays = {}, { days = 30, today = dayKey() } = {}) {
    const counts = { ontime: 0, late: 0, qada: 0, missed: 0 };
    const perPrayer = Object.fromEntries(PRAYER_KEYS.map((p) => [p, { ontime: 0, late: 0, qada: 0, missed: 0 }]));
    const series = [];
    let countedDays = 0;
    for (let i = days - 1; i >= 0; i -= 1) {
        const key = addDays(today, -i);
        const excuse = Boolean(excuseDays?.[key]);
        let done = 0;
        for (const p of PRAYER_KEYS) {
            const st = prayerStateOf(log, key, p);
            if (st) { done += 1; if (!excuse) { counts[st] += 1; perPrayer[p][st] += 1; } }
            else if (!excuse && key < today) { counts.missed += 1; perPrayer[p].missed += 1; }
        }
        if (!excuse) countedDays += 1;
        series.push({ key, done, excuse, complete: done === 5 });
    }
    const logged = counts.ontime + counts.late + counts.qada;
    const expected = countedDays * 5 - (series[series.length - 1]?.excuse ? 0 : 0);
    /* streak: complete days going back; excuse days pause (skip),
     * an incomplete today does not break yesterday's streak. */
    let streak = 0;
    let cursor = today;
    if (!prayerDayComplete(log, cursor) && !excuseDays?.[cursor]) cursor = addDays(cursor, -1);
    for (let guard = 0; guard < 3660; guard += 1) {
        if (excuseDays?.[cursor]) { cursor = addDays(cursor, -1); continue; }
        if (prayerDayComplete(log, cursor)) { streak += 1; cursor = addDays(cursor, -1); continue; }
        break;
    }
    return {
        days, countedDays, counts, perPrayer, series, streak,
        logged, expected,
        onTimeRate: logged ? Math.round((counts.ontime / logged) * 100) : 0,
        completionRate: expected ? Math.round((logged / expected) * 100) : 0,
    };
}

/* ---------- fasting qada + Ramadan ---------- */

export function fastingQadaStats({ owed = 0, done = 0 } = {}) {
    const o = Math.max(0, Math.round(num(owed)));
    const d = Math.min(o, Math.max(0, Math.round(num(done))));
    return {
        owed: o, done: d, remaining: o - d,
        percent: o ? Math.round((d / o) * 100) : 0,
    };
}

export const RAMADAN_ITEMS = [
    { id: 'fard', label: 'الصلوات الخمس' },
    { id: 'quran', label: 'ورد القرآن' },
    { id: 'taraweeh', label: 'التراويح' },
    { id: 'tahajjud', label: 'التهجد' },
    { id: 'sadaqah', label: 'صدقة' },
    { id: 'adhkar', label: 'الأذكار' },
];
export function toggleRamadanItem(checklist = {}, dateKey, itemId) {
    const out = { ...(checklist || {}) };
    const day = { ...(out[dateKey] || {}) };
    if (day[itemId]) delete day[itemId];
    else day[itemId] = true;
    if (Object.keys(day).length) out[dateKey] = day;
    else delete out[dateKey];
    return out;
}
export function ramadanDayProgress(checklist = {}, dateKey) {
    const day = checklist?.[dateKey] || {};
    const done = RAMADAN_ITEMS.filter((i) => day[i.id]).length;
    return { done, total: RAMADAN_ITEMS.length, percent: Math.round((done / RAMADAN_ITEMS.length) * 100) };
}

/* Suhoor/iftar countdown from existing prayer instants (ms).
 * Before fajr: counting to fajr (end of suhoor). Between: to maghrib
 * (iftar). After maghrib: done for today. */
export function suhoorIftarCountdown({ fajrMs, maghribMs, nowMs }) {
    if (!fajrMs || !maghribMs || !nowMs) return null;
    if (nowMs < fajrMs) return { phase: 'suhoor', targetMs: fajrMs, remainingSec: Math.floor((fajrMs - nowMs) / 1000) };
    if (nowMs < maghribMs) return { phase: 'iftar', targetMs: maghribMs, remainingSec: Math.floor((maghribMs - nowMs) / 1000) };
    return { phase: 'done', targetMs: null, remainingSec: 0 };
}

/* ---------- fidya + zakat al-fitr (standard formulas, no fatwa) ---------- */

/* Fidya: feeding one poor person per missed day. The user enters the
 * local cost of one day's feeding; the app only multiplies. */
export function fidyaCalc({ days = 0, costPerDay = 0 } = {}) {
    const d = Math.max(0, Math.round(num(days)));
    const c = num(costPerDay);
    return { days: d, costPerDay: c, total: Math.round(d * c * 100) / 100 };
}

/* Zakat al-fitr: one sa' of staple food per person (commonly taken
 * as about 2.5 kg; editable). Money value only when the user enters
 * a price per kg — the app states the food amount either way. */
export function zakatFitrCalc({ persons = 1, kgPerPerson = 2.5, pricePerKg = 0 } = {}) {
    const p = Math.max(0, Math.round(num(persons)));
    const kg = clamp(num(kgPerPerson) || 2.5, 0.5, 10);
    const price = num(pricePerKg);
    const totalKg = Math.round(p * kg * 100) / 100;
    return { persons: p, kgPerPerson: kg, totalKg, totalMoney: price ? Math.round(totalKg * price * 100) / 100 : 0 };
}

/* ---------- reading accessibility ---------- */

export function normalizeAccessibility(settings = {}) {
    return {
        autoScroll: Boolean(settings.reading_auto_scroll),
        autoScrollSpeed: clamp(Math.round(settings.reading_auto_scroll_speed) || 3, 1, 10),
        largePrint: Boolean(settings.accessibility_large_print),
        highContrast: Boolean(settings.accessibility_high_contrast),
    };
}
/* Pixels per second for auto-scroll speed 1..10. */
export const autoScrollPxPerSec = (speed) => clamp(Math.round(speed) || 3, 1, 10) * 12;
