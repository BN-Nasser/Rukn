/* Test server: serves dist/renderer and answers /__db like the native plugin does. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const root = path.resolve('dist/renderer');
const db = new DatabaseSync(process.env.DB || '/tmp/library.db', { readOnly: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
http.createServer((req, res) => {
  if (req.url === '/__db' && req.method === 'POST') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      try { const { sql, params } = JSON.parse(b); const rows = db.prepare(sql).all(...params).map((r) => ({ ...r })); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ rows })); }
      catch (e) { res.statusCode = 500; res.end(String(e.message)); }
    }); return;
  }
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.statusCode = 404; res.end('nf'); return; }
  res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(Number(process.env.PORT || 5199), () => console.log('up'));
