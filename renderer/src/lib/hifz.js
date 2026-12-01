// الحفظ (Hifz) — pure logic + localStorage persistence for Rukn.
// Plain JS, no imports, no JSX: unit-testable in plain Node.
// Storage key: 'rukn-hifz-v1' (device-only, like the khatmah).
//
// State shape:
// {
//   plan: { newPerDay, cursor: { surah, ayah }, createdDate } | null,
//   items: { "surah:ayah": Item },
//   errors: [{ id, surah, ayah, kind, date, count }],
//   sessions: [{ id, date, type, surah, from, to, correct, total }],
//   recordings: [{ id, surah, ayah, createdAt, durationMs, mime, hidden }],
// }
// Item: { surah, ayah, strength 0..5, intervalDays, due 'YYYY-MM-DD',
//         reps, lapses, addedDate, lastReviewed, status: 'learning'|'review'|'mastered' }
// No Quran text is stored here — verse text always comes from the
// bundled quran data at render/quiz time (verbatim, never re-typed).

export const STORAGE_KEY = 'rukn-hifz-v1';
export const HIFZ_UPDATED_KEY = 'rukn-hifz-updated-v1';

export const HIDE_MODES = [
    { id: 'all', label: 'إخفاء كامل' },
    { id: 'half', label: 'إخفاء نصف الصفحة' },
    { id: 'first-word', label: 'إخفاء أول كلمة فقط' },
];

export const GRADES = [
    { value: 1, label: 'نسيتها' },
    { value: 2, label: 'ضعيف' },
    { value: 3, label: 'مقبول' },
    { value: 4, label: 'جيد' },
    { value: 5, label: 'ممتاز' },
];

/* ---------- dates ---------- */
export function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function addDays(dateStr, n) {
    const d = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(d.getTime())) return todayStr();
    d.setDate(d.getDate() + Number(n || 0));
    return todayStr(d);
}

export function daysBetween(a, b) {
    const da = new Date(`${a}T12:00:00`);
    const db = new Date(`${b}T12:00:00`);
    if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return 0;
    return Math.round((db - da) / 86400000);
}

function clampInt(n, min, max, fallback) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(v)));
}

function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function refKey(surah, ayah) {
    return `${Number(surah)}:${Number(ayah)}`;
}

export function parseRefKey(key) {
    const [s, a] = String(key || '').split(':').map(Number);
    return { surah: s || 0, ayah: a || 0 };
}

export function arabicNum(n) {
    return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
}

