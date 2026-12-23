/* Library on SQLite (bundled library.db, FTS5 search). Same API shape and the same
 * item content as the desktop engine; only the storage and ranking engine differ. */
import { Native } from './native';
import { highlight, tokenize, levDistance } from '../../../electron/core/search/searcher.mjs';
import { toSearchKey } from '../../../electron/core/library/normalize.mjs';

const TYPES = ['quiz', 'khutbahs', 'fatwa', 'history'];
const DB_VERSION = '1';
let opening = null;
export function open(onProgress) {
    if (!opening) {
        let off = null;
        if (onProgress) Native.addListener('dbProgress', onProgress).then((h) => { off = h; }).catch(() => {});
        opening = Native.dbOpen({ version: DB_VERSION, size: Number(window.__RUKN_DB_SIZE || 0) })
            .then((r) => { if (off) off.remove(); return r; })
            .catch((e) => { opening = null; throw e; });
    }
    return opening;
}
async function q(sql, params = []) {
    await open();
    const r = await Native.dbQuery({ sql, params });
    return r.rows || [];
}
const parse = (v, d) => { try { return JSON.parse(v); } catch (_) { return d; } };
const summaryOf = (r) => ({
    id: r.id, type: r.type, title: r.title, summary: (r.summary || '').slice(0, 200),
    categories: parse(r.categories, []), author: r.author || '', dateText: r.dateText || '',
    readingTime: r.readingTime || 0, popularity: r.popularity || 0, hasAudio: Boolean(r.hasAudio),
    breadcrumbs: parse(r.breadcrumbs, []), dateIso: r.dateIso || '', createdAt: r.dateIso || '',
});
const SUMMARY_COLS = 'i.id,i.type,i.title,substr(i.summary,1,200) AS summary,i.categories,i.author,i.dateText,i.readingTime,i.popularity,i.hasAudio,i.breadcrumbs,i.dateIso';

export async function status() {
  try {
    const rows = await q("SELECT v FROM meta WHERE k='meta'");
    const meta = rows[0] ? parse(rows[0].v, {}) : {};
    return { built: Boolean(meta.builtAt), schemaVersion: meta.schemaVersion, builtAt: meta.builtAt, items: meta.totalItems || 0, byType: meta.byType || {}, sources: [], storageBytes: 0 };
  } catch (_) { return { built: false, items: 0, byType: {}, sources: [], storageBytes: 0 }; }
}

export async function item(id) {
    const rows = await q('SELECT json FROM items WHERE id=?', [String(id).slice(0, 100)]);
    if (!rows[0]) return null;
    const it = parse(rows[0].json, null);
    if (!it) return null;
    const { content, ...rest } = it;
    return { ...rest, content: (content || '').slice(0, 100000) };
}

export async function list(opts = {}) {
    const type = opts.type || null;
    const page = Math.max(1, Math.min(10000, Number(opts.page) || 1));
    const perPage = Math.min(10000, Math.max(1, Number(opts.perPage) || 30));
    const types = type ? [type] : TYPES;
    const where = [`i.type IN (${types.map(() => '?').join(',')})`];
    const params = [...types];
    if (opts.category) { where.push('i.rowid IN (SELECT rowid_ FROM item_cats WHERE cat=?)'); params.push(String(opts.category)); }
    if (opts.author) { where.push('i.author=?'); params.push(String(opts.author)); }
    const text = String(opts.q || '').trim().slice(0, 100).toLowerCase();
    if (text) { where.push('(lower(i.title) LIKE ? OR lower(i.summary) LIKE ?)'); params.push('%' + text + '%', '%' + text + '%'); }
    const w = where.join(' AND ');
    const order = (opts.sort === 'popular' ? 'i.popularity DESC' : 'i.sortkey DESC') + ', i.rowid';
    const typeOrder = `CASE i.type ${TYPES.map((t, n) => `WHEN '${t}' THEN ${n}`).join(' ')} ELSE 9 END`;
    const [{ n: total }] = await q(`SELECT count(*) AS n FROM items i WHERE ${w}`, params);
    const rows = await q(`SELECT ${SUMMARY_COLS} FROM items i WHERE ${w} ORDER BY ${typeOrder}, ${order} LIMIT ? OFFSET ?`, [...params, perPage, (page - 1) * perPage]);
    return { items: rows.map(summaryOf), total, page, perPage };
}

export async function categories(type) {
    const rows = type
        ? await q('SELECT cat AS name, count(*) AS count FROM item_cats WHERE type=? GROUP BY cat ORDER BY count DESC, cat', [String(type)])
        : await q('SELECT cat AS name, count(*) AS count FROM item_cats GROUP BY cat ORDER BY count DESC, cat');
    return rows;
}
export async function authors(type) {
    const rows = await q("SELECT DISTINCT author FROM items WHERE type=? AND author<>'' ORDER BY author", [String(type || '')]);
    return rows.map((r) => r.author);
}
export async function related(id) {
    const rows = await q('SELECT json FROM items WHERE id=?', [String(id).slice(0, 100)]);
    const it = rows[0] && parse(rows[0].json, null);
    if (!it || !Array.isArray(it.relatedIds) || !it.relatedIds.length) return [];
    const ids = it.relatedIds.slice(0, 6);
    const out = await q(`SELECT ${SUMMARY_COLS} FROM items i WHERE i.id IN (${ids.map(() => '?').join(',')})`, ids);
    return ids.map((x) => out.find((r) => r.id === x)).filter(Boolean).map(summaryOf);
}
export async function all(type) {
    if (!['quiz', 'history'].includes(type)) return [];
    const out = [];
    for (let off = 0; ; off += 500) {
        const rows = await q('SELECT json FROM items WHERE type=? ORDER BY rowid LIMIT 500 OFFSET ?', [type, off]);
        for (const r of rows) { const it = parse(r.json, null); if (it) out.push(it); }
        if (rows.length < 500) break;
    }
    return out;
}

