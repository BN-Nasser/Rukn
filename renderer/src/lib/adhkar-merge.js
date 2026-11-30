/* Rukn 1.1.16 — merging the Hisn al-Muslim chapters into the unified
 * Adhkar tab. Dedup only: a Hisn item whose text already exists among
 * the Adhkar items (e.g. the morning adhkar) is removed from the Hisn
 * list — the content still exists once, in the Adhkar section, so
 * nothing unique is lost. Pure functions, no I/O, testable in node. */

/* Arabic text normalisation for comparison: strip tashkeel and the
 * tatweel, unify alef/ya/teh-marbuta, drop ornaments and punctuation,
 * collapse whitespace. Two texts that differ only by diacritics or
 * spelling variants compare equal. */
export function normalizeArabic(text) {
    return String(text || '')
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/[۝۞﴿﴾«»"''""(){}\[\]]/g, ' ')
        .replace(/[.,،؛:!?؟…\-_/\\|@#\$%\^&\*\+=~`<>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/* A Hisn item duplicates an Adhkar item when the normalised texts are
 * equal, or when one contains the other and the shorter text is long
 * enough (>= 30 chars) that the match cannot be a generic short phrase. */
export function isDuplicateDhikr(hisnText, adhkarTexts) {
    const n = normalizeArabic(hisnText);
    if (!n) return false;
    for (const t of adhkarTexts || []) {
        const a = normalizeArabic(t);
        if (!a) continue;
        if (n === a) return true;
        const short = n.length < a.length ? n : a;
        const long = n.length < a.length ? a : n;
        if (short.length >= 30 && long.includes(short)) return true;
    }
    return false;
}

/* Deduplicate Hisn chapters against the flattened Adhkar items.
 * hisn: [{ id, category, audio, array: [{ id, text }] }]
 * adhkarItems: flattened adhkar [{ adhkar, title, ... }] (text in `adhkar`).
 * Returns { chapters, removedItems, removedChapters, keptItems, totalItems }.
 * A chapter whose items are ALL duplicates is dropped entirely; a chapter
 * with some items left is kept with only the remaining items. */
export function dedupeHisnChapters(hisn, adhkarItems) {
    const adhkarTexts = (Array.isArray(adhkarItems) ? adhkarItems : [])
        .map((z) => z && z.adhkar)
        .filter(Boolean);
    const chapters = [];
    let removedItems = 0;
    let removedChapters = 0;
    let keptItems = 0;
    let totalItems = 0;
    for (const ch of Array.isArray(hisn) ? hisn : []) {
        const items = Array.isArray(ch && ch.array) ? ch.array : [];
        totalItems += items.length;
        const kept = items.filter((it) => {
            const dup = isDuplicateDhikr(it && it.text, adhkarTexts);
            if (dup) removedItems += 1;
            return !dup;
        });
        if (kept.length === 0) {
            removedChapters += 1;
            continue;
        }
        keptItems += kept.length;
        chapters.push({ ...ch, array: kept });
    }
    return { chapters, removedItems, removedChapters, keptItems, totalItems };
}
