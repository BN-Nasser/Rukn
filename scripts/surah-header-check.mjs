/* Surah name font check (REAL render in headless Chrome): all 114 names via
 * the documented 3-digit ligature AND via the private-use code the app
 * uses must draw the same pixels-wide glyph run, none empty, none equal
 * to the missing-glyph box. Also writes a contact sheet. */
import { serveDir, launchChrome } from './cdp.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import url from 'node:url';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shc-'));
fs.copyFileSync(path.join(root, 'renderer/src/fonts/sura-names.woff'), path.join(dir, 'f.woff'));
fs.writeFileSync(path.join(dir, 'i.html'), `<meta charset=utf-8><style>@font-face{font-family:S;src:url(f.woff);font-display:block}
body{margin:6px;background:#fff;font:12px sans-serif}.g{display:grid;grid-template-columns:repeat(6,1fr);gap:3px}.g div{border:1px solid #ddd;height:58px;display:flex;align-items:center;justify-content:center;direction:ltr}
.s{font:40px S;font-feature-settings:"liga" 1;white-space:nowrap}small{font-size:9px;position:absolute}</style><div class=g id=g></div>`);
const { server, port } = await serveDir(dir);
const c = await launchChrome();
await c.goto(`http://127.0.0.1:${port}/i.html`, 1500);
const res = JSON.parse(await c.eval(`(async()=>{await document.fonts.load('40px S','001');
const m=(txt)=>{const s=document.createElement('span');s.className='s';s.textContent=txt;document.body.appendChild(s);const w=s.getBoundingClientRect().width;s.remove();return w};
const out=[];const g=document.getElementById('g');
for(let n=1;n<=114;n++){const p=String(n).padStart(3,'0');const pua=String.fromCharCode(0xE000+parseInt(p,16));
 const wl=m(p),wp=m(pua);out.push({n,wl,wp});
 const d=document.createElement('div');d.innerHTML='<span class=s>'+pua+'\\uE000</span>';g.appendChild(d)}
const digits=m('00000');return JSON.stringify({out,digitW:m('0')})})()`));
let bad = [];
for (const r of res.out) if (!(r.wp > 8) || Math.abs(r.wl - r.wp) > 0.5 || r.wl < res.digitW * 1.5) bad.push(r);
console.log(JSON.stringify({ checked: res.out.length, bad: bad.length, sample: bad.slice(0, 3) }));
if (process.argv[2]) await c.shot(process.argv[2]);
c.close(); server.close();
process.exit(bad.length ? 1 : 0);