/* ---------- Arabic normalization (for similarity, never for display) ---------- */
const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
export function normalizeArabic(text) {
    return String(text || '')
        .replace(DIACRITICS, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/[^\u0621-\u064A\u0660-\u0669\u06F0-\u06F9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function wordsOf(text) {
    const n = normalizeArabic(text);
    return n ? n.split(' ') : [];
}

/* Jaccard similarity of two word sets (0..1). */
export function wordSimilarity(aText, bText) {
    const a = new Set(wordsOf(aText));
    const b = new Set(wordsOf(bText));
    if (!a.size || !b.size) return 0;
    let inter = 0;
    for (const w of a) if (b.has(w)) inter++;
    return inter / (a.size + b.size - inter);
}

/* ---------- similar ayahs ----------
 * Derived ONLY from the verbatim bundled Quran text passed in — no ayah
 * text is invented or stored here. Two ayahs are "similar" when their
 * normalized text is identical, or they share their first three words
 * and their word sets are ≥ 80% alike with at most 2 words' difference
 * in length. Blocking by the first three words keeps the pass linear
 * instead of pairwise over all 6,236 ayahs. */
export function findSimilarGroups(allVerses) {
    const verses = (allVerses || []).filter((v) => v && v.text && wordsOf(v.text).length >= 3);
    const parent = new Map();
    const find = (x) => {
        let r = x;
        while (parent.get(r) !== r) r = parent.get(r);
        while (parent.get(x) !== r) { const n = parent.get(x); parent.set(x, r); x = n; }
        return r;
    };
    const union = (a, b) => {
        const ra = find(a); const rb = find(b);
        if (ra !== rb) parent.set(ra, rb);
    };
    const idxOf = new Map();
    verses.forEach((v, i) => {
        const k = refKey(v.surah, v.ayah);
        idxOf.set(k, i);
        parent.set(k, k);
    });
    // Exact normalized duplicates.
    const byNorm = new Map();
    for (const v of verses) {
        const n = normalizeArabic(v.text);
        if (!byNorm.has(n)) byNorm.set(n, []);
        byNorm.get(n).push(v);
    }
    for (const list of byNorm.values()) {
        for (let i = 1; i < list.length; i++) union(refKey(list[0].surah, list[0].ayah), refKey(list[i].surah, list[i].ayah));
    }
    // Near-duplicates: same first three normalized words.
    const blocks = new Map();
    for (const v of verses) {
        const w = wordsOf(v.text);
        const b = w.slice(0, 3).join(' ');
        if (!blocks.has(b)) blocks.set(b, []);
        blocks.get(b).push(v);
    }
    for (const list of blocks.values()) {
        if (list.length < 2) continue;
        for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
                const a = list[i]; const b = list[j];
                const wa = wordsOf(a.text); const wb = wordsOf(b.text);
                if (Math.abs(wa.length - wb.length) > 2) continue;
                if (wordSimilarity(a.text, b.text) >= 0.8) {
                    union(refKey(a.surah, a.ayah), refKey(b.surah, b.ayah));
                }
            }
        }
    }
    const groups = new Map();
    for (const v of verses) {
        const k = refKey(v.surah, v.ayah);
        const r = find(k);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push({ surah: Number(v.surah), ayah: Number(v.ayah), text: v.text });
    }
    return [...groups.values()]
        .filter((g) => g.length >= 2)
        .map((g) => g.sort((a, b) => a.surah - b.surah || a.ayah - b.ayah))
        .sort((a, b) => b.length - a.length || a[0].surah - b[0].surah || a[0].ayah - b[0].ayah);
}

/* Words that differ between two similar ayahs (for the "spot the
 * difference" trainer): positions where the normalized words differ. */
export function differingWords(aText, bText) {
    const a = wordsOf(aText);
    const b = wordsOf(bText);
    const diff = [];
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
        if (a[i] !== b[i]) diff.push({ index: i, a: a[i] || '', b: b[i] || '' });
    }
    return diff;
}

/* ---------- plan: daily new lesson + sabaq / sabqi / daur ---------- */
export function createPlan({ newPerDay = 5, startSurah = 1, startAyah = 1 } = {}) {
    return {
        newPerDay: clampInt(newPerDay, 1, 50, 5),
        cursor: { surah: clampInt(startSurah, 1, 114, 1), ayah: clampInt(startAyah, 1, 286, 1) },
        createdDate: todayStr(),
    };
}

/* Advance a (surah, ayah) cursor by n ayahs using per-surah verse
 * counts { surahNo: count }. Stops at 114:last. */
export function advanceCursor(cursor, n, verseCounts) {
    let { surah, ayah } = { surah: Number(cursor.surah) || 1, ayah: Number(cursor.ayah) || 1 };
    let left = Math.max(0, Number(n) || 0);
    while (left > 0 && surah <= 114) {
        const count = Number((verseCounts || {})[surah]) || 0;
        if (!count) break;
        const room = count - ayah + 1;
        if (left < room) { ayah += left; left = 0; }
        else { left -= room; surah += 1; ayah = 1; }
    }
    if (surah > 114) { surah = 114; ayah = Number((verseCounts || {})[114]) || 6; }
    return { surah, ayah };
}

export function refsBetween(from, to, verseCounts) {
    const out = [];
    let cur = { surah: Number(from.surah), ayah: Number(from.ayah) };
    const end = { surah: Number(to.surah), ayah: Number(to.ayah) };
    let guard = 0;
    while (guard++ < 7000) {
        out.push({ ...cur });
        if (cur.surah === end.surah && cur.ayah === end.ayah) break;
        const next = advanceCursor(cur, 1, verseCounts);
        if (next.surah === cur.surah && next.ayah === cur.ayah) break;
        cur = next;
    }
    return out;
}

/* Today's lesson. verseCounts: { surahNo: ayahCount }.
 * newRefs: the next newPerDay ayahs from the plan cursor (not yet items).
 * sabaq: due items learned in the last 7 days. sabqi: due items learned
 * 8-30 days ago. daur: due items that are mastered or older than 30 days. */