/* ---------- search (FTS5, BM25, prefix + spelling fallback) ---------- */
const ftsTerm = (t) => '"' + t.replace(/"/g, '') + '"' + (t.length >= 2 ? '*' : '');

async function fuzzyCandidates(token) {
    if (token.length < 3) return [];
    const first = token[0];
    const rows = await q("SELECT term FROM fts_vocab WHERE term >= ? AND term < ? AND length(term) BETWEEN ? AND ? LIMIT 4000", [first, first + '\uffff', token.length - 1, token.length + 2]);
    const out = [];
    for (const r of rows) {
        const d = levDistance(r.term, token);
        if (d <= 1 || (d === 2 && r.term.length >= 9)) out.push([r.term, d]);
    }
    return out.sort((a, b) => a[1] - b[1]).slice(0, 6).map((x) => x[0]);
}

export async function search(query, opts = {}) {
    const text = String(query || '').trim().slice(0, 200);
    if (!text) return { results: [], total: 0 };
    const tokens = tokenize(text);
    if (!tokens.length) return { results: [], total: 0, suggestions: [] };
    const limit = Math.min(60, Number(opts.limit) || 30);
    const offset = Math.max(0, Number(opts.offset) || 0);
    const run = async (match) => {
        const typeSql = opts.type ? ' AND i.type=?' : '';
        const p = opts.type ? [match, opts.type] : [match];
        const [{ n }] = await q(`SELECT count(*) AS n FROM fts JOIN items i ON i.rowid=fts.rowid WHERE fts MATCH ?${typeSql}`, p);
        const rows = n ? await q(`SELECT ${SUMMARY_COLS.replace('substr(i.summary,1,200)', 'i.summary')}, bm25(fts,10,4,1) AS rank FROM fts JOIN items i ON i.rowid=fts.rowid WHERE fts MATCH ?${typeSql} ORDER BY rank LIMIT ? OFFSET ?`, [...p, limit, offset]) : [];
        return { n, rows };
    };
    let res = await run(tokens.map(ftsTerm).join(' AND '));
    let terms = tokens;
    if (res.n === 0) {
        /* spelling fallback: replace each unknown token by close vocabulary terms */
        const parts = [];
        const used = [];
        for (const t of tokens) {
            const c = await fuzzyCandidates(t);
            if (c.length) { parts.push('(' + c.map((x) => '"' + x + '"').join(' OR ') + ')'); used.push(...c); }
            else parts.push(ftsTerm(t));
        }
        if (parts.length) { res = await run(parts.join(' AND ')); terms = [...tokens, ...used]; }
    }
    const results = res.rows.map((r, i) => ({
        id: r.id, type: r.type,
        title: highlight(r.title, terms), summary: highlight((r.summary || '').slice(0, 300), terms),
        author: r.author || '', categories: parse(r.categories, []), hasAudio: Boolean(r.hasAudio),
        dateText: r.dateText || '', readingTime: r.readingTime || 0, score: Math.round(-r.rank * 1000),
    }));
    return { results, total: res.n, suggestions: [] };
}

/* ---------- user data (local) ---------- */
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (_) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* quota */ } };
export const searchHistory = () => lsGet('rukn.searchHistory', []);
export function addSearchHistory(term) { const t = String(term || '').trim().slice(0, 120); if (!t) return; lsSet('rukn.searchHistory', [t, ...searchHistory().filter((x) => x !== t)].slice(0, 25)); }
export const clearSearchHistory = () => lsSet('rukn.searchHistory', []);
export function toggleBookmark(id) { let b = lsGet('rukn.bookmarks', []); b = b.includes(id) ? b.filter((x) => x !== id) : [id, ...b]; lsSet('rukn.bookmarks', b); return b.includes(id); }
export const getBookmarks = () => lsGet('rukn.bookmarks', []);
export async function bookmarksList() {
    const ids = getBookmarks().slice(0, 100);
    if (!ids.length) return [];
    const rows = await q(`SELECT id,type,title FROM items WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean);
}
export function clearUserData() { clearSearchHistory(); lsSet('rukn.bookmarks', []); lsSet('rukn.quizScores', []); }

export async function quizTopics() {
    return (await categories('quiz')).filter((c) => c.count >= 5).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
export async function quizQuestions(opts = {}) {
    const topic = String(opts.topic || '');
    const limit = Math.min(30, Math.max(1, Number(opts.limit) || 10));
    const rows = await q("SELECT i.json FROM items i WHERE i.type='quiz' AND i.rowid IN (SELECT rowid_ FROM item_cats WHERE type='quiz' AND cat=?) ORDER BY random() LIMIT ?", [topic, limit]);
    const out = [];
    for (const r of rows) {
        const it = parse(r.json, null);
        if (it && it.quiz && Array.isArray(it.quiz.answers)) {
            out.push({ id: it.id, question: it.title, answers: it.quiz.answers.map((a) => ({ text: a.text, correct: Boolean(a.correct) })), explanation: it.refs && it.refs[0] ? it.refs[0].url : '' });
        }
    }
    return out;
}
export function quizSave(opts = {}) {
    const result = { topic: String(opts.topic || '').slice(0, 200), score: Math.max(0, Number(opts.score) || 0), total: Math.max(1, Number(opts.total) || 1), date: new Date().toISOString() };
    lsSet('rukn.quizScores', [...lsGet('rukn.quizScores', []), result].slice(-100));
    return result;
}
