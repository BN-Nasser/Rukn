/* Rukn 1.1.17 — آية اليوم / حديث اليوم + أدعية المناسبات.
 *
 * ONE shared daily source — every surface that shows "today's ayah"
 * (the Adhkar page, the Home screen card, the daily notification) MUST
 * read it through here, so the ayah, the rotation and the notification
 * can never diverge into two different "ayah of the day" features.
 * Pure logic: no Electron, no DOM — importable from the renderer, the
 * main process (notifications.service) and plain-node tests.
 *
 * - Ayah of the day: deterministic pick from the bundled Quran text
 *   (resources/data/quran.json — VERBATIM Uthmani text, already in the
 *   app). Index = day-of-year % total ayahs (6236), so every device
 *   shows the same ayah on the same day, offline, with no server.
 * - Hadith of the day: one hadith per day of the month, from the
 *   bundled dataset resources/data/daily-hadith.json — 30 hadiths from
 *   الأربعون النووية, VERBATIM from sunnah.com/nawawi40, each with
 *   narrator + source + grading. Day 1 → hadith 1 … day 30 → hadith 30;
 *   day 31 re-uses hadith 1.
 * - Occasion duas: Hisn al-Muslim chapters grouped by occasion
 *   (travel, food, difficulty, …). The text + audio come from the
 *   bundled hisnmuslim.json (chapter audio + per-dua audio) — this
 *   module only groups; it never rewrites religious text.
 */

export const DAILY_DEFAULT_TIME = '08:00';
/* Deep-link the daily notification (and the Home card) opens. The
 * Adhkar page reads route.query.section for its initial section. */
export const DAILY_ROUTE = '/adhkar?section=daily';

/** Day-of-year, 1-based (Jan 1 → 1). Local time, like the existing
 * dhikr-of-the-day in AdhkarPage. */
export function dayOfYear(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    /* Rukn 1.1.21: compute over UTC calendar days, not local epoch ms —
     * on DST-switch days (Africa/Cairo) the local day is 23/25 h long,
     * which made two dates share one day-of-year (duplicate ayah) and
     * skipped the next one. */
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86_400_000);
}

/** Local calendar day 'YYYY-MM-DD'. */
export function localDateKey(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * Flatten the bundled quran.json (114 surahs; verses live in
 * Array_Verses as one inner array, or an object keyed by index —
 * same shape QuranPage.versesOf handles) into one ordered list of
 * ayahs: [{ surah, surahName, ayah, text }]. The text is VERBATIM
 * from the bundled dataset — this function never edits it.
 */
export function flattenAyahs(quran) {
    const out = [];
    for (const s of Array.isArray(quran) ? quran : []) {
        /* Same shape as QuranPage.versesOf: Array_Verses is [verses] —
         * one inner array — or an object { "0": {...}, ... }. */
        const holder = Array.isArray(s.Array_Verses) ? s.Array_Verses[0] : s.Array_Verses;
        const verses = Array.isArray(holder)
            ? holder
            : Object.values(holder || {}).sort((a, b) => a.id - b.id);
        for (const v of verses) {
            const text = String(v && v.ar != null ? v.ar : '').trim();
            if (!text) continue;
            out.push({
                surah: Number(s.Number),
                surahName: s.Name || '',
                ayah: Number(v.id),
                text,
            });
        }
    }
    return out;
}

/** Today's ayah: deterministic by day-of-year, same on every device. */
export function getDailyAyah(quran, date = new Date()) {
    const all = flattenAyahs(quran);
    if (!all.length) return null;
    return all[dayOfYear(date) % all.length];
}

/** The hadith dataset is { hadiths: [...] } (daily-hadith.json). */
export function hadithList(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.hadiths)) return data.hadiths;
    return [];
}

/**
 * Today's hadith: (day-of-month − 1) % 30 → hadiths 1..30 rotate with
 * the month, so the same date always shows the same hadith.
 */
export function getDailyHadith(data, date = new Date()) {
    const list = hadithList(data);
    if (!list.length) return null;
    const d = date instanceof Date ? date : new Date(date);
    return list[(d.getDate() - 1) % list.length];
}

/** { dateKey, ayah, hadith } — the whole daily pair in one call. */
export function getDailyPair(quran, hadithData, date = new Date()) {
    return {
        dateKey: localDateKey(date),
        ayah: getDailyAyah(quran, date),
        hadith: getDailyHadith(hadithData, date),
    };
}

/** Daily reminder switch: ON unless explicitly false (same convention
 * as kahf_reminder / mulk_reminder). */
