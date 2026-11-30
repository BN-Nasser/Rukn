/* Rukn 1.1.13 — AUTO UPDATE ICON (extends the item-3 update system).
 *
 * The app checks for updates automatically in the background (startup
 * + every 6 h while running) and shows a premium gold SVG icon in the
 * sidebar, always visible:
 *  - update available (not snoozed/dismissed): gold highlight + gold
 *    dot + the new version number — no click needed to find out.
 *  - up-to-date: quiet icon; clicking shows a quiet "أنت على أحدث
 *    إصدار" toast — never a popup, never a sound.
 *  - snoozed ("لاحقًا", 24 h) / dismissed ("لا تظهر مجدداً"): quiet
 *    icon, NO badge; a newer version later re-arms it.
 *  - clicking the icon when an update is pending opens the item-3
 *    update modal (حدّث الآن / نزّلها / لاحقًا).
 * Same code path on Windows and Linux (renderer-side icon + the
 * existing token-aware check); no platform-specific icon logic. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    UPDATE_SNOOZE_MS,
    formatSnoozedDismissal,
    shouldShowUpdate,
} from '../electron/services/update-terminal.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));

const NO_EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('1.1.13 update icon: version is still 1.1.13 (do not bump)', () => {
    assert.equal(pkg.version, '1.1.13');
});

/* ---------------- the icon component ------------------------------- */

test('1.1.13 update icon: UpdateIcon is a lucide SVG icon, Arabic, no emoji, no icon font', () => {
    const icon = read('renderer/src/components/UpdateIcon.jsx');
    assert.match(icon, /from 'lucide-react'/, 'SVG icon from lucide-react');
    assert.match(icon, /ArrowDownToLine/, 'download/refresh arrow icon');
    assert.equal(NO_EMOJI.test(icon), false, 'icon must use SVG, no emoji');
    assert.doesNotMatch(icon, /font-icon|iconfont|material-icons|fa-/i, 'no icon fonts');
    assert.match(icon, /يتوفر تحديث/);
    assert.match(icon, /التحديثات/);
    assert.match(icon, /أنت على أحدث إصدار/);
});

test('1.1.13 update icon: available state has gold highlight + gold dot + version badge', () => {
    const icon = read('renderer/src/components/UpdateIcon.jsx');
    assert.match(icon, /status === 'available'/);
    assert.match(icon, /var\(--gold-soft\)/, 'gold highlight background');
    assert.match(icon, /var\(--gold\)/, 'gold text/dot');
    assert.match(icon, /borderRadius: '50%'/, 'round gold dot/badge');
    assert.match(icon, /v\{latestVersion\}/, 'badge shows the new version number');
    assert.match(icon, /يتوفر إصدار جديد/);
});

test('1.1.13 update icon: badge shows ONLY for available — quiet for up-to-date, snoozed, dismissed', () => {
    const icon = read('renderer/src/components/UpdateIcon.jsx');
    assert.match(icon, /status === 'up-to-date'/);
    assert.match(icon, /status === 'snoozed'/);
    assert.match(icon, /status === 'dismissed'/);
    /* the gold dot and the version pill are both rendered only inside
     * an `available` ternary — never unconditionally */
    assert.match(icon, /\{available \? \(\s*<i/, 'gold dot is gated on available');
    assert.match(icon, /\{available && latestVersion \? \(\s*<span/, 'version pill is gated on available');
});

test('1.1.13 update icon: dot survives the collapsed sidebar (not a span)', () => {
    const icon = read('renderer/src/components/UpdateIcon.jsx');
    /* the narrow-sidebar rule hides every .nav-item span — a span dot
     * would vanish exactly when the sidebar collapses to icons only */
    assert.match(icon, /<i\n?\s+aria-hidden="true"/, 'gold dot is an <i>, not a <span>');
});

/* ---------------- sidebar placement -------------------------------- */

test('1.1.13 update icon: Sidebar pins the icon at the bottom, always visible', () => {
    const sidebar = read('renderer/src/components/Sidebar.jsx');
    assert.match(sidebar, /import UpdateIcon from '\.\/UpdateIcon'/);
    assert.match(sidebar, /<UpdateIcon status=\{updateStatus/);
    assert.match(sidebar, /latestVersion=\{updateLatestVersion/);
    assert.match(sidebar, /onClick=\{onUpdateIconClick\}/);
    assert.match(sidebar, /marginTop: 'auto'/, 'pinned to the bottom of the sidebar');
    assert.match(sidebar, /function Sidebar\(\{ updateStatus, updateLatestVersion, onUpdateIconClick \}\)/);
});

/* ---------------- App wiring: icon state --------------------------- */

test('1.1.13 update icon: App derives the icon state from the background check', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /const \[updateState, setUpdateState\] = useState\(\{ status: 'unknown', info: null \}\)/);
    assert.match(app, /<Sidebar updateStatus=\{updateState\.status\}/);
    assert.match(app, /updateLatestVersion=\{updateState\.info \? updateState\.info\.latestVersion : null\}/);
    assert.match(app, /onUpdateIconClick=\{handleUpdateIconClick\}/);
});

test('1.1.13 update icon: a check with no update sets the icon up-to-date (no modal)', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /if \(!info \|\| !info\.updateAvailable\) \{\s*\n?\s*setUpdateState\(\{ status: 'up-to-date', info: null \}\)/);
});

test('1.1.13 update icon: manual checks and snooze gate drive the badge, not the modal alone', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /if \(info\.manual\) \{ setUpdateInfo\(info\); setUpdateState\(\{ status: 'available', info \}\)/);
    assert.match(app, /if \(show !== false\) \{ setUpdateInfo\(info\); setUpdateState\(\{ status: 'available', info \}\); \}/);
    assert.match(app, /else setUpdateState\(\{ status: 'snoozed', info \}\)/);
});

test('1.1.13 update icon: closing the modal clears the badge at once (later + never)', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /setUpdateState\(\{ status: mode === 'never' \? 'dismissed' : 'snoozed', info: updateInfo \}\)/);
});

