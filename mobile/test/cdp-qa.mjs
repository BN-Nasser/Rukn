/* Mobile QA over CDP: screenshots + overflow audit at phone size. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.argv[2] || '/tmp/rukn-mobile-shots';
fs.mkdirSync(OUT, { recursive: true });
const chrome = spawn(process.env.CHROME || '/home/hatch/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome',
  ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9333', '--window-size=412,915', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try {
    const list = await (await fetch('http://127.0.0.1:9333/json')).json();
    const page = list.find((t) => t.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch (_) { await sleep(300); }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || '').slice(0, 200));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text.slice(0, 200));
});
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evl = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return 'ERR:' + (r.result.exceptionDetails.exception?.description || '').slice(0, 160);
  return r.result?.result?.value;
};
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.navigate', { url: 'http://127.0.0.1:5199/' });
await sleep(3500);
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
};
await shot('00-lock-setup');
/* first-run: name + PIN 1234 twice (if lock screen present) */
await evl(`(()=>{const i=document.querySelector('.lock-input'); if(i){i.focus(); document.execCommand('selectAll');}})()`);
await send('Input.insertText', { text: 'محمد' });
await evl(`document.querySelector('.lock-btn')?.click()`);
await sleep(500);
for (let round = 0; round < 2; round++) {
  for (const d of '1234') { await evl(`[...document.querySelectorAll('.pin-key')].find(b=>b.textContent.trim()==='${d}')?.click()`); await sleep(220); }
  await sleep(900);
}
await sleep(2500);
const routes = [['01-home','/'],['02-quran','/quran'],['03-recitation','/recitation'],['04-khatmah','/khatmah'],['05-hifz','/hifz'],['06-adhkar','/adhkar'],['07-prayer','/prayer'],['08-library','/library'],['09-courses','/courses'],['10-knowledge','/knowledge'],['11-settings','/settings'],['12-search','/search'],['13-tasbih','/tasbih'],['14-qibla','/qibla'],['15-reciters','/reciters'],['16-fasting','/fasting'],['17-companion','/companion'],['18-hisn','/hisn']];
const audit = {};
for (const [name, route] of routes) {
  await evl(`location.hash='${route}'`);
  await sleep(1800);
  audit[name] = await evl(`(()=>{const de=document.documentElement;const over=[];document.querySelectorAll('body *').forEach(el=>{const r=el.getBoundingClientRect();if(r.width&&r.height&&(r.right>innerWidth+2||r.left<-2)&&getComputedStyle(el).position!=='fixed'){const cls=(el.className&&el.className.baseVal!==undefined?'':String(el.className)).slice(0,40);over.push(el.tagName+'.'+cls+' ['+Math.round(r.left)+','+Math.round(r.right)+']')}});return {sw:de.scrollWidth,iw:innerWidth,over:[...new Set(over)].slice(0,8),title:document.querySelector('.page-title,.ph-title,h1,h2')?.textContent?.trim().slice(0,40)||''}})()`);
  await shot(name);
}
/* drawer */
await evl(`location.hash='/'`); await sleep(800);
await evl(`document.querySelector('.m-bar-btn')?.click()`); await sleep(700);
await shot('19-drawer');
/* sync settings tab if reachable */
await evl(`location.hash='/settings'`); await sleep(1500);
await evl(`[...document.querySelectorAll('button')].find(b=>/الحساب والمزامنة|المزامنة/.test(b.textContent))?.click()`);
await sleep(1200); await shot('20-settings-sync');
console.log(JSON.stringify({ audit, errors: [...new Set(errors)].slice(0, 25) }, null, 1));
chrome.kill(); process.exit(0);