export function dailyReminderEnabled(settings) {
    return !settings || settings.daily_reminder !== false;
}

/** Share/copy text for an ayah — verbatim text + its reference. */
export function shareTextForAyah(ayah) {
    if (!ayah) return '';
    return `﴿${ayah.text}﴾\nسورة ${ayah.surahName} — الآية ${ayah.ayah}\n— آية اليوم · تطبيق رُكن`;
}

/** Share/copy text for a hadith — verbatim text + narrator + source. */
export function shareTextForHadith(hadith) {
    if (!hadith) return '';
    return `قال رسول الله ﷺ: "${hadith.text}"\n— ${hadith.narrator || ''} · ${hadith.source || ''}${hadith.grade ? ` (${hadith.grade})` : ''}\n— حديث اليوم · تطبيق رُكن`;
}

/* ---------------- أدعية المناسبات ----------------
 * Hisn al-Muslim chapter ids grouped by occasion. Every chapter
 * (1..132) appears in EXACTLY ONE group — the test asserts this
 * against the bundled hisnmuslim.json, so a future chapter can never
 * silently fall out of the occasions view. `icon` is a lucide-react
 * icon name (all already used elsewhere in the app). */

export const OCCASIONS = [
    { id: 'daily', title: 'أذكار اليوم والليلة', icon: 'Sparkles', chapterIds: [1, 4, 5, 14, 15, 16, 17, 45, 77, 78, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 106, 107, 108, 109, 110, 111, 112, 113, 114, 122, 123, 125, 127, 128, 129, 130, 131, 132] },
    { id: 'prayer', title: 'الصلاة والوضوء', icon: 'Hand', chapterIds: [6, 7, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 32, 33, 42, 44] },
    { id: 'sleep', title: 'النوم والاستيقاظ', icon: 'Moon', chapterIds: [2, 3, 29, 30, 31] },
    { id: 'mosque-home', title: 'المسجد والمنزل', icon: 'Landmark', chapterIds: [8, 9, 10, 11, 12, 13] },
    { id: 'food', title: 'الطعام والشراب', icon: 'UtensilsCrossed', chapterIds: [68, 69, 70, 71, 72, 73, 74, 75, 76] },
    { id: 'difficulty', title: 'الهم والكرب والشدة', icon: 'Flame', chapterIds: [34, 35, 36, 37, 38, 39, 40, 41, 43, 46, 82, 83, 124, 126] },
    { id: 'sickness', title: 'المرض والعيادة', icon: 'Heart', chapterIds: [48, 49, 50, 51, 52, 53, 57] },
    { id: 'travel', title: 'السفر والركوب', icon: 'Compass', chapterIds: [95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105] },
    { id: 'weather', title: 'المطر والريح والرعد', icon: 'Cloud', chapterIds: [61, 62, 63, 64, 65, 66, 67] },
    { id: 'marriage', title: 'الزواج والأسرة', icon: 'Users', chapterIds: [47, 79, 80, 81] },
    { id: 'funerals', title: 'الجنائز والتعزية', icon: 'ScrollText', chapterIds: [54, 55, 56, 58, 59, 60] },
    { id: 'hajj', title: 'الحج والعمرة', icon: 'MapPin', chapterIds: [115, 116, 117, 118, 119, 120, 121] },
];

/** The occasion a Hisn chapter id belongs to, or null. */
export function occasionOfChapter(chapterId) {
    const id = Number(chapterId);
    return OCCASIONS.find((o) => o.chapterIds.includes(id)) || null;
}

/**
 * Group Hisn chapters by occasion: [{ id, title, icon, chapters: [{id,
 * category, array, audio, ...}] }]. Chapters whose id is not in any
 * occasion (a future Hisn addition) fall into a trailing 'أدعية أخرى'
 * group — nothing is ever dropped from the view.
 */
export function groupHisnByOccasion(chapters) {
    const list = Array.isArray(chapters) ? chapters : [];
    const byId = new Map(list.map((c) => [Number(c.id), c]));
    const groups = OCCASIONS.map((o) => ({
        ...o,
        chapters: o.chapterIds.map((id) => byId.get(id)).filter(Boolean),
    })).filter((g) => g.chapters.length > 0);
    const known = new Set(OCCASIONS.flatMap((o) => o.chapterIds));
    const rest = list.filter((c) => !known.has(Number(c.id)));
    if (rest.length) {
        groups.push({ id: 'other', title: 'أدعية أخرى', icon: 'Sparkles', chapterIds: rest.map((c) => Number(c.id)), chapters: rest });
    }
    return groups;
}

