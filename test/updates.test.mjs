import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, parseTag, parseRelease } from '../electron/core/versions.mjs';

test('compareVersions: equal', () => {
    assert.equal(compareVersions('4.0.0', '4.0.0'), 0);
    assert.equal(compareVersions('v4.0.0', '4.0.0'), 0);
});

test('compareVersions: newer releases', () => {
    assert.equal(compareVersions('4.1.0', '4.0.0'), 1);
    assert.equal(compareVersions('4.0.1', '4.0.0'), 1);
    assert.equal(compareVersions('5.0.0', '4.9.9'), 1);
    assert.equal(compareVersions('v4.10.0', 'v4.9.0'), 1);
});

test('compareVersions: older releases', () => {
    assert.equal(compareVersions('4.0.0', '4.1.0'), -1);
    assert.equal(compareVersions('3.9.0', '4.0.0'), -1);
});

test('compareVersions: prerelease ordering', () => {
    assert.equal(compareVersions('4.1.0', '4.1.0-beta'), 1);
    assert.equal(compareVersions('4.1.0-beta', '4.1.0'), -1);
    assert.equal(compareVersions('4.1.0-beta', '4.1.0-beta'), 0);
    assert.equal(compareVersions('4.1.0-alpha', '4.1.0-beta'), -1);
});

test('parseTag: strips leading v', () => {
    assert.equal(parseTag('v4.2.0'), '4.2.0');
    assert.equal(parseTag('4.2.0'), '4.2.0');
    assert.equal(parseTag(''), '');
});

test('parseRelease: extracts release from GitHub payload', () => {
    const release = parseRelease({
        tag_name: 'v4.1.0',
        html_url: 'https://github.com/BN-Nasser/Rukn/releases/tag/v4.1.0',
        body: 'تحسينات كثيرة\n- شيء جديد',
        draft: false,
    });
    assert.equal(release.latestVersion, '4.1.0');
    assert.equal(release.url, 'https://github.com/BN-Nasser/Rukn/releases/tag/v4.1.0');
    assert.match(release.notes, /تحسينات/);
});

test('parseRelease: rejects drafts and malformed payloads', () => {
    assert.equal(parseRelease(null), null);
    assert.equal(parseRelease({}), null);
    assert.equal(parseRelease({ tag_name: 'v1.0.0', draft: true }), null);
});

/* ---- in-app update system: asset picking, cadence, suppression,
 * state machine, deep links (shared desktop + Android core) ---- */
import {
    assetKind, pickAssets, pickRelease, detectInstallKind, shouldCheck,
    isSuppressed, remindAfterIso, nextUpdateState, formatBytes,
    notesSummary, parseUpdateDeepLink, routeForDeepLink,
} from '../renderer/src/lib/update-core.js';

const ASSETS = [
    { name: 'Rukn-1.3.0.AppImage', kind: 'appimage', size: 10, url: 'https://x/a' },
    { name: 'rukn_1.3.0_amd64.deb', kind: 'deb', size: 10, url: 'https://x/d' },
    { name: 'Rukn.Setup.1.3.0.exe', kind: 'nsis', size: 10, url: 'https://x/s' },
    { name: 'Rukn.1.3.0.exe', kind: 'portable', size: 10, url: 'https://x/p' },
    { name: 'rukn-1.3.0.apk', kind: 'apk', size: 10, url: 'https://x/apk' },
];

test('assetKind: classifies release packages', () => {
    assert.equal(assetKind('Rukn Setup 1.3.0.exe'), 'nsis');
    assert.equal(assetKind('Rukn.1.3.0.exe'), 'portable');
    assert.equal(assetKind('Rukn-1.3.0.AppImage'), 'appimage');
    assert.equal(assetKind('rukn_1.3.0_amd64.deb'), 'deb');
    assert.equal(assetKind('rukn-1.3.0.apk'), 'apk');
    assert.equal(assetKind('checksums.txt'), 'other');
});

test('pickAssets: right package per install kind, alternatives after', () => {
    assert.deepEqual(pickAssets(ASSETS, 'nsis').map((a) => a.kind), ['nsis', 'portable']);
    assert.deepEqual(pickAssets(ASSETS, 'portable').map((a) => a.kind), ['portable', 'nsis']);
    assert.deepEqual(pickAssets(ASSETS, 'appimage').map((a) => a.kind), ['appimage', 'deb']);
    assert.deepEqual(pickAssets(ASSETS, 'deb').map((a) => a.kind), ['deb', 'appimage']);
    assert.deepEqual(pickAssets(ASSETS, 'apk').map((a) => a.kind), ['apk']);
    /* Snap and iOS never fake an in-app install */
    assert.deepEqual(pickAssets(ASSETS, 'snap'), []);
    assert.deepEqual(pickAssets(ASSETS, 'ios'), []);
});

test('detectInstallKind: snap/appimage/portable from environment', () => {
    assert.equal(detectInstallKind({ platform: 'linux', env: { SNAP: '/snap/rukn' } }), 'snap');
    assert.equal(detectInstallKind({ platform: 'linux', env: { APPIMAGE: '/home/u/Rukn.AppImage' } }), 'appimage');
    assert.equal(detectInstallKind({ platform: 'linux', env: {} }), 'linux');
    assert.equal(detectInstallKind({ platform: 'win32', env: {} }), 'nsis');
    assert.equal(detectInstallKind({ platform: 'win32', env: { PORTABLE_EXECUTABLE_DIR: 'C:\\Rukn' } }), 'portable');
    assert.equal(detectInstallKind({ mobile: 'android' }), 'apk');
});

