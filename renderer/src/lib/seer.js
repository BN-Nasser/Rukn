/* Rukn 1.1.7 — book "السير": biographies of the Prophet ﷺ and the Companions.
 * Rukn 1.1.8 (verbatim rework) — bundled texts are VERBATIM excerpts
 * (مقتطف حرفي) from the classical sources, never agent-written summaries:
 * the Prophet from Ibn Hisham's «السيرة النبوية», the Companions from
 * Al-Dhahabi's «سير أعلام النبلاء» (with the Siyar editor's own
 * cross-references to «أسد الغابة» and «الإصابة» in the entry source).
 * Every bundled section carries { verbatim: true, citation: { book,
 * author, edition, volume (or null), page, section, url } } and the
 * validation below rejects any section missing them.
 * Pure helpers, no imports, testable in node.
 *
 * Bundled entry shape (resources/data/seer.json):
 *   { id, name, title, dates, category: 'prophet' | 'companion', order,
 *     sections: [{ heading, text, verbatim: true, citation }],
 *     virtues, source, sourceUrl }
 * User-added biographies live in the main process custom-content store
 * (type 'seer': { name, title, dates, text, source, toc }) and are merged
 * in with `_custom: true` and a single "السيرة" section. */

export const SEER_CATEGORIES = {
    prophet: 'سيرة النبي ﷺ',
    companion: 'سير الصحابة',
};

function cleanStr(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
}

/** Split a biography text into paragraphs on blank lines. */
export function splitParagraphs(text) {
    return String(text || '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
}

/** Validate + normalize one section citation. Returns null when the
 * citation is missing its book, author, or printed page — a bundled
 * verbatim excerpt is worthless without its exact source. Volume may be
 * null for front sections whose printed pagination is by section name
 * (e.g. «سير الخلفاء الراشدين», paginated on its own). */
export function normalizeSeerCitation(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const book = cleanStr(raw.book, 200);
    const author = cleanStr(raw.author, 200);
    const edition = cleanStr(raw.edition, 200);
    const section = cleanStr(raw.section, 200);
    const url = cleanStr(raw.url, 500);
    const volume = raw.volume == null ? null : Math.floor(Number(raw.volume));
    const page = Math.floor(Number(raw.page));
    if (!book || !author || !Number.isFinite(page) || page < 1) return null;
    return {
        book,
        author,
        edition,
        volume: Number.isFinite(volume) && volume >= 1 ? volume : null,
        page,
        section,
        url,
    };
}

/** One-line Arabic display of a citation, e.g.
 * «سير أعلام النبلاء — الذهبي، ج 1، ص 24» or
 * «سير أعلام النبلاء — الذهبي، سير الخلفاء الراشدين، ص 12» or
 * «السيرة النبوية — ابن هشام، ج 1، ص 294». */
export function formatCitation(c) {
    const cit = normalizeSeerCitation(c);
    if (!cit) return '';
    const parts = [cit.book + ' — ' + cit.author];
    if (cit.section) parts.push(cit.section);
    if (cit.volume != null) parts.push('ج ' + cit.volume);
    parts.push('ص ' + cit.page);
    return parts.join('، ');
}

/** Validate + normalize one bundled entry. Returns the entry or null.
 * Rukn 1.1.8: every section must be a verbatim excerpt (verbatim: true)
 * with a full citation (book, author, page) — a section missing either
 * invalidates the whole entry, so bad data can never slip in silently. */
export function normalizeSeerEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const id = cleanStr(entry.id, 100);
    const name = cleanStr(entry.name, 200);
    const title = cleanStr(entry.title, 300);
    const dates = cleanStr(entry.dates, 100);
    const category = entry.category === 'prophet' ? 'prophet' : 'companion';
    const order = Number.isFinite(Number(entry.order)) ? Number(entry.order) : 0;
    const sections = [];
    for (const s of (Array.isArray(entry.sections) ? entry.sections : [])) {
        const heading = cleanStr(s && s.heading, 200);
        const text = cleanStr(s && s.text, 50000);
        if (!heading || !text) return null;
        if (!s || s.verbatim !== true) return null;
        const citation = normalizeSeerCitation(s && s.citation);
        if (!citation) return null;
        sections.push({ heading, text, verbatim: true, citation });
    }
    const virtues = cleanStr(entry.virtues, 2000);
    const source = cleanStr(entry.source, 500);
    const sourceUrl = cleanStr(entry.sourceUrl, 500);
    if (!id || !name || !title || !dates || sections.length === 0 || !source) return null;
    return { id, name, title, dates, category, order, sections, virtues, source, sourceUrl, _custom: false };
}

