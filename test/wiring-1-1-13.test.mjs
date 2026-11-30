/* Rukn 1.1.13 — final wiring pass: live-sync change hooks + wird reminder
 * reporting. Source-contract tests: the two gaps the item subagents left
 * (sync auto-sync on change, tray-mode wird timer) are wired here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('1.1.13 wiring: App setSetting notifies live sync on settings change', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /import \{ notifyDataChanged \} from '\.\/lib\/sync'/);
    assert.match(app, /notifyDataChanged\('settings'\)/);
});

test('1.1.13 wiring: KhatmahPage dispatches khatmah change on save', () => {
    const page = read('renderer/src/pages/KhatmahPage.jsx');
    assert.match(page, /import \{ dispatchDataChanged \} from '\.\.\/lib\/sync'/);
    assert.match(page, /dispatchDataChanged\('khatmah'\)/);
});

test('1.1.13 wiring: KhatmahPage reports the wird reminder to main', () => {
    const page = read('renderer/src/pages/KhatmahPage.jsx');
    assert.match(page, /bridge\.wird\.reportReminder\(/);
    assert.match(page, /doneToday: Boolean\(pl && \(pl\.pagesReadToday \|\| 0\) > 0 && pl\.lastReadDate === todayStr\(\)\)/);
    const bridge = read('renderer/src/lib/bridge.js');
    assert.match(bridge, /reportReminder: \(state\) => api\(\)\.wird\.reportReminder\(state/);
});

test('1.1.13 wiring: version is still 1.1.13', async () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.version, '1.1.13');
});
