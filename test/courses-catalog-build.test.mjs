import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeCatalog } from '../renderer/src/lib/courses.js';
import { mergeUserCatalog, programPeople } from '../renderer/src/lib/user-courses-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* Regression: a plain web/dev build shipped no data/ at all, so the
 * mobile/web bridge fetch of data/courses.json 404'd and the courses
 * tab showed «لا توجد دورات متاحة» instead of the 99 program courses. */
test('vite build emits the program courses catalog asset', async () => {
    const config = (await import('../vite.config.mjs')).default;
    const plugin = config.plugins.find((p) => p && p.name === 'rukn-courses-catalog');
    assert.ok(plugin, 'rukn-courses-catalog plugin registered');
    const emitted = [];
    plugin.generateBundle.call({ emitFile: (f) => emitted.push(f) });
    const publicCopy = path.join(ROOT, 'renderer/public/data/courses.json');
    if (!fs.existsSync(publicCopy)) {
        const asset = emitted.find((f) => f.fileName === 'data/courses.json');
        assert.ok(asset, 'data/courses.json emitted when public copy is absent');
        const catalog = normalizeCatalog(JSON.parse(Buffer.from(asset.source).toString('utf8')));
        assert.strictEqual(catalog.totals.people, 3);
        assert.strictEqual(catalog.totals.courses, 99);
    }
});

test('program tab data: 3 people / 99 courses survive merge + program filter', () => {
    const raw = JSON.parse(read('resources/data/courses.json'));
    const merged = mergeUserCatalog(raw, { people: [], entries: [] });
    const prog = programPeople(merged.people);
    assert.strictEqual(prog.length, 3);
    assert.strictEqual(prog.reduce((n, p) => n + p.courseCount, 0), 99);
});

test('CoursesPage falls back to the shipped catalog asset and can retry', () => {
    const src = read('renderer/src/pages/CoursesPage.jsx');
    assert.match(src, /fetch\('\.\/data\/courses\.json'\)/, 'asset fallback fetch');
    assert.match(src, /إعادة المحاولة/, 'retry button in the empty state');
    assert.match(src, /mergeUserCatalog\(rawCatalog \|\| \{ people: \[\] \}/,
        'mine/favorites stay reachable when the catalog fails');
    assert.doesNotMatch(src, /if \(error \|\| !catalog/,
        'no early return blanking the whole page on catalog error');
});

test('bridge.data never throws synchronously without a bridge', () => {
    const src = read('renderer/src/lib/bridge.js');
    assert.match(src, /export const data = \(name\) => \{\s*try \{ return Promise\.resolve\(api\(\)\.data\(name\)\); \}/);
});
