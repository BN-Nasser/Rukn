/* Cold-start measurement in headless Chrome (SIMULATED: CPU throttled 4x, no device).
 * Usage: node scripts/cold-start-check.mjs [runs]. Prints ms until the Home hero is in the DOM. */
import { serveDir, launchChrome } from './cdp.mjs';
import path from 'node:path';
const runs = Number(process.argv[2] || 5);
const root = path.resolve(new URL('..', import.meta.url).pathname, 'mobile/www');
const { server, port } = await serveDir(root);
const times = []; let bytes = 0;
for (let i = 0; i < runs; i++) {
    const c = await launchChrome();
    await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await c.send('Network.setCacheDisabled', { cacheDisabled: true });
    let b = 0;
    await c.send('Network.enable');
    const t0 = Date.now();
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    let ms = -1;
    for (let k = 0; k < 400; k++) {
        await c.wait(50);
        try { if (await c.eval(`!!document.querySelector('.home-hero')`)) { ms = Date.now() - t0; break; } } catch (_) {}
    }
    try { bytes = await c.eval(`performance.getEntriesByType('resource').filter(r=>/\\.js(\\?|$)/.test(r.name)).reduce((a,r)=>a+(r.transferSize||r.encodedBodySize||0),0)`); } catch (_) {}
    times.push(ms); c.close();
}
times.sort((a, b) => a - b);
console.log(JSON.stringify({ runs, times, medianMs: times[Math.floor(times.length / 2)], jsBytesAtHome: bytes }));
server.close();
