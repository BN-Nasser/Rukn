/* Minimal headless-Chrome driver over the DevTools protocol (no packages):
 * static server + launch + evaluate + screenshot + offline switch.
 * Used by scripts/smoke-apk.mjs and the mushaf render checks. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gz': 'application/gzip', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon' };

export function serveDir(root, port = 0) {
    const server = http.createServer((req, res) => {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (p.endsWith('/')) p += 'index.html';
        const file = path.join(root, path.normalize(p));
        if (!file.startsWith(path.resolve(root))) { res.writeHead(403).end(); return; }
        fs.readFile(file, (err, buf) => {
            if (err) { res.writeHead(404).end('not found'); return; }
            res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
            res.end(buf);
        });
    });
    return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

export async function launchChrome({ width = 412, height = 915, scale = 2.625, mobile = true } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));
    const bin = process.env.CHROME_BIN || 'google-chrome';
    const proc = spawn(bin, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0',
        `--user-data-dir=${dir}`, '--hide-scrollbars', '--lang=ar', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const wsUrl = await new Promise((resolve, reject) => {
        let buf = '';
        const t = setTimeout(() => reject(new Error('chrome did not start')), 20000);
        proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); resolve(m[1]); } });
        proc.on('exit', () => reject(new Error('chrome exited')));
    });
    const port = new URL(wsUrl).port;
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const target = list.find((x) => x.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const pending = new Map(); const listeners = [];
    ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
        else if (m.method) listeners.forEach((l) => l(m));
    };
    const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
    const logs = [];
    listeners.push((m) => {
        if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error')) logs.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
        if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    });
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
    const api = {
        logs,
        send,
        goto: async (url, waitMs = 2500) => { await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, waitMs)); },
        eval: async (expr) => {
            const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
            if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
            return r.result.value;
        },
        wait: (ms) => new Promise((r) => setTimeout(r, ms)),
        shot: async (file, clip) => {
            const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
            fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
        },
        offline: (on) => send('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
        blockUrls: (patterns) => send('Network.setBlockedURLs', { urls: patterns }),
        close: () => { try { ws.close(); } catch (_) {} proc.kill('SIGKILL'); setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch (_) {} }, 500); },
    };
    return api;
}