test('1.1.13 update icon: click opens the modal when pending, quiet toast when up-to-date', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /if \(updateState\.status === 'available' && updateState\.info\) \{\s*\n?\s*setUpdateInfo\(updateState\.info\)/);
    assert.match(app, /if \(updateState\.status === 'up-to-date'\) \{\s*\n?\s*toast\('أنت على أحدث إصدار', 'info'\)/);
    /* no click path opens a popup or plays a sound — only the existing
     * quiet toast, and the modal for a pending update */
    const handler = app.slice(app.indexOf('const handleUpdateIconClick'), app.indexOf('}, [updateState, toast]);'));
    assert.doesNotMatch(handler, /alert\(|Notification\(|\.play\(/, 'icon click must stay quiet');
});

test('1.1.13 update icon: click with no answer yet runs one real manual check (no token, public repo)', () => {
    const app = read('renderer/src/App.jsx');
    assert.match(app, /const res = await bridge\.updates\.check\(\)/);
    assert.doesNotMatch(app, /profile\.token/, 'no GitHub token may be passed to the update check any more');
    assert.doesNotMatch(app, /الريبو خاص/, 'no private-repo message any more');
    assert.match(app, /import \{ stampSetting, queueSyncOp \} from '\.\/lib\/account'/);
});

/* ---------------- main: periodic re-check -------------------------- */

test('1.1.13 update icon: main re-checks periodically while running, reusing the 24 h throttle', () => {
    const main = read('electron/main.mjs');
    /* Rukn 1.1.13 (worker 6): once a day, not every 6 h — the interval
     * constant lives in update-check.mjs (BACKGROUND_CHECK_INTERVAL_MS). */
    assert.match(main, /const UPDATE_CHECK_INTERVAL_MS = BACKGROUND_CHECK_INTERVAL_MS/);
    assert.match(main, /import \{ BACKGROUND_CHECK_INTERVAL_MS \} from '\.\/core\/update-check\.mjs'/);
    assert.match(main, /const runUpdateCheck = async \(\) => \{/);
    assert.match(main, /setTimeout\(runUpdateCheck, 8000\)/, 'startup check still runs ~8 s after boot');
    assert.match(main, /setInterval\(runUpdateCheck, UPDATE_CHECK_INTERVAL_MS\)/, 'periodic re-check while running');
    assert.match(main, /if \(Date\.now\(\) - last < UPDATE_CHECK_INTERVAL_MS\) return;/, 'throttle: at most one real check per 24 h');
    assert.match(main, /if \(s\.update_notifications === false\) return;/, 'opt-out respected');
});

test('1.1.13 update icon: main pushes the no-update result too, so the icon learns up-to-date', () => {
    const main = read('electron/main.mjs');
    assert.match(main, /if \(!res\.updateAvailable\) \{\s*\n?\s*w\.webContents\.send\('updates:available', res\);/);
    assert.match(main, /if \(res\.latestVersion === settings\.get\(\)\.update_dismissed_version\) return;/, 'permanently dismissed version is still never pushed');
});

/* ---------------- badge rule, against the real helper --------------- */

test('1.1.13 update icon: snoozed/dismissed versions hide the badge; a newer version re-arms it', () => {
    const now = Date.now();
    const snoozed = formatSnoozedDismissal('1.1.14', new Date(now));
    /* within the 24 h snooze the modal (and therefore the badge) stays hidden */
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: snoozed, now }), false);
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: snoozed, now: now + 25 * 60 * 60 * 1000 }), true);
    /* permanent dismissal hides the version forever */
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.14', dismissedValue: '1.1.14', now }), false);
    /* …but a newer version still notifies (badge comes back) */
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.15', dismissedValue: '1.1.14', now }), true);
    assert.equal(shouldShowUpdate({ latestVersion: '1.1.15', dismissedValue: snoozed, now }), true);
    assert.equal(UPDATE_SNOOZE_MS, 24 * 60 * 60 * 1000);
});

/* ---------------- platform independence ---------------------------- */

test('1.1.13 update icon: no Windows-only or Linux-only icon logic', () => {
    const icon = read('renderer/src/components/UpdateIcon.jsx');
    const app = read('renderer/src/App.jsx');
    assert.doesNotMatch(icon, /process\.platform|win32|darwin|linux/, 'icon is renderer-side and platform-independent');
    const handler = app.slice(app.indexOf('const handleUpdateIconClick'), app.indexOf('}, [updateState, toast]);'));
    assert.doesNotMatch(handler, /process\.platform|win32|darwin/, 'icon click uses the same check on every platform');
    const main = read('electron/main.mjs');
    assert.match(main, /const res = await updates\.check\(\)\.catch\(\(\) => null\)/, 'periodic check reuses the existing token-aware check');
});
