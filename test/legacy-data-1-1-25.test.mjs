import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveUserDataDir } from '../electron/background/rukn-notify.mjs';

const OLD = ['alta', 'qwaa'].join('');

test('background helper follows an old unit env path to the new folder', () => {
    process.env.RUKN_USER_DATA = `/home/u/.config/${OLD}/data`;
    assert.equal(resolveUserDataDir(), '/home/u/.config/rukn/data');
    process.env.RUKN_USER_DATA = '/custom/place/data';
    assert.equal(resolveUserDataDir(), '/custom/place/data');
    delete process.env.RUKN_USER_DATA;
});

test('no tracked source file carries the old project name (except the one copyright line)', () => {
    const root = path.join(import.meta.dirname, '..');
    const skip = new Set(['node_modules', '.git', 'dist', 'build', 'data', 'library', 'public', 'www']);
    const hits = [];
    (function walk(d) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            if (skip.has(e.name)) continue;
            const p = path.join(d, e.name);
            if (e.isDirectory()) { walk(p); continue; }
            if (!/\.(m?js|cjs|jsx|json|md|yml|yaml|desktop|html|css|sh|py|gradle|xml|control|copyright|source)$/.test(e.name) && !p.includes('debian')) continue;
            const t = fs.readFileSync(p, 'utf8');
            if (new RegExp(OLD, 'i').test(t) && !p.endsWith('debian/copyright') && !p.endsWith('legacy-data-1-1-25.test.mjs')) hits.push(path.relative(root, p));
        }
    })(root);
    assert.deepEqual(hits.filter((h) => !h.includes('node_modules') && !h.includes('mobile/android')), []);
});
