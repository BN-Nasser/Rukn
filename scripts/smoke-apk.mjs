/* APK smoke (SIMULATED, no device): verifies the signed APK, unpacks its web
 * assets, cold-loads them in headless Chrome and asserts the mushaf renders. */
import { serveDir, launchChrome } from './cdp.mjs';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const apk = process.argv[2];
const want = process.argv[3] || '';
const bt = path.join(os.homedir(), 'android/sdk/build-tools/36.0.0');
const out = fs.mkdtempSync('/tmp/smoke-');
execSync(`unzip -q -o "${apk}" 'assets/public/*' AndroidManifest.xml -d ${out}`);
const res = [];
const check = (n, ok, d = '') => { res.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' :: ' + d : '')); };
let sig = '';
try { sig = execSync(`${bt}/apksigner verify --print-certs "${apk}" 2>&1`).toString(); } catch (e) { sig = String(e.stdout || e); }
check('apk signature verifies', /Signer #1 certificate SHA-256/.test(sig), (sig.match(/SHA-256 digest: (\w+)/) || [])[1]);
const badging = execSync(`${bt}/aapt2 dump badging "${apk}" 2>&1 | head -3`).toString();
check('versionCode/Name', want ? badging.includes(want.replace('.',"'")) : true, badging.split('\n')[0]);
const root = path.join(out, 'assets/public');
const { server, port } = await serveDir(root);
const c = await launchChrome();
await c.goto(`http://127.0.0.1:${port}/`, 1500);
await c.eval(`localStorage.setItem('settings', JSON.stringify({reading_mode:'flip', mushaf_pages:'1', mushaf_qcf:'on'})); 0`);
await c.goto(`http://127.0.0.1:${port}/?r=${Math.random()}#/quran/2`, 7000);
const n = JSON.parse(await c.eval(`JSON.stringify({qcf:document.querySelectorAll('.qcf-page').length, words:document.querySelectorAll('.qw').length})`));
check('.qcf-page renders from APK assets', n.qcf === 1 && n.words > 30, JSON.stringify(n));
check('no console errors', c.logs.length === 0, c.logs.slice(0, 3).join(' | '));
c.close(); server.close();
process.exit(res.every(Boolean) ? 0 : 1);