test('pickRelease: Android prefers the newest release carrying an APK', () => {
    const rel = (tag, assets) => ({ tag_name: tag, html_url: 'https://x', body: '', assets });
    const apk = [{ name: 'rukn.apk', browser_download_url: 'https://x/apk', size: 5 }];
    const picked = pickRelease([rel('v1.3.0', []), rel('v1.2.9', apk)], { platform: 'android' });
    assert.equal(picked.latestVersion, '1.2.9');
    const desktop = pickRelease([rel('v1.3.0', []), rel('v1.2.9', apk)], { platform: 'desktop' });
    assert.equal(desktop.latestVersion, '1.3.0');
    assert.equal(pickRelease([rel('v1.4.0-beta', apk)], { platform: 'android' }), null);
});

test('parseRelease: assets normalized with digest for verification', () => {
    const r = parseRelease({
        tag_name: 'v1.3.0', html_url: 'https://x', body: 'notes',
        assets: [{ name: 'rukn.apk', browser_download_url: 'https://x/apk', size: 42, digest: 'sha256:abc' }],
    });
    assert.equal(r.assets[0].kind, 'apk');
    assert.equal(r.assets[0].size, 42);
    assert.equal(r.assets[0].digest, 'sha256:abc');
});

test('shouldCheck: cadence, toggle and manual override', () => {
    const now = Date.parse('2026-12-26T12:00:00Z');
    assert.equal(shouldCheck({ enabled: true, lastCheck: '', now }), true);
    assert.equal(shouldCheck({ enabled: false, lastCheck: '', now }), false);
    assert.equal(shouldCheck({ enabled: false, lastCheck: '', now, force: true }), true);
    assert.equal(shouldCheck({ enabled: true, lastCheck: '2026-12-26T06:00:00Z', intervalHours: 24, now }), false);
    assert.equal(shouldCheck({ enabled: true, lastCheck: '2026-12-25T06:00:00Z', intervalHours: 24, now }), true);
    assert.equal(shouldCheck({ enabled: true, lastCheck: '2026-12-26T05:00:00Z', intervalHours: 6, now }), true);
    assert.equal(shouldCheck({ enabled: true, lastCheck: '2026-12-20T12:00:00Z', intervalHours: 999, now }), true);
});

test('isSuppressed: skipped version and remind-later window', () => {
    const now = Date.parse('2026-12-26T12:00:00Z');
    assert.equal(isSuppressed({ version: '1.3.0', dismissedVersion: '1.3.0', now }), true);
    assert.equal(isSuppressed({ version: '1.3.1', dismissedVersion: '1.3.0', now }), false);
    assert.equal(isSuppressed({ version: '1.3.0', remindAfter: remindAfterIso(now), now }), true);
    assert.equal(isSuppressed({ version: '1.3.0', remindAfter: remindAfterIso(now - 48 * 3600e3), now }), false);
});

test('update state machine: legal flow, illegal jumps ignored', () => {
    let s = 'idle';
    s = nextUpdateState(s, 'checking'); assert.equal(s, 'checking');
    s = nextUpdateState(s, 'available'); assert.equal(s, 'available');
    s = nextUpdateState(s, 'downloaded'); assert.equal(s, 'available');
    s = nextUpdateState(s, 'downloading'); assert.equal(s, 'downloading');
    s = nextUpdateState(s, 'downloaded'); assert.equal(s, 'downloaded');
    s = nextUpdateState(s, 'installing'); assert.equal(s, 'installing');
    assert.equal(nextUpdateState('downloading', 'available'), 'available'); /* cancel */
    assert.equal(nextUpdateState('idle', 'bogus'), 'idle');
});

test('formatBytes + notesSummary: dialog-ready strings', () => {
    assert.equal(formatBytes(0), '');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.match(formatBytes(373677794), /MB$/);
    const lines = notesSummary('## Rukn 1.3.0\n- **Faster** mushaf\nFull Changelog: https://x\n- Widgets');
    assert.deepEqual(lines, ['Rukn 1.3.0', '• Faster mushaf', '• Widgets']);
});

test('deep links: notification and widget taps route correctly', () => {
    assert.equal(parseUpdateDeepLink('rukn://update'), true);
    assert.equal(parseUpdateDeepLink('#/?update=1'), true);
    assert.equal(parseUpdateDeepLink('rukn://prayer'), false);
    assert.equal(routeForDeepLink('rukn://update'), '/?update=1');
    assert.equal(routeForDeepLink('rukn://prayer'), '/prayer');
    assert.equal(routeForDeepLink('rukn://adhkar'), '/adhkar');
    assert.equal(routeForDeepLink('rukn://khatmah'), '/khatmah');
    assert.equal(routeForDeepLink('rukn://auth/callback?code=x'), null);
    assert.equal(routeForDeepLink('https://example.com'), null);
});