export function todaysLesson(state, verseCounts, today = todayStr()) {
    const plan = state && state.plan;
    const items = (state && state.items) || {};
    let newRefs = [];
    if (plan) {
        const end = advanceCursor(plan.cursor, plan.newPerDay - 1, verseCounts);
        newRefs = refsBetween(plan.cursor, end, verseCounts)
            .filter((r) => !items[refKey(r.surah, r.ayah)]);
    }
    const sabaq = []; const sabqi = []; const daur = [];
    for (const [key, it] of Object.entries(items)) {
        if (!it || !it.due || it.due > today) continue;
        const age = daysBetween(it.addedDate || today, today);
        if (it.status === 'mastered' || age > 30) daur.push(key);
        else if (age <= 7) sabaq.push(key);
        else sabqi.push(key);
    }
    const sortKeys = (arr) => arr.sort((a, b) => {
        const pa = parseRefKey(a); const pb = parseRefKey(b);
        return pa.surah - pb.surah || pa.ayah - pb.ayah;
    });
    return {
        newRefs,
        sabaq: sortKeys(sabaq),
        sabqi: sortKeys(sabqi),
        daur: sortKeys(daur),
        dueCount: sabaq.length + sabqi.length + daur.length,
    };
}

/* Mark refs as newly learned (first review tomorrow). Returns new state. */
export function markNewLearned(state, refs, verseCounts, today = todayStr()) {
    const items = { ...(state.items || {}) };
    for (const r of refs || []) {
        const k = refKey(r.surah, r.ayah);
        if (items[k]) continue;
        items[k] = {
            surah: Number(r.surah), ayah: Number(r.ayah),
            strength: 2, intervalDays: 1, due: addDays(today, 1),
            reps: 0, lapses: 0, addedDate: today, lastReviewed: today, status: 'learning',
        };
    }
    let plan = state.plan;
    if (plan && (refs || []).length) {
        const last = refs[refs.length - 1];
        plan = { ...plan, cursor: advanceCursor(last, 1, verseCounts) };
    }
    return { ...state, items, plan };
}

/* ---------- spaced review (SM-2-lite) ----------
 * grade 1-5 (see GRADES). 1-2: forgotten — back to tomorrow, strength
 * drops. 3: stays at one day. 4-5: interval grows (x1.8 / x2.5),
 * strength rises; strong + long interval = mastered. */
export function gradeItem(item, grade, today = todayStr()) {
    const g = clampInt(grade, 1, 5, 3);
    const it = { ...(item || {}) };
    const prevInterval = Number(it.intervalDays) || 0;
    let interval = 1;
    let strength = Number(it.strength) || 0;
    if (g <= 2) {
        interval = 1;
        strength = Math.max(0, strength - 2);
        it.lapses = (Number(it.lapses) || 0) + 1;
    } else if (g === 3) {
        interval = 1;
        strength = Math.max(1, strength);
    } else if (g === 4) {
        interval = prevInterval <= 1 ? 2 : Math.round(prevInterval * 1.8);
        strength = Math.min(5, strength + 1);
    } else {
        interval = prevInterval <= 1 ? 3 : Math.round(prevInterval * 2.5);
        strength = Math.min(5, strength + 1);
    }
    it.intervalDays = interval;
    it.strength = strength;
    it.due = addDays(today, interval);
    it.reps = (Number(it.reps) || 0) + 1;
    it.lastReviewed = today;
    it.status = (strength >= 4 && interval >= 14) ? 'mastered' : (strength >= 2 ? 'review' : 'learning');
    return it;
}

export function applyGrade(state, key, grade, today = todayStr()) {
    const items = { ...(state.items || {}) };
    const it = items[key];
    if (!it) return state;
    items[key] = gradeItem(it, grade, today);
    return { ...state, items };
}

/* ---------- repetition queue ----------
 * Repeat each ayah in the range `count` times in a row (classic
 * memorization loop). Pure: the player walks this queue. */
export function buildRepeatQueue(refs, count) {
    const n = clampInt(count, 1, 20, 3);
    const out = [];
    for (const r of refs || []) {
        for (let rep = 1; rep <= n; rep++) {
            out.push({ surah: Number(r.surah), ayah: Number(r.ayah), rep, of: n });
        }
    }
    return out;
}

