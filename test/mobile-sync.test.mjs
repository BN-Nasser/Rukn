/* Mobile shell + sync wiring: the Android app must reach the same free
 * sync as desktop (deep-link OAuth return) and keep a phone-shaped UI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSyncPayload, mergeSyncPayloads, applyPlan, validateSyncPayload } from '../renderer/src/lib/sync-core.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('android manifest declares the sync OAuth deep link', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    assert.match(manifest, /android:scheme="rukn" android:host="auth" android:pathPrefix="\/callback"/);
    assert.match(manifest, /android.permission.INTERNET/);
    assert.match(manifest, /android:supportsRtl="true"/);
});

test('mobile bridge forwards the deep link to the sync client', () => {
    const bridge = read('renderer/src/mobile/bridge.js');
    assert.match(bridge, /appUrlOpen/);
    assert.match(bridge, /rukn:auth-callback/);
    assert.match(bridge, /__RUKN_MOBILE__/);
    const client = read('renderer/src/lib/sync-client.js');
    assert.match(client, /authorize\('rukn:\/\/auth\/callback'\)/);
    assert.match(client, /code_challenge_method=s256/);
});

test('capacitor config is the Rukn mobile app with notifications', () => {
    const cfg = JSON.parse(read('capacitor.config.json'));
    assert.equal(cfg.appId, 'org.rukn.mobile');
    assert.equal(cfg.webDir, 'dist/renderer');
    assert.ok(cfg.plugins.LocalNotifications);
});

test('phone UI: settings tabs swipe with full labels, drawer rows compact', () => {
    const css = read('renderer/src/mobile/mobile.css');
    assert.match(css, /html\.is-mobile \.settings-tabs \{[^}]*overflow-x: auto/);
    assert.match(css, /html\.is-mobile \.settings-tabs button \{[^}]*flex: 0 0 auto/);
    assert.match(css, /html\.is-mobile \.m-drawer \.sidebar \.nav-item \{[^}]*flex: 0 0 auto/);
});

test('two-device sync round trip: phone edits reach desktop and back', () => {
    const { payload: phone } = buildSyncPayload({
        settings: { theme_name: 'charcoal-amber', Calculation: 'Egyptian', tasbih_stats: { total: 120 } },
        local: { khatma: JSON.stringify({ read: [1, 2, 3, 4] }), reading: JSON.stringify({ surah: 2, page: 42 }) },
        bookmarks: { items: ['2:255'], removed: {} },
        deviceId: 'phone-1', deviceName: 'هاتف أندرويد', now: new Date('2026-12-25T10:00:00Z'),
    });
    validateSyncPayload(phone);
    const { payload: desktop } = buildSyncPayload({
        settings: { theme_name: 'navy-champagne' },
        local: { khatma: JSON.stringify({ read: [1, 2] }) },
        bookmarks: { items: ['36:58'], removed: {} },
        deviceId: 'pc-1', deviceName: 'كمبيوتر', now: new Date('2026-12-25T09:00:00Z'),
    });
    const merged = mergeSyncPayloads(desktop, phone);
    const plan = applyPlan(merged);
    assert.equal(plan.settings.theme_name, 'charcoal-amber', 'newer phone theme wins');
    assert.equal(plan.settings.Calculation, 'Egyptian', 'prayer settings travel');
    assert.deepEqual([...plan.bookmarks].sort(), ['2:255', '36:58'], 'bookmarks union, nothing lost');
    const back = mergeSyncPayloads(phone, merged);
    assert.equal(applyPlan(back).settings.theme_name, 'charcoal-amber');
});
