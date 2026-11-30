/**
 * Rukn 1.1.16 — التسبيح joins the unified Adhkar tab (MOHAMED's order
 * 2026-11-30: Tasbih is a section of the Adhkar tab, not a separate
 * sidebar entry). Wiring assertions that read the shipped sources.
 * Run with:
 *   node --test test/tasbih-merge-1-1-16.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1.1.16 tasbih merge: sidebar has no separate Tasbih entry', () => {
    const sidebar = readSrc('renderer/src/components/Sidebar.jsx');
    assert.ok(!sidebar.includes("'/tasbih'"), 'sidebar must not link to #/tasbih');
    assert.ok(!sidebar.includes('التسبيح'), 'sidebar must not show a التسبيح label');
    assert.ok(sidebar.includes("'/adhkar'"), 'sidebar keeps the ONE الأذكار entry');
    assert.ok(!sidebar.includes('Hash'), 'sidebar no longer imports the Hash icon');
});

test('1.1.16 tasbih merge: old /tasbih route opens the unified tab', () => {
    const app = readSrc('renderer/src/App.jsx');
    assert.ok(app.includes("'/tasbih'"), 'old /tasbih route still exists (nothing deleted)');
    assert.ok(app.includes("initialSection=\"tasbih\""), '/tasbih lands on the tasbih section');
    assert.ok(!app.includes('<TasbihPage'), 'App no longer renders TasbihPage standalone');
    assert.ok(!app.includes("from './pages/TasbihPage'"), 'App no longer imports TasbihPage');
});

test('1.1.16 tasbih merge: AdhkarPage has the التسبيح section', () => {
    const adhkar = readSrc('renderer/src/pages/AdhkarPage.jsx');
    assert.ok(adhkar.includes("import TasbihPage from './TasbihPage'"), 'AdhkarPage imports TasbihPage');
    assert.ok(adhkar.includes('<TasbihPage embedded />'), 'tasbih section renders TasbihPage embedded');
    assert.ok(adhkar.includes("section === 'tasbih'"), 'tasbih section is wired into the tab state');
    assert.ok(adhkar.includes('التسبيح'), 'seg switcher shows the التسبيح label');
    assert.ok(adhkar.includes('<Hash size={13}'), 'seg button uses the Hash SVG icon');
    assert.ok(adhkar.includes("section === 'tasbih' ? 'التسبيح'"), 'page title is التسبيح on the tasbih section');
});

test('1.1.16 tasbih merge: TasbihPage renders embedded without its own header', () => {
    const tasbih = readSrc('renderer/src/pages/TasbihPage.jsx');
    assert.ok(tasbih.includes('function TasbihPage({ embedded })'), 'TasbihPage takes the embedded prop');
    assert.ok(tasbih.includes('if (embedded)'), 'embedded branch exists');
    assert.ok(tasbih.includes('page-header'), 'standalone page keeps its header');
    /* The embedded return renders only the counter stage + stats —
     * no page wrapper, no page-header of its own. */
    const start = tasbih.indexOf('if (embedded)');
    const end = tasbih.indexOf('return (\n        <div className="page">', start);
    assert.ok(start !== -1 && end !== -1, 'embedded and standalone returns exist');
    const embeddedBlock = tasbih.slice(start, end);
    assert.ok(embeddedBlock.includes('{stage}'), 'embedded renders the counter stage');
    assert.ok(embeddedBlock.includes('{stats}'), 'embedded renders the stats');
    assert.ok(!embeddedBlock.includes('page-header'), 'embedded renders no page-header of its own');
});

test('1.1.16 tasbih merge: counter functionality is intact', () => {
    const tasbih = readSrc('renderer/src/pages/TasbihPage.jsx');
    for (const frag of [
        'BASE_PHRASES', 'سبحان الله', 'الحمد لله', 'الله أكبر',
        'custom_tasbih', 'tasbih_stats', 'addCustom', 'removeCustom',
        'setCounts', 'setFinished(false)',
        "e.code === 'Space'", 'useClickSound',
        'اليوم:', 'هذا الشهر:', 'هذه السنة:', 'الإجمالي:',
    ]) {
        assert.ok(tasbih.includes(frag), 'TasbihPage lost: ' + frag);
    }
});