/* ---------- hide mode ----------
 * Which ayahs of a page are hidden in memorization mode.
 * 'all': every ayah. 'half': the second half. 'first-word': no ayah is
 * fully hidden — the renderer hides only the first word of each ayah. */
export function hiddenAyahIndexes(mode, total) {
    const n = Math.max(0, Number(total) || 0);
    if (mode === 'all') return Array.from({ length: n }, (_, i) => i);
    if (mode === 'half') {
        const start = Math.ceil(n / 2);
        return Array.from({ length: n - start }, (_, i) => start + i);
    }
    return [];
}

/* ---------- quiz ----------
 * Questions are built ONLY from the verbatim verse text passed in.
 * Deterministic with a seed (same seed → same quiz), so tests are stable. */
function mulberry32(seed) {
    let a = Number(seed) >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffle(arr, rand) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function pickDistractors(pool, correct, n, rand) {
    const seen = new Set([correct]);
    const out = [];
    const shuffled = shuffle(pool.filter((x) => !seen.has(x)), rand);
    for (const x of shuffled) {
        if (out.length >= n) break;
        seen.add(x);
        out.push(x);
    }
    return out;
}

/* surahVerses: [{ id, ar }] sorted by id. allVerses: [{ surah, ayah, text }]
 * for similar-ayah questions. Returns [{ id, type, surah, ayah, prompt,
 * promptAyah, options: [{ key, text }], answerKey, hint }]. */
export function buildQuiz({ surah, surahVerses, allVerses = [], similarGroups = [], count = 5, seed = 1 } = {}) {
    const verses = (surahVerses || []).filter((v) => v && v.ar);
    if (verses.length < 4) return [];
    const rand = mulberry32(seed);
    const types = ['complete', 'next', 'prev', 'missing', 'order'];
    const hasSimilar = (similarGroups || []).some((g) => g.some((v) => Number(v.surah) === Number(surah)));
    if (hasSimilar) types.push('similar');
    const questions = [];
    const used = new Set();
    let guard = 0;
    const n = clampInt(count, 1, 20, 5);
    while (questions.length < n && guard++ < 60) {
        const type = types[Math.floor(rand() * types.length)];
        const idx = Math.floor(rand() * verses.length);
        const v = verses[idx];
        const sig = `${type}:${v.id}`;
        if (used.has(sig)) continue;
        used.add(sig);
        if (type === 'complete') {
            const words = String(v.ar).split(/\s+/).filter(Boolean);
            if (words.length < 4) continue;
            const blank = 1 + Math.floor(rand() * (words.length - 2));
            const correct = words[blank];
            const pool = verses.flatMap((x) => String(x.ar).split(/\s+/).filter(Boolean));
            const distract = pickDistractors(pool, correct, 3, rand);
            if (distract.length < 3) continue;
            const shown = [...words];
            shown[blank] = '…';
            questions.push({
                id: `q${questions.length + 1}`, type, surah: Number(surah), ayah: Number(v.id),
                prompt: 'أكمل الآية بالكلمة الناقصة:', promptAyah: shown.join(' '),
                options: shuffle([{ key: 'a', text: correct }, ...distract.map((t, i) => ({ key: String.fromCharCode(98 + i), text: t }))], rand),
                answerKey: 'a', hint: '',
            });
        } else if (type === 'next') {
            if (idx >= verses.length - 1) continue;
            const correct = verses[idx + 1].ar;
            const distract = pickDistractors(verses.map((x) => x.ar), correct, 3, rand);
            if (distract.length < 3) continue;
            questions.push({
                id: `q${questions.length + 1}`, type, surah: Number(surah), ayah: Number(v.id),
                prompt: 'ما الآية التي تأتي بعد هذه الآية؟', promptAyah: v.ar,
                options: shuffle([{ key: 'a', text: correct }, ...distract.map((t, i) => ({ key: String.fromCharCode(98 + i), text: t }))], rand),
                answerKey: 'a', hint: '',
            });
        } else if (type === 'prev') {
            if (idx <= 0) continue;
            const correct = verses[idx - 1].ar;
            const distract = pickDistractors(verses.map((x) => x.ar), correct, 3, rand);
            if (distract.length < 3) continue;
            questions.push({
                id: `q${questions.length + 1}`, type, surah: Number(surah), ayah: Number(v.id),
                prompt: 'ما الآية التي تأتي قبل هذه الآية؟', promptAyah: v.ar,
                options: shuffle([{ key: 'a', text: correct }, ...distract.map((t, i) => ({ key: String.fromCharCode(98 + i), text: t }))], rand),
                answerKey: 'a', hint: '',
            });
        } else if (type === 'missing') {
            if (idx + 3 >= verses.length) continue;
            const run = verses.slice(idx, idx + 4);
            const miss = 1 + Math.floor(rand() * 2);
            const correct = run[miss].ar;
            const distract = pickDistractors(verses.map((x) => x.ar), correct, 3, rand);
            if (distract.length < 3) continue;
            questions.push({
                id: `q${questions.length + 1}`, type, surah: Number(surah), ayah: Number(run[miss].id),
                prompt: 'أي آية مفقودة من هذا المقطع؟',
                promptAyah: run.map((x, i) => (i === miss ? '﴿ … ﴾' : x.ar)).join(' ۝ '),
                options: shuffle([{ key: 'a', text: correct }, ...distract.map((t, i) => ({ key: String.fromCharCode(98 + i), text: t }))], rand),
                answerKey: 'a', hint: '',
            });
        } else if (type === 'order') {
            if (idx + 3 >= verses.length) continue;
            const run = verses.slice(idx, idx + 4);
            questions.push({
                id: `q${questions.length + 1}`, type, surah: Number(surah), ayah: Number(run[0].id),
                prompt: 'رتّب الآيات بالترتيب الصحيح (اضغط عليها بالترتيب):',
                promptAyah: '',
                options: shuffle(run.map((x, i) => ({ key: String(x.id), text: x.ar })), rand),
                answerKey: run.map((x) => String(x.id)).join(','),
                hint: '',
            });
        } else if (type === 'similar') {
            const group = (similarGroups || []).find((g) => g.some((x) => Number(x.surah) === Number(surah) && Number(x.ayah) === Number(v.id)));
            if (!group || group.length < 2) continue;
            const twin = group.find((x) => !(Number(x.surah) === Number(surah) && Number(x.ayah) === Number(v.id)));
            if (!twin) continue;
            const pool = (allVerses || []).filter((x) => !(Number(x.surah) === Number(twin.surah) && Number(x.ayah) === Number(twin.ayah))).map((x) => x.text);
            const distract = pickDistractors(pool, twin.text, 2, rand);
            if (distract.length < 2) continue;
            questions.push({
                id: `q${questions.length + 1}`, type, surah: Number(surah), ayah: Number(v.id),
                prompt: 'أي آية تشبه هذه الآية؟ (ميّز بين المتشابهات)', promptAyah: v.ar,
                options: shuffle([{ key: 'a', text: twin.text }, ...distract.map((t, i) => ({ key: String.fromCharCode(98 + i), text: t }))], rand),
                answerKey: 'a',
                hint: `الآية المشابهة في سورة ${twin.surah} آية ${twin.ayah}`,
            });
        }
    }
    return questions;
}

/* ---------- error log + weak spots ---------- */
export function logError(state, { surah, ayah, kind = 'quiz', note = '' } = {}) {
    const errors = [...(state.errors || [])];
    const s = Number(surah); const a = Number(ayah);
    const found = errors.find((e) => e.surah === s && e.ayah === a && e.kind === kind);
    if (found) {
        found.count = (Number(found.count) || 0) + 1;
        found.date = todayStr();
        if (note) found.note = String(note).slice(0, 120);
    } else {
        errors.unshift({ id: makeId('err'), surah: s, ayah: a, kind, date: todayStr(), count: 1, note: String(note || '').slice(0, 120) });
    }
    return { ...state, errors: errors.slice(0, 500) };
}

export function weakSpots(state, limit = 10) {
    const byAyah = new Map();
    const bySurah = new Map();
    for (const e of state.errors || []) {
        const k = refKey(e.surah, e.ayah);
        byAyah.set(k, (byAyah.get(k) || 0) + (Number(e.count) || 1));
        bySurah.set(Number(e.surah), (bySurah.get(Number(e.surah)) || 0) + (Number(e.count) || 1));
    }
    return {
        ayahs: [...byAyah.entries()]
            .map(([key, count]) => ({ ...parseRefKey(key), count }))
            .sort((a, b) => b.count - a.count || a.surah - b.surah || a.ayah - b.ayah)
            .slice(0, limit),
        surahs: [...bySurah.entries()]
            .map(([surah, count]) => ({ surah, count }))
            .sort((a, b) => b.count - a.count || a.surah - b.surah)
            .slice(0, limit),
    };
}

/* ---------- sessions + heatmap ---------- */
export function recordSession(state, { type = 'quiz', date = todayStr(), surah = 0, from = 0, to = 0, correct = 0, total = 0 } = {}) {
    const sessions = [...(state.sessions || [])];
    sessions.unshift({ id: makeId('ses'), date, type, surah: Number(surah), from: Number(from), to: Number(to), correct: Number(correct), total: Number(total) });
    return { ...state, sessions: sessions.slice(0, 365) };
}

export function heatmap(state, days = 84, today = todayStr()) {
    const map = {};
    for (let i = 0; i < days; i++) {
        const d = addDays(today, -i);
        map[d] = { date: d, sessions: 0, errors: 0, correct: 0, total: 0 };
    }
    for (const s of state.sessions || []) {
        if (map[s.date]) {
            map[s.date].sessions += 1;
            map[s.date].correct += Number(s.correct) || 0;
            map[s.date].total += Number(s.total) || 0;
        }
    }
    for (const e of state.errors || []) {
        if (map[e.date]) map[e.date].errors += Number(e.count) || 1;
    }
    return Object.values(map).sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function accuracy(state) {
    let correct = 0; let total = 0;
    for (const s of state.sessions || []) {
        correct += Number(s.correct) || 0;
        total += Number(s.total) || 0;
    }
    return { correct, total, percent: total ? Math.round((correct / total) * 100) : 0, sessions: (state.sessions || []).length };
}

/* ---------- recordings metadata (audio bytes live in IndexedDB) ---------- */
export function addRecording(state, meta) {
    const recordings = [...(state.recordings || [])];
    recordings.unshift({
        id: meta.id || makeId('rec'),
        surah: Number(meta.surah), ayah: Number(meta.ayah),
        createdAt: meta.createdAt || Date.now(),
        durationMs: Number(meta.durationMs) || 0,
        mime: String(meta.mime || ''),
        hidden: false,
    });
    return { ...state, recordings: recordings.slice(0, 200) };
}

/* NO-DELETE RULE: recordings are hidden, never deleted — a hidden
 * recording moves to the «مخفية» section and can be restored. */
export function hideRecording(state, id) {
    return { ...state, recordings: (state.recordings || []).map((r) => (r.id === id ? { ...r, hidden: true } : r)) };
}
export function unhideRecording(state, id) {
    return { ...state, recordings: (state.recordings || []).map((r) => (r.id === id ? { ...r, hidden: false } : r)) };
}

/* ---------- persistence ---------- */
export function emptyState() {
    return { plan: null, items: {}, errors: [], sessions: [], recordings: [] };
}

function safeStorage() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage;
    } catch (_) {
        return null;
    }
}

export function loadState() {
    const store = safeStorage();
    if (!store) return emptyState();
    let raw;
    try { raw = store.getItem(STORAGE_KEY); } catch (_) { return emptyState(); }
    if (!raw) return emptyState();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return emptyState(); }
    if (!parsed || typeof parsed !== 'object') return emptyState();
    return {
        plan: parsed.plan && typeof parsed.plan === 'object' ? parsed.plan : null,
        items: parsed.items && typeof parsed.items === 'object' ? parsed.items : {},
        errors: Array.isArray(parsed.errors) ? parsed.errors : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        recordings: Array.isArray(parsed.recordings) ? parsed.recordings : [],
    };
}

export function saveState(state) {
    const store = safeStorage();
    if (!store) return false;
    try {
        store.setItem(STORAGE_KEY, JSON.stringify(state || emptyState()));
        try { store.setItem(HIFZ_UPDATED_KEY, String(Date.now())); } catch (_) {}
        return true;
    } catch (_) {
        return false;
    }
}
