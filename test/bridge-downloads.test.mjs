import { test } from 'node:test';
import assert from 'node:assert';

/* Mobile/web bridge has no downloads (desktop-only Tuneget sidecar).
 * CoursesPage calls bridge.downloads.list() on mount: it must resolve
 * honestly, never throw sync and blank the whole app. */
globalThis.window = { rukn: {} };
const { downloads } = await import('../renderer/src/lib/bridge.js');

test('downloads bridge without desktop api resolves, never throws sync', async () => {
    assert.strictEqual(downloads.available(), false);
    const snap = await downloads.list();
    assert.deepStrictEqual(snap.jobs, []);
    assert.strictEqual(snap.engine.available, false);
    assert.strictEqual(typeof downloads.onChanged(() => {}), 'function');
    assert.deepStrictEqual(await downloads.chooseFolder(), { canceled: true });
    await assert.rejects(() => downloads.enqueue([]), /سطح المكتب/);
});
