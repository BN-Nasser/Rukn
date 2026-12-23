/* Builds mobile/assets/library.db (SQLite + FTS5) from resources/library/items_*.json.
 * Content is copied unchanged; only a normalized search copy is added. */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { toSearchKey } from '../electron/core/library/normalize.mjs';

const OUT = process.argv[2] || 'mobile/library.db';
if (fs.existsSync(OUT)) fs.rmSync(OUT);
const db = new DatabaseSync(OUT);
db.exec(`
PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA page_size=4096;
CREATE TABLE items(rowid INTEGER PRIMARY KEY, id TEXT UNIQUE, type TEXT, title TEXT, summary TEXT, author TEXT,
  dateText TEXT, dateIso TEXT, readingTime INT, popularity INT, hasAudio INT, categories TEXT, breadcrumbs TEXT, sortkey TEXT, json TEXT);
CREATE TABLE item_cats(type TEXT, cat TEXT, rowid_ INT);
CREATE INDEX ix_items_type ON items(type, sortkey DESC);
CREATE INDEX ix_items_pop ON items(type, popularity DESC);
CREATE INDEX ix_cats ON item_cats(type, cat);
CREATE VIRTUAL TABLE fts USING fts5(t, s, c, content='', tokenize='unicode61 remove_diacritics 0', prefix='2 3');
CREATE VIRTUAL TABLE fts_vocab USING fts5vocab(fts, 'row');
`);
const insItem = db.prepare('INSERT INTO items(id,type,title,summary,author,dateText,dateIso,readingTime,popularity,hasAudio,categories,breadcrumbs,sortkey,json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const insCat = db.prepare('INSERT INTO item_cats VALUES (?,?,?)');
const insFts = db.prepare('INSERT INTO fts(rowid,t,s,c) VALUES (?,?,?,?)');
const byType = {};
for (const t of ['history', 'quiz', 'khutbahs', 'fatwa']) {
  const file = `resources/library/items_${t}.json`;
  let data = JSON.parse(fs.readFileSync(file, 'utf8'));
  db.exec('BEGIN');
  for (const it of data) {
    const sortkey = String(it.dateIso || it.createdAt || '');
    const r = insItem.run(it.id, it.type, it.title || '', it.summary || '', it.author || '', it.dateText || it.dateIso || '',
      it.dateIso || it.createdAt || '', it.readingTime || 0, it.popularity || 0, it.extra && it.extra.audio ? 1 : 0,
      JSON.stringify(it.categories || []), JSON.stringify(it.breadcrumbs || []), sortkey, JSON.stringify(it));
    const rid = Number(r.lastInsertRowid);
    for (const c of it.categories || []) insCat.run(it.type, c, rid);
    insFts.run(rid, toSearchKey(it.title || ''), toSearchKey(it.summary || ''),
      toSearchKey(((it.keywords || []).join(' ') + ' ' + (it.content || '')).slice(0, 60000)));
  }
  db.exec('COMMIT');
  byType[t] = data.length;
  data = null;
  global.gc && global.gc();
  console.log(t, byType[t]);
}
db.exec(`CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT)`);
const meta = JSON.parse(fs.readFileSync('resources/library/meta.json', 'utf8'));
db.prepare('INSERT INTO meta VALUES (?,?)').run('meta', JSON.stringify(meta));
db.exec("INSERT INTO fts(fts) VALUES('optimize'); VACUUM;");
db.close();
console.log('size', fs.statSync(OUT).size);
