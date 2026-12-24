/* السير — pure helpers over resources/data/seer.json (سيرة النبي ﷺ
 * وسير الصحابة، نصوص حرفية من ابن هشام وسير أعلام النبلاء).
 * The religious text is NEVER edited here: a person's sections are
 * composed verbatim, each under its own heading, so the premium
 * reader paginates them (page-turn or scroll, TOC, search, pen,
 * notes, resume) exactly like a book. */

export function seerahPeople(data) {
    const people = Array.isArray(data?.people) ? data.people : [];
    return [...people]
        .filter((p) => p && p.id && p.name && Array.isArray(p.sections) && p.sections.length)
        .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

/* Verbatim composition: "## <heading>\n\n<text>" per section. The
 * reader strips the ## marker and renders the heading; the section
 * text itself is byte-for-byte the bundled text. */
export function composeSeerahText(person) {
    return (person?.sections || [])
        .map((s) => `## ${String(s.heading || '').trim()}\n\n${String(s.text || '').trim()}`)
        .join('\n\n');
}

export function seerahStats(person) {
    const sections = person?.sections || [];
    const chars = sections.reduce((n, s) => n + String(s.text || '').length, 0);
    return { sections: sections.length, chars, words: Math.round(chars / 6) };
}

export function filterSeerah(people, query) {
    const q = String(query || '').trim();
    if (!q) return people;
    return people.filter((p) => `${p.name} ${p.title || ''}`.includes(q));
}
