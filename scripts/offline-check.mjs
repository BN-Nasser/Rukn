/* Network-blocked headless check (SIMULATED, not a device in airplane mode):
 * serves mobile/www, blocks the QCF font CDN, fresh profile, and asserts
 *  - an uncached middle page still shows the Quran text via the local reader,
 *  - the optional "download font" chip is offered, nothing throws,
 *  - a bundled page (2) draws with the QCF font while offline. */
import { serveDir, launchChrome } from './cdp.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../mobile/www');
const { server, port } = await serveDir(root);
const c = await launchChrome();
await c.blockUrls(['*qurancdn.com*']);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : '')); };
const open = async (hash) => {
    await c.goto(`http://127.0.0.1:${port}/`, 1500);
    await c.eval(`localStorage.setItem('settings', JSON.stringify({reading_mode:'flip', mushaf_pages:'1', mushaf_qcf:'on'})); 0`);
    await c.goto(`http://127.0.0.1:${port}/?r=${Math.random()}#${hash}`, 7000);
};
await open('/quran/17');   /* Al-Isra: mid-Quran page, font not bundled, CDN blocked */
const mid = JSON.parse(await c.eval(`JSON.stringify({qcf: document.querySelectorAll('.qcf-page').length, fallbackLines: document.querySelectorAll('.mushaf-qcf-line').length, text: (document.querySelector('.mushaf-qcf-line')||{}).textContent||'', chip: !!document.querySelector('.qcf-chip')})`));
check('uncached page falls back to the local reader', mid.qcf === 0 && mid.fallbackLines >= 8, JSON.stringify({ lines: mid.fallbackLines }));
check('fallback shows Arabic Quran text', /[\u0600-\u06FF]{3,}/.test(mid.text));
check('optional font chip is offered', mid.chip);
await c.shot('/tmp/offline-mid.png');
await open('/quran/2');    /* page 2 font ships in the app */
const p2 = JSON.parse(await c.eval(`JSON.stringify({qcf: document.querySelectorAll('.qcf-page').length, words: document.querySelectorAll('.qw').length})`));
check('bundled page 2 draws with QCF offline', p2.qcf === 1 && p2.words > 30, JSON.stringify(p2));
check('no console errors / exceptions', c.logs.length === 0, c.logs.slice(0, 3).join(' | '));
c.close(); server.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
