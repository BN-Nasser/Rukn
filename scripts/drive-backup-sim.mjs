/* SIMULATED Drive backup flow: a fake Google (fetch + CapacitorHttp stubs) in headless Chrome
 * against the real bridge code. Proves wiring/state/upload/restore, NOT real Google sign-in. */
import { serveDir, launchChrome } from './cdp.mjs';
import path from 'node:path';
const { server, port } = await serveDir(path.resolve(new URL('..', import.meta.url).pathname, 'mobile/www'));
const c = await launchChrome();
await c.goto(`http://127.0.0.1:${port}/`, 2500);
const out = await c.eval(`(async () => {
  const log = [];
  let stored = null; let polls = 0;
  const http = { request: async (o) => {
    if (o.url.endsWith('/device/code')) return { status: 200, data: { device_code: 'DC', user_code: 'ABCD-EFGH', verification_url: 'https://www.google.com/device', expires_in: 600, interval: 5 } };
    polls++; return { status: 200, data: { refresh_token: 'RT', access_token: 'AT', expires_in: 3600 } };
  } };
  window.Capacitor = window.Capacitor || {}; window.Capacitor.Plugins = Object.assign(window.Capacitor.Plugins || {}, { CapacitorHttp: http });
  const realFetch = window.fetch;
  window.fetch = async (url, init) => {
    url = String(url);
    if (!url.includes('googleapis.com')) return realFetch(url, init);
    log.push((init && init.method || 'GET') + ' ' + url.split('?')[0].replace('https://www.googleapis.com',''));
    if (url.includes('/drive/v3/files?q=')) return new Response(JSON.stringify({ files: stored ? [{ id: 'F1' }] : [] }), { status: 200 });
    if (url.includes('uploadType=multipart')) { stored = String(init.body).split('\\r\\n\\r\\n')[2].split('\\r\\n--')[0]; return new Response('{}', { status: 200 }); }
    if (url.includes('uploadType=media')) { stored = init.body; return new Response('{}', { status: 200 }); }
    if (url.includes('alt=media')) return new Response(stored, { status: 200 });
    return new Response('{}', { status: 404 });
  };
  const d = window.rukn.backup.drive;
  const r = {};
  r.initial = await d.getState();
  await d.saveClient('cid', 'sec');
  r.afterClient = (await d.getState()).hasClient;
  const c1 = await d.connect(); r.code = c1.userCode; r.pending = c1.pending;
  // fast-forward: let the poll loop run once (interval 5s)
  await new Promise(r => setTimeout(r, 5600));
  r.connected = (await d.getState()).connected;
  r.enabledAfterConnect = (await d.getState()).enabled;
  localStorage.setItem('rukn-goals-v1', JSON.stringify({ marker: 'before' }));
  await d.backupNow(); r.upload1 = !!stored; r.snapHasMarker = String(stored).includes('before');
  await d.backupNow(); 
  localStorage.setItem('rukn-goals-v1', JSON.stringify({ marker: 'changed' }));
  const rs = await d.restore(); r.restored = rs.ok; r.markerAfter = localStorage.getItem('rukn-goals-v1');
  r.tokenInBackup = ['refreshToken','clientSecret','gdrive','"RT"','"sec"'].some(k => String(stored).includes(k));
  await d.disconnect(); r.afterDisconnect = (await d.getState()).connected;
  r.log = log;
  return JSON.stringify(r);
})()`);
console.log(out); console.log(c.logs.slice(0, 3)); c.close(); server.close();