/** Validate a whole bundled seer file. Returns { ok, people, errors }. */
export function validateSeerData(data) {
    const errors = [];
    const raw = data && Array.isArray(data.people) ? data.people : [];
    if (!raw.length) return { ok: false, people: [], errors: ['empty'] };
    const seen = new Set();
    const people = [];
    for (const entry of raw) {
        const n = normalizeSeerEntry(entry);
        if (!n) { errors.push('invalid:' + String(entry && entry.id || '?')); continue; }
        if (seen.has(n.id)) { errors.push('duplicate:' + n.id); continue; }
        seen.add(n.id);
        people.push(n);
    }
    people.sort((a, b) => a.order - b.order);
    return { ok: errors.length === 0 && people.length > 0, people, errors };
}

/** Convert one user-added 'seer' custom item into a bundled-shaped entry. */
export function customSeerToEntry(item) {
    if (!item || item.type !== 'seer') return null;
    const name = cleanStr(item.name, 200);
    const text = cleanStr(item.text, 50000);
    if (!name || !text) return null;
    /* Rukn 1.1.8: optional manual TOC from the add-biography form
     * ({ title, page } — page = target section, 1-based). */
    const toc = (Array.isArray(item.toc) ? item.toc : [])
        .map((e) => ({ title: cleanStr(e && e.title, 200), page: Math.floor(Number(e && e.page)) }))
        .filter((e) => e.title && Number.isFinite(e.page) && e.page >= 1);
    return {
        id: 'custom:' + String(item.id || ''),
        name,
        title: cleanStr(item.title, 300) || 'سيرة أضافها المستخدم',
        dates: cleanStr(item.dates, 100),
        category: 'companion',
        order: 10000 + (Number(item.createdAt) || 0),
        sections: [{ heading: 'السيرة', text }],
        virtues: cleanStr(item.fadl, 2000),
        source: cleanStr(item.source, 500) || 'إضافة المستخدم',
        toc,
        _custom: true,
        _customId: item.id,
        shareStatus: item.shareStatus || 'private',
        shareIssueUrl: item.shareIssueUrl || '',
        shareIssueNumber: Number(item.shareIssueNumber) || 0,
        shareNote: item.shareNote || '',
    };
}

/**
 * Merge user-added biographies after the bundled ones (new array, inputs
 * untouched). Bundled entries keep their order; custom ones follow,
 * oldest first.
 */
export function mergeCustomSeer(bundledPeople, customItems) {
    const base = (Array.isArray(bundledPeople) ? bundledPeople : [])
        .map((p) => ({ ...p }))
        .sort((a, b) => (a.order || 0) - (b.order || 0));
    const customs = (Array.isArray(customItems) ? customItems : [])
        .filter((x) => x && x.type === 'seer')
        .map(customSeerToEntry)
        .filter(Boolean)
        .sort((a, b) => a.order - b.order);
    return [...base, ...customs];
}

export function getSeerById(people, id) {
    return (Array.isArray(people) ? people : []).find((p) => p && p.id === String(id)) || null;
}

/** Search by name or title (Arabic substring match, tolerant of diacritics). */
export function searchSeer(people, query) {
    const q = String(query || '').trim();
    if (!q) return Array.isArray(people) ? people : [];
    const norm = (s) => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').toLowerCase();
    const nq = norm(q);
    return (Array.isArray(people) ? people : []).filter(
        (p) => norm(p.name).includes(nq) || norm(p.title).includes(nq),
    );
}

export function prophetEntry(people) {
    return (Array.isArray(people) ? people : []).find((p) => p && p.category === 'prophet') || null;
}

export function companionEntries(people) {
    return (Array.isArray(people) ? people : []).filter((p) => p && p.category === 'companion');
}
